// page_script.ts
// Runs in the MAIN page context. Intercepts YNAB's XHR calls.
// YNAB uses XMLHttpRequest (via Ember/jQuery), not window.fetch.

const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';

function bridgePostMessage(message: any) {
	if (!window.location.origin || window.location.origin === 'null') return;
	window.postMessage(message, window.location.origin);
}

function safeGet(record: any, prop: string): any {
	if (!record) return undefined;
	try {
		const direct = record[prop];
		if (direct !== undefined) return direct;
	} catch (e) {}
	try {
		if (typeof record.get === 'function') {
			return record.get(prop);
		}
	} catch (e) {}
	return undefined;
}

function safeGetDateString(record: any, prop: string): string {
	const val = safeGet(record, prop);
	if (!val) return '';
	if (typeof val === 'string') return val;
	if (typeof val.toString === 'function') {
		const str = val.toString();
		if (str !== '[object Object]') return str;
	}
	return '';
}

function getTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Page script injected and listening.`);

function generateUUID(): string {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0;
		return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
	});
}

function extractActiveUserIdFromDOM(): string {
	try {
		const el = document.getElementById('ynab_client_constants');
		if (el && el.textContent) {
			const data = JSON.parse(el.textContent);
			if (data && data.USER && data.USER.id) {
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Extracted user ID from DOM:`, data.USER.id);
				return data.USER.id;
			}
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse ynab_client_constants:`,
			e
		);
	}
	return '';
}

const extDeviceId = generateUUID();

// ─── Captured state ───────────────────────────────────────────────────────────

const previousBudgetedValues = new Map<string, number>();

function cacheBudgetedValues(mcbs: any[] | undefined) {
	if (!mcbs) return;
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
let hasCapturedAuthHeaders = false; // true once we have session/auth tokens
let pendingFetchBudget = false; // FETCH_BUDGET arrived before headers captured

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
	let isCatalogRequest = false;
	let requestBody = '';
	let isBackfillRequest = false;

	const originalOpen = xhr.open.bind(xhr);
	xhr.open = function (method: string, url: string, ...rest: any[]) {
		requestUrl = url;
		isCatalogRequest = url.includes('/api/v1/catalog');
		return (originalOpen as any)(method, url, ...rest);
	};

	const originalSetRequestHeader = xhr.setRequestHeader.bind(xhr);
	xhr.setRequestHeader = function (name: string, value: string) {
		// Capture headers from ANY authenticated YNAB API call
		// (they all share the same session token, Castle token, etc.)
		const lower = name.toLowerCase();
		const isAuthHeader =
			lower.includes('x-session') ||
			lower.includes('x-castle') ||
			lower.includes('x-ynab') ||
			lower.includes('x-requested') ||
			lower === 'authorization';

		if (isAuthHeader) {
			pendingHeaders[lower] = value;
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
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] XHR Send intercepted. URL:`,
				requestUrl,
				'Body type:',
				typeof body,
				'Body length:',
				body ? (typeof body === 'string' ? body.length : 'unknown') : 0
			);
		}
		if (body && typeof body === 'string' && isCatalogRequest) {
			requestBody = body;
			try {
				let reqData: any = null;
				const trimmed = body.trim();
				if (trimmed.startsWith('{')) {
					reqData = JSON.parse(trimmed);
					console.log(
						`[${getTimestamp()}] [Advanced Plan Bridge] Parsed request body as JSON. Keys:`,
						Object.keys(reqData)
					);
				} else {
					const params = new URLSearchParams(body);
					const reqDataStr = params.get('request_data');
					if (reqDataStr) {
						reqData = JSON.parse(reqDataStr);
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Parsed request body from form parameter. Keys:`,
							Object.keys(reqData)
						);
					}
				}

				if (reqData) {
					// Auto-tombstone money movements for native Undo/Redo requests
					autoTombstoneMoneyMovements(reqData);

					// Re-serialize the modified body back
					if (trimmed.startsWith('{')) {
						body = JSON.stringify(reqData);
					} else {
						const params = new URLSearchParams(body);
						params.set('request_data', JSON.stringify(reqData));
						body = params.toString();
					}
					requestBody = body;

					if (reqData.sync_type === 'bootstrap') {
						if (!hasCapturedAuthHeaders) {
							hasCapturedAuthHeaders = true;
							capturedBudgetVersionId = reqData.budget_version_id;
							capturedBudgetId = extractBudgetVersionFromPage();
							// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Auth headers captured from:`, requestUrl);

							bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
						}
					} else if (reqData.sync_type === 'backfill') {
						isBackfillRequest = true;
					} else if (
						import.meta.env.DEV &&
						reqData.changed_entities &&
						Object.keys(reqData.changed_entities).length > 0
					) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Outgoing request sync metadata:`,
							JSON.stringify({
								starting_device_knowledge: reqData.starting_device_knowledge,
								ending_device_knowledge: reqData.ending_device_knowledge,
								device_knowledge_of_server: reqData.device_knowledge_of_server,
								sync_type: reqData.sync_type
							})
						);
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Outgoing changed_entities:`,
							JSON.stringify(reqData.changed_entities)
						);
					}
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === 'number')
						capturedSchemaVersion = reqData.schema_version;
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse request body in send:`,
					e
				);
			}
		}

		xhr.addEventListener('load', function () {
			// Merge auth headers we collected for this request
			// ALWAYS update if it's a catalog request to ensure we have the freshest tokens
			if (Object.keys(pendingHeaders).length > 0 && pendingHeaders['x-session-token']) {
				if (!hasCapturedAuthHeaders || isCatalogRequest) {
					capturedHeaders = {
						...pendingHeaders,
						// YNAB uses form encoding for its bodies
						'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
						accept: 'application/json, text/javascript, */*; q=0.01'
					};
					// Castle tokens are often one-time-use per request body signature. Remove it so we don't trigger 401s
					delete capturedHeaders['x-castle-client-id'];
					delete capturedHeaders['x-castle-signature'];
					delete capturedHeaders['content-length'];
					hasCapturedAuthHeaders = true;

					// If a FETCH_BUDGET was already requested before we had headers, serve it now
					if (pendingFetchBudget) {
						pendingFetchBudget = false;
						// Redundant bootstrap removed. Interceptor handles native payloads.
					}
					if (pendingBackfill) {
						pendingBackfill = false;
						triggerBackfill();
					}
				}
			}

			// Forward catalog response data regardless
			if (isCatalogRequest) {
				try {
					try {
						const owner = getEmberOwner();
						const store = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager()
							?._sharedLibInstance?.store;
						if (store && store._budgetKnowledge) {
							const bk = store._budgetKnowledge;
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] XHR Load - _budgetKnowledge keys:`,
								Object.keys(bk),
								'JSON:',
								JSON.stringify(bk)
							);
						}
					} catch (bkErr: any) {
						console.warn(
							`[${getTimestamp()}] [Advanced Plan Bridge] Failed to log _budgetKnowledge on XHR load:`,
							bkErr.message
						);
					}

					if (isBackfillRequest || (requestBody && requestBody.includes('backfill'))) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Backfill XHR completed (payload size: ${xhr.responseText ? xhr.responseText.length : 0} bytes). Scheduling direct Ember SOC reconciliation.`
						);
						scheduleSocReconciliation(100, 'backfill_xhr_completion');
						return;
					}

					const data = JSON.parse(xhr.responseText);
					if (data && data.changed_entities) {
						cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
					}
					if (xhr.responseText.length > 5000) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Intercepted XHR response (length: ${xhr.responseText.length} bytes)`
						);
					} else {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Intercepted XHR response responseText:`,
							xhr.responseText
						);
					}
					const isInitialUserData =
						requestUrl.includes('operation_name=getInitialUserData') ||
						(requestBody && requestBody.includes('getInitialUserData'));
					if (isInitialUserData) {
						bridgePostMessage({ namespace: NAMESPACE, type: 'INITIAL_USER_DATA', payload: data });
					} else {
						setTimeout(() => {
							forwardCatalogResponse(data, requestBody);
						}, 0);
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

	const isCatalog = url.includes('/api/v1/catalog');
	let isBudgetData = isCatalog;
	if (isCatalog) {
		const bodyStr = init && init.body && typeof init.body === 'string' ? init.body : '';
		if (url.includes('syncCatalogData') || bodyStr.includes('syncCatalogData')) {
			isBudgetData = false;
		}
	}

	// Helper to extract headers from init or request object
	const getHeader = (name: string): string | null => {
		const lowerName = name.toLowerCase();
		if (init && init.headers) {
			if (init.headers instanceof Headers) {
				return init.headers.get(lowerName);
			} else if (Array.isArray(init.headers)) {
				const found = init.headers.find(([n]) => n.toLowerCase() === lowerName);
				return found ? found[1] : null;
			} else if (typeof init.headers === 'object') {
				return (
					(init.headers as Record<string, string>)[lowerName] ||
					(init.headers as Record<string, string>)[name] ||
					null
				);
			}
		}
		if (input instanceof Request && input.headers) {
			return input.headers.get(lowerName);
		}
		return null;
	};

	const isExtensionRequest = getHeader('x-mm-client-request') === 'true';

	// Capture auth headers from fetch requests if not already captured
	if (!isExtensionRequest) {
		const headersToCapture: Record<string, string> = {};
		let hasSessionToken = false;

		const processHeader = (name: string, value: string) => {
			const lower = name.toLowerCase();
			const isAuth =
				lower.includes('x-session') ||
				lower.includes('x-castle') ||
				lower.includes('x-ynab') ||
				lower.includes('x-requested') ||
				lower === 'authorization';
			if (isAuth) {
				headersToCapture[lower] = value;
				if (lower === 'x-session-token') hasSessionToken = true;
			}
		};

		if (init && init.headers) {
			if (init.headers instanceof Headers) {
				init.headers.forEach((value, name) => processHeader(name, value));
			} else if (Array.isArray(init.headers)) {
				for (const [name, value] of init.headers) processHeader(name, value);
			} else if (typeof init.headers === 'object') {
				for (const [name, value] of Object.entries(init.headers)) processHeader(name, value);
			}
		} else if (input instanceof Request && input.headers) {
			input.headers.forEach((value, name) => processHeader(name, value));
		}

		if (hasSessionToken && (!hasCapturedAuthHeaders || isCatalog)) {
			capturedHeaders = {
				...capturedHeaders,
				...headersToCapture,
				'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
				accept: 'application/json, text/javascript, */*; q=0.01'
			};
			delete capturedHeaders['x-castle-client-id'];
			delete capturedHeaders['x-castle-signature'];
			delete capturedHeaders['content-length'];
			hasCapturedAuthHeaders = true;

			if (pendingFetchBudget) {
				pendingFetchBudget = false;
				// We used to trigger a redundant bootstrap here.
				// Now we just let the interceptor handle the incoming payload natively.
			}
			if (pendingBackfill) {
				pendingBackfill = false;
				triggerBackfill();
			}
		}
	}

	// Intercept outgoing catalog request changes (for client-side optimistic delta writes)
	let requestBody = '';
	let isBackfillRequest = false;
	if (isBudgetData && !isExtensionRequest) {
		if (init && init.body && typeof init.body === 'string') {
			requestBody = init.body;
		} else if (input instanceof Request) {
			try {
				const clone = input.clone();
				requestBody = await clone.text();
			} catch (e) {}
		}

		if (requestBody) {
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
					// Auto-tombstone money movements for native Undo/Redo requests
					autoTombstoneMoneyMovements(reqData);

					// Re-serialize the modified body back
					if (trimmed.startsWith('{')) {
						requestBody = JSON.stringify(reqData);
					} else {
						const params = new URLSearchParams(requestBody);
						params.set('request_data', JSON.stringify(reqData));
						requestBody = params.toString();
					}
					if (init && init.body && typeof init.body === 'string') {
						init.body = requestBody;
					} else if (init) {
						init.body = requestBody;
					}

					if (reqData.sync_type === 'bootstrap') {
						if (!hasCapturedAuthHeaders) {
							hasCapturedAuthHeaders = true;
							capturedBudgetVersionId = reqData.budget_version_id;
							capturedBudgetId = extractBudgetVersionFromPage();
							bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
						}
					} else if (reqData.sync_type === 'backfill') {
						isBackfillRequest = true;
					} else if (reqData.changed_entities) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Outgoing changed_entities detected in fetch. Keys:`,
							Object.keys(reqData.changed_entities)
						);
					}
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === 'number')
						capturedSchemaVersion = reqData.schema_version;
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse fetch request body:`,
					e
				);
			}
		}
	}

	// Execute original fetch
	const response = await OriginalFetch(input, init);

	// Intercept incoming catalog response
	if (isBudgetData && !isExtensionRequest && response.ok) {
		try {
			const isBackfill = isBackfillRequest || (requestBody && requestBody.includes('backfill'));

			if (isBackfill) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Backfill fetch completed. Scheduling direct Ember SOC reconciliation.`
				);
				scheduleSocReconciliation(100, 'backfill_fetch_completion');
				return response;
			}

			const clone = response.clone();
			clone
				.json()
				.then((data) => {
					if (data && data.changed_entities) {
						cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
					}
					const isInitialUserData =
						url.includes('operation_name=getInitialUserData') ||
						(requestBody && requestBody.includes('getInitialUserData'));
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

function openNativeRecentMoves(): boolean {
	try {
		const selectors = [
			'button.budget-toolbar-open-recent-moves',
			'.recent-moves-open-modal-container button',
			'.budget-header-item--recent-moves button',
			'button.budget-header-recent-moves',
			'button.recent-moves-button',
			'button.recent-moves',
			'.js-recent-moves-button',
			'.budget-header-recent-moves button'
		];
		for (const sel of selectors) {
			const btn = document.querySelector(sel) as HTMLButtonElement | null;
			if (btn) {
				btn.click();
				return true;
			}
		}
		const buttons = Array.from(document.querySelectorAll('button'));
		for (const btn of buttons) {
			const text = (btn.textContent || '').trim().toLowerCase();
			const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
			const title = (btn.getAttribute('title') || '').toLowerCase();
			if (
				text.includes('recent moves') ||
				aria.includes('recent moves') ||
				title.includes('recent moves')
			) {
				btn.click();
				return true;
			}
		}
		const useElems = Array.from(document.querySelectorAll('use'));
		for (const use of useElems) {
			const href = use.getAttribute('href') || '';
			if (
				href.includes('recent_moves') ||
				href.includes('history') ||
				href.includes('clock') ||
				href.includes('clock_arrow_back')
			) {
				const btn = use.closest('button');
				if (btn) {
					btn.click();
					return true;
				}
			}
		}
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error clicking Recent Moves button:`,
			e.message
		);
	}
	return false;
}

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
				owner.lookup('service:user') ||
				owner.lookup('service:ynab-user') ||
				owner.lookup('service:session');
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

		// Debug logging to help identify any field mismatches in YNAB console
		if (movementsList.length > 0) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Debug] Sample movement raw:`,
				movementsList[0]
			);
			console.log(
				`[${getTimestamp()}] [Advanced Plan Debug] Sample movement serialized:`,
				serializedMovements[0]
			);
		}
		console.log(`[${getTimestamp()}] [Advanced Plan Debug] Member Map compiled:`, memberMap);

		return {
			movements: serializedMovements,
			groups: serializedGroups,
			members: memberMap,
			activeUserId: activeUserId
		};
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error in getRecentMovesData:`,
			e.message
		);
		return { error: e.message };
	}
}

function serializeEmberModel(model: any, fields: string[]): any {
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
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Failed to fetch monthly budgets from Ember store:`,
			e
		);
	}
	return [];
}
function forwardCatalogResponse(data: any, requestBodyStr: string, source = 'xhr_intercept') {
	let syncType = 'delta';
	let bodyDeviceKnowledge: number | undefined = undefined;
	let reqChangedEntities: any = null;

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
				if (!capturedBudgetVersionId && reqData.budget_version_id) {
					capturedBudgetVersionId = reqData.budget_version_id;
				}
				capturedBudgetId = extractBudgetVersionFromPage();
				if (typeof reqData.ending_device_knowledge === 'number') {
					bodyDeviceKnowledge = reqData.ending_device_knowledge;
				} else if (typeof reqData.starting_device_knowledge === 'number') {
					bodyDeviceKnowledge = reqData.starting_device_knowledge;
				}
			}
		} catch (e: any) {
			console.warn(
				`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse request body for sync type:`,
				e.message
			);
		}
	}

	const responseData = data?.data || data; // Fallback in case there is no "data" wrapper
	if (!responseData) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] No responseData found in payload!`);
		return;
	}

	const entities = responseData.changed_entities || {};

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
	cacheBudgetedValues(mcbs);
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

	let isFullScheduledSnapshot = false;
	if (
		scheduledTransactions.length > 0 ||
		scheduledSubtransactions.length > 0 ||
		transactions.length > 0 ||
		subtransactions.length > 0
	) {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			scheduledTransactions = mergeEntityArrays(
				scheduledTransactions,
				liveSched.scheduledTransactions
			);
			scheduledSubtransactions = mergeEntityArrays(
				scheduledSubtransactions,
				liveSched.scheduledSubtransactions
			);
			isFullScheduledSnapshot = true;
		}
	}

	let monthlyBudgets = entities.be_monthly_budgets || [];
	if (!monthlyBudgets || monthlyBudgets.length === 0) {
		// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] No monthly budgets in catalog response, querying Ember store...`);
		monthlyBudgets = getMonthlyBudgetsFromEmber();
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

	const users = entities.be_users || entities.ce_users || [];
	if (users.length > 0 && users[0].id) {
		capturedActiveUserId = users[0].id;
		// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Captured activeUserId:`, capturedActiveUserId);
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

	// Synced budgetKnowledge with incoming server/device response values
	syncYnabDeviceKnowledge(responseData, syncType);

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

		if (capturedActiveUserId) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'BUDGET_DATA_RESPONSE',
				payload: {
					budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
					budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
					activeUserId: capturedActiveUserId,
					serverKnowledge,
					deviceKnowledge,
					syncType,
					source,
					scheduledTransactions: [],
					scheduledSubtransactions: []
				}
			});
		}
		return;
	}

	// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Intercepted catalog: ${masterCategories.length} groups, ${subcategories.length} categories, ${mcbs.length} mcbs. server_knowledge=${serverKnowledge}`);

	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] forwardCatalogResponse: syncType=${syncType}, source=${source}. Posting BUDGET_DATA_RESPONSE:`,
		{
			masterCategories: masterCategories.length,
			subcategories: subcategories.length,
			mcbs: mcbs.length,
			mcbcs: mcbcs.length,
			transactions: transactions.length,
			subtransactions: subtransactions.length,
			serverKnowledge
		}
	);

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
		budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
		budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
		activeUserId: capturedActiveUserId,
		serverKnowledge,
		deviceKnowledge,
		syncType,
		source,
		scheduledTransactions,
		scheduledSubtransactions,
		isFullScheduledSnapshot
	};

	cachedPayloads.push(payload);

	bridgePostMessage({
		namespace: NAMESPACE,
		type: 'BUDGET_DATA_RESPONSE',
		payload
	});
}

function extractDateStr(val: any): string | null {
	if (!val) return null;
	if (typeof val === 'string') {
		const trimmed = val.trim();
		return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
	}
	if (typeof val === 'object' && !(val instanceof Date)) {
		if (typeof val.format === 'function') {
			try {
				const formatted = val.format('YYYY-MM-DD');
				if (typeof formatted === 'string' && /^\d{4}-\d{2}-\d{2}/.test(formatted)) {
					return formatted.slice(0, 10);
				}
			} catch {}
		}
		if (typeof val.toISOString === 'function') {
			try {
				const iso = val.toISOString();
				if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
					return iso.slice(0, 10);
				}
			} catch {}
		}
		if (typeof val.toString === 'function' && val.toString !== Object.prototype.toString) {
			try {
				const str = val.toString();
				if (typeof str === 'string' && /^\d{4}-\d{2}-\d{2}/.test(str)) {
					return str.slice(0, 10);
				}
			} catch {}
		}
	}
	return null;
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

		const rawSchedTxs =
			em.getAllScheduledTransactions?.() || getEntitiesFromCollection(schedTxColl);
		const rawSchedSubTxs =
			em.getAllScheduledSubTransactions?.() || getEntitiesFromCollection(schedSubTxColl);

		if (!Array.isArray(rawSchedTxs)) return null;

		const scheduledTransactions = rawSchedTxs.map((e: any) => {
			let base = e;
			if (e && typeof e.toServerObject === 'function') {
				base = { ...e.toServerObject() };
			} else if (e && typeof e.toDatabaseObject === 'function') {
				base = { ...e.toDatabaseObject() };
			} else if (e && typeof e === 'object') {
				base = { ...e };
			}
			const snake = convertObjectKeysToSnakeCase(base);
			const id =
				getPropertyValue(e, 'entityId') || getPropertyValue(e, 'id') || snake.id || snake.entity_id;
			const date =
				extractDateStr(getPropertyValue(e, 'date')) ||
				extractDateStr(getPropertyValue(e, 'dateNext')) ||
				extractDateStr(snake.date) ||
				extractDateStr(snake.date_next);
			const amount = getPropertyValue(e, 'amount') ?? snake.amount;
			const frequency = getPropertyValue(e, 'frequency') ?? snake.frequency;
			const memo = getPropertyValue(e, 'memo') ?? snake.memo;
			const isTombstone = Boolean(
				getPropertyValue(e, 'isTombstone') ??
				getPropertyValue(e, 'is_tombstone') ??
				snake.is_tombstone
			);
			const subCatId =
				getPropertyValue(e, 'entitiesSubcategoryId') ??
				getPropertyValue(e, 'subCategoryId') ??
				snake.entities_subcategory_id ??
				snake.sub_category_id;
			const payeeId =
				getPropertyValue(e, 'entitiesPayeeId') ??
				getPropertyValue(e, 'payeeId') ??
				snake.entities_payee_id ??
				snake.payee_id;
			const accountId =
				getPropertyValue(e, 'entitiesAccountId') ??
				getPropertyValue(e, 'accountId') ??
				snake.entities_account_id ??
				snake.account_id;
			const transferAccountId =
				getPropertyValue(e, 'transferAccountId') ?? snake.transfer_account_id;

			return {
				...snake,
				...(id ? { id } : {}),
				...(date ? { date } : {}),
				...(amount !== undefined && amount !== null ? { amount } : {}),
				...(frequency !== undefined && frequency !== null ? { frequency } : {}),
				...(memo !== undefined && memo !== null ? { memo } : {}),
				is_tombstone: isTombstone,
				...(subCatId !== undefined ? { entities_subcategory_id: subCatId } : {}),
				...(payeeId !== undefined ? { entities_payee_id: payeeId } : {}),
				...(accountId !== undefined ? { entities_account_id: accountId } : {}),
				...(transferAccountId !== undefined ? { transfer_account_id: transferAccountId } : {})
			};
		});

		const scheduledSubtransactions = (Array.isArray(rawSchedSubTxs) ? rawSchedSubTxs : []).map(
			(st: any) => {
				let base = st;
				if (st && typeof st.toServerObject === 'function') {
					base = { ...st.toServerObject() };
				} else if (st && typeof st.toDatabaseObject === 'function') {
					base = { ...st.toDatabaseObject() };
				} else if (st && typeof st === 'object') {
					base = { ...st };
				}
				const snake = convertObjectKeysToSnakeCase(base);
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

function serializeEntities(entities: any[]): any[] {
	if (!entities || !Array.isArray(entities)) return [];
	return entities.map((e) => {
		let obj = e;
		if (e && typeof e.toServerObject === 'function') {
			obj = e.toServerObject();
		} else if (e && typeof e.toDatabaseObject === 'function') {
			obj = e.toDatabaseObject();
		}
		if (obj && typeof obj === 'object' && !obj.id) {
			if (obj.entityId) {
				obj.id = obj.entityId;
			} else if (obj.entity_id) {
				obj.id = obj.entity_id;
			}
		}
		return obj;
	});
}

function getCollectionByName(em: any, colName: string | null): any {
	if (!em || !colName) return null;
	if (em.budgetSourceCollections?.map?.[colName]) return em.budgetSourceCollections.map[colName];
	if (em.budgetCalcCollections?.map?.[colName]) return em.budgetCalcCollections.map[colName];
	if (em.catalogCollections?.map?.[colName]) return em.catalogCollections.map[colName];
	if (em.familyCollections?.map?.[colName]) return em.familyCollections.map[colName];
	return null;
}

function getEntitiesFromCollection(coll: any): any[] {
	if (!coll) return [];
	if (coll.collectionByEntityId && coll.collectionByEntityId.dictionaryObj) {
		return Object.values(coll.collectionByEntityId.dictionaryObj);
	}
	if (coll.collectionById && coll.collectionById.dictionaryObj) {
		return Object.values(coll.collectionById.dictionaryObj);
	}
	for (const key of Object.keys(coll)) {
		const val = coll[key];
		if (val && typeof val === 'object' && val.dictionaryObj) {
			return Object.values(val.dictionaryObj);
		}
	}
	return [];
}

function camelToSnake(str: string) {
	return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function convertObjectKeysToSnakeCase(obj: any): any {
	if (obj === null || typeof obj !== 'object' || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (Array.isArray(obj)) {
		return obj.map(convertObjectKeysToSnakeCase);
	}
	const newObj: any = {};
	for (const key of Object.keys(obj)) {
		const snakeKey = camelToSnake(key);
		newObj[snakeKey] = convertObjectKeysToSnakeCase(obj[key]);
	}
	return newObj;
}

function scrapeEmberMemory(em: any, includeTransactions = true): any {
	try {
		const mcbColl = getCollectionByName(em, 'monthlySubCategoryBudgetsCollection');
		const mcbcColl = getCollectionByName(em, 'monthlySubCategoryBudgetCalculationsCollection');

		const masterCategories = serializeEntities(em.getAllMasterCategories?.() || []);
		const subcategories = serializeEntities(em.getAllSubCategories?.() || []);
		const budgets = serializeEntities(getEntitiesFromCollection(mcbColl));

		if (masterCategories.length === 0 || subcategories.length === 0 || budgets.length === 0) {
			console.warn(
				`[${getTimestamp()}] [Advanced Plan Bridge] Ember memory scrape returned incomplete data (masterCategories:`,
				masterCategories.length,
				'subcategories:',
				subcategories.length,
				'budgets:',
				budgets.length,
				'). Rejecting as partial hydration.'
			);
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

		return {
			changed_entities: snakeCaseResult,
			server_knowledge: -1
		};
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Ember memory scrape failed:`, e);
		return null;
	}
}

// ─── Server Object Collection (SOC) Reconciliation ────────────────────────────

let socReconcileTimer: any = null;
let socRetryCount = 0;
let lastSocReconciledBudget = '';
let lastSocReconciledCount = 0;
let lastSocReconciledTimestamp = 0;

function scheduleSocReconciliation(delay = 100, reason = 'backfill_xhr_completion') {
	if (socReconcileTimer) clearTimeout(socReconcileTimer);
	socReconcileTimer = setTimeout(() => {
		triggerSocReconciliation(reason);
	}, delay);
}

function scrapeServerObjectCollections(em: any): any {
	try {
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

		const mcbDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
		const mcbcDict = mcbcColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};

		const mcbs = Object.values(mcbDict);
		const mcbcs = Object.values(mcbcDict);

		cacheBudgetedValues(mcbs);

		const monthlyBudgets = Object.values(mbColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(m: any) => (m.toServerObject ? m.toServerObject() : m)
		);
		const monthlyBudgetCalculations = Object.values(
			mbcColl?.collectionByEntityId?.dictionaryObj || {}
		).map((m: any) => (m.toServerObject ? m.toServerObject() : m));
		const masterCategories = Object.values(
			groupColl?.collectionByEntityId?.dictionaryObj || {}
		).map((g: any) => (g.toServerObject ? g.toServerObject() : g));
		const subcategories = Object.values(catColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(c: any) => (c.toServerObject ? c.toServerObject() : c)
		);
		const transactions = Object.values(txColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(t: any) => (t.toServerObject ? t.toServerObject() : t)
		);
		const subtransactions = Object.values(subTxColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(st: any) => (st.toServerObject ? st.toServerObject() : st)
		);
		const payees = Object.values(payeeColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(p: any) => (p.toServerObject ? p.toServerObject() : p)
		);
		const accounts = Object.values(accColl?.collectionByEntityId?.dictionaryObj || {}).map(
			(a: any) => (a.toServerObject ? a.toServerObject() : a)
		);
		const liveSched = getScheduledEntitiesFromEmber(em);
		const scheduledTransactions =
			liveSched?.scheduledTransactions ||
			convertObjectKeysToSnakeCase(
				Object.values(schedTxColl?.collectionByEntityId?.dictionaryObj || {}).map((st: any) =>
					st.toServerObject ? st.toServerObject() : st
				)
			);
		const scheduledSubtransactions =
			liveSched?.scheduledSubtransactions ||
			convertObjectKeysToSnakeCase(
				Object.values(schedSubTxColl?.collectionByEntityId?.dictionaryObj || {}).map((sst: any) =>
					sst.toServerObject ? sst.toServerObject() : sst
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
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] scrapeServerObjectCollections failed:`,
			e
		);
		return null;
	}
}

function triggerSocReconciliation(reason = 'backfill_complete') {
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.warn(
				`[${getTimestamp()}] [Advanced Plan Bridge] triggerSocReconciliation: owner not found.`
			);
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

		if (socCount < 1000) {
			if (socRetryCount < 25) {
				socRetryCount++;
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] SOC count (${socCount}) not fully populated yet. Retrying in 250ms (attempt ${socRetryCount}/25)...`);
				scheduleSocReconciliation(250, reason);
				return;
			}
		}

		socRetryCount = 0;
		const currentBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();

		if (
			lastSocReconciledBudget === currentBudget &&
			lastSocReconciledCount === socCount &&
			Date.now() - lastSocReconciledTimestamp < 5000
		) {
			return;
		}

		const payload = scrapeServerObjectCollections(em);
		if (!payload) return;

		lastSocReconciledBudget = currentBudget;
		lastSocReconciledCount = socCount;
		lastSocReconciledTimestamp = Date.now();

		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Dispatched SOC reconciliation (${payload.mcbs.length} mcbs, ${payload.mcbcs.length} mcbcs, ${payload.monthlyBudgets.length} monthlyBudgets, ${payload.transactions.length} txs). Reason: ${reason}`
		);

		bridgePostMessage({
			namespace: NAMESPACE,
			type: 'BUDGET_DATA_RESPONSE',
			payload
		});
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] triggerSocReconciliation error:`,
			e.message
		);
	}
}

// ─── FETCH_BUDGET handler ─────────────────────────────────────────────────────
// Called when our Svelte app needs data (initial load).
// 1. If YNAB is already booted, we scrape the Ember memory store instantly (0ms network).
// 2. Otherwise, we wait for the early document_start interceptor to catch YNAB's native boot HTTP request.

let pendingBackfill = false;
let cachedPayloads: any[] = [];
let notifyUndoRedoState: ((source: string) => void) | null = null;
let isPerformingNativeUndo = false;
let nativeUndoTimer: any = null;

function markNativeUndoStart() {
	isPerformingNativeUndo = true;
	if (nativeUndoTimer) clearTimeout(nativeUndoTimer);
	nativeUndoTimer = setTimeout(() => {
		isPerformingNativeUndo = false;
		nativeUndoTimer = null;
	}, 2000);
}

function handleFetchBudget(requestedBudgetId?: string) {
	// Restore YNAB's native device knowledge from LocalStorage on page load/action
	restoreYnabDeviceKnowledge();
	tryHookUndoRedo();

	const activeBudget = requestedBudgetId || extractBudgetVersionFromPage();
	if (activeBudget) {
		capturedBudgetId = activeBudget;
		capturedBudgetVersionId = activeBudget;
	}

	const hasNativeBootstrap = cachedPayloads.some((p) => p.syncType === 'bootstrap');

	// 1. Try Ember Store instantly if YNAB is fully booted.
	// Ember's memory store contains the full active budget state (at least 3 months).
	let emberScrapeSuccess = false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup('service:budget');
			if (budgetService && budgetService.budgetViewModel) {
				const bvm = budgetService.budgetViewModel;
				const bvmVersionId = bvm.budgetVersionId || bvm.get?.('budgetVersionId');
				if (activeBudget && bvmVersionId && bvmVersionId !== activeBudget) {
					console.warn(
						`[${getTimestamp()}] [Advanced Plan Bridge] Ember budgetViewModel (${bvmVersionId}) does not match requested budget (${activeBudget}). Skipping stale Ember memory scrape.`
					);
				} else {
					const em = bvm.getEntityManager
						? bvm.getEntityManager()
						: bvm?.entityManager || budgetService?.entityManager;
					if (em) {
						const mcbColl =
							em.budgetSourceCollections?.map?.['monthlySubCategoryBudgetsCollection'];
						const socDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj;
						const socCount = socDict ? Object.keys(socDict).length : 0;

						if (socCount > 1000) {
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] SOC already populated (${socCount} records). Triggering instant SOC reconciliation.`
							);
							triggerSocReconciliation('fetch_budget_soc_ready');
							emberScrapeSuccess = true;
						} else {
							const extracted = scrapeEmberMemory(em);
							if (extracted) {
								console.log(
									`[${getTimestamp()}] [Advanced Plan Bridge] Scraped Ember memory successfully for active months:`,
									activeBudget
								);
								forwardCatalogResponse(extracted, '', 'ember_memory_ingest');
								emberScrapeSuccess = true;
							} else {
								console.warn(
									`[${getTimestamp()}] [Advanced Plan Bridge] scrapeEmberMemory returned null.`
								);
							}
						}
					} else {
						console.warn(
							`[${getTimestamp()}] [Advanced Plan Bridge] getEntityManager returned null.`
						);
					}
				}
			} else {
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] budgetViewModel not found on service:budget.`
				);
			}
		} else {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] getEmberOwner returned null.`);
		}
	} catch (e) {
		console.error(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error while trying to scrape Ember memory:`,
			e
		);
	}

	// 2. If we caught any early XHR payloads (like bootstrap or backfill) before Svelte booted, serve them now!
	if (cachedPayloads.length > 0) {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Delivering ${cachedPayloads.length} cached network payloads to Svelte.`
		);
		for (const payload of cachedPayloads) {
			// If Ember memory successfully ingested the 3-month window, we can discard native deltas
			// because Ember memory is just as good, if not better. BUT we MUST KEEP native bootstraps and backfills
			// because early Ember memory often lacks the bootstrap month range (e.g. Aug/Sep/Oct 2026)!
			if (emberScrapeSuccess && payload.syncType === 'delta') {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Discarding cached delta payload in favor of Ember memory.`
				);
				continue;
			}
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'BUDGET_DATA_RESPONSE',
				payload: payload
			});
		}
		cachedPayloads = [];
	}

	// 3. Trigger manual backfill ONLY if YNAB didn't trigger one natively.
	// YNAB triggers a native backfill whenever it triggers a native bootstrap.
	// So if we saw a native bootstrap, we know a native backfill is coming.
	// If we didn't see a native bootstrap, it's a warm cache, and we manually backfill.
	if (!hasNativeBootstrap) {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] No native bootstrap intercepted. Triggering manual backfill.`
		);
		pendingBackfill = true;
		if (hasCapturedAuthHeaders) {
			pendingBackfill = false;
			triggerBackfill();
		}
	} else {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Native bootstrap intercepted. Awaiting native backfill; skipping manual trigger.`
		);
	}

	// 4. If nothing was ready at all (very slow boot), fall back to waiting for XHR interception
	if (!emberScrapeSuccess && !hasNativeBootstrap) {
		pendingFetchBudget = true;
	}
}

function extractBudgetVersionFromPage(): string {
	// 1. Try URL pathname matching first (most up-to-date representation of active route)
	try {
		const pathMatch = window.location.pathname.match(
			/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i
		);
		if (pathMatch && /^[0-9a-f-]{36}$/i.test(pathMatch[1])) {
			return pathMatch[1].trim();
		}
	} catch {}

	// 2. Try data attribute set on documentElement by content script
	try {
		const docBudget = document.documentElement.getAttribute('data-ynab-active-budget-id');
		if (docBudget && /^[0-9a-f-]{36}$/i.test(docBudget.trim())) {
			return docBudget.trim();
		}
	} catch {}

	// 3. Try Ember service:budget / budgetViewModel
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup('service:budget');
			const bvm = budgetService?.budgetViewModel;
			const bvmVersionId = bvm?.budgetVersionId || bvm?.get?.('budgetVersionId');
			if (bvmVersionId && /^[0-9a-f-]{36}$/i.test(bvmVersionId.trim())) {
				return bvmVersionId.trim();
			}

			const activeBudget = budgetService?.activeBudget || budgetService?.budget;
			if (activeBudget) {
				const budgetId =
					safeGet(activeBudget, 'budgetId') ||
					safeGet(activeBudget, 'budget_id') ||
					safeGet(activeBudget, 'id');
				if (budgetId && /^[0-9a-f-]{36}$/i.test(budgetId.trim())) {
					return budgetId.trim();
				}
			}
		}
	} catch {}

	return '';
}

// triggerBootstrap has been removed as it was redundant and slow.

let activeBackfillBudgetId = '';

async function triggerBackfill() {
	if (!capturedBudgetVersionId) {
		capturedBudgetVersionId = extractBudgetVersionFromPage();
	}
	if (!capturedBudgetVersionId) return;
	if (activeBackfillBudgetId === capturedBudgetVersionId) {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Backfill already in-flight for ${capturedBudgetVersionId}, skipping duplicate trigger.`
		);
		return;
	}
	activeBackfillBudgetId = capturedBudgetVersionId;

	// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Triggering backfill. budget_version_id=${capturedBudgetVersionId}`);

	const requestData = JSON.stringify({
		budget_version_id: capturedBudgetVersionId,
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
		if (name === 'content-length') continue;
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
			// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] backfill fetch resolved! ok=`, response.ok, 'status=', response.status);
			if (response.ok) {
				try {
					const data = await response.json();
					forwardCatalogResponse(data, backfillBody, 'extension_fetch');
				} catch (e) {
					console.error(
						`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse backfill response:`,
						e
					);
				}
			} else {
				const text = await response.text();
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] Backfill failed:`,
					response.status,
					text.slice(0, 200)
				);
			}
		})
		.catch((err) => {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Backfill network error:`, err);
		})
		.finally(() => {
			if (activeBackfillBudgetId === capturedBudgetVersionId) {
				activeBackfillBudgetId = '';
			}
		});
}

// ─── Undo/Redo Manager Interception ──────────────────────────────────────────

function hookUndoRedoManager(urm: any) {
	if (!urm) return;
	const proto = Object.getPrototypeOf(urm) || urm;
	if (proto.__ap_hooked) return;
	proto.__ap_hooked = true;
	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] Hooking native UndoRedoManager prototype...`
	);

	let lastCanUndo = false;
	let lastCanRedo = false;

	const notify = (source: string, instance?: any) => {
		const activeUrm = instance || urm;
		const delays = [0, 150];
		delays.forEach((delay) => {
			setTimeout(() => {
				try {
					const canUndo = (activeUrm._undoStack?.length || 0) > 0;
					const canRedo = (activeUrm._redoStack?.length || 0) > 0;
					console.log(
						`[${getTimestamp()}] [Advanced Plan Bridge] notify [source=${source}] (async, delay=${delay}): canUndo=${canUndo} (len=${activeUrm._undoStack?.length}), canRedo=${canRedo} (len=${activeUrm._redoStack?.length}), lastCanUndo=${lastCanUndo}, lastCanRedo=${lastCanRedo}`
					);

					if (
						canUndo !== lastCanUndo ||
						canRedo !== lastCanRedo ||
						source === 'query' ||
						source === 'undo' ||
						source === 'redo' ||
						source === 'closeChangeSet'
					) {
						lastCanUndo = canUndo;
						lastCanRedo = canRedo;
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Posting UNDO_REDO_STATE: canUndo=${canUndo}, canRedo=${canRedo}`
						);
						bridgePostMessage({
							namespace: NAMESPACE,
							type: 'UNDO_REDO_STATE',
							payload: { canUndo, canRedo }
						});
					}

					if (source === 'undo' || source === 'redo') {
						const owner = getEmberOwner();
						const budgetSvc = owner?.lookup('service:budget');
						const em = budgetSvc?.budgetViewModel?.getEntityManager();
						if (em) {
							const extracted = scrapeEmberMemory(em, false);
							if (extracted) {
								forwardCatalogResponse(extracted, '', source);
							}
						}
					}
				} catch (e: any) {
					console.warn(
						`[${getTimestamp()}] [Advanced Plan Bridge] notify async handler failed:`,
						e.message
					);
				}
			}, delay);
		});
	};
	notifyUndoRedoState = (source: string) => notify(source, urm);

	const wrap = (methodName: string) => {
		const orig = proto[methodName];
		if (typeof orig === 'function') {
			proto[methodName] = function () {
				console.log(`[${getTimestamp()}] [Advanced Plan Bridge] urm.${methodName} called`);
				if (methodName === 'undo') {
					markNativeUndoStart();
				}
				const res = orig.apply(this, arguments);
				if (res && typeof res.then === 'function') {
					res.then(
						() => {
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] urm.${methodName} resolved successfully`
							);
							notify(methodName, this);
						},
						(err: any) => {
							console.error(
								`[${getTimestamp()}] [Advanced Plan Bridge] urm.${methodName} rejected:`,
								err.message,
								err.stack
							);
							notify(methodName, this);
						}
					);
				} else {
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
					console.log(
						`[${getTimestamp()}] [Advanced Plan Bridge] routeDidChange detected budget change: ${capturedBudgetId} -> ${currentBudget}`
					);
					capturedBudgetId = currentBudget;
					capturedBudgetVersionId = currentBudget;
					cachedPayloads = [];
					bridgePostMessage({
						namespace: NAMESPACE,
						type: 'BUDGET_SWITCH_STARTING',
						payload: { budgetId: currentBudget }
					});
					setTimeout(() => {
						handleFetchBudget(currentBudget);
					}, 200);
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
			});
			routerHooked = true;
			console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Hooked router routeDidChange event`);
		}
	} catch (e: any) {
		console.error(
			`[${getTimestamp()}] [Advanced Plan Bridge] hookRouterTransitions error:`,
			e.message
		);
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
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] tryHookUndoRedo: em is not available yet`
			);
			return;
		}
		const urm = em._sharedLibInstance?.getUndoRedoManager
			? em._sharedLibInstance.getUndoRedoManager()
			: em._sharedLibInstance?.undoRedoManager;
		if (!urm) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] tryHookUndoRedo: urm is not available yet`
			);
			return;
		}
		hookUndoRedoManager(urm);
	} catch (e: any) {
		console.error(
			`[${getTimestamp()}] [Advanced Plan Bridge] tryHookUndoRedo error:`,
			e.message,
			e.stack
		);
	}
}

// ─── APPLY_NATIVE_WRITE: write budget edits, notes, and goals back to YNAB natively ───

function handleApplyNativeBatchWrite(payload: any) {
	let items: any[] = [];
	let batchId = '';
	if (Array.isArray(payload)) {
		items = payload;
	} else if (payload && Array.isArray(payload.items)) {
		items = payload.items;
		batchId = payload.batchId || '';
	}
	if (items.length === 0) return;
	tryHookUndoRedo();
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Ember owner not found for native batch write`
			);
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'Ember owner not found' }
				});
			}
			return;
		}

		const budgetSvc = owner.lookup('service:budget');
		if (!budgetSvc) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Budget service not found for native batch write`
			);
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'Budget service not found' }
				});
			}
			return;
		}

		const bvm = budgetSvc.budgetViewModel;
		const em = bvm?.getEntityManager();
		if (!em) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] EntityManager not found for native batch write`
			);
			if (batchId) {
				bridgePostMessage({
					namespace: NAMESPACE,
					type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
					payload: { batchId, error: 'EntityManager not found' }
				});
			}
			return;
		}

		const mcbColl = getCollectionByName(em, 'monthlySubCategoryBudgetsCollection');
		const mcbs = getEntitiesFromCollection(mcbColl);
		const activeBudgetVersionId = bvm.budgetVersionId || bvm.get?.('budgetVersionId');
		const createdCategories: Array<{ tempCategoryId: string; realCategoryId: string | null }> = [];

		// Wrap all operations inside a single transactional changeset
		em.performAsSingleChangeSet(() => {
			for (const payload of items) {
				const {
					type,
					categoryId,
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

				if (type === 'budget') {
					const monthPrefix = month.slice(0, 7);
					const mcbId = `mcb/${monthPrefix}/${categoryId}`;

					let target: any = null;
					if (typeof em.getMonthlySubCategoryBudgetById === 'function') {
						target = em.getMonthlySubCategoryBudgetById(mcbId);
					}
					if (
						!target &&
						typeof em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth === 'function'
					) {
						target = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(categoryId, monthPrefix);
					}
					if (
						!target &&
						typeof em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth === 'function'
					) {
						target = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(
							categoryId,
							`${monthPrefix}-01`
						);
					}
					if (!target) {
						target = mcbs.find(
							(m: any) =>
								(m.entityId || m.__entityId || m.id) === mcbId ||
								((m.subCategoryId || m.sub_category_id) === categoryId &&
									(m.month === monthPrefix ||
										m.month === `${monthPrefix}-01` ||
										m.month?.slice?.(0, 7) === monthPrefix))
						);
					}

					if (!target) {
						console.error(
							`[${getTimestamp()}] [Advanced Plan Bridge] Target MCB not found for native write:`,
							mcbId
						);
						throw new Error(`Target MCB not found: ${mcbId}`);
					}

					const currentBudgetedMilliunits = (target as any).budgeted || 0;
					const targetBudgetedMilliunits =
						targetBudgeted !== undefined
							? Math.round(targetBudgeted * 1000)
							: currentBudgetedMilliunits + Math.round((movementAmount || 0) * 1000);

					const deltaMilliunits = targetBudgetedMilliunits - currentBudgetedMilliunits;
					if (deltaMilliunits === 0) {
						continue;
					}

					if (typeof bvm?.moveMoneyBetweenMonthlySubCategoryBudgets === 'function') {
						try {
							if (deltaMilliunits > 0) {
								bvm.moveMoneyBetweenMonthlySubCategoryBudgets(null, target, deltaMilliunits);
							} else {
								bvm.moveMoneyBetweenMonthlySubCategoryBudgets(target, null, -deltaMilliunits);
							}
						} catch (e: any) {
							console.warn(
								`[${getTimestamp()}] [Advanced Plan Bridge] moveMoneyBetweenMonthlySubCategoryBudgets failed, falling back to direct assignment:`,
								e.message
							);
						}
					}

					// Ensure target.budgeted is explicitly set to targetBudgetedMilliunits on the Ember entity
					if (typeof (target as any).set === 'function') {
						(target as any).set('budgeted', targetBudgetedMilliunits);
					} else {
						(target as any).budgeted = targetBudgetedMilliunits;
					}
				} else if (type === 'note') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
						const currentNote = cat.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) {
							if (typeof cat.setNote === 'function') {
								cat.setNote(targetNote);
							} else {
								cat.note = targetNote;
							}
						}
					}
				} else if (type === 'month_note') {
					const monthPrefix = month.slice(0, 7);
					const mbId = `mb/${monthPrefix}/${activeBudgetVersionId}`;
					const mb = em.getMonthlyBudgetById?.(mbId);
					if (mb) {
						const currentNote = mb.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) {
							if (typeof mb.setNote === 'function') {
								mb.setNote(targetNote);
							} else {
								mb.note = targetNote;
							}
						}
					}
				} else if (type === 'target') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
						const gType = goalType || null;
						const gTarget = goalTarget ? Math.round(goalTarget * 1000) : 0;
						const gTargetMonth = goalTargetMonth || null;
						const gWholeAmount = goalNeedsWholeAmount ? 1 : 0;
						const gCadence = goalCadence !== undefined ? goalCadence : null;
						const gCadenceFreq = goalCadenceFrequency !== undefined ? goalCadenceFrequency : null;
						const gDay = goalDay !== undefined ? goalDay : null;
						const gCreatedOn = goalCreatedOn || null;

						const toYnabDate = (dStr: string | null) => {
							if (!dStr) return null;
							const cleanStr = dStr.length === 7 ? `${dStr}-01` : dStr;
							const DateWithoutTime = getDateWithoutTime(cat, bvm);
							if (DateWithoutTime && typeof DateWithoutTime.createFromString === 'function') {
								try {
									return DateWithoutTime.createFromString(cleanStr, 'YYYY-MM-DD');
								} catch (e) {}
							}
							return cleanStr;
						};

						const budgetMonthDate = toYnabDate(gCreatedOn);
						const targetDateObj = toYnabDate(gTargetMonth);

						// 1. Invoke native CategoryEditor if available
						if (typeof cat.getCategoryEditor === 'function') {
							try {
								const editor = cat.getCategoryEditor(budgetMonthDate);
								if (editor) {
									if (budgetMonthDate && 'budgetMonth' in editor) {
										editor.budgetMonth = budgetMonthDate;
									}
									if (gType === null) {
										if (typeof editor.clearTarget === 'function') editor.clearTarget();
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
									}
									if (typeof editor.saveChanges === 'function') {
										editor.saveChanges();
									}
								}
							} catch (editorErr) {
								console.warn(
									`[${getTimestamp()}] [Advanced Plan] Category editor failed, falling back to direct setters:`,
									editorErr
								);
							}
						}

						// 2. Direct Ember model setters & properties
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
				} else if (type === 'snooze') {
					const monthPrefix = month.slice(0, 7);
					const mcbId = `mcb/${monthPrefix}/${categoryId}`;
					let mcb = em.getMonthlySubCategoryBudgetById?.(mcbId);
					if (!mcb && em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth) {
						mcb = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(categoryId, monthPrefix);
					}
					if (!mcb && mcbs) {
						const rawTarget = mcbs.find((m: any) => (m.entityId || m.__entityId) === mcbId);
						if (rawTarget) {
							mcb = rawTarget;
						}
					}
					if (mcb) {
						const currentlySnoozed = !!(
							mcb.goal_snoozed_at ||
							mcb.goalSnoozedAt ||
							mcb.isGoalSnoozed ||
							mcb.isSnoozed
						);
						const targetSnoozed = !!isSnoozed;
						if (currentlySnoozed !== targetSnoozed) {
							if (typeof mcb.toggleGoalSnooze === 'function') {
								mcb.toggleGoalSnooze();
							} else if (typeof mcb.toggleSnooze === 'function') {
								mcb.toggleSnooze();
							} else if (typeof mcb.setGoalSnoozedAt === 'function') {
								mcb.setGoalSnoozedAt(targetSnoozed ? new Date().toISOString() : null);
							} else {
								const isoString = targetSnoozed ? new Date().toISOString() : null;
								if (typeof mcb.set === 'function') {
									mcb.set('goal_snoozed_at', isoString);
									mcb.set('goalSnoozedAt', isoString);
								} else {
									mcb.goal_snoozed_at = isoString;
									mcb.goalSnoozedAt = isoString;
								}
							}
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] Executed goal snooze toggle for ${mcbId} (targetSnoozed: ${targetSnoozed})`
							);
						}
					}
				} else if (type === 'create_category') {
					const groupId = payload.groupId || payload.categoryGroupId || payload.categoryId;
					const name = payload.name || payload.categoryName || 'New Category';
					if (groupId) {
						if (budgetSvc && typeof budgetSvc.createCategory === 'function') {
							try {
								const group =
									em.getMasterCategoryById?.(groupId) || em.getCategoryGroupById?.(groupId);
								if (group) {
									const subCollBefore =
										getCollectionByName(em, 'subCategoriesCollection') || em.subCategories;
									const existingIds = new Set(
										getEntitiesFromCollection(subCollBefore).map(
											(s: any) => s.entityId || s.__entityId || s.id
										)
									);
									const created = budgetSvc.createCategory(group, name);
									let realCategoryId: string | null =
										created?.entityId ||
										created?.__entityId ||
										created?.id ||
										created?.subCategory?.entityId ||
										created?.subCategory?.id ||
										null;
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
									if (categoryId) {
										createdCategories.push({
											tempCategoryId: categoryId,
											realCategoryId
										});
									}
									console.log(
										`[${getTimestamp()}] [Advanced Plan Bridge] Created category "${name}" in group ${groupId} via budgetService (realId: ${realCategoryId})`
									);
								} else {
									console.warn(
										`[${getTimestamp()}] [Advanced Plan Bridge] Master category group ${groupId} not found for category creation`
									);
								}
							} catch (e: any) {
								console.warn(
									`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.createCategory failed:`,
									e
								);
							}
						} else {
							console.warn(
								`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.createCategory not available on Ember budget service`
							);
						}
					}
				} else if (type === 'rename_category') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
						const targetName = payload.name;
						if (targetName && cat.name !== targetName) {
							if (typeof cat.setName === 'function') {
								cat.setName(targetName);
							} else if (typeof cat.set === 'function') {
								cat.set('name', targetName);
							} else {
								cat.name = targetName;
							}
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] Renamed category ${categoryId} to "${targetName}"`
							);
						}
					}
				} else if (type === 'hide_category') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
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
						console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Hid category ${categoryId}`);
					}
				} else if (type === 'unhide_category') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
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
						console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Unhid category ${categoryId}`);
					}
				} else if (type === 'delete_category') {
					const cat = em.getSubCategoryById?.(categoryId);
					if (cat) {
						if (budgetSvc && typeof budgetSvc.deleteCategory === 'function') {
							try {
								budgetSvc.deleteCategory(cat);
							} catch (e: any) {
								console.warn(
									`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.deleteCategory failed, marking tombstone:`,
									e
								);
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
						} else if (typeof cat.deleteRecord === 'function') {
							cat.deleteRecord();
						} else {
							cat.is_tombstone = true;
							cat.isTombstone = true;
						}
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Deleted category ${categoryId}`
						);
					}
				} else if (type === 'rename_master_category') {
					const group =
						em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
					if (group) {
						const targetName = payload.name;
						if (targetName && group.name !== targetName) {
							if (typeof group.setName === 'function') {
								group.setName(targetName);
							} else if (typeof group.set === 'function') {
								group.set('name', targetName);
							} else {
								group.name = targetName;
							}
							console.log(
								`[${getTimestamp()}] [Advanced Plan Bridge] Renamed master category group ${categoryId} to "${targetName}"`
							);
						}
					}
				} else if (type === 'hide_master_category') {
					const group =
						em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
					if (group) {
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
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Hid master category group ${categoryId}`
						);
					}
				} else if (type === 'unhide_master_category') {
					const group =
						em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
					if (group) {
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
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Unhid master category group ${categoryId}`
						);
					}
				} else if (type === 'delete_master_category') {
					const group =
						em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
					if (group) {
						if (budgetSvc && typeof budgetSvc.deleteCategory === 'function') {
							try {
								budgetSvc.deleteCategory(group);
							} catch (e: any) {
								console.warn(
									`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.deleteCategory failed for group, marking tombstone:`,
									e
								);
								group.is_tombstone = true;
								group.isTombstone = true;
							}
						} else if (typeof group.deleteRecord === 'function') {
							group.deleteRecord();
						} else {
							group.is_tombstone = true;
							group.isTombstone = true;
						}
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Deleted master category group ${categoryId}`
						);
					}
				}
			}
		});

		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Applied batch write for ${items.length} operations in single changeset.`
		);

		if (batchId) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'APPLY_NATIVE_BATCH_WRITE_SUCCESS',
				payload: { batchId, count: items.length, createdCategories }
			});
		}
	} catch (e: any) {
		console.error(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error in handleApplyNativeBatchWrite:`,
			e.message,
			e.stack
		);
		if (batchId) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId, error: e.message }
			});
		}
	}
}

function handleApplyNativeWrite(payload: any) {
	handleApplyNativeBatchWrite([payload]);
}

let cachedWebpackRequire: any = null;

function getWebpackRequire(): any {
	if (cachedWebpackRequire) return cachedWebpackRequire;
	try {
		if (
			(window as any).webpackChunkynab_web &&
			typeof (window as any).webpackChunkynab_web.push === 'function'
		) {
			(window as any).webpackChunkynab_web.push([
				['ap_probe_' + Math.random()],
				{},
				(r: any) => {
					cachedWebpackRequire = r;
				}
			]);
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Could not capture webpack require:`,
			e
		);
	}
	return cachedWebpackRequire;
}

let cachedDateWithoutTime: any = null;

function getDateWithoutTime(cat?: any, bvm?: any): any {
	if (cachedDateWithoutTime && typeof cachedDateWithoutTime.createFromString === 'function') {
		return cachedDateWithoutTime;
	}

	const candidate =
		(window as any).ynab?.utilities?.DateWithoutTime ||
		(window as any).DateWithoutTime ||
		cat?.goalCreatedOn?.constructor ||
		cat?.goalTargetDate?.constructor ||
		bvm?.month?.constructor;

	if (candidate && typeof candidate.createFromString === 'function') {
		cachedDateWithoutTime = candidate;
		return cachedDateWithoutTime;
	}

	if (typeof getWebpackRequire === 'function') {
		try {
			const req = getWebpackRequire();
			if (req && req.c) {
				for (const modId of Object.keys(req.c)) {
					const exp = req.c[modId]?.exports;
					const c = exp?.DateWithoutTime || exp?.default?.DateWithoutTime || exp;
					if (c && typeof c.createFromString === 'function') {
						cachedDateWithoutTime = c;
						break;
					}
				}
			}
		} catch (e) {}
	}

	return cachedDateWithoutTime;
}

// Removed duplicate generateUUID function

// ─── Ember/YNAB native refresh utilities ──────────────────────────────────────

let cachedEmberOwner: any = null;

function getEmberOwner(): any {
	if (cachedEmberOwner) return cachedEmberOwner;

	// 1. Try YNAB namespaces (fast-path, independent of other extensions)
	try {
		const ynabApp = (window as any).YNAB?.NAMESPACES?.[0];
		if (ynabApp) {
			const owner = ynabApp.__deprecatedInstance__ || ynabApp.__container__;
			if (owner && typeof owner.lookup === 'function') {
				cachedEmberOwner = owner;
				return owner;
			}
		}
	} catch (e) {}

	// 2. Try to get getOwner function from window.Ember or Loader.js
	let getOwnerFn: any = null;
	let emberInstance: any = null;

	try {
		getOwnerFn = (window as any).Ember?.getOwner;
	} catch (e) {}

	if (typeof (window as any).require === 'function') {
		const req = (window as any).require;
		try {
			const emberAppModule = req('@ember/application');
			if (emberAppModule && typeof emberAppModule.getOwner === 'function') {
				getOwnerFn = emberAppModule.getOwner;
			}
		} catch {}

		if (!getOwnerFn) {
			try {
				const emberOwnerModule = req('@ember/owner');
				if (emberOwnerModule && typeof emberOwnerModule.getOwner === 'function') {
					getOwnerFn = emberOwnerModule.getOwner;
				}
			} catch {}
		}

		try {
			const emberModule = req('ember');
			emberInstance = emberModule?.default || emberModule;
			if (emberInstance && !getOwnerFn && typeof emberInstance.getOwner === 'function') {
				getOwnerFn = emberInstance.getOwner;
			}
		} catch {}
	}

	// Helper to extract owner from any framework object
	function getOwnerFromObject(obj: any): any {
		if (!obj) return null;
		if (typeof obj.lookup === 'function') return obj;

		// Use the native getOwner function if available
		if (getOwnerFn) {
			try {
				const owner = getOwnerFn(obj);
				if (owner && typeof owner.lookup === 'function') return owner;
			} catch (e) {}
		}

		let current = obj;
		while (current && current !== Object.prototype) {
			// A. Check symbols (e.g. Symbol(OWNER) or Symbol(owner))
			const symbols = Object.getOwnPropertySymbols(current);
			for (const sym of symbols) {
				try {
					const symStr = sym.toString();
					if (
						symStr === 'Symbol(OWNER)' ||
						symStr === 'Symbol(owner)' ||
						sym.description === 'OWNER' ||
						sym.description === 'owner'
					) {
						const owner = current[sym];
						if (owner && typeof owner.lookup === 'function') return owner;
					}
				} catch (e) {}
			}

			// B. Check standard property names
			const props = [
				'owner',
				'container',
				'__container__',
				'__deprecatedInstance__',
				'application',
				'context'
			];
			for (const prop of props) {
				try {
					const owner = current[prop];
					if (owner) {
						if (typeof owner.lookup === 'function') return owner;
						if (owner.__container__ && typeof owner.__container__.lookup === 'function')
							return owner.__container__;
					}
				} catch (e) {}
			}
			current = Object.getPrototypeOf(current);
		}
		return null;
	}

	// Global properties scan
	for (const key of Object.keys(window)) {
		try {
			const val = (window as any)[key];
			const owner = getOwnerFromObject(val);
			if (owner) {
				cachedEmberOwner = owner;
				return owner;
			}
		} catch {}
	}

	// Inner helper to check a DOM element for the Ember owner
	function checkElementForOwner(el: any): any {
		if (!el) return null;

		// Check element itself
		const directOwner = getOwnerFromObject(el);
		if (directOwner) return directOwner;

		// Check glimmer/ember component instances attached to the element
		try {
			const keys = [...Object.getOwnPropertyNames(el), ...Object.getOwnPropertySymbols(el)];
			for (const key of keys) {
				try {
					const val = el[key];
					if (val && val !== el) {
						const owner = getOwnerFromObject(val);
						if (owner) return owner;
					}
				} catch (e) {}
			}
		} catch (e) {}

		// Check __ember_meta__
		try {
			if (el.__ember_meta__?.source) {
				const owner = getOwnerFromObject(el.__ember_meta__.source);
				if (owner) return owner;
			}
		} catch (e) {}

		return null;
	}

	// 3. Try standard candidate containers first (extremely fast & reliable)
	const candidates = [
		document.querySelector('.ember-application'),
		document.querySelector('#ynab-app'),
		document.querySelector('.ynab-app'),
		document.querySelector('.ynab-u.content'),
		document.querySelector('.budget-header'),
		document.querySelector('.budget-table'),
		document.body
	];
	for (const cand of candidates) {
		const owner = checkElementForOwner(cand);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}

	// 4. Try to query all auto-generated Ember elements or views
	const views = document.querySelectorAll('.ember-view, [id^="ember"]');
	for (const view of views) {
		const owner = checkElementForOwner(view);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}

	// 5. Try to find the application from Ember NAMESPACES if available
	try {
		if (emberInstance && emberInstance.Namespace && emberInstance.Namespace.NAMESPACES) {
			const namespaces = emberInstance.Namespace.NAMESPACES;
			for (const ns of namespaces) {
				if (ns && ns.__container__ && typeof ns.__container__.lookup === 'function') {
					cachedEmberOwner = ns.__container__;
					return ns.__container__;
				}
			}
		}
	} catch {}

	return null;
}

function getRecordFromEm(em: any, entityType: string, id: string): any {
	try {
		if (entityType === 'monthlySubCategoryBudget') {
			return em.getMonthlySubCategoryBudgetById?.(id);
		}
		if (entityType === 'subCategory') {
			return em.getSubCategoryById?.(id);
		}
		if (entityType === 'masterCategory') {
			return em.getMasterCategoryById?.(id);
		}
		if (entityType === 'monthlySubCategoryBudgetCalculation') {
			return em.getMonthlySubCategoryBudgetCalculationById?.(id);
		}
		if (entityType === 'monthlyBudget') {
			return em.getMonthlyBudgetById?.(id);
		}
		if (entityType === 'monthlyBudgetCalculation') {
			return em.getMonthlyBudgetCalculationById?.(id);
		}
	} catch (e) {}
	return null;
}

function runUndoRedoDiagnostic() {
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.log(`[${getTimestamp()}] [Advanced Plan Diagnostic] Ember owner not found.`);
			return;
		}

		console.log(
			`[${getTimestamp()}] [Advanced Plan Diagnostic] --- Running Undo/Redo Diagnostic ---`
		);

		// 1. Scan the Ember registry for any registration keys matching undo/redo/history/stack
		try {
			const keys: string[] = [];
			const registry =
				owner.__registry__ || owner.registry || owner.base?.registry || owner.application?.registry;
			if (registry && registry.registrations) {
				keys.push(...Object.keys(registry.registrations));
			}
			const fallback = registry?.fallback || registry?.fallbackRegistry;
			if (fallback && fallback.registrations) {
				keys.push(...Object.keys(fallback.registrations));
			}

			// Also scan container factory cache if available
			const container = owner.__container__ || owner.container;
			if (container && container.factoryCache) {
				keys.push(...Object.keys(container.factoryCache));
			}

			const uniqueKeys = Array.from(new Set(keys));
			const matchingKeys = uniqueKeys.filter(
				(k) =>
					k.toLowerCase().includes('undo') ||
					k.toLowerCase().includes('redo') ||
					k.toLowerCase().includes('history') ||
					k.toLowerCase().includes('stack')
			);
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Matching Ember registry keys:`,
				matchingKeys
			);

			// Look up all matching keys to inspect their values
			matchingKeys.forEach((srvName) => {
				try {
					const service = owner.lookup(srvName);
					if (service) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Diagnostic] Found service "${srvName}":`,
							service
						);
						const props = [
							'canUndo',
							'canRedo',
							'undoStack',
							'redoStack',
							'undoActions',
							'redoActions',
							'stack',
							'undo',
							'redo'
						];
						const info: Record<string, any> = {};
						props.forEach((p) => {
							try {
								const val = service.get ? service.get(p) : service[p];
								if (val !== undefined) info[p] = val;
							} catch {}
						});
						console.log(
							`[${getTimestamp()}] [Advanced Plan Diagnostic] Service "${srvName}" states:`,
							info
						);
					}
				} catch {}
			});
		} catch (registryErr: any) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Registry scan failed:`,
				registryErr.message
			);
		}

		// 2. Scan all DOM buttons for undo/redo matches
		try {
			const allButtons = Array.from(document.querySelectorAll('button, a, div[role="button"]'));
			const undoRelated = allButtons.filter((btn) => {
				const text = (btn.textContent || '').toLowerCase();
				const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
				const title = (btn.getAttribute('title') || '').toLowerCase();
				const cls = btn.className.toLowerCase();
				return (
					text.includes('undo') ||
					aria.includes('undo') ||
					title.includes('undo') ||
					cls.includes('undo') ||
					text.includes('redo') ||
					aria.includes('redo') ||
					title.includes('redo') ||
					cls.includes('redo')
				);
			});
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Undo/Redo related DOM elements:`,
				undoRelated.map((btn) => ({
					tagName: btn.tagName,
					className: btn.className,
					text: (btn.textContent || '').trim().slice(0, 30),
					title: btn.getAttribute('title'),
					aria: btn.getAttribute('aria-label'),
					disabledAttribute: btn.hasAttribute('disabled'),
					disabledProperty: (btn as any).disabled
				}))
			);
		} catch (domErr: any) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] DOM button scan failed:`,
				domErr.message
			);
		}
	} catch (err: any) {
		console.error(`[${getTimestamp()}] [Advanced Plan Diagnostic] Diagnostic error:`, err.message);
	}
}

// Expose diagnostic globally for manual debugging
if (typeof window !== 'undefined') {
	(window as any).runUndoRedoDiagnostic = runUndoRedoDiagnostic;
}

function syncYnabDeviceKnowledge(result: any, syncType = 'delta') {
	// No-op: Native YNAB handles device knowledge sync natively when using Option A.
}

function autoTombstoneMoneyMovements(reqData: any) {
	if (!reqData || !reqData.changed_entities) {
		return;
	}

	const mcbs = reqData.changed_entities.be_monthly_subcategory_budgets;
	if (!Array.isArray(mcbs) || mcbs.length === 0) {
		return;
	}

	// Always keep previousBudgetedValues up-to-date with outgoing budget changes.
	// If this request is NOT part of an active native Undo operation, exit immediately.
	// This ensures normal budget editing, auto-assign, and manual moves NEVER delete historical moves.
	if (!isPerformingNativeUndo) {
		for (const mcb of mcbs) {
			if (mcb && mcb.id && typeof mcb.budgeted === 'number') {
				previousBudgetedValues.set(mcb.id, mcb.budgeted);
			}
		}
		return;
	}

	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] autoTombstoneMoneyMovements active during native Undo operation.`
	);

	try {
		const owner = getEmberOwner();
		const em = owner?.lookup('service:budget')?.budgetViewModel?.getEntityManager();
		if (!em) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] autoTombstoneMoneyMovements: EntityManager is null/undefined!`
			);
			return;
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
		const now = Date.now();
		const MAX_UNDO_RECENCY_MS = 120_000; // 2 minutes maximum recency to prevent matching old historical moves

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

			if (delta === 0) continue;

			// Find matching active money movement in Ember's store created within the recency window
			const targetAmount = Math.abs(delta);
			const matchingMovement = activeMovements
				.filter((m: any) => {
					const amount = getPropertyValue(m, 'amount') || 0;
					if (amount !== targetAmount) return false;

					// Verify recency: must have started within the last 2 minutes
					const moveStartedAtStr =
						getPropertyValue(m, 'moveStartedAt') || getPropertyValue(m, 'move_started_at');
					const moveTime = moveStartedAtStr ? new Date(moveStartedAtStr).getTime() : 0;
					if (!moveTime || now - moveTime > MAX_UNDO_RECENCY_MS || now - moveTime < -5000) {
						return false;
					}

					if (delta < 0) {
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
				})
				.sort((a: any, b: any) => {
					const timeA = new Date(getPropertyValue(a, 'moveStartedAt') || 0).getTime();
					const timeB = new Date(getPropertyValue(b, 'moveStartedAt') || 0).getTime();
					return timeB - timeA;
				})[0];

			if (matchingMovement) {
				const fields = [
					'id',
					'entityId',
					'isTombstone',
					'toMonthlySubcategoryBudgetId',
					'fromMonthlySubcategoryBudgetId',
					'entitiesMoneyMovementGroupId',
					'amount',
					'performedByUserId',
					'note',
					'source',
					'moveStartedAt',
					'moveAcceptedAt'
				];
				const serialized = serializeEmberModel(matchingMovement, fields);
				const snakeObj = {
					id: serialized.id || serialized.entityId,
					is_tombstone: true,
					to_entities_monthly_subcategory_budget_id: serialized.toMonthlySubcategoryBudgetId,
					from_entities_monthly_subcategory_budget_id: serialized.fromMonthlySubcategoryBudgetId,
					entities_money_movement_group_id: serialized.entitiesMoneyMovementGroupId,
					amount: serialized.amount,
					performed_by_user_id: serialized.performedByUserId,
					note: serialized.note,
					source: serialized.source,
					move_started_at: serialized.moveStartedAt,
					move_accepted_at: serialized.moveAcceptedAt
				};

				const existingMovements = reqData.changed_entities.be_money_movements || [];
				const alreadyAdded = existingMovements.some((m: any) => m.id === snakeObj.id);
				if (!alreadyAdded) {
					movementsToTombstone.push(snakeObj);
					console.log(
						`[${getTimestamp()}] [Advanced Plan Bridge] Auto-tombstoning matching recent money movement for Undo:`,
						snakeObj
					);
				}
			}
		}

		if (movementsToTombstone.length > 0) {
			if (!reqData.changed_entities.be_money_movements) {
				reqData.changed_entities.be_money_movements = [];
			}
			reqData.changed_entities.be_money_movements.push(...movementsToTombstone);
			// Reset undo flag once handled for this request
			isPerformingNativeUndo = false;
			if (nativeUndoTimer) {
				clearTimeout(nativeUndoTimer);
				nativeUndoTimer = null;
			}
		}
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error in autoTombstoneMoneyMovements:`,
			e.message
		);
	}
}

function restoreYnabDeviceKnowledge() {
	// No-op: Native YNAB handles device knowledge restore natively.
}

function pushToEmberStore(result: any, isOptimistic = false): boolean {
	tryHookUndoRedo();
	if (notifyUndoRedoState) {
		setTimeout(() => notifyUndoRedoState!('pushToEmberStore'), 0);
	}
	try {
		const owner = getEmberOwner();
		const budgetSvc = owner?.lookup('service:budget');
		const bvm = budgetSvc?.budgetViewModel;
		const em = bvm?.getEntityManager();

		// Update YNAB native shared library device knowledge to keep in sync with server changes
		if (em && result) {
			syncYnabDeviceKnowledge(result);
		}

		if (em && result && result.changed_entities) {
			const entities = result.changed_entities;
			cacheBudgetedValues(entities.be_monthly_subcategory_budgets);

			// Map of collection name to entityType string.
			// MCBs are included here so native YNAB edits (and their Undo responses)
			// correctly update Ember's store. AP budget edits now bypass this path
			// entirely — they go through the native Ember mutation in handleSyncDelta.
			const typeMap: Record<string, string> = {
				be_master_categories: 'masterCategory',
				be_subcategories: 'subCategory',
				be_monthly_subcategory_budgets: 'monthlySubCategoryBudget',
				be_monthly_subcategory_budget_calculations: 'monthlySubCategoryBudgetCalculation',
				be_monthly_budgets: 'monthlyBudget',
				be_monthly_budget_calculations: 'monthlyBudgetCalculation',
				be_money_movements: 'moneyMovement',
				be_money_movement_groups: 'moneyMovementGroup'
			};

			// We merge everything inside a single transactional changeset
			em.performAsSingleChangeSet(() => {
				for (const [collName, entityType] of Object.entries(typeMap)) {
					const items = entities[collName];
					if (Array.isArray(items)) {
						for (const item of items) {
							if (item && item.id) {
								try {
									em.mergeEntityFromServerObject(entityType, item);
								} catch (mergeErr: any) {
									console.error(
										`[${getTimestamp()}] [Advanced Plan Bridge] Failed to merge ${entityType} ${item.id}:`,
										mergeErr.message
									);
								}
							}
						}
					}
				}
			});

			// Notify native budget table of the size/calculations change
			if (budgetSvc && typeof budgetSvc.triggerBudgetTableResized === 'function') {
				try {
					budgetSvc.triggerBudgetTableResized();
				} catch {}
			}

			// Automatically schedule diagnostic scan post-merge
			setTimeout(runUndoRedoDiagnostic, 100);

			return true;
		}
	} catch (e: any) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Failed to push to Ember store:`,
			e.message
		);
	}
	return false;
}

function triggerNativeSync(): boolean {
	let eventSuccess = false;
	try {
		// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Dispatching focus and visibilitychange events...`);
		window.dispatchEvent(new Event('focus'));
		document.dispatchEvent(new Event('visibilitychange'));
		document.body.dispatchEvent(new Event('focus'));
		eventSuccess = true;
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to dispatch events:`, e);
	}

	try {
		const owner = getEmberOwner();
		if (owner) {
			// Print sync services for debugging
			if (owner.__container__) {
				const factoryCache = owner.__container__.factoryCache || {};
				const registry = owner.__container__.registry?.fallback || {};
				const allKeys = [...new Set([...Object.keys(factoryCache), ...Object.keys(registry)])];
				const syncKeys = allKeys.filter((k: string) => k.toLowerCase().includes('sync'));
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] All sync-related services found in Ember container:`, syncKeys);
			}

			// Look up sync service
			const syncService =
				owner.lookup('service:ynab-sync') ||
				owner.lookup('service:sync') ||
				owner.lookup('service:ynab-sync-service') ||
				owner.lookup('service:sync-service') ||
				owner.lookup('service:syncManager') ||
				owner.lookup('service:sync-manager');

			if (syncService) {
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Found sync service:`, syncService);
				// Inspect methods
				const proto = Object.getPrototypeOf(syncService);
				const syncMethods = Object.getOwnPropertyNames(proto).filter(
					(k) => typeof syncService[k] === 'function'
				);
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Sync service methods:`, syncMethods);

				const syncMethod =
					syncService.syncBudgetData ||
					syncService.sync ||
					syncService.triggerSync ||
					syncService.syncBudget;

				if (typeof syncMethod === 'function') {
					// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Triggering native YNAB sync service method...`);
					syncMethod.call(syncService);
					return true;
				}
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to trigger native sync:`, e);
	}
	return false;
}

function transitionToNativeMonth(monthParam: string): boolean {
	if (!monthParam) return false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const router =
				owner.lookup('service:router') ||
				owner.lookup('service:ynab-router') ||
				owner.lookup('router:main');
			if (router) {
				const budgetVersionId = extractBudgetVersionFromPage();
				const targetUrl = budgetVersionId
					? `/${budgetVersionId}/budget/${monthParam}`
					: `/budget/${monthParam}`;

				if (typeof router.transitionTo === 'function') {
					// 1. Try URL transition (standard in modern Ember)
					try {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${targetUrl})...`
						);
						router.transitionTo(targetUrl);
						return true;
					} catch (e1) {
						console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] URL transition failed:`, e1);
					}

					// 2. Try route name transition by guessing based on current route prefix
					const budgetVersion = budgetVersionId || extractBudgetVersionFromPage();
					const currentRoute = router.currentRouteName || '';
					const prefix = currentRoute.split('.')[0] || 'collab';

					const routesToTry = [
						`${prefix}.budget.index`,
						`${prefix}.budget`,
						'budget.index',
						'budget'
					];

					for (const routeName of routesToTry) {
						try {
							if (budgetVersion && routeName.startsWith(prefix)) {
								console.log(
									`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${routeName}, ${budgetVersion}, ${monthParam})...`
								);
								router.transitionTo(routeName, budgetVersion, monthParam);
								return true;
							} else {
								console.log(
									`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${routeName}, ${monthParam})...`
								);
								router.transitionTo(routeName, monthParam);
								return true;
							}
						} catch (err) {
							console.warn(
								`[${getTimestamp()}] [Advanced Plan Bridge] Route transition for ${routeName} failed:`,
								err
							);
						}
					}
				} else {
					console.error(
						`[${getTimestamp()}] [Advanced Plan Bridge] router.transitionTo is not a function:`,
						typeof router.transitionTo
					);
				}
			} else {
				console.error(
					`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate router service.`
				);
			}
		} else {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate Ember owner.`);
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Failed to transition native month:`,
			e
		);
	}
	return false;
}

function refreshNativeRoute(): boolean {
	try {
		const owner = getEmberOwner();
		if (owner) {
			if (owner.__container__) {
				const factoryCache = owner.__container__.factoryCache || {};
				const registry = owner.__container__.registry?.fallback || {};
				const allKeys = [...new Set([...Object.keys(factoryCache), ...Object.keys(registry)])];
				const routerKeys = allKeys.filter((k: string) => k.toLowerCase().includes('router'));
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Router-related services found:`, routerKeys);
			}

			const router = owner.lookup('service:router') || owner.lookup('service:ynab-router');
			if (router && typeof router.refresh === 'function') {
				// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Triggering native Ember route refresh...`);
				router.refresh();
				return true;
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to refresh native route:`, e);
	}
	return false;
}

// ─── Get Transactions from YNAB Ember Store ───────────────────────────────────

function getStoreService(owner: any): any {
	const container = owner?.__container__ || owner;
	if (!container) return null;

	// Helpers for wrapping EntityManager
	function mapModelNameToGetAllMethod(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'getAllTransactions',
			transaction: 'getAllTransactions',
			be_subtransaction: 'getAllSubTransactions',
			subtransaction: 'getAllSubTransactions',
			be_account: 'getAllAccounts',
			account: 'getAllAccounts',
			be_subcategory: 'getAllSubCategories',
			subcategory: 'getAllSubCategories',
			be_master_category: 'getAllMasterCategories',
			master_category: 'getAllMasterCategories',
			be_monthly_budget: 'getAllMonthlyBudgets',
			monthly_budget: 'getAllMonthlyBudgets',
			be_monthly_budget_calculation: 'getAllMonthlyBudgetCalculations',
			monthly_budget_calculation: 'getAllMonthlyBudgetCalculations',
			be_payee: 'getAllPayees',
			payee: 'getAllPayees',
			be_scheduled_transaction: 'getAllScheduledTransactions',
			scheduled_transaction: 'getAllScheduledTransactions',
			be_scheduled_subtransaction: 'getAllScheduledSubTransactions',
			scheduled_subtransaction: 'getAllScheduledSubTransactions'
		};
		return mapping[clean] || null;
	}

	function mapModelNameToFindMethod(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'getTransactionById',
			transaction: 'getTransactionById',
			be_subtransaction: 'getSubTransactionById',
			subtransaction: 'getSubTransactionById',
			be_account: 'getAccountById',
			account: 'getAccountById',
			be_subcategory: 'getSubCategoryById',
			subcategory: 'getSubCategoryById',
			be_master_category: 'getMasterCategoryById',
			master_category: 'getMasterCategoryById',
			be_monthly_budget: 'getMonthlyBudgetById',
			monthly_budget: 'getMonthlyBudgetById',
			be_monthly_subcategory_budget: 'getMonthlySubCategoryBudgetById',
			monthly_subcategory_budget: 'getMonthlySubCategoryBudgetById',
			be_monthly_subcategory_budget_calculation: 'getMonthlySubCategoryBudgetCalculationById',
			monthly_subcategory_budget_calculation: 'getMonthlySubCategoryBudgetCalculationById',
			be_scheduled_transaction: 'getScheduledTransactionById',
			scheduled_transaction: 'getScheduledTransactionById',
			be_scheduled_subtransaction: 'getScheduledSubTransactionById',
			scheduled_subtransaction: 'getScheduledSubTransactionById'
		};
		return mapping[clean] || null;
	}

	function mapModelNameToCollectionName(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'transactionsCollection',
			transaction: 'transactionsCollection',
			be_subtransaction: 'subTransactionsCollection',
			subtransaction: 'subTransactionsCollection',
			be_account: 'accountsCollection',
			account: 'accountsCollection',
			be_subcategory: 'subCategoriesCollection',
			subcategory: 'subCategoriesCollection',
			be_master_category: 'masterCategoriesCollection',
			master_category: 'masterCategoriesCollection',
			be_monthly_subcategory_budget: 'monthlySubCategoryBudgetsCollection',
			monthly_subcategory_budget: 'monthlySubCategoryBudgetsCollection',
			be_monthly_subcategory_budget_calculation: 'monthlySubCategoryBudgetCalculationsCollection',
			monthly_subcategory_budget_calculation: 'monthlySubCategoryBudgetCalculationsCollection',
			be_monthly_budget: 'monthlyBudgetsCollection',
			monthly_budget: 'monthlyBudgetsCollection',
			be_monthly_budget_calculation: 'monthlyBudgetCalculationsCollection',
			monthly_budget_calculation: 'monthlyBudgetCalculationsCollection',
			be_payee: 'payeesCollection',
			payee: 'payeesCollection',
			be_scheduled_transaction: 'scheduledTransactionsCollection',
			scheduled_transaction: 'scheduledTransactionsCollection',
			be_scheduled_subtransaction: 'scheduledSubTransactionsCollection',
			scheduled_subtransaction: 'scheduledSubTransactionsCollection'
		};
		return mapping[clean] || null;
	}

	function createStoreAdapter(em: any): any {
		return {
			peekAll(modelName: string) {
				const nativeMethodName = mapModelNameToGetAllMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === 'function') {
					const items = em[nativeMethodName]();
					return {
						length: items.length,
						toArray() {
							return items;
						},
						map(cb: any) {
							return items.map(cb);
						},
						filter(cb: any) {
							return items.filter(cb);
						}
					};
				}

				const colName = mapModelNameToCollectionName(modelName);
				const coll = getCollectionByName(em, colName);
				const items = getEntitiesFromCollection(coll);
				return {
					length: items.length,
					toArray() {
						return items;
					},
					map(cb: any) {
						return items.map(cb);
					},
					filter(cb: any) {
						return items.filter(cb);
					}
				};
			},
			peekRecord(modelName: string, id: string) {
				const nativeMethodName = mapModelNameToFindMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === 'function') {
					const rec = em[nativeMethodName](id);
					if (rec) return rec;
				}

				const colName = mapModelNameToCollectionName(modelName);
				const coll = getCollectionByName(em, colName);
				if (coll && coll.collectionByEntityId?.dictionaryObj) {
					const rec = coll.collectionByEntityId.dictionaryObj[id];
					if (rec) return rec;
				}
				if (coll && coll.collectionById?.dictionaryObj) {
					const rec = coll.collectionById.dictionaryObj[id];
					if (rec) return rec;
				}

				const all = this.peekAll(modelName).toArray();
				return (
					all.find((r: any) => r.id === id || r.entityId === id || safeGet(r, 'id') === id) || null
				);
			},
			_isAdapter: true,
			_underlyingEntityManager: em
		};
	}

	// 1. Try active budget view model EntityManager first (most accurate for live YNAB data)
	try {
		const budgetService = container.lookup('service:budget');
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			return createStoreAdapter(em);
		}
	} catch (e) {}

	// 2. Deep scanning cache for any getEntityManager or getTransactionById
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (!obj) continue;

			if (typeof obj.getEntityManager === 'function') {
				const em = obj.getEntityManager();
				if (em) {
					return createStoreAdapter(em);
				}
			}

			if (typeof obj.getTransactionById === 'function') {
				return createStoreAdapter(obj);
			}

			const props = ['budgetViewModel', 'entityManager', 'syncService'];
			for (const prop of props) {
				try {
					const val = obj[prop];
					if (val) {
						if (typeof val.getEntityManager === 'function') {
							const em = val.getEntityManager();
							if (em) return createStoreAdapter(em);
						}
						if (typeof val.getTransactionById === 'function') {
							return createStoreAdapter(val);
						}
					}
				} catch (e) {}
			}
		}
	} catch (e) {}

	// 3. Fallback to standard store service in cache
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (
				obj &&
				typeof obj.peekRecord === 'function' &&
				typeof obj.peekAll === 'function' &&
				!obj._isAdapter
			) {
				return obj;
			}
		}
	} catch (e) {}

	// 4. Fallback to standard lookup keys for standard store
	const storeKeys = [
		'service:ynab-store-service',
		'service:store',
		'store:main',
		'service:ynab-store'
	];
	for (const key of storeKeys) {
		try {
			const store = container.lookup(key);
			if (
				store &&
				typeof store.peekRecord === 'function' &&
				typeof store.peekAll === 'function' &&
				!store._isAdapter
			) {
				return store;
			}
		} catch (e) {}
	}

	return null;
}

function safePeekAll(store: any, modelName: string): any[] {
	if (!store) return [];
	try {
		const res = store.peekAll(modelName);
		if (res) {
			if (typeof res.toArray === 'function') return res.toArray() || [];
			if (Array.isArray(res)) return res;
			if (res.length !== undefined) return Array.from(res);
		}
	} catch (e) {
		// console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] safePeekAll failed for ${modelName}:`, e);
	}
	return [];
}

function findElementForTransaction(transactionId: string, owner: any): HTMLElement | null {
	const rows = document.querySelectorAll('.ynab-grid-body-row, .ynab-grid-row, tr');
	const viewRegistry =
		owner.lookup('-view-registry:main') || owner.lookup('service:-view-registry');
	if (!viewRegistry) return null;

	for (const row of Array.from(rows)) {
		let view: any = null;
		let currentEl: HTMLElement | null = row as HTMLElement;
		while (currentEl && !view) {
			if (currentEl.id) {
				view = viewRegistry[currentEl.id];
			}
			currentEl = currentEl.parentElement;
		}

		if (view) {
			const tx = view.transaction || safeGet(view, 'transaction');
			if (tx && (tx.id === transactionId || safeGet(tx, 'id') === transactionId)) {
				return row as HTMLElement;
			}
			const rowContent = view.row || safeGet(view, 'row');
			if (rowContent) {
				const rowTx = rowContent.transaction || safeGet(rowContent, 'transaction');
				if (rowTx && (rowTx.id === transactionId || safeGet(rowTx, 'id') === transactionId)) {
					return row as HTMLElement;
				}
				const rowContentTx = rowContent.content || safeGet(rowContent, 'content');
				if (
					rowContentTx &&
					(rowContentTx.id === transactionId || safeGet(rowContentTx, 'id') === transactionId)
				) {
					return row as HTMLElement;
				}
			}
		}
	}
	return null;
}

function applySelectionAndScroll(owner: any, transactionId: string) {
	try {
		const store = owner.lookup('service:store');
		let txRecord: any = null;
		if (store) {
			const txModelName =
				store.peekAll('be_transaction').length > 0 ? 'be_transaction' : 'transaction';
			txRecord = store.peekRecord(txModelName, transactionId);
		}

		// Update controller:accounts/account
		const accountController = owner.lookup('controller:accounts/account');
		if (accountController) {
			try {
				accountController.set('focusedTransactionId', transactionId);
			} catch (e) {}
			if (txRecord) {
				try {
					accountController.set('focusedTransaction', txRecord);
				} catch (e) {}
			}
			try {
				accountController.set('selectedTransactionId', transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountController.get('selectedTransactionIds');
				if (currentSelected && typeof currentSelected.clear === 'function') {
					currentSelected.clear();
					if (typeof currentSelected.addObject === 'function') {
						currentSelected.addObject(transactionId);
					} else if (typeof currentSelected.add === 'function') {
						currentSelected.add(transactionId);
					}
				} else {
					accountController.set('selectedTransactionIds', [transactionId]);
				}
			} catch (e) {}
		}

		// Update controller:accounts
		const accountsController = owner.lookup('controller:accounts');
		if (accountsController) {
			try {
				accountsController.set('focusedTransactionId', transactionId);
			} catch (e) {}
			try {
				accountsController.set('selectedTransactionId', transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountsController.get('selectedTransactionIds');
				if (currentSelected && typeof currentSelected.clear === 'function') {
					currentSelected.clear();
					if (typeof currentSelected.addObject === 'function') {
						currentSelected.addObject(transactionId);
					} else if (typeof currentSelected.add === 'function') {
						currentSelected.add(transactionId);
					}
				} else {
					accountsController.set('selectedTransactionIds', [transactionId]);
				}
			} catch (e) {}
		}

		// Find DOM element and scroll
		const el = findElementForTransaction(transactionId, owner);
		if (el) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction DOM element, scrolling into view:`,
				el
			);
			el.scrollIntoView({ behavior: 'smooth', block: 'center' });

			// Highlight effect
			const originalBg = el.style.backgroundColor;
			el.style.transition = 'background-color 0.5s ease';
			el.style.backgroundColor = 'rgba(255, 235, 59, 0.4)'; // bright soft yellow
			setTimeout(() => {
				el.style.backgroundColor = originalBg;
			}, 1500);
		}
	} catch (err) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error in applySelectionAndScroll:`,
			err
		);
	}
}

function findTransactionRecord(transactionId: string, owner: any): any {
	// 1. Try YNAB's native database/EntityManager (from budget service)
	try {
		const budgetService = owner.lookup('service:budget');
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			const record =
				em.getTransactionById?.(transactionId) ||
				em.getSubTransactionById?.(transactionId) ||
				em.getScheduledTransactionById?.(transactionId) ||
				em.getScheduledSubTransactionById?.(transactionId);
			if (record) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record in EntityManager:`,
					record
				);
				return record;
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to peek in EntityManager:`, e);
	}

	// 2. Try store service
	const store = getStoreService(owner);
	if (store) {
		try {
			const record =
				store.peekRecord('be_transaction', transactionId) ||
				store.peekRecord('transaction', transactionId) ||
				store.peekRecord('be_subtransaction', transactionId) ||
				store.peekRecord('subtransaction', transactionId);
			if (record) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record in Store:`,
					record
				);
				return record;
			}
		} catch (e) {}
	}

	return null;
}

function wrapTransactionForNativeJump(txRecord: any): any {
	return txRecord;
}

function navigateToTransaction(accountId: string, transactionId: string) {
	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] navigateToTransaction called with accountId: "${accountId}", transactionId: "${transactionId}"`
	);

	const owner = getEmberOwner();
	if (!owner) return;

	const accountsService = owner.lookup('service:accounts');

	// Helper to call native jump
	const tryNativeJump = () => {
		if (accountsService && typeof accountsService.jumpToTransaction === 'function') {
			const txRecord = findTransactionRecord(transactionId, owner);
			if (txRecord) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record, calling native accountsService.jumpToTransaction:`,
					txRecord
				);
				accountsService.jumpToTransaction(txRecord);

				// Apply highlight overlay when DOM element shows up
				const highlightIntervals = [100, 300, 600, 1000, 1500, 2000];
				highlightIntervals.forEach((delay) => {
					setTimeout(() => {
						const el = findElementForTransaction(transactionId, owner);
						if (el && !(el as any).__highlighted) {
							(el as any).__highlighted = true;
							const originalBg = el.style.backgroundColor;
							el.style.transition = 'background-color 0.5s ease';
							el.style.backgroundColor = 'rgba(255, 235, 59, 0.4)';
							setTimeout(() => {
								el.style.backgroundColor = originalBg;
								delete (el as any).__highlighted;
							}, 1500);
						}
					}, delay);
				});
				return true;
			}
		}
		return false;
	};

	// 1. Try immediately if already loaded
	if (tryNativeJump()) {
		return;
	}

	// 2. Not loaded yet. Transition to the account register first
	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] Transaction not in store cache. Transitioning to account register first...`
	);
	const router =
		owner.lookup('service:router') ||
		owner.lookup('service:ynab-router') ||
		owner.lookup('router:main');
	if (!router) return;

	const selectParam = accountId;
	try {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Attempting transition to accounts.select for account: ${selectParam}`
		);
		router.transitionTo('accounts.select', selectParam);
	} catch (err) {
		const currentRoute = router.currentRouteName || '';
		const prefix = currentRoute.split('.')[0] || 'collab';
		const prefixedSelectRoute = `${prefix}.accounts.select`;
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Relative transition failed, trying prefixed fallback:`,
			prefixedSelectRoute,
			err
		);
		try {
			router.transitionTo(prefixedSelectRoute, selectParam);
		} catch (err2) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Select transition failed, trying direct URL navigation as final fallback`,
				err2
			);
			const budgetId = extractBudgetVersionFromPage();
			if (budgetId && accountId) {
				try {
					router.transitionTo(`/${budgetId}/accounts/${accountId}`);
				} catch (err3) {
					console.error(
						`[${getTimestamp()}] [Advanced Plan Bridge] Direct URL transition failed`,
						err3
					);
				}
			}
		}
	}

	// Staggered checks to run native jump once the account transactions are loaded,
	// or fallback to custom selection if it never loads.
	let jumpSuccessful = false;
	const checkIntervals = [50, 150, 300, 450, 600, 800, 1000, 1500, 2000, 3000];

	checkIntervals.forEach((delay) => {
		setTimeout(() => {
			if (jumpSuccessful) return;

			console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Staggered check (${delay}ms)...`);
			if (tryNativeJump()) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Native jump succeeded at ${delay}ms!`
				);
				jumpSuccessful = true;
			} else if (delay === 3000) {
				// Last resort fallback
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] Native jump failed after 3000ms. Applying manual custom selection/scroll.`
				);
				applySelectionAndScroll(owner, transactionId);
			}
		}, delay);
	});
}

// ─── Message listener ─────────────────────────────────────────────────────────

const ALLOWED_INBOUND_MESSAGE_TYPES = new Set([
	'PING',
	'ACTIVATED',
	'FETCH_BUDGET',
	'BUDGET_SWITCH_STARTING',
	'APPLY_NATIVE_WRITE',
	'APPLY_NATIVE_BATCH_WRITE',
	'GET_UNDO_REDO_STATE',
	'TRIGGER_NATIVE_UNDO',
	'TRIGGER_NATIVE_REDO',
	'TRIGGER_RECENT_MOVES',
	'GET_RECENT_MOVES',
	'TRIGGER_NATIVE_REFRESH',
	'NAVIGATE_TO_TRANSACTION',
	'NAVIGATE_TO_URL'
]);

window.addEventListener('message', (event) => {
	if (event.source !== window || event.origin !== window.location.origin) return;
	if (!event.data || typeof event.data !== 'object' || event.data.namespace !== NAMESPACE) return;
	const { type, payload } = event.data;
	if (typeof type !== 'string' || !ALLOWED_INBOUND_MESSAGE_TYPES.has(type)) return;
	if (type === 'PING') {
		bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
	} else if (type === 'ACTIVATED') {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const activeBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
			bridgePostMessage({
				namespace: NAMESPACE,
				type: 'BUDGET_DATA_RESPONSE',
				payload: {
					budgetVersionId: activeBudget,
					budgetId: capturedBudgetId || activeBudget,
					activeUserId: capturedActiveUserId,
					syncType: 'delta',
					source: 'activated_scheduled_sync',
					scheduledTransactions: liveSched.scheduledTransactions,
					scheduledSubtransactions: liveSched.scheduledSubtransactions,
					isFullScheduledSnapshot: true
				}
			});
		}
	} else if (type === 'FETCH_BUDGET') {
		handleFetchBudget(payload?.budgetId);
	} else if (type === 'BUDGET_SWITCH_STARTING') {
		const newBudgetId = payload?.budgetId || extractBudgetVersionFromPage();
		if (newBudgetId) {
			if (capturedBudgetId && newBudgetId !== capturedBudgetId) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] BUDGET_SWITCH_STARTING received in page_script: ${capturedBudgetId} -> ${newBudgetId}. Resetting state and triggering scrape...`
				);
				capturedBudgetId = newBudgetId;
				capturedBudgetVersionId = newBudgetId;
				activeBackfillBudgetId = '';
				cachedPayloads = [];
				setTimeout(() => {
					handleFetchBudget(newBudgetId);
				}, 150);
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
			if (document.activeElement && typeof (document.activeElement as any).blur === 'function') {
				(document.activeElement as any).blur();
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
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Popping empty changeset from undo stack:`,
							latest
						);
						urm._undoStack.pop();
					} else {
						break;
					}
				}
				urm.undo();
			}
		} catch (e: any) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Error triggering native undo:`,
				e.message
			);
		}
	} else if (type === 'TRIGGER_NATIVE_REDO') {
		tryHookUndoRedo();
		try {
			if (document.activeElement && typeof (document.activeElement as any).blur === 'function') {
				(document.activeElement as any).blur();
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
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Popping empty changeset from redo stack:`,
							latest
						);
						urm._redoStack.pop();
					} else {
						break;
					}
				}
				urm.redo();
			}
		} catch (e: any) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Error triggering native redo:`,
				e.message
			);
		}
	} else if (type === 'TRIGGER_RECENT_MOVES') {
		openNativeRecentMoves();
	} else if (type === 'GET_RECENT_MOVES') {
		const data = getRecentMovesData();
		bridgePostMessage({ namespace: NAMESPACE, type: 'GET_RECENT_MOVES_RESPONSE', payload: data });
	} else if (type === 'TRIGGER_NATIVE_REFRESH') {
		const { targetMonth, hasEdits } = payload || {};
		// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] TRIGGER_NATIVE_REFRESH received. targetMonth:`, targetMonth, 'hasEdits:', hasEdits);

		let transitionSuccess = false;
		if (targetMonth) {
			transitionSuccess = transitionToNativeMonth(targetMonth);
		}

		let syncResult = false;
		if (hasEdits) {
			syncResult = triggerNativeSync();
		}

		let routeResult = false;
		if (targetMonth && !transitionSuccess) {
			routeResult = refreshNativeRoute();
		}
		bridgePostMessage({
			namespace: NAMESPACE,
			type: 'TRIGGER_NATIVE_REFRESH_RESULT',
			success: transitionSuccess || syncResult || routeResult
		});
	} else if (type === 'NAVIGATE_TO_TRANSACTION') {
		const { accountId, transactionId } = payload;
		navigateToTransaction(accountId, transactionId);
	} else if (type === 'NAVIGATE_TO_URL') {
		// Posted by content.ts when the user clicks an account row from within Advanced Plan.
		// Ember's internal router state still believes it is on that account route (we only used
		// replaceState to change the URL bar, never a real router transition), so a normal click
		// would be a silent no-op.  We force a genuine router.transitionTo here so Ember
		// re-enters the route, resets is-selected, and the URL bar updates correctly.
		const { url } = payload || {};
		if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) {
			const owner = getEmberOwner();
			const router =
				owner?.lookup('service:router') ||
				owner?.lookup('service:ynab-router') ||
				owner?.lookup('router:main');
			if (router && typeof router.transitionTo === 'function') {
				try {
					router.transitionTo(url);
				} catch (e) {
					// transitionTo with a URL string can fail in older Ember builds —
					// fall back to direct browser navigation which will trigger a full
					// Ember route resolution via the URL.
					console.warn(
						`[${getTimestamp()}] [Advanced Plan Bridge] NAVIGATE_TO_URL transitionTo failed, falling back to replaceState:`,
						e
					);
					window.history.replaceState(null, '', url);
					window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
				}
			}
		}
	}
});

// Signal readiness — covers case where Svelte listener registered before us
bridgePostMessage({ namespace: NAMESPACE, type: 'PAGE_SCRIPT_READY' });
// console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Ready.`);

// Expose devtools router diagnostics in development builds only
if (import.meta.env.DEV) {
	(window as any).__YNAB_DEBUG_ROUTER = function () {
		console.log('--- YNAB Router Debug Diagnostics ---');

		// Inspect properties on document.body and other elements to see what is there
		try {
			const candidatesToLog = ['.ember-application', '#ynab-app', '.ynab-u.content', 'body'];
			for (const sel of candidatesToLog) {
				const el = sel === 'body' ? document.body : document.querySelector(sel);
				if (el) {
					const keys = [...Object.getOwnPropertyNames(el), ...Object.getOwnPropertySymbols(el)];
					const eKeys = keys.filter((k) => {
						const s = typeof k === 'symbol' ? k.toString() : String(k);
						return s.includes('ember') || s.includes('glimmer');
					});
					console.log(`[DEBUG] Element "${sel}" Ember/Glimmer keys:`, eKeys);
					for (const key of eKeys) {
						console.log(`  key "${key.toString()}":`, (el as any)[key]);
					}
				} else {
					console.log(`[DEBUG] Element "${sel}" not found in DOM.`);
				}
			}
		} catch (e) {
			console.error('[DEBUG] Failed to log element properties:', e);
		}

		const owner = getEmberOwner();
		if (!owner) {
			console.error('[DEBUG] Could not locate Ember owner container.');
			return;
		}
		console.log('[DEBUG] Ember Owner Container:', owner);
		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (!router) {
			console.error('[DEBUG] Could not locate router service.');
			return;
		}
		console.log('[DEBUG] Router Service:', router);
		console.log('[DEBUG] Current Route Name:', router.currentRouteName);
		console.log('[DEBUG] Current URL:', router.currentURL);
		try {
			const routerObject = router._router || router._routerMicronode || router.router;
			if (routerObject && routerObject.recognizer && routerObject.recognizer.names) {
				console.log('[DEBUG] Available Route Names:', Object.keys(routerObject.recognizer.names));
			}
		} catch (e) {
			console.log('[DEBUG] Could not fetch route names:', e);
		}

		const budgetVersionId = extractBudgetVersionFromPage();
		console.log('[DEBUG] Extracted Budget Version ID:', budgetVersionId);

		const testMonth = '202608';
		const targetUrl = budgetVersionId
			? `/${budgetVersionId}/budget/${testMonth}`
			: `/budget/${testMonth}`;
		console.log(`[DEBUG] Target URL for test transition: ${targetUrl}`);

		console.log('[DEBUG] To test a transition SPA-style directly, run:');
		console.log(`__YNAB_DEBUG_ROUTER_TRANSITION('${targetUrl}')`);
	};

	(window as any).__YNAB_DEBUG_ROUTER_TRANSITION = function (url: string) {
		const owner = getEmberOwner();
		const router =
			owner?.lookup('service:router') ||
			owner?.lookup('service:ynab-router') ||
			owner?.lookup('router:main');
		if (!router) {
			console.error('[DEBUG] Router not found.');
			return;
		}
		console.log(`[DEBUG] Attempting router.transitionTo('${url}')...`);
		try {
			router.transitionTo(url);
			console.log('[DEBUG] URL transition succeeded!');
		} catch (e) {
			console.error('[DEBUG] URL transition failed:', e);
			const prefix = (router.currentRouteName || '').split('.')[0] || 'collab';
			const budgetVersion = extractBudgetVersionFromPage();
			const monthParam = url.match(/\/budget\/(\d{6})/)?.[1] || '202608';

			console.log('[DEBUG] Attempting route name transitions as fallbacks...');
			const routesToTry = [`${prefix}.budget.index`, `${prefix}.budget`, 'budget.index', 'budget'];
			for (const routeName of routesToTry) {
				try {
					if (budgetVersion && routeName.startsWith(prefix)) {
						console.log(
							`[DEBUG] Attempting router.transitionTo('${routeName}', '${budgetVersion}', '${monthParam}')...`
						);
						router.transitionTo(routeName, budgetVersion, monthParam);
						console.log(`[DEBUG] Route name transition '${routeName}' succeeded!`);
						return;
					} else {
						console.log(
							`[DEBUG] Attempting router.transitionTo('${routeName}', '${monthParam}')...`
						);
						router.transitionTo(routeName, monthParam);
						console.log(`[DEBUG] Route name transition '${routeName}' succeeded!`);
						return;
					}
				} catch (e2) {
					console.error(`[DEBUG] Route name transition '${routeName}' failed:`, e2);
				}
			}
		}
	};

	(window as any).__YNAB_TEST_EMBER_DATA = function () {
		console.log('--- YNAB Ember Budget ViewModel Mutation Scan ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[DEBUG] Could not locate Ember owner container.');
			return;
		}

		const budgetSvc = owner.lookup('service:budget');
		if (budgetSvc) {
			const bvm = budgetSvc.budgetViewModel;
			if (bvm) {
				try {
					// 1. Read active month
					console.log('[DEBUG] Active Month (Raw):', bvm.month);
					console.log('[DEBUG] Active Month (String):', bvm.month?.toString());

					// 2. Read display items collection
					const collection = bvm.budgetMonthDisplayItemsCollection;
					const items = collection?.items || [];
					console.log(`[DEBUG] Found ${items.length} items in display collection.`);

					// 3. Print first 5 subcategories using native getters
					console.log('\n[DEBUG] --- First 5 Subcategory Budgets Natively Read ---');
					let count = 0;
					for (const item of items) {
						if (item && !item.isMasterCategory) {
							const mcb = item.monthlySubCategoryBudget || item.__monthlySubCategoryBudget;
							const mcbc =
								item.monthlySubCategoryBudgetCalculation ||
								item.__monthlySubCategoryBudgetCalculation;
							if (mcb) {
								count++;
								console.log(`[DEBUG] Category #${count}: "${item.displayName}"`);
								console.log(`  - Category ID (item.categoryId):`, item.categoryId);
								console.log(`  - Category ID (mcb.subCategoryId):`, mcb.subCategoryId);
								console.log(`  - Assigned (mcb.budgeted):`, mcb.budgeted);
								console.log(`  - Available (mcbc.balance):`, mcbc ? mcbc.balance : 'no calc');
								console.log(
									`  - Activity (mcbc.cashOutflows):`,
									mcbc ? mcbc.cashOutflows : 'no calc'
								);
								if (count >= 5) break;
							}
						}
					}

					// 4. Test peeking from Ember store
					console.log('\n[DEBUG] --- Peeking Ember Store ---');
					const store = owner.lookup('service:ynab-store') || owner.lookup('service:store');
					if (store) {
						const txModelNames = ['be_transaction', 'transaction'];
						for (const name of txModelNames) {
							try {
								const peeked = store.peekAll(name);
								if (peeked) {
									const arr = peeked.toArray();
									console.log(`[DEBUG] Peeked model "${name}" count:`, arr.length);
									if (arr.length > 0) {
										const sampleTx = arr[0];
										console.log(`  - Sample transaction ID:`, sampleTx.get('id'));
										console.log(`  - Sample transaction amount:`, sampleTx.get('amount'));
										console.log(`  - Sample transaction date:`, sampleTx.get('date'));
										break;
									}
								}
							} catch (peekErr: any) {
								console.log(`  - Failed to peek "${name}":`, peekErr.message);
							}
						}
					} else {
						console.log('[DEBUG] Store service not found.');
					}
				} catch (e: any) {
					console.error('[DEBUG] Read test failed:', e.message, e.stack);
				}
			}
		}
	};

	(window as any).__YNAB_SPY_NATIVE_CLICK = function () {
		console.log('[SPY] Starting YNAB Native Click Spier...');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[SPY] Ember owner not found.');
			return;
		}

		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (router && !router.__spied) {
			router.__spied = true;
			const originalTransition = router.transitionTo;
			router.transitionTo = function (...args: any[]) {
				console.warn('[SPY] router.transitionTo called with:', args);
				console.log('[SPY] Stack trace:', new Error().stack);
				return originalTransition.apply(this, args);
			};
			console.log('[SPY] Spied on router.transitionTo successfully.');
		}

		// Watch the budget activity popup click events
		document.addEventListener(
			'click',
			(event) => {
				const target = event.target as HTMLElement;
				const activityRow = target.closest(
					'.modal-budget-activity-transaction, .ynab-grid-body-row, tr'
				);
				if (activityRow) {
					console.log('[SPY] Clicked on row element:', activityRow);

					// Inspect internal Glimmer/Ember view properties associated with this row element
					try {
						const viewRegistry =
							owner.lookup('-view-registry:main') || owner.lookup('service:-view-registry');
						let view: any = null;
						let currentEl: HTMLElement | null = activityRow as HTMLElement;
						while (currentEl && !view) {
							if (currentEl.id && viewRegistry) {
								view = viewRegistry[currentEl.id];
							}
							currentEl = currentEl.parentElement;
						}

						if (view) {
							console.log('[SPY] Found Ember/Glimmer view metadata on row element:', view);
							console.log(
								'  - view.row:',
								view.row || (typeof view.get === 'function' && view.get('row'))
							);
							console.log(
								'  - view.content:',
								view.content || (typeof view.get === 'function' && view.get('content'))
							);
							console.log(
								'  - view.context:',
								view.context || (typeof view.get === 'function' && view.get('context'))
							);
							console.log(
								'  - view.transaction:',
								view.transaction || (typeof view.get === 'function' && view.get('transaction'))
							);
							const rowContent = view.row || (typeof view.get === 'function' && view.get('row'));
							if (rowContent && typeof rowContent === 'object') {
								console.log(
									'  - view.row.content:',
									rowContent.content ||
										(typeof rowContent.get === 'function' && rowContent.get('content'))
								);
								console.log(
									'  - view.row.transaction:',
									rowContent.transaction ||
										(typeof rowContent.get === 'function' && rowContent.get('transaction'))
								);
							}
						} else {
							// Fallback property search
							const keys = [
								...Object.getOwnPropertyNames(activityRow),
								...Object.getOwnPropertySymbols(activityRow)
							];
							const eKey = keys.find(
								(k) => String(k).includes('ember') || String(k).includes('glimmer')
							);
							if (eKey) {
								const directView = (activityRow as any)[eKey];
								console.log('[SPY] Found direct Glimmer view property:', directView);
							} else {
								console.log('[SPY] No Ember View found in registry or direct properties.');
							}
						}
					} catch (viewErr) {
						console.warn('[SPY] Failed to dump Ember view properties from DOM element:', viewErr);
					}

					// Log controller states
					try {
						const accountsController = owner.lookup('controller:accounts');
						const accountController = owner.lookup('controller:accounts/account');

						console.log('[SPY] accountsController state prior to/during click:');
						if (accountsController) {
							console.log(
								'  - selectedTransactionIds:',
								accountsController.get('selectedTransactionIds')
							);
							console.log(
								'  - selectedTransactionId:',
								accountsController.get('selectedTransactionId')
							);
							console.log(
								'  - focusedTransactionId:',
								accountsController.get('focusedTransactionId')
							);
						}

						console.log('[SPY] accountController state prior to/during click:');
						if (accountController) {
							console.log(
								'  - selectedTransactionIds:',
								accountController.get('selectedTransactionIds')
							);
							console.log(
								'  - selectedTransactionId:',
								accountController.get('selectedTransactionId')
							);
							console.log(
								'  - focusedTransactionId:',
								accountController.get('focusedTransactionId')
							);
							console.log('  - focusedTransaction:', accountController.get('focusedTransaction'));
						}
					} catch (e) {
						console.error('[SPY] Failed to inspect controllers during click:', e);
					}
				}
			},
			true
		);
	};

	(window as any).__YNAB_FIND_JUMP = function () {
		console.log('--- YNAB Search for jumpToTransaction ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		// 1. Search in cached objects
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj) {
				try {
					for (const prop of Object.keys(obj)) {
						try {
							if (typeof obj[prop] === 'function' && prop.includes('jumpToTransaction')) {
								console.log(`Found jumpToTransaction on cached object "${key}.${prop}":`);
								console.log(obj[prop].toString());
							}
						} catch (e) {}
					}
					if (typeof obj.jumpToTransaction === 'function') {
						console.log(`Found jumpToTransaction on cached object "${key}":`);
						console.log(obj.jumpToTransaction.toString());
					}
				} catch (e) {}
			}
		}

		// 2. Search common classes
		const searchTypes = [
			'controller:accounts',
			'controller:accounts/account',
			'service:router',
			'service:ynab-router',
			'service:ynab-register',
			'service:register'
		];
		for (const type of searchTypes) {
			try {
				const obj = owner.lookup(type);
				if (obj) {
					if (typeof obj.jumpToTransaction === 'function') {
						console.log(`Found jumpToTransaction on looked-up object "${type}":`);
						console.log(obj.jumpToTransaction.toString());
					}
					// Look at prototype/methods
					const proto = Object.getPrototypeOf(obj);
					if (proto) {
						for (const prop of Object.getOwnPropertyNames(proto)) {
							if (typeof obj[prop] === 'function' && prop.includes('jumpToTransaction')) {
								console.log(`Found jumpToTransaction on prototype of "${type}" -> "${prop}":`);
								console.log(obj[prop].toString());
							}
						}
					}
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_TEST_JUMP = function (transactionId: string) {
		console.log(`--- YNAB Test Jump for ID: "${transactionId}" ---`);
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[TEST] Ember owner not found');
			return;
		}

		const store = getStoreService(owner);
		const accountsService = owner.lookup('service:accounts');
		console.log('[TEST] store found:', !!store, 'accountsService:', !!accountsService);

		const txRecord = findTransactionRecord(transactionId, owner);
		console.log('[TEST] txRecord found:', !!txRecord);
		if (!txRecord) {
			console.warn('[TEST] Record not found in EntityManager or Store cache.');
			if (store) {
				try {
					const txModel =
						store.peekAll('be_transaction').length > 0 ? 'be_transaction' : 'transaction';
					const txs = store.peekAll(txModel).toArray();
					console.log(`[TEST] Total cached transactions in store: ${txs.length}`);
					console.log(
						'[TEST] First 10 cached transaction IDs:',
						txs.slice(0, 10).map((t: any) => t.id || t.get?.('id'))
					);
				} catch (e) {
					console.warn('[TEST] Failed to peek all:', e);
				}
			}
			return;
		}

		const wrappedRecord = wrapTransactionForNativeJump(txRecord);
		console.log('[TEST] wrappedRecord:', wrappedRecord);
		console.log('[TEST] wrappedRecord.entityId:', wrappedRecord.entityId);
		console.log('[TEST] wrappedRecord.accountId:', wrappedRecord.accountId);
		console.log('[TEST] Calling accountsService.jumpToTransaction...');
		try {
			accountsService.jumpToTransaction(wrappedRecord);
			console.log('[TEST] Called accountsService.jumpToTransaction successfully.');
		} catch (e) {
			console.error('[TEST] Call failed with error:', e);
		}
	};

	(window as any).__YNAB_FIND_STORE = function () {
		console.log('--- YNAB Search for Store Service ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		// 1. Check cached objects
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj && typeof obj.peekRecord === 'function' && typeof obj.peekAll === 'function') {
				console.log(`Found Store in cache: "${key}"!`);
			}
		}

		// 2. Check candidates
		const candidates = [
			'service:store',
			'store:main',
			'service:ynab-store',
			'service:-store',
			'store:ynab',
			'store:application',
			'service:data-store',
			'service:ember-data'
		];
		for (const cand of candidates) {
			try {
				const obj = owner.lookup(cand);
				if (obj && typeof obj.peekRecord === 'function' && typeof obj.peekAll === 'function') {
					console.log(`Found Store via lookup("${cand}")!`);
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_DUMP_SERVICES = function () {
		console.log('--- YNAB Dump Services and Cache Keys ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};
		console.log(`Total cached objects in container: ${Object.keys(cache).length}`);

		const keys = Object.keys(cache).sort();
		console.log('All cached keys:', keys);

		const storeLikeKeys = keys.filter(
			(k) =>
				k.includes('store') ||
				k.includes('database') ||
				k.includes('entity') ||
				k.includes('data') ||
				k.includes('schema') ||
				k.includes('record')
		);
		console.log('Store-like cached keys:', storeLikeKeys);

		// Log methods for each store-like key
		for (const key of storeLikeKeys) {
			try {
				const obj = cache[key];
				if (obj) {
					const methods = [];
					for (const prop in obj) {
						if (typeof obj[prop] === 'function') methods.push(prop);
					}
					console.log(`  key "${key}" methods:`, methods);
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_FIND_ENTITY_MANAGER = function () {
		console.log('--- YNAB Search for Entity Manager ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj) {
				try {
					if (
						typeof obj.getTransactionById === 'function' ||
						typeof obj.getTransactionByEntityId === 'function' ||
						typeof obj.getTransactionsByAccountId === 'function'
					) {
						console.log(`Found Entity Manager in cache: "${key}"!`);
						const methods = [];
						for (const prop in obj) {
							if (typeof obj[prop] === 'function') methods.push(prop);
						}
						console.log(`  methods:`, methods);
					}
					if (typeof obj.getEntityManager === 'function') {
						console.log(`Found getEntityManager() on cached key: "${key}"!`);
						try {
							const em = obj.getEntityManager();
							console.log('  Successfully retrieved entity manager:', em);
							const emMethods = [];
							for (const prop in em) {
								if (typeof em[prop] === 'function') emMethods.push(prop);
							}
							console.log(`  entity manager methods:`, emMethods);
						} catch (e) {}
					}
				} catch (e) {}
			}
		}
	};

	(window as any).__YNAB_INSPECT_ACCOUNTS = function () {
		console.log('--- Inspect service:accounts ---');
		const owner = getEmberOwner();
		if (!owner) return;

		const accountsService = owner.lookup('service:accounts');
		if (!accountsService) {
			console.error('service:accounts not found');
			return;
		}

		console.log('accountsService:', accountsService);
		const keys = Object.keys(accountsService);
		console.log('Properties:', keys);
		for (const key of keys) {
			try {
				const val = accountsService[key];
				if (val && typeof val === 'object') {
					console.log(`  - ${key} (Object):`, Object.keys(val).slice(0, 15));
				} else {
					console.log(`  - ${key} (${typeof val}):`, val);
				}
			} catch (e) {}
		}
	};
}

// Periodic watchdog to reconcile SOC if page opened after native YNAB already booted
[3000, 6000, 10000].forEach((delay) => {
	setTimeout(() => {
		triggerSocReconciliation('periodic_watchdog');
	}, delay);
});
