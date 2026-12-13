// app/src/extension/bridge/reconcileSummary.ts
// Main-world reconciliation summary collector and account navigation helpers.
// IMPORTANT: Must ONLY import from ./bridgeLogger and ./emberOwnerAndStore (never $lib)
// to preserve MV3 single-file bundle isolation between content.js and page_script.js.

import { createBridgeLogger } from './bridgeLogger';
import {
	NAMESPACE,
	bridgePostMessage,
	extractBudgetVersionFromPage,
	extractDateStr,
	getCollectionByName,
	getEmberOwner,
	getErrorMessage,
	safeGet
} from './emberOwnerAndStore';

const bridgeLog = createBridgeLogger('reconcileSummary');

const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BridgeAccountReconcileItem {
	accountId: string;
	name: string;
	onBudget: boolean;
	closed: boolean;
	accountType: string;
	isLoan: boolean;
	sortableIndex: number;
	clearedUnreconciledCount: number;
	unclearedCount: number;
	unapprovedCount: number;
	clearedBalance: number | null;
	isLinked: boolean;
	isDirectImportError: boolean;
	directImportBalance: number | null;
	directImportBalanceUpdatedRecently: boolean;
	bankBalanceMatchesCleared: boolean;
	lastReconciledAt: string | null;
}

export interface BridgeReconcileSummaryPayload {
	budgetId: string;
	accounts: BridgeAccountReconcileItem[];
	generatedAt: number;
}

export interface ReconcileSummaryEntitiesInput {
	accounts: unknown[];
	accountCalculations: unknown[];
	transactions: unknown[];
}

export function isLoanAccountType(accountType: string): boolean {
	const normalized = String(accountType || '')
		.toLowerCase()
		.replace(/[^a-z]/g, '');
	if (!normalized || normalized === 'creditcard' || normalized === 'lineofcredit') {
		return false;
	}
	if (
		normalized === 'mortgage' ||
		normalized === 'autoloan' ||
		normalized === 'studentloan' ||
		normalized === 'personalloan' ||
		normalized === 'medicaldebt' ||
		normalized === 'otherdebt'
	) {
		return true;
	}
	return normalized.endsWith('loan') || normalized.endsWith('debt');
}

function serializeTimestamp(val: unknown): string | null {
	if (!val) return null;
	if (typeof val === 'string') {
		const trimmed = val.trim();
		return trimmed.length > 0 ? trimmed : null;
	}
	if (val instanceof Date) {
		return Number.isNaN(val.getTime()) ? null : val.toISOString();
	}
	if (typeof val === 'object') {
		const maybeObj = val as { toISOString?: () => string };
		if (typeof maybeObj.toISOString === 'function') {
			try {
				const iso = maybeObj.toISOString();
				if (typeof iso === 'string' && iso.length > 0) {
					return iso;
				}
			} catch {}
		}
		return extractDateStr(val);
	}
	return null;
}

const EXCLUDED_TRANSACTION_SOURCES = new Set([
	'Pending',
	'matched_import',
	'matched_pending',
	'raw_import'
]);

function readBooleanOrMethod(obj: unknown, key: string): boolean {
	const val = safeGet(obj, key);
	if (typeof val === 'function') {
		try {
			return Boolean((val as () => unknown).call(obj));
		} catch {
			return false;
		}
	}
	return val === true;
}

export function computeAccountReconcileSummaryFromEntities(
	input: ReconcileSummaryEntitiesInput
): BridgeAccountReconcileItem[] {
	const txStatsByAccount = new Map<
		string,
		{ clearedUnreconciledCount: number; unclearedCount: number; unapprovedCount: number }
	>();

	for (const tx of input.transactions || []) {
		if (!tx || typeof tx !== 'object') continue;
		const isTombstone = Boolean(safeGet(tx, 'isTombstone') ?? safeGet(tx, 'is_tombstone'));
		if (isTombstone) continue;

		const source = safeGet(tx, 'source');
		if (typeof source === 'string' && EXCLUDED_TRANSACTION_SOURCES.has(source)) continue;

		const accountId =
			safeGet(tx, 'accountId') ||
			safeGet(tx, 'entitiesAccountId') ||
			safeGet(tx, 'entities_account_id');
		if (typeof accountId !== 'string' || !accountId) continue;

		let stats = txStatsByAccount.get(accountId);
		if (!stats) {
			stats = { clearedUnreconciledCount: 0, unclearedCount: 0, unapprovedCount: 0 };
			txStatsByAccount.set(accountId, stats);
		}

		const clearedVal = safeGet(tx, 'cleared');
		const isReconciled = clearedVal === 'Reconciled' || readBooleanOrMethod(tx, 'isReconciled');
		const isClearedUnreconciled =
			!isReconciled && (clearedVal === 'Cleared' || readBooleanOrMethod(tx, 'isCleared'));
		const isUncleared =
			!isReconciled &&
			!isClearedUnreconciled &&
			(clearedVal === 'Uncleared' || readBooleanOrMethod(tx, 'isUncleared'));
		const isUnapproved = safeGet(tx, 'accepted') === false;

		if (isClearedUnreconciled && !isUnapproved) stats.clearedUnreconciledCount++;
		if (isUncleared) stats.unclearedCount++;
		if (isUnapproved) stats.unapprovedCount++;
	}

	const clearedBalanceByAccount = new Map<string, number>();
	for (const calc of input.accountCalculations || []) {
		if (!calc || typeof calc !== 'object') continue;
		const isTombstone = Boolean(safeGet(calc, 'isTombstone') ?? safeGet(calc, 'is_tombstone'));
		if (isTombstone) continue;

		const accountId =
			safeGet(calc, 'entitiesAccountId') ||
			safeGet(calc, 'entities_account_id') ||
			safeGet(calc, 'accountId') ||
			safeGet(calc, 'id');
		if (typeof accountId !== 'string' || !accountId) continue;

		const clearedBalance = safeGet(calc, 'clearedBalance') ?? safeGet(calc, 'cleared_balance');
		if (typeof clearedBalance === 'number' && Number.isFinite(clearedBalance)) {
			clearedBalanceByAccount.set(accountId, clearedBalance);
		}
	}

	const items: BridgeAccountReconcileItem[] = [];
	for (const acc of input.accounts || []) {
		if (!acc || typeof acc !== 'object') continue;
		const isTombstone = Boolean(safeGet(acc, 'isTombstone') ?? safeGet(acc, 'is_tombstone'));
		if (isTombstone) continue;

		const accountId = safeGet(acc, 'entityId') || safeGet(acc, 'id');
		if (typeof accountId !== 'string' || !accountId) continue;

		const name =
			safeGet(acc, 'accountName') ||
			safeGet(acc, 'account_name') ||
			safeGet(acc, 'name') ||
			'Unnamed Account';

		const rawOnBudget = safeGet(acc, 'onBudget') ?? safeGet(acc, 'on_budget');
		const onBudget = rawOnBudget !== undefined ? Boolean(rawOnBudget) : true;

		const closed = Boolean(
			safeGet(acc, 'isClosed') ?? safeGet(acc, 'is_closed') ?? safeGet(acc, 'closed')
		);
		const accountType = String(safeGet(acc, 'accountType') ?? safeGet(acc, 'account_type') ?? '');
		const isLoan = isLoanAccountType(accountType);

		const rawSortable = safeGet(acc, 'sortableIndex') ?? safeGet(acc, 'sortable_index') ?? 0;
		const sortableIndex =
			typeof rawSortable === 'number' && Number.isFinite(rawSortable) ? rawSortable : 0;

		const stats = txStatsByAccount.get(accountId);
		const clearedBalance = clearedBalanceByAccount.get(accountId) ?? null;

		const rawActive = safeGet(acc, 'isDirectImportActive');
		const isLinked =
			rawActive !== undefined
				? Boolean(rawActive)
				: Boolean(safeGet(acc, 'directImportStatus') || safeGet(acc, 'direct_import_status'));
		const isDirectImportError = Boolean(
			safeGet(acc, 'isDirectImportError') || safeGet(acc, 'isDirectImportUserActionable')
		);

		const rawBankBalance =
			safeGet(acc, 'directImportBalance') ?? safeGet(acc, 'direct_import_balance');
		const directImportBalance =
			typeof rawBankBalance === 'number' && Number.isFinite(rawBankBalance) ? rawBankBalance : null;

		const rawRecent = safeGet(acc, 'directImportBalanceUpdatedRecently');
		const directImportBalanceUpdatedRecently =
			rawRecent === undefined ? isLinked : Boolean(rawRecent);

		const bankBalanceMatchesCleared =
			isLinked &&
			!isDirectImportError &&
			directImportBalance !== null &&
			clearedBalance !== null &&
			directImportBalance === clearedBalance &&
			directImportBalanceUpdatedRecently;

		const lastReconciledAt = serializeTimestamp(
			safeGet(acc, 'lastReconciledAt') ?? safeGet(acc, 'last_reconciled_at')
		);

		items.push({
			accountId,
			name: String(name),
			onBudget,
			closed,
			accountType,
			isLoan,
			sortableIndex,
			clearedUnreconciledCount: stats?.clearedUnreconciledCount ?? 0,
			unclearedCount: stats?.unclearedCount ?? 0,
			unapprovedCount: stats?.unapprovedCount ?? 0,
			clearedBalance,
			isLinked,
			isDirectImportError,
			directImportBalance,
			directImportBalanceUpdatedRecently,
			bankBalanceMatchesCleared,
			lastReconciledAt
		});
	}

	items.sort((a, b) => {
		if (a.onBudget !== b.onBudget) return a.onBudget ? -1 : 1;
		if (a.sortableIndex !== b.sortableIndex) return a.sortableIndex - b.sortableIndex;
		return a.name.localeCompare(b.name);
	});

	return items;
}

function mergeCollectionModels(
	coll: any,
	getFallbackArray?: () => unknown[] | undefined
): unknown[] {
	const merged = new Map<string, unknown>();
	const socDict = coll?.serverObjectCollection?.collectionById?.dictionaryObj;
	if (socDict && typeof socDict === 'object') {
		for (const k in socDict) {
			if (!Object.prototype.hasOwnProperty.call(socDict, k)) continue;
			const v = socDict[k];
			if (v) merged.set(k, v);
		}
	}
	const liveDict = coll?.collectionByEntityId?.dictionaryObj;
	if (liveDict && typeof liveDict === 'object') {
		for (const k in liveDict) {
			if (!Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
			const v = liveDict[k];
			if (v) {
				const id = (safeGet(v, 'entityId') || safeGet(v, 'id') || k) as string;
				merged.set(id, v);
			}
		}
	}
	if (merged.size === 0 && getFallbackArray) {
		const fallbackArray = getFallbackArray();
		if (Array.isArray(fallbackArray)) {
			return fallbackArray;
		}
	}
	return Array.from(merged.values());
}

function isActionableReconcileTx(tx: unknown): boolean {
	if (!tx || typeof tx !== 'object') return false;
	const isTombstone = Boolean(safeGet(tx, 'isTombstone') ?? safeGet(tx, 'is_tombstone'));
	if (isTombstone) return false;
	const clearedVal = safeGet(tx, 'cleared');
	const isReconciled = clearedVal === 'Reconciled' || readBooleanOrMethod(tx, 'isReconciled');
	if (!isReconciled) return true;
	return safeGet(tx, 'accepted') === false;
}

/**
 * Streams unreconciled / unapproved transactions across live models and SOC without
 * allocating a 20k+ merged Map or eagerly invoking `em.getAllTransactions()`.
 * Live models take precedence over stale SOC entries with the same entity ID.
 */
export function collectCandidateTransactionsForReconcile(
	coll: any,
	getFallbackArray?: () => unknown[] | undefined
): unknown[] {
	const candidates: unknown[] = [];
	const socDict = coll?.serverObjectCollection?.collectionById?.dictionaryObj;
	const liveDict = coll?.collectionByEntityId?.dictionaryObj;
	const hasSoc = Boolean(socDict && typeof socDict === 'object');
	const hasLive = Boolean(liveDict && typeof liveDict === 'object');

	let extraLiveIds: Set<string> | null = null;
	let sawAnyRecord = false;

	if (hasLive) {
		for (const k in liveDict) {
			if (!Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
			const v = liveDict[k];
			if (!v) continue;
			sawAnyRecord = true;
			const id = (safeGet(v, 'entityId') || safeGet(v, 'id') || k) as string;
			if (id !== k) {
				if (!extraLiveIds) extraLiveIds = new Set<string>();
				extraLiveIds.add(id);
			}
			if (isActionableReconcileTx(v)) {
				candidates.push(v);
			}
		}
	}

	if (hasSoc) {
		for (const k in socDict) {
			if (!Object.prototype.hasOwnProperty.call(socDict, k)) continue;
			const v = socDict[k];
			if (!v) continue;
			sawAnyRecord = true;
			if (hasLive && Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
			const id = ((v as Record<string, unknown>).entityId ||
				(v as Record<string, unknown>).id ||
				(v as Record<string, unknown>).entity_id ||
				k) as string;
			if (id !== k && hasLive && Object.prototype.hasOwnProperty.call(liveDict, id)) continue;
			if (extraLiveIds && (extraLiveIds.has(k) || extraLiveIds.has(id))) continue;

			// Fast-path plain SOC server objects: skip tombstoned or reconciled+accepted rows in O(1)
			const raw = v as Record<string, unknown>;
			if (raw.is_tombstone === true || raw.isTombstone === true) continue;
			if (raw.cleared === 'Reconciled' && raw.accepted !== false) continue;

			if (isActionableReconcileTx(v)) {
				candidates.push(v);
			}
		}
	}

	if (!sawAnyRecord && getFallbackArray) {
		const fallbackArray = getFallbackArray();
		if (Array.isArray(fallbackArray)) {
			for (const v of fallbackArray) {
				if (isActionableReconcileTx(v)) {
					candidates.push(v);
				}
			}
		}
	}

	return candidates;
}

export function collectReconcileSummaryFromEmber(): BridgeReconcileSummaryPayload | null {
	try {
		const owner = getEmberOwner();
		if (!owner) return null;
		const budgetSvc = owner.lookup('service:budget');
		const bvm = budgetSvc?.budgetViewModel;
		const em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager;
		if (!em) return null;

		const accColl = getCollectionByName(em, 'accountsCollection');
		const calcColl = getCollectionByName(em, 'accountCalculationsCollection');
		const txColl = getCollectionByName(em, 'transactionsCollection');

		const accounts = mergeCollectionModels(accColl, () => em.getAllAccounts?.());
		if (accounts.length === 0) {
			return null;
		}
		const accountCalculations = mergeCollectionModels(calcColl);
		const transactions = collectCandidateTransactionsForReconcile(txColl, () =>
			em.getAllTransactions?.()
		);

		const budgetId =
			(typeof bvm?.budgetVersionId === 'string' && bvm.budgetVersionId) ||
			extractBudgetVersionFromPage();

		return {
			budgetId,
			accounts: computeAccountReconcileSummaryFromEntities({
				accounts,
				accountCalculations,
				transactions
			}),
			generatedAt: Date.now()
		};
	} catch (e: unknown) {
		bridgeLog.warn('collect_reconcile_summary_failed', { reason: getErrorMessage(e) });
		return null;
	}
}

function buildSummaryFingerprint(payload: BridgeReconcileSummaryPayload): string {
	return (
		payload.budgetId +
		'|' +
		payload.accounts
			.map(
				(a) =>
					`${a.accountId}:${a.clearedUnreconciledCount}:${a.unclearedCount}:${a.unapprovedCount}:${a.clearedBalance ?? ''}:${a.bankBalanceMatchesCleared ? 1 : 0}:${a.isLinked ? 1 : 0}:${a.isDirectImportError ? 1 : 0}:${a.closed ? 1 : 0}:${a.onBudget ? 1 : 0}:${a.lastReconciledAt ?? ''}:${a.name}`
			)
			.join(';')
	);
}

let summaryBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
let lastSummaryFingerprint = '';

export function resetReconcileSummaryState(): void {
	if (summaryBroadcastTimer) {
		clearTimeout(summaryBroadcastTimer);
		summaryBroadcastTimer = null;
	}
	lastSummaryFingerprint = '';
}

export function scheduleReconcileSummaryBroadcast(reason: string, force = false): void {
	if (summaryBroadcastTimer) {
		clearTimeout(summaryBroadcastTimer);
	}
	const delay = force ? 0 : 50;
	summaryBroadcastTimer = setTimeout(() => {
		summaryBroadcastTimer = null;
		const payload = collectReconcileSummaryFromEmber();
		if (!payload) return;
		const fp = buildSummaryFingerprint(payload);
		if (!force && fp === lastSummaryFingerprint) {
			return;
		}
		lastSummaryFingerprint = fp;
		bridgeLog.debug('reconcile_summary_broadcast', {
			reason,
			accountCount: payload.accounts.length
		});
		bridgePostMessage({
			namespace: NAMESPACE,
			type: 'ACCOUNT_RECONCILE_SUMMARY',
			payload
		});
	}, delay);
}

export function navigateToAccount(accountId: string): boolean {
	if (!STRICT_UUID_RE.test(accountId)) {
		bridgeLog.warn('navigate_to_account_invalid_id');
		return false;
	}
	try {
		const owner = getEmberOwner();
		if (!owner) {
			bridgeLog.warn('navigate_to_account_owner_missing');
			return false;
		}
		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (!router || typeof router.transitionTo !== 'function') {
			bridgeLog.warn('navigate_to_account_router_missing');
			return false;
		}

		try {
			router.transitionTo('accounts.select', accountId);
			return true;
		} catch {
			const currentRoute = router.currentRouteName || '';
			const prefix = currentRoute.split('.')[0] || 'collab';
			try {
				router.transitionTo(`${prefix}.accounts.select`, accountId);
				return true;
			} catch {
				const budgetId = extractBudgetVersionFromPage();
				if (budgetId) {
					try {
						router.transitionTo(`/${budgetId}/accounts/${accountId}`);
						return true;
					} catch (e3: unknown) {
						bridgeLog.warn('navigate_to_account_url_failed', { reason: getErrorMessage(e3) });
					}
				}
			}
		}
	} catch (e: unknown) {
		bridgeLog.warn('navigate_to_account_failed', { reason: getErrorMessage(e) });
	}
	return false;
}

export function navigateToAllAccounts(): boolean {
	try {
		const owner = getEmberOwner();
		if (!owner) return false;
		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (!router || typeof router.transitionTo !== 'function') return false;

		const budgetId = extractBudgetVersionFromPage();
		if (budgetId) {
			try {
				router.transitionTo(`/${budgetId}/accounts`);
				return true;
			} catch {}
		}

		const currentRoute = router.currentRouteName || '';
		const prefix = currentRoute.split('.')[0] || 'collab';
		const routeCandidates = [
			`${prefix}.accounts.index`,
			`${prefix}.accounts`,
			'accounts.index',
			'accounts'
		];
		for (const routeName of routeCandidates) {
			try {
				if (budgetId && routeName.startsWith(prefix)) {
					router.transitionTo(routeName, budgetId);
				} else {
					router.transitionTo(routeName);
				}
				return true;
			} catch {}
		}
	} catch (e: unknown) {
		bridgeLog.warn('navigate_to_all_accounts_failed', { reason: getErrorMessage(e) });
	}
	return false;
}
