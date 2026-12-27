import {
	db,
	type CategoryGroup,
	type Category,
	type MonthlyBudget,
	type MonthlyMetadata,
	type Transaction,
	type Subtransaction,
	type SyncQueueItem,
	isBudgetAssignmentItem
} from '../db';
import { type Table } from 'dexie';
import { subscribeBridgeMessage, type BridgeMessageDetail } from './bridgeBus';
import { historyManager } from './history.svelte';
import {
	budgetRepository,
	getNextOccurrence,
	type DbMutationScopes,
	type DbMutationTxPatch
} from './budgetRepository.svelte';
import { roundToCent } from '$lib/services/targetAndAutoAssignEngine';
import { SvelteMap } from 'svelte/reactivity';
import { cleanPayeeName, getGroupBudgetEvents, getPreviousMonthStr } from '../utils';
import {
	buildGroupTransitionReconcileMutations,
	type CategoryReconcileMutation,
	type GroupCategoryTransitionBatch
} from '../utils/groupCompanionLifecycle';
import { isGhostSyntheticBudgetRow, propagateBudgetEditsToRows } from '../utils/budgetHorizon';
import { createLogger } from './logger';
import { bucketCount, telemetryService } from './telemetry';
import { monthOffsetFrom } from './ynabInvariantMonitor';

const log = createLogger('emberSync');

export { cleanPayeeName } from '../utils';

const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';
const RECENT_EDIT_TTL_MS = 6000;
const EMPTY_READONLY_SET: ReadonlySet<string> = new Set();
const EMPTY_READONLY_NUMBER_MAP: ReadonlyMap<string, number> = new Map();
export const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SAFE_ENTITY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/i;

function isValidBudgetUuid(val: unknown): val is string {
	return typeof val === 'string' && STRICT_UUID_RE.test(val.trim());
}

export function sanitizeCreatedCategoriesPayload(
	raw: unknown
): Array<{ tempCategoryId: string; realCategoryId: string }> | undefined {
	if (!Array.isArray(raw)) return undefined;
	const valid: Array<{ tempCategoryId: string; realCategoryId: string }> = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== 'object') continue;
		const { tempCategoryId, realCategoryId } = entry as Record<string, unknown>;
		if (typeof tempCategoryId !== 'string' || typeof realCategoryId !== 'string') continue;
		const trimmedTemp = tempCategoryId.trim();
		const trimmedReal = realCategoryId.trim();
		if (!SAFE_ENTITY_ID_RE.test(trimmedTemp) || !SAFE_ENTITY_ID_RE.test(trimmedReal)) {
			log.warn('ember_sync.invalid_created_category_id_dropped');
			continue;
		}
		valid.push({ tempCategoryId: trimmedTemp, realCategoryId: trimmedReal });
	}
	return valid;
}
const SYSTEM_MASTER_CATEGORY_INTERNAL_NAMES = new Set([
	'MasterCategory/__Internal__',
	'MasterCategory/__Hidden__',
	'MasterCategory/__DebtPayment__'
]);

const optNumEqual = (a: number | null | undefined, b: number | null | undefined): boolean =>
	(a ?? 0) === (b ?? 0);

export type EmberSyncStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SwitchActiveBudgetOptions {
	/** Whether to request fresh budget data from page_script after switching (default: true). */
	requestFreshData?: boolean;
	/** Whether to set sync status to 'loading' during switch (default: true). */
	setLoadingStatus?: boolean;
}

export interface BackfillWatermark {
	budgetId: string;
	serverKnowledge: number;
	txCount: number;
	subTxCount: number;
	mcbCount: number;
	localTxCount: number;
	localMcbCount: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawBridgeEntity = Record<string, any>;

export function normalizeSnoozedAt(val: unknown): string | null {
	if (val === null || val === undefined || val === '') return null;
	if (typeof val === 'string') return val;
	if (val instanceof Date) {
		return Number.isFinite(val.getTime()) ? val.toISOString() : null;
	}
	if (typeof val === 'object') {
		const obj = val as { toISOString?: () => string; toString?: () => string };
		if (typeof obj.toISOString === 'function') {
			try {
				const iso = obj.toISOString();
				if (typeof iso === 'string' && iso) return iso;
			} catch {}
		}
		if (typeof obj.toString === 'function' && obj.toString !== Object.prototype.toString) {
			try {
				const str = obj.toString();
				if (typeof str === 'string' && str && str !== '[object Object]') return str;
			} catch {}
		}
	}
	return null;
}

function parseMonthFromId(id: string): string {
	if (!id) return '';
	const parts = id.split('/');
	if (parts.length < 2) return '';
	const rawMonth = parts[1];
	if (!rawMonth) return '';
	const dateParts = rawMonth.split('-');
	if (dateParts.length >= 2) {
		return `${dateParts[0]}-${dateParts[1].padStart(2, '0')}-01`;
	}
	return rawMonth;
}

export class EmberSyncManager {
	private isInitialized = false;
	private hasIngestedRealData = false;
	private backfillTimeout: ReturnType<typeof setTimeout> | null = null;
	private clearPromise: Promise<void> | null = null;
	initPromise: Promise<void> | null = null;
	private recentMovesPending = new Map<
		string,
		{ resolve: (value: RawBridgeEntity) => void; timer: ReturnType<typeof setTimeout> }
	>();
	private recentMovesSeq = 0;
	private pendingOrphanPruneBudgetId: string | null = null;
	private activeSwitchPromise: { budgetId: string; promise: Promise<boolean> } | null = null;
	private unsubscribeBridge: (() => void) | null = null;
	private ingestChain: Promise<void> = Promise.resolve();
	private maxDeviceKnowledgeByBudget = new Map<string, number>();
	private excludedSystemCatIdsByBudget = new Map<string, Set<string>>();
	private internalSystemCatIdsByBudget = new Map<string, Set<string>>();
	private splitCategoryIdByBudget = new Map<string, string>();
	private excludedSystemCatIdsVersion = 0;
	private tombstonedCatIdsByBudget = new Map<string, Set<string>>();
	private tombstonedCatIdsVersion = 0;
	private collisionRehydrateInFlight = new Set<string>();
	private untrackedBudgetedByBudget = new Map<string, Map<string, number>>();
	private untrackedBudgetedVersion = 0;
	private bridgeReady = false;
	private bridgeReadyWaiters = new Set<(ready: boolean) => void>();
	private backfillWatermarkByBudget = new Map<string, BackfillWatermark>();
	private backfillWatermarkVersion = 0;
	private pendingBackfillScopesByBudget = new Map<string, DbMutationScopes>();
	private lastSavedSessionSig = '';
	private lastUndoRedoTs = 0;
	private accountsVersion = 0;
	private payeesVersion = 0;
	private startedWithExtensionRuntime =
		typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
	private boundCheckExtensionContext: (() => void) | null = null;

	public getLastUndoRedoTs(): number {
		return this.lastUndoRedoTs;
	}

	public get isBridgeReady(): boolean {
		return this.bridgeReady;
	}

	private markBridgeReady(): void {
		const wasReady = this.bridgeReady;
		this.bridgeReady = true;
		if (this.bridgeReadyWaiters.size > 0) {
			for (const waiter of Array.from(this.bridgeReadyWaiters)) {
				waiter(true);
			}
			this.bridgeReadyWaiters.clear();
		}
		if (!wasReady) {
			this.onBridgeReady?.();
		}
	}

	public waitForBridgeReady(timeoutMs = 5000): Promise<boolean> {
		if (this.bridgeReady) return Promise.resolve(true);
		if (typeof window !== 'undefined' && window.location?.origin) {
			window.postMessage({ namespace: NAMESPACE, type: 'PING_BRIDGE' }, window.location.origin);
		}
		return new Promise<boolean>((resolve) => {
			let settled = false;
			const finish = (ready: boolean) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				this.bridgeReadyWaiters.delete(finish);
				resolve(ready);
			};
			const timer = setTimeout(() => finish(this.bridgeReady), timeoutMs);
			this.bridgeReadyWaiters.add(finish);
		});
	}

	public getExcludedSystemCategoryIds(budgetId?: string): ReadonlySet<string> {
		const bId = budgetId || this._activeBudgetId || '';
		return (bId && this.excludedSystemCatIdsByBudget.get(bId)) || EMPTY_READONLY_SET;
	}

	public getInternalSystemCategoryIds(budgetId?: string): ReadonlySet<string> {
		const bId = budgetId || this._activeBudgetId || '';
		return (bId && this.internalSystemCatIdsByBudget.get(bId)) || EMPTY_READONLY_SET;
	}

	public getTombstonedCategoryIds(budgetId?: string): ReadonlySet<string> {
		const bId = budgetId || this._activeBudgetId || '';
		return (bId && this.tombstonedCatIdsByBudget.get(bId)) || EMPTY_READONLY_SET;
	}

	public markCategoryTombstoned(categoryId: string, budgetId?: string): void {
		const bId = budgetId || this._activeBudgetId || '';
		if (!bId || !categoryId) return;
		let set = this.tombstonedCatIdsByBudget.get(bId);
		if (!set) {
			set = new Set<string>();
			this.tombstonedCatIdsByBudget.set(bId, set);
		}
		if (!set.has(categoryId)) {
			set.add(categoryId);
			this.tombstonedCatIdsVersion++;
		}
	}

	public getExcludedBudgetedEntries(budgetId?: string): ReadonlyMap<string, number> {
		const bId = budgetId || this._activeBudgetId || '';
		return (bId && this.untrackedBudgetedByBudget.get(bId)) || EMPTY_READONLY_NUMBER_MAP;
	}

	public hasExcludedSystemCategoryIds(budgetId?: string): boolean {
		const bId = budgetId || this._activeBudgetId || '';
		return Boolean(bId && this.excludedSystemCatIdsByBudget.has(bId));
	}

	public getExcludedBudgetedTotals(budgetId?: string): Record<string, number> {
		const bId = budgetId || this._activeBudgetId || '';
		const untrackedMap = bId ? this.untrackedBudgetedByBudget.get(bId) : undefined;
		if (!untrackedMap || untrackedMap.size === 0) return {};
		const totals: Record<string, number> = {};
		for (const [key, val] of untrackedMap.entries()) {
			if (!Number.isFinite(val) || Math.abs(val) <= 0.005) continue;
			const sep = key.lastIndexOf('_');
			if (sep <= 0) continue;
			const month = key.slice(sep + 1);
			totals[month] = roundToCent((totals[month] || 0) + val);
		}
		return totals;
	}

	public getBackfillWatermark(budgetId?: string): BackfillWatermark | null {
		const bId = budgetId || this._activeBudgetId || '';
		return (bId && this.backfillWatermarkByBudget.get(bId)) || null;
	}

	public getSplitCategoryId(budgetId?: string): string | null {
		const bId = budgetId || this._activeBudgetId || '';
		if (!bId) return null;
		const cached = this.splitCategoryIdByBudget.get(bId);
		if (cached) return cached;
		if (typeof localStorage !== 'undefined') {
			const stored = localStorage.getItem(`ynab_split_category_id_${bId}`);
			if (stored) {
				this.splitCategoryIdByBudget.set(bId, stored);
				return stored;
			}
		}
		return null;
	}

	// Reactive state for the UI
	status: EmberSyncStatus = 'idle';
	errorMessage = '';
	extensionUpdateRequired = $state(false);

	private hasActiveExtensionRuntime(): boolean {
		return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
	}

	private isContextInvalidatedError(err: unknown): boolean {
		const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
		if (msg.includes('extension context invalidated')) {
			return true;
		}
		return this.startedWithExtensionRuntime && !this.hasActiveExtensionRuntime();
	}

	public checkExtensionContext(): boolean {
		if (this.startedWithExtensionRuntime && !this.hasActiveExtensionRuntime()) {
			this.extensionUpdateRequired = true;
			return true;
		}
		return this.extensionUpdateRequired;
	}

	// Callback to notify Svelte UI of status changes reactively
	onStatusChange?: (status: EmberSyncStatus, errorMessage: string) => void;

	// Callback to notify sync queue when an in-flight batch write is acknowledged by the bridge
	onBatchAcknowledged?: (
		batchId: string,
		success: boolean,
		error?: string,
		createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>,
		failedItems?: Array<{ index: number; error: string }>,
		retryable?: boolean
	) => void;

	// Callback to notify sync queue once the main-world bridge signals readiness
	onBridgeReady?: () => void;

	// Callback to notify sync queue when a budget switch occurs or queue length refresh is needed
	onBudgetSwitched?: () => void;

	// Callback to notify sync queue when emberSync mutates db.sync_queue (e.g. native undo/redo)
	onQueueChanged?: () => void;

	// Synchronous callback fired when native undo/redo clears sync_queue so in-flight worker batches bump epoch
	onQueueClearedByUndo?: (budgetId: string) => void;
	// Callback fired after native YNAB delta sync commits structural category transitions (create/move/hide/unhide/delete)
	onGroupCompanionReconcile?: (mutations: CategoryReconcileMutation[]) => Promise<void> | void;

	// In-memory anti-revert TTL shield for recently edited budgets
	private recentlyEditedBudgets = new SvelteMap<
		string,
		{ budgeted: number; timestamp: number; editTimestamp: number }
	>();

	/**
	 * Records a local user budget edit to prevent in-flight or delayed syncs
	 * from reverting the UI during the settlement window.
	 */
	public recordRecentEdit(
		categoryId: string,
		month: string,
		budgeted: number,
		budgetId?: string,
		editTimestamp?: number
	) {
		const bId = budgetId || this.activeBudgetId || '';
		const key = `${bId}_${categoryId}_${month}`;
		const now = Date.now();
		this.recentlyEditedBudgets.set(key, {
			budgeted,
			timestamp: now,
			editTimestamp: editTimestamp ?? now
		});
	}

	/**
	 * Updates the TTL shield only if no newer local edit has already been recorded for this cell.
	 */
	public recordRecentEditIfNotStale(
		categoryId: string,
		month: string,
		budgeted: number,
		editTimestamp: number,
		budgetId?: string
	): boolean {
		const bId = budgetId || this.activeBudgetId || '';
		const key = `${bId}_${categoryId}_${month}`;
		const now = Date.now();
		const existing = this.recentlyEditedBudgets.get(key);
		if (
			existing &&
			now - existing.timestamp <= RECENT_EDIT_TTL_MS &&
			existing.editTimestamp > editTimestamp
		) {
			return false;
		}
		this.recentlyEditedBudgets.set(key, {
			budgeted,
			timestamp: now,
			editTimestamp
		});
		return true;
	}

	/**
	 * Returns the recently edited budgeted amount if within the 6-second TTL window.
	 */
	public getRecentEdit(categoryId: string, month: string, budgetId?: string): number | null {
		const bId = budgetId || this.activeBudgetId || '';
		const key = `${bId}_${categoryId}_${month}`;
		const item = this.recentlyEditedBudgets.get(key);
		if (!item) return null;
		if (Date.now() - item.timestamp > RECENT_EDIT_TTL_MS) {
			this.recentlyEditedBudgets.delete(key);
			return null;
		}
		return item.budgeted;
	}

	public clearRecentEdit(categoryId: string, month: string, budgetId?: string) {
		const bId = budgetId || this.activeBudgetId || '';
		this.recentlyEditedBudgets.delete(`${bId}_${categoryId}_${month}`);
	}

	public getActiveRecentEdits(
		budgetId?: string
	): Array<{ categoryId: string; month: string; budgeted: number }> {
		const bId = budgetId || this.activeBudgetId || '';
		const prefix = `${bId}_`;
		const now = Date.now();
		const active: Array<{ categoryId: string; month: string; budgeted: number }> = [];
		for (const [key, item] of this.recentlyEditedBudgets.entries()) {
			if (now - item.timestamp > RECENT_EDIT_TTL_MS) {
				this.recentlyEditedBudgets.delete(key);
				continue;
			}
			if (!key.startsWith(prefix)) continue;
			const rest = key.slice(prefix.length);
			const lastUnderscore = rest.lastIndexOf('_');
			if (lastUnderscore <= 0) continue;
			const categoryId = rest.slice(0, lastUnderscore);
			const month = rest.slice(lastUnderscore + 1);
			active.push({ categoryId, month, budgeted: item.budgeted });
		}
		return active;
	}

	public reconcileCreatedCategoryId(tempCategoryId: string, realCategoryId?: string | null) {
		if (!tempCategoryId || !realCategoryId || tempCategoryId === realCategoryId) return;
		for (const [key, val] of Array.from(this.recentlyEditedBudgets.entries())) {
			const needle = `_${tempCategoryId}_`;
			const idx = key.indexOf(needle);
			if (idx !== -1) {
				const newKey = `${key.slice(0, idx)}_${realCategoryId}_${key.slice(idx + needle.length)}`;
				this.recentlyEditedBudgets.set(newKey, val);
				this.recentlyEditedBudgets.delete(key);
			}
		}
	}

	extractBudgetIdFromUrl(): string {
		if (typeof window === 'undefined') return '';
		try {
			const match = window.location.pathname.match(
				/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i
			);
			if (match && STRICT_UUID_RE.test(match[1])) {
				return match[1].trim();
			}
		} catch {}
		return '';
	}

	constructor() {
		if (typeof window !== 'undefined') {
			this._activeBudgetId = this.extractBudgetIdFromUrl();
			this.loadSessionState(this._activeBudgetId);
		}
	}

	private setStatus(newStatus: EmberSyncStatus, errorMsg: string = '') {
		this.status = newStatus;
		if (errorMsg) this.errorMessage = errorMsg;
		if (this.onStatusChange) {
			this.onStatusChange(newStatus, this.errorMessage);
		}
	}

	// Session state for delta writes — populated from intercepted catalog responses
	private _activeBudgetId = '';

	public get activeBudgetId(): string {
		return this._activeBudgetId;
	}

	/**
	 * Idempotently switches the active budget partition, tearing down in-memory state,
	 * loading persisted session metadata for the target budget, refreshing Dexie caches,
	 * and optionally requesting fresh data from `page_script`.
	 *
	 * Returns `true` if a partition switch was performed (or joined in-flight),
	 * or `false` if `budgetId` was empty or already active.
	 */
	public async switchActiveBudget(
		budgetId: string,
		options: SwitchActiveBudgetOptions = {}
	): Promise<boolean> {
		const targetId = typeof budgetId === 'string' ? budgetId.trim() : '';
		if (!isValidBudgetUuid(targetId)) return false;

		if (this.activeSwitchPromise?.budgetId === targetId) {
			return this.activeSwitchPromise.promise;
		}

		if (this._activeBudgetId === targetId) {
			return false;
		}

		const { requestFreshData = true, setLoadingStatus = true } = options;
		const previousId = this._activeBudgetId;

		// Synchronously claim the target budget partition before any await to prevent listener races
		this._activeBudgetId = targetId;
		this.accounts = {};
		this.accountMeta = {};
		this.payees = {};
		this.accountsVersion++;
		this.payeesVersion++;
		this.lastSavedSessionSig = '';
		this.scheduledTransactions = [];
		this.hasIngestedRealData = false;
		this.isInitialBackfillComplete = false;
		this.recentlyEditedBudgets.clear();
		this.maxDeviceKnowledgeByBudget.delete(targetId);
		this.excludedSystemCatIdsByBudget.delete(targetId);
		this.internalSystemCatIdsByBudget.delete(targetId);
		this.splitCategoryIdByBudget.delete(targetId);
		this.tombstonedCatIdsByBudget.delete(targetId);
		this.untrackedBudgetedByBudget.delete(targetId);
		this.backfillWatermarkByBudget.delete(targetId);
		this.backfillWatermarkVersion++;
		this.pendingBackfillScopesByBudget.delete(targetId);
		this.pendingOrphanPruneBudgetId = targetId;
		if (this.backfillTimeout) {
			clearTimeout(this.backfillTimeout);
			this.backfillTimeout = null;
		}

		log.debug('ember_sync.switch_active_budget', {
			previousId: previousId || '(none)',
			targetId
		});

		const switchWork = (async () => {
			try {
				await this.loadSessionState(targetId);
				if (this._activeBudgetId !== targetId) return false;

				this.saveSessionState(targetId);
				if (setLoadingStatus) {
					this.setStatus('loading');
				}

				// 1. Immediately clear in-memory state and refresh UI from Dexie for target budget when companion view is active
				budgetRepository.clearInMemoryState();
				const shouldHydrateNow =
					typeof budgetRepository.isCompanionViewActive === 'function'
						? budgetRepository.isCompanionViewActive()
						: true;
				if (shouldHydrateNow) {
					await budgetRepository.refreshAllFromDB();
				}
				if (this._activeBudgetId !== targetId) return false;

				this.onBudgetSwitched?.();

				// 2. Request fresh data from page_script for this new budget
				if (requestFreshData) {
					this.requestBudget(targetId, { skipWatermark: true });
				}
				return true;
			} finally {
				if (this.activeSwitchPromise?.budgetId === targetId) {
					this.activeSwitchPromise = null;
				}
			}
		})();

		this.activeSwitchPromise = { budgetId: targetId, promise: switchWork };
		return switchWork;
	}

	activeBudgetVersionId = '';
	activeUserId = '';
	accounts = $state<Record<string, string>>({});
	accountMeta = $state<Record<string, { onBudget: boolean; closed: boolean; type?: string }>>({});
	payees = $state<Record<string, string>>({});
	scheduledTransactions: RawBridgeEntity[] = [];

	isInitialBackfillComplete = $state(false);

	// ─── Lifecycle ────────────────────────────────────────────────────────────

	public saveSessionState(budgetId?: string) {
		const rawId = budgetId || this.activeBudgetId || this.extractBudgetIdFromUrl();
		const bId = isValidBudgetUuid(rawId) ? rawId.trim() : '';
		if (!bId) return;

		const sig = `${bId}|${this.accountsVersion}|${this.payeesVersion}|${this.excludedSystemCatIdsVersion}|${this.tombstonedCatIdsVersion}|${this.untrackedBudgetedVersion}|${this.backfillWatermarkVersion}|${this.hasIngestedRealData ? 1 : 0}|${this.isInitialBackfillComplete ? 1 : 0}`;
		if (this.lastSavedSessionSig === sig) return;
		this.lastSavedSessionSig = sig;

		const accountsKey = `ynab_accounts_${bId}`;
		const accountMetaKey = `ynab_account_meta_${bId}`;
		const payeesKey = `ynab_payees_${bId}`;
		const backfillKey = `ynab_initial_backfill_complete_${bId}`;
		const ingestedKey = `ynab_has_ingested_real_data_${bId}`;
		const excludedCatsKey = `ynab_excluded_system_cats_${bId}`;
		const tombstonedCatsKey = `ynab_tombstoned_cats_${bId}`;
		const untrackedBudgetedKey = `ynab_untracked_budgeted_${bId}`;
		const watermarkKey = `ynab_backfill_watermark_${bId}`;
		const hasExcludedCats = this.excludedSystemCatIdsByBudget.has(bId);
		const excludedCatsArr = hasExcludedCats
			? Array.from(this.excludedSystemCatIdsByBudget.get(bId)!)
			: null;
		const hasTombstonedCats = this.tombstonedCatIdsByBudget.has(bId);
		const tombstonedCatsArr = hasTombstonedCats
			? Array.from(this.tombstonedCatIdsByBudget.get(bId)!)
			: null;
		const hasUntrackedBudgeted = this.untrackedBudgetedByBudget.has(bId);
		const untrackedBudgetedObj = hasUntrackedBudgeted
			? Object.fromEntries(this.untrackedBudgetedByBudget.get(bId)!)
			: null;
		const watermark = this.backfillWatermarkByBudget.get(bId) ?? null;

		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
			if (this.checkExtensionContext()) {
				// Extension was updated/reloaded; skip invalidated chrome.storage and use localStorage fallback
			} else {
				try {
					const storagePayload: Record<string, unknown> = {
						[accountsKey]: this.accounts,
						[accountMetaKey]: this.accountMeta,
						[payeesKey]: this.payees,
						[backfillKey]: this.isInitialBackfillComplete,
						[ingestedKey]: this.hasIngestedRealData,
						[watermarkKey]: watermark,
						ynab_last_visited_budget_id: bId
					};
					if (excludedCatsArr !== null) {
						storagePayload[excludedCatsKey] = excludedCatsArr;
					}
					if (tombstonedCatsArr !== null) {
						storagePayload[tombstonedCatsKey] = tombstonedCatsArr;
					}
					if (untrackedBudgetedObj !== null) {
						storagePayload[untrackedBudgetedKey] = untrackedBudgetedObj;
					}
					const maybePromise = chrome.storage.local.set(storagePayload);
					if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
						void (maybePromise as Promise<unknown>).catch((err) => {
							if (this.isContextInvalidatedError(err)) {
								this.extensionUpdateRequired = true;
							} else {
								log.warn('ember_sync.save_session_chrome_failed', {
									reason: err instanceof Error ? err.message : String(err)
								});
							}
						});
					}
				} catch (err) {
					if (this.isContextInvalidatedError(err)) {
						this.extensionUpdateRequired = true;
					} else {
						log.warn('ember_sync.save_session_chrome_failed', {
							reason: err instanceof Error ? err.message : String(err)
						});
					}
				}
			}
		}
		if (typeof localStorage !== 'undefined') {
			try {
				localStorage.setItem(accountsKey, JSON.stringify(this.accounts));
				localStorage.setItem(accountMetaKey, JSON.stringify(this.accountMeta));
				localStorage.setItem(payeesKey, JSON.stringify(this.payees));
				localStorage.setItem(backfillKey, String(this.isInitialBackfillComplete));
				localStorage.setItem(ingestedKey, String(this.hasIngestedRealData));
				if (excludedCatsArr !== null) {
					localStorage.setItem(excludedCatsKey, JSON.stringify(excludedCatsArr));
				}
				if (tombstonedCatsArr !== null) {
					localStorage.setItem(tombstonedCatsKey, JSON.stringify(tombstonedCatsArr));
				}
				if (untrackedBudgetedObj !== null) {
					localStorage.setItem(untrackedBudgetedKey, JSON.stringify(untrackedBudgetedObj));
				}
				if (watermark) {
					localStorage.setItem(watermarkKey, JSON.stringify(watermark));
				} else {
					localStorage.removeItem(watermarkKey);
				}
				localStorage.setItem('ynab_last_visited_budget_id', bId);
			} catch (e) {
				log.warn('ember_sync.save_session_localstorage_failed', {
					reason: e instanceof Error ? e.message : String(e)
				});
			}
		}
	}

	private removeChromeStorageKeys(keys: string[]): void {
		if (keys.length === 0) return;
		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
			if (this.checkExtensionContext()) {
				return;
			}
			try {
				const maybePromise = chrome.storage.local.remove(keys);
				if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
					void (maybePromise as Promise<unknown>).catch((err) => {
						if (this.isContextInvalidatedError(err)) {
							this.extensionUpdateRequired = true;
						} else {
							log.warn('ember_sync.remove_session_chrome_failed', {
								reason: err instanceof Error ? err.message : String(err)
							});
						}
					});
				}
			} catch (err) {
				if (this.isContextInvalidatedError(err)) {
					this.extensionUpdateRequired = true;
				} else {
					log.warn('ember_sync.remove_session_chrome_failed', {
						reason: err instanceof Error ? err.message : String(err)
					});
				}
			}
		}
	}

	private mergePendingBackfillScopes(budgetId: string, scopes: DbMutationScopes): void {
		if (!budgetId) return;
		const existing = this.pendingBackfillScopesByBudget.get(budgetId) || {};
		if (scopes.full || existing.full) {
			this.pendingBackfillScopesByBudget.set(budgetId, { full: true });
			return;
		}
		this.pendingBackfillScopesByBudget.set(budgetId, {
			categories: Boolean(existing.categories || scopes.categories),
			groups: Boolean(existing.groups || scopes.groups),
			budgets: Boolean(existing.budgets || scopes.budgets),
			metadata: Boolean(existing.metadata || scopes.metadata),
			transactions: Boolean(existing.transactions || scopes.transactions),
			scheduled: Boolean(existing.scheduled || scopes.scheduled)
		});
	}

	private consumeMergedBackfillScopes(
		budgetId: string,
		currentScopes?: DbMutationScopes
	): DbMutationScopes | null {
		const pending = budgetId ? this.pendingBackfillScopesByBudget.get(budgetId) : undefined;
		if (pending && budgetId) {
			this.pendingBackfillScopesByBudget.delete(budgetId);
		}
		if (!pending && !currentScopes) return null;
		if (!pending) return currentScopes || null;
		if (!currentScopes) return pending;
		if (pending.full || currentScopes.full) return { full: true };
		return {
			categories: Boolean(pending.categories || currentScopes.categories),
			groups: Boolean(pending.groups || currentScopes.groups),
			budgets: Boolean(pending.budgets || currentScopes.budgets),
			metadata: Boolean(pending.metadata || currentScopes.metadata),
			transactions: Boolean(pending.transactions || currentScopes.transactions),
			scheduled: Boolean(pending.scheduled || currentScopes.scheduled)
		};
	}

	private parsePersistedWatermark(
		raw: unknown,
		expectedBudgetId: string
	): BackfillWatermark | null {
		if (!raw || typeof raw !== 'object') return null;
		const obj = raw as Record<string, unknown>;
		if (
			obj.budgetId === expectedBudgetId &&
			typeof obj.serverKnowledge === 'number' &&
			Number.isFinite(obj.serverKnowledge) &&
			obj.serverKnowledge > 0 &&
			typeof obj.txCount === 'number' &&
			Number.isFinite(obj.txCount) &&
			obj.txCount >= 0 &&
			typeof obj.subTxCount === 'number' &&
			Number.isFinite(obj.subTxCount) &&
			obj.subTxCount >= 0 &&
			typeof obj.mcbCount === 'number' &&
			Number.isFinite(obj.mcbCount) &&
			obj.mcbCount >= 0 &&
			typeof obj.localTxCount === 'number' &&
			Number.isFinite(obj.localTxCount) &&
			obj.localTxCount >= 0 &&
			typeof obj.localMcbCount === 'number' &&
			Number.isFinite(obj.localMcbCount) &&
			obj.localMcbCount > 0
		) {
			return {
				budgetId: expectedBudgetId,
				serverKnowledge: obj.serverKnowledge,
				txCount: obj.txCount,
				subTxCount: obj.subTxCount,
				mcbCount: obj.mcbCount,
				localTxCount: obj.localTxCount,
				localMcbCount: obj.localMcbCount
			};
		}
		return null;
	}

	loadSessionState(targetBudgetId?: string): Promise<void> {
		const validTargetId = isValidBudgetUuid(targetBudgetId) ? targetBudgetId.trim() : '';
		const urlBudgetId = this.extractBudgetIdFromUrl();
		const bId = validTargetId || urlBudgetId || this._activeBudgetId;
		if (bId && isValidBudgetUuid(bId) && this._activeBudgetId !== bId) {
			this._activeBudgetId = bId;
		}

		this.initPromise = (async () => {
			const rawCurrentId = validTargetId || this._activeBudgetId || bId;
			const currentId = isValidBudgetUuid(rawCurrentId) ? rawCurrentId : '';
			const accountsKey = currentId ? `ynab_accounts_${currentId}` : 'ynab_accounts';
			const accountMetaKey = currentId ? `ynab_account_meta_${currentId}` : 'ynab_account_meta';
			const payeesKey = currentId ? `ynab_payees_${currentId}` : 'ynab_payees';
			const backfillKey = currentId
				? `ynab_initial_backfill_complete_${currentId}`
				: 'ynab_initial_backfill_complete';
			const ingestedKey = currentId
				? `ynab_has_ingested_real_data_${currentId}`
				: 'ynab_has_ingested_real_data';
			const excludedCatsKey = currentId ? `ynab_excluded_system_cats_${currentId}` : '';
			const tombstonedCatsKey = currentId ? `ynab_tombstoned_cats_${currentId}` : '';
			const untrackedBudgetedKey = currentId ? `ynab_untracked_budgeted_${currentId}` : '';
			const watermarkKey = currentId ? `ynab_backfill_watermark_${currentId}` : '';

			let loadedFromChromeStorage = false;
			if (
				typeof chrome !== 'undefined' &&
				chrome.storage &&
				chrome.storage.local &&
				!this.checkExtensionContext()
			) {
				try {
					const keysToGet = [
						accountsKey,
						accountMetaKey,
						payeesKey,
						backfillKey,
						ingestedKey,
						'ynab_accounts',
						'ynab_account_meta',
						'ynab_payees',
						'ynab_has_ingested_real_data',
						'ynab_initial_backfill_complete',
						'ynab_last_visited_budget_id'
					];
					if (excludedCatsKey) keysToGet.push(excludedCatsKey);
					if (tombstonedCatsKey) keysToGet.push(tombstonedCatsKey);
					if (untrackedBudgetedKey) keysToGet.push(untrackedBudgetedKey);
					if (watermarkKey) keysToGet.push(watermarkKey);
					const data: RawBridgeEntity = await chrome.storage.local.get(keysToGet);

					// Abort stale session load if another budget switch claimed activeBudgetId mid-flight
					if (currentId && this._activeBudgetId && this._activeBudgetId !== currentId) {
						return;
					}

					if (!this._activeBudgetId && isValidBudgetUuid(data.ynab_last_visited_budget_id)) {
						this._activeBudgetId = data.ynab_last_visited_budget_id.trim();
					}

					this.accounts = currentId
						? data[accountsKey] || {}
						: data[accountsKey] || data.ynab_accounts || {};
					this.accountMeta = currentId
						? data[accountMetaKey] || {}
						: data[accountMetaKey] || data.ynab_account_meta || {};
					this.payees = currentId
						? data[payeesKey] || {}
						: data[payeesKey] || data.ynab_payees || {};
					this.hasIngestedRealData = !!(currentId
						? data[ingestedKey]
						: (data[ingestedKey] ?? data.ynab_has_ingested_real_data));
					this.isInitialBackfillComplete = !!(currentId
						? data[backfillKey]
						: (data[backfillKey] ?? data.ynab_initial_backfill_complete));
					if (currentId && excludedCatsKey && Array.isArray(data[excludedCatsKey])) {
						this.excludedSystemCatIdsByBudget.set(
							currentId,
							new Set(
								(data[excludedCatsKey] as unknown[]).filter(
									(id): id is string => typeof id === 'string' && id.length > 0
								)
							)
						);
						this.excludedSystemCatIdsVersion++;
					}
					if (currentId && tombstonedCatsKey && Array.isArray(data[tombstonedCatsKey])) {
						this.tombstonedCatIdsByBudget.set(
							currentId,
							new Set(
								(data[tombstonedCatsKey] as unknown[]).filter(
									(id): id is string => typeof id === 'string' && id.length > 0
								)
							)
						);
						this.tombstonedCatIdsVersion++;
					}
					if (
						currentId &&
						untrackedBudgetedKey &&
						data[untrackedBudgetedKey] &&
						typeof data[untrackedBudgetedKey] === 'object' &&
						!Array.isArray(data[untrackedBudgetedKey])
					) {
						const restoredMap = new Map<string, number>();
						for (const [k, v] of Object.entries(
							data[untrackedBudgetedKey] as Record<string, unknown>
						)) {
							if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > 0.005) {
								restoredMap.set(k, v);
							}
						}
						this.untrackedBudgetedByBudget.set(currentId, restoredMap);
						this.untrackedBudgetedVersion++;
					}
					if (currentId && watermarkKey) {
						const parsedWm = this.parsePersistedWatermark(data[watermarkKey], currentId);
						if (parsedWm) {
							this.backfillWatermarkByBudget.set(currentId, parsedWm);
							this.backfillWatermarkVersion++;
						}
					}
					this.accountsVersion++;
					this.payeesVersion++;
					loadedFromChromeStorage = true;

					log.debug('ember_sync.loaded_session_chrome', {
						hasIngestedRealData: this.hasIngestedRealData,
						accountsCount: Object.keys(this.accounts).length,
						payeesCount: Object.keys(this.payees).length
					});
				} catch (err) {
					if (this.isContextInvalidatedError(err)) {
						this.extensionUpdateRequired = true;
					} else {
						log.warn('ember_sync.load_session_chrome_failed', {
							reason: err instanceof Error ? err.message : String(err)
						});
					}
				}
			}
			if (!loadedFromChromeStorage && typeof localStorage !== 'undefined') {
				if (!this._activeBudgetId) {
					const storedLastId = localStorage.getItem('ynab_last_visited_budget_id') || '';
					if (isValidBudgetUuid(storedLastId)) {
						this._activeBudgetId = storedLastId.trim();
					}
				}
				this.hasIngestedRealData =
					(currentId
						? localStorage.getItem(ingestedKey)
						: (localStorage.getItem(ingestedKey) ??
							localStorage.getItem('ynab_has_ingested_real_data'))) === 'true';
				this.isInitialBackfillComplete =
					(currentId
						? localStorage.getItem(backfillKey)
						: (localStorage.getItem(backfillKey) ??
							localStorage.getItem('ynab_initial_backfill_complete'))) === 'true';

				try {
					const rawAccounts = currentId
						? localStorage.getItem(accountsKey)
						: localStorage.getItem(accountsKey) || localStorage.getItem('ynab_accounts');
					this.accounts = rawAccounts ? JSON.parse(rawAccounts) : {};
				} catch (e) {
					this.accounts = {};
				}
				try {
					const rawMeta = currentId
						? localStorage.getItem(accountMetaKey)
						: localStorage.getItem(accountMetaKey) || localStorage.getItem('ynab_account_meta');
					this.accountMeta = rawMeta ? JSON.parse(rawMeta) : {};
				} catch (e) {
					this.accountMeta = {};
				}
				try {
					const rawPayees = currentId
						? localStorage.getItem(payeesKey)
						: localStorage.getItem(payeesKey) || localStorage.getItem('ynab_payees');
					this.payees = rawPayees ? JSON.parse(rawPayees) : {};
				} catch (e) {
					this.payees = {};
				}
				if (currentId && excludedCatsKey) {
					try {
						const rawExcluded = localStorage.getItem(excludedCatsKey);
						if (rawExcluded) {
							const parsed = JSON.parse(rawExcluded);
							if (Array.isArray(parsed)) {
								this.excludedSystemCatIdsByBudget.set(
									currentId,
									new Set(
										parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
									)
								);
								this.excludedSystemCatIdsVersion++;
							}
						}
					} catch {}
				}
				if (currentId && tombstonedCatsKey) {
					try {
						const rawTombstoned = localStorage.getItem(tombstonedCatsKey);
						if (rawTombstoned) {
							const parsed = JSON.parse(rawTombstoned);
							if (Array.isArray(parsed)) {
								this.tombstonedCatIdsByBudget.set(
									currentId,
									new Set(
										parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
									)
								);
								this.tombstonedCatIdsVersion++;
							}
						}
					} catch {}
				}
				if (currentId && untrackedBudgetedKey) {
					try {
						const rawUntracked = localStorage.getItem(untrackedBudgetedKey);
						if (rawUntracked) {
							const parsed = JSON.parse(rawUntracked);
							if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
								const restoredMap = new Map<string, number>();
								for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
									if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > 0.005) {
										restoredMap.set(k, v);
									}
								}
								this.untrackedBudgetedByBudget.set(currentId, restoredMap);
								this.untrackedBudgetedVersion++;
							}
						}
					} catch {}
				}
				if (currentId && watermarkKey) {
					try {
						const rawWm = localStorage.getItem(watermarkKey);
						if (rawWm) {
							const parsedWm = this.parsePersistedWatermark(JSON.parse(rawWm), currentId);
							if (parsedWm) {
								this.backfillWatermarkByBudget.set(currentId, parsedWm);
								this.backfillWatermarkVersion++;
							}
						}
					} catch {}
				}
				this.accountsVersion++;
				this.payeesVersion++;
				log.debug('ember_sync.loaded_session_localstorage', {
					hasIngestedRealData: this.hasIngestedRealData,
					accountsCount: Object.keys(this.accounts).length,
					payeesCount: Object.keys(this.payees).length
				});
			}
		})();
		return this.initPromise;
	}

	initialize() {
		if (this.isInitialized) return;
		this.isInitialized = true;
		if (this.hasActiveExtensionRuntime()) {
			this.startedWithExtensionRuntime = true;
		}

		this.loadSessionState();

		this.unsubscribeBridge = subscribeBridgeMessage((detail) => {
			void this.handleExtensionMessage(detail);
		});

		if (typeof window !== 'undefined') {
			this.boundCheckExtensionContext = () => {
				this.checkExtensionContext();
			};
			window.addEventListener('focus', this.boundCheckExtensionContext);
			window.addEventListener('ynab-ext-context-invalidated', this.boundCheckExtensionContext);
			if (typeof document !== 'undefined') {
				document.addEventListener('visibilitychange', this.boundCheckExtensionContext);
			}
		}

		// Two-way handshake:
		// - If page_script.js loads AFTER us:  it fires PAGE_SCRIPT_READY → we send FETCH_BUDGET
		// - If page_script.js loaded BEFORE us: we send PING → it responds PAGE_SCRIPT_READY → we send FETCH_BUDGET
		// Either way, FETCH_BUDGET is only sent after the XHR interceptor is confirmed installed.
		window.postMessage({ namespace: 'YNAB_EXT_DELTA_SYNC', type: 'PING' }, window.location.origin);
		log.debug('ember_sync.ping_sent');
	}

	destroy() {
		this.unsubscribeBridge?.();
		this.unsubscribeBridge = null;
		if (this.boundCheckExtensionContext && typeof window !== 'undefined') {
			window.removeEventListener('focus', this.boundCheckExtensionContext);
			window.removeEventListener('ynab-ext-context-invalidated', this.boundCheckExtensionContext);
			if (typeof document !== 'undefined') {
				document.removeEventListener('visibilitychange', this.boundCheckExtensionContext);
			}
			this.boundCheckExtensionContext = null;
		}
		if (this.backfillTimeout) {
			clearTimeout(this.backfillTimeout);
			this.backfillTimeout = null;
		}
		this.isInitialized = false;
	}

	/** Called by budgetRepository after page_script signals it is ready */
	requestBudget(budgetId?: string, options: { skipWatermark?: boolean } = {}) {
		this.setStatus('loading');
		this.errorMessage = '';
		const targetBudgetId = budgetId || this._activeBudgetId || this.extractBudgetIdFromUrl();
		const wm =
			!options.skipWatermark && targetBudgetId
				? this.backfillWatermarkByBudget.get(targetBudgetId) || null
				: null;

		if (!wm || !targetBudgetId) {
			window.postMessage(
				{
					namespace: NAMESPACE,
					type: 'FETCH_BUDGET',
					payload: { budgetId, backfillWatermark: null }
				},
				window.location.origin
			);
			return;
		}

		// Verify local IndexedDB actually holds the watermarked data before allowing bridge to skip
		// historical SOC chunks so wiped/reset databases always re-hydrate cleanly.
		void (async () => {
			let verifiedWatermark: BackfillWatermark | null = null;
			try {
				const [localTxCount, localMcbCount] = await Promise.all([
					db.transactions
						.where('[budget_id+date]')
						.between([targetBudgetId, ''], [targetBudgetId, '~'], true, true)
						.count(),
					db.monthly_budgets
						.where('[budget_id+month]')
						.between([targetBudgetId, ''], [targetBudgetId, '~'], true, true)
						.count()
				]);
				const minExpectedTxCount =
					wm.localTxCount <= 0
						? 0
						: wm.localTxCount < 50
							? 1
							: Math.max(1, Math.min(wm.localTxCount - 50, Math.floor(wm.localTxCount * 0.8)));
				const minExpectedMcbCount = Math.max(
					1,
					Math.min(
						wm.localMcbCount,
						Math.max(wm.localMcbCount - 48, Math.floor(wm.localMcbCount * 0.8))
					)
				);
				if (localMcbCount >= minExpectedMcbCount && localTxCount >= minExpectedTxCount) {
					verifiedWatermark = wm;
				} else {
					this.backfillWatermarkByBudget.delete(targetBudgetId);
					this.backfillWatermarkVersion++;
					this.saveSessionState(targetBudgetId);
				}
			} catch {
				verifiedWatermark = null;
			}
			window.postMessage(
				{
					namespace: NAMESPACE,
					type: 'FETCH_BUDGET',
					payload: { budgetId, backfillWatermark: verifiedWatermark }
				},
				window.location.origin
			);
		})();
	}

	// ─── Outbound writes ──────────────────────────────────────────────────────

	async applyNativeWrite(payload: RawBridgeEntity) {
		window.postMessage(
			{ namespace: NAMESPACE, type: 'APPLY_NATIVE_WRITE', payload },
			window.location.origin
		);
	}

	async applyNativeBatchWrite(
		payload: RawBridgeEntity[] | { batchId?: string; items: RawBridgeEntity[] }
	) {
		window.postMessage(
			{ namespace: NAMESPACE, type: 'APPLY_NATIVE_BATCH_WRITE', payload },
			window.location.origin
		);
	}

	requestUndoRedoState() {
		window.postMessage(
			{ namespace: NAMESPACE, type: 'GET_UNDO_REDO_STATE' },
			window.location.origin
		);
	}

	fetchRecentMoves(timeoutMs = 8000): Promise<RawBridgeEntity> {
		const requestId = `rm_${Date.now()}_${++this.recentMovesSeq}`;
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.recentMovesPending.delete(requestId);
				resolve({ error: 'Timed out waiting for Recent Moves data' });
			}, timeoutMs);
			this.recentMovesPending.set(requestId, { resolve, timer });
			window.postMessage(
				{ namespace: NAMESPACE, type: 'GET_RECENT_MOVES', payload: { requestId } },
				window.location.origin
			);
		});
	}

	// ─── Inbound message routing ──────────────────────────────────────────────

	private hasSentFetchBudget = false;

	private async handleExtensionMessage(detail: BridgeMessageDetail) {
		// Synchronously capture message fields before any await to avoid races across initPromise
		const type = detail?.type;
		const payload = detail?.payload as RawBridgeEntity | undefined;
		const error = typeof detail?.error === 'string' ? detail.error : '';
		const requestId = typeof detail?.requestId === 'string' ? detail.requestId : undefined;

		try {
			this.checkExtensionContext();

			if (
				type === 'PAGE_SCRIPT_READY' ||
				type === 'BUDGET_DATA_RESPONSE' ||
				type === 'EMBER_SYNC_PAYLOAD' ||
				type === 'INITIAL_USER_DATA'
			) {
				this.markBridgeReady();
			}

			// Handle budget switch immediately without awaiting an earlier budget's initPromise,
			// so _activeBudgetId is claimed synchronously before any other listener can race.
			if (type === 'BUDGET_SWITCH_STARTING') {
				const budgetId = isValidBudgetUuid(payload?.budgetId) ? payload.budgetId.trim() : '';
				if (budgetId) {
					await this.switchActiveBudget(budgetId, {
						requestFreshData: true,
						setLoadingStatus: true
					});
				}
				return;
			}

			if (type === 'INITIAL_USER_DATA') {
				const budgetVersion = payload?.budget_version as RawBridgeEntity | undefined;
				const rawVersionId = isValidBudgetUuid(budgetVersion?.id) ? budgetVersion.id.trim() : '';
				const rawFamilyId = isValidBudgetUuid(budgetVersion?.budget_id)
					? budgetVersion.budget_id.trim()
					: '';
				const incomingBudgetId = rawVersionId || rawFamilyId;
				if (incomingBudgetId) {
					if (this._activeBudgetId && this._activeBudgetId !== incomingBudgetId) {
						await this.switchActiveBudget(incomingBudgetId, {
							requestFreshData: false,
							setLoadingStatus: false
						});
					} else if (!this._activeBudgetId) {
						this._activeBudgetId = incomingBudgetId;
						this.saveSessionState(incomingBudgetId);
					}
				}
				return;
			}

			if (this.initPromise) {
				await this.initPromise;
			}

			log.debug('ember_sync.message_received', {
				type: String(type),
				payloadKeyCount: payload ? Object.keys(payload).length : 0
			});

			if (type === 'PAGE_SCRIPT_READY') {
				if (!this.hasSentFetchBudget) {
					this.hasSentFetchBudget = true;
					this.requestBudget();
				}
			} else if (type === 'ACTIVATED') {
				this.requestUndoRedoState();
			} else if (type === 'CONFIRM_LOCAL_SYNC') {
				const validConfirmId = isValidBudgetUuid(payload?.budgetId) ? payload.budgetId.trim() : '';
				const incomingConfirmBudgetId = validConfirmId || this._activeBudgetId;
				const dk = payload?.deviceKnowledge;
				if (incomingConfirmBudgetId && typeof dk === 'number' && Number.isFinite(dk) && dk > 0) {
					const prevDk = this.maxDeviceKnowledgeByBudget.get(incomingConfirmBudgetId) ?? 0;
					if (dk > prevDk) {
						this.maxDeviceKnowledgeByBudget.set(incomingConfirmBudgetId, dk);
					}
				}
				const keys = Array.isArray(payload?.keys) ? payload.keys : [];
				if (incomingConfirmBudgetId && keys.length > 0) {
					const pendingBudgetKeys = new Set<string>();
					for (const qi of budgetRepository.syncQueue ?? []) {
						if (
							(!qi.budget_id || qi.budget_id === incomingConfirmBudgetId) &&
							(qi.status === 'pending' || qi.status === 'syncing') &&
							isBudgetAssignmentItem(qi) &&
							qi.category_id &&
							qi.month
						) {
							pendingBudgetKeys.add(`${qi.category_id}_${qi.month}`);
						}
					}
					for (const rawKey of keys) {
						if (typeof rawKey !== 'string') continue;
						const parts = rawKey.split('/');
						if (parts.length < 3) continue;
						const month = parseMonthFromId(rawKey);
						const catId = parts[2];
						if (!catId || !month) continue;
						if (!pendingBudgetKeys.has(`${catId}_${month}`)) {
							this.clearRecentEdit(catId, month, incomingConfirmBudgetId);
						}
					}
				}
			} else if (type === 'BUDGET_DATA_RESPONSE') {
				if (!payload) return;
				const syncType = payload.syncType || 'delta';
				await this.ingestCatalogData(payload);

				if (syncType === 'bootstrap') {
					const validBootstrapId = isValidBudgetUuid(payload?.budgetVersionId)
						? payload.budgetVersionId.trim()
						: isValidBudgetUuid(payload?.budgetId)
							? payload.budgetId.trim()
							: '';
					const activeId = this._activeBudgetId || validBootstrapId;
					const categoriesCount = activeId
						? await db.categories.where('budget_id').equals(activeId).count()
						: await db.categories.count();
					const isColdBootstrap = !this.hasIngestedRealData || categoriesCount === 0;

					if (isColdBootstrap) {
						this.setStatus('loading');
						this.isInitialBackfillComplete = false;
						this.saveSessionState();
						if (this.backfillTimeout) clearTimeout(this.backfillTimeout);
						this.backfillTimeout = setTimeout(() => {
							if (this.status === 'loading') {
								this.setStatus('ready');
							}
						}, 6000);
					} else {
						this.setStatus('ready');
					}
				} else if (syncType === 'backfill') {
					const hasRealBackfillData =
						payload.mcbs?.length > 0 ||
						payload.mcbcs?.length > 0 ||
						(payload.serverKnowledge || 0) > 0;
					if (hasRealBackfillData && !payload.isBackfillChunk) {
						if (this.backfillTimeout) clearTimeout(this.backfillTimeout);
						this.setStatus('ready');
					}
				} else {
					this.setStatus('ready');
				}
			} else if (type === 'BUDGET_DATA_ERROR') {
				this.setStatus('error', this.friendlyError(error));
				log.error('sync.budget_data_error', new Error(error || 'BUDGET_DATA_ERROR'));
			} else if (type === 'GET_RECENT_MOVES_RESPONSE') {
				if (requestId && this.recentMovesPending.has(requestId)) {
					const entry = this.recentMovesPending.get(requestId)!;
					clearTimeout(entry.timer);
					this.recentMovesPending.delete(requestId);
					entry.resolve(payload || {});
				} else if (!requestId && this.recentMovesPending.size > 0) {
					for (const [id, entry] of Array.from(this.recentMovesPending.entries())) {
						clearTimeout(entry.timer);
						this.recentMovesPending.delete(id);
						entry.resolve(payload || {});
					}
				}
			} else if (type === 'UNDO_REDO_STATE') {
				if (payload) {
					historyManager.setUndoRedoState(Boolean(payload.canUndo), Boolean(payload.canRedo));
				}
			} else if (type === 'APPLY_NATIVE_BATCH_WRITE_SUCCESS') {
				const {
					batchId,
					createdCategories,
					failedItems,
					deviceKnowledge,
					budgetId: ackBudgetId
				} = payload || {};
				const validAckId = isValidBudgetUuid(ackBudgetId) ? ackBudgetId.trim() : '';
				const targetAckBudgetId = validAckId || this._activeBudgetId;
				if (
					targetAckBudgetId &&
					typeof deviceKnowledge === 'number' &&
					Number.isFinite(deviceKnowledge) &&
					deviceKnowledge > 0
				) {
					const prevDk = this.maxDeviceKnowledgeByBudget.get(targetAckBudgetId) ?? 0;
					if (deviceKnowledge > prevDk) {
						this.maxDeviceKnowledgeByBudget.set(targetAckBudgetId, deviceKnowledge);
					}
				}
				const safeCreatedCategories = sanitizeCreatedCategoriesPayload(createdCategories);
				const safeFailedItems = Array.isArray(failedItems)
					? failedItems.filter(
							(item): item is { index: number; error: string } =>
								Boolean(item) &&
								typeof item === 'object' &&
								typeof item.index === 'number' &&
								Number.isInteger(item.index) &&
								item.index >= 0 &&
								typeof item.error === 'string'
						)
					: undefined;
				if (typeof batchId === 'string' && batchId.trim() && this.onBatchAcknowledged) {
					this.onBatchAcknowledged(
						batchId.trim(),
						true,
						undefined,
						safeCreatedCategories,
						safeFailedItems
					);
				}
			} else if (type === 'APPLY_NATIVE_BATCH_WRITE_ERROR') {
				const { batchId, error: batchError, retryable } = payload || {};
				const trimmedBatchId = typeof batchId === 'string' ? batchId.trim() : '';
				if (trimmedBatchId.length > 0 && this.onBatchAcknowledged) {
					const safeError = typeof batchError === 'string' ? batchError.slice(0, 500) : undefined;
					this.onBatchAcknowledged(
						trimmedBatchId,
						false,
						safeError,
						undefined,
						undefined,
						Boolean(retryable)
					);
				}
			}
		} catch (err) {
			if (this.isContextInvalidatedError(err)) {
				this.extensionUpdateRequired = true;
				log.warn('ember_sync.extension_context_invalidated', { type: String(type ?? '') });
				return;
			}
			const errMsg = err instanceof Error ? err.message : String(err);
			log.error('ember_sync.message_handler_failed', err, { type: String(type ?? '') });
			if (
				this.status === 'loading' ||
				type === 'BUDGET_DATA_RESPONSE' ||
				type === 'BUDGET_SWITCH_STARTING'
			) {
				this.setStatus('error', this.friendlyError(errMsg));
			}
		}
	}

	private friendlyError(errorCode: string): string {
		if (errorCode?.includes('TIMEOUT_WAITING_FOR_YNAB')) {
			return 'YNAB is taking longer than expected to load. Please navigate to a budget month in YNAB, then click "Try Again".';
		}
		if (errorCode?.includes('BUDGET_VERSION_NOT_FOUND')) {
			return 'Could not determine your active budget. Please make sure you are on the YNAB budget page and try again.';
		}
		if (errorCode?.includes('BOOTSTRAP_FAILED')) {
			return 'Could not load budget data from YNAB. Please refresh the page and try again.';
		}
		return 'Your Advanced Plan data could not be loaded. Please refresh the page and try again.';
	}

	private async persistBackfillWatermarkIfReady(
		budgetId: string,
		syncType: string,
		rawMeta: unknown
	): Promise<void> {
		if (syncType !== 'backfill' || !budgetId || !rawMeta || typeof rawMeta !== 'object') return;
		const meta = rawMeta as Record<string, unknown>;
		if (
			typeof meta.serverKnowledge !== 'number' ||
			!Number.isFinite(meta.serverKnowledge) ||
			meta.serverKnowledge <= 0 ||
			typeof meta.txCount !== 'number' ||
			!Number.isFinite(meta.txCount) ||
			meta.txCount < 0 ||
			typeof meta.subTxCount !== 'number' ||
			!Number.isFinite(meta.subTxCount) ||
			meta.subTxCount < 0 ||
			typeof meta.mcbCount !== 'number' ||
			!Number.isFinite(meta.mcbCount) ||
			meta.mcbCount < 0
		) {
			return;
		}
		try {
			const [localTxCount, localMcbCount] = await Promise.all([
				db.transactions
					.where('[budget_id+date]')
					.between([budgetId, ''], [budgetId, '~'], true, true)
					.count(),
				db.monthly_budgets
					.where('[budget_id+month]')
					.between([budgetId, ''], [budgetId, '~'], true, true)
					.count()
			]);
			if (localMcbCount <= 0) return;
			const nextWm: BackfillWatermark = {
				budgetId,
				serverKnowledge: meta.serverKnowledge,
				txCount: meta.txCount,
				subTxCount: meta.subTxCount,
				mcbCount: meta.mcbCount,
				localTxCount,
				localMcbCount
			};
			const prev = this.backfillWatermarkByBudget.get(budgetId);
			if (
				!prev ||
				prev.serverKnowledge !== nextWm.serverKnowledge ||
				prev.txCount !== nextWm.txCount ||
				prev.subTxCount !== nextWm.subTxCount ||
				prev.mcbCount !== nextWm.mcbCount ||
				prev.localTxCount !== nextWm.localTxCount ||
				prev.localMcbCount !== nextWm.localMcbCount
			) {
				this.backfillWatermarkByBudget.set(budgetId, nextWm);
				this.backfillWatermarkVersion++;
			}
		} catch {
			// Ignore if tables/indices are mocked without .count()
		}
	}

	private buildPendingQueueLookups(
		pendingQueueItems: SyncQueueItem[],
		incomingId: string,
		source: string,
		isUndoRedo: boolean
	) {
		const pendingQueueMap = new Map<string, SyncQueueItem>();
		const pendingSnoozeMap = new Map<string, string | null>();
		const pendingTargetMap = new Map<string, SyncQueueItem>();
		const pendingCatNoteMap = new Map<string, string | null>();
		const pendingCatRenameMap = new Map<string, string>();
		const pendingCatHiddenMap = new Map<string, boolean>();
		const pendingCatDeletedSet = new Set<string>();
		const pendingCatCreatedSet = new Set<string>();
		const pendingGroupRenameMap = new Map<string, string>();
		const pendingGroupHiddenMap = new Map<string, boolean>();
		const pendingGroupDeletedSet = new Set<string>();
		const pendingMonthNoteMap = new Map<string, string | null>();

		if (!isUndoRedo) {
			const activeItems = pendingQueueItems
				.filter(
					(item) =>
						(!item.budget_id || item.budget_id === incomingId) &&
						(item.status === 'pending' ||
							(item.status === 'syncing' && source !== 'native_write_ack'))
				)
				.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

			for (const item of activeItems) {
				const op = item.operation_type;
				if (isBudgetAssignmentItem(item)) {
					pendingQueueMap.set(`${item.category_id}_${item.month}`, item);
				} else if (op === 'snooze' || item.month.endsWith('_snooze')) {
					const realMonth = item.month.replace('_snooze', '');
					pendingSnoozeMap.set(`${item.category_id}_${realMonth}`, item.goal_snoozed_at ?? null);
				} else if (op === 'target' || item.month === 'target') {
					pendingTargetMap.set(item.category_id, item);
				} else if (op === 'note' || item.month === 'note') {
					pendingCatNoteMap.set(item.category_id, item.note ?? null);
				} else if (
					op === 'rename_category' ||
					item.month === 'rename_category' ||
					item.month === 'rename'
				) {
					if (item.category_name) pendingCatRenameMap.set(item.category_id, item.category_name);
				} else if (
					op === 'hide_category' ||
					item.month === 'hide_category' ||
					item.month === 'hide'
				) {
					pendingCatHiddenMap.set(item.category_id, true);
				} else if (
					op === 'unhide_category' ||
					item.month === 'unhide_category' ||
					item.month === 'unhide'
				) {
					pendingCatHiddenMap.set(item.category_id, false);
				} else if (
					op === 'delete_category' ||
					item.month === 'delete_category' ||
					item.month === 'delete'
				) {
					pendingCatDeletedSet.add(item.category_id);
				} else if (
					op === 'create_category' ||
					item.month === 'create_category' ||
					item.month === 'create'
				) {
					pendingCatCreatedSet.add(item.category_id);
				} else if (
					op === 'rename_master_category' ||
					item.month === 'rename_master_category' ||
					item.month === 'rename_group'
				) {
					if (item.category_name) pendingGroupRenameMap.set(item.category_id, item.category_name);
				} else if (
					op === 'hide_master_category' ||
					item.month === 'hide_master_category' ||
					item.month === 'hide_group'
				) {
					pendingGroupHiddenMap.set(item.category_id, true);
				} else if (
					op === 'unhide_master_category' ||
					item.month === 'unhide_master_category' ||
					item.month === 'unhide_group'
				) {
					pendingGroupHiddenMap.set(item.category_id, false);
				} else if (
					op === 'delete_master_category' ||
					item.month === 'delete_master_category' ||
					item.month === 'delete_group'
				) {
					pendingGroupDeletedSet.add(item.category_id);
				} else if (op === 'month_note' || item.month === 'month_note') {
					pendingMonthNoteMap.set(item.category_id, item.note ?? null);
				}
			}
		}

		return {
			pendingQueueMap,
			pendingSnoozeMap,
			pendingTargetMap,
			pendingCatNoteMap,
			pendingCatRenameMap,
			pendingCatHiddenMap,
			pendingCatDeletedSet,
			pendingCatCreatedSet,
			pendingGroupRenameMap,
			pendingGroupHiddenMap,
			pendingGroupDeletedSet,
			pendingMonthNoteMap
		};
	}

	private computeMonthlyBudgetDiffs(params: {
		mcbs: RawBridgeEntity[];
		mcbcs: RawBridgeEntity[];
		existingBudgetsMap: Map<string, MonthlyBudget>;
		pendingQueueMap: Map<string, SyncQueueItem>;
		pendingSnoozeMap: Map<string, string | null>;
		pendingTargetMap: Map<string, SyncQueueItem>;
		incomingId: string;
		source: string;
		isUndoRedo: boolean;
		mutateRecentEdits: boolean;
		ignoredCatIds?: ReadonlySet<string>;
		internalCatIds?: ReadonlySet<string>;
		untrackedBudgetedUpdates?: Map<string, number | null>;
		collidingSiblingKeys?: ReadonlySet<string>;
	}): {
		budgetsToPut: MonthlyBudget[];
		unresolvedBudgetDiffByMonth: Map<string, number>;
		confirmedMcbKeys: Set<string>;
		shieldedCellCount: number;
	} {
		const {
			mcbs,
			mcbcs,
			existingBudgetsMap,
			pendingQueueMap,
			pendingSnoozeMap,
			pendingTargetMap,
			incomingId,
			source,
			isUndoRedo,
			mutateRecentEdits,
			ignoredCatIds,
			internalCatIds,
			untrackedBudgetedUpdates,
			collidingSiblingKeys
		} = params;

		const unresolvedBudgetDiffByMonth = new Map<string, number>();
		const confirmedMcbKeys = new Set<string>();
		let shieldedCellCount = 0;

		const budgetUpdatesMap = new Map<
			string,
			{
				catId: string;
				month: string;
				budgeted?: number;
				calc?: RawBridgeEntity;
				goal_snoozed_at?: string | null;
			}
		>();

		for (const mcb of mcbs) {
			const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
			if (!id) continue;
			const parts = id.split('/');
			if (parts.length < 3) continue;
			const month = parseMonthFromId(id);
			const catId = parts[2];
			if (!month || !catId) continue;
			const key = `${catId}_${month}`;

			if (mcb.is_tombstone) {
				untrackedBudgetedUpdates?.set(key, null);
				continue;
			}
			if (ignoredCatIds?.has(catId)) {
				if (!internalCatIds?.has(catId)) {
					const untrackedVal = roundToCent((mcb.budgeted || 0) / 1000);
					untrackedBudgetedUpdates?.set(key, Math.abs(untrackedVal) > 0.005 ? untrackedVal : null);
				}
				continue;
			}

			budgetUpdatesMap.set(key, {
				catId,
				month,
				budgeted: (mcb.budgeted || 0) / 1000,
				goal_snoozed_at: normalizeSnoozedAt(mcb.goal_snoozed_at ?? mcb.goalSnoozedAt)
			});
		}

		for (const calc of mcbcs) {
			const id = calc?.id || calc?.entity_id || calc?.entityId;
			if (!id || calc.is_tombstone) continue;
			const parts = id.split('/');
			if (parts.length < 3) continue;
			const month = parseMonthFromId(id);
			const catId = parts[2];
			if (!month || !catId || ignoredCatIds?.has(catId)) continue;
			const key = `${catId}_${month}`;

			const existingUpdate = budgetUpdatesMap.get(key);
			if (existingUpdate) {
				existingUpdate.calc = calc;
			} else {
				budgetUpdatesMap.set(key, {
					catId,
					month,
					calc
				});
			}
		}

		const sortedUpdates = Array.from(budgetUpdatesMap.values()).sort((a, b) =>
			a.catId === b.catId ? a.month.localeCompare(b.month) : a.catId.localeCompare(b.catId)
		);

		const budgetsToPut: MonthlyBudget[] = [];
		let activeRolloverCatId = '';
		let catRolloverDelta = 0;

		for (const update of sortedUpdates) {
			const { catId, month, budgeted, calc, goal_snoozed_at: mcbSnoozedAt } = update;
			if (budgeted !== undefined) {
				confirmedMcbKeys.add(`${catId}_${month}`);
			}
			if (catId !== activeRolloverCatId) {
				activeRolloverCatId = catId;
				catRolloverDelta = 0;
			}

			const existing = existingBudgetsMap.get(`${catId}_${month}`);
			const pendingQueueItem = pendingQueueMap.get(`${catId}_${month}`);
			const pendingTargetItem = pendingTargetMap.get(catId);
			let recentEdit = !isUndoRedo ? this.getRecentEdit(catId, month, incomingId) : null;

			// Fresh Start / sibling-budget collision guard (Dexie v8 non-breaking 1.x safeguard):
			// Never overwrite a colliding sibling budget's [category_id+month] row with a synthetic
			// budgeted=0 from an mcbc-only calculation delta lacking an explicit mcb.budgeted.
			if (
				!existing &&
				budgeted === undefined &&
				!pendingQueueItem &&
				recentEdit === null &&
				collidingSiblingKeys?.has(`${catId}_${month}`)
			) {
				continue;
			}

			if (
				source !== 'native_write_ack' &&
				!pendingQueueItem &&
				recentEdit !== null &&
				budgeted !== undefined &&
				Math.abs(budgeted - recentEdit) <= 0.005
			) {
				if (mutateRecentEdits) {
					this.clearRecentEdit(catId, month, incomingId);
				}
				recentEdit = null;
			}

			let finalBudgeted = existing ? existing.budgeted : 0;
			if (!isUndoRedo && pendingQueueItem && pendingQueueItem.budgeted !== undefined) {
				finalBudgeted = pendingQueueItem.budgeted;
			} else if (recentEdit !== null && recentEdit !== undefined) {
				finalBudgeted = recentEdit;
			} else if (budgeted !== undefined) {
				finalBudgeted = budgeted;
			}

			const staleBudgetDiff =
				budgeted !== undefined && Math.abs(finalBudgeted - budgeted) > 0.005
					? roundToCent(finalBudgeted - budgeted)
					: 0;
			if (Math.abs(staleBudgetDiff) > 0.005) {
				shieldedCellCount++;
				unresolvedBudgetDiffByMonth.set(
					month,
					roundToCent((unresolvedBudgetDiffByMonth.get(month) || 0) + staleBudgetDiff)
				);
			}

			// Defense-in-depth: 0ms native_write_ack calcs are not yet recomputed by Ember,
			// so preserve optimistic balance & goal fields while a pending/recent edit exists.
			const preserveNativeAckCalc =
				source === 'native_write_ack' &&
				Boolean(existing) &&
				(pendingQueueItem !== undefined || recentEdit !== null);

			const hasUnverifiedCalcOnlyWhilePending =
				budgeted === undefined &&
				!isUndoRedo &&
				(pendingQueueItem !== undefined || (recentEdit !== null && source !== 'native_write_ack'));

			let cash_outflows = existing ? (existing.cash_outflows ?? null) : null;
			if (calc) {
				if (calc.cash_outflows !== undefined) {
					cash_outflows = calc.cash_outflows !== null ? calc.cash_outflows / 1000 : null;
				} else if (calc.cashOutflows !== undefined) {
					cash_outflows = calc.cashOutflows !== null ? calc.cashOutflows / 1000 : null;
				}
			}

			let credit_outflows = existing ? (existing.credit_outflows ?? null) : null;
			if (calc) {
				if (calc.credit_outflows !== undefined) {
					credit_outflows = calc.credit_outflows !== null ? calc.credit_outflows / 1000 : null;
				} else if (calc.creditOutflows !== undefined) {
					credit_outflows = calc.creditOutflows !== null ? calc.creditOutflows / 1000 : null;
				}
			}

			let activity = existing ? existing.activity : 0;
			if (calc) {
				if (calc.activity !== undefined) {
					activity = (calc.activity ?? 0) / 1000;
				} else if (
					calc.cash_outflows !== undefined ||
					calc.cashOutflows !== undefined ||
					calc.credit_outflows !== undefined ||
					calc.creditOutflows !== undefined
				) {
					activity = roundToCent((cash_outflows ?? 0) + (credit_outflows ?? 0));
				}
			}

			const totalStaleCatDelta = roundToCent(staleBudgetDiff + catRolloverDelta);
			let balance = existing ? existing.balance : 0;
			let goal_under_funded = existing ? existing.goal_under_funded : null;
			let goal_overall_left = existing ? existing.goal_overall_left : null;
			let goal_percentage_complete = existing ? existing.goal_percentage_complete : null;
			let goal_target = existing ? existing.goal_target : null;
			let goal_overall_funded = existing ? existing.goal_overall_funded : null;

			if (preserveNativeAckCalc) {
				catRolloverDelta = 0;
			} else if (Math.abs(totalStaleCatDelta) > 0.005) {
				if (calc && calc.balance !== undefined) {
					const rawBal = (calc.balance ?? 0) / 1000;
					const adjustedBal = roundToCent(rawBal + totalStaleCatDelta);
					balance = adjustedBal;
					catRolloverDelta = roundToCent(Math.max(0, adjustedBal) - Math.max(0, rawBal));
				} else {
					balance = existing ? existing.balance : finalBudgeted;
				}
				if (calc && calc.goal_target !== undefined && !pendingTargetItem) {
					goal_target = calc.goal_target !== null ? calc.goal_target / 1000 : null;
				}
				goal_under_funded = null;
				goal_overall_left = null;
				goal_percentage_complete = null;
				goal_overall_funded = null;
			} else if (hasUnverifiedCalcOnlyWhilePending) {
				catRolloverDelta = 0;
				goal_overall_left = null;
				goal_percentage_complete = null;
				goal_overall_funded = null;
			} else {
				catRolloverDelta = 0;
				if (calc && calc.balance !== undefined) {
					balance = (calc.balance ?? 0) / 1000;
				}
				if (!isUndoRedo && pendingTargetItem) {
					goal_target = null;
					goal_under_funded = null;
					goal_overall_left = null;
					goal_percentage_complete = null;
					goal_overall_funded = null;
				} else {
					if (calc && calc.goal_under_funded !== undefined) {
						goal_under_funded =
							calc.goal_under_funded !== null ? calc.goal_under_funded / 1000 : null;
					}
					if (calc && calc.goal_overall_left !== undefined) {
						goal_overall_left =
							calc.goal_overall_left !== null ? calc.goal_overall_left / 1000 : null;
					}
					if (calc && calc.goal_percentage_complete !== undefined) {
						goal_percentage_complete = calc.goal_percentage_complete;
					}
					if (calc && calc.goal_target !== undefined) {
						goal_target = calc.goal_target !== null ? calc.goal_target / 1000 : null;
					}
					if (calc && calc.goal_overall_funded !== undefined) {
						goal_overall_funded =
							calc.goal_overall_funded !== null ? calc.goal_overall_funded / 1000 : null;
					}
				}
			}

			let goal_snoozed_at =
				mcbSnoozedAt !== undefined
					? mcbSnoozedAt
					: calc && calc.goal_snoozed_at !== undefined
						? normalizeSnoozedAt(calc.goal_snoozed_at)
						: calc && calc.goalSnoozedAt !== undefined
							? normalizeSnoozedAt(calc.goalSnoozedAt)
							: existing
								? existing.goal_snoozed_at
								: null;

			const pendingSnooze = pendingSnoozeMap.get(`${catId}_${month}`);
			if (!isUndoRedo && pendingSnooze !== undefined) {
				goal_snoozed_at = pendingSnooze;
			}

			const cashOutflowsNorm = cash_outflows ?? null;
			const creditOutflowsNorm = credit_outflows ?? null;
			const goalUnderFundedNorm = goal_under_funded ?? null;
			const goalOverallLeftNorm = goal_overall_left ?? null;
			const goalPctNorm = goal_percentage_complete ?? null;
			const goalTargetNorm = goal_target ?? null;
			const goalOverallFundedNorm = goal_overall_funded ?? null;
			const goalSnoozedNorm = goal_snoozed_at ?? null;
			const canNormalizeOutflows =
				!existing ||
				existing.cash_outflows != null ||
				existing.credit_outflows != null ||
				(cashOutflowsNorm == null && creditOutflowsNorm == null);

			const isDifferent =
				!existing ||
				existing.budget_id !== incomingId ||
				(existing.budgeted ?? 0) !== finalBudgeted ||
				(existing.activity ?? 0) !== activity ||
				(existing.balance ?? 0) !== balance ||
				!optNumEqual(existing.goal_under_funded, goalUnderFundedNorm) ||
				!optNumEqual(existing.goal_overall_left, goalOverallLeftNorm) ||
				!optNumEqual(existing.goal_percentage_complete, goalPctNorm) ||
				!optNumEqual(existing.goal_target, goalTargetNorm) ||
				!optNumEqual(existing.goal_overall_funded, goalOverallFundedNorm) ||
				(existing.goal_snoozed_at ?? null) !== goalSnoozedNorm ||
				(canNormalizeOutflows
					? !optNumEqual(existing.cash_outflows, cashOutflowsNorm) ||
						!optNumEqual(existing.credit_outflows, creditOutflowsNorm)
					: (existing.cash_outflows ?? null) !== cashOutflowsNorm ||
						(existing.credit_outflows ?? null) !== creditOutflowsNorm);

			if (isDifferent) {
				budgetsToPut.push({
					category_id: catId,
					budget_id: incomingId,
					month,
					budgeted: finalBudgeted,
					activity,
					balance,
					goal_under_funded: goalUnderFundedNorm,
					goal_overall_left: goalOverallLeftNorm,
					goal_percentage_complete: goalPctNorm,
					goal_target: goalTargetNorm,
					goal_overall_funded: goalOverallFundedNorm,
					goal_snoozed_at: goalSnoozedNorm,
					cash_outflows: cashOutflowsNorm,
					credit_outflows: creditOutflowsNorm
				});
			}
		}

		return {
			budgetsToPut,
			unresolvedBudgetDiffByMonth,
			confirmedMcbKeys,
			shieldedCellCount
		};
	}

	// ─── Data ingestion from intercepted /api/v1/catalog responses ────────────

	private ingestCatalogData(payload: RawBridgeEntity): Promise<void> {
		const queuedAt = performance.now();
		const run = this.ingestChain.then(() => this.ingestCatalogDataImpl(payload, queuedAt));
		this.ingestChain = run.catch(() => {});
		return run;
	}

	private async ingestCatalogDataImpl(payload: RawBridgeEntity, queuedAt = performance.now()) {
		const ingestStart = performance.now();
		const queueWaitMs = Math.max(0, ingestStart - queuedAt);
		if (payload?.source === 'xhr_request_intercept') {
			log.debug('ingest.skip_xhr_request_intercept');
			return;
		}

		const isBackfillChunk = Boolean(payload?.isBackfillChunk);
		if (
			isBackfillChunk &&
			(budgetRepository.syncQueue ?? []).some(
				(item) => item.status === 'pending' || item.status === 'syncing'
			)
		) {
			await new Promise((resolve) => setTimeout(resolve, 40));
		}

		const incomingCheckId = payload?.budgetVersionId || payload?.budgetId;
		const isSameBudget = !incomingCheckId || incomingCheckId === this.activeBudgetId;
		if (
			payload?.source === 'ember_memory_ingest' &&
			this.hasIngestedRealData &&
			this.isInitialBackfillComplete &&
			isSameBudget
		) {
			log.debug('ingest.skip_post_hydration_ember_memory');
			return;
		}

		const {
			masterCategories = [],
			subcategories = [],
			mcbs = [],
			mcbcs = [],
			monthlyBudgets = [],
			monthlyBudgetCalculations = [],
			transactions = [],
			subtransactions = [],
			payees = [],
			accounts = [],
			budgetVersionId = '',
			budgetId = '',
			activeUserId = '',
			serverKnowledge = 0,
			deviceKnowledge = undefined,
			syncType = 'delta',
			source = '',
			scheduledTransactions = [],
			scheduledSubtransactions = []
		} = payload;

		log.debug('ingest.start', {
			syncType,
			masterCategories: masterCategories.length,
			subcategories: subcategories.length,
			mcbs: mcbs.length,
			mcbcs: mcbcs.length,
			monthlyBudgets: monthlyBudgets.length,
			monthlyBudgetCalculations: monthlyBudgetCalculations.length,
			transactions: transactions.length,
			subtransactions: subtransactions.length,
			serverKnowledge,
			deviceKnowledge
		});

		// Detect budget switch using budgetVersionId — it is consistent across both the XHR intercept
		// path (where budgetId carries the budget FAMILY UUID) and the Ember memory scrape path
		// (where both fields use the budget VERSION UUID). Comparing with budgetId alone caused a
		// false "budget switch" on every page load, wiping the DB unnecessarily.
		const validBudgetVersionId = isValidBudgetUuid(budgetVersionId) ? budgetVersionId.trim() : '';
		const validBudgetId = isValidBudgetUuid(budgetId) ? budgetId.trim() : '';
		const incomingId = validBudgetVersionId || validBudgetId || this._activeBudgetId;
		if (!incomingId || !STRICT_UUID_RE.test(incomingId)) {
			log.warn('ingest.invalid_budget_id');
			return;
		}
		const pendingSwitch = this.activeSwitchPromise;
		if (incomingId && pendingSwitch && pendingSwitch.budgetId === incomingId) {
			await pendingSwitch.promise;
		}
		const isBudgetSwitch = !!(
			this._activeBudgetId &&
			incomingId &&
			this._activeBudgetId !== incomingId
		);

		log.debug('ingest.switch_check', {
			isBudgetSwitch,
			hasIngestedRealData: this.hasIngestedRealData
		});

		if (isBudgetSwitch) {
			await this.switchActiveBudget(incomingId, {
				requestFreshData: false,
				setLoadingStatus: false
			});
		}

		// Update session state — prefer budgetVersionId as the canonical stored ID so it always
		// matches what extractBudgetVersionFromPage() returns (the URL/version UUID).
		const idToStore = validBudgetVersionId || validBudgetId;
		if (idToStore) {
			if (this._activeBudgetId !== idToStore) {
				this._activeBudgetId = idToStore;
			}
			this.saveSessionState(idToStore);
		}
		if (validBudgetVersionId) this.activeBudgetVersionId = validBudgetVersionId;
		if (activeUserId) this.activeUserId = activeUserId;
		if (
			payload.scheduledTransactions !== undefined &&
			(Boolean(payload.isFullScheduledSnapshot) ||
				syncType !== 'delta' ||
				scheduledTransactions.length > 0)
		) {
			this.scheduledTransactions = scheduledTransactions;
		}

		const hasRealCatalogData =
			mcbs.length > 0 || mcbcs.length > 0 || masterCategories.length > 0 || serverKnowledge > 0;
		if (syncType === 'backfill' && !isBackfillChunk && hasRealCatalogData) {
			this.isInitialBackfillComplete = true;
			this.saveSessionState(idToStore || incomingId);
		}

		const isFullScheduledSnapshot = Boolean(payload.isFullScheduledSnapshot);
		const hasEntities =
			masterCategories.length > 0 ||
			subcategories.length > 0 ||
			mcbs.length > 0 ||
			mcbcs.length > 0 ||
			monthlyBudgets.length > 0 ||
			monthlyBudgetCalculations.length > 0 ||
			transactions.length > 0 ||
			subtransactions.length > 0 ||
			payees.length > 0 ||
			accounts.length > 0 ||
			scheduledTransactions.length > 0 ||
			scheduledSubtransactions.length > 0 ||
			isFullScheduledSnapshot;

		if (!hasEntities) {
			if (!isBackfillChunk) {
				const flushedScopes = this.consumeMergedBackfillScopes(incomingId);
				if (flushedScopes && typeof window !== 'undefined') {
					window.dispatchEvent(
						new CustomEvent('ynab-db-mutated', {
							detail: {
								scopes: flushedScopes,
								immediate: false
							}
						})
					);
				}
				await this.persistBackfillWatermarkIfReady(
					incomingId,
					syncType,
					payload.backfillWatermarkMeta
				);
			}
			log.debug('ingest.skip_empty_entities');
			return;
		}

		// ── On first real ingest, purge standalone mock data if present ──────
		const hasCategoryDefinitions = masterCategories.length > 0 || subcategories.length > 0;
		if (!this.hasIngestedRealData && hasCategoryDefinitions) {
			this.hasIngestedRealData = true;
			this.saveSessionState(incomingId);
			// Clean up any standalone mock records without touching real partitioned budget data
			this.clearPromise = (async () => {
				try {
					await db.transaction(
						'rw',
						[db.category_groups, db.categories, db.monthly_budgets, db.monthly_metadata],
						async () => {
							await db.category_groups.where('budget_id').equals('mock-ynab-budget-id').delete();
							await db.categories.where('budget_id').equals('mock-ynab-budget-id').delete();
							await db.monthly_budgets
								.where('[budget_id+month]')
								.between(['mock-ynab-budget-id', ''], ['mock-ynab-budget-id', '~'], true, true)
								.delete();
							await db.monthly_metadata
								.where('[budget_id+month]')
								.between(['mock-ynab-budget-id', ''], ['mock-ynab-budget-id', '~'], true, true)
								.delete();
						}
					);
				} catch (err) {
					// Ignore if mock records don't exist
				} finally {
					this.clearPromise = null;
				}
			})();
		}

		// Await clearPromise if one is active
		if (this.clearPromise) {
			await this.clearPromise;
		}

		// Update payees & accounts before opening any write lock so transaction diffing
		// and scheduled transaction mapping share consistent lookup maps.
		let payeesChanged = false;
		for (const p of payees) {
			if (p && p.id) {
				if (p.is_tombstone) {
					if (this.payees[p.id]) {
						delete this.payees[p.id];
						payeesChanged = true;
					}
				} else {
					const pName = p.name || p.payee_name || p.payeeName || '';
					if (pName && this.payees[p.id] !== pName) {
						this.payees[p.id] = pName;
						payeesChanged = true;
					}
				}
			}
		}
		if (payeesChanged) {
			this.payeesVersion++;
			this.saveSessionState(incomingId);
		}

		const payeeMap = new Map<string, string>(Object.entries(this.payees));
		for (const p of payees) {
			if (p && p.id && !p.is_tombstone) {
				const pName = p.name || p.payee_name || p.payeeName || '';
				if (pName) payeeMap.set(p.id, pName);
			}
		}

		let accountsChanged = false;
		for (const a of accounts) {
			if (a && a.id) {
				if (a.is_tombstone) {
					if (this.accounts[a.id]) {
						delete this.accounts[a.id];
						delete this.accountMeta[a.id];
						accountsChanged = true;
					}
				} else {
					const nameVal = a.account_name || a.accountName || a.name || 'Unnamed Account';
					const onBudgetVal =
						a.on_budget !== undefined
							? !!a.on_budget
							: a.onBudget !== undefined
								? !!a.onBudget
								: true;
					const closedVal =
						a.closed !== undefined ? !!a.closed : a.is_closed !== undefined ? !!a.is_closed : false;
					const typeVal = a.type || a.account_type || '';

					const existingMeta = this.accountMeta[a.id];
					const metaChanged =
						!existingMeta ||
						existingMeta.onBudget !== onBudgetVal ||
						existingMeta.closed !== closedVal ||
						existingMeta.type !== typeVal;

					if (this.accounts[a.id] !== nameVal || metaChanged) {
						this.accounts[a.id] = nameVal;
						this.accountMeta[a.id] = {
							onBudget: onBudgetVal,
							closed: closedVal,
							type: typeVal
						};
						accountsChanged = true;
					}
				}
			}
		}
		if (accountsChanged) {
			this.accountsVersion++;
			this.saveSessionState(incomingId);
		}
		const accountMap = new Map<string, string>(Object.entries(this.accounts));

		const isDelta = syncType === 'delta' || syncType === 'soc_reconcile';
		const isPureDelta = syncType === 'delta';
		const isUndoRedoSource = source === 'undo' || source === 'redo';

		let isStaleDeviceKnowledge = false;
		if (
			incomingId &&
			typeof deviceKnowledge === 'number' &&
			Number.isFinite(deviceKnowledge) &&
			deviceKnowledge > 0
		) {
			const prevMaxDk = this.maxDeviceKnowledgeByBudget.get(incomingId) ?? 0;
			if (
				source !== 'native_write_ack' &&
				!isUndoRedoSource &&
				isDelta &&
				deviceKnowledge < prevMaxDk
			) {
				isStaleDeviceKnowledge = true;
				telemetryService.record({
					world: 'content',
					kind: 'event',
					scope: 'emberSync',
					name: 'sync.shield_stale_dk',
					meta: {
						source: String(source || 'unknown'),
						syncType: String(syncType),
						dkDiff: prevMaxDk - deviceKnowledge
					}
				});
				log.debug('ingest.stale_device_knowledge_skipped', {
					deviceKnowledge,
					prevMaxDk,
					source
				});
			} else if (isUndoRedoSource || deviceKnowledge > prevMaxDk) {
				this.maxDeviceKnowledgeByBudget.set(
					incomingId,
					isUndoRedoSource ? deviceKnowledge : Math.max(prevMaxDk, deviceKnowledge)
				);
			}
		}

		const shouldPreReadSyncQueue =
			!isUndoRedoSource &&
			(masterCategories.length > 0 ||
				subcategories.length > 0 ||
				(!isStaleDeviceKnowledge &&
					(mcbs.length > 0 ||
						mcbcs.length > 0 ||
						monthlyBudgets.length > 0 ||
						monthlyBudgetCalculations.length > 0)));
		const shouldPreDiffLargeBudgets =
			!isUndoRedoSource && !isStaleDeviceKnowledge && mcbs.length + mcbcs.length > 50;

		// Batch all pre-transaction read-only diff lookups into one 'r' transaction outside the write lock
		// using bounded date/month ranges for large SOC chunks and bulkGet for small deltas.
		const incomingTxIds = Array.from(
			new Set(transactions.map((t: RawBridgeEntity) => t?.id).filter(Boolean) as string[])
		);
		const incomingSubTxIds = Array.from(
			new Set(subtransactions.map((st: RawBridgeEntity) => st?.id).filter(Boolean) as string[])
		);
		const hasSchedPayload =
			scheduledTransactions.length > 0 ||
			scheduledSubtransactions.length > 0 ||
			isFullScheduledSnapshot;
		const shouldScanAllSchedTxs =
			(!isDelta && scheduledTransactions.length > 0) || isFullScheduledSnapshot;
		const incomingSchedIdsForLookup =
			!shouldScanAllSchedTxs && scheduledTransactions.length > 0
				? Array.from(
						new Set(
							scheduledTransactions.map((t: RawBridgeEntity) => t?.id).filter(Boolean) as string[]
						)
					)
				: [];
		const shouldScanAllSchedSubTxs =
			(!isDelta && scheduledSubtransactions.length > 0) || isFullScheduledSnapshot;
		const incomingSchedSubIdsForLookup =
			!shouldScanAllSchedSubTxs && scheduledSubtransactions.length > 0
				? Array.from(
						new Set(
							scheduledSubtransactions
								.map((st: RawBridgeEntity) => st?.id)
								.filter(Boolean) as string[]
						)
					)
				: [];

		const preReadTables: Table<unknown, unknown>[] = [];
		const addPreReadTable = (t: Table<unknown, unknown>) => {
			if (!preReadTables.includes(t)) preReadTables.push(t);
		};
		if (incomingTxIds.length > 0) addPreReadTable(db.transactions);
		if (incomingSubTxIds.length > 0) addPreReadTable(db.subtransactions);
		if (hasSchedPayload && (shouldScanAllSchedTxs || incomingSchedIdsForLookup.length > 0)) {
			addPreReadTable(db.scheduled_transactions);
		}
		if (hasSchedPayload && (shouldScanAllSchedSubTxs || incomingSchedSubIdsForLookup.length > 0)) {
			addPreReadTable(db.scheduled_subtransactions);
		}
		if (shouldPreReadSyncQueue) addPreReadTable(db.sync_queue);
		if (shouldPreDiffLargeBudgets) addPreReadTable(db.monthly_budgets);

		const existingTxsMap = new Map<string, Transaction>();
		const existingSubTxsMap = new Map<string, Subtransaction>();
		const existingSchedTxsMap = new Map<string, Transaction>();
		const existingSchedSubTxsMap = new Map<string, Subtransaction>();
		let preReadSyncQueue: SyncQueueItem[] = [];
		const preReadExistingBudgetsMap = new Map<string, MonthlyBudget>();
		const collidingSiblingBudgetKeys = new Set<string>();
		const siblingBudgetIdsDetected = new Set<string>();

		if (preReadTables.length > 0) {
			await db.transaction('r', preReadTables, async () => {
				const reads: Promise<void>[] = [];
				if (incomingTxIds.length > 0 && incomingTxIds.length <= 3500) {
					reads.push(
						(async () => {
							for (let i = 0; i < incomingTxIds.length; i += 1000) {
								const rows = await db.transactions.bulkGet(incomingTxIds.slice(i, i + 1000));
								for (const et of rows) {
									if (et && (!et.budget_id || et.budget_id === incomingId)) {
										existingTxsMap.set(et.id, et);
									}
								}
							}
						})()
					);
				} else if (incomingTxIds.length > 3500) {
					reads.push(
						db.transactions
							.where('[budget_id+date]')
							.between([incomingId, ''], [incomingId, '~'], true, true)
							.toArray()
							.then((rows) => {
								for (const et of rows) {
									existingTxsMap.set(et.id, et);
								}
							})
					);
				}

				if (incomingSubTxIds.length > 0 && incomingSubTxIds.length <= 3500) {
					reads.push(
						(async () => {
							for (let i = 0; i < incomingSubTxIds.length; i += 1000) {
								const rows = await db.subtransactions.bulkGet(incomingSubTxIds.slice(i, i + 1000));
								for (const est of rows) {
									if (est && (!est.budget_id || est.budget_id === incomingId)) {
										existingSubTxsMap.set(est.id, est);
									}
								}
							}
						})()
					);
				} else if (incomingSubTxIds.length > 3500) {
					reads.push(
						db.subtransactions
							.where('budget_id')
							.equals(incomingId)
							.toArray()
							.then((rows) => {
								for (const est of rows) {
									existingSubTxsMap.set(est.id, est);
								}
							})
					);
				}

				if (shouldScanAllSchedTxs) {
					reads.push(
						db.scheduled_transactions
							.where('budget_id')
							.equals(incomingId)
							.toArray()
							.then((rows) => {
								for (const est of rows) {
									existingSchedTxsMap.set(est.id, est);
								}
							})
					);
				} else if (incomingSchedIdsForLookup.length > 0) {
					reads.push(
						(async () => {
							for (let i = 0; i < incomingSchedIdsForLookup.length; i += 500) {
								const chunk = incomingSchedIdsForLookup.slice(i, i + 500);
								const rows = await db.scheduled_transactions.bulkGet(chunk);
								for (const est of rows) {
									if (est && (!est.budget_id || est.budget_id === incomingId)) {
										existingSchedTxsMap.set(est.id, est);
									}
								}
							}
						})()
					);
				}

				if (shouldScanAllSchedSubTxs) {
					reads.push(
						db.scheduled_subtransactions
							.where('budget_id')
							.equals(incomingId)
							.toArray()
							.then((rows) => {
								for (const esst of rows) {
									existingSchedSubTxsMap.set(esst.id, esst);
								}
							})
					);
				} else if (incomingSchedSubIdsForLookup.length > 0) {
					reads.push(
						(async () => {
							for (let i = 0; i < incomingSchedSubIdsForLookup.length; i += 500) {
								const chunk = incomingSchedSubIdsForLookup.slice(i, i + 500);
								const rows = await db.scheduled_subtransactions.bulkGet(chunk);
								for (const esst of rows) {
									if (esst && (!esst.budget_id || esst.budget_id === incomingId)) {
										existingSchedSubTxsMap.set(esst.id, esst);
									}
								}
							}
						})()
					);
				}

				if (shouldPreReadSyncQueue) {
					const readQueuePromise =
						incomingId && typeof db.sync_queue.where === 'function'
							? db.sync_queue.where('budget_id').equals(incomingId).toArray()
							: db.sync_queue.toArray();
					reads.push(
						readQueuePromise.then((rows) => {
							preReadSyncQueue = rows;
						})
					);
				}

				if (shouldPreDiffLargeBudgets) {
					reads.push(
						(async () => {
							let minMonth = '';
							let maxMonth = '';
							const uniqueKeys = new Map<string, [string, string]>();
							const collectBudgetKey = (item: RawBridgeEntity) => {
								const id = item?.id || item?.entity_id || item?.entityId;
								if (!id || item.is_tombstone) return;
								const parts = id.split('/');
								if (parts.length < 3) return;
								const m = parseMonthFromId(id);
								if (!m) return;
								uniqueKeys.set(`${parts[2]}_${m}`, [parts[2], m]);
								if (!minMonth || m < minMonth) minMonth = m;
								if (!maxMonth || m > maxMonth) maxMonth = m;
							};
							for (const mcb of mcbs) collectBudgetKey(mcb);
							for (const calc of mcbcs) collectBudgetKey(calc);

							if (source === 'ember_soc_reconcile' && incomingId && minMonth && maxMonth) {
								const rows = await db.monthly_budgets
									.where('[budget_id+month]')
									.between([incomingId, minMonth], [incomingId, maxMonth], true, true)
									.toArray();
								for (const eb of rows) {
									preReadExistingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
								}
								// Probe a bounded sample (or missing keys) via bulkGet so Fresh Start sibling budgets
								// sharing identical category UUIDs still trigger sibling collision detection on SOC reconcile.
								if (uniqueKeys.size > 0) {
									const missingKeys: [string, string][] = [];
									for (const [kStr, kPair] of uniqueKeys.entries()) {
										if (!preReadExistingBudgetsMap.has(kStr)) {
											missingKeys.push(kPair);
											if (missingKeys.length >= 250) break;
										}
									}
									if (missingKeys.length > 0) {
										const probed = await db.monthly_budgets.bulkGet(missingKeys);
										for (const eb of probed) {
											if (eb && eb.budget_id && eb.budget_id !== incomingId) {
												collidingSiblingBudgetKeys.add(`${eb.category_id}_${eb.month}`);
												siblingBudgetIdsDetected.add(eb.budget_id);
											}
										}
									}
								}
							} else if (uniqueKeys.size > 0) {
								const keyArr = Array.from(uniqueKeys.values());
								for (let i = 0; i < keyArr.length; i += 1000) {
									const rows = await db.monthly_budgets.bulkGet(keyArr.slice(i, i + 1000));
									for (const eb of rows) {
										if (!eb) continue;
										if (!eb.budget_id || eb.budget_id === incomingId) {
											preReadExistingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
										} else {
											collidingSiblingBudgetKeys.add(`${eb.category_id}_${eb.month}`);
											siblingBudgetIdsDetected.add(eb.budget_id);
										}
									}
								}
							}
						})()
					);
				}

				await Promise.all(reads);
			});
		}

		const txsToPut: Transaction[] = [];
		const txsToDelete: string[] = [];
		for (const t of transactions) {
			if (!t?.id) continue;
			const isPending = t.source === 'Pending';
			if (t.is_tombstone || isPending) {
				if (existingTxsMap.has(t.id)) {
					txsToDelete.push(t.id);
				}
				continue;
			}

			const existing = existingTxsMap.get(t.id) || null;

			let category_id = t.entities_subcategory_id;
			if (category_id === undefined && existing) {
				category_id = existing.category_id;
			}

			let date = t.date;
			if (date === undefined && existing) {
				date = existing.date;
			}

			const amount = t.amount !== undefined ? t.amount / 1000 : existing ? existing.amount : 0;

			const payee_id =
				t.entities_payee_id !== undefined
					? t.entities_payee_id
					: existing
						? existing.payee_id
						: null;

			let payeeName = '';
			if (payee_id) {
				payeeName = payeeMap.get(payee_id) || this.payees[payee_id] || '';
			}
			if (!payeeName) {
				payeeName = t.imported_payee || '';
			}
			if (!payeeName && t.transfer_account_id) {
				const accName = accountMap.get(t.transfer_account_id);
				payeeName = accName ? `Transfer: ${accName}` : 'Transfer';
			}
			if (!payeeName && existing && existing.payee && existing.payee !== 'Transaction') {
				payeeName = existing.payee;
			}
			if (!payeeName) {
				payeeName = 'Transaction';
			}
			payeeName = cleanPayeeName(payeeName);

			const memo = t.memo !== undefined ? t.memo : existing ? existing.memo : '';
			const transfer_account_id =
				t.transfer_account_id !== undefined
					? t.transfer_account_id
					: existing
						? existing.transfer_account_id
						: null;
			const account_id =
				t.entities_account_id !== undefined
					? t.entities_account_id
					: existing
						? existing.account_id
						: null;
			const matched_transaction_id =
				t.matched_transaction_id !== undefined
					? t.matched_transaction_id
					: existing
						? existing.matched_transaction_id
						: null;
			const sourceVal = t.source !== undefined ? t.source : existing ? existing.source : null;
			const ynab_id = t.ynab_id !== undefined ? t.ynab_id : existing ? existing.ynab_id : null;

			const isTxDifferent =
				!existing ||
				existing.budget_id !== incomingId ||
				existing.category_id !== category_id ||
				existing.date !== date ||
				existing.amount !== amount ||
				existing.payee !== payeeName ||
				existing.payee_id !== payee_id ||
				existing.memo !== memo ||
				existing.transfer_account_id !== transfer_account_id ||
				existing.deleted !== false ||
				existing.account_id !== account_id ||
				existing.is_pending !== isPending ||
				existing.matched_transaction_id !== matched_transaction_id ||
				existing.source !== sourceVal ||
				existing.ynab_id !== ynab_id;

			if (isTxDifferent) {
				txsToPut.push({
					id: t.id,
					budget_id: incomingId,
					category_id,
					date,
					amount,
					payee: payeeName,
					payee_id,
					memo,
					transfer_account_id,
					deleted: false,
					account_id,
					is_pending: isPending,
					matched_transaction_id,
					source: sourceVal,
					ynab_id
				});
			}
		}

		const subTxsToPut: Subtransaction[] = [];
		const subTxsToDelete: string[] = [];
		for (const st of subtransactions) {
			if (!st?.id) continue;
			if (st.is_tombstone) {
				if (existingSubTxsMap.has(st.id)) {
					subTxsToDelete.push(st.id);
				}
				continue;
			}

			const existing = existingSubTxsMap.get(st.id) || null;
			const txId =
				st.entities_transaction_id !== undefined
					? st.entities_transaction_id
					: st.transaction_id !== undefined
						? st.transaction_id
						: existing
							? existing.transaction_id
							: '';
			const catId =
				st.entities_subcategory_id !== undefined
					? st.entities_subcategory_id
					: st.category_id !== undefined
						? st.category_id
						: existing
							? existing.category_id
							: null;
			const subAmount = st.amount !== undefined ? st.amount / 1000 : existing ? existing.amount : 0;
			const subMemo = st.memo !== undefined ? st.memo : existing ? existing.memo : '';

			const isSubTxDifferent =
				!existing ||
				existing.budget_id !== incomingId ||
				existing.transaction_id !== txId ||
				existing.category_id !== catId ||
				existing.amount !== subAmount ||
				existing.memo !== subMemo ||
				existing.deleted !== false;

			if (isSubTxDifferent) {
				subTxsToPut.push({
					id: st.id,
					budget_id: incomingId,
					transaction_id: txId,
					category_id: catId,
					amount: subAmount,
					memo: subMemo,
					deleted: false
				});
			}
		}

		const isFullSnapshot =
			((!isDelta && (syncType === 'bootstrap' || syncType === 'backfill')) ||
				source === 'ember_memory_ingest' ||
				Boolean(payload.isCategorySnapshot)) &&
			masterCategories.length > 0 &&
			subcategories.length > 0;
		const shouldPruneOrphans =
			isFullSnapshot &&
			(isBudgetSwitch || (Boolean(incomingId) && this.pendingOrphanPruneBudgetId === incomingId));
		let hasDBChanges = false;
		const changedScopes = {
			categories: false,
			groups: false,
			budgets: false,
			metadata: false,
			transactions: false,
			scheduled: false
		};
		let clearedUndoQueueItems = false;

		// Diff scheduled transactions & subtransactions using pre-loaded maps
		// so unchanged snapshots (e.g. ACTIVATED) skip write locks and redundant puts entirely.
		const schedTxsToPut: Transaction[] = [];
		const schedTxsToDelete: string[] = [];
		const schedSubTxsToPut: Array<Subtransaction & { date?: string }> = [];
		const schedSubTxsToDelete: string[] = [];
		const convertedSchedTxIds: string[] = [];

		if (hasSchedPayload) {
			const arraysEqual = (a?: string[], b?: string[]): boolean => {
				const arrA = a || [];
				const arrB = b || [];
				if (arrA.length !== arrB.length) return false;
				for (let i = 0; i < arrA.length; i++) {
					if (arrA[i] !== arrB[i]) return false;
				}
				return true;
			};

			const schedTxMap = new Map<string, Transaction>();
			const incomingSchedTxIds = new Set<string>();
			const schedTxsToDeleteSet = new Set<string>();
			const now = new Date();
			const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
			const normalizeDateStr = (val: unknown): string | undefined => {
				if (typeof val === 'string') {
					const trimmed = val.trim();
					return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : undefined;
				}
				return undefined;
			};

			for (const t of scheduledTransactions) {
				if (!t?.id) continue;
				if (t.is_tombstone) {
					if (existingSchedTxsMap.has(t.id) && !schedTxsToDeleteSet.has(t.id)) {
						schedTxsToDeleteSet.add(t.id);
						schedTxsToDelete.push(t.id);
					}
					continue;
				}

				const existing = existingSchedTxsMap.get(t.id) || null;
				const rawCategoryId =
					t.entities_subcategory_id !== undefined
						? t.entities_subcategory_id
						: t.sub_category_id !== undefined
							? t.sub_category_id
							: t.category_id;
				const categoryId =
					rawCategoryId !== undefined ? rawCategoryId : (existing?.category_id ?? null);
				const frequency =
					t.frequency !== undefined ? t.frequency || null : existing ? existing.frequency : null;
				const isSingleInstance = !frequency || frequency === 'Never' || frequency === 'Once';

				let parsedUpcoming: string[] = [];
				if (Array.isArray(t.upcoming_instances)) {
					parsedUpcoming = t.upcoming_instances
						.map((d: unknown) => normalizeDateStr(d))
						.filter(Boolean) as string[];
				} else if (typeof t.upcoming_instances === 'string') {
					const cleaned = t.upcoming_instances.replace(/^{|}$/g, '');
					parsedUpcoming = cleaned
						? (cleaned
								.split(',')
								.map((s: string) => normalizeDateStr(s))
								.filter(Boolean) as string[])
						: [];
				}
				if (parsedUpcoming.length === 0 && existing?.upcoming_instances?.length) {
					parsedUpcoming = [...existing.upcoming_instances];
				}

				const rawStartOrDate = normalizeDateStr(t.date);
				const explicitNextDate = normalizeDateStr(t.date_next);
				const rawDate = rawStartOrDate ?? explicitNextDate ?? normalizeDateStr(existing?.date);

				if (!isSingleInstance) {
					const minAllowedDate =
						explicitNextDate && explicitNextDate >= todayStr
							? explicitNextDate
							: rawStartOrDate && rawStartOrDate >= todayStr
								? rawStartOrDate
								: todayStr;
					parsedUpcoming = parsedUpcoming.filter((d: string) => d >= minAllowedDate);
				} else if (rawDate) {
					parsedUpcoming = parsedUpcoming.filter((d: string) => d >= rawDate);
				}

				let date: string | undefined;
				if (isSingleInstance) {
					date =
						rawStartOrDate ??
						explicitNextDate ??
						parsedUpcoming[0] ??
						normalizeDateStr(existing?.date);
				} else {
					if (explicitNextDate && explicitNextDate >= todayStr) {
						date = explicitNextDate;
					} else if (rawStartOrDate && rawStartOrDate >= todayStr) {
						date = rawStartOrDate;
					} else if (parsedUpcoming.length > 0) {
						date = parsedUpcoming[0];
					} else if (rawDate && frequency) {
						let cur = rawDate;
						let safety = 0;
						while (cur < todayStr && safety < 500) {
							const next = getNextOccurrence(cur, frequency, rawDate);
							if (!next || next <= cur) break;
							cur = next;
							safety++;
						}
						date = cur;
					} else {
						date = rawDate;
					}
				}
				const amount = t.amount !== undefined ? t.amount / 1000 : existing ? existing.amount : 0;

				const rawPayeeId = t.entities_payee_id !== undefined ? t.entities_payee_id : t.payee_id;
				let payeeName = '';
				if (rawPayeeId) {
					payeeName = payeeMap.get(rawPayeeId) || this.payees[rawPayeeId] || '';
				}
				if (!payeeName && t.transfer_account_id) {
					const accName = accountMap.get(t.transfer_account_id);
					payeeName = accName ? `Transfer: ${accName}` : 'Transfer';
				}
				if (!payeeName && existing?.payee && existing.payee !== 'Scheduled Transaction') {
					payeeName = existing.payee;
				}
				if (!payeeName) {
					payeeName = 'Scheduled Transaction';
				}

				const rawAccountId =
					t.entities_account_id !== undefined ? t.entities_account_id : t.account_id;

				const item: Transaction = {
					id: t.id,
					budget_id: incomingId,
					category_id: categoryId,
					date: date || '',
					amount,
					payee: payeeName,
					memo: t.memo !== undefined ? t.memo || '' : existing ? existing.memo : '',
					deleted: false,
					account_id:
						rawAccountId !== undefined
							? rawAccountId || null
							: existing
								? existing.account_id
								: null,
					frequency,
					upcoming_instances: isSingleInstance && date ? [date] : parsedUpcoming
				};
				schedTxMap.set(t.id, item);
				incomingSchedTxIds.add(t.id);

				const isSchedTxDifferent =
					!existing ||
					existing.budget_id !== item.budget_id ||
					existing.category_id !== item.category_id ||
					existing.date !== item.date ||
					existing.amount !== item.amount ||
					existing.payee !== item.payee ||
					existing.memo !== item.memo ||
					existing.deleted !== item.deleted ||
					existing.account_id !== item.account_id ||
					existing.frequency !== item.frequency ||
					!arraysEqual(existing.upcoming_instances, item.upcoming_instances);

				if (isSchedTxDifferent) {
					schedTxsToPut.push(item);
				}
			}

			if (shouldScanAllSchedTxs) {
				for (const id of existingSchedTxsMap.keys()) {
					if (!incomingSchedTxIds.has(id) && !schedTxsToDeleteSet.has(id)) {
						schedTxsToDeleteSet.add(id);
						schedTxsToDelete.push(id);
					}
				}
			}

			// Pre-check converted scheduled IDs against db.transactions outside the 'rw' transaction
			// only for rows being inserted/updated so unchanged snapshots do zero IDB work.
			if (schedTxsToPut.length > 0) {
				const schedPutIds = schedTxsToPut.map((t) => t.id);
				for (let i = 0; i < schedPutIds.length; i += 500) {
					const chunk = schedPutIds.slice(i, i + 500);
					const foundKeys = (await db.transactions
						.where('id')
						.anyOf(chunk)
						.primaryKeys()) as string[];
					if (foundKeys.length > 0) {
						convertedSchedTxIds.push(...foundKeys);
					}
				}
			}

			// Load any missing parent scheduled transactions referenced by delta subtransactions
			if (!shouldScanAllSchedTxs && scheduledSubtransactions.length > 0) {
				const missingParentIds = new Set<string>();
				for (const st of scheduledSubtransactions) {
					if (!st?.id || st.is_tombstone) continue;
					const existingSub = existingSchedSubTxsMap.get(st.id);
					const pId =
						st.entities_scheduled_transaction_id ||
						st.entities_transaction_id ||
						st.scheduled_transaction_id ||
						st.transaction_id ||
						existingSub?.transaction_id;
					if (pId && !schedTxMap.has(pId) && !existingSchedTxsMap.has(pId)) {
						missingParentIds.add(pId);
					}
				}
				if (missingParentIds.size > 0) {
					const missingArr = Array.from(missingParentIds);
					const parents = await db.scheduled_transactions.where('id').anyOf(missingArr).toArray();
					for (const p of parents) {
						if (!p.budget_id || p.budget_id === incomingId) {
							existingSchedTxsMap.set(p.id, p);
						}
					}
				}
			}

			const incomingSchedSubTxIds = new Set<string>();
			const schedSubTxsToDeleteSet = new Set<string>();

			for (const st of scheduledSubtransactions) {
				if (!st?.id) continue;
				if (st.is_tombstone) {
					if (existingSchedSubTxsMap.has(st.id) && !schedSubTxsToDeleteSet.has(st.id)) {
						schedSubTxsToDeleteSet.add(st.id);
						schedSubTxsToDelete.push(st.id);
					}
					continue;
				}

				const existingSub = existingSchedSubTxsMap.get(st.id) || null;
				const rawSubCatId =
					st.entities_subcategory_id !== undefined
						? st.entities_subcategory_id
						: st.sub_category_id !== undefined
							? st.sub_category_id
							: st.category_id;
				const categoryId =
					rawSubCatId !== undefined ? rawSubCatId : (existingSub?.category_id ?? null);
				const parentId =
					st.entities_scheduled_transaction_id ||
					st.entities_transaction_id ||
					st.scheduled_transaction_id ||
					st.transaction_id ||
					existingSub?.transaction_id;
				if (!parentId) continue;

				const parent = schedTxMap.get(parentId) || existingSchedTxsMap.get(parentId);
				if (!isDelta && !parent) continue;

				const mappedSub: Subtransaction & { date?: string } = {
					id: st.id,
					budget_id: incomingId,
					transaction_id: parentId,
					category_id: categoryId,
					amount: st.amount !== undefined ? st.amount / 1000 : existingSub ? existingSub.amount : 0,
					memo: st.memo !== undefined ? st.memo || '' : existingSub ? existingSub.memo : '',
					deleted: false,
					...(parent?.date ? { date: parent.date } : {})
				};

				const existingSubDate = (existingSub as (Subtransaction & { date?: string }) | null)?.date;
				const isSchedSubDifferent =
					!existingSub ||
					existingSub.budget_id !== mappedSub.budget_id ||
					existingSub.transaction_id !== mappedSub.transaction_id ||
					existingSub.category_id !== mappedSub.category_id ||
					existingSub.amount !== mappedSub.amount ||
					existingSub.memo !== mappedSub.memo ||
					existingSub.deleted !== mappedSub.deleted ||
					existingSubDate !== mappedSub.date;

				if (isSchedSubDifferent) {
					schedSubTxsToPut.push(mappedSub);
				}
				incomingSchedSubTxIds.add(st.id);
			}

			if (shouldScanAllSchedSubTxs) {
				for (const id of existingSchedSubTxsMap.keys()) {
					if (!incomingSchedSubTxIds.has(id) && !schedSubTxsToDeleteSet.has(id)) {
						schedSubTxsToDeleteSet.add(id);
						schedSubTxsToDelete.push(id);
					}
				}
			}
		}

		const applyUntrackedBudgetedUpdates = (
			updates: Map<string, number | null>,
			liveCatIds?: ReadonlySet<string>
		) => {
			if (!incomingId || (updates.size === 0 && (!liveCatIds || liveCatIds.size === 0))) return;
			let untrackedMap = this.untrackedBudgetedByBudget.get(incomingId);
			if (!untrackedMap) {
				untrackedMap = new Map<string, number>();
				this.untrackedBudgetedByBudget.set(incomingId, untrackedMap);
			}
			let mutated = false;
			if (liveCatIds && liveCatIds.size > 0 && untrackedMap.size > 0) {
				for (const key of Array.from(untrackedMap.keys())) {
					const sep = key.lastIndexOf('_');
					if (sep > 0 && liveCatIds.has(key.slice(0, sep))) {
						untrackedMap.delete(key);
						mutated = true;
					}
				}
			}
			for (const [key, val] of updates.entries()) {
				if (val === null || Math.abs(val) <= 0.005) {
					if (untrackedMap.delete(key)) mutated = true;
				} else if (untrackedMap.get(key) !== val) {
					untrackedMap.set(key, val);
					mutated = true;
				}
			}
			if (mutated) {
				this.untrackedBudgetedVersion++;
			}
		};

		const previewValidGroupIds = new Set<string>();
		for (const group of masterCategories) {
			if (!group?.id || group.is_tombstone) continue;
			if (
				typeof group.internal_name === 'string' &&
				SYSTEM_MASTER_CATEGORY_INTERNAL_NAMES.has(group.internal_name)
			) {
				continue;
			}
			previewValidGroupIds.add(group.id);
		}
		const previewExcludedSet = isFullSnapshot
			? new Set<string>()
			: new Set<string>(this.excludedSystemCatIdsByBudget.get(incomingId));
		const previewInternalSet = isFullSnapshot
			? new Set<string>()
			: new Set<string>(this.internalSystemCatIdsByBudget.get(incomingId));
		const previewTombstonedSet = isFullSnapshot
			? new Set<string>()
			: new Set<string>(this.tombstonedCatIdsByBudget.get(incomingId));
		const prevExcludedSnapshot = this.excludedSystemCatIdsByBudget.get(incomingId);
		let hasTombstonedSubcatInPayload = false;
		let hasNewlyExcludedSubcatInPayload = false;
		for (const cat of subcategories) {
			if (!cat?.id) continue;
			if (cat.is_tombstone) {
				previewExcludedSet.delete(cat.id);
				previewInternalSet.delete(cat.id);
				previewTombstonedSet.add(cat.id);
				hasTombstonedSubcatInPayload = true;
				continue;
			}
			previewTombstonedSet.delete(cat.id);
			if (cat.internal_name) {
				if (!prevExcludedSnapshot?.has(cat.id)) {
					hasNewlyExcludedSubcatInPayload = true;
				}
				previewExcludedSet.add(cat.id);
				previewInternalSet.add(cat.id);
			} else if (
				previewValidGroupIds.size > 0 &&
				!previewValidGroupIds.has(cat.entities_master_category_id)
			) {
				if (!prevExcludedSnapshot?.has(cat.id)) {
					hasNewlyExcludedSubcatInPayload = true;
				}
				previewExcludedSet.add(cat.id);
				previewInternalSet.delete(cat.id);
			} else {
				previewExcludedSet.delete(cat.id);
				previewInternalSet.delete(cat.id);
			}
		}
		const previewIgnoredCatIds = new Set<string>([...previewExcludedSet, ...previewTombstonedSet]);
		const needsExcludedOrTombstoneBudgetPurge =
			hasTombstonedSubcatInPayload ||
			hasNewlyExcludedSubcatInPayload ||
			(isFullSnapshot && previewExcludedSet.size > 0);

		const preQueueLookups = !isUndoRedoSource
			? this.buildPendingQueueLookups(preReadSyncQueue, incomingId, source, false)
			: null;

		let skipUnchangedBudgetsRw = false;
		const preUntrackedUpdates = new Map<string, number | null>();
		let preBudgetDiffResult: ReturnType<EmberSyncManager['computeMonthlyBudgetDiffs']> | null =
			null;
		if (shouldPreDiffLargeBudgets && preQueueLookups && !needsExcludedOrTombstoneBudgetPurge) {
			preBudgetDiffResult = this.computeMonthlyBudgetDiffs({
				mcbs,
				mcbcs,
				existingBudgetsMap: preReadExistingBudgetsMap,
				pendingQueueMap: preQueueLookups.pendingQueueMap,
				pendingSnoozeMap: preQueueLookups.pendingSnoozeMap,
				pendingTargetMap: preQueueLookups.pendingTargetMap,
				incomingId,
				source,
				isUndoRedo: false,
				mutateRecentEdits: false,
				ignoredCatIds: previewIgnoredCatIds,
				internalCatIds: previewInternalSet,
				untrackedBudgetedUpdates: preUntrackedUpdates,
				collidingSiblingKeys: collidingSiblingBudgetKeys
			});
			if (preBudgetDiffResult.budgetsToPut.length === 0) {
				skipUnchangedBudgetsRw = true;
			}
		}

		const isScopedUndoBudgetPropagation =
			isUndoRedoSource &&
			!isStaleDeviceKnowledge &&
			mcbs.length > 0 &&
			mcbcs.length === 0 &&
			monthlyBudgetCalculations.length === 0;
		const isUndoWithCategoryChanges = isUndoRedoSource && subcategories.length > 0;

		// Dynamically construct transaction tables to lock only what is being modified.
		// Never write-lock db.sync_queue on non-undo ingests (it is read in the pre-tx 'r' batch),
		// eliminating direct lock contention with syncQueue.persistBudgetUpdatesToDexie.
		const transactionTables: Table<unknown, unknown>[] = [];
		const addTable = (t: Table<unknown, unknown>) => {
			if (!transactionTables.includes(t)) transactionTables.push(t);
		};
		if (
			!isStaleDeviceKnowledge &&
			!skipUnchangedBudgetsRw &&
			(mcbs.length > 0 || mcbcs.length > 0)
		) {
			addTable(db.monthly_budgets);
			if (isScopedUndoBudgetPropagation) {
				addTable(db.monthly_metadata);
			}
			if (isUndoRedoSource) addTable(db.sync_queue);
		}
		if (
			!isStaleDeviceKnowledge &&
			(monthlyBudgets.length > 0 || monthlyBudgetCalculations.length > 0)
		) {
			addTable(db.monthly_metadata);
			if (isUndoRedoSource) addTable(db.sync_queue);
		}
		if (masterCategories.length > 0) {
			addTable(db.category_groups);
			if (isUndoRedoSource) addTable(db.sync_queue);
		}
		if (subcategories.length > 0) {
			addTable(db.categories);
			addTable(db.category_groups);
			if (isUndoRedoSource) addTable(db.sync_queue);
			if (
				shouldPruneOrphans ||
				isBudgetSwitch ||
				isUndoWithCategoryChanges ||
				needsExcludedOrTombstoneBudgetPurge
			) {
				addTable(db.monthly_budgets);
			}
		}
		if (txsToPut.length > 0 || txsToDelete.length > 0) {
			addTable(db.transactions);
			addTable(db.subtransactions);
		}
		if (subTxsToPut.length > 0 || subTxsToDelete.length > 0) {
			addTable(db.subtransactions);
		}
		if (schedTxsToPut.length > 0 || schedTxsToDelete.length > 0) {
			addTable(db.scheduled_transactions);
			if (schedTxsToDelete.length > 0) {
				addTable(db.scheduled_subtransactions);
			}
		}
		if (convertedSchedTxIds.length > 0) {
			addTable(db.transactions);
			addTable(db.subtransactions);
		}
		if (schedSubTxsToPut.length > 0 || schedSubTxsToDelete.length > 0) {
			addTable(db.scheduled_subtransactions);
		}

		const removeSiblingPersistedKeys = (sibId: string) => {
			const siblingStorageKeys = [
				`ynab_backfill_watermark_${sibId}`,
				`ynab_knowledge_${sibId}`,
				`ynab_device_knowledge_${sibId}`
			];
			this.removeChromeStorageKeys(siblingStorageKeys);
			if (typeof localStorage !== 'undefined') {
				for (const storageKey of siblingStorageKeys) {
					try {
						localStorage.removeItem(storageKey);
					} catch {}
				}
			}
		};

		const evictSiblingBudgetRows = async (siblingIds: string[]) => {
			for (const sibId of siblingIds) {
				if (!sibId || sibId === incomingId) continue;
				removeSiblingPersistedKeys(sibId);
				try {
					const tablesToClean: Table[] = [];
					const hasGroups = typeof db.category_groups?.where === 'function';
					const hasCats = typeof db.categories?.where === 'function';
					const hasBudgets = typeof db.monthly_budgets?.where === 'function';
					const hasMeta = typeof db.monthly_metadata?.where === 'function';
					const hasSchedTxs = typeof db.scheduled_transactions?.where === 'function';
					const hasSchedSubTxs = typeof db.scheduled_subtransactions?.where === 'function';
					if (hasGroups) tablesToClean.push(db.category_groups);
					if (hasCats) tablesToClean.push(db.categories);
					if (hasBudgets) tablesToClean.push(db.monthly_budgets);
					if (hasMeta) tablesToClean.push(db.monthly_metadata);
					if (hasSchedTxs) tablesToClean.push(db.scheduled_transactions);
					if (hasSchedSubTxs) tablesToClean.push(db.scheduled_subtransactions);
					if (tablesToClean.length === 0) continue;
					await db.transaction('rw', tablesToClean, async () => {
						const deletes: Promise<unknown>[] = [];
						if (hasGroups) {
							deletes.push(db.category_groups.where('budget_id').equals(sibId).delete());
						}
						if (hasCats) {
							deletes.push(db.categories.where('budget_id').equals(sibId).delete());
						}
						if (hasBudgets) {
							deletes.push(
								db.monthly_budgets
									.where('[budget_id+month]')
									.between([sibId, ''], [sibId, '~'], true, true)
									.delete()
							);
						}
						if (hasMeta) {
							deletes.push(
								db.monthly_metadata
									.where('[budget_id+month]')
									.between([sibId, ''], [sibId, '~'], true, true)
									.delete()
							);
						}
						if (hasSchedTxs) {
							deletes.push(db.scheduled_transactions.where('budget_id').equals(sibId).delete());
						}
						if (hasSchedSubTxs) {
							deletes.push(db.scheduled_subtransactions.where('budget_id').equals(sibId).delete());
						}
						await Promise.all(deletes);
					});
				} catch (evictErr) {
					log.warn('ingest.sibling_evict_failed', {
						reason: evictErr instanceof Error ? evictErr.message : String(evictErr)
					});
				}
			}
		};

		const handleSiblingCollision = async () => {
			if (!isDelta || isFullSnapshot) {
				this.collisionRehydrateInFlight.delete(incomingId);
			}
			if (siblingBudgetIdsDetected.size === 0) return;
			let deletedAnyWm = false;
			const siblingsToEvict: string[] = [];
			for (const sibId of siblingBudgetIdsDetected) {
				siblingsToEvict.push(sibId);
				if (this.backfillWatermarkByBudget.delete(sibId)) {
					deletedAnyWm = true;
				}
				removeSiblingPersistedKeys(sibId);
			}
			if (isDelta && !isFullSnapshot) {
				if (this.backfillWatermarkByBudget.delete(incomingId)) {
					deletedAnyWm = true;
				}
				this.removeChromeStorageKeys([`ynab_backfill_watermark_${incomingId}`]);
				if (typeof localStorage !== 'undefined') {
					try {
						localStorage.removeItem(`ynab_backfill_watermark_${incomingId}`);
					} catch {}
				}
			}
			if (deletedAnyWm) {
				this.backfillWatermarkVersion++;
			}
			if (siblingsToEvict.length > 0 && !isPureDelta) {
				await evictSiblingBudgetRows(siblingsToEvict);
			}
			if (
				isDelta &&
				!isFullSnapshot &&
				!this.collisionRehydrateInFlight.has(incomingId) &&
				typeof window !== 'undefined'
			) {
				this.collisionRehydrateInFlight.add(incomingId);
				log.info('ingest.fresh_start_collision_rehydrate', {
					incomingId,
					collidingKeys: collidingSiblingBudgetKeys.size
				});
				this.requestBudget(incomingId, { skipWatermark: true });
			}
		};

		// If no tables need to be updated, skip opening any 'rw' write transaction entirely.
		if (transactionTables.length === 0) {
			if (preUntrackedUpdates.size > 0) {
				applyUntrackedBudgetedUpdates(preUntrackedUpdates);
			}
			const preTxMs = performance.now() - ingestStart;
			const scaleMeta = {
				syncType: String(syncType),
				source: String(source || 'unknown'),
				txMs: 0,
				queueWaitMs: Math.round(queueWaitMs * 10) / 10,
				preTxMs: Math.round(preTxMs * 10) / 10,
				txWaitMs: 0,
				wroteBudgets: 0,
				wroteTxs: 0,
				cats: bucketCount(subcategories.length || budgetRepository.categories.length, [50, 150]),
				txns: bucketCount(transactions.length, [1000, 10000]),
				months: bucketCount(budgetRepository.allMonths.length, [12, 36])
			};
			if (syncType === 'bootstrap' || syncType === 'backfill') {
				log.metric('perf.initial_hydrate_ms', preTxMs, scaleMeta);
			} else if (syncType === 'soc_reconcile') {
				if (preTxMs >= 50 || queueWaitMs >= 50) {
					log.metric('perf.soc_reconcile_ms', preTxMs, scaleMeta);
				}
			} else if (preTxMs >= 50 || queueWaitMs >= 50) {
				log.metric('perf.delta_sync_ms', preTxMs, scaleMeta);
			}
			if (!isBackfillChunk) {
				const flushedScopes = this.consumeMergedBackfillScopes(incomingId);
				if (flushedScopes && typeof window !== 'undefined') {
					window.dispatchEvent(
						new CustomEvent('ynab-db-mutated', {
							detail: {
								scopes: flushedScopes,
								immediate: false
							}
						})
					);
				}
			}
			await handleSiblingCollision();
			this.hasIngestedRealData = true;
			await this.persistBackfillWatermarkIfReady(
				incomingId,
				syncType,
				payload.backfillWatermarkMeta
			);
			this.saveSessionState(incomingId);
			return;
		}

		let shieldedCellCount = 0;
		let rtaPreservedMonths = 0;
		let wroteBudgetsCount = 0;
		let committedBudgetsDelta: MonthlyBudget[] = [];
		let committedMetadataDelta: MonthlyMetadata[] = [];
		const shouldTrackNativeGroupTransitions =
			source === 'xhr_intercept' &&
			isPureDelta &&
			!isUndoRedoSource &&
			!isBudgetSwitch &&
			!isFullSnapshot &&
			subcategories.length > 0;
		const nativeGroupTransitions: GroupCategoryTransitionBatch = {
			createdIds: [],
			moved: [],
			hidden: [],
			unhidden: [],
			deleted: []
		};
		let dbTxWaitMs = 0;
		const dbTxStart = performance.now();
		await db.transaction('rw', transactionTables, async () => {
			dbTxWaitMs = Math.max(0, performance.now() - dbTxStart);
			const existingBudgetsMap = new Map<string, MonthlyBudget>();
			const existingMetadataMap = new Map<string, MonthlyMetadata>();
			const existingGroupsMap = new Map<string, CategoryGroup>();
			const existingCategoriesMap = new Map<string, Category>();
			const undoCategoryBudgetRows = new Map<string, MonthlyBudget[]>();

			const undoCatIds: string[] = [];
			let minUndoMonth = '';
			if (isScopedUndoBudgetPropagation) {
				const undoCatSet = new Set<string>();
				for (const mcb of mcbs) {
					const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
					if (!id || mcb.is_tombstone) continue;
					const parts = id.split('/');
					if (parts.length < 3) continue;
					const m = parseMonthFromId(id);
					if (!m) continue;
					undoCatSet.add(parts[2]);
					if (!minUndoMonth || m < minUndoMonth) minUndoMonth = m;
				}
				undoCatIds.push(...undoCatSet);
			}

			const compositeKeysToFetch: [string, string][] = [];
			if (
				!isStaleDeviceKnowledge &&
				!isScopedUndoBudgetPropagation &&
				!skipUnchangedBudgetsRw &&
				transactionTables.includes(db.monthly_budgets)
			) {
				for (const mcb of mcbs) {
					const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
					if (!id || mcb.is_tombstone) continue;
					const parts = id.split('/');
					if (parts.length < 3) continue;
					compositeKeysToFetch.push([parts[2], parseMonthFromId(id)]);
				}
				for (const calc of mcbcs) {
					const id = calc?.id || calc?.entity_id || calc?.entityId;
					if (!id || calc.is_tombstone) continue;
					const parts = id.split('/');
					if (parts.length < 3) continue;
					compositeKeysToFetch.push([parts[2], parseMonthFromId(id)]);
				}
			}

			const touchedMetaMonths = new Set<string>();
			if (!isStaleDeviceKnowledge && transactionTables.includes(db.monthly_metadata)) {
				for (const cal of monthlyBudgetCalculations) {
					const id = cal?.id || cal?.entity_id || cal?.entityId;
					if (!id || cal.is_tombstone) continue;
					const m = parseMonthFromId(id);
					if (m) touchedMetaMonths.add(m);
				}
				for (const mb of monthlyBudgets) {
					if (!mb || mb.is_tombstone) continue;
					const mbId = mb.id || mb.entity_id || mb.entityId;
					let m = mbId ? parseMonthFromId(mbId) : '';
					if (!m && mb.month) m = mb.month.slice(0, 7) + '-01';
					if (m) touchedMetaMonths.add(m);
				}
			}

			const needGroupsRead = masterCategories.length > 0 || subcategories.length > 0;
			const needCatsRead = subcategories.length > 0;
			const incomingCatIdsForRead =
				needCatsRead &&
				isDelta &&
				!isFullSnapshot &&
				!shouldPruneOrphans &&
				subcategories.length <= 100
					? Array.from(
							new Set(subcategories.map((c: RawBridgeEntity) => c?.id).filter(Boolean) as string[])
						)
					: [];

			// Execute all initial 'rw' reads concurrently in one round-trip
			const [, , pendingQueueItems] = await Promise.all([
				(async () => {
					if (isScopedUndoBudgetPropagation && undoCatIds.length > 0 && minUndoMonth) {
						const prevOfMinUndo = getPreviousMonthStr(minUndoMonth);
						const perCatRows = await Promise.all(
							undoCatIds.map((catId) =>
								db.monthly_budgets
									.where('[category_id+month]')
									.between([catId, prevOfMinUndo], [catId, '9999-12-31'])
									.toArray()
							)
						);
						for (let idx = 0; idx < undoCatIds.length; idx++) {
							undoCategoryBudgetRows.set(undoCatIds[idx], perCatRows[idx]);
						}
					} else if (
						syncType === 'backfill' &&
						!isBackfillChunk &&
						transactionTables.includes(db.monthly_budgets)
					) {
						const existingBudgets = await db.monthly_budgets
							.where('[budget_id+month]')
							.between([incomingId, ''], [incomingId, '~'], true, true)
							.toArray();
						for (const eb of existingBudgets) {
							existingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
						}
					} else if (
						compositeKeysToFetch.length > 0 &&
						transactionTables.includes(db.monthly_budgets)
					) {
						const uniqueKeysMap = new Map<string, [string, string]>();
						for (const key of compositeKeysToFetch) {
							uniqueKeysMap.set(`${key[0]}_${key[1]}`, key);
						}
						const existingBudgets = (
							await db.monthly_budgets.bulkGet(Array.from(uniqueKeysMap.values()))
						).filter(Boolean) as MonthlyBudget[];
						for (const eb of existingBudgets) {
							if (!eb.budget_id || eb.budget_id === incomingId) {
								existingBudgetsMap.set(`${eb.category_id}_${eb.month}`, eb);
							} else {
								collidingSiblingBudgetKeys.add(`${eb.category_id}_${eb.month}`);
								siblingBudgetIdsDetected.add(eb.budget_id);
							}
						}
					}
				})(),
				(async () => {
					if (!transactionTables.includes(db.monthly_metadata)) return;
					if (isScopedUndoBudgetPropagation && minUndoMonth) {
						const existingMetadata = incomingId
							? await db.monthly_metadata
									.where('[budget_id+month]')
									.between([incomingId, minUndoMonth], [incomingId, '9999-12-31'])
									.toArray()
							: await db.monthly_metadata.filter((m) => m.month >= minUndoMonth).toArray();
						for (const em of existingMetadata) {
							existingMetadataMap.set(em.month, em);
						}
					} else if (
						isDelta &&
						!shouldPruneOrphans &&
						syncType !== 'backfill' &&
						touchedMetaMonths.size > 0 &&
						touchedMetaMonths.size <= 60
					) {
						const keys = Array.from(touchedMetaMonths).flatMap((m) => [`${incomingId}_${m}`, m]);
						const rows = await db.monthly_metadata.bulkGet(keys);
						for (const em of rows) {
							if (em && (!em.budget_id || em.budget_id === incomingId)) {
								existingMetadataMap.set(em.month, em);
							}
						}
					} else {
						const existingMetadata = await db.monthly_metadata
							.where('[budget_id+month]')
							.between([incomingId, ''], [incomingId, '~'], true, true)
							.toArray();
						for (const em of existingMetadata) {
							existingMetadataMap.set(em.month, em);
						}
					}
				})(),
				isUndoRedoSource && transactionTables.includes(db.sync_queue)
					? incomingId && typeof db.sync_queue.where === 'function'
						? db.sync_queue.where('budget_id').equals(incomingId).toArray()
						: db.sync_queue.toArray()
					: Promise.resolve(preReadSyncQueue),
				needGroupsRead
					? (async () => {
							const groupIdsForProbe = masterCategories
								.map((g: RawBridgeEntity) => g?.id)
								.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
							if (groupIdsForProbe.length > 0 && typeof db.category_groups.bulkGet === 'function') {
								const probed = await db.category_groups.bulkGet(groupIdsForProbe);
								for (const g of probed) {
									if (!g) continue;
									if (!g.budget_id || g.budget_id === incomingId) {
										existingGroupsMap.set(g.group_id, g);
									} else {
										siblingBudgetIdsDetected.add(g.budget_id);
									}
								}
							}
							const rows = await db.category_groups.where('budget_id').equals(incomingId).toArray();
							for (const g of rows) existingGroupsMap.set(g.group_id, g);
						})()
					: Promise.resolve(),
				needCatsRead
					? incomingCatIdsForRead.length > 0
						? db.categories.bulkGet(incomingCatIdsForRead).then((rows) => {
								for (const c of rows) {
									if (!c) continue;
									if (!c.budget_id || c.budget_id === incomingId) {
										existingCategoriesMap.set(c.category_id, c);
									} else {
										siblingBudgetIdsDetected.add(c.budget_id);
									}
								}
							})
						: (async () => {
								const catIdsForProbe = subcategories
									.slice(0, 50)
									.map((c: RawBridgeEntity) => c?.id)
									.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
								if (catIdsForProbe.length > 0 && typeof db.categories.bulkGet === 'function') {
									const probed = await db.categories.bulkGet(catIdsForProbe);
									for (const c of probed) {
										if (!c) continue;
										if (!c.budget_id || c.budget_id === incomingId) {
											existingCategoriesMap.set(c.category_id, c);
										} else {
											siblingBudgetIdsDetected.add(c.budget_id);
										}
									}
								}
								const rows = await db.categories.where('budget_id').equals(incomingId).toArray();
								for (const c of rows) existingCategoriesMap.set(c.category_id, c);
							})()
					: Promise.resolve()
			]);

			const isUndoRedo = source === 'undo' || source === 'redo';
			if (isUndoRedo) {
				if (incomingId) {
					const prefix = `${incomingId}_`;
					for (const key of Array.from(this.recentlyEditedBudgets.keys())) {
						if (key.startsWith(prefix)) {
							this.recentlyEditedBudgets.delete(key);
						}
					}
				} else {
					this.recentlyEditedBudgets.clear();
				}
			}
			if (isUndoRedo && pendingQueueItems.length > 0) {
				// Clear ALL pending/failed sync_queue items for the active budget (assignments, targets,
				// snoozes, notes, renames, hides, deletes) so stale mutations never overwrite undone state.
				const undoClearIds = pendingQueueItems
					.filter((item) => !item.budget_id || item.budget_id === incomingId)
					.map((item) => item.id)
					.filter((id): id is number => id !== undefined);
				if (undoClearIds.length > 0) {
					await db.sync_queue.bulkDelete(undoClearIds);
					clearedUndoQueueItems = true;
				}
				this.onQueueClearedByUndo?.(incomingId);
			} else if (isUndoRedo) {
				this.onQueueClearedByUndo?.(incomingId);
			}

			const {
				pendingQueueMap,
				pendingSnoozeMap,
				pendingTargetMap,
				pendingCatNoteMap,
				pendingCatRenameMap,
				pendingCatHiddenMap,
				pendingCatDeletedSet,
				pendingCatCreatedSet,
				pendingGroupRenameMap,
				pendingGroupHiddenMap,
				pendingGroupDeletedSet,
				pendingMonthNoteMap
			} =
				preQueueLookups ??
				this.buildPendingQueueLookups(pendingQueueItems, incomingId, source, isUndoRedo);

			// ── 1. Category groups (be_master_categories) ─────────────────────
			const groupsToPut: CategoryGroup[] = [];
			const groupsChangedToPut: CategoryGroup[] = [];
			const tombstonedGroupIds: string[] = [];
			for (const group of masterCategories) {
				if (!group?.id) continue;
				if (group.is_tombstone) {
					if (isDelta) tombstonedGroupIds.push(group.id);
					continue;
				}
				if (
					typeof group.internal_name === 'string' &&
					SYSTEM_MASTER_CATEGORY_INTERNAL_NAMES.has(group.internal_name)
				) {
					continue; // skip YNAB system groups (Internal, Hidden, DebtPayment)
				}

				const pendingName = !isUndoRedo ? pendingGroupRenameMap.get(group.id) : undefined;
				const pendingHidden = !isUndoRedo ? pendingGroupHiddenMap.get(group.id) : undefined;
				const isPendingDelete = !isUndoRedo && pendingGroupDeletedSet.has(group.id);

				const nextGroup: CategoryGroup = {
					group_id: group.id,
					budget_id: incomingId,
					name: pendingName ?? (group.name || 'Unnamed Group'),
					hidden: pendingHidden !== undefined ? pendingHidden : !!group.is_hidden,
					deleted: isPendingDelete ? true : false,
					sort_order: group.sortable_index ?? null
				};
				groupsToPut.push(nextGroup);
				const prevGroup = existingGroupsMap.get(group.id);
				if (
					!prevGroup ||
					prevGroup.budget_id !== nextGroup.budget_id ||
					prevGroup.name !== nextGroup.name ||
					prevGroup.hidden !== nextGroup.hidden ||
					prevGroup.deleted !== nextGroup.deleted ||
					(prevGroup.sort_order ?? null) !== (nextGroup.sort_order ?? null)
				) {
					groupsChangedToPut.push(nextGroup);
				}
			}

			if (tombstonedGroupIds.length > 0) {
				const scopedGroupIds = (await db.category_groups.bulkGet(tombstonedGroupIds))
					.filter((g): g is CategoryGroup => !!g && (!g.budget_id || g.budget_id === incomingId))
					.map((g) => g.group_id);
				if (scopedGroupIds.length > 0) {
					await db.category_groups.bulkDelete(scopedGroupIds);
					hasDBChanges = true;
					changedScopes.groups = true;
				}
			}

			// ── 2. Categories (be_subcategories) ──────────────────────────────
			const categoriesToPut: Category[] = [];
			const categoriesChangedToPut: Category[] = [];
			const undoTargetChangedCatIds: string[] = [];
			const tombstonedCatIds: string[] = [];
			const validGroupIdSet = new Set(groupsToPut.map((g) => g.group_id));
			if (subcategories.length > 0 && (isDelta || validGroupIdSet.size === 0)) {
				for (const eg of existingGroupsMap.values()) {
					if (!eg.deleted) validGroupIdSet.add(eg.group_id);
				}
			}

			const prevExcludedForTx = this.excludedSystemCatIdsByBudget.get(incomingId);
			const excludedSet = isFullSnapshot ? new Set<string>() : new Set<string>(prevExcludedForTx);
			const internalSet = isFullSnapshot
				? new Set<string>()
				: new Set<string>(this.internalSystemCatIdsByBudget.get(incomingId));
			const tombstonedSet = isFullSnapshot
				? new Set<string>()
				: new Set<string>(this.tombstonedCatIdsByBudget.get(incomingId));

			for (const cat of subcategories) {
				if (!cat?.id) continue;
				if (cat.is_tombstone) {
					excludedSet.delete(cat.id);
					internalSet.delete(cat.id);
					tombstonedSet.add(cat.id);
					tombstonedCatIds.push(cat.id);
					if (shouldTrackNativeGroupTransitions) {
						const prevTombCat = existingCategoriesMap.get(cat.id);
						if (
							prevTombCat &&
							!prevTombCat.hidden &&
							!prevTombCat.deleted &&
							prevTombCat.group_id
						) {
							nativeGroupTransitions.deleted.push({
								categoryId: cat.id,
								groupId: prevTombCat.group_id
							});
						}
					}
					continue;
				}
				tombstonedSet.delete(cat.id);
				if (cat.internal_name === 'Category/__ImmediateIncome__') {
					excludedSet.add(cat.id);
					internalSet.add(cat.id);
					if (typeof localStorage !== 'undefined') {
						localStorage.setItem(`ynab_immediate_income_category_id_${incomingId}`, cat.id);
						localStorage.setItem('ynab_immediate_income_category_id', cat.id);
					}
					continue;
				} else if (cat.internal_name === 'Category/__DeferredIncome__') {
					excludedSet.add(cat.id);
					internalSet.add(cat.id);
					if (typeof localStorage !== 'undefined') {
						localStorage.setItem(`ynab_deferred_income_category_id_${incomingId}`, cat.id);
						localStorage.setItem('ynab_deferred_income_category_id', cat.id);
					}
					continue;
				}
				if (cat.internal_name === 'Category/__Split__') {
					excludedSet.add(cat.id);
					internalSet.add(cat.id);
					this.splitCategoryIdByBudget.set(incomingId, cat.id);
					if (typeof localStorage !== 'undefined') {
						localStorage.setItem(`ynab_split_category_id_${incomingId}`, cat.id);
					}
					continue;
				}
				if (cat.internal_name) {
					excludedSet.add(cat.id);
					internalSet.add(cat.id);
					continue;
				}
				if (validGroupIdSet.size > 0 && !validGroupIdSet.has(cat.entities_master_category_id)) {
					excludedSet.add(cat.id);
					internalSet.delete(cat.id);
					continue;
				}
				excludedSet.delete(cat.id);
				internalSet.delete(cat.id);

				const rawCatType = typeof cat.type === 'string' ? cat.type : '';
				const resolvedCatType =
					rawCatType === 'DEBT' ||
					rawCatType === 'creditCardPayment' ||
					Boolean(cat.entities_account_id)
						? 'creditCardPayment'
						: rawCatType || undefined;

				const catRecord: Category = {
					category_id: cat.id,
					budget_id: incomingId,
					name: cat.name || 'Unnamed Category',
					group_id: cat.entities_master_category_id,
					...(resolvedCatType ? { type: resolvedCatType } : {}),
					hidden: !!cat.is_hidden,
					deleted: false,
					goal_type: cat.goal_type || null,
					goal_target: cat.goal_target_amount != null ? cat.goal_target_amount / 1000 : null,
					goal_creation_month: cat.goal_created_on || cat.goal_creation_month || null,
					goal_created_on: cat.goal_created_on || cat.goal_creation_month || null,
					goal_target_month: cat.goal_target_date || cat.goal_target_month || null,
					goal_day: cat.goal_day ?? null,
					goal_needs_whole_amount: !!cat.goal_needs_whole_amount,
					goal_cadence: cat.goal_cadence ?? null,
					goal_cadence_frequency: cat.goal_cadence_frequency ?? null,
					goal_snoozed_at:
						cat.goal_snoozed_at ||
						cat.goalSnoozedAt ||
						(cat.isGoalSnoozed || cat.isSnoozed ? new Date().toISOString() : null),
					note: cat.note || null,
					sort_order: cat.sortable_index ?? null
				};

				if (!isUndoRedo) {
					const pendingName = pendingCatRenameMap.get(cat.id);
					if (pendingName !== undefined) catRecord.name = pendingName;
					const pendingHidden = pendingCatHiddenMap.get(cat.id);
					if (pendingHidden !== undefined) catRecord.hidden = pendingHidden;
					if (pendingCatDeletedSet.has(cat.id)) catRecord.deleted = true;
					if (pendingCatNoteMap.has(cat.id)) catRecord.note = pendingCatNoteMap.get(cat.id) ?? null;

					const pendingTarget = pendingTargetMap.get(cat.id);
					if (pendingTarget) {
						catRecord.goal_type = pendingTarget.goal_type ?? null;
						catRecord.goal_target = pendingTarget.goal_target ?? null;
						catRecord.goal_target_month = pendingTarget.goal_target_month ?? null;
						catRecord.goal_needs_whole_amount = pendingTarget.goal_needs_whole_amount ?? null;
						catRecord.goal_cadence = pendingTarget.goal_cadence ?? null;
						catRecord.goal_cadence_frequency = pendingTarget.goal_cadence_frequency ?? null;
						catRecord.goal_day = pendingTarget.goal_day ?? null;
						if (pendingTarget.goal_created_on !== undefined) {
							catRecord.goal_created_on = pendingTarget.goal_created_on;
							catRecord.goal_creation_month = pendingTarget.goal_created_on;
						}
					}
				}

				categoriesToPut.push(catRecord);
				const prevCat = existingCategoriesMap.get(cat.id);
				if (shouldTrackNativeGroupTransitions) {
					if (!prevCat) {
						if (!catRecord.hidden && !catRecord.deleted && catRecord.group_id) {
							nativeGroupTransitions.createdIds.push(catRecord.category_id);
						}
					} else if (!prevCat.deleted && !catRecord.deleted) {
						if (prevCat.group_id !== catRecord.group_id) {
							nativeGroupTransitions.moved.push({
								categoryId: catRecord.category_id,
								oldGroupId: prevCat.group_id,
								newGroupId: catRecord.group_id
							});
							if (!prevCat.hidden && catRecord.hidden) {
								nativeGroupTransitions.hidden.push({
									categoryId: catRecord.category_id,
									groupId: prevCat.group_id
								});
							}
						} else if (!prevCat.hidden && catRecord.hidden) {
							nativeGroupTransitions.hidden.push({
								categoryId: catRecord.category_id,
								groupId: catRecord.group_id
							});
						} else if (prevCat.hidden && !catRecord.hidden) {
							nativeGroupTransitions.unhidden.push({
								categoryId: catRecord.category_id,
								groupId: catRecord.group_id
							});
						}
					}
				}
				const targetFieldsChanged =
					!prevCat ||
					(prevCat.goal_type ?? null) !== (catRecord.goal_type ?? null) ||
					(prevCat.goal_target ?? null) !== (catRecord.goal_target ?? null) ||
					(prevCat.goal_creation_month ?? null) !== (catRecord.goal_creation_month ?? null) ||
					(prevCat.goal_created_on ?? null) !== (catRecord.goal_created_on ?? null) ||
					(prevCat.goal_target_month ?? null) !== (catRecord.goal_target_month ?? null) ||
					(prevCat.goal_day ?? null) !== (catRecord.goal_day ?? null) ||
					Boolean(prevCat.goal_needs_whole_amount) !== Boolean(catRecord.goal_needs_whole_amount) ||
					(prevCat.goal_cadence ?? null) !== (catRecord.goal_cadence ?? null) ||
					(prevCat.goal_cadence_frequency ?? null) !== (catRecord.goal_cadence_frequency ?? null);
				if (isUndoRedo && prevCat && targetFieldsChanged) {
					undoTargetChangedCatIds.push(cat.id);
				}
				if (
					!prevCat ||
					prevCat.budget_id !== catRecord.budget_id ||
					prevCat.name !== catRecord.name ||
					prevCat.group_id !== catRecord.group_id ||
					(prevCat.type ?? undefined) !== (catRecord.type ?? undefined) ||
					prevCat.hidden !== catRecord.hidden ||
					prevCat.deleted !== catRecord.deleted ||
					targetFieldsChanged ||
					(prevCat.goal_snoozed_at ?? null) !== (catRecord.goal_snoozed_at ?? null) ||
					(prevCat.note ?? null) !== (catRecord.note ?? null) ||
					(prevCat.sort_order ?? null) !== (catRecord.sort_order ?? null)
				) {
					categoriesChangedToPut.push(catRecord);
				}
			}

			if (subcategories.length > 0 && incomingId) {
				const prevExcluded = this.excludedSystemCatIdsByBudget.get(incomingId);
				const excludedChanged =
					!prevExcluded ||
					prevExcluded.size !== excludedSet.size ||
					Array.from(excludedSet).some((id) => !prevExcluded.has(id));
				if (excludedChanged) {
					this.excludedSystemCatIdsByBudget.set(incomingId, excludedSet);
					this.excludedSystemCatIdsVersion++;
				}
				this.internalSystemCatIdsByBudget.set(incomingId, internalSet);
				const prevTombstoned = this.tombstonedCatIdsByBudget.get(incomingId);
				const tombstonedChanged =
					!prevTombstoned ||
					prevTombstoned.size !== tombstonedSet.size ||
					Array.from(tombstonedSet).some((id) => !prevTombstoned.has(id));
				if (tombstonedChanged) {
					this.tombstonedCatIdsByBudget.set(incomingId, tombstonedSet);
					this.tombstonedCatIdsVersion++;
				}
			}

			const txUntrackedUpdates = new Map<string, number | null>();
			const incomingExplicitMcbKeys = new Set<string>();
			for (const mcb of mcbs) {
				const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
				if (!id) continue;
				const parts = id.split('/');
				if (parts.length < 3) continue;
				const month = parseMonthFromId(id);
				const catId = parts[2];
				if (month && catId) {
					incomingExplicitMcbKeys.add(`${catId}_${month}`);
				}
			}

			const purgeCatMonthlyBudgets = async (catIds: string[], preserveBudgeted: boolean) => {
				if (catIds.length === 0 || !transactionTables.includes(db.monthly_budgets)) return false;
				let deletedAny = false;
				for (const cid of catIds) {
					const existingRows = await db.monthly_budgets
						.where('[category_id+month]')
						.between([cid, ''], [cid, '~'], true, true)
						.toArray();
					const scopedRows = existingRows.filter((b) => !b.budget_id || b.budget_id === incomingId);
					if (scopedRows.length === 0) continue;
					if (preserveBudgeted) {
						for (const row of scopedRows) {
							const rowKey = `${row.category_id}_${row.month}`;
							if (
								!internalSet.has(row.category_id) &&
								!incomingExplicitMcbKeys.has(rowKey) &&
								Math.abs(row.budgeted || 0) > 0.005
							) {
								txUntrackedUpdates.set(rowKey, roundToCent(row.budgeted));
							}
						}
					} else {
						for (const row of scopedRows) {
							txUntrackedUpdates.set(`${row.category_id}_${row.month}`, null);
						}
					}
					await db.monthly_budgets.bulkDelete(scopedRows.map((r) => [r.category_id, r.month]));
					deletedAny = true;
				}
				return deletedAny;
			};

			if (tombstonedCatIds.length > 0) {
				const scopedCatIds = (await db.categories.bulkGet(tombstonedCatIds))
					.filter((c): c is Category => !!c && (!c.budget_id || c.budget_id === incomingId))
					.map((c) => c.category_id);
				if (scopedCatIds.length > 0) {
					await db.categories.bulkDelete(scopedCatIds);
					hasDBChanges = true;
					changedScopes.categories = true;
				}
				const purgedTombstoneBudgets = await purgeCatMonthlyBudgets(tombstonedCatIds, true);
				if (purgedTombstoneBudgets) {
					hasDBChanges = true;
					changedScopes.budgets = true;
				}
			}

			const excludedIdsToPurge =
				subcategories.length > 0
					? isFullSnapshot
						? Array.from(excludedSet)
						: Array.from(excludedSet).filter((id) => !prevExcludedForTx?.has(id))
					: [];
			if (excludedIdsToPurge.length > 0) {
				const purgedExcludedBudgets = await purgeCatMonthlyBudgets(excludedIdsToPurge, true);
				if (purgedExcludedBudgets) {
					hasDBChanges = true;
					changedScopes.budgets = true;
				}
			}

			if (groupsToPut.length > 0) {
				if (shouldPruneOrphans) {
					const incomingGroupIds = new Set(groupsToPut.map((g) => g.group_id));
					const orphanedGroupIds = Array.from(existingGroupsMap.values())
						.filter((g) => !incomingGroupIds.has(g.group_id))
						.map((g) => g.group_id);
					if (orphanedGroupIds.length > 0) {
						log.debug('ingest.purge_orphaned_groups', { count: orphanedGroupIds.length });
						await db.category_groups.bulkDelete(orphanedGroupIds);
						hasDBChanges = true;
						changedScopes.groups = true;
					}
				}
				if (groupsChangedToPut.length > 0) {
					await db.category_groups.bulkPut(groupsChangedToPut);
					hasDBChanges = true;
					changedScopes.groups = true;
				}
			}
			if (categoriesToPut.length > 0) {
				if (shouldPruneOrphans) {
					const incomingCatIds = new Set(categoriesToPut.map((c) => c.category_id));
					const orphanedCatIds = Array.from(existingCategoriesMap.values())
						.filter(
							(c) => !incomingCatIds.has(c.category_id) && !pendingCatCreatedSet.has(c.category_id)
						)
						.map((c) => c.category_id);
					if (orphanedCatIds.length > 0) {
						log.debug('ingest.purge_orphaned_categories', { count: orphanedCatIds.length });
						await db.categories.bulkDelete(orphanedCatIds);
						await purgeCatMonthlyBudgets(orphanedCatIds, false);
						hasDBChanges = true;
						changedScopes.categories = true;
						changedScopes.budgets = true;
					}
					if (
						shouldPruneOrphans &&
						groupsToPut.length > 0 &&
						this.pendingOrphanPruneBudgetId === incomingId
					) {
						this.pendingOrphanPruneBudgetId = null;
					}
				}
				if (categoriesChangedToPut.length > 0) {
					await db.categories.bulkPut(categoriesChangedToPut);
					hasDBChanges = true;
					changedScopes.categories = true;
				}
			}

			const ignoredCatIdsForDiff = new Set<string>([
				...excludedSet,
				...(this.tombstonedCatIdsByBudget.get(incomingId) ?? [])
			]);

			// ── 3. Monthly assignments: join mcb + mcbc ────────────────────────
			// We map updates from both mcbs (budget assignments) and mcbcs (budget calculations)
			// to support partial updates in delta syncs without erasing calculations.
			let unresolvedBudgetDiffByMonth = new Map<string, number>();
			let confirmedMcbKeys = new Set<string>();
			const undoPropagatedMetaByMonth = new Map<string, MonthlyMetadata>();
			const ghostBudgetKeysToDelete: [string, string][] = [];

			if (!isStaleDeviceKnowledge) {
				if (isScopedUndoBudgetPropagation) {
					// Fix B: 0ms scoped Undo/Redo provides reverted mcb.budgeted without recalculated
					// mcbc/mbcal. Locally propagate rollover-clamped balances & monthly_metadata so
					// Rollover RTA and cell balances update atomically with zero bounce.
					let maxMetaMonth = '';
					const undoMetaByMonth = new Map<string, MonthlyMetadata>();
					for (const [m, em] of existingMetadataMap.entries()) {
						if (m > maxMetaMonth) maxMetaMonth = m;
						undoMetaByMonth.set(m, { ...em });
					}

					const catBudgetsByCategory = new Map<string, Map<string, MonthlyBudget>>();
					const maxMaterializedByCategory = new Map<string, string>();
					for (const catId of undoCatIds) {
						const rows = undoCategoryBudgetRows.get(catId) ?? [];
						const byMonth = new Map<string, MonthlyBudget>();
						let maxMat = '';
						for (const r of rows) {
							if (incomingId && r.budget_id && r.budget_id !== incomingId) continue;
							if (maxMetaMonth && isGhostSyntheticBudgetRow(r, maxMetaMonth)) {
								ghostBudgetKeysToDelete.push([r.category_id, r.month]);
								continue;
							}
							byMonth.set(r.month, { ...r });
							if (r.month > maxMat) maxMat = r.month;
						}
						catBudgetsByCategory.set(catId, byMonth);
						maxMaterializedByCategory.set(catId, maxMat);
					}

					const undoUpdates: Array<{ categoryId: string; month: string; newBudgeted: number }> = [];
					const undoSnoozeByKey = new Map<string, string | null>();
					for (const mcb of mcbs) {
						const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
						if (!id || mcb.is_tombstone) continue;
						const parts = id.split('/');
						if (parts.length < 3) continue;
						const month = parseMonthFromId(id);
						const catId = parts[2];
						if (!month || !catId) continue;
						confirmedMcbKeys.add(`${catId}_${month}`);
						undoUpdates.push({
							categoryId: catId,
							month,
							newBudgeted: roundToCent((mcb.budgeted || 0) / 1000)
						});
						const snoozeRaw = mcb.goal_snoozed_at ?? mcb.goalSnoozedAt;
						if (snoozeRaw !== undefined) {
							undoSnoozeByKey.set(`${catId}_${month}`, normalizeSnoozedAt(snoozeRaw));
						}
					}

					const { dirtyBudgets, dirtyMetaMonths, appliedUpdates } = propagateBudgetEditsToRows({
						updates: undoUpdates,
						budgetId: incomingId,
						catBudgetsByCategory,
						metaByMonth: undoMetaByMonth,
						allMonthsSorted: budgetRepository.allMonths,
						maxMaterializedByCategory,
						alwaysMarkEditedCellDirty: false
					});

					for (const [key, nextSnooze] of undoSnoozeByKey.entries()) {
						const sep = key.lastIndexOf('_');
						const catId = key.slice(0, sep);
						const month = key.slice(sep + 1);
						const row = dirtyBudgets.get(key) ?? catBudgetsByCategory.get(catId)?.get(month);
						if (row && (row.goal_snoozed_at ?? null) !== (nextSnooze ?? null)) {
							row.goal_snoozed_at = nextSnooze ?? null;
							dirtyBudgets.set(key, row);
						}
					}

					// Shield undone cells against any in-flight earlier edit/undo XHR until the undo's
					// own authoritative XHR arrives with matching budgeted (which clears the shield).
					for (const au of appliedUpdates) {
						if (Math.abs(au.movementAmount) >= 0.001) {
							this.recordRecentEdit(au.categoryId, au.month, au.parsedBudgeted, incomingId);
						}
					}

					for (const m of dirtyMetaMonths) {
						const updatedMeta = undoMetaByMonth.get(m);
						if (updatedMeta) {
							undoPropagatedMetaByMonth.set(m, updatedMeta);
							existingMetadataMap.set(m, updatedMeta);
						}
					}

					if (dirtyBudgets.size > 0) {
						const undoBudgetsToPut = Array.from(dirtyBudgets.values());
						wroteBudgetsCount = undoBudgetsToPut.length;
						committedBudgetsDelta = undoBudgetsToPut;
						hasDBChanges = true;
						changedScopes.budgets = true;
					}
				} else if (skipUnchangedBudgetsRw && preBudgetDiffResult) {
					for (const [k, v] of preUntrackedUpdates.entries()) {
						txUntrackedUpdates.set(k, v);
					}
					unresolvedBudgetDiffByMonth = preBudgetDiffResult.unresolvedBudgetDiffByMonth;
					confirmedMcbKeys = preBudgetDiffResult.confirmedMcbKeys;
					shieldedCellCount += preBudgetDiffResult.shieldedCellCount;
				} else if (mcbs.length > 0 || mcbcs.length > 0) {
					const diffResult = this.computeMonthlyBudgetDiffs({
						mcbs,
						mcbcs,
						existingBudgetsMap,
						pendingQueueMap,
						pendingSnoozeMap,
						pendingTargetMap,
						incomingId,
						source,
						isUndoRedo,
						mutateRecentEdits: true,
						ignoredCatIds: ignoredCatIdsForDiff,
						internalCatIds: internalSet,
						untrackedBudgetedUpdates: txUntrackedUpdates,
						collidingSiblingKeys: collidingSiblingBudgetKeys
					});
					unresolvedBudgetDiffByMonth = diffResult.unresolvedBudgetDiffByMonth;
					confirmedMcbKeys = diffResult.confirmedMcbKeys;
					shieldedCellCount += diffResult.shieldedCellCount;
					if (diffResult.budgetsToPut.length > 0) {
						wroteBudgetsCount = diffResult.budgetsToPut.length;
						committedBudgetsDelta = diffResult.budgetsToPut;
						hasDBChanges = true;
						changedScopes.budgets = true;
					}
				}

				const liveCatIdSet =
					categoriesToPut.length > 0
						? new Set<string>(categoriesToPut.map((c) => c.category_id))
						: undefined;
				applyUntrackedBudgetedUpdates(txUntrackedUpdates, liveCatIdSet);

				// If undo/redo reverted a category's target fields without recalculated mcbcs,
				// clear cached goal_* fields on its monthly_budgets so local target math updates at 0ms.
				if (isUndoRedo && undoTargetChangedCatIds.length > 0 && mcbcs.length === 0) {
					const committedByKey = new Map<string, MonthlyBudget>();
					for (const cb of committedBudgetsDelta) {
						committedByKey.set(`${cb.category_id}_${cb.month}`, cb);
					}
					for (const cid of undoTargetChangedCatIds) {
						const catRows = await db.monthly_budgets
							.where('[category_id+month]')
							.between([cid, ''], [cid, '~'], true, true)
							.toArray();
						for (const row of catRows) {
							if (incomingId && row.budget_id && row.budget_id !== incomingId) continue;
							if (
								row.goal_target !== null ||
								row.goal_under_funded !== null ||
								row.goal_percentage_complete !== null ||
								row.goal_overall_left !== null ||
								row.goal_overall_funded !== null
							) {
								const key = `${row.category_id}_${row.month}`;
								const targetRow = committedByKey.get(key) ?? { ...row };
								targetRow.goal_target = null;
								targetRow.goal_under_funded = null;
								targetRow.goal_percentage_complete = null;
								targetRow.goal_overall_left = null;
								targetRow.goal_overall_funded = null;
								committedByKey.set(key, targetRow);
							}
						}
					}
					if (committedByKey.size > committedBudgetsDelta.length) {
						committedBudgetsDelta = Array.from(committedByKey.values());
						wroteBudgetsCount = committedBudgetsDelta.length;
						hasDBChanges = true;
						changedScopes.budgets = true;
					}
				}
			}

			// ── 4. Monthly metadata (be_monthly_budgets & calculations) ───────
			if (!isStaleDeviceKnowledge) {
				const metadataToPutMap = new Map<string, MonthlyMetadata>();
				for (const [m, meta] of undoPropagatedMetaByMonth.entries()) {
					metadataToPutMap.set(m, {
						...meta,
						id: meta.id || `${incomingId}_${m}`,
						budget_id: meta.budget_id || incomingId
					});
				}

				// Detect pending/recent budget edits whose financial metadata must be preserved.
				// On non-ack partial deltas, preserve when an active edit's mcb is absent.
				// On native_write_ack (defense-in-depth), preserve for ALL active edits since 0ms
				// Ember ack calcs are not yet recalculated.
				let earliestUnconfirmedEditMonth: string | null = null;
				if (!isUndoRedo && isDelta) {
					for (const [key, item] of pendingQueueMap.entries()) {
						if ((source === 'native_write_ack' || !confirmedMcbKeys.has(key)) && item.month) {
							if (!earliestUnconfirmedEditMonth || item.month < earliestUnconfirmedEditMonth) {
								earliestUnconfirmedEditMonth = item.month;
							}
						}
					}
					for (const edit of this.getActiveRecentEdits(incomingId)) {
						const key = `${edit.categoryId}_${edit.month}`;
						if ((source === 'native_write_ack' || !confirmedMcbKeys.has(key)) && edit.month) {
							if (!earliestUnconfirmedEditMonth || edit.month < earliestUnconfirmedEditMonth) {
								earliestUnconfirmedEditMonth = edit.month;
							}
						}
					}
				}

				// Map monthly budget calculations by month string
				const mbcalMap = new Map<string, RawBridgeEntity>();
				for (const cal of monthlyBudgetCalculations) {
					const id = cal?.id || cal?.entity_id || cal?.entityId;
					if (!id || cal.is_tombstone) continue;
					const month = parseMonthFromId(id);
					if (month) mbcalMap.set(month, cal);
				}

				const mbMap = new Map<string, RawBridgeEntity>();
				for (const mb of monthlyBudgets) {
					if (!mb || mb.is_tombstone) continue;
					let month = '';
					const mbId = mb.id || mb.entity_id || mb.entityId;
					if (mbId) {
						month = parseMonthFromId(mbId);
					}
					if (!month && mb.month) {
						month = mb.month.slice(0, 7) + '-01';
					}
					if (month) {
						mbMap.set(month, mb);
					}
				}

				const sortedMetaMonths = Array.from(
					new Set<string>([
						...mbcalMap.keys(),
						...mbMap.keys(),
						...unresolvedBudgetDiffByMonth.keys()
					])
				).sort((a, b) => a.localeCompare(b));

				let cumulativeUnresolvedDiff = 0;

				for (const month of sortedMetaMonths) {
					const mb = mbMap.get(month);
					const cal = mbcalMap.get(month);
					const monthUnresolvedDiff = unresolvedBudgetDiffByMonth.get(month) || 0;
					cumulativeUnresolvedDiff = roundToCent(cumulativeUnresolvedDiff + monthUnresolvedDiff);

					if (!mb && !cal) continue;

					const existing = existingMetadataMap.get(month);
					const preserveFinancialMeta =
						Boolean(existing) &&
						earliestUnconfirmedEditMonth !== null &&
						month >= earliestUnconfirmedEditMonth;
					if (preserveFinancialMeta) {
						rtaPreservedMonths++;
					}

					let income = existing ? existing.income : 0;
					if (mb && mb.income !== undefined) {
						income = (mb.income ?? 0) / 1000;
					}

					let to_be_budgeted = existing ? existing.to_be_budgeted : 0;
					let immediate_income = existing ? existing.immediate_income : undefined;
					if (cal && cal.immediate_income !== undefined) {
						immediate_income = (cal.immediate_income ?? 0) / 1000;
					}
					let budgeted = existing ? existing.budgeted : undefined;
					let cash_outflows = existing ? existing.cash_outflows : undefined;
					if (cal && cal.cash_outflows !== undefined) {
						cash_outflows = (cal.cash_outflows ?? 0) / 1000;
					}
					let balance = existing ? existing.balance : undefined;
					let over_spent = existing ? existing.over_spent : undefined;
					let available_to_budget = existing ? existing.available_to_budget : undefined;

					if (!preserveFinancialMeta) {
						if (mb) {
							const val = mb.to_be_budgeted !== undefined ? mb.to_be_budgeted : mb.toBeBudgeted;
							if (val !== undefined) {
								to_be_budgeted = roundToCent((val ?? 0) / 1000 - cumulativeUnresolvedDiff);
							}
						}
						if (cal && cal.available_to_budget !== undefined) {
							to_be_budgeted = roundToCent(
								(cal.available_to_budget ?? 0) / 1000 - cumulativeUnresolvedDiff
							);
						}
						if (cal && cal.budgeted !== undefined) {
							budgeted = roundToCent((cal.budgeted ?? 0) / 1000 + monthUnresolvedDiff);
						}
						if (cal && cal.balance !== undefined) {
							balance = roundToCent((cal.balance ?? 0) / 1000 + cumulativeUnresolvedDiff);
						}
						if (cal && cal.over_spent !== undefined) {
							over_spent = (cal.over_spent ?? 0) / 1000;
						}
						if (cal && cal.available_to_budget !== undefined) {
							available_to_budget = roundToCent(
								(cal.available_to_budget ?? 0) / 1000 - cumulativeUnresolvedDiff
							);
						}
					}

					let note = existing ? existing.note : null;
					if (mb && mb.note !== undefined) {
						note = mb.note || null;
					}
					if (!isUndoRedo && pendingMonthNoteMap.has(month)) {
						note = pendingMonthNoteMap.get(month) ?? null;
					}

					const isDifferent =
						!existing ||
						existing.budget_id !== incomingId ||
						existing.income !== income ||
						existing.to_be_budgeted !== to_be_budgeted ||
						existing.immediate_income !== immediate_income ||
						existing.budgeted !== budgeted ||
						existing.cash_outflows !== cash_outflows ||
						existing.balance !== balance ||
						existing.over_spent !== over_spent ||
						existing.available_to_budget !== available_to_budget ||
						(existing.note ?? null) !== (note ?? null);

					if (isDifferent || undoPropagatedMetaByMonth.has(month)) {
						metadataToPutMap.set(month, {
							id: `${incomingId}_${month}`,
							budget_id: incomingId,
							month,
							income,
							to_be_budgeted,
							immediate_income,
							budgeted,
							cash_outflows,
							balance,
							over_spent,
							available_to_budget,
							note
						});
					}
				}
				if (metadataToPutMap.size > 0) {
					committedMetadataDelta = Array.from(metadataToPutMap.values());
					hasDBChanges = true;
					changedScopes.metadata = true;
				}
			}

			// ── Execute independent table writes concurrently within this 'rw' transaction ──
			const finalWrites: Promise<unknown>[] = [];

			if (ghostBudgetKeysToDelete.length > 0) {
				finalWrites.push(
					(async () => {
						for (let i = 0; i < ghostBudgetKeysToDelete.length; i += 1000) {
							await db.monthly_budgets.bulkDelete(ghostBudgetKeysToDelete.slice(i, i + 1000));
						}
					})()
				);
			}

			if (committedBudgetsDelta.length > 0) {
				finalWrites.push(
					(async () => {
						for (let i = 0; i < committedBudgetsDelta.length; i += 1000) {
							await db.monthly_budgets.bulkPut(committedBudgetsDelta.slice(i, i + 1000));
						}
					})()
				);
			}

			if (committedMetadataDelta.length > 0) {
				finalWrites.push(
					(async () => {
						for (let i = 0; i < committedMetadataDelta.length; i += 1000) {
							await db.monthly_metadata.bulkPut(committedMetadataDelta.slice(i, i + 1000));
						}
					})()
				);
			}

			if (
				txsToDelete.length > 0 ||
				txsToPut.length > 0 ||
				subTxsToDelete.length > 0 ||
				subTxsToPut.length > 0 ||
				convertedSchedTxIds.length > 0
			) {
				if (
					txsToDelete.length > 0 ||
					txsToPut.length > 0 ||
					subTxsToDelete.length > 0 ||
					subTxsToPut.length > 0 ||
					convertedSchedTxIds.length > 0
				) {
					hasDBChanges = true;
					changedScopes.transactions = true;
				}
				finalWrites.push(
					(async () => {
						if (txsToDelete.length > 0) {
							const scopedTxDeleteIds = txsToDelete.filter((id) => {
								const existing = existingTxsMap.get(id);
								return !existing || !existing.budget_id || existing.budget_id === incomingId;
							});
							if (scopedTxDeleteIds.length > 0) {
								await Promise.all([
									db.transactions.bulkDelete(scopedTxDeleteIds),
									db.subtransactions
										.where('transaction_id')
										.anyOf(scopedTxDeleteIds)
										.filter((st) => !st.budget_id || st.budget_id === incomingId)
										.delete()
								]);
							}
						}
						if (txsToPut.length > 0) {
							for (let i = 0; i < txsToPut.length; i += 1000) {
								await db.transactions.bulkPut(txsToPut.slice(i, i + 1000));
							}
						}
						if (subTxsToDelete.length > 0) {
							const scopedSubDeleteIds = subTxsToDelete.filter((id) => {
								const existing = existingSubTxsMap.get(id);
								return !existing || !existing.budget_id || existing.budget_id === incomingId;
							});
							if (scopedSubDeleteIds.length > 0) {
								await db.subtransactions.bulkDelete(scopedSubDeleteIds);
							}
						}
						if (subTxsToPut.length > 0) {
							for (let i = 0; i < subTxsToPut.length; i += 1000) {
								await db.subtransactions.bulkPut(subTxsToPut.slice(i, i + 1000));
							}
						}
						if (convertedSchedTxIds.length > 0) {
							const existingConverted = await db.transactions.bulkGet(convertedSchedTxIds);
							const scopedConvertedIds = convertedSchedTxIds.filter((id, idx) => {
								const row = existingConverted[idx];
								return !row || !row.budget_id || row.budget_id === incomingId;
							});
							if (scopedConvertedIds.length > 0) {
								await Promise.all([
									db.transactions.bulkDelete(scopedConvertedIds),
									db.subtransactions
										.where('transaction_id')
										.anyOf(scopedConvertedIds)
										.filter((st) => !st.budget_id || st.budget_id === incomingId)
										.delete()
								]);
							}
						}
					})()
				);
			}

			if (
				schedTxsToDelete.length > 0 ||
				schedTxsToPut.length > 0 ||
				schedSubTxsToDelete.length > 0 ||
				schedSubTxsToPut.length > 0
			) {
				hasDBChanges = true;
				changedScopes.scheduled = true;
				finalWrites.push(
					(async () => {
						if (schedTxsToDelete.length > 0) {
							const scopedSchedDeleteIds = schedTxsToDelete.filter((id) => {
								const existing = existingSchedTxsMap.get(id);
								return !existing || !existing.budget_id || existing.budget_id === incomingId;
							});
							if (scopedSchedDeleteIds.length > 0) {
								await Promise.all([
									db.scheduled_transactions.bulkDelete(scopedSchedDeleteIds),
									db.scheduled_subtransactions
										.where('transaction_id')
										.anyOf(scopedSchedDeleteIds)
										.filter((st) => !st.budget_id || st.budget_id === incomingId)
										.delete()
								]);
							}
						}
						if (schedTxsToPut.length > 0) {
							await db.scheduled_transactions.bulkPut(schedTxsToPut);
						}
						if (schedSubTxsToDelete.length > 0) {
							const scopedSchedSubDeleteIds = schedSubTxsToDelete.filter((id) => {
								const existing = existingSchedSubTxsMap.get(id);
								return !existing || !existing.budget_id || existing.budget_id === incomingId;
							});
							if (scopedSchedSubDeleteIds.length > 0) {
								await db.scheduled_subtransactions.bulkDelete(scopedSchedSubDeleteIds);
							}
						}
						if (schedSubTxsToPut.length > 0) {
							await db.scheduled_subtransactions.bulkPut(schedSubTxsToPut);
						}
					})()
				);
			}

			if (finalWrites.length > 0) {
				await Promise.all(finalWrites);
			}
		});
		const dbTxMs = performance.now() - dbTxStart;
		const preTxMs = Math.max(0, dbTxStart - ingestStart);

		if (shieldedCellCount > 0) {
			telemetryService.record({
				world: 'content',
				kind: 'event',
				scope: 'emberSync',
				name: 'sync.shield_recent_edit',
				meta: {
					source: String(source || 'unknown'),
					shieldedCells: shieldedCellCount
				}
			});
		}
		if (rtaPreservedMonths > 0) {
			telemetryService.record({
				world: 'content',
				kind: 'event',
				scope: 'emberSync',
				name: 'sync.shield_rta_preserved',
				meta: {
					source: String(source || 'unknown'),
					preservedMonths: rtaPreservedMonths
				}
			});
		}

		const nowMs = Date.now();
		if (isUndoRedoSource) {
			this.lastUndoRedoTs = nowMs;
		}
		const isPostUndoXhr =
			source === 'xhr_intercept' &&
			this.lastUndoRedoTs > 0 &&
			nowMs - this.lastUndoRedoTs < 5_000 &&
			(mcbs.length > 0 ||
				mcbcs.length > 0 ||
				monthlyBudgets.length > 0 ||
				monthlyBudgetCalculations.length > 0);
		if (isUndoRedoSource || isPostUndoXhr) {
			const today = new Date();
			const curMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
			let minOffset: number | null = null;
			let maxOffset: number | null = null;
			const offsetSource =
				committedMetadataDelta.length > 0 ? committedMetadataDelta : committedBudgetsDelta;
			for (let i = 0; i < offsetSource.length; i++) {
				const mStr = offsetSource[i].month;
				if (!mStr) continue;
				const off = monthOffsetFrom(mStr, curMonth);
				if (minOffset === null || off < minOffset) minOffset = off;
				if (maxOffset === null || off > maxOffset) maxOffset = off;
			}
			telemetryService.record({
				world: 'content',
				kind: 'event',
				scope: 'emberSync',
				name: 'sync.undo_redo_meta_trace',
				meta: {
					source: String(source || 'unknown'),
					scopedUndo: isScopedUndoBudgetPropagation,
					mcbs: mcbs.length,
					mcbcs: mcbcs.length,
					mb: monthlyBudgets.length,
					mbcal: monthlyBudgetCalculations.length,
					metaPut: committedMetadataDelta.length,
					minOffset,
					maxOffset,
					shielded: shieldedCellCount,
					rtaPreserved: rtaPreservedMonths
				}
			});
		}

		const hasNativeGroupTransitions =
			shouldTrackNativeGroupTransitions &&
			(nativeGroupTransitions.createdIds.length > 0 ||
				nativeGroupTransitions.moved.length > 0 ||
				nativeGroupTransitions.hidden.length > 0 ||
				nativeGroupTransitions.unhidden.length > 0 ||
				nativeGroupTransitions.deleted.length > 0);
		if (hasNativeGroupTransitions && this.onGroupCompanionReconcile && incomingId) {
			void this.reconcileNativeGroupTransitions(incomingId, nativeGroupTransitions).catch((err) => {
				log.warn('ingest.group_companion_reconcile_failed', { reason: String(err) });
			});
		}

		if (isBackfillChunk) {
			if (hasDBChanges) {
				this.mergePendingBackfillScopes(incomingId, changedScopes);
				log.debug('ingest.backfill_chunk_coalesced', { syncType });
			}
		} else {
			const hadPendingBackfillScopes = this.pendingBackfillScopesByBudget.has(incomingId);
			const effectiveScopes = this.consumeMergedBackfillScopes(
				incomingId,
				hasDBChanges ? changedScopes : undefined
			);
			if (effectiveScopes) {
				log.debug('ingest.db_transaction_complete', { syncType });

				// Notify budgetRepository (and any other listeners) that DB data changed.
				// Dexie 4's liveQuery storagemutated event is unreliable in Chrome extension
				// content scripts, so we dispatch an explicit event after the transaction commits.
				if (typeof window !== 'undefined') {
					const totalDeltaRows =
						committedBudgetsDelta.length +
						committedMetadataDelta.length +
						txsToPut.length +
						txsToDelete.length +
						subTxsToPut.length;
					const canEmitDeltaPatch =
						hasDBChanges &&
						!hadPendingBackfillScopes &&
						(isPureDelta || syncType === 'soc_reconcile' || isUndoRedoSource) &&
						!isBudgetSwitch &&
						!isFullSnapshot &&
						!effectiveScopes.groups &&
						!effectiveScopes.categories &&
						!effectiveScopes.scheduled &&
						txsToDelete.length <= 50 &&
						subTxsToPut.length <= 50 &&
						subTxsToDelete.length === 0 &&
						convertedSchedTxIds.length === 0 &&
						txsToPut.length <= 50 &&
						(syncType === 'soc_reconcile'
							? totalDeltaRows <= 50
							: committedBudgetsDelta.length <= 200 && committedMetadataDelta.length <= 36) &&
						totalDeltaRows > 0;
					const txsDeletedDelta =
						canEmitDeltaPatch && txsToDelete.length > 0
							? txsToDelete.map((id) => {
									const prev = existingTxsMap.get(id);
									return {
										id,
										category_id: prev?.category_id ?? null,
										date: prev?.date
									};
								})
							: undefined;
					const subTxsPutDelta =
						canEmitDeltaPatch && subTxsToPut.length > 0
							? subTxsToPut.map((st) => {
									const parent =
										txsToPut.find((t) => t.id === st.transaction_id) ||
										existingTxsMap.get(st.transaction_id);
									return {
										id: st.id,
										transaction_id: st.transaction_id,
										category_id: st.category_id,
										deleted: st.deleted,
										date: parent?.date
									};
								})
							: undefined;
					const totalTxPatchRows =
						txsToPut.length +
						txsToDelete.length +
						convertedSchedTxIds.length +
						subTxsToPut.length +
						subTxsToDelete.length;
					const txPatch: DbMutationTxPatch | undefined =
						hasDBChanges &&
						!hadPendingBackfillScopes &&
						!isBudgetSwitch &&
						!isFullSnapshot &&
						totalTxPatchRows > 0 &&
						totalTxPatchRows <= 250
							? {
									budgetId: incomingId,
									txsPut: txsToPut,
									txsDeletedIds:
										convertedSchedTxIds.length > 0
											? [...txsToDelete, ...convertedSchedTxIds]
											: txsToDelete,
									subTxsPut: subTxsToPut,
									subTxsDeletedIds: subTxsToDelete
								}
							: undefined;
					window.dispatchEvent(
						new CustomEvent('ynab-db-mutated', {
							detail: {
								scopes: effectiveScopes,
								immediate: source === 'native_write_ack' || isUndoRedoSource,
								...(canEmitDeltaPatch
									? {
											delta: {
												budgetId: incomingId,
												budgetsPut: committedBudgetsDelta,
												metadataPut: committedMetadataDelta,
												txsPut: txsToPut,
												...(txsDeletedDelta ? { txsDeleted: txsDeletedDelta } : {}),
												...(subTxsPutDelta ? { subTxsPut: subTxsPutDelta } : {})
											}
										}
									: {}),
								...(txPatch ? { txPatch } : {})
							}
						})
					);
				}
			} else {
				log.debug('ingest.db_transaction_no_changes', { syncType });
			}
		}

		const ingestMs = performance.now() - ingestStart;
		const scaleMeta = {
			syncType: String(syncType),
			source: String(source || 'unknown'),
			txMs: Math.round(dbTxMs * 10) / 10,
			queueWaitMs: Math.round(queueWaitMs * 10) / 10,
			preTxMs: Math.round(preTxMs * 10) / 10,
			txWaitMs: Math.round(dbTxWaitMs * 10) / 10,
			wroteBudgets: wroteBudgetsCount,
			wroteTxs: txsToPut.length,
			cats: bucketCount(subcategories.length || budgetRepository.categories.length, [50, 150]),
			txns: bucketCount(transactions.length, [1000, 10000]),
			months: bucketCount(budgetRepository.allMonths.length, [12, 36])
		};
		if (syncType === 'bootstrap' || syncType === 'backfill') {
			log.metric('perf.initial_hydrate_ms', ingestMs, scaleMeta);
		} else if (syncType === 'soc_reconcile') {
			log.metric('perf.soc_reconcile_ms', ingestMs, scaleMeta);
		} else {
			log.metric('perf.delta_sync_ms', ingestMs, scaleMeta);
		}

		// Refresh sync manager queue length if budget switch occurred or undo/redo cleared queued items
		if (clearedUndoQueueItems) {
			(this.onQueueChanged ?? this.onBudgetSwitched)?.();
		} else if (isBudgetSwitch) {
			this.onBudgetSwitched?.();
		}

		await handleSiblingCollision();

		// Mark that we have ingested real data successfully
		this.hasIngestedRealData = true;
		await this.persistBackfillWatermarkIfReady(incomingId, syncType, payload.backfillWatermarkMeta);
		this.saveSessionState(incomingId);

		// status is managed in handleExtensionMessage based on syncType
	}

	private async reconcileNativeGroupTransitions(
		budgetId: string,
		transitions: GroupCategoryTransitionBatch
	): Promise<void> {
		if (!this.onGroupCompanionReconcile) return;

		const touchedGroupIds = new Set<string>();
		for (const m of transitions.moved) {
			if (m.oldGroupId) touchedGroupIds.add(m.oldGroupId);
			if (m.newGroupId) touchedGroupIds.add(m.newGroupId);
		}
		for (const h of transitions.hidden) {
			if (h.groupId) touchedGroupIds.add(h.groupId);
		}
		for (const u of transitions.unhidden) {
			if (u.groupId) touchedGroupIds.add(u.groupId);
		}
		for (const d of transitions.deleted) {
			if (d.groupId) touchedGroupIds.add(d.groupId);
		}
		const transitionCatIds = new Set<string>([
			...transitions.createdIds,
			...transitions.moved.map((m) => m.categoryId),
			...transitions.hidden.map((h) => h.categoryId),
			...transitions.unhidden.map((u) => u.categoryId)
		]);
		const tombstonedIds = this.tombstonedCatIdsByBudget.get(budgetId);
		const today = new Date();
		const currentMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

		const { allCats, budgetedMap } = await db.transaction(
			'r',
			[db.categories, db.monthly_budgets],
			async () => {
				if (transitions.createdIds.length > 0) {
					const createdRows = await db.categories.bulkGet(transitions.createdIds);
					for (const r of createdRows) {
						if (r && r.group_id && (!r.budget_id || r.budget_id === budgetId)) {
							touchedGroupIds.add(r.group_id);
						}
					}
				}
				const fetchedById = new Map<string, Category>();
				if (touchedGroupIds.size > 0) {
					const groupCatLists = await Promise.all(
						Array.from(touchedGroupIds).map((gid) =>
							db.categories.where('group_id').equals(gid).toArray()
						)
					);
					for (const list of groupCatLists) {
						for (const c of list) {
							if (c.budget_id && c.budget_id !== budgetId) continue;
							if (tombstonedIds?.has(c.category_id)) continue;
							fetchedById.set(c.category_id, c);
						}
					}
				}
				const missingCatIds = Array.from(transitionCatIds).filter((id) => !fetchedById.has(id));
				if (missingCatIds.length > 0) {
					const extra = await db.categories.bulkGet(missingCatIds);
					for (const c of extra) {
						if (
							c &&
							(!c.budget_id || c.budget_id === budgetId) &&
							!tombstonedIds?.has(c.category_id)
						) {
							fetchedById.set(c.category_id, c);
						}
					}
				}

				const cats = Array.from(fetchedById.values());
				const eventMonthsToRead = new Set<string>();
				const activeByGroup = new Map<string, Category[]>();
				for (const c of cats) {
					if (c.hidden || c.deleted || !c.group_id) continue;
					let list = activeByGroup.get(c.group_id);
					if (!list) {
						list = [];
						activeByGroup.set(c.group_id, list);
					}
					list.push(c);
				}
				for (const groupCats of activeByGroup.values()) {
					for (const ev of getGroupBudgetEvents(groupCats)) {
						if (ev.type === 'active' && ev.amount !== undefined && ev.month >= currentMonthPrefix) {
							eventMonthsToRead.add(`${ev.month}-01`);
						}
					}
				}

				const bMap = new Map<string, number>();
				if (eventMonthsToRead.size > 0 && cats.length > 0) {
					const keys: [string, string][] = [];
					for (const c of cats) {
						for (const mStr of eventMonthsToRead) {
							keys.push([c.category_id, mStr]);
						}
					}
					const bRows = await db.monthly_budgets.bulkGet(keys);
					for (const row of bRows) {
						if (row && (!row.budget_id || row.budget_id === budgetId)) {
							bMap.set(`${row.category_id}_${row.month}`, row.budgeted || 0);
						}
					}
				}

				return { allCats: cats, budgetedMap: bMap };
			}
		);

		const mutations = buildGroupTransitionReconcileMutations(
			transitions,
			allCats,
			currentMonthPrefix,
			(catId, monthDbStr) => budgetedMap.get(`${catId}_${monthDbStr}`) ?? 0
		);
		if (mutations.length > 0) {
			await this.onGroupCompanionReconcile(mutations);
		}
	}
}

export const emberSync = new EmberSyncManager();
