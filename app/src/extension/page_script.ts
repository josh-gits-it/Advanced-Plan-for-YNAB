// page_script.ts
// Runs in the MAIN page context. Intercepts YNAB's XHR calls.
// YNAB uses XMLHttpRequest (via Ember/jQuery), not window.fetch.

import { createBridgeLogger, setBridgeDebugLogging } from './bridge/bridgeLogger';
import {
	probeEmberCapabilities,
	validateCatalogSchema,
	validateSchemaVersion
} from './bridge/ynabContractValidator';
import {
	NAMESPACE,
	bridgePostMessage,
	convertObjectKeysToSnakeCase,
	extractActiveUserIdFromDOM,
	extractBudgetVersionFromPage,
	extractDateStr,
	generateUUID,
	getCollectionByName,
	getDateWithoutTime,
	getEmberOwner,
	getEntitiesFromCollection,
	getErrorMessage,
	getRecordFromEm,
	getStoreService,
	getWebpackRequire,
	normalizeServerObjectDates,
	safeGet,
	safeGetDateString,
	serializeEntities
} from './bridge/emberOwnerAndStore';
import {
	navigateToTransaction,
	refreshNativeRoute,
	registerDevtoolsDiagnostics,
	transitionToNativeMonth,
	triggerNativeSync
} from './bridge/navigationAndDiagnostics';
import {
	navigateToAccount,
	navigateToAllAccounts,
	resetReconcileSummaryState,
	scheduleReconcileSummaryBroadcast
} from './bridge/reconcileSummary';

const bridgeLog = createBridgeLogger('page');

bridgeLog.debug('page_script_injected');

const _extDeviceId = generateUUID();

// ─── Bridge payload validation helpers ───────────────────────────────────────

// YNAB entity IDs are usually UUIDs, but materialized scheduled transactions carry
// suffixes (e.g. `<uuid>_<uuid>_t_2025-06-08`, `<uuid>_2025-04-02`). Allow only
// URL-path-safe characters so IDs can never inject `/`, `.` or other route segments.
const SAFE_ENTITY_ID_RE = /^[0-9a-z_-]{1,128}$/i;
const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_MONTH_PARAM_RE = /^\d{4}-\d{2}(-\d{2})?$|^\d{6}$/;
const ISO_MONTH_RE = /^\d{4}-\d{2}(-\d{2})?$/;

function isSafeEntityId(value: unknown): value is string {
	return typeof value === 'string' && SAFE_ENTITY_ID_RE.test(value);
}

function isValidBudgetId(value: unknown): value is string {
	return typeof value === 'string' && STRICT_UUID_RE.test(value);
}

function isSafeMonthParam(value: unknown): value is string {
	return typeof value === 'string' && SAFE_MONTH_PARAM_RE.test(value);
}

function isIsoMonthStr(value: unknown): value is string {
	return typeof value === 'string' && ISO_MONTH_RE.test(value);
}

// ─── Captured state ───────────────────────────────────────────────────────────

const pageSessionStartTime = Date.now();
const previousBudgetedValues = new Map<string, number>();
const sessionEditedMcbs = new Set<string>();
const pendingUndoMovementIds = new Set<string>();
const pendingUndoMcbIds = new Set<string>();
const pendingUndoStepDeltas: Array<{ mcbId: string; delta: number }> = [];
const PENDING_UNDO_TTL_MS = 30_000;
let pendingUndoExpiresAt = 0;

function clearPendingUndoTracking(): void {
	pendingUndoMovementIds.clear();
	pendingUndoMcbIds.clear();
	pendingUndoStepDeltas.length = 0;
	pendingUndoExpiresAt = 0;
}

function pruneExpiredPendingUndoTracking(now = Date.now()): void {
	if (pendingUndoExpiresAt > 0 && now > pendingUndoExpiresAt) {
		clearPendingUndoTracking();
	}
}

let bridgePayloadSeq = 0;
let nativeBackfillInFlight = false;
let nativeBackfillCompletedBudget = '';
let nativeBootstrapSeenAt = 0;
let socBackfillReconciledBudget = '';
let socReconciledTxsBudget = '';
let socReconciledTxCount = 0;
let lastSocServerKnowledge = 0;
let lastEmptyUserIdPosted = '';
let lastPostedScheduledFingerprint = '';
let pendingSwitchFetchBudget = '';
const watchdogTimers: Array<ReturnType<typeof setTimeout>> = [];
const chunkDispatchTimers: Array<ReturnType<typeof setTimeout>> = [];

interface LocalAckSnapshot {
	budgetId: string;
	deviceKnowledge: number;
	timestamp: number;
	mcbBudgeted: Map<string, number>;
	catIds: Set<string>;
	groupIds: Set<string>;
	monthRta: Map<string, number>;
}
let lastLocalAck: LocalAckSnapshot | null = null;

interface BackfillWatermark {
	budgetId: string;
	serverKnowledge: number;
	txCount: number;
	subTxCount: number;
	mcbCount: number;
}
let clientBackfillWatermark: BackfillWatermark | null = null;

function clearWatchdogTimers(): void {
	while (watchdogTimers.length > 0) {
		const id = watchdogTimers.pop();
		if (id !== undefined) clearTimeout(id);
	}
}

function clearChunkDispatchTimers(): void {
	while (chunkDispatchTimers.length > 0) {
		const id = chunkDispatchTimers.pop();
		if (id !== undefined) clearTimeout(id);
	}
}

function postBudgetDataResponse(payload: Record<string, any>): void {
	bridgePostMessage({
		namespace: NAMESPACE,
		type: 'BUDGET_DATA_RESPONSE',
		payload: {
			...payload,
			bridgeSeq: ++bridgePayloadSeq
		}
	});
}

function computeScheduledFingerprint(schedTxs: any[], schedSubTxs: any[]): string {
	let hash = 2166136261;
	const mix = (str: string) => {
		for (let i = 0; i < str.length; i++) {
			hash ^= str.charCodeAt(i);
			hash = Math.imul(hash, 16777619);
		}
	};
	for (const st of schedTxs) {
		if (!st) continue;
		const id = st.id || st.entityId || '';
		const date = st.date_next || st.date || '';
		const amt = st.amount ?? 0;
		const tomb = st.is_tombstone ? '1' : '0';
		mix(`${id}|${date}|${amt}|${tomb};`);
	}
	for (const sub of schedSubTxs) {
		if (!sub) continue;
		const id = sub.id || sub.entityId || '';
		const amt = sub.amount ?? 0;
		const cat = sub.entities_subcategory_id || sub.category_id || '';
		const tomb = sub.is_tombstone ? '1' : '0';
		mix(`${id}|${amt}|${cat}|${tomb};`);
	}
	return `${schedTxs.length}:${schedSubTxs.length}:${(hash >>> 0).toString(36)}`;
}

function cacheBudgetedValues(
	mcbs: Array<{ id?: string; budgeted?: unknown }> | undefined,
	source?: string
) {
	if (!mcbs || isPerformingNativeUndo || source === 'undo') return;
	for (const mcb of mcbs) {
		if (mcb && mcb.id && typeof mcb.budgeted === 'number') {
			previousBudgetedValues.set(mcb.id, mcb.budgeted);
		}
	}
}

let capturedHeaders: Record<string, string> = {};
let capturedBudgetId = extractBudgetVersionFromPage();
let capturedBudgetVersionId = '';
let capturedSchemaVersion = 42;
let capturedActiveUserId = extractActiveUserIdFromDOM();
let hasCapturedAuthHeaders = false; // true once valid YNAB API auth headers are populated
let pendingFetchBudget = false; // FETCH_BUDGET arrived before headers captured
let inFlightOrSeenNativeBootstrap = false; // true once a native bootstrap request starts

function isSameOriginApiUrl(rawUrl: string): boolean {
	if (!rawUrl || typeof rawUrl !== 'string') return false;
	try {
		const resolved = new URL(rawUrl, window.location.origin);
		return resolved.origin === window.location.origin && resolved.pathname.startsWith('/api/');
	} catch {
		return false;
	}
}

function hasValidAuthHeaders(headers: Record<string, string>): boolean {
	return Boolean(headers['x-session-token'] || headers['authorization']);
}

function captureAuthHeaders(headers: Record<string, string>, isCatalog: boolean): boolean {
	if (!hasValidAuthHeaders(headers)) return false;
	const wasCaptured = hasCapturedAuthHeaders;
	const sessionRotated =
		(Boolean(headers['x-session-token']) &&
			headers['x-session-token'] !== capturedHeaders['x-session-token']) ||
		(Boolean(headers['authorization']) &&
			headers['authorization'] !== capturedHeaders['authorization']);
	if (!hasCapturedAuthHeaders || isCatalog || sessionRotated) {
		capturedHeaders = {
			...capturedHeaders,
			...headers,
			// YNAB uses form encoding for its bodies
			'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
			accept: 'application/json, text/javascript, */*; q=0.01'
		};
		// Castle tokens are one-time-use per request body signature; strip every x-castle-* header so we don't trigger 401s
		for (const key of Object.keys(capturedHeaders)) {
			if (key.startsWith('x-castle-')) {
				delete capturedHeaders[key];
			}
		}
		delete capturedHeaders['content-length'];
		hasCapturedAuthHeaders = true;

		if (!wasCaptured) {
			bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
		}

		// If a FETCH_BUDGET or backfill was already requested before we had headers, serve it now
		if (pendingFetchBudget) {
			pendingFetchBudget = false;
			// Redundant bootstrap removed. Interceptor handles native payloads.
		}
		if (pendingBackfill && !inFlightOrSeenNativeBootstrap) {
			pendingBackfill = false;
			triggerBackfill();
		}
		return true;
	}
	return false;
}

// ─── XMLHttpRequest interception ─────────────────────────────────────────────
// We intercept ALL XHR calls to capture auth headers (X-Session-Token, etc.)
// as early as possible. YNAB makes many non-catalog API calls on page load —
// we grab the headers from whichever fires first, then use them for our own
// authenticated catalog requests.

const OriginalXHR = window.XMLHttpRequest;

(window as any).XMLHttpRequest = function () {
	const xhr = new OriginalXHR();
	let requestUrl = '';
	const pendingHeaders: Record<string, string> = {};
	let isSameOriginApiRequest = false;
	let isCatalogRequest = false;
	let requestBody = '';
	let isBackfillRequest = false;
	let reqStart = 0;
	let reqParseMs = 0;
	let reqSyncType = 'delta';

	const originalOpen = xhr.open.bind(xhr);
	xhr.open = function (method: string, url: string | URL, ...rest: any[]) {
		const normalizedUrl =
			url instanceof URL ? url.href : typeof url === 'string' ? url : String(url ?? '');
		requestUrl = normalizedUrl;
		isSameOriginApiRequest = isSameOriginApiUrl(normalizedUrl);
		isCatalogRequest = isSameOriginApiRequest && normalizedUrl.includes('/api/v1/catalog');
		return (originalOpen as any)(method, url, ...rest);
	};

	const originalSetRequestHeader = xhr.setRequestHeader.bind(xhr);
	xhr.setRequestHeader = function (name: string, value: string) {
		// Capture headers ONLY from same-origin YNAB /api/ calls
		if (isSameOriginApiRequest) {
			const lower = name.toLowerCase();
			const isAuthHeader =
				lower.includes('x-session') ||
				lower.includes('x-ynab') ||
				lower.includes('x-requested') ||
				lower.startsWith('x-csrf') ||
				lower === 'authorization';

			if (isAuthHeader && !lower.startsWith('x-castle-')) {
				pendingHeaders[lower] = value;
			}
		}
		return originalSetRequestHeader(name, value);
	};
	const originalSend = xhr.send.bind(xhr);
	xhr.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
		if (isCatalogRequest) {
			const bodyStr = body && typeof body === 'string' ? body : '';
			const isCatalogMetadata =
				requestUrl.includes('syncCatalogData') || bodyStr.includes('syncCatalogData');
			if (isCatalogMetadata) {
				isCatalogRequest = false;
			}
		}
		if (isCatalogRequest) {
			reqStart = performance.now();
			bridgeLog.debug('xhr_send_intercepted', {
				url: requestUrl,
				bodyType: typeof body,
				bodyLength: body ? (typeof body === 'string' ? body.length : 'unknown') : 0
			});
		}
		if (body && typeof body === 'string' && isCatalogRequest) {
			requestBody = body;
			const reqParseStart = performance.now();
			try {
				let reqData: any = null;
				const trimmed = body.trim();
				if (trimmed.startsWith('{')) {
					reqData = JSON.parse(trimmed);
					bridgeLog.debug('xhr_parsed_json_body', Object.keys(reqData));
				} else {
					const params = new URLSearchParams(body);
					const reqDataStr = params.get('request_data');
					if (reqDataStr) {
						reqData = JSON.parse(reqDataStr);
						bridgeLog.debug('xhr_parsed_form_body', Object.keys(reqData));
					}
				}

				if (reqData) {
					if (typeof reqData.sync_type === 'string' && reqData.sync_type) {
						reqSyncType = reqData.sync_type;
					}
					// Auto-tombstone money movements for native Undo/Redo requests
					const didMutate = autoTombstoneMoneyMovements(reqData);

					// Re-serialize the body only when modified
					if (didMutate) {
						if (trimmed.startsWith('{')) {
							body = JSON.stringify(reqData);
						} else {
							const params = new URLSearchParams(body);
							params.set('request_data', JSON.stringify(reqData));
							body = params.toString();
						}
						requestBody = body;
					}

					if (reqData.sync_type === 'bootstrap') {
						inFlightOrSeenNativeBootstrap = true;
						nativeBootstrapSeenAt = Date.now();
						pendingBackfill = false;
						if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
						capturedBudgetId = extractBudgetVersionFromPage();
					} else if (reqData.sync_type === 'backfill') {
						isBackfillRequest = true;
						nativeBackfillInFlight = true;
					} else if (
						import.meta.env.DEV &&
						reqData.changed_entities &&
						Object.keys(reqData.changed_entities).length > 0
					) {
						bridgeLog.debug('xhr_outgoing_sync_metadata', {
							starting_device_knowledge: reqData.starting_device_knowledge,
							ending_device_knowledge: reqData.ending_device_knowledge,
							device_knowledge_of_server: reqData.device_knowledge_of_server,
							sync_type: reqData.sync_type,
							changedEntityKeys: Object.keys(reqData.changed_entities)
						});
					}
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === 'number') {
						capturedSchemaVersion = reqData.schema_version;
						validateSchemaVersion(reqData.schema_version);
					}
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				bridgeLog.warn('xhr_parse_request_body_failed', { reason: getErrorMessage(e) });
			}
			reqParseMs = Math.round((performance.now() - reqParseStart) * 10) / 10;
		}

		if (isBackfillRequest) {
			const clearBackfillInFlight = () => {
				nativeBackfillInFlight = false;
			};
			xhr.addEventListener('error', clearBackfillInFlight);
			xhr.addEventListener('abort', clearBackfillInFlight);
		}

		// Capture auth headers directly in xhr.send (after setRequestHeader and bootstrap detection)
		if (isSameOriginApiRequest && hasValidAuthHeaders(pendingHeaders)) {
			captureAuthHeaders(pendingHeaders, isCatalogRequest);
		}

		xhr.addEventListener('load', function () {
			// Defensive header refresh on load if not yet captured
			if (
				isSameOriginApiRequest &&
				!hasCapturedAuthHeaders &&
				hasValidAuthHeaders(pendingHeaders)
			) {
				captureAuthHeaders(pendingHeaders, isCatalogRequest);
			}

			// Forward catalog response data regardless
			if (isCatalogRequest) {
				try {
					const networkMs = reqStart > 0 ? performance.now() - reqStart : 0;
					const respKb = Math.round(((xhr.responseText?.length || 0) / 1024) * 10) / 10;

					if (import.meta.env.DEV) {
						try {
							const owner = getEmberOwner();
							const store = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager()
								?._sharedLibInstance?.store;
							if (store && store._budgetKnowledge) {
								const bk = store._budgetKnowledge;
								bridgeLog.debug('xhr_load_budget_knowledge', Object.keys(bk), bk);
							}
						} catch (bkErr: unknown) {
							bridgeLog.debug('xhr_load_budget_knowledge_failed', getErrorMessage(bkErr));
						}
					}

					if (isBackfillRequest || (requestBody && requestBody.includes('backfill'))) {
						nativeBackfillInFlight = false;
						nativeBackfillCompletedBudget =
							capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
						bridgeLog.debug('xhr_backfill_completed', {
							bytes: xhr.responseText ? xhr.responseText.length : 0
						});
						bridgeLog.metric('bridge.xhr_catalog_ms', networkMs, {
							transport: 'xhr',
							syncType: 'backfill',
							reqParseMs,
							parseMs: 0,
							respKb
						});
						scheduleSocReconciliation(100, 'backfill_xhr_completion');
						return;
					}

					const isInitialUserData =
						requestUrl.includes('operation_name=getInitialUserData') ||
						(requestBody && requestBody.includes('getInitialUserData'));
					const metricSyncType = isInitialUserData ? 'initial_user_data' : reqSyncType;
					const rawResponseText = xhr.responseText || '';

					const processXhrPayload = () => {
						try {
							const parseStart = performance.now();
							const data = JSON.parse(rawResponseText);
							const parseMs = performance.now() - parseStart;

							bridgeLog.metric('bridge.xhr_catalog_ms', networkMs, {
								transport: 'xhr',
								syncType: metricSyncType,
								reqParseMs,
								parseMs: Math.round(parseMs * 10) / 10,
								respKb
							});
							if (parseMs >= 5) {
								bridgeLog.metric('bridge.xhr_parse_ms', parseMs, {
									transport: 'xhr',
									syncType: metricSyncType,
									respKb
								});
							}

							if (data && data.changed_entities) {
								cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
							}
							if (import.meta.env.DEV) {
								bridgeLog.debug('xhr_response_intercepted', {
									length: rawResponseText.length
								});
							}
							if (isInitialUserData) {
								bridgePostMessage({
									namespace: NAMESPACE,
									type: 'INITIAL_USER_DATA',
									payload: data
								});
							} else {
								forwardCatalogResponse(data, requestBody);
							}
						} catch {}
					};

					// Defer large catalog JSON.parse off the synchronous XHR load critical path so YNAB's
					// own load handler finishes without double-parsing multi-MB payloads in the same frame.
					if (!isInitialUserData && rawResponseText.length > 65_536) {
						setTimeout(processXhrPayload, 0);
					} else {
						const parseStart = performance.now();
						const data = JSON.parse(rawResponseText);
						const parseMs = performance.now() - parseStart;

						bridgeLog.metric('bridge.xhr_catalog_ms', networkMs, {
							transport: 'xhr',
							syncType: metricSyncType,
							reqParseMs,
							parseMs: Math.round(parseMs * 10) / 10,
							respKb
						});
						if (parseMs >= 5) {
							bridgeLog.metric('bridge.xhr_parse_ms', parseMs, {
								transport: 'xhr',
								syncType: metricSyncType,
								respKb
							});
						}

						if (data && data.changed_entities) {
							cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
						}
						if (import.meta.env.DEV) {
							bridgeLog.debug('xhr_response_intercepted', {
								length: rawResponseText.length
							});
						}
						if (isInitialUserData) {
							bridgePostMessage({
								namespace: NAMESPACE,
								type: 'INITIAL_USER_DATA',
								payload: data
							});
						} else {
							setTimeout(() => {
								forwardCatalogResponse(data, requestBody);
							}, 0);
						}
					}
				} catch {}
			}
		});

		return originalSend(body);
	};

	return xhr;
};

// Keep the prototype chain intact so instanceof checks still work
Object.setPrototypeOf((window as any).XMLHttpRequest, OriginalXHR);
Object.defineProperty((window as any).XMLHttpRequest, 'prototype', {
	value: OriginalXHR.prototype,
	writable: false
});

// ─── Fetch Interception ──────────────────────────────────────────────────────
// Intercept native YNAB catalog delta sync requests/responses sent via fetch.

const OriginalFetch = window.fetch;

(window as any).fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
	let url = '';
	if (typeof input === 'string') {
		url = input;
	} else if (input instanceof URL) {
		url = input.toString();
	} else if (input instanceof Request) {
		url = input.url;
	}

	const isSameOriginApi = isSameOriginApiUrl(url);
	const isCatalog = isSameOriginApi && url.includes('/api/v1/catalog');
	let isBudgetData = isCatalog;
	if (isCatalog) {
		const bodyStr = init && init.body && typeof init.body === 'string' ? init.body : '';
		if (url.includes('syncCatalogData') || bodyStr.includes('syncCatalogData')) {
			isBudgetData = false;
		}
	}

	// Helper to extract headers from init or request object (init takes precedence, falling back to input)
	const getHeader = (name: string): string | null => {
		const lowerName = name.toLowerCase();
		if (init && init.headers) {
			let val: string | null = null;
			if (init.headers instanceof Headers) {
				val = init.headers.get(lowerName);
			} else if (Array.isArray(init.headers)) {
				const found = init.headers.find(([n]) => n.toLowerCase() === lowerName);
				val = found ? found[1] : null;
			} else if (typeof init.headers === 'object') {
				const record = init.headers as Record<string, string>;
				val = record[lowerName] ?? record[name] ?? null;
			}
			if (val !== null) return val;
		}
		if (input instanceof Request && input.headers) {
			return input.headers.get(lowerName);
		}
		return null;
	};

	const isExtensionRequest = getHeader('x-mm-client-request') === 'true';

	// Collect auth headers ONLY from same-origin /api/ fetch requests; capture after parsing body
	// so native bootstrap detection prevents firing a duplicate manual backfill.
	const headersToCapture: Record<string, string> = {};
	if (!isExtensionRequest && isSameOriginApi) {
		const processHeader = (name: string, value: string) => {
			const lower = name.toLowerCase();
			const isAuth =
				lower.includes('x-session') ||
				lower.includes('x-ynab') ||
				lower.includes('x-requested') ||
				lower.startsWith('x-csrf') ||
				lower === 'authorization';
			if (isAuth && !lower.startsWith('x-castle-')) {
				headersToCapture[lower] = value;
			}
		};

		// Merge headers from both input (Request) and init so init overrides input without dropping input headers
		if (input instanceof Request && input.headers) {
			input.headers.forEach((value, name) => processHeader(name, value));
		}
		if (init && init.headers) {
			if (init.headers instanceof Headers) {
				init.headers.forEach((value, name) => processHeader(name, value));
			} else if (Array.isArray(init.headers)) {
				for (const [name, value] of init.headers) processHeader(name, value);
			} else if (typeof init.headers === 'object') {
				for (const [name, value] of Object.entries(init.headers)) processHeader(name, value);
			}
		}
	}

	// Intercept outgoing catalog request changes (for client-side optimistic delta writes)
	const reqStart = performance.now();
	let reqParseMs = 0;
	let reqSyncType = 'delta';
	let fetchInput: RequestInfo | URL = input;
	let fetchInit: RequestInit | undefined = init;
	let requestBody = '';
	let isBackfillRequest = false;
	if (isBudgetData && !isExtensionRequest) {
		if (init && init.body && typeof init.body === 'string') {
			requestBody = init.body;
		} else if (input instanceof Request) {
			try {
				const clone = input.clone();
				requestBody = await clone.text();
			} catch {}
		}

		if (requestBody && requestBody.includes('syncCatalogData')) {
			isBudgetData = false;
		}

		if (isBudgetData && requestBody) {
			const reqParseStart = performance.now();
			try {
				let reqData: any = null;
				const trimmed = requestBody.trim();
				if (trimmed.startsWith('{')) {
					reqData = JSON.parse(trimmed);
				} else {
					const params = new URLSearchParams(requestBody);
					const reqDataStr = params.get('request_data');
					if (reqDataStr) {
						reqData = JSON.parse(reqDataStr);
					}
				}

				if (reqData) {
					if (typeof reqData.sync_type === 'string' && reqData.sync_type) {
						reqSyncType = reqData.sync_type;
					}
					// Auto-tombstone money movements for native Undo/Redo requests
					const didMutate = autoTombstoneMoneyMovements(reqData);

					// Re-serialize the body only when modified without mutating caller's init in-place
					if (didMutate) {
						if (trimmed.startsWith('{')) {
							requestBody = JSON.stringify(reqData);
						} else {
							const params = new URLSearchParams(requestBody);
							params.set('request_data', JSON.stringify(reqData));
							requestBody = params.toString();
						}
						if (fetchInit !== undefined) {
							fetchInit = { ...fetchInit, body: requestBody };
						} else if (fetchInput instanceof Request) {
							fetchInput = new Request(fetchInput, { body: requestBody });
						} else {
							fetchInit = { body: requestBody };
						}
					}

					if (reqData.sync_type === 'bootstrap') {
						inFlightOrSeenNativeBootstrap = true;
						nativeBootstrapSeenAt = Date.now();
						pendingBackfill = false;
						if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
						capturedBudgetId = extractBudgetVersionFromPage();
					} else if (reqData.sync_type === 'backfill') {
						isBackfillRequest = true;
						nativeBackfillInFlight = true;
					} else if (reqData.changed_entities) {
						bridgeLog.debug(
							'fetch_outgoing_changed_entities',
							Object.keys(reqData.changed_entities)
						);
					}
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === 'number') {
						capturedSchemaVersion = reqData.schema_version;
						validateSchemaVersion(reqData.schema_version);
					}
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				bridgeLog.warn('fetch_parse_request_body_failed', { reason: getErrorMessage(e) });
			}
			reqParseMs = Math.round((performance.now() - reqParseStart) * 10) / 10;
		}
	}

	if (!isExtensionRequest && isSameOriginApi && hasValidAuthHeaders(headersToCapture)) {
		captureAuthHeaders(headersToCapture, isCatalog);
	}

	// Execute original fetch
	let response: Response;
	try {
		response = await OriginalFetch(fetchInput, fetchInit);
	} finally {
		if (isBackfillRequest) {
			nativeBackfillInFlight = false;
		}
	}

	// Intercept incoming catalog response
	if (isBudgetData && !isExtensionRequest && response.ok) {
		try {
			const networkMs = performance.now() - reqStart;
			const contentLenHeader = Number(response.headers.get('content-length') || '0');
			const respKb =
				Number.isFinite(contentLenHeader) && contentLenHeader > 0
					? Math.round((contentLenHeader / 1024) * 10) / 10
					: 0;
			const isBackfill = isBackfillRequest || (requestBody && requestBody.includes('backfill'));

			if (isBackfill) {
				nativeBackfillInFlight = false;
				nativeBackfillCompletedBudget =
					capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
				bridgeLog.debug('fetch_backfill_completed');
				bridgeLog.metric('bridge.xhr_catalog_ms', networkMs, {
					transport: 'fetch',
					syncType: 'backfill',
					reqParseMs,
					parseMs: 0,
					respKb
				});
				scheduleSocReconciliation(100, 'backfill_fetch_completion');
				return response;
			}

			const isInitialUserData =
				url.includes('operation_name=getInitialUserData') ||
				(requestBody && requestBody.includes('getInitialUserData'));
			const metricSyncType = isInitialUserData ? 'initial_user_data' : reqSyncType;

			const parseStart = performance.now();
			const clone = response.clone();
			clone
				.json()
				.then((data) => {
					const parseMs = performance.now() - parseStart;
					bridgeLog.metric('bridge.xhr_catalog_ms', networkMs, {
						transport: 'fetch',
						syncType: metricSyncType,
						reqParseMs,
						parseMs: Math.round(parseMs * 10) / 10,
						respKb
					});
					if (parseMs >= 5) {
						bridgeLog.metric('bridge.xhr_parse_ms', parseMs, {
							transport: 'fetch',
							syncType: metricSyncType,
							respKb
						});
					}

					if (data && data.changed_entities) {
						cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
					}
					if (isInitialUserData) {
						bridgePostMessage({ namespace: NAMESPACE, type: 'INITIAL_USER_DATA', payload: data });
					} else {
						setTimeout(() => {
							forwardCatalogResponse(data, requestBody);
						}, 0);
					}
				})
				.catch(() => {});
		} catch (e) {}
	}

	return response;
};

// ─── Forward catalog response to the content script ──────────────────────────

function getPropertyValue(model: any, field: string): any {
	if (!model) return null;

	const aliases = [field, '__' + field, '_' + field];

	// Convert camelCase to snake_case (e.g. performedByUserId -> performed_by_user_id)
	const snake = field.replace(/([A-Z])/g, '_$1').toLowerCase();
	if (snake !== field) {
		aliases.push(snake);
		aliases.push('__' + snake);
		aliases.push('_' + snake);
	}

	// Handle YNAB specific entity variations
	if (field === 'toMonthlySubcategoryBudgetId') {
		aliases.push('to_entities_monthly_subcategory_budget_id');
		aliases.push('__to_entities_monthly_subcategory_budget_id');
	}
	if (field === 'fromMonthlySubcategoryBudgetId') {
		aliases.push('from_entities_monthly_subcategory_budget_id');
		aliases.push('__from_entities_monthly_subcategory_budget_id');
	}
	if (field === 'moneyMovementGroupId') {
		aliases.push('entities_money_movement_group_id');
		aliases.push('__entities_money_movement_group_id');
	}
	if (field === 'userId') {
		aliases.push('user_id');
		aliases.push('__user_id');
	}
	if (field === 'firstName') {
		aliases.push('first_name');
		aliases.push('__first_name');
	}

	for (const alias of aliases) {
		if (model[alias] !== undefined && model[alias] !== null) {
			return model[alias];
		}
	}

	if (model.get) {
		try {
			const val = model.get(field);
			if (val !== undefined && val !== null) return val;
		} catch (e) {}
	}
	return null;
}

function extractListFromCollection(coll: any): any[] {
	if (!coll) return [];
	let records: any = null;
	if (Array.isArray(coll)) records = coll;
	else if (coll.models) records = coll.models;
	else if (coll.content) records = coll.content;
	else if (coll._models) records = coll._models;
	else if (coll.items) records = coll.items;
	else if (typeof coll.toArray === 'function') {
		try {
			records = coll.toArray();
		} catch (e) {}
	}
	if (!records && typeof coll.get === 'function') {
		try {
			records = coll.get('content');
		} catch (e) {}
	}
	return Array.from(records || []);
}

function getRecentMovesData(): any {
	try {
		const owner = getEmberOwner();
		const em = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager();
		if (!em) return { error: 'EntityManager not found' };

		const movementsColl = em.budgetSourceCollections?.map?.moneyMovementsCollection;
		const groupsColl = em.budgetSourceCollections?.map?.moneyMovementGroupsCollection;

		const movementsList = extractListFromCollection(movementsColl).filter((m: any) => {
			if (!m) return false;
			const isTomb =
				getPropertyValue(m, 'isTombstone') === true ||
				getPropertyValue(m, 'is_tombstone') === true ||
				m.isTombstone === true ||
				m.isDeleted === true;
			return !isTomb;
		});
		const groupsList = extractListFromCollection(groupsColl).filter((g: any) => {
			if (!g) return false;
			const isTomb =
				getPropertyValue(g, 'isTombstone') === true ||
				getPropertyValue(g, 'is_tombstone') === true ||
				g.isTombstone === true ||
				g.isDeleted === true;
			return !isTomb;
		});

		const movementsFields = [
			'id',
			'amount',
			'source',
			'type',
			'moveStartedAt',
			'moveAcceptedAt',
			'moneyMovementGroupId',
			'fromMonthlySubcategoryBudgetId',
			'toMonthlySubcategoryBudgetId',
			'performedByUserId',
			'entityId'
		];

		const groupsFields = [
			'id',
			'month',
			'source',
			'groupCreatedAt',
			'performedByUserId',
			'deletedEntitiesSubcategoryId',
			'deletedSubCategoryId',
			'entityId'
		];

		const serializedMovements = movementsList.map((m: any) =>
			serializeEmberModel(m, movementsFields)
		);
		const serializedGroups = groupsList.map((g: any) => serializeEmberModel(g, groupsFields));

		// Extract budget members
		const memberMap: Record<string, { name: string; initial: string }> = {};

		// 1. Check family/catalog collections recursively for member lists
		const memberColl =
			em.familyCollections?.map?.feFamilyMembersCollection ||
			em.familyCollections?.map?.familyMembersCollection ||
			em.familyCollections?.map?.budgetMembersCollection ||
			em.catalogCollections?.map?.feFamilyMembersCollection ||
			em.catalogCollections?.map?.familyMembersCollection ||
			em.catalogCollections?.map?.budgetMembersCollection;

		if (memberColl) {
			const mList = extractListFromCollection(memberColl);
			mList.forEach((m: any) => {
				const id = getPropertyValue(m, 'userId') || getPropertyValue(m, 'id');
				const name = getPropertyValue(m, 'firstName') || getPropertyValue(m, 'name');
				const initial =
					getPropertyValue(m, 'displayInitial') || name?.trim().charAt(0).toUpperCase() || '';
				if (id && name) {
					memberMap[id] = { name, initial };
				}
			});
		}

		// 2. Fallback: Get active user details
		let activeUserId = null;
		try {
			const userSvc =
				owner?.lookup('service:user') ||
				owner?.lookup('service:ynab-user') ||
				owner?.lookup('service:session');
			const activeUser = userSvc?.user || userSvc?.currentUser;
			const activeUserName = getPropertyValue(activeUser, 'name') || activeUser?.userName;
			const activeUserIdVal = getPropertyValue(activeUser, 'id');
			activeUserId = activeUserIdVal || null;
			const activeUserInitial =
				getPropertyValue(activeUser, 'displayInitial') ||
				activeUserName?.trim().charAt(0).toUpperCase() ||
				'';
			if (activeUserIdVal && activeUserName) {
				memberMap[activeUserIdVal] = { name: activeUserName, initial: activeUserInitial };
			}
		} catch (e) {}

		// Redacted summary metadata only (never dump raw movement models or member display names)
		if (movementsList.length > 0) {
			const sample = serializedMovements[0];
			bridgeLog.debug('recent_moves_sample', {
				movementCount: serializedMovements.length,
				groupCount: serializedGroups.length,
				hasId: Boolean(sample?.id || sample?.entityId),
				hasAmount: typeof sample?.amount === 'number',
				hasFromMcb: Boolean(sample?.fromMonthlySubcategoryBudgetId),
				hasToMcb: Boolean(sample?.toMonthlySubcategoryBudgetId)
			});
		}
		bridgeLog.debug('recent_moves_member_summary', {
			memberCount: Object.keys(memberMap).length,
			hasActiveUser: Boolean(activeUserId)
		});

		return {
			movements: serializedMovements,
			groups: serializedGroups,
			members: memberMap,
			activeUserId: activeUserId
		};
	} catch (e: unknown) {
		const msg = getErrorMessage(e);
		bridgeLog.warn('recent_moves_error', { reason: msg });
		return { error: msg };
	}
}

function serializeEmberModel(model: unknown, fields: string[]): Record<string, any> {
	const obj: Record<string, any> = {};
	fields.forEach((field) => {
		try {
			let val = getPropertyValue(model, field);
			if (val && typeof val === 'object' && val._isAMomentObject) {
				val = val.format('YYYY-MM-DDTHH:mm:ss.SSSZ');
			} else if (val && typeof val === 'object' && val.toISOString) {
				val = val.toISOString();
			}
			obj[field] = val;
		} catch (e) {
			obj[field] = null;
		}
	});
	return obj;
}

function getMonthlyBudgetsFromEmber(): any[] {
	const owner = getEmberOwner();
	if (!owner) return [];
	const store = getStoreService(owner);
	if (!store) return [];

	try {
		const modelNames = [
			'be_monthly_budget',
			'monthly_budget',
			'monthly-budget',
			'be-monthly-budget'
		];
		let allBudgets: any[] = [];
		for (const name of modelNames) {
			try {
				const peeked = store.peekAll(name);
				if (peeked && peeked.length > 0) {
					allBudgets = peeked.toArray();
					// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Found monthly budgets in Ember store under model "${name}":`, allBudgets.length);
					break;
				}
			} catch {}
		}

		if (allBudgets.length === 0) {
			// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] No monthly budgets found in Ember store via peekAll.`);
			return [];
		}

		return allBudgets.map((mb: any) => {
			const id = safeGet(mb, 'id') || '';
			const month = safeGetDateString(mb, 'month'); // "2026-06-01"
			const toBeBudgeted =
				safeGet(mb, 'toBeBudgeted') !== undefined
					? safeGet(mb, 'toBeBudgeted')
					: safeGet(mb, 'to_be_budgeted') || 0;
			const income = safeGet(mb, 'income') !== undefined ? safeGet(mb, 'income') : 0;
			const note = safeGet(mb, 'note') || null;
			return {
				id,
				month,
				to_be_budgeted: toBeBudgeted,
				income,
				note
			};
		});
	} catch (e) {
		bridgeLog.warn('fetch_monthly_budgets_ember_failed', { reason: getErrorMessage(e) });
	}
	return [];
}
function forwardCatalogResponse(data: any, requestBodyStr: string, source = 'xhr_intercept') {
	let syncType = 'delta';
	let bodyDeviceKnowledge: number | undefined = undefined;
	let reqChangedEntities: any = null;
	let reqBudgetVersionId = '';

	if (requestBodyStr) {
		try {
			let reqData: any = null;
			const trimmed = requestBodyStr.trim();
			if (trimmed.startsWith('{')) {
				reqData = JSON.parse(trimmed);
			} else {
				const params = new URLSearchParams(requestBodyStr);
				const reqDataStr = params.get('request_data');
				if (reqDataStr) {
					reqData = JSON.parse(reqDataStr);
				}
			}
			if (reqData) {
				if (reqData.sync_type) syncType = reqData.sync_type;
				if (reqData.changed_entities) reqChangedEntities = reqData.changed_entities;
				if (typeof reqData.budget_version_id === 'string' && reqData.budget_version_id) {
					reqBudgetVersionId = reqData.budget_version_id;
				}
				if (!capturedBudgetVersionId && reqBudgetVersionId) {
					capturedBudgetVersionId = reqBudgetVersionId;
				}
				capturedBudgetId = extractBudgetVersionFromPage();
				if (typeof reqData.ending_device_knowledge === 'number') {
					bodyDeviceKnowledge = reqData.ending_device_knowledge;
				} else if (typeof reqData.starting_device_knowledge === 'number') {
					bodyDeviceKnowledge = reqData.starting_device_knowledge;
				}
			}
		} catch (e: unknown) {
			bridgeLog.warn('parse_request_body_sync_type_failed', { reason: getErrorMessage(e) });
		}
	}

	const currentActiveBudgetBeforeIngest = extractBudgetVersionFromPage() || capturedBudgetVersionId;
	if (
		(source === 'extension_fetch' || syncType === 'backfill') &&
		reqBudgetVersionId &&
		currentActiveBudgetBeforeIngest &&
		reqBudgetVersionId !== currentActiveBudgetBeforeIngest
	) {
		bridgeLog.debug('discard_cross_budget_response', { source, syncType });
		return;
	}

	const responseData = data?.data || data; // Fallback in case there is no "data" wrapper
	if (!responseData) {
		bridgeLog.warn('forward_catalog_missing_response_data', { source, syncType });
		return;
	}

	const entities = responseData.changed_entities || {};
	if (syncType === 'bootstrap' || syncType === 'backfill' || source === 'ember_memory_ingest') {
		validateCatalogSchema(entities, source);
	}

	// Extract active budget ID and budget version ID directly from the catalog payload if present
	const beBudget =
		entities.be_budget || (Array.isArray(entities.be_budgets) ? entities.be_budgets[0] : null);
	if (beBudget) {
		const versionId = beBudget.id || beBudget.budget_id;
		if (versionId) {
			capturedBudgetId = versionId;
			capturedBudgetVersionId = versionId;
			try {
				document.documentElement.setAttribute('data-ynab-active-budget-id', versionId);
			} catch {}
		}
	}
	const currentActiveBudget = extractBudgetVersionFromPage();
	if (currentActiveBudget) {
		capturedBudgetId = currentActiveBudget;
		if (!capturedBudgetVersionId) {
			capturedBudgetVersionId = currentActiveBudget;
		}
	}
	// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Intercepted changed_entities keys:`, Object.keys(entities));

	const masterCategories = entities.be_master_categories || [];
	const subcategories = entities.be_subcategories || [];
	const mcbs = entities.be_monthly_subcategory_budgets || [];
	cacheBudgetedValues(mcbs, source);
	const mcbcs = entities.be_monthly_subcategory_budget_calculations || [];
	const mbcals = entities.be_monthly_budget_calculations || [];

	function mergeEntityArrays(primary: any[], secondary: any[]): any[] {
		if (!secondary || secondary.length === 0) return primary || [];
		if (!primary || primary.length === 0) return secondary || [];
		const map = new Map<string, any>();
		for (const item of secondary) {
			const id = item?.id || item?.entity_id || item?.entityId;
			if (id) map.set(id, item);
		}
		for (const item of primary) {
			const id = item?.id || item?.entity_id || item?.entityId;
			if (id) {
				const prev = map.get(id);
				map.set(id, prev ? { ...prev, ...item } : item);
			}
		}
		return Array.from(map.values());
	}

	function unpackTransactionGroups(groups: any[]): { txs: any[]; subtxs: any[] } {
		const txs: any[] = [];
		const subtxs: any[] = [];
		for (const group of groups) {
			if (!group) continue;
			const isTombstone = Boolean(group.is_tombstone);
			if (group.be_transaction) {
				const tx = { ...group.be_transaction };
				if (isTombstone) tx.is_tombstone = true;
				txs.push(tx);
			} else if (isTombstone && group.id) {
				txs.push({ id: group.id, is_tombstone: true });
			}
			if (group.be_subtransactions && Array.isArray(group.be_subtransactions)) {
				for (const st of group.be_subtransactions) {
					const sub = { ...st };
					if (isTombstone) sub.is_tombstone = true;
					subtxs.push(sub);
				}
			}
		}
		return { txs, subtxs };
	}

	function unpackScheduledTransactionGroups(groups: any[]): {
		schedTxs: any[];
		schedSubtxs: any[];
	} {
		const schedTxs: any[] = [];
		const schedSubtxs: any[] = [];
		for (const group of groups) {
			if (!group) continue;
			const isTombstone = Boolean(group.is_tombstone);
			const rawSchedTx = group.be_scheduled_transaction || group.scheduled_transaction;
			if (rawSchedTx) {
				const tx = { ...rawSchedTx };
				if (isTombstone) tx.is_tombstone = true;
				schedTxs.push(tx);
			} else if (isTombstone && group.id) {
				schedTxs.push({ id: group.id, is_tombstone: true });
			}
			const rawSchedSubtxs = group.be_scheduled_subtransactions || group.scheduled_subtransactions;
			if (rawSchedSubtxs && Array.isArray(rawSchedSubtxs)) {
				for (const st of rawSchedSubtxs) {
					const sub = { ...st };
					if (isTombstone) sub.is_tombstone = true;
					schedSubtxs.push(sub);
				}
			}
		}
		return { schedTxs, schedSubtxs };
	}

	let transactions = entities.be_transactions || [];
	let subtransactions = entities.be_subtransactions || [];

	if (entities.be_transaction_groups && Array.isArray(entities.be_transaction_groups)) {
		const unpacked = unpackTransactionGroups(entities.be_transaction_groups);
		transactions = [...transactions, ...unpacked.txs];
		subtransactions = [...subtransactions, ...unpacked.subtxs];
	}

	if (reqChangedEntities) {
		let reqTxs = reqChangedEntities.be_transactions || [];
		let reqSubtxs = reqChangedEntities.be_subtransactions || [];
		if (
			reqChangedEntities.be_transaction_groups &&
			Array.isArray(reqChangedEntities.be_transaction_groups)
		) {
			const unpackedReq = unpackTransactionGroups(reqChangedEntities.be_transaction_groups);
			reqTxs = [...reqTxs, ...unpackedReq.txs];
			reqSubtxs = [...reqSubtxs, ...unpackedReq.subtxs];
		}
		transactions = mergeEntityArrays(transactions, reqTxs);
		subtransactions = mergeEntityArrays(subtransactions, reqSubtxs);
	}

	const payees = entities.be_payees || [];
	const accounts = entities.be_accounts || [];

	let scheduledTransactions = entities.be_scheduled_transactions || [];
	let scheduledSubtransactions = entities.be_scheduled_subtransactions || [];
	if (
		entities.be_scheduled_transaction_groups &&
		Array.isArray(entities.be_scheduled_transaction_groups)
	) {
		const unpackedSched = unpackScheduledTransactionGroups(
			entities.be_scheduled_transaction_groups
		);
		scheduledTransactions = [...scheduledTransactions, ...unpackedSched.schedTxs];
		scheduledSubtransactions = [...scheduledSubtransactions, ...unpackedSched.schedSubtxs];
	}
	if (reqChangedEntities) {
		let reqSchedTxs = reqChangedEntities.be_scheduled_transactions || [];
		let reqSchedSubtxs = reqChangedEntities.be_scheduled_subtransactions || [];
		if (
			reqChangedEntities.be_scheduled_transaction_groups &&
			Array.isArray(reqChangedEntities.be_scheduled_transaction_groups)
		) {
			const unpackedReqSched = unpackScheduledTransactionGroups(
				reqChangedEntities.be_scheduled_transaction_groups
			);
			reqSchedTxs = [...reqSchedTxs, ...unpackedReqSched.schedTxs];
			reqSchedSubtxs = [...reqSchedSubtxs, ...unpackedReqSched.schedSubtxs];
		}
		if (reqSchedTxs.length > 0) {
			scheduledTransactions = mergeEntityArrays(scheduledTransactions, reqSchedTxs);
		}
		if (reqSchedSubtxs.length > 0) {
			scheduledSubtransactions = mergeEntityArrays(scheduledSubtransactions, reqSchedSubtxs);
		}
	}

	const hasDirectSchedChange =
		scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0;
	let isFullScheduledSnapshot = false;
	if (hasDirectSchedChange || transactions.length > 0 || subtransactions.length > 0) {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const mergedSchedTxs = mergeEntityArrays(
				scheduledTransactions,
				liveSched.scheduledTransactions
			);
			const mergedSchedSubtxs = mergeEntityArrays(
				scheduledSubtransactions,
				liveSched.scheduledSubtransactions
			);
			const schedFp = computeScheduledFingerprint(mergedSchedTxs, mergedSchedSubtxs);
			if (hasDirectSchedChange || schedFp !== lastPostedScheduledFingerprint) {
				scheduledTransactions = mergedSchedTxs;
				scheduledSubtransactions = mergedSchedSubtxs;
				isFullScheduledSnapshot = true;
				lastPostedScheduledFingerprint = schedFp;
			}
		}
	}

	const users = entities.be_users || entities.ce_users || [];
	if (users.length > 0 && users[0].id) {
		capturedActiveUserId = users[0].id;
	}

	const serverKnowledge =
		responseData.server_knowledge || responseData.current_server_knowledge || 0;

	let deviceKnowledge = undefined;
	if (typeof bodyDeviceKnowledge === 'number') {
		deviceKnowledge = bodyDeviceKnowledge;
	} else if (responseData) {
		if (typeof responseData.device_knowledge === 'number') {
			deviceKnowledge = responseData.device_knowledge;
		} else if (typeof responseData.current_device_knowledge === 'number') {
			deviceKnowledge = responseData.current_device_knowledge;
		}
	}

	const activeBudgetVersion = capturedBudgetVersionId || extractBudgetVersionFromPage();
	const activeBudgetId = capturedBudgetId || activeBudgetVersion;

	// Strict XHR echo suppression: if this XHR delta matches our immediately preceding
	// native_write_ack / scoped undo / redo 100% (same deviceKnowledge, zero extra entities,
	// and exact subset + budgeted + monthRta match), confirm shield clear with 0 DB writes.
	if (
		source === 'xhr_intercept' &&
		syncType === 'delta' &&
		lastLocalAck &&
		hasSvelteListenerConnected &&
		activeBudgetVersion === lastLocalAck.budgetId &&
		Date.now() - lastLocalAck.timestamp < 5000 &&
		typeof deviceKnowledge === 'number' &&
		deviceKnowledge === lastLocalAck.deviceKnowledge &&
		transactions.length === 0 &&
		subtransactions.length === 0 &&
		scheduledTransactions.length === 0 &&
		scheduledSubtransactions.length === 0 &&
		payees.length === 0 &&
		accounts.length === 0
	) {
		const rawMonthlyBudgets = entities.be_monthly_budgets || [];
		const isEchoMatch = (() => {
			if (!lastLocalAck) return false;
			for (const grp of masterCategories) {
				if (!lastLocalAck.groupIds.has(grp?.id || grp?.entity_id || grp?.entityId)) return false;
			}
			for (const sub of subcategories) {
				if (!lastLocalAck.catIds.has(sub?.id || sub?.entity_id || sub?.entityId)) return false;
			}
			for (const mcb of mcbs) {
				const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
				const expectedBudgeted = id ? lastLocalAck.mcbBudgeted.get(id) : undefined;
				if (expectedBudgeted === undefined || mcb?.budgeted !== expectedBudgeted) return false;
			}
			// Never suppress XHR deltas carrying unverified server calculations (mcbc/mbcal/mb):
			// Ember does not recompute calc collections at 0ms, so server XHR must deliver authoritative
			// goal_under_funded, over_spent, CC payment adjustments, and final balances.
			if (mcbcs.length > 0) return false;
			for (const mbcal of mbcals) {
				const id = String(mbcal?.id || mbcal?.entity_id || mbcal?.entityId || '');
				const parts = id.split('/');
				const mPrefix = parts.length >= 2 ? parts[1] : '';
				const expectedRta = mPrefix ? lastLocalAck.monthRta.get(mPrefix) : undefined;
				if (
					expectedRta === undefined ||
					mbcal?.available_to_budget === undefined ||
					mbcal.available_to_budget !== expectedRta
				) {
					return false;
				}
			}
			for (const mb of rawMonthlyBudgets) {
				const id = String(mb?.id || mb?.entity_id || mb?.entityId || '');
				const parts = id.split('/');
				const mPrefix = parts.length >= 2 ? parts[1] : '';
				const val = mb?.to_be_budgeted !== undefined ? mb.to_be_budgeted : mb?.toBeBudgeted;
				const expectedRta = mPrefix ? lastLocalAck.monthRta.get(mPrefix) : undefined;
				if (expectedRta === undefined || val === undefined || val !== expectedRta) {
					return false;
				}
			}
			return true;
		})();

		if (isEchoMatch) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'CONFIRM_LOCAL_SYNC',
				payload: {
					budgetId: activeBudgetVersion,
					deviceKnowledge,
					keys: Array.from(lastLocalAck.mcbBudgeted.keys())
				}
			});
			lastLocalAck = null;
			return;
		}
	}

	const hasData =
		masterCategories.length > 0 ||
		subcategories.length > 0 ||
		mcbs.length > 0 ||
		mcbcs.length > 0 ||
		mbcals.length > 0 ||
		transactions.length > 0 ||
		subtransactions.length > 0 ||
		scheduledTransactions.length > 0 ||
		scheduledSubtransactions.length > 0;
	if (!hasData) {
		const keys = Object.keys(entities);
		const hasBudgetKeys = keys.some((k) => k.startsWith('be_'));
		if (hasBudgetKeys) {
			// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Catalog response processed: no changes in categories or budgets.`);
		} else {
			// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Intercepted non-budget catalog data. Keys:`, keys);
		}
		if (
			(Array.isArray(entities.be_transactions) && entities.be_transactions.length > 0) ||
			(Array.isArray(entities.be_accounts) && entities.be_accounts.length > 0) ||
			(Array.isArray(entities.be_account_calculations) &&
				entities.be_account_calculations.length > 0) ||
			(Array.isArray(entities.be_reconciliations) && entities.be_reconciliations.length > 0)
		) {
			scheduleReconcileSummaryBroadcast('catalog_non_budget_delta');
		}

		if (
			capturedActiveUserId &&
			(syncType !== 'delta' || capturedActiveUserId !== lastEmptyUserIdPosted)
		) {
			lastEmptyUserIdPosted = capturedActiveUserId;
			postBudgetDataResponse({
				budgetVersionId: activeBudgetVersion,
				budgetId: activeBudgetId,
				activeUserId: capturedActiveUserId,
				serverKnowledge,
				deviceKnowledge,
				syncType,
				source,
				scheduledTransactions: [],
				scheduledSubtransactions: []
			});
		}
		return;
	}

	let monthlyBudgets = entities.be_monthly_budgets || [];
	if (!monthlyBudgets || monthlyBudgets.length === 0) {
		if (syncType === 'delta') {
			const hasMonthRelevantDelta =
				mcbs.length > 0 ||
				mcbcs.length > 0 ||
				mbcals.length > 0 ||
				transactions.length > 0 ||
				subtransactions.length > 0;
			if (!hasMonthRelevantDelta) {
				monthlyBudgets = [];
			} else {
				const now = new Date();
				const prevCurrentDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
				let minDeltaMonth = `${prevCurrentDate.getFullYear()}-${String(prevCurrentDate.getMonth() + 1).padStart(2, '0')}-01`;
				const considerMonthPrefix = (prefix: string) => {
					if (!prefix || prefix.length < 7) return;
					const normalized = `${prefix.slice(0, 7)}-01`;
					if (/^\d{4}-\d{2}-01$/.test(normalized) && normalized < minDeltaMonth) {
						minDeltaMonth = normalized;
					}
				};
				for (const item of mcbs) {
					considerMonthPrefix(
						extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId)
					);
				}
				for (const item of mcbcs) {
					considerMonthPrefix(
						extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId)
					);
				}
				for (const item of mbcals) {
					considerMonthPrefix(
						extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId)
					);
				}
				for (const tx of transactions) {
					if (typeof tx?.date === 'string' && tx.date.length >= 7) {
						considerMonthPrefix(tx.date.slice(0, 7));
					}
				}
				if (subtransactions.length > 0 && transactions.length === 0) {
					considerMonthPrefix(getActive24mCutoffMonthPrefix(now));
				}
				monthlyBudgets = getMonthlyBudgetsFromEmber().filter(
					(m) => !m?.month || m.month >= minDeltaMonth
				);
			}
		} else {
			monthlyBudgets = getMonthlyBudgetsFromEmber();
		}
	} else {
		// Enrich/update monthlyBudgets from Ember store to ensure we have the latest RTA calculations
		const emberMbs = getMonthlyBudgetsFromEmber();
		if (emberMbs && emberMbs.length > 0) {
			const map = new Map(emberMbs.map((m) => [m.month, m]));
			monthlyBudgets = monthlyBudgets.map((mb: any) => {
				const parts = mb.id ? mb.id.split('/') : [];
				let month = '';
				if (parts.length >= 2) {
					month = parts[1] + '-01';
				} else if (mb.month) {
					const mStr =
						typeof mb.month === 'string'
							? mb.month
							: typeof mb.month.toString === 'function'
								? mb.month.toString()
								: '';
					month = mStr.slice(0, 7) + '-01';
				}
				const match = month ? map.get(month) : null;
				if (match) {
					return {
						...mb,
						to_be_budgeted: match.to_be_budgeted,
						toBeBudgeted: match.to_be_budgeted,
						income: mb.income !== undefined ? mb.income : match.income,
						note: mb.note !== undefined ? mb.note : match.note
					};
				}
				return mb;
			});
		}
	}

	bridgeLog.debug('forward_catalog_response', {
		syncType,
		source,
		masterCategories: masterCategories.length,
		subcategories: subcategories.length,
		mcbs: mcbs.length,
		mcbcs: mcbcs.length,
		transactions: transactions.length,
		subtransactions: subtransactions.length,
		serverKnowledge
	});

	const payload = {
		masterCategories,
		subcategories,
		mcbs,
		mcbcs,
		monthlyBudgets,
		monthlyBudgetCalculations: mbcals,
		transactions,
		subtransactions,
		payees,
		accounts,
		budgetVersionId: activeBudgetVersion,
		budgetId: activeBudgetId,
		activeUserId: capturedActiveUserId,
		serverKnowledge,
		deviceKnowledge,
		syncType,
		source,
		scheduledTransactions,
		scheduledSubtransactions,
		isFullScheduledSnapshot
	};

	if (!hasSvelteListenerConnected) {
		cachedPayloads.push(payload);
	} else if (source === 'extension_fetch' || syncType === 'backfill') {
		dispatchSocPayload(payload, syncType === 'backfill');
	} else {
		postBudgetDataResponse(payload);
	}
	const hasReconcileRelevantChanges =
		syncType !== 'delta' ||
		transactions.length > 0 ||
		accounts.length > 0 ||
		(Array.isArray(entities.be_account_calculations) &&
			entities.be_account_calculations.length > 0) ||
		(Array.isArray(entities.be_reconciliations) && entities.be_reconciliations.length > 0);
	if (hasReconcileRelevantChanges) {
		scheduleReconcileSummaryBroadcast(`catalog_${syncType}`);
	}
}

function getScheduledEntitiesFromEmber(emOverride?: any): {
	scheduledTransactions: any[];
	scheduledSubtransactions: any[];
} | null {
	try {
		let em = emOverride;
		if (!em) {
			const owner = getEmberOwner();
			const budgetService = owner?.lookup?.('service:budget');
			const bvm = budgetService?.budgetViewModel;
			em = bvm?.getEntityManager
				? bvm.getEntityManager()
				: bvm?.entityManager || budgetService?.entityManager;
		}
		if (!em) return null;

		const schedTxColl = getCollectionByName(em, 'scheduledTransactionsCollection');
		const schedSubTxColl = getCollectionByName(em, 'scheduledSubTransactionsCollection');
		const socDict = schedTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};

		const rawSchedTxs =
			em.getAllScheduledTransactions?.() || getEntitiesFromCollection(schedTxColl);
		const rawSchedSubTxs =
			em.getAllScheduledSubTransactions?.() || getEntitiesFromCollection(schedSubTxColl);

		if (!Array.isArray(rawSchedTxs)) return null;

		const scheduledTransactions = rawSchedTxs.map((e: any) => {
			let snake: any;
			if (e && typeof e.toServerObject === 'function') {
				snake = normalizeServerObjectDates({ ...e.toServerObject() });
			} else if (e && typeof e.toDatabaseObject === 'function') {
				snake = convertObjectKeysToSnakeCase({ ...e.toDatabaseObject() });
			} else if (e && typeof e === 'object') {
				snake = convertObjectKeysToSnakeCase({ ...e });
			} else {
				snake = convertObjectKeysToSnakeCase(e);
			}
			const id =
				getPropertyValue(e, 'entityId') || getPropertyValue(e, 'id') || snake.id || snake.entity_id;
			const socEntry = id ? socDict[id] : null;
			const date =
				extractDateStr(getPropertyValue(e, 'date')) ||
				extractDateStr(snake.date) ||
				extractDateStr(socEntry?.date);
			const dateNext =
				extractDateStr(getPropertyValue(e, 'dateNext')) ||
				extractDateStr(snake.date_next) ||
				extractDateStr(socEntry?.date_next);
			const amount = getPropertyValue(e, 'amount') ?? snake.amount ?? socEntry?.amount;
			const frequency = getPropertyValue(e, 'frequency') ?? snake.frequency ?? socEntry?.frequency;
			const memo = getPropertyValue(e, 'memo') ?? snake.memo ?? socEntry?.memo;
			const isTombstone = Boolean(
				getPropertyValue(e, 'isTombstone') ??
				getPropertyValue(e, 'is_tombstone') ??
				snake.is_tombstone ??
				socEntry?.is_tombstone
			);
			const subCatId =
				getPropertyValue(e, 'entitiesSubcategoryId') ??
				getPropertyValue(e, 'subCategoryId') ??
				snake.entities_subcategory_id ??
				snake.sub_category_id ??
				socEntry?.entities_subcategory_id;
			const payeeId =
				getPropertyValue(e, 'entitiesPayeeId') ??
				getPropertyValue(e, 'payeeId') ??
				snake.entities_payee_id ??
				snake.payee_id ??
				socEntry?.entities_payee_id;
			const accountId =
				getPropertyValue(e, 'entitiesAccountId') ??
				getPropertyValue(e, 'accountId') ??
				snake.entities_account_id ??
				snake.account_id ??
				socEntry?.entities_account_id;
			const transferAccountId =
				getPropertyValue(e, 'transferAccountId') ??
				snake.transfer_account_id ??
				socEntry?.transfer_account_id;

			let upcomingInstances = snake.upcoming_instances;
			if (
				!upcomingInstances ||
				(Array.isArray(upcomingInstances) && upcomingInstances.length === 0)
			) {
				const liveUpcoming = getPropertyValue(e, 'upcomingInstances');
				if (Array.isArray(liveUpcoming) && liveUpcoming.length > 0) {
					upcomingInstances = liveUpcoming.map((d: any) => extractDateStr(d)).filter(Boolean);
				} else if (socEntry?.upcoming_instances) {
					upcomingInstances = socEntry.upcoming_instances;
				}
			}

			return {
				...(socEntry || {}),
				...snake,
				...(id ? { id } : {}),
				...(date ? { date } : {}),
				...(dateNext ? { date_next: dateNext } : {}),
				...(amount !== undefined && amount !== null ? { amount } : {}),
				...(frequency !== undefined && frequency !== null ? { frequency } : {}),
				...(memo !== undefined && memo !== null ? { memo } : {}),
				is_tombstone: isTombstone,
				...(subCatId !== undefined ? { entities_subcategory_id: subCatId } : {}),
				...(payeeId !== undefined ? { entities_payee_id: payeeId } : {}),
				...(accountId !== undefined ? { entities_account_id: accountId } : {}),
				...(transferAccountId !== undefined ? { transfer_account_id: transferAccountId } : {}),
				...(upcomingInstances !== undefined ? { upcoming_instances: upcomingInstances } : {})
			};
		});

		const scheduledSubtransactions = (Array.isArray(rawSchedSubTxs) ? rawSchedSubTxs : []).map(
			(st: any) => {
				let snake: any;
				if (st && typeof st.toServerObject === 'function') {
					snake = normalizeServerObjectDates({ ...st.toServerObject() });
				} else if (st && typeof st.toDatabaseObject === 'function') {
					snake = convertObjectKeysToSnakeCase({ ...st.toDatabaseObject() });
				} else if (st && typeof st === 'object') {
					snake = convertObjectKeysToSnakeCase({ ...st });
				} else {
					snake = convertObjectKeysToSnakeCase(st);
				}
				const id =
					getPropertyValue(st, 'entityId') ||
					getPropertyValue(st, 'id') ||
					snake.id ||
					snake.entity_id;
				const amount = getPropertyValue(st, 'amount') ?? snake.amount;
				const memo = getPropertyValue(st, 'memo') ?? snake.memo;
				const isTombstone = Boolean(
					getPropertyValue(st, 'isTombstone') ??
					getPropertyValue(st, 'is_tombstone') ??
					snake.is_tombstone
				);
				const subCatId =
					getPropertyValue(st, 'entitiesSubcategoryId') ??
					getPropertyValue(st, 'subCategoryId') ??
					snake.entities_subcategory_id ??
					snake.sub_category_id;
				const parentId =
					getPropertyValue(st, 'entitiesScheduledTransactionId') ??
					getPropertyValue(st, 'scheduledTransactionId') ??
					getPropertyValue(st, 'entitiesTransactionId') ??
					getPropertyValue(st, 'transactionId') ??
					snake.entities_scheduled_transaction_id ??
					snake.scheduled_transaction_id ??
					snake.entities_transaction_id;

				return {
					...snake,
					...(id ? { id } : {}),
					...(amount !== undefined && amount !== null ? { amount } : {}),
					...(memo !== undefined && memo !== null ? { memo } : {}),
					is_tombstone: isTombstone,
					...(subCatId !== undefined ? { entities_subcategory_id: subCatId } : {}),
					...(parentId ? { entities_scheduled_transaction_id: parentId } : {})
				};
			}
		);

		return {
			scheduledTransactions,
			scheduledSubtransactions
		};
	} catch (e) {
		return null;
	}
}

function scrapeEmberMemory(em: any, includeTransactions = true): any {
	const scrapeStart = performance.now();
	try {
		const mcbColl = getCollectionByName(em, 'monthlySubCategoryBudgetsCollection');
		const mcbcColl = getCollectionByName(em, 'monthlySubCategoryBudgetCalculationsCollection');

		const masterCategories = serializeEntities(em.getAllMasterCategories?.() || []);
		const subcategories = serializeEntities(em.getAllSubCategories?.() || []);
		const budgets = serializeEntities(getEntitiesFromCollection(mcbColl));

		if (masterCategories.length === 0 || subcategories.length === 0 || budgets.length === 0) {
			bridgeLog.warn('ember_scrape_incomplete', {
				masterCategories: masterCategories.length,
				subcategories: subcategories.length,
				budgets: budgets.length
			});
			return null;
		}

		const result: any = {
			be_transactions: includeTransactions
				? serializeEntities(em.getAllTransactions?.() || [])
				: [],
			be_subtransactions: includeTransactions
				? serializeEntities(em.getAllSubTransactions?.() || [])
				: [],
			be_monthly_budgets: serializeEntities(em.getAllMonthlyBudgets?.() || []),
			be_monthly_budget_calculations: serializeEntities(
				em.getAllMonthlyBudgetCalculations?.() || []
			),
			be_subcategories: subcategories,
			be_master_categories: masterCategories,
			be_accounts: includeTransactions ? serializeEntities(em.getAllAccounts?.() || []) : [],
			be_payees: includeTransactions ? serializeEntities(em.getAllPayees?.() || []) : [],
			be_scheduled_transactions: includeTransactions
				? serializeEntities(em.getAllScheduledTransactions?.() || [])
				: [],
			be_scheduled_subtransactions: includeTransactions
				? serializeEntities(em.getAllScheduledSubTransactions?.() || [])
				: [],
			be_monthly_subcategory_budgets: budgets,
			be_monthly_subcategory_budget_calculations: serializeEntities(
				getEntitiesFromCollection(mcbcColl)
			)
		};

		const snakeCaseResult = convertObjectKeysToSnakeCase(result);

		bridgeLog.metric('bridge.ember_scrape_ms', performance.now() - scrapeStart, {
			includeTxs: includeTransactions,
			mcbs: budgets.length,
			txs: result.be_transactions.length,
			cats: subcategories.length
		});

		return {
			changed_entities: snakeCaseResult,
			server_knowledge: -1
		};
	} catch (e) {
		bridgeLog.warn('ember_scrape_failed', { reason: getErrorMessage(e) });
		return null;
	}
}

// ─── Server Object Collection (SOC) Reconciliation ────────────────────────────

let socReconcileTimer: ReturnType<typeof setTimeout> | null = null;
let socRetryCount = 0;
let lastSocReconciledBudget = '';
let lastSocReconciledFingerprint = '';
let lastSocReconciledTimestamp = 0;

function scheduleSocReconciliation(delay = 100, reason = 'backfill_xhr_completion') {
	if (socReconcileTimer) clearTimeout(socReconcileTimer);
	socReconcileTimer = setTimeout(() => {
		triggerSocReconciliation(reason);
	}, delay);
}

interface SocScrapeOptions {
	includeTransactions?: boolean;
	skipHistoricalMcbs?: boolean;
	activeCutoffMonth?: string;
	txCutoffDate?: string;
	minEntityKnowledge?: number;
	onlyTransactions?: boolean;
}

function getActiveCutoffMonthPrefix(now = new Date()): string {
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 12, 1);
	return `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, '0')}`;
}

function getActive24mCutoffMonthPrefix(now = new Date()): string {
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 24, 1);
	return `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, '0')}`;
}

function hasNewerNumericKnowledge(item: any, minKnowledge: number): boolean {
	if (!minKnowledge || minKnowledge <= 0 || !item || typeof item !== 'object') return false;
	const candidates = [
		item.server_knowledge,
		item.serverKnowledge,
		item.knowledge,
		item.entity_version,
		item.entityVersion,
		getPropertyValue(item, 'serverKnowledge'),
		getPropertyValue(item, 'knowledge'),
		getPropertyValue(item, 'entityVersion')
	];
	for (const c of candidates) {
		if (typeof c === 'number' && Number.isFinite(c) && c > minKnowledge) {
			return true;
		}
	}
	return false;
}

function normalizeSocEntityDate(d: unknown): string {
	if (!d) return '';
	if (typeof d === 'string') return d;
	if (typeof d === 'object') {
		const dateObj = d as {
			toISOString?: () => string;
			toUTCMidnightISOString?: () => string;
			format?: (fmt?: string) => string;
		};
		if (typeof dateObj.toISOString === 'function') {
			try {
				const iso = dateObj.toISOString();
				if (typeof iso === 'string' && iso) return iso;
			} catch {}
		}
		if (typeof dateObj.toUTCMidnightISOString === 'function') {
			try {
				const iso = dateObj.toUTCMidnightISOString();
				if (typeof iso === 'string' && iso) return iso;
			} catch {}
		}
		if (typeof dateObj.format === 'function') {
			try {
				const formatted = dateObj.format('YYYY-MM-DD');
				if (typeof formatted === 'string' && formatted) return formatted;
			} catch {}
		}
	}
	const str = String(d ?? '');
	return str === '[object Object]' ? '' : str;
}

function shouldIncludeSocTxEntity(
	dictKey: string,
	val: any,
	txCutoffDate: string,
	minEntityKnowledge: number,
	includedTxIds: Set<string> | null
): boolean {
	if (!val || typeof val !== 'object') return false;
	if (!txCutoffDate) return true;
	const rawDate = val.date !== undefined ? val.date : getPropertyValue(val, 'date');
	const txDate = normalizeSocEntityDate(rawDate);
	const isTomb =
		val.is_tombstone === true ||
		val.isTombstone === true ||
		getPropertyValue(val, 'isTombstone') === true;
	const keep =
		!txDate ||
		txDate >= txCutoffDate ||
		isTomb ||
		hasNewerNumericKnowledge(val, minEntityKnowledge);
	if (keep && includedTxIds) {
		const id =
			val.id || val.entity_id || val.entityId || getPropertyValue(val, 'entityId') || dictKey;
		if (typeof id === 'string' && id) includedTxIds.add(id);
	}
	return keep;
}

function shouldIncludeSocSubTxEntity(
	val: any,
	minEntityKnowledge: number,
	includedTxIds: Set<string> | null
): boolean {
	if (!val || typeof val !== 'object') return false;
	if (!includedTxIds) return true;
	const parentId =
		val.entities_transaction_id ||
		val.entitiesTransactionId ||
		val.transaction_id ||
		val.transactionId ||
		getPropertyValue(val, 'entitiesTransactionId') ||
		getPropertyValue(val, 'transactionId') ||
		'';
	const isTomb =
		val.is_tombstone === true ||
		val.isTombstone === true ||
		getPropertyValue(val, 'isTombstone') === true;
	return (
		(typeof parentId === 'string' && includedTxIds.has(parentId)) ||
		isTomb ||
		hasNewerNumericKnowledge(val, minEntityKnowledge)
	);
}

function extractMcbMonthPrefixFromId(rawId: unknown): string {
	if (typeof rawId !== 'string' || !rawId) return '';
	const firstSlash = rawId.indexOf('/');
	if (firstSlash === -1) return '';
	const prefix = rawId.slice(firstSlash + 1, firstSlash + 8);
	return prefix.length === 7 ? prefix : '';
}

function scrapeServerObjectCollections(
	em: any,
	optionsOrIncludeTxs: boolean | SocScrapeOptions = true
): any {
	try {
		const opts: SocScrapeOptions =
			typeof optionsOrIncludeTxs === 'boolean'
				? { includeTransactions: optionsOrIncludeTxs }
				: optionsOrIncludeTxs;
		const onlyTransactions = Boolean(opts.onlyTransactions);
		const includeTransactions = onlyTransactions || (opts.includeTransactions ?? true);
		const skipHistoricalMcbs = Boolean(opts.skipHistoricalMcbs);
		const mcbCutoffMonth = skipHistoricalMcbs
			? opts.activeCutoffMonth || getActiveCutoffMonthPrefix()
			: '';
		const txCutoffDate = opts.txCutoffDate || '';
		const minEntityKnowledge = opts.minEntityKnowledge ?? 0;

		const mcbColl = em.budgetSourceCollections?.map?.['monthlySubCategoryBudgetsCollection'];
		const mcbcColl =
			em.budgetCalcCollections?.map?.['monthlySubCategoryBudgetCalculationsCollection'];
		const mbColl = em.budgetSourceCollections?.map?.['monthlyBudgetsCollection'];
		const mbcColl = em.budgetCalcCollections?.map?.['monthlyBudgetCalculationsCollection'];
		const catColl = em.budgetSourceCollections?.map?.['subCategoriesCollection'];
		const groupColl = em.budgetSourceCollections?.map?.['masterCategoriesCollection'];
		const txColl = em.budgetSourceCollections?.map?.['transactionsCollection'];
		const subTxColl = em.budgetSourceCollections?.map?.['subTransactionsCollection'];
		const payeeColl = em.budgetSourceCollections?.map?.['payeesCollection'];
		const accColl = em.budgetSourceCollections?.map?.['accountsCollection'];
		const schedTxColl = em.budgetSourceCollections?.map?.['scheduledTransactionsCollection'];
		const schedSubTxColl = em.budgetSourceCollections?.map?.['scheduledSubTransactionsCollection'];

		const mergeDefinedFields = (base: Record<string, any> | undefined, overlay: any) => {
			if (!base) return overlay;
			const merged: Record<string, any> = { ...base };
			for (const [k, v] of Object.entries(overlay || {})) {
				if (v !== undefined) {
					merged[k] = v;
				}
			}
			return merged;
		};

		const isHistoricalMcbId = (rawId: unknown, minCutoff: string): boolean => {
			if (!minCutoff) return false;
			const prefix = extractMcbMonthPrefixFromId(rawId);
			return prefix.length === 7 && prefix < minCutoff;
		};

		const mergeSocAndLiveCollection = (
			coll: any,
			convertSnake = true,
			minCutoff = '',
			shouldIncludeSocItem?: (dictKey: string, val: any) => boolean
		) => {
			const socSource: Record<string, any> =
				coll?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			let mergedDict: Record<string, any>;
			if (!minCutoff && !shouldIncludeSocItem) {
				mergedDict = { ...socSource };
			} else {
				mergedDict = {};
				for (const [dictKey, val] of Object.entries(socSource)) {
					if (shouldIncludeSocItem) {
						if (!shouldIncludeSocItem(dictKey, val)) continue;
					} else {
						const checkId = dictKey || val?.id || val?.entity_id || val?.entityId;
						if (
							isHistoricalMcbId(checkId, minCutoff) &&
							!hasNewerNumericKnowledge(val, minEntityKnowledge)
						) {
							continue;
						}
					}
					mergedDict[dictKey] = val;
				}
			}

			const liveDict: Record<string, any> = coll?.collectionByEntityId?.dictionaryObj || {};
			let rawLive: any[];
			if (shouldIncludeSocItem) {
				rawLive = [];
				for (const [liveKey, item] of Object.entries(liveDict)) {
					if (shouldIncludeSocItem(liveKey, item)) {
						rawLive.push(item);
					}
				}
			} else if (minCutoff) {
				rawLive = Object.values(liveDict).filter((item: any) => {
					const rawId = item?.entityId || item?.id || item?.entity_id;
					return (
						!isHistoricalMcbId(rawId, minCutoff) ||
						hasNewerNumericKnowledge(item, minEntityKnowledge)
					);
				});
			} else {
				rawLive = Object.values(liveDict);
			}

			const liveItems = convertSnake
				? convertObjectKeysToSnakeCase(serializeEntities(rawLive))
				: rawLive.map((item: any) => (item?.toServerObject ? item.toServerObject() : item));
			for (const item of liveItems) {
				const key = item?.id || item?.entity_id || item?.entityId;
				if (key && typeof item === 'object') {
					if (shouldIncludeSocItem) {
						if (!shouldIncludeSocItem(key, item)) continue;
					} else if (
						minCutoff &&
						isHistoricalMcbId(key, minCutoff) &&
						!hasNewerNumericKnowledge(item, minEntityKnowledge)
					) {
						continue;
					}
					mergedDict[key] = mergeDefinedFields(mergedDict[key], item);
				}
			}
			return Object.values(mergedDict);
		};

		const mcbs = onlyTransactions ? [] : mergeSocAndLiveCollection(mcbColl, true, mcbCutoffMonth);
		const mcbcs = onlyTransactions ? [] : mergeSocAndLiveCollection(mcbcColl, true, mcbCutoffMonth);

		if (mcbs.length > 0) {
			cacheBudgetedValues(mcbs);
		}

		const monthlyBudgets = onlyTransactions ? [] : mergeSocAndLiveCollection(mbColl, true);
		const monthlyBudgetCalculations = onlyTransactions
			? []
			: mergeSocAndLiveCollection(mbcColl, true);
		const masterCategories = onlyTransactions ? [] : mergeSocAndLiveCollection(groupColl, true);
		const subcategories = onlyTransactions ? [] : mergeSocAndLiveCollection(catColl, true);

		const includedTxIds = txCutoffDate ? new Set<string>() : null;
		const transactions = includeTransactions
			? mergeSocAndLiveCollection(
					txColl,
					false,
					'',
					txCutoffDate
						? (dictKey, val) =>
								shouldIncludeSocTxEntity(
									dictKey,
									val,
									txCutoffDate,
									minEntityKnowledge,
									includedTxIds
								)
						: undefined
				)
			: [];
		if (includedTxIds) {
			for (const t of transactions) {
				const id = t?.id || t?.entity_id || t?.entityId;
				if (typeof id === 'string' && id) includedTxIds.add(id);
			}
		}
		const subtransactions = includeTransactions
			? mergeSocAndLiveCollection(
					subTxColl,
					false,
					'',
					includedTxIds
						? (_dictKey, val) => shouldIncludeSocSubTxEntity(val, minEntityKnowledge, includedTxIds)
						: undefined
				)
			: [];
		const payees = onlyTransactions ? [] : mergeSocAndLiveCollection(payeeColl, false);
		const accounts = onlyTransactions ? [] : mergeSocAndLiveCollection(accColl, false);
		const liveSched = onlyTransactions ? null : getScheduledEntitiesFromEmber(em);
		const scheduledTransactions = onlyTransactions
			? []
			: liveSched?.scheduledTransactions ||
				convertObjectKeysToSnakeCase(
					serializeEntities(Object.values(schedTxColl?.collectionByEntityId?.dictionaryObj || {}))
				);
		const scheduledSubtransactions = onlyTransactions
			? []
			: liveSched?.scheduledSubtransactions ||
				convertObjectKeysToSnakeCase(
					serializeEntities(
						Object.values(schedSubTxColl?.collectionByEntityId?.dictionaryObj || {})
					)
				);

		const serverKnowledge =
			em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
		const deviceKnowledge =
			em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0;

		const budgetVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
		const budgetId = capturedBudgetId || extractBudgetVersionFromPage();
		const activeUserId = capturedActiveUserId || extractActiveUserIdFromDOM();

		return {
			masterCategories,
			subcategories,
			mcbs,
			mcbcs,
			monthlyBudgets,
			monthlyBudgetCalculations,
			transactions,
			subtransactions,
			payees,
			accounts,
			scheduledTransactions,
			scheduledSubtransactions,
			isFullScheduledSnapshot: Boolean(liveSched),
			budgetVersionId,
			budgetId,
			activeUserId,
			serverKnowledge,
			deviceKnowledge,
			syncType: 'backfill',
			source: 'ember_soc_reconcile'
		};
	} catch (e: unknown) {
		bridgeLog.warn('soc_scrape_failed', { reason: getErrorMessage(e) });
		return null;
	}
}

function dispatchSocPayload(
	payload: Record<string, any>,
	isBackfillSnapshot: boolean,
	skipHistoricalMcbs = false,
	options: { hasTrailingBackfillBatch?: boolean; onDrained?: () => void } = {}
): number {
	const postStart = performance.now();
	const hasTrailingBackfillBatch = Boolean(options.hasTrailingBackfillBatch);
	const onDrained = options.onDrained;
	const mcbs: any[] = Array.isArray(payload.mcbs) ? payload.mcbs : [];
	const mcbcs: any[] = Array.isArray(payload.mcbcs) ? payload.mcbcs : [];
	const transactions: any[] = Array.isArray(payload.transactions) ? payload.transactions : [];
	const subtransactions: any[] = Array.isArray(payload.subtransactions)
		? payload.subtransactions
		: [];

	const CHUNK_THRESHOLD = 2500;
	const CHUNK_SIZE = 3000;
	const needsChunking =
		skipHistoricalMcbs || mcbs.length > CHUNK_THRESHOLD || transactions.length > CHUNK_THRESHOLD;

	const nonBackfillSyncType =
		payload.source === 'ember_soc_reconcile'
			? 'soc_reconcile'
			: payload.syncType && payload.syncType !== 'backfill'
				? payload.syncType
				: 'delta';

	if (!needsChunking) {
		const singlePayload = { ...payload };
		if (hasTrailingBackfillBatch) {
			delete singlePayload.backfillWatermarkMeta;
		}
		postBudgetDataResponse({
			...singlePayload,
			syncType: isBackfillSnapshot ? 'backfill' : nonBackfillSyncType,
			...(isBackfillSnapshot && hasTrailingBackfillBatch ? { isBackfillChunk: true } : {})
		});
		onDrained?.();
		return Math.round((performance.now() - postStart) * 10) / 10;
	}

	// Phase 1: deliver metadata, categories, scheduled entities, and active ±12m mcbs/mcbcs fast (<25ms)
	const now = new Date();
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 12, 1);
	const maxActiveDate = new Date(now.getFullYear(), now.getMonth() + 13, 1);
	const minMonthPrefix = `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, '0')}`;
	const maxMonthPrefix = `${maxActiveDate.getFullYear()}-${String(maxActiveDate.getMonth() + 1).padStart(2, '0')}`;

	const extractMonthPrefix = (item: any): string => {
		const id = String(item?.id || item?.entity_id || item?.entityId || '');
		const parts = id.split('/');
		return parts.length >= 2 ? parts[1] : '';
	};

	const isWithinActiveWindow = (item: any): boolean => {
		const prefix = extractMonthPrefix(item);
		if (!prefix || prefix.length < 7) return true;
		return prefix >= minMonthPrefix && prefix <= maxMonthPrefix;
	};

	const activeMcbs: any[] = [];
	const histMcbs: any[] = [];
	for (const m of mcbs) {
		if (isWithinActiveWindow(m)) activeMcbs.push(m);
		else if (!skipHistoricalMcbs) histMcbs.push(m);
	}
	const activeMcbcs: any[] = [];
	const histMcbcs: any[] = [];
	for (const c of mcbcs) {
		if (isWithinActiveWindow(c)) activeMcbcs.push(c);
		else if (!skipHistoricalMcbs) histMcbcs.push(c);
	}

	// Sort historical mcbs/mcbcs by month so each 3,000-row chunk has a tight contiguous index range;
	// skip JS sorting of 20k+ transactions since Dexie indexes by [budget_id+date].
	if (histMcbs.length > 1) {
		histMcbs.sort((a, b) => {
			const ma = extractMonthPrefix(a);
			const mb = extractMonthPrefix(b);
			return ma < mb ? -1 : ma > mb ? 1 : 0;
		});
	}
	if (histMcbcs.length > 1) {
		histMcbcs.sort((a, b) => {
			const ma = extractMonthPrefix(a);
			const mb = extractMonthPrefix(b);
			return ma < mb ? -1 : ma > mb ? 1 : 0;
		});
	}

	const expectedBudgetId = payload.budgetVersionId || payload.budgetId || '';
	const baseMeta = {
		budgetVersionId: payload.budgetVersionId,
		budgetId: payload.budgetId,
		activeUserId: payload.activeUserId,
		serverKnowledge: payload.serverKnowledge,
		deviceKnowledge: payload.deviceKnowledge,
		source: payload.source
	};

	// Build remaining async historical chunks before deciding if Phase 1 is already complete
	const chunkSyncType = isBackfillSnapshot ? 'backfill' : nonBackfillSyncType;
	const chunks: Array<Record<string, any>> = [];
	const histMcbTotal = Math.max(histMcbs.length, histMcbcs.length);
	for (let i = 0; i < histMcbTotal; i += CHUNK_SIZE) {
		chunks.push({
			...baseMeta,
			mcbs: histMcbs.slice(i, i + CHUNK_SIZE),
			mcbcs: histMcbcs.slice(i, i + CHUNK_SIZE),
			syncType: chunkSyncType,
			...(isBackfillSnapshot ? { isBackfillChunk: true } : {})
		});
	}
	for (let i = 0; i < transactions.length; i += CHUNK_SIZE) {
		chunks.push({
			...baseMeta,
			transactions: transactions.slice(i, i + CHUNK_SIZE),
			subtransactions: [],
			syncType: chunkSyncType,
			...(isBackfillSnapshot ? { isBackfillChunk: true } : {})
		});
	}
	for (let i = 0; i < subtransactions.length; i += CHUNK_SIZE) {
		chunks.push({
			...baseMeta,
			transactions: [],
			subtransactions: subtransactions.slice(i, i + CHUNK_SIZE),
			syncType: chunkSyncType,
			...(isBackfillSnapshot ? { isBackfillChunk: true } : {})
		});
	}

	const hasCategorySnapshot =
		Array.isArray(payload.masterCategories) &&
		payload.masterCategories.length > 0 &&
		Array.isArray(payload.subcategories) &&
		payload.subcategories.length > 0;

	if (chunks.length === 0) {
		const singlePayload = { ...payload };
		if (hasTrailingBackfillBatch) {
			delete singlePayload.backfillWatermarkMeta;
		}
		postBudgetDataResponse({
			...singlePayload,
			mcbs: activeMcbs,
			mcbcs: activeMcbcs,
			transactions: [],
			subtransactions: [],
			...(hasCategorySnapshot ? { isCategorySnapshot: true } : {}),
			syncType: isBackfillSnapshot ? 'backfill' : nonBackfillSyncType,
			...(isBackfillSnapshot && hasTrailingBackfillBatch ? { isBackfillChunk: true } : {})
		});
		onDrained?.();
		return Math.round((performance.now() - postStart) * 10) / 10;
	}

	// Mark final historical chunk as final backfill chunk and carry backfillWatermarkMeta on it
	// unless a trailing backfill batch (e.g. yielded cold-start transactions) follows this pump.
	const watermarkMeta = payload.backfillWatermarkMeta;
	const phase1Payload = { ...payload };
	delete phase1Payload.backfillWatermarkMeta;

	if (isBackfillSnapshot && !hasTrailingBackfillBatch) {
		chunks[chunks.length - 1].syncType = 'backfill';
		delete chunks[chunks.length - 1].isBackfillChunk;
		if (watermarkMeta) {
			chunks[chunks.length - 1].backfillWatermarkMeta = watermarkMeta;
		}
	}

	const hasPhase1Entities =
		activeMcbs.length > 0 ||
		activeMcbcs.length > 0 ||
		hasCategorySnapshot ||
		(Array.isArray(phase1Payload.monthlyBudgets) && phase1Payload.monthlyBudgets.length > 0) ||
		(Array.isArray(phase1Payload.accounts) && phase1Payload.accounts.length > 0) ||
		(Array.isArray(phase1Payload.payees) && phase1Payload.payees.length > 0);
	if (hasPhase1Entities) {
		postBudgetDataResponse({
			...phase1Payload,
			mcbs: activeMcbs,
			mcbcs: activeMcbcs,
			transactions: [],
			subtransactions: [],
			...(hasCategorySnapshot ? { isCategorySnapshot: true } : {}),
			syncType: isBackfillSnapshot ? 'backfill' : nonBackfillSyncType,
			...(isBackfillSnapshot ? { isBackfillChunk: true } : {})
		});
	}
	const phase1PostMs = Math.round((performance.now() - postStart) * 10) / 10;

	const CHUNK_PACE_MS = 120;
	let idx = 0;
	const pumpNextChunk = () => {
		if (idx >= chunks.length) return;
		const currentActive =
			capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
		if (expectedBudgetId && currentActive && currentActive !== expectedBudgetId) {
			return;
		}
		postBudgetDataResponse(chunks[idx]);
		idx++;
		if (idx < chunks.length) {
			const t = setTimeout(pumpNextChunk, CHUNK_PACE_MS);
			chunkDispatchTimers.push(t);
		} else {
			onDrained?.();
		}
	};
	const firstTimer = setTimeout(pumpNextChunk, CHUNK_PACE_MS);
	chunkDispatchTimers.push(firstTimer);

	return phase1PostMs;
}

function triggerSocReconciliation(reason = 'backfill_complete') {
	if (socReconcileTimer) {
		clearTimeout(socReconcileTimer);
		socReconcileTimer = null;
	}
	tryHookUndoRedo();
	try {
		const currentBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
		if (reason === 'periodic_watchdog') {
			if (!hasSvelteListenerConnected) return;
			if (currentBudget && socBackfillReconciledBudget === currentBudget) return;
			if (nativeBackfillInFlight) return;
			if (
				inFlightOrSeenNativeBootstrap &&
				nativeBackfillCompletedBudget !== currentBudget &&
				Date.now() - nativeBootstrapSeenAt < 20_000
			) {
				return;
			}
		}

		const owner = getEmberOwner();
		if (!owner) {
			bridgeLog.warn('soc_reconcile_owner_missing', { reason });
			return;
		}
		const budgetService = owner.lookup?.('service:budget');
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager
			? bvm.getEntityManager()
			: bvm?.entityManager || budgetService?.entityManager;
		if (!em) {
			if (socRetryCount < 25) {
				socRetryCount++;
				scheduleSocReconciliation(200, reason);
			}
			return;
		}

		const mcbColl = em.budgetSourceCollections?.map?.['monthlySubCategoryBudgetsCollection'];
		const socDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj;
		const socCount = socDict ? Object.keys(socDict).length : 0;
		const liveMcbCount = Object.keys(mcbColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const catColl = em.budgetSourceCollections?.map?.['subCategoriesCollection'];
		const catCount =
			Object.keys(catColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length +
			Object.keys(catColl?.collectionByEntityId?.dictionaryObj || {}).length;

		if (
			socCount === 0 ||
			catCount === 0 ||
			(currentBudget !== '' && activeBackfillBudgetId === currentBudget)
		) {
			if (socRetryCount < 25) {
				socRetryCount++;
				scheduleSocReconciliation(250, reason);
				return;
			}
		}

		const txColl = getCollectionByName(em, 'transactionsCollection');
		const txSocLen = Object.keys(
			txColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}
		).length;
		const txLiveLen = Object.keys(txColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const txTotalCount = Math.max(txSocLen, txLiveLen);
		const subTxColl = getCollectionByName(em, 'subTransactionsCollection');
		const subTxSocLen = Object.keys(
			subTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}
		).length;
		const subTxLiveLen = Object.keys(subTxColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const subTxTotalCount = Math.max(subTxSocLen, subTxLiveLen);
		const serverKnowledge =
			em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
		const deviceKnowledge =
			em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0;
		const txFingerprint = `${currentBudget}:${txTotalCount}:${subTxTotalCount}`;
		const socFingerprint =
			reason === 'periodic_watchdog'
				? `${socCount}:${catCount}:${txFingerprint}:${serverKnowledge}`
				: `${socCount}:${catCount}:${txFingerprint}:${serverKnowledge}:${deviceKnowledge}`;

		socRetryCount = 0;

		if (
			lastSocReconciledBudget === currentBudget &&
			lastSocReconciledFingerprint === socFingerprint &&
			(reason === 'periodic_watchdog' || Date.now() - lastSocReconciledTimestamp < 5000)
		) {
			return;
		}

		const wmMatchesBudget = Boolean(
			clientBackfillWatermark &&
			currentBudget &&
			clientBackfillWatermark.budgetId === currentBudget &&
			serverKnowledge > 0 &&
			serverKnowledge >= clientBackfillWatermark.serverKnowledge
		);
		const wmExactKnowledge =
			wmMatchesBudget && clientBackfillWatermark!.serverKnowledge === serverKnowledge;
		const wmSkipTxs = wmExactKnowledge;
		const wmSkipHistMcbs = wmMatchesBudget;

		const includeTransactions =
			!wmSkipTxs &&
			(wmMatchesBudget ||
				socReconciledTxsBudget !== currentBudget ||
				txTotalCount - socReconciledTxCount > 100);
		const activeCutoffMonth = wmExactKnowledge
			? getActiveCutoffMonthPrefix()
			: getActive24mCutoffMonthPrefix();
		const txCutoffDate = wmMatchesBudget && !wmExactKnowledge ? `${activeCutoffMonth}-01` : '';
		const minEntityKnowledge = wmMatchesBudget ? clientBackfillWatermark!.serverKnowledge : 0;

		const isBackfillSnapshot =
			reason === 'backfill_xhr_completion' ||
			reason === 'backfill_fetch_completion' ||
			(socCount > liveMcbCount && socCount > 0) ||
			(Boolean(currentBudget) && nativeBackfillCompletedBudget === currentBudget);

		const shouldYieldTxScrape = includeTransactions && txTotalCount > 1500;

		const scrapeStart = performance.now();
		const payload = scrapeServerObjectCollections(em, {
			includeTransactions: shouldYieldTxScrape ? false : includeTransactions,
			skipHistoricalMcbs: wmSkipHistMcbs,
			activeCutoffMonth,
			txCutoffDate,
			minEntityKnowledge
		});
		if (!payload) return;
		const scrapeMs = performance.now() - scrapeStart;

		const watermarkMeta =
			isBackfillSnapshot && serverKnowledge > 0
				? {
						serverKnowledge,
						txCount: txTotalCount,
						subTxCount: subTxTotalCount,
						mcbCount: socCount
					}
				: undefined;
		if (watermarkMeta && !shouldYieldTxScrape) {
			payload.backfillWatermarkMeta = watermarkMeta;
		}

		lastSocReconciledBudget = currentBudget;
		lastSocReconciledFingerprint = socFingerprint;
		lastSocReconciledTimestamp = Date.now();
		lastSocServerKnowledge = serverKnowledge || 0;

		if (isBackfillSnapshot && currentBudget) {
			socBackfillReconciledBudget = currentBudget;
			clearWatchdogTimers();
		}
		if ((includeTransactions || wmSkipTxs) && currentBudget) {
			socReconciledTxsBudget = currentBudget;
			socReconciledTxCount = txTotalCount;
		}

		bridgeLog.debug('soc_reconcile_dispatched', {
			mcbs: payload.mcbs.length,
			mcbcs: payload.mcbcs.length,
			monthlyBudgets: payload.monthlyBudgets.length,
			txs: payload.transactions.length,
			wmSkipTxs,
			wmSkipHistMcbs,
			yieldedTxs: shouldYieldTxScrape,
			reason
		});

		const expectedBudget = currentBudget;
		const scheduleYieldedTxScrape = () => {
			const TX_SLICE_SIZE = 1500;
			const sliceTxColl = getCollectionByName(em, 'transactionsCollection');
			const sliceSubTxColl = getCollectionByName(em, 'subTransactionsCollection');
			const txSocDict: Record<string, any> =
				sliceTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			const txLiveDict: Record<string, any> =
				sliceTxColl?.collectionByEntityId?.dictionaryObj || {};
			const subSocDict: Record<string, any> =
				sliceSubTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			const subLiveDict: Record<string, any> =
				sliceSubTxColl?.collectionByEntityId?.dictionaryObj || {};

			// Build deduplicated key lists once (lightweight reference pass), then materialize & post in
			// ~1,500-record time-sliced macrotasks without sorting 20k+ rows on the main thread.
			const txKeySet = new Set<string>(Object.keys(txSocDict));
			for (const k of Object.keys(txLiveDict)) txKeySet.add(k);
			const txKeys = Array.from(txKeySet);

			const subKeySet = new Set<string>(Object.keys(subSocDict));
			for (const k of Object.keys(subLiveDict)) subKeySet.add(k);
			const subKeys = Array.from(subKeySet);

			const baseMeta = {
				budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
				budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
				activeUserId: capturedActiveUserId || extractActiveUserIdFromDOM(),
				serverKnowledge:
					em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0,
				deviceKnowledge:
					em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0,
				source: 'ember_soc_reconcile'
			};
			const sliceSyncType = isBackfillSnapshot ? 'backfill' : 'soc_reconcile';
			const includedTxIds = txCutoffDate ? new Set<string>() : null;

			const materializeSlice = (
				keys: string[],
				start: number,
				end: number,
				socDict: Record<string, any>,
				liveDict: Record<string, any>,
				kind: 'tx' | 'subtx'
			): any[] => {
				const out: any[] = [];
				for (let i = start; i < end; i++) {
					const k = keys[i];
					const socVal = socDict[k];
					const liveRaw = liveDict[k];

					if (txCutoffDate) {
						const liveKeep =
							liveRaw !== undefined &&
							(kind === 'tx'
								? shouldIncludeSocTxEntity(
										k,
										liveRaw,
										txCutoffDate,
										minEntityKnowledge,
										includedTxIds
									)
								: shouldIncludeSocSubTxEntity(liveRaw, minEntityKnowledge, includedTxIds));
						const socKeep =
							!liveKeep &&
							socVal !== undefined &&
							(kind === 'tx'
								? shouldIncludeSocTxEntity(
										k,
										socVal,
										txCutoffDate,
										minEntityKnowledge,
										includedTxIds
									)
								: shouldIncludeSocSubTxEntity(socVal, minEntityKnowledge, includedTxIds));
						if (!liveKeep && !socKeep) {
							continue;
						}
					}

					if (liveRaw) {
						const liveVal =
							typeof liveRaw.toServerObject === 'function' ? liveRaw.toServerObject() : liveRaw;
						if (liveVal && typeof liveVal === 'object') {
							const candidate =
								!socVal || typeof socVal !== 'object'
									? liveVal
									: (() => {
											const merged: Record<string, any> = { ...socVal };
											for (const [fieldKey, fieldVal] of Object.entries(liveVal)) {
												if (fieldVal !== undefined) merged[fieldKey] = fieldVal;
											}
											return merged;
										})();
							if (includedTxIds && kind === 'tx') {
								const id = candidate.id || candidate.entity_id || candidate.entityId || k;
								if (typeof id === 'string' && id) includedTxIds.add(id);
							}
							out.push(candidate);
							continue;
						}
					}
					if (socVal && typeof socVal === 'object') {
						if (includedTxIds && kind === 'tx') {
							const id = socVal.id || socVal.entity_id || socVal.entityId || k;
							if (typeof id === 'string' && id) includedTxIds.add(id);
						}
						out.push(socVal);
					}
				}
				return out;
			};

			let txCursor = 0;
			let subCursor = 0;
			let totalScrapeMs = 0;
			let totalPostMs = 0;
			let totalTxSent = 0;
			let chunksSent = 0;

			const pumpNextSlice = () => {
				const activeNow =
					capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
				if (expectedBudget && activeNow && activeNow !== expectedBudget) return;

				const sliceStart = performance.now();
				let batchTxs: any[] = [];
				let batchSubs: any[] = [];

				if (txCursor < txKeys.length) {
					const nextEnd = Math.min(txCursor + TX_SLICE_SIZE, txKeys.length);
					batchTxs = materializeSlice(txKeys, txCursor, nextEnd, txSocDict, txLiveDict, 'tx');
					txCursor = nextEnd;
					totalTxSent += batchTxs.length;
				} else if (subCursor < subKeys.length) {
					const nextEnd = Math.min(subCursor + TX_SLICE_SIZE, subKeys.length);
					batchSubs = materializeSlice(
						subKeys,
						subCursor,
						nextEnd,
						subSocDict,
						subLiveDict,
						'subtx'
					);
					subCursor = nextEnd;
				}

				const isFinalSlice = txCursor >= txKeys.length && subCursor >= subKeys.length;
				const sliceScrapeMs = performance.now() - sliceStart;
				totalScrapeMs += sliceScrapeMs;

				if (batchTxs.length > 0 || batchSubs.length > 0 || isFinalSlice) {
					const pStart = performance.now();
					postBudgetDataResponse({
						...baseMeta,
						transactions: batchTxs,
						subtransactions: batchSubs,
						syncType: sliceSyncType,
						...(!isFinalSlice ? { isBackfillChunk: true } : {}),
						...(isBackfillSnapshot && isFinalSlice && watermarkMeta
							? { backfillWatermarkMeta: watermarkMeta }
							: {})
					});
					totalPostMs += performance.now() - pStart;
					chunksSent++;
				}

				if (!isFinalSlice) {
					const t = setTimeout(pumpNextSlice, 0);
					chunkDispatchTimers.push(t);
				} else {
					bridgeLog.metric('bridge.soc_scrape_ms', totalScrapeMs, {
						reason: `${reason}_tx_yielded`,
						includeTxs: true,
						wmSkipTxs: false,
						wmSkipHistMcbs: wmSkipHistMcbs,
						sliced: true,
						chunks: chunksSent,
						postMs: Math.round(totalPostMs * 10) / 10,
						mcbs: 0,
						txs: totalTxSent,
						cats: 0
					});
					scheduleReconcileSummaryBroadcast(`soc_${reason}`);
				}
			};

			const deferredTimer = setTimeout(pumpNextSlice, reason === 'fetch_budget_soc_ready' ? 0 : 50);
			chunkDispatchTimers.push(deferredTimer);
		};

		const postMs = dispatchSocPayload(
			payload,
			isBackfillSnapshot,
			wmSkipHistMcbs,
			shouldYieldTxScrape
				? {
						hasTrailingBackfillBatch: isBackfillSnapshot,
						onDrained: scheduleYieldedTxScrape
					}
				: undefined
		);
		bridgeLog.metric('bridge.soc_scrape_ms', scrapeMs, {
			reason,
			includeTxs: includeTransactions && !shouldYieldTxScrape,
			wmSkipTxs,
			wmSkipHistMcbs,
			postMs,
			mcbs: payload.mcbs.length,
			txs: payload.transactions.length,
			cats: payload.subcategories.length
		});

		if (!shouldYieldTxScrape && (includeTransactions || isBackfillSnapshot)) {
			scheduleReconcileSummaryBroadcast(`soc_${reason}`);
		}
	} catch (e: unknown) {
		bridgeLog.warn('soc_reconcile_error', { reason: getErrorMessage(e) });
	}
}

// ─── FETCH_BUDGET handler ─────────────────────────────────────────────────────
// Called when our Svelte app needs data (initial load).
// 1. If YNAB is already booted, we scrape the Ember memory store instantly (0ms network).
// 2. Otherwise, we wait for the early document_start interceptor to catch YNAB's native boot HTTP request.

let pendingBackfill = false;
let cachedPayloads: any[] = [];
let hasSvelteListenerConnected = false;
let currentUrm: any = null;
let notifyUndoRedoState: ((source: string) => void) | null = null;
let undoRedoScrapeTimer: ReturnType<typeof setTimeout> | null = null;
let isPerformingNativeUndo = false;
let isInsideUrmUndo = false;
let isInsideUrmRedo = false;
let lastUndoRedoSuppressedTransition = false;
let lastUndoRedoHadTxChange = false;
let nativeUndoTimer: ReturnType<typeof setTimeout> | null = null;

function isAdvancedPlanViewActive(): boolean {
	const container = document.getElementById('ynab-advanced-plan-container');
	return Boolean(container && container.style.visibility === 'visible');
}

function clearNativeUndoState() {
	isPerformingNativeUndo = false;
	clearPendingUndoTracking();
	if (nativeUndoTimer) {
		clearTimeout(nativeUndoTimer);
		nativeUndoTimer = null;
	}
}

function markNativeUndoStart() {
	isPerformingNativeUndo = true;
	if (nativeUndoTimer) clearTimeout(nativeUndoTimer);
	nativeUndoTimer = setTimeout(() => {
		isPerformingNativeUndo = false;
		nativeUndoTimer = null;
	}, 2000);
}

function handleFetchBudget(
	requestedBudgetId?: string,
	backfillWatermark?: BackfillWatermark | null
) {
	const fetchStart = performance.now();
	hasSvelteListenerConnected = true;
	tryHookUndoRedo();

	const activeBudget = requestedBudgetId || extractBudgetVersionFromPage();
	if (backfillWatermark !== undefined) {
		clientBackfillWatermark = backfillWatermark;
	}
	if (activeBudget) {
		capturedBudgetId = activeBudget;
		capturedBudgetVersionId = activeBudget;
		pendingSwitchFetchBudget = activeBudget;
	}

	const cachedBootstrapIdx = cachedPayloads.findIndex((p) => p.syncType === 'bootstrap');
	const hasCachedBootstrap = cachedBootstrapIdx !== -1;
	const hasNativeBootstrap = inFlightOrSeenNativeBootstrap || hasCachedBootstrap;
	const awaitingNativeBackfill =
		nativeBackfillInFlight ||
		(inFlightOrSeenNativeBootstrap &&
			Boolean(activeBudget) &&
			nativeBackfillCompletedBudget !== activeBudget);

	let emberScrapeSuccess = false;
	let hasHistoricalSoc = false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup('service:budget');
			if (budgetService && budgetService.budgetViewModel) {
				const bvm = budgetService.budgetViewModel;
				const bvmVersionId = bvm.budgetVersionId || bvm.get?.('budgetVersionId');
				if (activeBudget && bvmVersionId && bvmVersionId !== activeBudget) {
					bridgeLog.warn('fetch_budget_bvm_mismatch');
				} else {
					const em = bvm.getEntityManager
						? bvm.getEntityManager()
						: bvm?.entityManager || budgetService?.entityManager;
					if (em) {
						const mcbColl =
							em.budgetSourceCollections?.map?.['monthlySubCategoryBudgetsCollection'];
						const socDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj;
						const socCount = socDict ? Object.keys(socDict).length : 0;
						const liveMcbCount = Object.keys(
							mcbColl?.collectionByEntityId?.dictionaryObj || {}
						).length;
						hasHistoricalSoc = socCount > liveMcbCount && socCount > 0;

						if (
							!awaitingNativeBackfill &&
							socCount > 0 &&
							(!activeBudget || activeBackfillBudgetId !== activeBudget)
						) {
							bridgeLog.debug('fetch_budget_soc_ready', { socCount });
							triggerSocReconciliation('fetch_budget_soc_ready');
							emberScrapeSuccess = true;
						} else if (!hasCachedBootstrap) {
							const extracted = scrapeEmberMemory(em);
							if (extracted) {
								bridgeLog.debug('fetch_budget_ember_scraped');
								forwardCatalogResponse(extracted, '', 'ember_memory_ingest');
								emberScrapeSuccess = true;
							} else {
								bridgeLog.warn('fetch_budget_ember_scrape_null');
							}
						}
					} else {
						bridgeLog.warn('fetch_budget_entity_manager_null');
					}
				}
			} else {
				bridgeLog.warn('fetch_budget_bvm_missing');
			}
		} else {
			bridgeLog.warn('bridge.owner_missing', { op: 'handleFetchBudget' });
		}
	} catch (e) {
		bridgeLog.error('fetch_budget_ember_scrape_error', e);
	}

	if (cachedPayloads.length > 0) {
		bridgeLog.debug('fetch_budget_deliver_cached', { count: cachedPayloads.length });
		const alreadyReconciledBackfill =
			Boolean(activeBudget) && socBackfillReconciledBudget === activeBudget;
		for (const payload of cachedPayloads) {
			if (
				alreadyReconciledBackfill &&
				(payload.syncType === 'bootstrap' || payload.syncType === 'delta') &&
				(payload.serverKnowledge || 0) <= lastSocServerKnowledge
			) {
				bridgeLog.debug('fetch_budget_discard_superseded_cache', {
					syncType: payload.syncType
				});
				continue;
			}
			if (emberScrapeSuccess && payload.syncType === 'delta') {
				bridgeLog.debug('fetch_budget_discard_cached_delta');
				continue;
			}
			if (payload.source === 'extension_fetch' || payload.syncType === 'backfill') {
				dispatchSocPayload(payload, payload.syncType === 'backfill');
			} else {
				postBudgetDataResponse(payload);
			}
		}
		cachedPayloads = [];
	}

	// Trigger manual backfill ONLY when no native bootstrap/backfill occurred and SOC lacks history.
	if (!hasNativeBootstrap && !hasHistoricalSoc) {
		bridgeLog.debug('fetch_budget_trigger_manual_backfill');
		pendingBackfill = true;
		if (hasCapturedAuthHeaders && hasValidAuthHeaders(capturedHeaders)) {
			pendingBackfill = false;
			triggerBackfill();
		} else {
			bridgeLog.warn('bridge.auth_headers_missing', { op: 'handleFetchBudget' });
		}
	} else {
		bridgeLog.debug('fetch_budget_await_native_backfill');
	}

	if (!emberScrapeSuccess && !hasNativeBootstrap && !hasCachedBootstrap) {
		pendingFetchBudget = true;
	}

	bridgeLog.metric('bridge.fetch_budget_ms', performance.now() - fetchStart, {
		emberScrapeSuccess,
		hasNativeBootstrap
	});
}

// triggerBootstrap has been removed as it was redundant and slow.

let activeBackfillBudgetId = '';

function resetBudgetPartitionBridgeState(nextBudgetId: string) {
	capturedBudgetId = nextBudgetId;
	capturedBudgetVersionId = nextBudgetId;
	activeBackfillBudgetId = '';
	inFlightOrSeenNativeBootstrap = false;
	nativeBootstrapSeenAt = 0;
	nativeBackfillInFlight = false;
	nativeBackfillCompletedBudget = '';
	socBackfillReconciledBudget = '';
	socReconciledTxsBudget = '';
	socReconciledTxCount = 0;
	lastSocServerKnowledge = 0;
	lastSocReconciledBudget = '';
	lastSocReconciledFingerprint = '';
	lastSocReconciledTimestamp = 0;
	lastEmptyUserIdPosted = '';
	lastPostedScheduledFingerprint = '';
	lastLocalAck = null;
	clientBackfillWatermark = null;
	socRetryCount = 0;
	clearWatchdogTimers();
	clearChunkDispatchTimers();
	clearNativeUndoState();
	cachedPayloads = [];
	previousBudgetedValues.clear();
	sessionEditedMcbs.clear();
	clearPendingUndoTracking();
	resetReconcileSummaryState();
}

async function triggerBackfill() {
	if (!hasCapturedAuthHeaders || !hasValidAuthHeaders(capturedHeaders)) {
		pendingBackfill = true;
		return;
	}
	if (!capturedBudgetVersionId) {
		capturedBudgetVersionId = extractBudgetVersionFromPage();
	}
	const requestedVersionId = capturedBudgetVersionId;
	if (!requestedVersionId || !isValidBudgetId(requestedVersionId)) return;
	if (activeBackfillBudgetId === requestedVersionId) {
		bridgeLog.debug('backfill_already_inflight');
		return;
	}
	activeBackfillBudgetId = requestedVersionId;

	// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Triggering backfill. budget_version_id=${requestedVersionId}`);

	const requestData = JSON.stringify({
		budget_version_id: requestedVersionId,
		sync_type: 'backfill',
		starting_device_knowledge: 0,
		ending_device_knowledge: 0,
		device_knowledge_of_server: 0,
		calculated_entities_included: true,
		schema_version: capturedSchemaVersion,
		schema_version_of_knowledge: capturedSchemaVersion,
		changed_entities: {}
	});

	const backfillBody = new URLSearchParams({
		operation_name: 'syncBudgetData',
		request_data: requestData
	}).toString();

	const headers = new Headers();
	for (const [name, value] of Object.entries(capturedHeaders)) {
		if (name === 'content-length' || name.startsWith('x-castle-')) continue;
		try {
			headers.append(name, value);
		} catch {}
	}
	headers.set('x-ynab-client-request-id', generateUUID());
	headers.set('x-mm-client-request', 'true');

	fetch('/api/v1/catalog?operation_name=syncBudgetData', {
		method: 'POST',
		headers: headers,
		body: backfillBody,
		credentials: 'same-origin'
	})
		.then(async (response) => {
			// Guard against cross-budget contamination if user switched budgets while backfill was in flight
			const activeVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
			if (activeVersionId && activeVersionId !== requestedVersionId) {
				bridgeLog.debug('backfill_stale_discarded');
				return;
			}
			if (response.ok) {
				try {
					const data = await response.json();
					const postJsonActiveVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
					if (postJsonActiveVersionId && postJsonActiveVersionId !== requestedVersionId) {
						bridgeLog.debug('backfill_stale_json_discarded');
						return;
					}
					forwardCatalogResponse(data, backfillBody, 'extension_fetch');
				} catch (e) {
					bridgeLog.error('backfill_parse_error', e);
				}
			} else {
				await response.text();
				bridgeLog.warn('backfill_http_failed', { status: response.status });
			}
		})
		.catch((err) => {
			bridgeLog.error('backfill_network_error', err);
		})
		.finally(() => {
			if (activeBackfillBudgetId === requestedVersionId) {
				activeBackfillBudgetId = '';
			}
		});
}

// ─── Shared Scoped Ember Ack & Echo Snapshot Helper ──────────────────────────

function extractChangesetScope(changes: any[] | undefined | null): {
	touchedCategoryIds: Set<string>;
	touchedGroupIds: Set<string>;
	touchedTransactionIds: Set<string>;
	touchedSubtransactionIds: Set<string>;
	earliestTouchedMonth: string;
	hasBudgetOrMonthChange: boolean;
	hasTargetOrCategoryChange: boolean;
	hadTxChange: boolean;
	hasScheduledChange: boolean;
	hasUnknownEntity: boolean;
} {
	const touchedCategoryIds = new Set<string>();
	const touchedGroupIds = new Set<string>();
	let earliestTouchedMonth = '';
	let hasBudgetOrMonthChange = false;
	let hasTargetOrCategoryChange = false;
	let hadTxChange = false;
	let hasScheduledChange = false;
	let hasUnknownEntity = false;
	const touchedTransactionIds = new Set<string>();
	const touchedSubtransactionIds = new Set<string>();

	const recordMonth = (prefix: string) => {
		if (!prefix || prefix.length < 7) return;
		const norm = prefix.slice(0, 7);
		if (!earliestTouchedMonth || norm < earliestTouchedMonth) {
			earliestTouchedMonth = norm;
		}
	};

	const recordEntityCatAndDate = (ent: any) => {
		if (!ent || typeof ent !== 'object') return;
		const catId =
			getPropertyValue(ent, 'entitiesSubcategoryId') ||
			getPropertyValue(ent, 'subCategoryId') ||
			getPropertyValue(ent, 'entities_subcategory_id');
		if (typeof catId === 'string' && catId) {
			touchedCategoryIds.add(catId);
			hasBudgetOrMonthChange = true;
		}
		const txDate = extractDateStr(getPropertyValue(ent, 'date'));
		if (txDate && txDate.length >= 7) {
			recordMonth(txDate.slice(0, 7));
			hasBudgetOrMonthChange = true;
		}
	};

	if (Array.isArray(changes) && changes.length > 0) {
		for (const ch of changes) {
			const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
			const eId = String(
				getPropertyValue(entity, 'entityId') ||
					getPropertyValue(entity, 'id') ||
					(typeof ch?.entityId === 'string' ? ch.entityId : '')
			);
			const eType = String(
				ch?.entityType || ch?.type || entity?.entityType || entity?.constructor?.name || ''
			).toLowerCase();

			if (
				eType.includes('scheduledsubtransaction') ||
				eType.includes('scheduled_subtransaction') ||
				eType.includes('scheduledtransaction') ||
				eType.includes('scheduled_transaction')
			) {
				hasScheduledChange = true;
			} else if (eType.includes('subtransaction') || eType.includes('sub_transaction')) {
				hadTxChange = true;
				if (eId) touchedSubtransactionIds.add(eId);
				for (const candidate of [entity, ch?.oldEntity, ch?.newEntity]) {
					if (!candidate || typeof candidate !== 'object') continue;
					const parentTxId =
						getPropertyValue(candidate, 'entitiesTransactionId') ||
						getPropertyValue(candidate, 'transactionId') ||
						getPropertyValue(candidate, 'entities_transaction_id');
					if (typeof parentTxId === 'string' && parentTxId) {
						touchedTransactionIds.add(parentTxId);
					}
					recordEntityCatAndDate(candidate);
				}
			} else if (eType.includes('transaction')) {
				hadTxChange = true;
				if (eId) touchedTransactionIds.add(eId);
				recordEntityCatAndDate(entity);
				if (ch?.oldEntity) recordEntityCatAndDate(ch.oldEntity);
				if (ch?.newEntity) recordEntityCatAndDate(ch.newEntity);
			} else if (eType.includes('moneymovement') || eType.includes('money_movement')) {
				hasBudgetOrMonthChange = true;
				const mmMonth = extractDateStr(getPropertyValue(entity, 'month'));
				if (mmMonth) recordMonth(mmMonth.slice(0, 7));
			} else if (
				eId.startsWith('mcb/') ||
				eId.startsWith('mcbc/') ||
				eType.includes('monthlysubcategorybudget')
			) {
				const parts = eId.split('/');
				if (parts.length >= 3) {
					recordMonth(parts[1]);
					touchedCategoryIds.add(parts[2]);
				} else {
					const catId = getPropertyValue(entity, 'subCategoryId');
					if (typeof catId === 'string' && catId) touchedCategoryIds.add(catId);
					const mStr = extractDateStr(getPropertyValue(entity, 'month'));
					if (mStr) recordMonth(mStr.slice(0, 7));
				}
				hasBudgetOrMonthChange = true;
			} else if (
				eId.startsWith('mb/') ||
				eId.startsWith('mbc/') ||
				eType.includes('monthlybudget')
			) {
				hasBudgetOrMonthChange = true;
				const parts = eId.split('/');
				if (parts.length >= 2) recordMonth(parts[1]);
			} else if (eType.includes('subcategory')) {
				if (eId) touchedCategoryIds.add(eId);
				hasTargetOrCategoryChange = true;
			} else if (eType.includes('mastercategory')) {
				if (eId) touchedGroupIds.add(eId);
				hasTargetOrCategoryChange = true;
			} else if (
				eType.includes('calculation') ||
				eType.includes('payee') ||
				eType.includes('account') ||
				eType.includes('reconcil')
			) {
				// Derived calculations & account/payee metadata do not require a 20k transaction scrape
			} else {
				hasUnknownEntity = true;
			}
		}
	} else {
		hasUnknownEntity = true;
	}

	return {
		touchedCategoryIds,
		touchedGroupIds,
		touchedTransactionIds,
		touchedSubtransactionIds,
		earliestTouchedMonth,
		hasBudgetOrMonthChange,
		hasTargetOrCategoryChange,
		hadTxChange,
		hasScheduledChange,
		hasUnknownEntity
	};
}

function buildScopedEmberAckPayload(
	em: any,
	opts: {
		touchedCategoryIds: Set<string>;
		touchedGroupIds: Set<string>;
		touchedTransactionIds?: Set<string>;
		touchedSubtransactionIds?: Set<string>;
		earliestTouchedMonth: string | null;
		hasBudgetOrMonthChange: boolean;
		hasTargetOrCategoryChange: boolean;
		hasScheduledChange?: boolean;
		hasNoteChange?: boolean;
		includeDeletedRtaReadback?: boolean;
		source: string;
		activeBudgetVersionId?: string;
	}
): { payload: Record<string, any> | null; mcbsCount: number } {
	const {
		touchedCategoryIds,
		touchedGroupIds,
		touchedTransactionIds,
		touchedSubtransactionIds,
		earliestTouchedMonth,
		hasBudgetOrMonthChange,
		hasTargetOrCategoryChange,
		hasScheduledChange = false,
		hasNoteChange = false,
		includeDeletedRtaReadback = false,
		source,
		activeBudgetVersionId = ''
	} = opts;

	const mcbColl = em.budgetSourceCollections?.map?.['monthlySubCategoryBudgetsCollection'];
	const mcbcColl =
		em.budgetCalcCollections?.map?.['monthlySubCategoryBudgetCalculationsCollection'];
	const mbColl = em.budgetSourceCollections?.map?.['monthlyBudgetsCollection'];
	const mbcColl = em.budgetCalcCollections?.map?.['monthlyBudgetCalculationsCollection'];

	const ackMasterCategories =
		hasTargetOrCategoryChange && touchedGroupIds.size > 0
			? convertObjectKeysToSnakeCase(
					serializeEntities(
						Array.from(touchedGroupIds)
							.map((gid) => em.getMasterCategoryById?.(gid) || em.getCategoryGroupById?.(gid))
							.filter(Boolean)
					)
				)
			: [];
	const ackSubcategories =
		(hasTargetOrCategoryChange || hasNoteChange) && touchedCategoryIds.size > 0
			? convertObjectKeysToSnakeCase(
					serializeEntities(
						Array.from(touchedCategoryIds)
							.map((cid) => em.getSubCategoryById?.(cid))
							.filter(Boolean)
					)
				)
			: [];

	const filterRelevantMonthEntities = (rawList: any[]) => {
		if (touchedCategoryIds.size === 0) return [];
		const matched: any[] = [];
		for (const item of rawList) {
			if (!item) continue;
			const idStr: string = item.entityId || item.__entityId || item.id || '';
			const parts = idStr ? idStr.split('/') : [];
			const itemMonthPrefix =
				parts.length >= 3 ? parts[1] : (item.month?.toString?.() || '').slice(0, 7);
			const itemCatId =
				parts.length >= 3
					? parts[2]
					: item.subCategoryId || item.sub_category_id || item.entitiesSubcategoryId || '';
			if (!itemCatId || !touchedCategoryIds.has(itemCatId)) continue;
			if (
				!hasTargetOrCategoryChange &&
				earliestTouchedMonth &&
				itemMonthPrefix &&
				itemMonthPrefix < earliestTouchedMonth
			) {
				continue;
			}
			matched.push(item);
		}
		return convertObjectKeysToSnakeCase(serializeEntities(matched));
	};

	const isImmediateLocalAck = source === 'native_write_ack';
	const isUndoRedoSource = source === 'undo' || source === 'redo';
	const omitUnrecalculatedCalcs =
		(isImmediateLocalAck && !includeDeletedRtaReadback) || isUndoRedoSource;

	const includeMonthEntities = hasTargetOrCategoryChange || hasBudgetOrMonthChange;
	const ackMcbs = includeMonthEntities
		? filterRelevantMonthEntities(getEntitiesFromCollection(mcbColl))
		: [];
	// Ember mutates source collections synchronously inside performAsSingleChangeSet / urm.undo(),
	// but does NOT synchronously recompute calc collections (mcbc, mbcal) at 0ms.
	// Omit stale calc collections so we never clobber optimistic balances/RTA or bounce Rollover RTA.
	const ackMcbcs =
		omitUnrecalculatedCalcs || !includeMonthEntities
			? []
			: filterRelevantMonthEntities(getEntitiesFromCollection(mcbcColl));
	if (ackMcbs.length > 0) {
		cacheBudgetedValues(ackMcbs, source);
	}

	let ackMonthlyBudgets: any[] = [];
	let ackMonthlyBudgetCalculations: any[] = [];
	if (isUndoRedoSource && (hasBudgetOrMonthChange || hasTargetOrCategoryChange)) {
		// On undo/redo, preserve 0ms month-note revert without sending stale financial fields.
		const rawMbs = convertObjectKeysToSnakeCase(
			serializeEntities(em.getAllMonthlyBudgets?.() || getEntitiesFromCollection(mbColl))
		);
		const filterMonthPrefix =
			!hasTargetOrCategoryChange && earliestTouchedMonth ? earliestTouchedMonth : '';
		const scopedRawMbs = filterMonthPrefix
			? rawMbs.filter((mb: any) => {
					const id = typeof mb.id === 'string' ? mb.id : '';
					const parts = id.split('/');
					const mp =
						parts.length >= 2 ? parts[1] : typeof mb.month === 'string' ? mb.month.slice(0, 7) : '';
					return !mp || mp >= filterMonthPrefix;
				})
			: rawMbs;
		ackMonthlyBudgets = scopedRawMbs
			.filter((mb: any) => mb && !mb.is_tombstone && (mb.id || mb.month))
			.map((mb: any) => ({
				...(mb.id ? { id: mb.id } : {}),
				...(mb.month ? { month: mb.month } : {}),
				note: mb.note ?? null
			}));
	} else if (!omitUnrecalculatedCalcs && (hasBudgetOrMonthChange || hasTargetOrCategoryChange)) {
		const rawMbs = convertObjectKeysToSnakeCase(
			serializeEntities(em.getAllMonthlyBudgets?.() || getEntitiesFromCollection(mbColl))
		);
		const filterMonthPrefix =
			!hasTargetOrCategoryChange && earliestTouchedMonth ? earliestTouchedMonth : '';
		const scopedRawMbs = filterMonthPrefix
			? rawMbs.filter((mb: any) => {
					const id = typeof mb.id === 'string' ? mb.id : '';
					const parts = id.split('/');
					const mp =
						parts.length >= 2 ? parts[1] : typeof mb.month === 'string' ? mb.month.slice(0, 7) : '';
					return !mp || mp >= filterMonthPrefix;
				})
			: rawMbs;

		const emberStoreMbs = getMonthlyBudgetsFromEmber();
		if (emberStoreMbs.length > 0 && scopedRawMbs.length > 0) {
			const storeMbByMonth = new Map(emberStoreMbs.map((m) => [m.month, m]));
			ackMonthlyBudgets = scopedRawMbs.map((mb: any) => {
				const parts = typeof mb.id === 'string' ? mb.id.split('/') : [];
				const mKey =
					parts.length >= 2
						? `${parts[1]}-01`
						: typeof mb.month === 'string' && mb.month.length >= 7
							? `${mb.month.slice(0, 7)}-01`
							: '';
				const match = mKey ? storeMbByMonth.get(mKey) : null;
				if (match && match.to_be_budgeted !== undefined) {
					return { ...mb, to_be_budgeted: match.to_be_budgeted };
				}
				return mb;
			});
		} else {
			ackMonthlyBudgets = scopedRawMbs;
		}

		const rawMbcs = convertObjectKeysToSnakeCase(
			serializeEntities(
				em.getAllMonthlyBudgetCalculations?.() || getEntitiesFromCollection(mbcColl)
			)
		);
		ackMonthlyBudgetCalculations = filterMonthPrefix
			? rawMbcs.filter((mc: any) => {
					const id = typeof mc.id === 'string' ? mc.id : '';
					const parts = id.split('/');
					const mp =
						parts.length >= 2 ? parts[1] : typeof mc.month === 'string' ? mc.month.slice(0, 7) : '';
					return !mp || mp >= filterMonthPrefix;
				})
			: rawMbcs;
	}

	let ackTransactions: any[] = [];
	let ackSubtransactions: any[] = [];
	if (
		(touchedTransactionIds && touchedTransactionIds.size > 0) ||
		(touchedSubtransactionIds && touchedSubtransactionIds.size > 0)
	) {
		const txColl = em.budgetSourceCollections?.map?.['transactionsCollection'];
		const subTxColl = em.budgetSourceCollections?.map?.['subTransactionsCollection'];
		const txLiveDict = txColl?.collectionByEntityId?.dictionaryObj || {};
		const txSocDict = txColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
		const subLiveDict = subTxColl?.collectionByEntityId?.dictionaryObj || {};
		const subSocDict = subTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};

		if (touchedTransactionIds && touchedTransactionIds.size > 0) {
			const rawTxs: any[] = [];
			for (const tid of touchedTransactionIds) {
				const liveTx = em.getTransactionById?.(tid) || txLiveDict[tid];
				if (liveTx) {
					rawTxs.push(liveTx);
				} else if (txSocDict[tid]) {
					rawTxs.push(txSocDict[tid]);
				} else {
					rawTxs.push({ id: tid, is_tombstone: true });
				}
			}
			ackTransactions = convertObjectKeysToSnakeCase(serializeEntities(rawTxs));
		}

		const subIdsToEmit = new Set<string>(touchedSubtransactionIds ?? []);
		if (touchedTransactionIds && touchedTransactionIds.size > 0) {
			for (const k in subLiveDict) {
				if (!Object.prototype.hasOwnProperty.call(subLiveDict, k)) continue;
				const st = subLiveDict[k];
				const pId =
					getPropertyValue(st, 'entitiesTransactionId') ||
					getPropertyValue(st, 'transactionId') ||
					getPropertyValue(st, 'entities_transaction_id');
				if (typeof pId === 'string' && touchedTransactionIds.has(pId)) {
					subIdsToEmit.add(k);
				}
			}
			for (const k in subSocDict) {
				if (!Object.prototype.hasOwnProperty.call(subSocDict, k)) continue;
				const st = subSocDict[k];
				const pId = st?.entities_transaction_id || st?.entitiesTransactionId || st?.transaction_id;
				if (typeof pId === 'string' && touchedTransactionIds.has(pId)) {
					subIdsToEmit.add(k);
				}
			}
		}

		if (subIdsToEmit.size > 0) {
			const rawSubs: any[] = [];
			for (const stid of subIdsToEmit) {
				const liveSub = em.getSubTransactionById?.(stid) || subLiveDict[stid];
				if (liveSub) {
					rawSubs.push(liveSub);
				} else if (subSocDict[stid]) {
					rawSubs.push(subSocDict[stid]);
				} else {
					rawSubs.push({ id: stid, is_tombstone: true });
				}
			}
			ackSubtransactions = convertObjectKeysToSnakeCase(serializeEntities(rawSubs));
		}
	}

	const liveSched = hasScheduledChange ? getScheduledEntitiesFromEmber(em) : null;
	const ackScheduledTransactions = liveSched?.scheduledTransactions ?? [];
	const ackScheduledSubtransactions = liveSched?.scheduledSubtransactions ?? [];

	if (
		ackMasterCategories.length === 0 &&
		ackSubcategories.length === 0 &&
		ackMcbs.length === 0 &&
		ackMcbcs.length === 0 &&
		ackMonthlyBudgets.length === 0 &&
		ackMonthlyBudgetCalculations.length === 0 &&
		ackTransactions.length === 0 &&
		ackSubtransactions.length === 0 &&
		!liveSched
	) {
		return { payload: null, mcbsCount: 0 };
	}

	const serverKnowledge =
		em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
	const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge;
	const budgetVersionId =
		capturedBudgetVersionId || activeBudgetVersionId || extractBudgetVersionFromPage();
	const budgetId = capturedBudgetId || activeBudgetVersionId || extractBudgetVersionFromPage();

	// Never arm CONFIRM_LOCAL_SYNC echo suppression when calc collections were omitted,
	// so the authoritative server XHR always delivers recalculated mcbcs/mbcals.
	if (
		!omitUnrecalculatedCalcs &&
		budgetVersionId &&
		typeof deviceKnowledge === 'number' &&
		!hasTargetOrCategoryChange
	) {
		const mcbBudgeted = new Map<string, number>();
		const catIds = new Set<string>(touchedCategoryIds);
		const groupIds = new Set<string>(touchedGroupIds);
		const monthRta = new Map<string, number>();
		for (const mcb of ackMcbs) {
			if (mcb?.id && typeof mcb.budgeted === 'number') {
				mcbBudgeted.set(mcb.id, mcb.budgeted);
			}
		}
		for (const mbcal of ackMonthlyBudgetCalculations) {
			const id = String(mbcal?.id || '');
			const parts = id.split('/');
			if (parts.length >= 2 && typeof mbcal.available_to_budget === 'number') {
				monthRta.set(parts[1], mbcal.available_to_budget);
			}
		}
		lastLocalAck = {
			budgetId: budgetVersionId,
			deviceKnowledge,
			timestamp: Date.now(),
			mcbBudgeted,
			catIds,
			groupIds,
			monthRta
		};
	} else {
		lastLocalAck = null;
	}

	return {
		mcbsCount: ackMcbs.length,
		payload: {
			masterCategories: ackMasterCategories,
			subcategories: ackSubcategories,
			mcbs: ackMcbs,
			mcbcs: ackMcbcs,
			monthlyBudgets: ackMonthlyBudgets,
			monthlyBudgetCalculations: ackMonthlyBudgetCalculations,
			transactions: ackTransactions,
			subtransactions: ackSubtransactions,
			...(liveSched
				? {
						scheduledTransactions: ackScheduledTransactions,
						scheduledSubtransactions: ackScheduledSubtransactions,
						isFullScheduledSnapshot: true
					}
				: {}),
			payees: [],
			accounts: [],
			budgetVersionId,
			budgetId,
			activeUserId: capturedActiveUserId || extractActiveUserIdFromDOM(),
			serverKnowledge,
			deviceKnowledge,
			syncType: 'delta',
			source
		}
	};
}

let pendingUndoRedoScope: ReturnType<typeof extractChangesetScope> | null = null;

// ─── Undo/Redo Manager Interception ──────────────────────────────────────────

function hookUndoRedoManager(urm: any) {
	if (!urm) return;
	currentUrm = urm;

	const tmm = urm.transitionMapManager || urm._sharedLibInstance?.transitionMapManager;
	const tmmTarget = tmm
		? Object.getPrototypeOf(tmm) !== Object.prototype
			? Object.getPrototypeOf(tmm)
			: tmm
		: null;
	if (tmmTarget && typeof tmmTarget.transitionTo === 'function' && !tmmTarget.__ap_tmm_hooked) {
		tmmTarget.__ap_tmm_hooked = true;
		const origTransitionTo = tmmTarget.transitionTo;
		tmmTarget.transitionTo = function (...args: unknown[]) {
			if ((isInsideUrmUndo || isInsideUrmRedo) && isAdvancedPlanViewActive()) {
				lastUndoRedoSuppressedTransition = true;
				bridgeLog.debug('urm_transition_suppressed', {
					entityType: (args[0] as { entityType?: string } | null)?.entityType || 'unknown',
					targetName: (args[1] as { targetName?: string } | null)?.targetName || 'unknown'
				});
				return Promise.resolve();
			}
			return origTransitionTo.apply(this, args);
		};
	}

	const proto = Object.getPrototypeOf(urm) || urm;
	if (proto.__ap_hooked) {
		notifyUndoRedoState?.('hook');
		return;
	}
	proto.__ap_hooked = true;
	bridgeLog.debug('undo_redo_hooked');

	let lastCanUndo = false;
	let lastCanRedo = false;

	const notify = (source: string, instance?: any) => {
		if (instance) currentUrm = instance;
		const activeUrm = instance || currentUrm || urm;
		const delays = [0, 150];
		delays.forEach((delay) => {
			setTimeout(() => {
				try {
					const canUndo = (activeUrm._undoStack?.length || 0) > 0;
					const canRedo = (activeUrm._redoStack?.length || 0) > 0;
					bridgeLog.debug('undo_redo_notify', {
						source,
						delay,
						canUndo,
						canRedo
					});

					if (
						canUndo !== lastCanUndo ||
						canRedo !== lastCanRedo ||
						source === 'query' ||
						source === 'undo' ||
						source === 'redo' ||
						source === 'closeChangeSet' ||
						source === 'hook'
					) {
						lastCanUndo = canUndo;
						lastCanRedo = canRedo;
						bridgeLog.debug('undo_redo_posting_state', { canUndo, canRedo });
						bridgePostMessage({
							namespace: NAMESPACE,
							type: 'UNDO_REDO_STATE',
							payload: { canUndo, canRedo }
						});
					}
				} catch (e: unknown) {
					bridgeLog.warn('undo_redo_notify_failed', { reason: getErrorMessage(e) });
				}
			}, delay);
		});

		if (source === 'undo' || source === 'redo') {
			if (undoRedoScrapeTimer) clearTimeout(undoRedoScrapeTimer);
			const capturedScope = pendingUndoRedoScope;
			pendingUndoRedoScope = null;
			// Schedule at 0ms so Ember readback runs immediately after undo/redo settles,
			// clearing recentlyEditedBudgets before YNAB's ~150ms sync XHR echoes back.
			undoRedoScrapeTimer = setTimeout(() => {
				undoRedoScrapeTimer = null;
				try {
					const owner = getEmberOwner();
					const budgetSvc = owner?.lookup('service:budget');
					const em = budgetSvc?.budgetViewModel?.getEntityManager();
					if (em) {
						if (
							capturedScope &&
							!capturedScope.hasUnknownEntity &&
							(!capturedScope.hadTxChange ||
								capturedScope.touchedTransactionIds.size > 0 ||
								capturedScope.touchedSubtransactionIds.size > 0) &&
							(capturedScope.touchedCategoryIds.size > 0 ||
								capturedScope.touchedGroupIds.size > 0 ||
								capturedScope.hasBudgetOrMonthChange ||
								capturedScope.touchedTransactionIds.size > 0 ||
								capturedScope.touchedSubtransactionIds.size > 0 ||
								capturedScope.hasScheduledChange)
						) {
							const { payload: scopedPayload } = buildScopedEmberAckPayload(em, {
								...capturedScope,
								source
							});
							if (scopedPayload) {
								postBudgetDataResponse(scopedPayload);
								return;
							}
						}
						const extracted = scrapeEmberMemory(em, lastUndoRedoHadTxChange);
						if (extracted) {
							forwardCatalogResponse(extracted, '', source);
						}
					}
				} catch (e: unknown) {
					bridgeLog.warn('undo_redo_scrape_failed', { reason: getErrorMessage(e) });
				}
			}, 0);
		}
		if (source === 'closeChangeSet' || source === 'undo' || source === 'redo') {
			scheduleReconcileSummaryBroadcast(`urm_${source}`);
		}
	};
	notifyUndoRedoState = (source: string) => notify(source, currentUrm);

	const wrap = (methodName: string) => {
		const orig = proto[methodName];
		if (typeof orig === 'function') {
			proto[methodName] = function (...args: unknown[]) {
				bridgeLog.debug('urm_method_called', { methodName });
				const isUndoOrRedo = methodName === 'undo' || methodName === 'redo';
				const opStart = isUndoOrRedo ? performance.now() : 0;
				const apActiveAtStart = isUndoOrRedo ? isAdvancedPlanViewActive() : false;
				let hadTxChange = false;
				if (isUndoOrRedo) {
					lastUndoRedoSuppressedTransition = false;
					lastUndoRedoHadTxChange = false;
					pendingUndoRedoScope = null;
				}
				const preUndoMcbBudgeted = new Map<string, number>();
				let undoEm: any = null;
				if (methodName === 'undo') {
					markNativeUndoStart();
					isInsideUrmUndo = true;
					pruneExpiredPendingUndoTracking();
					pendingUndoExpiresAt = Date.now() + PENDING_UNDO_TTL_MS;
					try {
						const owner = getEmberOwner();
						undoEm = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager?.();
						const stack = (this as any)?._undoStack;
						const topChangeSet =
							Array.isArray(stack) && stack.length > 0 ? stack[stack.length - 1] : null;
						const changes = topChangeSet?.changes;
						pendingUndoRedoScope = extractChangesetScope(changes);
						hadTxChange = pendingUndoRedoScope.hadTxChange;
						if (Array.isArray(changes)) {
							for (const ch of changes) {
								const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
								const eId =
									getPropertyValue(entity, 'entityId') ||
									getPropertyValue(entity, 'id') ||
									(typeof ch?.entityId === 'string' ? ch.entityId : '');
								const eType = String(
									ch?.entityType ||
										ch?.type ||
										entity?.entityType ||
										entity?.constructor?.name ||
										''
								).toLowerCase();
								if (typeof eId === 'string' && eId) {
									if (eType.includes('moneymovement') || eType.includes('money_movement')) {
										pendingUndoMovementIds.add(eId);
									} else if (eId.startsWith('mcb/')) {
										pendingUndoMcbIds.add(eId);
										if (undoEm && !preUndoMcbBudgeted.has(eId)) {
											const liveMcb = getRecordFromEm(undoEm, 'monthlySubCategoryBudget', eId);
											const preVal = liveMcb ? getPropertyValue(liveMcb, 'budgeted') : undefined;
											if (typeof preVal === 'number') {
												preUndoMcbBudgeted.set(eId, preVal);
											}
										}
									}
								}
							}
						}
					} catch {}
					lastUndoRedoHadTxChange = hadTxChange;
				} else if (
					methodName === 'redo' ||
					methodName === 'clearUndoRedoStacks' ||
					methodName === 'initialize' ||
					(methodName === 'closeChangeSet' && !isInsideUrmUndo)
				) {
					if (methodName === 'redo') {
						isInsideUrmRedo = true;
						try {
							const redoStack = (this as any)?._redoStack;
							const topRedo =
								Array.isArray(redoStack) && redoStack.length > 0
									? redoStack[redoStack.length - 1]
									: null;
							pendingUndoRedoScope = extractChangesetScope(topRedo?.changes);
							hadTxChange = pendingUndoRedoScope.hadTxChange;
						} catch {}
						lastUndoRedoHadTxChange = hadTxChange;
					}
					clearNativeUndoState();
				}

				const recordPostUndoStepDeltas = () => {
					if (methodName !== 'undo' || !undoEm || preUndoMcbBudgeted.size === 0) return;
					try {
						for (const [mcbId, preVal] of preUndoMcbBudgeted.entries()) {
							const liveMcb = getRecordFromEm(undoEm, 'monthlySubCategoryBudget', mcbId);
							const postVal = liveMcb ? getPropertyValue(liveMcb, 'budgeted') : undefined;
							if (typeof postVal === 'number' && postVal !== preVal) {
								pendingUndoStepDeltas.push({ mcbId, delta: postVal - preVal });
							}
						}
					} catch {}
				};

				const finalizeUndoRedo = (ok: boolean) => {
					if (methodName === 'undo') {
						if (ok) recordPostUndoStepDeltas();
						isInsideUrmUndo = false;
					}
					if (methodName === 'redo') isInsideUrmRedo = false;
					if (isUndoOrRedo) {
						bridgeLog.metric('bridge.undo_redo_ms', performance.now() - opStart, {
							action: methodName,
							apActive: apActiveAtStart,
							suppressedTransition: lastUndoRedoSuppressedTransition,
							hadTxChange,
							ok
						});
					}
				};

				let res: any;
				try {
					res = orig.apply(this, args);
				} catch (err) {
					finalizeUndoRedo(false);
					throw err;
				}
				if (res && typeof res.then === 'function') {
					res.then(
						() => {
							finalizeUndoRedo(true);
							bridgeLog.debug('urm_method_resolved', { methodName });
							notify(methodName, this);
						},
						(err: unknown) => {
							finalizeUndoRedo(false);
							bridgeLog.error('urm_method_rejected', err, { methodName });
							notify(methodName, this);
						}
					);
				} else {
					finalizeUndoRedo(true);
					notify(methodName, this);
				}
				return res;
			};
		}
	};

	// Wrap key methods that mutate the undo/redo stacks
	wrap('closeChangeSet');
	wrap('clearUndoRedoStacks');
	wrap('undo');
	wrap('redo');
	wrap('initialize');

	// Initial notification
	notify('hook', urm);
}

let routerHooked = false;

function hookRouterTransitions() {
	if (routerHooked) return;
	try {
		const owner = getEmberOwner();
		const router = owner?.lookup('service:router');
		if (router && typeof router.on === 'function') {
			router.on('routeDidChange', () => {
				const currentBudget = extractBudgetVersionFromPage();
				if (currentBudget && capturedBudgetId && currentBudget !== capturedBudgetId) {
					bridgeLog.debug('route_did_change_budget_switch');
					pendingSwitchFetchBudget = '';
					resetBudgetPartitionBridgeState(currentBudget);
					bridgePostMessage({
						namespace: NAMESPACE,
						type: 'BUDGET_SWITCH_STARTING',
						payload: { budgetId: currentBudget }
					});
					// Fallback only if content.ts/emberSync didn't already dispatch FETCH_BUDGET
					setTimeout(() => {
						if (pendingSwitchFetchBudget !== currentBudget) {
							handleFetchBudget(currentBudget);
						}
					}, 600);
				}

				const container = document.getElementById('ynab-advanced-plan-container');
				const isAPActive = container && container.style.visibility === 'visible';
				if (isAPActive) {
					const hasHash = window.location.hash.includes('advanced');
					if (!hasHash && window.location.pathname.includes('/budget')) {
						const url = new URL(window.location.href);
						url.hash = 'advanced';
						window.history.replaceState(null, '', url.toString());
					}

					const contentArea = document.querySelector<HTMLElement>('.ynab-u.content');
					if (contentArea) {
						contentArea.classList.add('ynab-advanced-plan-active');
						const nativeContent = contentArea.children[0] as HTMLElement | undefined;
						if (
							nativeContent &&
							nativeContent.id !== 'ynab-advanced-plan-container' &&
							nativeContent.id !== 'ynab-ap-reconcile-overlay'
						) {
							nativeContent.style.display = 'none';
						}
					}

					const navLink = document.getElementById('ynab-advanced-plan-nav');
					if (navLink) {
						if (!navLink.classList.contains('active')) {
							navLink.classList.add('active');
						}
						const navA = navLink.querySelector('a');
						if (navA && !navA.classList.contains('active')) {
							navA.classList.add('active');
						}
					}

					document.querySelectorAll('.navlink:not(#ynab-advanced-plan-nav)').forEach((el) => {
						el.classList.remove('active');
						el.querySelector('a')?.classList.remove('active');
					});

					// Trigger notify/scrape to guarantee sync after route transition settles
					notifyUndoRedoState?.('routeDidChange');
				}
				scheduleReconcileSummaryBroadcast('route_did_change');
			});
			routerHooked = true;
			bridgeLog.debug('router_route_did_change_hooked');
		}
	} catch (e: unknown) {
		bridgeLog.error('hook_router_transitions_error', e);
	}
}

function tryHookUndoRedo() {
	try {
		const owner = getEmberOwner();
		if (!owner) {
			// Silently ignore early on page load
			return;
		}
		hookRouterTransitions();
		const budgetSvc = owner.lookup('service:budget');
		const bvm = budgetSvc?.budgetViewModel;
		const em = bvm?.getEntityManager();
		if (!em) {
			bridgeLog.debug('try_hook_undo_redo_no_em');
			return;
		}
		probeEmberCapabilities(owner);
		const urm = em._sharedLibInstance?.getUndoRedoManager
			? em._sharedLibInstance.getUndoRedoManager()
			: em._sharedLibInstance?.undoRedoManager;
		if (!urm) {
			bridgeLog.debug('try_hook_undo_redo_no_urm');
			return;
		}
		hookUndoRedoManager(urm);
	} catch (e: unknown) {
		bridgeLog.error('try_hook_undo_redo_error', e);
	}
}

let cachedUtcDateTime: any = null;

function getUtcDateTimeCtor(): any {
	if (cachedUtcDateTime) return cachedUtcDateTime;
	const win = window as any;
	const direct = win.ynab?.utilities?.UTCDateTime || win.UTCDateTime;
	if (
		direct &&
		(typeof direct.now === 'function' ||
			typeof direct.createFromISOString === 'function' ||
			typeof direct.createFromDate === 'function')
	) {
		cachedUtcDateTime = direct;
		return cachedUtcDateTime;
	}
	try {
		const req = getWebpackRequire();
		if (req && req.c) {
			for (const modId of Object.keys(req.c)) {
				const exp = req.c[modId]?.exports;
				const candidate = exp?.UTCDateTime || exp?.default?.UTCDateTime || exp;
				if (
					candidate &&
					candidate !== Date &&
					typeof candidate === 'function' &&
					(typeof candidate.now === 'function' ||
						typeof candidate.createFromISOString === 'function' ||
						typeof candidate.createFromDate === 'function')
				) {
					cachedUtcDateTime = candidate;
					return cachedUtcDateTime;
				}
			}
		}
	} catch {}
	return null;
}

function constructTimestampFromSample(
	sample: any,
	isoNow: string,
	nowDate: Date
): { kind: string; value: any } | null {
	if (sample === null || sample === undefined) return null;
	if (typeof sample === 'string') {
		return { kind: 'string', value: isoNow };
	}
	if (sample instanceof Date) {
		return { kind: 'Date', value: nowDate };
	}
	if (typeof sample === 'object') {
		if (sample._isAMomentObject) {
			const winMoment = (window as any).moment;
			if (typeof winMoment?.utc === 'function') {
				return { kind: 'moment_utc', value: winMoment.utc() };
			}
			if (typeof sample.clone === 'function') {
				try {
					const cloned = sample.clone();
					if (typeof cloned.utc === 'function') {
						cloned.utc();
					}
					return { kind: 'moment_clone', value: cloned };
				} catch {}
			}
		}
		const ctor = sample.constructor;
		if (ctor && ctor !== Object) {
			const ctorName = ctor.name || 'CustomTimestamp';
			try {
				if (typeof ctor.now === 'function') {
					return { kind: `${ctorName}.now`, value: ctor.now() };
				}
				if (typeof ctor.createFromISOString === 'function') {
					return {
						kind: `${ctorName}.createFromISOString`,
						value: ctor.createFromISOString(isoNow)
					};
				}
				if (typeof ctor.createFromDate === 'function') {
					return { kind: `${ctorName}.createFromDate`, value: ctor.createFromDate(nowDate) };
				}
				if (typeof ctor.createFromString === 'function') {
					try {
						return { kind: `${ctorName}.createFromString`, value: ctor.createFromString(isoNow) };
					} catch {
						return {
							kind: `${ctorName}.createFromString_ymd`,
							value: ctor.createFromString(isoNow.slice(0, 10), 'YYYY-MM-DD')
						};
					}
				}
			} catch {}
		}
	}
	return null;
}

function buildSnoozeTimestampCandidates(
	em: any,
	mcbColl: any,
	toDateWithoutTime: (d: string) => any
): Array<{ kind: string; value: any }> {
	const nowDate = new Date();
	const isoNow = nowDate.toISOString();
	const todayYmd = isoNow.slice(0, 10);
	const candidates: Array<{ kind: string; value: any }> = [];
	const seenSigs = new Set<string>();

	const pushCandidate = (cand: { kind: string; value: any } | null) => {
		if (!cand || cand.value === null || cand.value === undefined) return;
		const val = cand.value;
		const sig = `${typeof val}:${val?.constructor?.name || ''}:${String(val)}`;
		if (seenSigs.has(sig)) return;
		seenSigs.add(sig);
		candidates.push(cand);
	};

	// 1. Probe any loaded MCB that already has goalSnoozedAt set
	try {
		const loadedMcbs = getEntitiesFromCollection(mcbColl);
		for (const existing of loadedMcbs) {
			const sample = existing?.goalSnoozedAt ?? existing?.get?.('goalSnoozedAt');
			if (sample !== null && sample !== undefined) {
				pushCandidate(constructTimestampFromSample(sample, isoNow, nowDate));
				break;
			}
		}
	} catch {}

	// 2. Probe any loaded moneyMovement's moveStartedAt / moveAcceptedAt timestamp type
	try {
		const mmColl = em?.budgetSourceCollections?.map?.moneyMovementsCollection;
		const movements = getEntitiesFromCollection(mmColl);
		for (const mm of movements) {
			const sample =
				mm?.moveStartedAt ??
				mm?.moveAcceptedAt ??
				mm?.get?.('moveStartedAt') ??
				mm?.get?.('moveAcceptedAt');
			if (sample !== null && sample !== undefined) {
				pushCandidate(constructTimestampFromSample(sample, isoNow, nowDate));
				break;
			}
		}
	} catch {}

	// 3. Probe UTCDateTime utility from YNAB or webpack modules
	const UtcDateTime = getUtcDateTimeCtor();
	if (UtcDateTime) {
		try {
			if (typeof UtcDateTime.now === 'function') {
				pushCandidate({ kind: 'UTCDateTime.now', value: UtcDateTime.now() });
			} else if (typeof UtcDateTime.createFromISOString === 'function') {
				pushCandidate({
					kind: 'UTCDateTime.createFromISOString',
					value: UtcDateTime.createFromISOString(isoNow)
				});
			} else if (typeof UtcDateTime.createFromDate === 'function') {
				pushCandidate({
					kind: 'UTCDateTime.createFromDate',
					value: UtcDateTime.createFromDate(nowDate)
				});
			}
		} catch {}
	}

	// 4. Native JS Date
	pushCandidate({ kind: 'Date', value: nowDate });

	// 5. DateWithoutTime fallback
	try {
		const dwt = toDateWithoutTime(todayYmd);
		if (dwt) {
			pushCandidate({ kind: 'DateWithoutTime', value: dwt });
		}
	} catch {}

	// 6. ISO string fallback
	pushCandidate({ kind: 'isoString', value: isoNow });

	return candidates;
}

function setMcbGoalSnoozedAt(mcb: any, value: any): void {
	if (typeof mcb.setGoalSnoozedAt === 'function') {
		mcb.setGoalSnoozedAt(value);
	} else if (typeof mcb.set === 'function') {
		mcb.set('goalSnoozedAt', value);
	} else {
		mcb.goalSnoozedAt = value;
	}
}

function applySnoozeToMcb(
	mcb: any,
	targetSnoozed: boolean,
	em: any,
	mcbColl: any,
	toDateWithoutTime: (d: string) => any
): void {
	const prevVal = mcb.goalSnoozedAt ?? null;

	if (!targetSnoozed) {
		try {
			setMcbGoalSnoozedAt(mcb, null);
			if (typeof mcb.toServerObject === 'function') {
				const srv = mcb.toServerObject();
				if (srv && srv.goal_snoozed_at !== null && srv.goal_snoozed_at !== undefined) {
					throw new Error(`Expected null goal_snoozed_at after unsnooze`);
				}
			}
			if (typeof mcb.isGoalSnoozed === 'boolean' && mcb.isGoalSnoozed !== false) {
				throw new Error('Expected isGoalSnoozed to be false after unsnooze');
			}
			bridgeLog.debug('goal_snooze_toggled', { targetSnoozed: false, candidateKind: 'null' });
			return;
		} catch (err) {
			try {
				setMcbGoalSnoozedAt(mcb, prevVal);
			} catch {}
			throw err;
		}
	}

	const candidates = buildSnoozeTimestampCandidates(em, mcbColl, toDateWithoutTime);
	for (const cand of candidates) {
		try {
			setMcbGoalSnoozedAt(mcb, cand.value);
			if (typeof mcb.toServerObject === 'function') {
				const srv = mcb.toServerObject();
				if (
					typeof srv?.goal_snoozed_at !== 'string' ||
					!/^\d{4}-\d{2}-\d{2}/.test(srv.goal_snoozed_at)
				) {
					throw new Error(`Invalid serialized goal_snoozed_at for ${cand.kind}`);
				}
			}
			if (typeof mcb.isGoalSnoozed === 'boolean' && mcb.isGoalSnoozed !== true) {
				throw new Error(`isGoalSnoozed remained false for ${cand.kind}`);
			}
			bridgeLog.debug('goal_snooze_toggled', { targetSnoozed: true, candidateKind: cand.kind });
			return;
		} catch {
			try {
				setMcbGoalSnoozedAt(mcb, prevVal);
			} catch {}
		}
	}

	try {
		setMcbGoalSnoozedAt(mcb, prevVal);
	} catch {}
	throw new Error('Could not apply valid goalSnoozedAt type without breaking entity serialization');
}

// ─── APPLY_NATIVE_WRITE: write budget edits, notes, and goals back to YNAB natively ───

function handleApplyNativeBatchWrite(payload: any) {
	let items: any[] = [];
	let batchId = '';
	if (Array.isArray(payload)) {
		items = payload;
	} else if (payload && typeof payload === 'object' && Array.isArray(payload.items)) {
		items = payload.items;
		batchId = typeof payload.batchId === 'string' ? payload.batchId : '';
	}
	if (items.length === 0) return;
	tryHookUndoRedo();
	try {
		const isInitialBootWindow = Date.now() - pageSessionStartTime < 30_000;
		const owner = getEmberOwner();
		if (!owner) {
			if (isInitialBootWindow) {
				bridgeLog.warn('bridge.owner_not_ready', { op: 'native_batch_write' });
			} else {
				bridgeLog.error('bridge.owner_missing', undefined, { op: 'native_batch_write' });
			}
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'Ember owner not found', retryable: true }
				});
			}
			return;
		}

		const budgetSvc = owner.lookup('service:budget');
		if (!budgetSvc) {
			if (isInitialBootWindow) {
				bridgeLog.warn('bridge.budget_service_not_ready', { op: 'native_batch_write' });
			} else {
				bridgeLog.error('bridge.budget_service_missing', undefined, { op: 'native_batch_write' });
			}
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'Budget service not found', retryable: true }
				});
			}
			return;
		}

		const bvm = budgetSvc.budgetViewModel;
		const em = bvm?.getEntityManager();
		if (!em) {
			if (isInitialBootWindow) {
				bridgeLog.warn('bridge.entity_manager_not_ready', { op: 'native_batch_write' });
			} else {
				bridgeLog.error('bridge.entity_manager_missing', undefined, { op: 'native_batch_write' });
			}
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'EntityManager not found', retryable: true }
				});
			}
			return;
		}

		const mcbColl = getCollectionByName(em, 'monthlySubCategoryBudgetsCollection');
		const mbColl = getCollectionByName(em, 'monthlyBudgetsCollection');
		const mcbs = getEntitiesFromCollection(mcbColl);
		const activeBudgetVersionId = bvm.budgetVersionId || bvm.get?.('budgetVersionId');
		const createdCategories: Array<{ tempCategoryId: string; realCategoryId: string | null }> = [];
		const tempToRealCategoryId = new Map<string, string>();

		const touchedCategoryIds = new Set<string>();
		const touchedGroupIds = new Set<string>();
		let hasTargetOrCategoryChange = false;
		let hasNoteChange = false;
		let hasBudgetOrMonthChange = false;
		let hasCategoryDelete = false;
		let earliestTouchedMonth: string | null = null;
		const recordTouchedMonth = (monthPrefix: string) => {
			if (!monthPrefix) return;
			if (!earliestTouchedMonth || monthPrefix < earliestTouchedMonth) {
				earliestTouchedMonth = monthPrefix;
			}
		};

		const toDateWithoutTime = (fullDateStr: string, refCat?: any): any => {
			const DateWithoutTime = getDateWithoutTime(refCat, bvm);
			if (DateWithoutTime && typeof DateWithoutTime.createFromString === 'function') {
				try {
					return DateWithoutTime.createFromString(fullDateStr, 'YYYY-MM-DD');
				} catch {}
			}
			return null;
		};

		const resolveMcbForWrite = (catId: string, monthPrefix: string): any => {
			const mcbId = `mcb/${monthPrefix}/${catId}`;
			const fullDateStr = `${monthPrefix}-01`;
			const dwt = toDateWithoutTime(fullDateStr);

			const queryLoadedMcb = (): any => {
				let found: any = null;
				if (typeof em.getMonthlySubCategoryBudgetById === 'function') {
					found = em.getMonthlySubCategoryBudgetById(mcbId);
				}
				if (!found && mcbColl?.collectionByEntityId?.dictionaryObj?.[mcbId]) {
					found = mcbColl.collectionByEntityId.dictionaryObj[mcbId];
				}
				if (!found && typeof em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth === 'function') {
					try {
						found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, monthPrefix);
					} catch {}
					if (!found) {
						try {
							found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, fullDateStr);
						} catch {}
					}
					if (!found && dwt) {
						try {
							found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, dwt);
						} catch {}
					}
				}
				if (!found) {
					const currentMcbs = getEntitiesFromCollection(mcbColl);
					const searchPool = currentMcbs.length >= mcbs.length ? currentMcbs : mcbs;
					found = searchPool.find(
						(m: any) =>
							(m.entityId || m.__entityId || m.id) === mcbId ||
							((m.subCategoryId || m.sub_category_id || m.entitiesSubcategoryId) === catId &&
								(m.month === monthPrefix ||
									m.month === fullDateStr ||
									m.month?.toString?.()?.slice?.(0, 7) === monthPrefix))
					);
				}
				return found || null;
			};

			let target = queryLoadedMcb();
			if (target) return target;

			// Attempt 1: Hydrate unloaded historical month from Server Object Collection (SOC)
			const socEntry = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj?.[mcbId];
			if (socEntry) {
				try {
					if (typeof em.mergeEntityFromServerObject === 'function') {
						em.mergeEntityFromServerObject('monthlySubCategoryBudget', socEntry);
					}
				} catch {}
				try {
					if (!queryLoadedMcb() && typeof mcbColl?.loadEntityFromServerObject === 'function') {
						mcbColl.loadEntityFromServerObject(socEntry);
					}
				} catch {}
				target = queryLoadedMcb();
				if (target) return target;
			}

			// Attempt 2: Materialize unloaded future month on BudgetViewModel / EntityManager
			const dateArg = dwt || fullDateStr;
			const monthInitializers: Array<() => void> = [
				() => bvm?.ensureMonthlyBudgetExistsForMonth?.(dateArg),
				() => em?.createNewMonthlyBudgetIfNeeded?.(dateArg),
				() => em?.getOrCreateMonthlyBudgetByMonth?.(dateArg),
				() => em?.addMonthlyBudgetIfNeeded?.(dateArg),
				() => budgetSvc?.ensureMonthlyBudgetExistsForMonth?.(dateArg)
			];
			for (const initFn of monthInitializers) {
				try {
					initFn();
					target = queryLoadedMcb();
					if (target) return target;
				} catch {}
			}

			return null;
		};

		let appliedCount = 0;
		const itemErrors: string[] = [];
		const failedItems: Array<{ index: number; error: string }> = [];

		// Clear any pending native undo flag before executing a non-undo write changeset
		clearNativeUndoState();

		const changeSetStart = performance.now();
		// Wrap all operations inside a single transactional changeset
		em.performAsSingleChangeSet(() => {
			for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
				const payload = items[itemIndex];
				try {
					if (!payload || typeof payload !== 'object') {
						throw new Error('Invalid batch write item payload');
					}
					const {
						type,
						categoryId: rawCategoryId,
						month,
						movementAmount,
						targetBudgeted,
						note,
						goalType,
						goalTarget,
						goalCreatedOn,
						goalTargetMonth,
						goalNeedsWholeAmount,
						goalCadence,
						goalCadenceFrequency,
						goalDay,
						isSnoozed
					} = payload;

					if (typeof type !== 'string' || !type) {
						throw new Error('Invalid batch write operation type');
					}

					if (type !== 'month_note' && type !== 'create_category') {
						if (!isSafeEntityId(rawCategoryId)) {
							throw new Error(`Invalid category/group entity ID for "${type}"`);
						}
					} else if (
						rawCategoryId !== undefined &&
						rawCategoryId !== null &&
						rawCategoryId !== ''
					) {
						if (!isSafeEntityId(rawCategoryId)) {
							throw new Error(`Invalid entity ID for "${type}"`);
						}
					}

					const categoryId =
						rawCategoryId && tempToRealCategoryId.has(rawCategoryId)
							? tempToRealCategoryId.get(rawCategoryId)!
							: rawCategoryId;

					if (type === 'budget') {
						if (!isIsoMonthStr(month)) {
							throw new Error(`Invalid month format for budget write: ${String(month)}`);
						}
						if (targetBudgeted !== undefined) {
							if (typeof targetBudgeted !== 'number' || !Number.isFinite(targetBudgeted)) {
								throw new Error(`Invalid targetBudgeted value: ${String(targetBudgeted)}`);
							}
						} else if (
							movementAmount !== undefined &&
							(typeof movementAmount !== 'number' || !Number.isFinite(movementAmount))
						) {
							throw new Error(`Invalid movementAmount value: ${String(movementAmount)}`);
						}

						const monthPrefix = month.slice(0, 7);
						const mcbId = `mcb/${monthPrefix}/${categoryId}`;
						const target = resolveMcbForWrite(categoryId, monthPrefix);

						if (!target) {
							bridgeLog.error('bridge.target_mcb_not_found');
							throw new Error(`Target MCB not found: ${mcbId}`);
						}

						touchedCategoryIds.add(categoryId);
						recordTouchedMonth(monthPrefix);
						hasBudgetOrMonthChange = true;
						sessionEditedMcbs.add(mcbId);

						const rawCurrentBudgeted = (target as any).budgeted;
						const currentBudgetedMilliunits =
							typeof rawCurrentBudgeted === 'number' && Number.isFinite(rawCurrentBudgeted)
								? rawCurrentBudgeted
								: 0;
						// Record pre-write budgeted value before Ember mutates target so autoTombstoneMoneyMovements
						// never computes a zero delta on previously unloaded historical MCBs.
						if (!previousBudgetedValues.has(mcbId)) {
							previousBudgetedValues.set(mcbId, currentBudgetedMilliunits);
						}
						const targetBudgetedMilliunits =
							targetBudgeted !== undefined
								? Math.round(targetBudgeted * 1000)
								: currentBudgetedMilliunits + Math.round((movementAmount || 0) * 1000);
						if (!Number.isFinite(targetBudgetedMilliunits)) {
							throw new Error('Computed non-finite targetBudgetedMilliunits');
						}

						const deltaMilliunits = targetBudgetedMilliunits - currentBudgetedMilliunits;
						if (deltaMilliunits === 0) {
							appliedCount++;
							continue;
						}

						if (typeof bvm?.moveMoneyBetweenMonthlySubCategoryBudgets === 'function') {
							try {
								if (deltaMilliunits > 0) {
									bvm.moveMoneyBetweenMonthlySubCategoryBudgets(null, target, deltaMilliunits);
								} else {
									bvm.moveMoneyBetweenMonthlySubCategoryBudgets(target, null, -deltaMilliunits);
								}
							} catch (e: unknown) {
								bridgeLog.warn('move_money_helper_fallback', {
									reason: getErrorMessage(e)
								});
							}
						}

						// Ensure target.budgeted is explicitly set to targetBudgetedMilliunits on the Ember entity
						if ((target as any).budgeted !== targetBudgetedMilliunits) {
							if (typeof (target as any).set === 'function') {
								(target as any).set('budgeted', targetBudgetedMilliunits);
							} else {
								(target as any).budgeted = targetBudgetedMilliunits;
							}
						}
						appliedCount++;
					} else if (type === 'note') {
						if (
							note !== undefined &&
							note !== null &&
							(typeof note !== 'string' || note.length > 50_000)
						) {
							throw new Error('Invalid note payload: expected string <= 50000 chars or null');
						}
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) {
							throw new Error(`Category not found for note update: ${categoryId}`);
						}
						const currentNote = cat.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) {
							if (typeof cat.setNote === 'function') {
								cat.setNote(targetNote);
							} else {
								cat.note = targetNote;
							}
						}
						touchedCategoryIds.add(categoryId);
						hasNoteChange = true;
						appliedCount++;
					} else if (type === 'month_note') {
						if (
							note !== undefined &&
							note !== null &&
							(typeof note !== 'string' || note.length > 50_000)
						) {
							throw new Error('Invalid month_note payload: expected string <= 50000 chars or null');
						}
						if (!isIsoMonthStr(month)) {
							throw new Error(`Invalid month format for month_note: ${String(month)}`);
						}
						const monthPrefix = month.slice(0, 7);
						const mbId = `mb/${monthPrefix}/${activeBudgetVersionId}`;
						let mb = em.getMonthlyBudgetById?.(mbId);
						if (!mb) {
							const socMb = mbColl?.serverObjectCollection?.collectionById?.dictionaryObj?.[mbId];
							if (socMb && typeof em.mergeEntityFromServerObject === 'function') {
								try {
									em.mergeEntityFromServerObject('monthlyBudget', socMb);
									mb = em.getMonthlyBudgetById?.(mbId);
								} catch {}
							}
							if (!mb) {
								const dwt = toDateWithoutTime(`${monthPrefix}-01`);
								try {
									mb = em.getOrCreateMonthlyBudgetByMonth?.(dwt || `${monthPrefix}-01`);
								} catch {}
							}
						}
						if (!mb) {
							throw new Error(`Monthly budget not found for month note: ${mbId}`);
						}
						const currentNote = mb.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) {
							if (typeof mb.setNote === 'function') {
								mb.setNote(targetNote);
							} else {
								mb.note = targetNote;
							}
						}
						recordTouchedMonth(monthPrefix);
						hasBudgetOrMonthChange = true;
						appliedCount++;
					} else if (type === 'target') {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) {
							throw new Error(`Category not found for target update: ${categoryId}`);
						}
						if (
							goalTarget !== undefined &&
							goalTarget !== null &&
							(typeof goalTarget !== 'number' || !Number.isFinite(goalTarget))
						) {
							throw new Error(`Invalid goalTarget value: ${String(goalTarget)}`);
						}
						if (
							goalCadence !== undefined &&
							goalCadence !== null &&
							(typeof goalCadence !== 'number' || !Number.isFinite(goalCadence))
						) {
							throw new Error(`Invalid goalCadence value: ${String(goalCadence)}`);
						}
						if (
							goalCadenceFrequency !== undefined &&
							goalCadenceFrequency !== null &&
							(typeof goalCadenceFrequency !== 'number' || !Number.isFinite(goalCadenceFrequency))
						) {
							throw new Error(
								`Invalid goalCadenceFrequency value: ${String(goalCadenceFrequency)}`
							);
						}
						if (
							goalDay !== undefined &&
							goalDay !== null &&
							(typeof goalDay !== 'number' || !Number.isFinite(goalDay))
						) {
							throw new Error(`Invalid goalDay value: ${String(goalDay)}`);
						}
						if (
							goalCreatedOn !== undefined &&
							goalCreatedOn !== null &&
							!isIsoMonthStr(goalCreatedOn)
						) {
							throw new Error(`Invalid goalCreatedOn format: ${String(goalCreatedOn)}`);
						}
						if (
							goalTargetMonth !== undefined &&
							goalTargetMonth !== null &&
							!isIsoMonthStr(goalTargetMonth)
						) {
							throw new Error(`Invalid goalTargetMonth format: ${String(goalTargetMonth)}`);
						}
						const gType = goalType || null;
						const gTarget = gType && goalTarget ? Math.round(goalTarget * 1000) : 0;
						const gTargetMonth = gType ? goalTargetMonth || null : null;
						const gWholeAmount = gType ? Boolean(goalNeedsWholeAmount) : false;
						const gCadence = gType && goalCadence !== undefined ? goalCadence : null;
						const gCadenceFreq =
							gType && goalCadenceFrequency !== undefined ? goalCadenceFrequency : null;
						const gDay = gType && goalDay !== undefined ? goalDay : null;
						const gCreatedOn = gType ? goalCreatedOn || null : null;

						const toYnabDate = (dStr: string | null) => {
							if (!dStr) return null;
							const cleanStr = dStr.length === 7 ? `${dStr}-01` : dStr;
							return toDateWithoutTime(cleanStr, cat) || cleanStr;
						};

						const budgetMonthDate = toYnabDate(gCreatedOn);
						const targetDateObj = toYnabDate(gTargetMonth);

						// 1. Invoke native CategoryEditor if available
						let appliedViaEditor = false;
						if (typeof cat.getCategoryEditor === 'function') {
							try {
								const editor = cat.getCategoryEditor(budgetMonthDate);
								if (editor) {
									if (budgetMonthDate && 'budgetMonth' in editor) {
										editor.budgetMonth = budgetMonthDate;
									}
									if (gType === null) {
										if (typeof editor.clearTarget === 'function') {
											editor.clearTarget();
											appliedViaEditor = true;
										}
									} else if (typeof editor.createOrUpdateTargetByType === 'function') {
										editor.createOrUpdateTargetByType(
											gType,
											gTarget,
											targetDateObj,
											gCadence,
											gCadenceFreq,
											gDay,
											budgetMonthDate
										);
										if (typeof editor.setGoalNeedsWholeAmount === 'function') {
											editor.setGoalNeedsWholeAmount(gWholeAmount);
										} else if ('goalNeedsWholeAmount' in editor) {
											editor.goalNeedsWholeAmount = gWholeAmount;
										}
										appliedViaEditor = true;
									}
									if (appliedViaEditor && typeof editor.saveChanges === 'function') {
										editor.saveChanges();
									}
								}
							} catch (editorErr) {
								appliedViaEditor = false;
								bridgeLog.warn('category_editor_fallback', {
									reason: getErrorMessage(editorErr)
								});
							}
						}

						// 2. Direct Ember model setters & properties (fallback when CategoryEditor did not apply)
						if (!appliedViaEditor) {
							if (typeof cat.setGoalType === 'function') {
								cat.setGoalType(gType);
								cat.setGoalTargetAmount(gTarget);
								cat.setGoalTargetDate(targetDateObj);
								cat.setGoalNeedsWholeAmount(gWholeAmount);
								if (typeof cat.setMonthlyFunding === 'function') {
									cat.setMonthlyFunding(gType === 'MF' ? gTarget : 0);
								} else {
									cat.monthlyFunding = gType === 'MF' ? gTarget : 0;
								}
								if (budgetMonthDate) {
									if (typeof cat.setGoalCreatedOn === 'function')
										cat.setGoalCreatedOn(budgetMonthDate);
									else if (typeof cat.set === 'function') cat.set('goalCreatedOn', budgetMonthDate);
									else cat.goalCreatedOn = budgetMonthDate;
								} else if (gType === null) {
									if (typeof cat.setGoalCreatedOn === 'function') cat.setGoalCreatedOn(null);
									else if (typeof cat.set === 'function') cat.set('goalCreatedOn', null);
									else cat.goalCreatedOn = null;
								}
								if (typeof cat.setGoalCadence === 'function') cat.setGoalCadence(gCadence);
								else cat.goalCadence = gCadence;
								if (typeof cat.setGoalCadenceFrequency === 'function')
									cat.setGoalCadenceFrequency(gCadenceFreq);
								else cat.goalCadenceFrequency = gCadenceFreq;
								if (typeof cat.setGoalDay === 'function') cat.setGoalDay(gDay);
								else cat.goalDay = gDay;
							} else {
								cat.goalType = gType;
								cat.goalTargetAmount = gTarget;
								cat.monthlyFunding = gType === 'MF' ? gTarget : 0;
								cat.goalTargetDate = targetDateObj;
								cat.goalNeedsWholeAmount = gWholeAmount;
								if (budgetMonthDate) {
									if (typeof cat.set === 'function') cat.set('goalCreatedOn', budgetMonthDate);
									else cat.goalCreatedOn = budgetMonthDate;
								} else if (gType === null) {
									if (typeof cat.set === 'function') cat.set('goalCreatedOn', null);
									else cat.goalCreatedOn = null;
								}
								cat.goalCadence = gCadence;
								cat.goalCadenceFrequency = gCadenceFreq;
								cat.goalDay = gDay;
							}
						}

						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
					} else if (type === 'snooze') {
						if (!isIsoMonthStr(month)) {
							throw new Error(`Invalid month format for snooze: ${String(month)}`);
						}
						const monthPrefix = month.slice(0, 7);
						const mcbId = `mcb/${monthPrefix}/${categoryId}`;
						const mcb = resolveMcbForWrite(categoryId, monthPrefix);
						if (mcb) {
							const currentlySnoozed = !!(
								mcb.goal_snoozed_at ||
								mcb.goalSnoozedAt ||
								mcb.isGoalSnoozed ||
								mcb.isSnoozed
							);
							const targetSnoozed = !!isSnoozed;
							if (currentlySnoozed !== targetSnoozed) {
								applySnoozeToMcb(mcb, targetSnoozed, em, mcbColl, toDateWithoutTime);
							}
							touchedCategoryIds.add(categoryId);
							recordTouchedMonth(monthPrefix);
							appliedCount++;
						} else {
							throw new Error(`Target MCB not found for snooze: ${mcbId}`);
						}
					} else if (type === 'create_category') {
						const groupId = payload.groupId || payload.categoryGroupId || categoryId;
						const rawName = payload.name !== undefined ? payload.name : payload.categoryName;
						if (
							rawName !== undefined &&
							rawName !== null &&
							(typeof rawName !== 'string' || rawName.trim().length === 0 || rawName.length > 500)
						) {
							throw new Error('Invalid category name for create_category');
						}
						const name = typeof rawName === 'string' ? rawName : 'New Category';
						if (!isSafeEntityId(groupId)) {
							throw new Error(`Invalid groupId for category creation: ${String(groupId)}`);
						}
						const group = em.getMasterCategoryById?.(groupId) || em.getCategoryGroupById?.(groupId);
						if (!group) {
							throw new Error(`Master category group not found for creation: ${groupId}`);
						}
						const subColl = getCollectionByName(em, 'subCategoriesCollection') || em.subCategories;
						const existingIds = new Set(
							getEntitiesFromCollection(subColl).map((s: any) => s.entityId || s.__entityId || s.id)
						);
						let realCategoryId: string | null = null;
						const cvm = budgetSvc?.categoriesViewModel || bvm?.categoriesViewModel;

						if (budgetSvc && typeof budgetSvc.createCategory === 'function') {
							const created = budgetSvc.createCategory(group, name);
							realCategoryId =
								created?.entityId ||
								created?.__entityId ||
								created?.id ||
								created?.subCategory?.entityId ||
								created?.subCategory?.id ||
								null;
						} else if (
							cvm &&
							typeof cvm.getSubCategoryForCreation === 'function' &&
							subColl &&
							typeof subColl.addItem === 'function'
						) {
							const subCat = cvm.getSubCategoryForCreation(groupId);
							if (!subCat) {
								throw new Error(`getSubCategoryForCreation returned null for group ${groupId}`);
							}
							if (typeof subCat.setName === 'function') subCat.setName(name);
							else if (typeof subCat.set === 'function') subCat.set('name', name);
							else subCat.name = name;

							// Place new category at the end of its group
							let maxSortable = 0;
							for (const existingSub of getEntitiesFromCollection(subColl)) {
								const mId =
									getPropertyValue(existingSub, 'masterCategoryId') ||
									existingSub?.entities_master_category_id;
								const sIdx = getPropertyValue(existingSub, 'sortableIndex');
								if (mId === groupId && typeof sIdx === 'number' && sIdx > maxSortable) {
									maxSortable = sIdx;
								}
							}
							const nextSortable = maxSortable + 10000;
							if (typeof subCat.setSortableIndex === 'function') {
								subCat.setSortableIndex(nextSortable);
							} else if (typeof subCat.set === 'function') {
								subCat.set('sortableIndex', nextSortable);
							} else {
								subCat.sortableIndex = nextSortable;
							}

							subColl.addItem(subCat);
							realCategoryId = subCat.entityId || subCat.__entityId || subCat.id || null;
						} else {
							throw new Error(
								'Neither budgetService.createCategory nor categoriesViewModel.getSubCategoryForCreation is available'
							);
						}

						if (!realCategoryId) {
							const subCollAfter =
								getCollectionByName(em, 'subCategoriesCollection') || em.subCategories;
							const afterSubs = getEntitiesFromCollection(subCollAfter);
							const matchingSub = afterSubs.find((s: any) => {
								const sid = s.entityId || s.__entityId || s.id;
								return sid && !existingIds.has(sid);
							});
							realCategoryId =
								matchingSub?.entityId || matchingSub?.__entityId || matchingSub?.id || null;
						}
						if (!realCategoryId) {
							throw new Error(
								`Failed to resolve created category ID (entity=category, tempCategoryId=${rawCategoryId || 'none'})`
							);
						}
						const rawNote = payload.note;
						if (
							rawNote !== undefined &&
							rawNote !== null &&
							(typeof rawNote !== 'string' || rawNote.length > 50_000)
						) {
							throw new Error('Invalid note payload for create_category');
						}
						if (typeof rawNote === 'string' && rawNote.length > 0) {
							const createdSub = em.getSubCategoryById?.(realCategoryId);
							if (createdSub) {
								if (typeof createdSub.setNote === 'function') {
									createdSub.setNote(rawNote);
								} else if (typeof createdSub.set === 'function') {
									createdSub.set('note', rawNote);
								} else {
									createdSub.note = rawNote;
								}
							}
						}
						if (rawCategoryId) {
							createdCategories.push({
								tempCategoryId: rawCategoryId,
								realCategoryId
							});
							tempToRealCategoryId.set(rawCategoryId, realCategoryId);
						}
						touchedCategoryIds.add(realCategoryId);
						touchedGroupIds.add(groupId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug('category_created');
					} else if (type === 'rename_category') {
						const targetName = payload.name;
						if (
							typeof targetName !== 'string' ||
							targetName.trim().length === 0 ||
							targetName.length > 500
						) {
							throw new Error('Invalid category name for rename_category');
						}
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) {
							throw new Error(`Category not found for rename: ${categoryId}`);
						}
						if (cat.name !== targetName) {
							if (typeof cat.setName === 'function') {
								cat.setName(targetName);
							} else if (typeof cat.set === 'function') {
								cat.set('name', targetName);
							} else {
								cat.name = targetName;
							}
							bridgeLog.debug('category_renamed');
						}
						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
					} else if (type === 'hide_category') {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) {
							throw new Error(`Category not found for hide: ${categoryId}`);
						}
						if (typeof cat.setIsHidden === 'function') {
							cat.setIsHidden(true);
						} else if (typeof cat.set === 'function') {
							cat.set('isHidden', true);
							cat.set('hidden', true);
							cat.set('is_hidden', true);
						} else {
							cat.hidden = true;
							cat.is_hidden = true;
						}
						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug('category_hidden');
					} else if (type === 'unhide_category') {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) {
							throw new Error(`Category not found for unhide: ${categoryId}`);
						}
						if (typeof cat.setIsHidden === 'function') {
							cat.setIsHidden(false);
						} else if (typeof cat.set === 'function') {
							cat.set('isHidden', false);
							cat.set('hidden', false);
							cat.set('is_hidden', false);
						} else {
							cat.hidden = false;
							cat.is_hidden = false;
						}
						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug('category_unhidden');
					} else if (type === 'delete_category') {
						const cat = em.getSubCategoryById?.(categoryId);
						if (cat) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === 'function') {
								try {
									budgetSvc.deleteCategory(cat);
								} catch (e: unknown) {
									bridgeLog.warn('delete_category_tombstone_fallback', {
										reason: getErrorMessage(e)
									});
									cat.is_tombstone = true;
									cat.isTombstone = true;
								}
							} else if (typeof cat.deleteRecord === 'function') {
								cat.deleteRecord();
							} else {
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
							touchedCategoryIds.add(categoryId);
							hasTargetOrCategoryChange = true;
							hasBudgetOrMonthChange = true;
							hasCategoryDelete = true;
							appliedCount++;
							bridgeLog.debug('category_deleted');
						} else {
							appliedCount++;
							bridgeLog.debug('category_delete_idempotent');
						}
					} else if (type === 'rename_master_category') {
						const targetName = payload.name;
						if (
							typeof targetName !== 'string' ||
							targetName.trim().length === 0 ||
							targetName.length > 500
						) {
							throw new Error('Invalid group name for rename_master_category');
						}
						const group =
							em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) {
							throw new Error(`Category group not found for rename: ${categoryId}`);
						}
						if (group.name !== targetName) {
							if (typeof group.setName === 'function') {
								group.setName(targetName);
							} else if (typeof group.set === 'function') {
								group.set('name', targetName);
							} else {
								group.name = targetName;
							}
							bridgeLog.debug('group_renamed');
						}
						touchedGroupIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
					} else if (type === 'hide_master_category') {
						const group =
							em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) {
							throw new Error(`Category group not found for hide: ${categoryId}`);
						}
						if (typeof group.setIsHidden === 'function') {
							group.setIsHidden(true);
						} else if (typeof group.set === 'function') {
							group.set('isHidden', true);
							group.set('hidden', true);
							group.set('is_hidden', true);
						} else {
							group.hidden = true;
							group.is_hidden = true;
						}
						touchedGroupIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug('group_hidden');
					} else if (type === 'unhide_master_category') {
						const group =
							em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) {
							throw new Error(`Category group not found for unhide: ${categoryId}`);
						}
						if (typeof group.setIsHidden === 'function') {
							group.setIsHidden(false);
						} else if (typeof group.set === 'function') {
							group.set('isHidden', false);
							group.set('hidden', false);
							group.set('is_hidden', false);
						} else {
							group.hidden = false;
							group.is_hidden = false;
						}
						touchedGroupIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug('group_unhidden');
					} else if (type === 'delete_master_category') {
						const group =
							em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (group) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === 'function') {
								try {
									budgetSvc.deleteCategory(group);
								} catch (e: unknown) {
									bridgeLog.warn('delete_group_tombstone_fallback', {
										reason: getErrorMessage(e)
									});
									group.is_tombstone = true;
									group.isTombstone = true;
								}
							} else if (typeof group.deleteRecord === 'function') {
								group.deleteRecord();
							} else {
								group.is_tombstone = true;
								group.isTombstone = true;
							}
							touchedGroupIds.add(categoryId);
							hasTargetOrCategoryChange = true;
							hasBudgetOrMonthChange = true;
							hasCategoryDelete = true;
							appliedCount++;
							bridgeLog.debug('group_deleted');
						} else {
							appliedCount++;
							bridgeLog.debug('group_delete_idempotent');
						}
					}
				} catch (itemErr: unknown) {
					const errMsg = getErrorMessage(itemErr);
					itemErrors.push(errMsg);
					failedItems.push({ index: itemIndex, error: errMsg });
					bridgeLog.warn('batch_item_write_error', {
						opType: String(payload?.type ?? ''),
						reason: errMsg
					});
				}
			}
		});
		const changeSetMs = performance.now() - changeSetStart;

		if (appliedCount === 0 && items.length > 0) {
			throw new Error(
				itemErrors.length > 0 ? itemErrors.join('; ') : 'No operations applied in batch'
			);
		}

		if (itemErrors.length > 0) {
			bridgeLog.warn('batch_partial_write', {
				appliedCount,
				totalCount: items.length,
				errorCount: itemErrors.length
			});
		}

		bridgeLog.debug('batch_write_applied', { appliedCount, totalCount: items.length });

		const postWriteDeviceKnowledge =
			em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge;
		const postWriteBudgetId =
			capturedBudgetVersionId || activeBudgetVersionId || extractBudgetVersionFromPage();

		if (batchId) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'APPLY_NATIVE_BATCH_WRITE_SUCCESS',
				payload: {
					batchId,
					count: appliedCount,
					createdCategories,
					failedItems,
					budgetId: postWriteBudgetId,
					...(typeof postWriteDeviceKnowledge === 'number' &&
					Number.isFinite(postWriteDeviceKnowledge)
						? { deviceKnowledge: postWriteDeviceKnowledge }
						: {})
				}
			});
		}

		// For pure budget / snooze / month_note batches, syncQueue already persisted exact optimistic
		// state and APPLY_NATIVE_BATCH_WRITE_SUCCESS already advances maxDeviceKnowledgeByBudget.
		// Skipping redundant 0ms readback avoids stale calc clobber (Rollover RTA bounce) and saves
		// an unnecessary Dexie rw transaction + delta patch; server XHR reconciles authoritatively.
		let ackBuildMs = 0;
		let ackMcbsCount = 0;
		if (hasTargetOrCategoryChange || hasNoteChange || hasCategoryDelete) {
			const ackBuildStart = performance.now();
			try {
				const { payload: ackPayload, mcbsCount } = buildScopedEmberAckPayload(em, {
					touchedCategoryIds,
					touchedGroupIds,
					earliestTouchedMonth,
					hasBudgetOrMonthChange,
					hasTargetOrCategoryChange,
					hasNoteChange,
					includeDeletedRtaReadback: hasCategoryDelete,
					source: 'native_write_ack',
					activeBudgetVersionId
				});
				ackMcbsCount = mcbsCount;
				if (ackPayload) {
					postBudgetDataResponse(ackPayload);
				}
				ackBuildMs = performance.now() - ackBuildStart;
			} catch (ackErr: unknown) {
				ackBuildMs = performance.now() - ackBuildStart;
				bridgeLog.warn('post_write_readback_warning', {
					reason: getErrorMessage(ackErr)
				});
			}
		} else {
			lastLocalAck = null;
		}

		bridgeLog.metric('bridge.native_write_ms', changeSetMs, {
			itemCount: items.length,
			appliedCount,
			failedCount: failedItems.length,
			ackBuildMs: Math.round(ackBuildMs * 10) / 10,
			ackMcbs: ackMcbsCount
		});
	} catch (e: unknown) {
		const errMsg = getErrorMessage(e);
		bridgeLog.error('bridge.native_write_error', e, { itemCount: items.length });
		if (batchId) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId, error: errMsg }
			});
		}
	}
}

function handleApplyNativeWrite(payload: unknown) {
	if (!payload || typeof payload !== 'object') return;
	handleApplyNativeBatchWrite([payload]);
}

function autoTombstoneMoneyMovements(reqData: any): boolean {
	if (!reqData || !reqData.changed_entities) {
		return false;
	}

	const mcbs = reqData.changed_entities.be_monthly_subcategory_budgets;
	if (!Array.isArray(mcbs) || mcbs.length === 0) {
		return false;
	}

	// Always keep previousBudgetedValues up-to-date with outgoing budget changes.
	// If this request is NOT part of an active native Undo operation, exit immediately.
	// This ensures normal budget editing, auto-assign, and manual moves NEVER delete historical moves.
	if (!isPerformingNativeUndo) {
		for (const mcb of mcbs) {
			if (mcb && mcb.id && typeof mcb.budgeted === 'number') {
				previousBudgetedValues.set(mcb.id, mcb.budgeted);
				sessionEditedMcbs.add(mcb.id);
			}
		}
		return false;
	}

	bridgeLog.debug('auto_tombstone_active');

	try {
		const owner = getEmberOwner();
		const em = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager();
		if (!em) {
			bridgeLog.debug('auto_tombstone_no_em');
			return false;
		}

		const movementsColl = em.budgetSourceCollections?.map?.moneyMovementsCollection;
		const movementsList = extractListFromCollection(movementsColl);

		const activeMovements = movementsList.filter((m: any) => {
			const isTomb =
				getPropertyValue(m, 'isTombstone') === true ||
				getPropertyValue(m, 'is_tombstone') === true ||
				m.isTombstone === true ||
				m.isDeleted === true;
			return !isTomb;
		});

		const movementsToTombstone: any[] = [];
		const existingMovements = reqData.changed_entities.be_money_movements || [];
		const queuedMovementIds = new Set<string>(
			existingMovements.map((m: any) => m?.id).filter((id: unknown): id is string => Boolean(id))
		);
		const now = Date.now();
		pruneExpiredPendingUndoTracking(now);
		const MAX_UNDO_RECENCY_MS = 120_000; // 2 minutes maximum recency to prevent matching old historical moves
		const movementFields = [
			'id',
			'entityId',
			'isTombstone',
			'toMonthlySubcategoryBudgetId',
			'fromMonthlySubcategoryBudgetId',
			'moneyMovementGroupId',
			'entitiesMoneyMovementGroupId',
			'amount',
			'performedByUserId',
			'note',
			'source',
			'moveStartedAt',
			'moveAcceptedAt'
		];
		const queueMovementTombstone = (movement: any) => {
			const serialized = serializeEmberModel(movement, movementFields);
			const snakeObj = {
				id: serialized.id || serialized.entityId,
				is_tombstone: true,
				to_entities_monthly_subcategory_budget_id: serialized.toMonthlySubcategoryBudgetId,
				from_entities_monthly_subcategory_budget_id: serialized.fromMonthlySubcategoryBudgetId,
				entities_money_movement_group_id:
					serialized.moneyMovementGroupId ?? serialized.entitiesMoneyMovementGroupId ?? null,
				amount: serialized.amount,
				performed_by_user_id: serialized.performedByUserId,
				note: serialized.note,
				source: serialized.source,
				move_started_at: serialized.moveStartedAt,
				move_accepted_at: serialized.moveAcceptedAt
			};
			if (snakeObj.id && !queuedMovementIds.has(snakeObj.id)) {
				queuedMovementIds.add(snakeObj.id);
				movementsToTombstone.push(snakeObj);
				bridgeLog.debug('auto_tombstone_movement');
			}
		};

		// Tier 1: Directly tombstone all accumulated movement IDs captured across rapid consecutive undos
		if (pendingUndoMovementIds.size > 0) {
			for (const m of activeMovements) {
				const mId = getPropertyValue(m, 'entityId') || getPropertyValue(m, 'id');
				if (typeof mId === 'string' && pendingUndoMovementIds.has(mId)) {
					queueMovementTombstone(m);
				}
			}
		}

		const getMoveTime = (m: any): number => {
			const moveStartedAtStr =
				getPropertyValue(m, 'moveStartedAt') || getPropertyValue(m, 'move_started_at');
			return moveStartedAtStr ? new Date(moveStartedAtStr).getTime() : 0;
		};
		const sortNewestFirst = (a: any, b: any) => getMoveTime(b) - getMoveTime(a);

		for (const mcb of mcbs) {
			const mcbId = mcb.id;
			const budgetedNew = mcb.budgeted;
			if (typeof budgetedNew !== 'number') continue;

			// Find current subcategory budget in Ember to compute delta
			const currentMcb = getRecordFromEm(em, 'monthlySubCategoryBudget', mcbId);
			if (!currentMcb) {
				continue;
			}

			const budgetedCurrent = getPropertyValue(currentMcb, 'budgeted') || 0;
			const budgetedOld = previousBudgetedValues.has(mcbId)
				? previousBudgetedValues.get(mcbId)!
				: budgetedCurrent;

			const delta = budgetedNew - budgetedOld;

			// Cache the new value for future calculations
			previousBudgetedValues.set(mcbId, budgetedNew);

			// Build candidate deltas: individual per-undo step deltas (for coalesced rapid undos)
			// followed by the overall MCB delta.
			const stepDeltasForMcb = pendingUndoStepDeltas
				.filter((s) => s.mcbId === mcbId && s.delta !== 0)
				.map((s) => s.delta);
			const candidateDeltas =
				stepDeltasForMcb.length > 0 ? stepDeltasForMcb : delta !== 0 ? [delta] : [];
			if (candidateDeltas.length === 0) continue;

			for (const candDelta of candidateDeltas) {
				const targetAmount = Math.abs(candDelta);
				const matchesEndpointAndAmount = (m: any): boolean => {
					const mId = getPropertyValue(m, 'entityId') || getPropertyValue(m, 'id');
					if (typeof mId === 'string' && queuedMovementIds.has(mId)) return false;
					const amount = getPropertyValue(m, 'amount') || 0;
					if (amount !== targetAmount) return false;
					if (candDelta < 0) {
						const toId =
							getPropertyValue(m, 'toMonthlySubcategoryBudgetId') ||
							getPropertyValue(m, 'to_entities_monthly_subcategory_budget_id');
						return toId === mcbId;
					} else {
						const fromId =
							getPropertyValue(m, 'fromMonthlySubcategoryBudgetId') ||
							getPropertyValue(m, 'from_entities_monthly_subcategory_budget_id');
						return fromId === mcbId;
					}
				};

				let matchingMovement = activeMovements
					.filter((m: any) => {
						if (!matchesEndpointAndAmount(m)) return false;
						const moveTime = getMoveTime(m);
						return moveTime > 0 && now - moveTime <= MAX_UNDO_RECENCY_MS && now - moveTime >= -5000;
					})
					.sort(sortNewestFirst)[0];

				if (!matchingMovement && (sessionEditedMcbs.has(mcbId) || pendingUndoMcbIds.has(mcbId))) {
					matchingMovement = activeMovements
						.filter((m: any) => {
							if (!matchesEndpointAndAmount(m)) return false;
							const moveTime = getMoveTime(m);
							if (!moveTime || moveTime < pageSessionStartTime - 5000 || now - moveTime < -5000) {
								return false;
							}
							if (capturedActiveUserId) {
								const performedBy = getPropertyValue(m, 'performedByUserId');
								if (performedBy && performedBy !== capturedActiveUserId) {
									return false;
								}
							}
							return true;
						})
						.sort(sortNewestFirst)[0];
				}

				if (matchingMovement) {
					queueMovementTombstone(matchingMovement);
				}
			}
		}

		// Always clear pending undo state once the undo XHR has been processed
		clearNativeUndoState();
		if (movementsToTombstone.length > 0) {
			if (!reqData.changed_entities.be_money_movements) {
				reqData.changed_entities.be_money_movements = [];
			}
			reqData.changed_entities.be_money_movements.push(...movementsToTombstone);
			return true;
		}
	} catch (e: unknown) {
		bridgeLog.warn('auto_tombstone_error', { reason: getErrorMessage(e) });
	}
	return false;
}

// ─── Message listener ─────────────────────────────────────────────────────────

const ALLOWED_INBOUND_MESSAGE_TYPES = new Set([
	'PING',
	'PING_BRIDGE',
	'ACTIVATED',
	'FETCH_BUDGET',
	'BUDGET_SWITCH_STARTING',
	'APPLY_NATIVE_WRITE',
	'APPLY_NATIVE_BATCH_WRITE',
	'GET_UNDO_REDO_STATE',
	'TRIGGER_NATIVE_UNDO',
	'TRIGGER_NATIVE_REDO',
	'GET_RECENT_MOVES',
	'TRIGGER_NATIVE_REFRESH',
	'NAVIGATE_TO_TRANSACTION',
	'GET_RECONCILE_SUMMARY',
	'NAVIGATE_TO_ACCOUNT',
	'NAVIGATE_TO_ALL_ACCOUNTS',
	'SET_DEBUG_LOGGING'
]);

window.addEventListener('message', (event) => {
	if (event.source !== window || event.origin !== window.location.origin) return;
	if (!event.data || typeof event.data !== 'object' || event.data.namespace !== NAMESPACE) return;
	const { type, payload } = event.data;
	if (typeof type !== 'string' || !ALLOWED_INBOUND_MESSAGE_TYPES.has(type)) return;
	if (type === 'SET_DEBUG_LOGGING') {
		if (payload && typeof payload === 'object' && typeof payload.enabled === 'boolean') {
			setBridgeDebugLogging(payload.enabled);
		}
		return;
	}
	if (type === 'PING' || type === 'PING_BRIDGE') {
		bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
	} else if (type === 'ACTIVATED') {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const schedFp = computeScheduledFingerprint(
				liveSched.scheduledTransactions,
				liveSched.scheduledSubtransactions
			);
			if (schedFp !== lastPostedScheduledFingerprint) {
				lastPostedScheduledFingerprint = schedFp;
				const activeBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
				postBudgetDataResponse({
					budgetVersionId: activeBudget,
					budgetId: capturedBudgetId || activeBudget,
					activeUserId: capturedActiveUserId,
					syncType: 'delta',
					source: 'activated_scheduled_sync',
					scheduledTransactions: liveSched.scheduledTransactions,
					scheduledSubtransactions: liveSched.scheduledSubtransactions,
					isFullScheduledSnapshot: true
				});
			}
		}
	} else if (type === 'FETCH_BUDGET') {
		const rawBudgetId = payload?.budgetId;
		const rawWm = payload?.backfillWatermark;
		let parsedWatermark: BackfillWatermark | null | undefined = undefined;
		if (rawWm === null) {
			parsedWatermark = null;
		} else if (
			rawWm &&
			typeof rawWm === 'object' &&
			typeof rawWm.serverKnowledge === 'number' &&
			Number.isFinite(rawWm.serverKnowledge) &&
			rawWm.serverKnowledge > 0 &&
			typeof rawWm.txCount === 'number' &&
			Number.isFinite(rawWm.txCount) &&
			rawWm.txCount >= 0 &&
			typeof rawWm.subTxCount === 'number' &&
			Number.isFinite(rawWm.subTxCount) &&
			rawWm.subTxCount >= 0 &&
			typeof rawWm.mcbCount === 'number' &&
			Number.isFinite(rawWm.mcbCount) &&
			rawWm.mcbCount >= 0
		) {
			const wmBudgetId =
				(typeof rawWm.budgetId === 'string' && isValidBudgetId(rawWm.budgetId)
					? rawWm.budgetId
					: '') ||
				(typeof rawBudgetId === 'string' && isValidBudgetId(rawBudgetId) ? rawBudgetId : '') ||
				extractBudgetVersionFromPage();
			if (wmBudgetId) {
				parsedWatermark = {
					budgetId: wmBudgetId,
					serverKnowledge: rawWm.serverKnowledge,
					txCount: rawWm.txCount,
					subTxCount: rawWm.subTxCount,
					mcbCount: rawWm.mcbCount
				};
			}
		}
		if (rawBudgetId !== undefined && rawBudgetId !== null && rawBudgetId !== '') {
			if (!isValidBudgetId(rawBudgetId)) {
				bridgeLog.warn('fetch_budget_invalid_id');
				return;
			}
			handleFetchBudget(rawBudgetId, parsedWatermark);
		} else {
			handleFetchBudget(undefined, parsedWatermark);
		}
	} else if (type === 'BUDGET_SWITCH_STARTING') {
		const rawBudgetId = payload?.budgetId;
		if (rawBudgetId !== undefined && rawBudgetId !== null && rawBudgetId !== '') {
			if (!isValidBudgetId(rawBudgetId)) {
				bridgeLog.warn('budget_switch_invalid_id');
				return;
			}
		}
		const newBudgetId =
			(isValidBudgetId(rawBudgetId) ? rawBudgetId : '') || extractBudgetVersionFromPage();
		if (newBudgetId && isValidBudgetId(newBudgetId)) {
			if (capturedBudgetId && newBudgetId !== capturedBudgetId) {
				bridgeLog.debug('budget_switch_starting');
				pendingSwitchFetchBudget = '';
				resetBudgetPartitionBridgeState(newBudgetId);
				setTimeout(() => {
					if (pendingSwitchFetchBudget !== newBudgetId) {
						handleFetchBudget(newBudgetId);
					}
				}, 600);
			} else {
				capturedBudgetId = newBudgetId;
				capturedBudgetVersionId = newBudgetId;
			}
		}
	} else if (type === 'APPLY_NATIVE_WRITE') {
		handleApplyNativeWrite(payload);
	} else if (type === 'APPLY_NATIVE_BATCH_WRITE') {
		handleApplyNativeBatchWrite(payload);
	} else if (type === 'GET_UNDO_REDO_STATE') {
		tryHookUndoRedo();
		if (notifyUndoRedoState) {
			notifyUndoRedoState('query');
		}
	} else if (type === 'TRIGGER_NATIVE_UNDO') {
		tryHookUndoRedo();
		markNativeUndoStart();
		try {
			if (
				document.activeElement instanceof HTMLElement ||
				document.activeElement instanceof SVGElement
			) {
				document.activeElement.blur();
			}
			const owner = getEmberOwner();
			const em = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager
				? em._sharedLibInstance.getUndoRedoManager()
				: em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.undo === 'function') {
				// Clean up empty changesets from the top of the undo stack
				while (urm._undoStack && urm._undoStack.length > 0) {
					const latest = urm._undoStack[urm._undoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) {
						bridgeLog.debug('pop_empty_undo_changeset');
						urm._undoStack.pop();
					} else {
						break;
					}
				}
				urm.undo();
			}
		} catch (e: unknown) {
			bridgeLog.error('native_undo_error', e);
		}
	} else if (type === 'TRIGGER_NATIVE_REDO') {
		tryHookUndoRedo();
		clearNativeUndoState();
		try {
			if (
				document.activeElement instanceof HTMLElement ||
				document.activeElement instanceof SVGElement
			) {
				document.activeElement.blur();
			}
			const owner = getEmberOwner();
			const em = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager
				? em._sharedLibInstance.getUndoRedoManager()
				: em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.redo === 'function') {
				// Clean up empty changesets from the top of the redo stack
				while (urm._redoStack && urm._redoStack.length > 0) {
					const latest = urm._redoStack[urm._redoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) {
						bridgeLog.debug('pop_empty_redo_changeset');
						urm._redoStack.pop();
					} else {
						break;
					}
				}
				urm.redo();
			}
		} catch (e: unknown) {
			bridgeLog.error('native_redo_error', e);
		}
	} else if (type === 'GET_RECENT_MOVES') {
		const data = getRecentMovesData();
		bridgePostMessage({
			namespace: NAMESPACE,
			type: 'GET_RECENT_MOVES_RESPONSE',
			requestId: payload?.requestId,
			payload: data
		});
	} else if (type === 'TRIGGER_NATIVE_REFRESH') {
		const { targetMonth, hasEdits } = payload || {};
		let safeTargetMonth = '';
		if (targetMonth !== undefined && targetMonth !== null && targetMonth !== '') {
			if (!isSafeMonthParam(targetMonth)) {
				bridgeLog.warn('trigger_native_refresh_invalid_month');
			} else {
				safeTargetMonth = targetMonth;
			}
		}

		let transitionSuccess = false;
		if (safeTargetMonth) {
			transitionSuccess = transitionToNativeMonth(safeTargetMonth);
		}

		let syncResult = false;
		if (hasEdits === true) {
			syncResult = triggerNativeSync();
		}

		let routeResult = false;
		if (safeTargetMonth && !transitionSuccess) {
			routeResult = refreshNativeRoute();
		}
		bridgePostMessage({
			namespace: NAMESPACE,
			type: 'TRIGGER_NATIVE_REFRESH_RESULT',
			success: transitionSuccess || syncResult || routeResult
		});
	} else if (type === 'NAVIGATE_TO_TRANSACTION') {
		const { accountId, transactionId } = payload || {};
		// accountId may legitimately be null (sender falls back when unknown)
		if (!isSafeEntityId(transactionId) || (accountId != null && !isSafeEntityId(accountId))) {
			bridgeLog.warn('navigate_to_tx_invalid_payload');
			return;
		}
		navigateToTransaction(accountId ?? '', transactionId);
	} else if (type === 'GET_RECONCILE_SUMMARY') {
		scheduleReconcileSummaryBroadcast('requested', true);
	} else if (type === 'NAVIGATE_TO_ACCOUNT') {
		const accountId = payload?.accountId;
		if (!isValidBudgetId(accountId)) {
			bridgeLog.warn('navigate_to_account_invalid_payload');
			return;
		}
		navigateToAccount(accountId);
	} else if (type === 'NAVIGATE_TO_ALL_ACCOUNTS') {
		navigateToAllAccounts();
	}
});

// Signal readiness — covers case where Svelte listener registered before us
bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });

// Expose devtools router diagnostics in development builds only
registerDevtoolsDiagnostics();

// Attach Undo/Redo manager hook as soon as Ember boots (even before Advanced Plan view is opened)
[1000, 3000, 6000, 10000].forEach((delay) => {
	const t = setTimeout(() => {
		tryHookUndoRedo();
		if (delay >= 3000) {
			triggerSocReconciliation('periodic_watchdog');
		}
	}, delay);
	watchdogTimers.push(t);
});
