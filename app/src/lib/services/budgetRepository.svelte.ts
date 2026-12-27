import {
	db,
	isBudgetAssignmentItem,
	type Category,
	type CategoryGroup,
	type MonthlyBudget,
	type MonthlyMetadata,
	type Subtransaction,
	type SyncQueueItem,
	type Transaction
} from '../db';
import { browser } from '$app/environment';
import { adjustMonthStr, generateContinuousMonths } from '../utils';
import {
	adjustOptimisticGoalUnderFunded,
	computeCashOverspending,
	isGhostSyntheticBudgetRow
} from '../utils/budgetHorizon';
import { emberSync } from './emberSync.svelte';
import { subscribeBridgeMessage } from './bridgeBus';
import { createLogger } from './logger';
import { settingsService } from './settingsService.svelte';
import { roundToCent } from './targetAndAutoAssignEngine';
import { bucketCount } from './telemetry';
import { checkBudgetInvariants, emitUndoRtaCheckTelemetry } from './ynabInvariantMonitor';

export { adjustOptimisticGoalUnderFunded, computeCashOverspending, isGhostSyntheticBudgetRow };

const log = createLogger('budgetRepository');

export interface ScheduledTransactionEntry {
	id: string;
	occurrence_id?: string;
	transaction_id?: string;
	category_id: string;
	date: string;
	amount: number;
	payee: string;
	memo: string;
	account_id?: string | null;
	deleted?: boolean;
	isSubtransaction?: boolean;
	frequency?: string | null;
	upcoming_instances?: string[];
}

export interface UncategorizedTransactionEntry {
	id: string;
	date: string;
	amount: number;
	payee: string;
	memo: string;
	parentDeleted?: boolean;
	parentPending?: boolean;
	accountId?: string | null;
}

export function setEmberSyncMode(enabled: boolean) {
	budgetRepository.isEmberSyncMode = enabled;
	if (enabled && browser) {
		(window as unknown as { isEmberSyncMode?: boolean }).isEmberSyncMode = true;
		// initialize() registers the YNAB_EXT_MESSAGE listener.
		// FETCH_BUDGET is sent only after page_script.js signals PAGE_SCRIPT_READY,
		// ensuring the XHR interceptor is installed before we request data.
		emberSync.initialize();
	}
}

function addMonthsClamped(date: Date, monthsToAdd: number, anchorDay: number) {
	const totalMonths = date.getFullYear() * 12 + date.getMonth() + monthsToAdd;
	const newYear = Math.floor(totalMonths / 12);
	const newMonth = ((totalMonths % 12) + 12) % 12;
	const lastDay = new Date(newYear, newMonth + 1, 0).getDate();
	date.setFullYear(newYear, newMonth, Math.min(anchorDay, lastDay));
}

export function getNextOccurrence(
	dateStr: string,
	frequency: string | null | undefined,
	startDateStr?: string | null
): string {
	if (!dateStr || !frequency) return '';
	const date = new Date(dateStr + 'T00:00:00');
	const anchorDay = startDateStr
		? parseInt(startDateStr.split('-')[2], 10) || date.getDate()
		: date.getDate();

	switch (frequency) {
		case 'Daily':
			date.setDate(date.getDate() + 1);
			break;
		case 'Weekly':
			date.setDate(date.getDate() + 7);
			break;
		case 'EveryOtherWeek':
			date.setDate(date.getDate() + 14);
			break;
		case 'TwiceAMonth': {
			const baseAnchor = anchorDay > 15 ? anchorDay - 15 : anchorDay;
			const currentDay = date.getDate();

			if (currentDay <= baseAnchor) {
				const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
				date.setDate(Math.min(baseAnchor + 15, lastDay));
			} else {
				addMonthsClamped(date, 1, baseAnchor);
			}
			break;
		}
		case 'EveryFourWeeks':
			date.setDate(date.getDate() + 28);
			break;
		case 'Monthly':
			addMonthsClamped(date, 1, anchorDay);
			break;
		case 'EveryOtherMonth':
			addMonthsClamped(date, 2, anchorDay);
			break;
		case 'EveryThreeMonths':
			addMonthsClamped(date, 3, anchorDay);
			break;
		case 'EveryFourMonths':
			addMonthsClamped(date, 4, anchorDay);
			break;
		case 'SemiAnnually':
			addMonthsClamped(date, 6, anchorDay);
			break;
		case 'Yearly':
			addMonthsClamped(date, 12, anchorDay);
			break;
		case 'EveryOtherYear':
			addMonthsClamped(date, 24, anchorDay);
			break;
		default:
			return '';
	}

	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export type SyntheticMonthlyBudget = MonthlyBudget & {
	_syntheticFutureRollover?: boolean;
};

const FIXED_DAY_INTERVALS: Record<string, number> = {
	Daily: 1,
	Weekly: 7,
	EveryOtherWeek: 14,
	EveryFourWeeks: 28
};

const MAX_OCCURRENCE_SAFETY_CEILING = 36600;

function parseYmdToUtcDay(dateStr: string): number | null {
	if (!dateStr) return null;
	const parts = dateStr.split('-');
	if (parts.length !== 3) return null;
	const y = parseInt(parts[0], 10);
	const m = parseInt(parts[1], 10);
	const d = parseInt(parts[2], 10);
	if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
	return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function utcDayToYmd(utcDay: number): string {
	const d = new Date(utcDay * 86_400_000);
	const y = d.getUTCFullYear();
	const m = String(d.getUTCMonth() + 1).padStart(2, '0');
	const day = String(d.getUTCDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

/**
 * Advances a recurring scheduled template anchored at `startDateStr` to the first occurrence
 * on or after `targetDateStr`. Fixed-day intervals advance in O(1) via UTC day-diff arithmetic;
 * calendar-month intervals advance with a date-diff-derived bound rather than an arbitrary 500 cap.
 */
export function advanceOccurrenceToDate(
	startDateStr: string,
	frequency: string | null | undefined,
	targetDateStr: string
): string {
	if (!startDateStr || !frequency || frequency === 'Once' || frequency === 'Never') {
		return startDateStr;
	}
	if (!targetDateStr || startDateStr >= targetDateStr) {
		return startDateStr;
	}

	const startUtcDay = parseYmdToUtcDay(startDateStr);
	const targetUtcDay = parseYmdToUtcDay(targetDateStr);
	const stepDays = FIXED_DAY_INTERVALS[frequency];

	if (stepDays !== undefined && startUtcDay !== null && targetUtcDay !== null) {
		const diffDays = targetUtcDay - startUtcDay;
		if (diffDays <= 0) return startDateStr;
		const steps = Math.ceil(diffDays / stepDays);
		return utcDayToYmd(startUtcDay + steps * stepDays);
	}

	const maxAdvanceSteps =
		startUtcDay !== null && targetUtcDay !== null && targetUtcDay > startUtcDay
			? Math.min(MAX_OCCURRENCE_SAFETY_CEILING, Math.ceil((targetUtcDay - startUtcDay) / 14) + 4)
			: 2000;

	let curDate = startDateStr;
	let steps = 0;
	while (curDate && curDate < targetDateStr && steps < maxAdvanceSteps) {
		const next = getNextOccurrence(curDate, frequency, startDateStr);
		if (!next || next <= curDate) break;
		curDate = next;
		steps++;
	}
	return curDate;
}

/**
 * Generates all scheduled transaction occurrence dates (YYYY-MM-DD) within
 * `[minEmitDateStr, horizonDateStr]`, advancing recurring templates to `todayStr` first.
 * Iteration limits are derived from `horizonDateStr` so Daily schedules never truncate at 100 days.
 */
export function generateScheduledOccurrences(
	startDateStr: string,
	frequency: string | null | undefined,
	todayStr: string,
	minEmitDateStr: string,
	horizonDateStr: string
): string[] {
	if (!startDateStr || !horizonDateStr) return [];
	const isSingleInstance = !frequency || frequency === 'Once' || frequency === 'Never';
	let curDate = isSingleInstance
		? startDateStr
		: advanceOccurrenceToDate(startDateStr, frequency, todayStr);

	if (!curDate || curDate > horizonDateStr) return [];

	const startUtcDay = parseYmdToUtcDay(curDate);
	const horizonUtcDay = parseYmdToUtcDay(horizonDateStr);
	const maxOccurrences =
		startUtcDay !== null && horizonUtcDay !== null && horizonUtcDay >= startUtcDay
			? Math.min(MAX_OCCURRENCE_SAFETY_CEILING, horizonUtcDay - startUtcDay + 1)
			: 1;

	const occurrences: string[] = [];
	let count = 0;
	while (curDate && curDate <= horizonDateStr && count < maxOccurrences) {
		if (curDate >= minEmitDateStr) {
			occurrences.push(curDate);
		}
		if (isSingleInstance) {
			break;
		}
		const next = getNextOccurrence(curDate, frequency, startDateStr);
		if (!next || next <= curDate) {
			break;
		}
		curDate = next;
		count++;
	}
	return occurrences;
}

/**
 * Synthesizes baseline rollover MonthlyBudget rows for unmaterialized current/future months
 * (`>= minSyntheticMonth`) in `allMonthsSorted`, carrying forward `Math.max(0, prevBalance)`
 * month-by-month so both raw balances and scheduled projections share accurate positive rollovers.
 */
export function synthesizeFutureRolloverBudgets(
	budgets: MonthlyBudget[],
	allMonthsSorted: string[],
	minSyntheticMonth: string,
	activeBudgetId: string,
	activeCategoryIds?: Iterable<string>
): SyntheticMonthlyBudget[] {
	if (budgets.length === 0 || allMonthsSorted.length === 0) return [];

	const futureMonths = allMonthsSorted.filter((m) => m >= minSyntheticMonth);
	if (futureMonths.length === 0) return [];

	const allowedSet = activeCategoryIds ? new Set<string>(activeCategoryIds) : null;
	const existingByKey = new Map<string, MonthlyBudget>();
	const seedBeforeWindow = new Map<string, { month: string; balance: number }>();
	const candidateCategoryIds = new Set<string>();

	for (const b of budgets) {
		if (allowedSet && !allowedSet.has(b.category_id)) continue;
		candidateCategoryIds.add(b.category_id);
		existingByKey.set(`${b.category_id}_${b.month}`, b);

		if (b.month < minSyntheticMonth) {
			const prevSeed = seedBeforeWindow.get(b.category_id);
			if (!prevSeed || b.month > prevSeed.month) {
				seedBeforeWindow.set(b.category_id, { month: b.month, balance: b.balance });
			}
		}
	}

	const synthesized: SyntheticMonthlyBudget[] = [];
	for (const catId of candidateCategoryIds) {
		const seed = seedBeforeWindow.get(catId);
		let seen = seed !== undefined;
		let prevBalance = seed ? roundToCent(seed.balance) : 0;

		for (const m of futureMonths) {
			const existing = existingByKey.get(`${catId}_${m}`);
			if (existing) {
				seen = true;
				prevBalance = roundToCent(existing.balance);
			} else if (seen) {
				const rollover = Math.max(0, prevBalance);
				synthesized.push({
					category_id: catId,
					budget_id: activeBudgetId || undefined,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: rollover,
					_syntheticFutureRollover: true
				});
				prevBalance = rollover;
			}
		}
	}

	return synthesized;
}

export interface DbMutationScopes {
	full?: boolean;
	categories?: boolean;
	groups?: boolean;
	budgets?: boolean;
	metadata?: boolean;
	transactions?: boolean;
	scheduled?: boolean;
}

export interface DbMutationDelta {
	budgetId: string;
	budgetsPut: MonthlyBudget[];
	metadataPut: MonthlyMetadata[];
	txsPut?: Transaction[];
	txsDeleted?: Array<{ id: string; category_id?: string | null; date?: string }>;
	subTxsPut?: Array<{
		id: string;
		transaction_id: string;
		category_id?: string | null;
		deleted?: boolean;
		date?: string;
	}>;
}

export interface DbMutationTxPatch {
	budgetId: string;
	txsPut: Transaction[];
	txsDeletedIds: string[];
	subTxsPut: Subtransaction[];
	subTxsDeletedIds: string[];
}

function applyBudgetDeltaToCollections(
	budgetsMap: Map<string, MonthlyBudget>,
	budgetsList: MonthlyBudget[],
	metadataByMonth: Map<string, MonthlyMetadata>,
	allMonthsSorted: string[],
	activeBudgetId: string,
	categoryId: string,
	month: string,
	newBudgeted: number,
	budgetedTotals?: Record<string, number>,
	overspendingTotals?: Record<string, number>,
	budgetsIdxMap?: Map<string, number>,
	metadataList?: MonthlyMetadata[],
	metadataIdxMap?: Map<string, number>
): boolean {
	const roundedNew = roundToCent(newBudgeted);
	const key = `${categoryId}_${month}`;
	let target = budgetsMap.get(key);
	const oldBudgeted = target ? roundToCent(target.budgeted) : 0;
	const diff = roundToCent(roundedNew - oldBudgeted);
	if (Math.abs(diff) < 0.001) return false;

	const cloneBudgetInPlace = (bKey: string, existing: MonthlyBudget): MonthlyBudget => {
		const cloned: MonthlyBudget = { ...existing };
		budgetsMap.set(bKey, cloned);
		if (budgetsIdxMap) {
			const idx = budgetsIdxMap.get(bKey);
			if (idx !== undefined) {
				budgetsList[idx] = cloned;
			}
		} else {
			const idx = budgetsList.indexOf(existing);
			if (idx !== -1) {
				budgetsList[idx] = cloned;
			}
		}
		return cloned;
	};

	const cloneMetaInPlace = (mKey: string, existing: MonthlyMetadata): MonthlyMetadata => {
		const cloned: MonthlyMetadata = { ...existing };
		metadataByMonth.set(mKey, cloned);
		if (metadataList) {
			if (metadataIdxMap) {
				const idx = metadataIdxMap.get(mKey);
				if (idx !== undefined) {
					metadataList[idx] = cloned;
				}
			} else {
				const idx = metadataList.indexOf(existing);
				if (idx !== -1) {
					metadataList[idx] = cloned;
				}
			}
		}
		return cloned;
	};

	if (!target) {
		const prevMonth = adjustMonthStr(month, -1);
		const prevB = budgetsMap.get(`${categoryId}_${prevMonth}`);
		const rollover = prevB ? Math.max(0, roundToCent(prevB.balance)) : 0;
		target = {
			category_id: categoryId,
			budget_id: activeBudgetId || undefined,
			month,
			budgeted: roundedNew,
			activity: 0,
			balance: rollover,
			goal_under_funded: null
		};
		const newIdx = budgetsList.length;
		budgetsList.push(target);
		budgetsMap.set(key, target);
		budgetsIdxMap?.set(key, newIdx);
	} else {
		target = cloneBudgetInPlace(key, target);
		adjustOptimisticGoalUnderFunded(target, oldBudgeted, roundedNew);
		target.budgeted = roundedNew;
		delete (target as SyntheticMonthlyBudget)._syntheticFutureRollover;
	}

	const cashOverDeltaByMonth = new Map<string, number>();
	const recordCashOverDelta = (
		mStr: string,
		oldBal: number,
		newBal: number,
		creditOutflows: number | null | undefined
	) => {
		const cashOverDelta = roundToCent(
			computeCashOverspending(newBal, creditOutflows) -
				computeCashOverspending(oldBal, creditOutflows)
		);
		if (Math.abs(cashOverDelta) >= 0.005) {
			cashOverDeltaByMonth.set(
				mStr,
				roundToCent((cashOverDeltaByMonth.get(mStr) || 0) + cashOverDelta)
			);
		}
	};

	const editMonthIdx = allMonthsSorted.indexOf(month);
	if (editMonthIdx === -1) {
		const oldBal = roundToCent(target.balance);
		const newBal = roundToCent(oldBal + diff);
		target.balance = newBal;
		recordCashOverDelta(month, oldBal, newBal, target.credit_outflows);
		if (overspendingTotals) {
			const oldOver = oldBal < -0.005 ? Math.abs(oldBal) : 0;
			const newOver = newBal < -0.005 ? Math.abs(newBal) : 0;
			const overDiff = roundToCent(newOver - oldOver);
			if (Math.abs(overDiff) >= 0.005) {
				overspendingTotals[month] = Math.max(
					0,
					roundToCent((overspendingTotals[month] || 0) + overDiff)
				);
			}
		}
	} else {
		let incomingDelta = diff;
		for (let i = editMonthIdx; i < allMonthsSorted.length; i++) {
			const m = allMonthsSorted[i];
			const bKey = `${categoryId}_${m}`;
			let b = budgetsMap.get(bKey);

			const needsGoalClear =
				i > editMonthIdx &&
				b &&
				(b.goal_under_funded !== null ||
					b.goal_percentage_complete !== null ||
					b.goal_overall_funded !== null ||
					b.goal_overall_left !== null);

			if (b && i > editMonthIdx && (needsGoalClear || Math.abs(incomingDelta) >= 0.001)) {
				b = cloneBudgetInPlace(bKey, b);
			}

			if (i > editMonthIdx && b) {
				b.goal_under_funded = null;
				b.goal_percentage_complete = null;
				b.goal_overall_funded = null;
				b.goal_overall_left = null;
			}

			if (Math.abs(incomingDelta) < 0.001) {
				continue;
			}

			if (b) {
				const oldBal = roundToCent(b.balance);
				const newBal = roundToCent(oldBal + incomingDelta);
				b.balance = newBal;
				recordCashOverDelta(m, oldBal, newBal, b.credit_outflows);
				if (overspendingTotals) {
					const oldOver = oldBal < -0.005 ? Math.abs(oldBal) : 0;
					const newOver = newBal < -0.005 ? Math.abs(newBal) : 0;
					const overDiff = roundToCent(newOver - oldOver);
					if (Math.abs(overDiff) >= 0.005) {
						overspendingTotals[m] = Math.max(
							0,
							roundToCent((overspendingTotals[m] || 0) + overDiff)
						);
					}
				}
				incomingDelta = roundToCent(Math.max(0, newBal) - Math.max(0, oldBal));
			} else if (i > editMonthIdx) {
				const prevM = allMonthsSorted[i - 1];
				const prevB = budgetsMap.get(`${categoryId}_${prevM}`);
				const newBal = prevB ? Math.max(0, roundToCent(prevB.balance)) : Math.max(0, incomingDelta);
				const oldBal = Math.max(0, roundToCent(newBal - incomingDelta));
				b = {
					category_id: categoryId,
					budget_id: activeBudgetId || undefined,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: newBal,
					goal_under_funded: null
				};
				const newIdx = budgetsList.length;
				budgetsList.push(b);
				budgetsMap.set(bKey, b);
				budgetsIdxMap?.set(bKey, newIdx);
				incomingDelta = roundToCent(Math.max(0, newBal) - Math.max(0, oldBal));
			}
		}
	}

	for (const [m, rawMeta] of Array.from(metadataByMonth.entries())) {
		if (m === month) {
			const meta = cloneMetaInPlace(m, rawMeta);
			meta.budgeted = roundToCent((meta.budgeted || 0) + diff);
			meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - diff);
			if (meta.available_to_budget !== undefined) {
				meta.available_to_budget = roundToCent((meta.available_to_budget || 0) - diff);
			}
		} else if (m > month) {
			const meta = cloneMetaInPlace(m, rawMeta);
			meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - diff);
			if (meta.available_to_budget !== undefined) {
				meta.available_to_budget = roundToCent((meta.available_to_budget || 0) - diff);
			}
		}
	}

	for (const [overMonth, overDelta] of cashOverDeltaByMonth.entries()) {
		if (Math.abs(overDelta) < 0.005) continue;
		const existingOverMeta = metadataByMonth.get(overMonth);
		if (existingOverMeta && existingOverMeta.over_spent !== undefined) {
			const overMeta = cloneMetaInPlace(overMonth, existingOverMeta);
			const nextAbs = Math.max(0, roundToCent(Math.abs(overMeta.over_spent || 0) + overDelta));
			overMeta.over_spent = nextAbs < 0.005 ? 0 : -nextAbs;
		}
		for (const [k, rawMeta] of Array.from(metadataByMonth.entries())) {
			if (k > overMonth) {
				const meta = cloneMetaInPlace(k, rawMeta);
				meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - overDelta);
				if (meta.available_to_budget !== undefined) {
					meta.available_to_budget = roundToCent((meta.available_to_budget || 0) - overDelta);
				}
			}
		}
	}

	if (budgetedTotals) {
		budgetedTotals[month] = roundToCent((budgetedTotals[month] || 0) + diff);
	}

	return true;
}

class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
	private readonly map: Map<K, V>;

	constructor(map: Map<K, V>) {
		this.map = map;
	}

	get size(): number {
		return this.map.size;
	}

	get(key: K): V | undefined {
		return this.map.get(key);
	}

	has(key: K): boolean {
		return this.map.has(key);
	}

	forEach(callbackfn: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
		this.map.forEach((v, k) => callbackfn.call(thisArg, v, k, this));
	}

	entries(): MapIterator<[K, V]> {
		return this.map.entries();
	}

	keys(): MapIterator<K> {
		return this.map.keys();
	}

	values(): MapIterator<V> {
		return this.map.values();
	}

	[Symbol.iterator](): MapIterator<[K, V]> {
		return this.map[Symbol.iterator]();
	}
}

function resolvePriorRolloverBalance(
	categoryId: string,
	month: string,
	lookupByKey: ReadonlyMap<string, MonthlyBudget>,
	fallbackRows: readonly MonthlyBudget[],
	activeBudgetId?: string
): number {
	const existingSame = lookupByKey.get(`${categoryId}_${month}`);
	if (existingSame) {
		return Math.max(0, roundToCent(existingSame.balance));
	}
	let bestMonth = '';
	let bestBalance = 0;
	for (let i = 0; i < fallbackRows.length; i++) {
		const row = fallbackRows[i];
		if (row.category_id !== categoryId || row.month >= month) continue;
		if (activeBudgetId && row.budget_id && row.budget_id !== activeBudgetId) continue;
		if (row.month > bestMonth) {
			bestMonth = row.month;
			bestBalance = row.balance;
		}
	}
	return bestMonth ? Math.max(0, roundToCent(bestBalance)) : 0;
}

class BudgetRepository {
	isEmberSyncMode = $state(
		typeof window !== 'undefined' &&
			(window.location.hostname.includes('ynab.com') ||
				Boolean((window as unknown as { isEmberSyncMode?: boolean }).isEmberSyncMode))
	);
	_categories = $state.raw<Category[]>([]);
	_groups = $state.raw<CategoryGroup[]>([]);
	_monthlyBudgets = $state.raw<MonthlyBudget[]>([]);
	_monthlyMetadataList = $state.raw<MonthlyMetadata[]>([]);
	_syncQueue = $state.raw<SyncQueueItem[]>([]);
	_allMonths = $state.raw<string[]>([]);
	_monthlyBudgetedTotals = $state.raw<Record<string, number>>({});
	_monthlyOverspendingTotals = $state.raw<Record<string, number>>({});
	_scheduledTransactions = $state.raw<ScheduledTransactionEntry[]>([]);
	_uncategorizedTransactions = $state.raw<UncategorizedTransactionEntry[]>([]);
	_loading = $state(true);
	_dbVersion = $state(0);
	_activityHasTransactions = $state.raw(new Set<string>());
	private _budgetIdxByKey = new Map<string, number>();
	private _budgetsByKey = new Map<string, MonthlyBudget>();
	private _monthlyBudgetsByKeyView = $state.raw<ReadonlyMap<string, MonthlyBudget>>(
		new ReadonlyMapView(this._budgetsByKey)
	);
	private _categoryBudgetRevsMap = new Map<string, number>();
	private _categoryBudgetRevsView = $state.raw<ReadonlyMap<string, number>>(
		new ReadonlyMapView(this._categoryBudgetRevsMap)
	);
	_fullRefreshRev = $state(0);
	private _metaIdxByMonth = new Map<string, number>();
	private _hasHydratedHistoryForBudget: string | null = null;
	private _loadedHistoricalMonths = new Set<string>();
	private _loadedActiveCutoff: string | null = null;
	private _loadedBudgetId: string | null = null;
	private _historicalBudgetsCache: MonthlyBudget[] = [];
	private _historicalBudgetedTotals: Record<string, number> = {};
	private _historicalOverspendingTotals: Record<string, number> = {};
	private _companionActivated = false;
	private _deferredWhileInactive = false;
	private _deferredTxHydrationTimer: ReturnType<typeof setTimeout> | null = null;
	private _activeWindowTxsById = new Map<string, Transaction>();
	private _activeWindowSubtxsById = new Map<string, Subtransaction>();
	private _txCacheBudgetId: string | null = null;
	private _txCacheCutoff: string | null = null;
	private _txCachePatchedPendingRefresh = false;

	public isCompanionViewActive(): boolean {
		if (!this.isEmberSyncMode) return true;
		if (typeof document !== 'undefined') {
			const container = document.getElementById('ynab-advanced-plan-container');
			if (container) {
				return container.style.visibility === 'visible';
			}
		}
		if (this._companionActivated) return true;
		if (typeof window !== 'undefined' && window.location?.hash?.includes('advanced')) {
			return true;
		}
		return false;
	}

	private applyTxPatchToMemoryCache(patch: DbMutationTxPatch): boolean {
		if (
			!patch ||
			!patch.budgetId ||
			this._txCacheBudgetId !== patch.budgetId ||
			!this._txCacheCutoff
		) {
			return false;
		}
		const cutoff = this._txCacheCutoff;
		for (const id of patch.txsDeletedIds) {
			this._activeWindowTxsById.delete(id);
		}
		for (const tx of patch.txsPut) {
			if (!tx?.id) continue;
			if (tx.deleted || (tx.date && tx.date < cutoff)) {
				this._activeWindowTxsById.delete(tx.id);
			} else {
				this._activeWindowTxsById.set(tx.id, tx);
			}
		}
		for (const subId of patch.subTxsDeletedIds) {
			this._activeWindowSubtxsById.delete(subId);
		}
		for (const st of patch.subTxsPut) {
			if (!st?.id) continue;
			if (st.deleted) {
				this._activeWindowSubtxsById.delete(st.id);
			} else {
				this._activeWindowSubtxsById.set(st.id, st);
			}
		}
		return true;
	}

	private refreshBudgetsByKeyView() {
		this._monthlyBudgetsByKeyView = new ReadonlyMapView(this._budgetsByKey);
	}

	private bumpCategoryBudgetRevs(categoryIds: Iterable<string>) {
		let changed = false;
		for (const catId of categoryIds) {
			if (!catId) continue;
			this._categoryBudgetRevsMap.set(catId, (this._categoryBudgetRevsMap.get(catId) ?? 0) + 1);
			changed = true;
		}
		if (changed) {
			this._categoryBudgetRevsView = new ReadonlyMapView(this._categoryBudgetRevsMap);
		}
	}

	private rebuildBudgetIndex(budgets: MonthlyBudget[]) {
		this._budgetIdxByKey.clear();
		this._budgetsByKey.clear();
		for (let i = 0; i < budgets.length; i++) {
			const b = budgets[i];
			const key = `${b.category_id}_${b.month}`;
			this._budgetIdxByKey.set(key, i);
			this._budgetsByKey.set(key, b);
		}
		this.refreshBudgetsByKeyView();
	}

	private rebuildMetaIndex(metadataList: MonthlyMetadata[]) {
		this._metaIdxByMonth.clear();
		for (let i = 0; i < metadataList.length; i++) {
			this._metaIdxByMonth.set(metadataList[i].month, i);
		}
	}

	public clearInMemoryState() {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._hydrationTimer) {
			clearTimeout(this._hydrationTimer);
			this._hydrationTimer = null;
		}
		if (this._deferredTxHydrationTimer) {
			clearTimeout(this._deferredTxHydrationTimer);
			this._deferredTxHydrationTimer = null;
		}
		this._isHydratingHistory = false;
		this._hasHydratedHistoryForBudget = null;
		this._loadedHistoricalMonths.clear();
		this._loadedActiveCutoff = null;
		this._loadedBudgetId = null;
		this._historicalBudgetsCache = [];
		this._historicalBudgetedTotals = {};
		this._historicalOverspendingTotals = {};
		this._activeWindowTxsById.clear();
		this._activeWindowSubtxsById.clear();
		this._txCacheBudgetId = null;
		this._txCacheCutoff = null;
		this._txCachePatchedPendingRefresh = false;
		this._budgetIdxByKey.clear();
		this._budgetsByKey.clear();
		this.refreshBudgetsByKeyView();
		this._categoryBudgetRevsMap.clear();
		this._categoryBudgetRevsView = new ReadonlyMapView(this._categoryBudgetRevsMap);
		this._fullRefreshRev++;
		this._metaIdxByMonth.clear();
		this._pendingRefreshAgain = false;
		this._pendingRefreshScopes = { full: true };
		this._categories = [];
		this._groups = [];
		this._monthlyBudgets = [];
		this._monthlyBudgetedTotals = {};
		this._monthlyOverspendingTotals = {};
		this._monthlyMetadataList = [];
		this._scheduledTransactions = [];
		this._uncategorizedTransactions = [];
		this._activityHasTransactions = new Set<string>();
		this._loading = true;
	}

	private _refreshTimeout: ReturnType<typeof setTimeout> | null = null;
	private _hydrationTimer: ReturnType<typeof setTimeout> | null = null;
	private _isRefreshing = false;
	private _pendingRefreshAgain = false;
	private _pendingRefreshScopes: DbMutationScopes = { full: true };

	private readonly handleDbMutated = (e: Event) => {
		log.debug('repository.db_mutated_event');
		this._dbVersion++;
		const detail = (
			e as CustomEvent<{
				scopes?: DbMutationScopes;
				immediate?: boolean;
				delta?: DbMutationDelta;
				txPatch?: DbMutationTxPatch;
			}>
		).detail;
		if (!this.isCompanionViewActive()) {
			this._txCachePatchedPendingRefresh = false;
			if (detail?.scopes) {
				this.mergeRefreshScopes(detail.scopes);
			} else {
				this._pendingRefreshScopes.full = true;
			}
			this._deferredWhileInactive = true;
			return;
		}
		if (detail?.delta && this.applyCommittedDelta(detail.delta)) {
			if (detail.txPatch) {
				this.applyTxPatchToMemoryCache(detail.txPatch);
			}
			return;
		}
		const hadPendingUnpatchedTxScope = Boolean(
			this._pendingRefreshScopes.full ||
			(this._pendingRefreshScopes.transactions && !this._txCachePatchedPendingRefresh)
		);
		if (detail?.txPatch && !hadPendingUnpatchedTxScope && !detail?.scopes?.full) {
			if (this.applyTxPatchToMemoryCache(detail.txPatch)) {
				this._txCachePatchedPendingRefresh = true;
			} else {
				this._txCachePatchedPendingRefresh = false;
			}
		} else if (!detail?.scopes || detail.scopes.full || detail.scopes.transactions) {
			this._txCachePatchedPendingRefresh = false;
		}
		if (detail?.scopes) {
			this.mergeRefreshScopes(detail.scopes);
		} else {
			this._pendingRefreshScopes.full = true;
		}
		this.scheduleRefresh(detail?.immediate ? 10 : 60);
	};

	constructor() {
		log.debug('repository.constructor');
		if (browser) {
			if (import.meta.env.DEV) {
				(window as unknown as { db?: typeof db }).db = db;
			}
			subscribeBridgeMessage((detail) => {
				if (detail?.type === 'ACTIVATED') {
					this._companionActivated = true;
					if (this._loading || this._deferredWhileInactive) {
						void this.activateCompanionHydration();
					}
				}
			});
			void this.initialize();

			// Listen for explicit DB mutation events from emberSync.
			// Try zero-IDB incremental patching first for clean small deltas before falling back to refreshAllFromDB.
			window.addEventListener('ynab-db-mutated', this.handleDbMutated);
		}
	}

	private mergeRefreshScopes(s: DbMutationScopes) {
		if (s.full) {
			this._pendingRefreshScopes.full = true;
			return;
		}
		if (!this._pendingRefreshScopes.full) {
			this._pendingRefreshScopes.categories ||= Boolean(s.categories);
			this._pendingRefreshScopes.groups ||= Boolean(s.groups);
			this._pendingRefreshScopes.budgets ||= Boolean(s.budgets);
			this._pendingRefreshScopes.metadata ||= Boolean(s.metadata);
			this._pendingRefreshScopes.transactions ||= Boolean(s.transactions);
			this._pendingRefreshScopes.scheduled ||= Boolean(s.scheduled);
		}
	}

	public applyCommittedDelta(delta: DbMutationDelta): boolean {
		if (!delta || !delta.budgetId) return false;
		if (
			this._loading ||
			this._isRefreshing ||
			this._refreshTimeout !== null ||
			!this._loadedBudgetId ||
			delta.budgetId !== this._loadedBudgetId ||
			!this._loadedActiveCutoff
		) {
			return false;
		}
		if (
			this._deferredTxHydrationTimer !== null &&
			((delta.txsPut?.length ?? 0) > 0 ||
				(delta.txsDeleted?.length ?? 0) > 0 ||
				(delta.subTxsPut?.length ?? 0) > 0)
		) {
			return false;
		}

		const activeCutoff = this._loadedActiveCutoff;
		const budgetsPutByKey = new Map<string, MonthlyBudget>();
		for (const b of delta.budgetsPut) {
			budgetsPutByKey.set(`${b.category_id}_${b.month}`, b);
		}

		// Bail to full refresh if any non-assignment operation is queued or any queued/recent edit conflicts
		for (const qi of this._syncQueue) {
			if (qi.budget_id && qi.budget_id !== delta.budgetId) continue;
			if (qi.status !== 'pending' && qi.status !== 'syncing') continue;
			if (!isBudgetAssignmentItem(qi)) return false;
			if (qi.budgeted !== undefined && qi.category_id && qi.month) {
				const putRow = budgetsPutByKey.get(`${qi.category_id}_${qi.month}`);
				if (putRow) {
					if (Math.abs(putRow.budgeted - qi.budgeted) > 0.005) return false;
				} else if (delta.metadataPut.some((m) => m.month >= qi.month)) {
					return false;
				}
			}
		}

		for (const edit of emberSync.getActiveRecentEdits(delta.budgetId)) {
			const putRow = budgetsPutByKey.get(`${edit.categoryId}_${edit.month}`);
			if (putRow) {
				if (Math.abs(putRow.budgeted - edit.budgeted) > 0.005) return false;
			} else if (delta.metadataPut.some((m) => m.month >= edit.month)) {
				return false;
			}
		}

		const txsPut = delta.txsPut ?? [];
		const txsDeleted = delta.txsDeleted ?? [];
		const subTxsPut = delta.subTxsPut ?? [];
		for (const t of txsPut) {
			if (
				!t.deleted &&
				!t.is_pending &&
				t.source !== 'matched_pending' &&
				t.source !== 'matched_import' &&
				!t.category_id &&
				!t.transfer_account_id
			) {
				return false;
			}
		}
		for (const st of subTxsPut) {
			if (!st.deleted && (!st.category_id || !st.date)) {
				return false;
			}
		}
		for (const dt of txsDeleted) {
			if (dt.category_id && dt.date) {
				const dMonth = dt.date.slice(0, 7) + '-01';
				const updatedBudget = budgetsPutByKey.get(`${dt.category_id}_${dMonth}`);
				// If deleting a categorized transaction dropped activity to 0 (or budget row wasn't updated),
				// fall back to refreshAllFromDB so _activityHasTransactions stays exact.
				if (!updatedBudget || Math.abs(updatedBudget.activity) <= 0.005) {
					return false;
				}
			}
		}

		const patchStart = performance.now();
		let touchedHorizonMonth: string | null = null;
		let minTouchedMonth: string | null = null;

		let nextBudgets = this._monthlyBudgets;
		let nextBudgetedTotals = this._monthlyBudgetedTotals;
		let nextOverspendingTotals = this._monthlyOverspendingTotals;

		if (delta.budgetsPut.length > 0) {
			nextBudgets = this._monthlyBudgets.slice();
			nextBudgetedTotals = { ...this._monthlyBudgetedTotals };
			nextOverspendingTotals = { ...this._monthlyOverspendingTotals };
			if (this._budgetIdxByKey.size !== nextBudgets.length && nextBudgets.length > 0) {
				this.rebuildBudgetIndex(nextBudgets);
			}
			const budgetIdxByKey = this._budgetIdxByKey;
			const touchedDeltaCatIds = new Set<string>();

			let histIdxByKey: Map<string, number> | null = null;
			for (const row of delta.budgetsPut) {
				if (!minTouchedMonth || row.month < minTouchedMonth) minTouchedMonth = row.month;
				if (!touchedHorizonMonth || row.month > touchedHorizonMonth)
					touchedHorizonMonth = row.month;

				const key = `${row.category_id}_${row.month}`;
				const existingIdx = budgetIdxByKey.get(key);
				const prev = existingIdx !== undefined ? nextBudgets[existingIdx] : undefined;

				const isLoadedHistorical =
					row.month < activeCutoff &&
					(this._hasHydratedHistoryForBudget === delta.budgetId ||
						this._loadedHistoricalMonths.has(row.month) ||
						existingIdx !== undefined);

				if (row.month < activeCutoff && !isLoadedHistorical) {
					continue;
				}

				if (existingIdx !== undefined) {
					nextBudgets[existingIdx] = row;
				} else {
					budgetIdxByKey.set(key, nextBudgets.length);
					nextBudgets.push(row);
				}
				this._budgetsByKey.set(key, row);
				touchedDeltaCatIds.add(row.category_id);

				const oldBudgeted = prev ? prev.budgeted : 0;
				const budgetDiff = roundToCent(row.budgeted - oldBudgeted);
				if (Math.abs(budgetDiff) > 0.0001) {
					nextBudgetedTotals[row.month] = roundToCent(
						(nextBudgetedTotals[row.month] || 0) + budgetDiff
					);
				}

				const oldOver = prev && prev.balance < -0.005 ? Math.abs(prev.balance) : 0;
				const newOver = row.balance < -0.005 ? Math.abs(row.balance) : 0;
				const overDiff = roundToCent(newOver - oldOver);
				if (Math.abs(overDiff) > 0.0001) {
					nextOverspendingTotals[row.month] = Math.max(
						0,
						roundToCent((nextOverspendingTotals[row.month] || 0) + overDiff)
					);
				}

				if (row.month < activeCutoff) {
					if (!histIdxByKey) {
						this._historicalBudgetsCache = this._historicalBudgetsCache.slice();
						histIdxByKey = new Map<string, number>();
						for (let i = 0; i < this._historicalBudgetsCache.length; i++) {
							const hb = this._historicalBudgetsCache[i];
							histIdxByKey.set(`${hb.category_id}_${hb.month}`, i);
						}
					}
					const hIdx = histIdxByKey.get(key);
					if (hIdx !== undefined) {
						this._historicalBudgetsCache[hIdx] = row;
					} else {
						histIdxByKey.set(key, this._historicalBudgetsCache.length);
						this._historicalBudgetsCache.push(row);
					}
					if (Math.abs(budgetDiff) > 0.0001) {
						this._historicalBudgetedTotals[row.month] = roundToCent(
							(this._historicalBudgetedTotals[row.month] || 0) + budgetDiff
						);
					}
					if (Math.abs(overDiff) > 0.0001) {
						this._historicalOverspendingTotals[row.month] = Math.max(
							0,
							roundToCent((this._historicalOverspendingTotals[row.month] || 0) + overDiff)
						);
					}
				}
			}
			if (touchedDeltaCatIds.size > 0) {
				this.refreshBudgetsByKeyView();
				this.bumpCategoryBudgetRevs(touchedDeltaCatIds);
			}
		}

		let nextMetadata = this._monthlyMetadataList;
		if (delta.metadataPut.length > 0) {
			nextMetadata = this._monthlyMetadataList.slice();
			if (this._metaIdxByMonth.size !== nextMetadata.length && nextMetadata.length > 0) {
				this.rebuildMetaIndex(nextMetadata);
			}
			const metaIdxByMonth = this._metaIdxByMonth;
			for (const meta of delta.metadataPut) {
				if (!minTouchedMonth || meta.month < minTouchedMonth) minTouchedMonth = meta.month;
				if (!touchedHorizonMonth || meta.month > touchedHorizonMonth) {
					touchedHorizonMonth = meta.month;
				}
				const idx = metaIdxByMonth.get(meta.month);
				if (idx !== undefined) {
					nextMetadata[idx] = meta;
				} else {
					metaIdxByMonth.set(meta.month, nextMetadata.length);
					nextMetadata.push(meta);
				}
			}
		}

		let nextUncat = this._uncategorizedTransactions;
		let uncatChanged = false;
		let addedActivityKeys: string[] | null = null;
		if (txsPut.length > 0 || txsDeleted.length > 0 || subTxsPut.length > 0) {
			const removedUncatIds = new Set<string>();
			for (const t of txsPut) removedUncatIds.add(t.id);
			for (const dt of txsDeleted) removedUncatIds.add(dt.id);
			for (const st of subTxsPut) removedUncatIds.add(st.id);
			if (this._uncategorizedTransactions.length > 0 && removedUncatIds.size > 0) {
				const filteredUncat: UncategorizedTransactionEntry[] = [];
				for (const u of this._uncategorizedTransactions) {
					if (removedUncatIds.has(u.id)) {
						uncatChanged = true;
						if (u.amount < 0 && u.date) {
							const uMonth = u.date.slice(0, 7) + '-01';
							if (nextOverspendingTotals === this._monthlyOverspendingTotals) {
								nextOverspendingTotals = { ...this._monthlyOverspendingTotals };
							}
							nextOverspendingTotals[uMonth] = Math.max(
								0,
								roundToCent((nextOverspendingTotals[uMonth] || 0) - Math.abs(u.amount))
							);
						}
					} else {
						filteredUncat.push(u);
					}
				}
				if (uncatChanged) nextUncat = filteredUncat;
			}
			for (const t of txsPut) {
				if (
					!t.deleted &&
					!t.is_pending &&
					t.source !== 'matched_pending' &&
					t.source !== 'matched_import' &&
					t.category_id &&
					t.date
				) {
					const aKey = `${t.category_id}_${t.date.slice(0, 7) + '-01'}`;
					if (!this._activityHasTransactions.has(aKey)) {
						if (!addedActivityKeys) addedActivityKeys = [];
						addedActivityKeys.push(aKey);
					}
				}
			}
			for (const st of subTxsPut) {
				if (!st.deleted && st.category_id && st.date) {
					const aKey = `${st.category_id}_${st.date.slice(0, 7) + '-01'}`;
					if (!this._activityHasTransactions.has(aKey)) {
						if (!addedActivityKeys) addedActivityKeys = [];
						addedActivityKeys.push(aKey);
					}
				}
			}
		}

		if (this._allMonths.length === 0 && minTouchedMonth && touchedHorizonMonth) {
			this._allMonths = generateContinuousMonths(
				minTouchedMonth,
				adjustMonthStr(touchedHorizonMonth, 6)
			);
		} else if (this._allMonths.length > 0 && (minTouchedMonth || touchedHorizonMonth)) {
			const curStart = this._allMonths[0];
			const curEnd = this._allMonths[this._allMonths.length - 1];
			const nextStart = minTouchedMonth && minTouchedMonth < curStart ? minTouchedMonth : curStart;
			const neededEnd = touchedHorizonMonth ? adjustMonthStr(touchedHorizonMonth, 6) : curEnd;
			const nextEnd = neededEnd > curEnd ? neededEnd : curEnd;
			if (nextStart !== curStart || nextEnd !== curEnd) {
				this._allMonths = generateContinuousMonths(nextStart, nextEnd);
			}
		}

		if (nextBudgets !== this._monthlyBudgets) {
			this._monthlyBudgets = nextBudgets;
		}
		if (nextBudgetedTotals !== this._monthlyBudgetedTotals) {
			this._monthlyBudgetedTotals = nextBudgetedTotals;
		}
		if (nextOverspendingTotals !== this._monthlyOverspendingTotals) {
			this._monthlyOverspendingTotals = nextOverspendingTotals;
		}
		if (nextMetadata !== this._monthlyMetadataList) {
			this._monthlyMetadataList = nextMetadata;
		}
		if (uncatChanged) {
			this._uncategorizedTransactions = nextUncat;
		}
		if (addedActivityKeys && addedActivityKeys.length > 0) {
			const nextSet = new Set(this._activityHasTransactions);
			for (const k of addedActivityKeys) nextSet.add(k);
			this._activityHasTransactions = nextSet;
		}
		if (this._txCacheBudgetId === delta.budgetId && this._txCacheCutoff) {
			for (const dt of txsDeleted) {
				this._activeWindowTxsById.delete(dt.id);
			}
			for (const t of txsPut) {
				if (t.deleted || (t.date && t.date < this._txCacheCutoff)) {
					this._activeWindowTxsById.delete(t.id);
				} else {
					this._activeWindowTxsById.set(t.id, t);
				}
			}
			for (const st of subTxsPut) {
				if (st.deleted) {
					this._activeWindowSubtxsById.delete(st.id);
				} else {
					const prevSub = this._activeWindowSubtxsById.get(st.id);
					if (prevSub) {
						this._activeWindowSubtxsById.set(st.id, {
							...prevSub,
							category_id: st.category_id ?? '',
							deleted: Boolean(st.deleted)
						});
					}
				}
			}
		}

		log.metric('perf.delta_patch_ms', performance.now() - patchStart, {
			budgetsPut: delta.budgetsPut.length,
			metadataPut: delta.metadataPut.length,
			txsPut: txsPut.length
		});
		const lastUndoTs =
			typeof emberSync.getLastUndoRedoTs === 'function' ? emberSync.getLastUndoRedoTs() : 0;
		if (
			lastUndoTs > 0 &&
			Date.now() - lastUndoTs < 5_000 &&
			(delta.metadataPut.length > 0 || delta.budgetsPut.length > 0)
		) {
			const today = new Date();
			const curMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
			const recentEditsCount =
				typeof emberSync.getActiveRecentEdits === 'function'
					? emberSync.getActiveRecentEdits(delta.budgetId).length
					: 0;
			const queuedCount = this._syncQueue.filter(
				(qi) =>
					(!qi.budget_id || qi.budget_id === delta.budgetId) &&
					(qi.status === 'pending' || qi.status === 'syncing')
			).length;
			emitUndoRtaCheckTelemetry({
				phase: 'delta_patch',
				currentMonthStr: curMonth,
				metadataList: nextMetadata,
				budgetedTotals: nextBudgetedTotals,
				overspendingTotals: nextOverspendingTotals,
				recentEdits: recentEditsCount,
				queuedItems: queuedCount,
				needMeta: delta.metadataPut.length > 0
			});
		}
		return true;
	}

	public scheduleRefresh(delayMs = 60) {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
		}
		this._refreshTimeout = setTimeout(() => {
			this._refreshTimeout = null;
			void this.refreshAllFromDB(this._pendingRefreshScopes);
		}, delayMs);
	}

	public async activateCompanionHydration() {
		this._deferredWhileInactive = false;
		if (this._loading || !this._loadedBudgetId) {
			this._pendingRefreshScopes = {};
			await this.refreshAllFromDB(
				{ categories: true, groups: true, budgets: true, metadata: true },
				{ deferSecondaryScopes: true }
			);
			if (this._loading || !this._loadedBudgetId) {
				this._pendingRefreshScopes = { full: true };
				return;
			}
			if (this._deferredTxHydrationTimer) {
				clearTimeout(this._deferredTxHydrationTimer);
			}
			this._deferredTxHydrationTimer = setTimeout(() => {
				this._deferredTxHydrationTimer = null;
				if (this.isCompanionViewActive()) {
					void this.refreshAllFromDB({ transactions: true, scheduled: true });
				} else {
					this.mergeRefreshScopes({ transactions: true, scheduled: true });
					this._deferredWhileInactive = true;
				}
			}, 0);
			return;
		}
		await this.refreshAllFromDB(this._pendingRefreshScopes);
	}

	private async initialize() {
		// Yield a microtask so ExtensionApp.svelte's setEmberSyncMode(true) and container setup settle first.
		await Promise.resolve();
		if (emberSync.initPromise) {
			await emberSync.initPromise;
		}
		if (!this.isCompanionViewActive()) {
			this._deferredWhileInactive = true;
			log.debug('repository.init_deferred_until_activated');
			return;
		}
		await this.activateCompanionHydration();
	}

	/**
	 * Manually re-query IndexedDB tables (or a requested subset of `scopes`) and update reactive state.
	 * Called when we receive a 'ynab-db-mutated' event, when a setting like projection horizon changes,
	 * or directly after ingestCatalogData commits its Dexie transaction.
	 */
	async refreshAllFromDB(scopes?: DbMutationScopes, options?: { deferSecondaryScopes?: boolean }) {
		if (scopes !== this._pendingRefreshScopes) {
			this._txCachePatchedPendingRefresh = false;
		}
		if (scopes) {
			if (scopes !== this._pendingRefreshScopes) {
				this.mergeRefreshScopes(scopes);
			}
		} else if (this._isRefreshing) {
			this._pendingRefreshScopes.full = true;
		}
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._isRefreshing) {
			this._pendingRefreshAgain = true;
			return;
		}
		this._isRefreshing = true;
		const refreshStart = performance.now();
		const isInitialLoad = this._loading;
		const deferSecondaryScopes = Boolean(options?.deferSecondaryScopes);
		const hadPatchedTxCache = this._txCachePatchedPendingRefresh;
		this._txCachePatchedPendingRefresh = false;
		const activeScopes = this._pendingRefreshScopes;
		this._pendingRefreshScopes = {};
		try {
			const today = new Date();
			const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
			// Phase 1 fast-path: query the active 24-month window for instant first paint
			const activeCutoff = adjustMonthStr(currentMonthStr, -24);
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';

			if (!activeBudgetId) {
				this._pendingRefreshScopes = activeScopes;
				log.debug('repository.refresh_skipped_no_budget_id');
				return;
			}

			const hasExplicitScope = Boolean(
				activeScopes.full ||
				activeScopes.categories ||
				activeScopes.groups ||
				activeScopes.budgets ||
				activeScopes.metadata ||
				activeScopes.transactions ||
				activeScopes.scheduled
			);
			const isFullRefresh =
				!deferSecondaryScopes &&
				(!hasExplicitScope ||
					Boolean(activeScopes.full) ||
					isInitialLoad ||
					this._loadedBudgetId !== activeBudgetId ||
					this._loadedActiveCutoff !== activeCutoff);
			const needCats = isFullRefresh || Boolean(activeScopes.categories);
			const needGroups = isFullRefresh || Boolean(activeScopes.groups);
			const needBudgets = isFullRefresh || Boolean(activeScopes.budgets);
			const needMetadata = isFullRefresh || Boolean(activeScopes.metadata);
			const needTxRefresh =
				!deferSecondaryScopes && (isFullRefresh || Boolean(activeScopes.transactions));
			const needSchedRefresh =
				!deferSecondaryScopes && (isFullRefresh || Boolean(activeScopes.scheduled));
			const usePatchedMemoryTxCache =
				needTxRefresh &&
				!isFullRefresh &&
				hadPatchedTxCache &&
				this._txCacheBudgetId === activeBudgetId &&
				this._txCacheCutoff === activeCutoff;

			if (this._loadedBudgetId !== activeBudgetId) {
				this._historicalBudgetsCache = [];
				this._historicalBudgetedTotals = {};
				this._historicalOverspendingTotals = {};
				if (this._txCacheBudgetId !== activeBudgetId) {
					this._activeWindowTxsById.clear();
					this._activeWindowSubtxsById.clear();
					this._txCacheBudgetId = null;
					this._txCacheCutoff = null;
				}
			}

			// Batch budget-grid reads into one lightweight 'r' transaction scoped strictly to activeBudgetId,
			// decoupling 24m transactions/subtransactions into a separate 'r' transaction (or skipping IDB
			// completely when _activeWindowTxsById was incrementally patched in memory).
			const idbStart = performance.now();
			let txLockWaitMs = 0;
			let idbReadMs = 0;
			const readTables: Array<
				| typeof db.categories
				| typeof db.category_groups
				| typeof db.monthly_budgets
				| typeof db.monthly_metadata
				| typeof db.sync_queue
				| typeof db.scheduled_transactions
				| typeof db.scheduled_subtransactions
			> = [db.sync_queue];
			if (needCats) readTables.push(db.categories);
			if (needGroups) readTables.push(db.category_groups);
			if (needBudgets) readTables.push(db.monthly_budgets);
			if (needMetadata) readTables.push(db.monthly_metadata);
			if (needSchedRefresh) {
				readTables.push(db.scheduled_transactions, db.scheduled_subtransactions);
			}

			const candidateParentIdSet = new Set<string>();
			const collectSplitCandidateParentIds = (
				txRows: Iterable<Transaction>,
				catRows: readonly Category[]
			) => {
				const splitSubcatId =
					typeof emberSync.getSplitCategoryId === 'function'
						? emberSync.getSplitCategoryId(activeBudgetId)
						: null;
				const knownCatIds =
					splitSubcatId === null && catRows.length > 0
						? new Set(catRows.map((c) => c.category_id))
						: null;
				const immediateIncomeId =
					splitSubcatId === null && typeof localStorage !== 'undefined'
						? localStorage.getItem(`ynab_immediate_income_category_id_${activeBudgetId}`) ||
							localStorage.getItem('ynab_immediate_income_category_id')
						: null;
				const deferredIncomeId =
					splitSubcatId === null && typeof localStorage !== 'undefined'
						? localStorage.getItem(`ynab_deferred_income_category_id_${activeBudgetId}`) ||
							localStorage.getItem('ynab_deferred_income_category_id')
						: null;

				for (const t of txRows) {
					if (
						t.deleted ||
						t.is_pending ||
						t.source === 'matched_pending' ||
						t.source === 'matched_import'
					) {
						continue;
					}
					const isSplitCandidate =
						!t.category_id ||
						(splitSubcatId !== null
							? t.category_id === splitSubcatId
							: knownCatIds !== null
								? !knownCatIds.has(t.category_id) &&
									t.category_id !== immediateIncomeId &&
									t.category_id !== deferredIncomeId
								: false);
					if (isSplitCandidate) {
						candidateParentIdSet.add(t.id);
						if (t.id.includes('_')) {
							candidateParentIdSet.add(t.id.split('_')[0]);
						}
					}
					if (!t.category_id && !t.transfer_account_id && t.matched_transaction_id) {
						candidateParentIdSet.add(t.matched_transaction_id);
						if (t.matched_transaction_id.includes('_')) {
							candidateParentIdSet.add(t.matched_transaction_id.split('_')[0]);
						}
					}
				}
			};

			const [rawCats, rawGroups, rawBudgets, rawMetadata, allQueueRows, schedTxs, schedSubtxs] =
				await db.transaction('r', readTables, async () => {
					const txStart = performance.now();
					txLockWaitMs = Math.max(0, txStart - idbStart);

					const [rCats, rGroups, rBudgets, rMetadata, rQueueRows, rSchedTxs, rSchedSubtxs] =
						await Promise.all([
							needCats
								? db.categories.where('budget_id').equals(activeBudgetId).toArray()
								: Promise.resolve(this._categories),
							needGroups
								? db.category_groups.where('budget_id').equals(activeBudgetId).toArray()
								: Promise.resolve(this._groups),
							needBudgets
								? db.monthly_budgets
										.where('[budget_id+month]')
										.between([activeBudgetId, activeCutoff], [activeBudgetId, '9999-12-31'])
										.toArray()
								: Promise.resolve(
										this._monthlyBudgets.filter(
											(b) =>
												b.month >= activeCutoff &&
												!(b as SyntheticMonthlyBudget)._syntheticFutureRollover
										)
									),
							needMetadata
								? db.monthly_metadata
										.where('[budget_id+month]')
										.between([activeBudgetId, ''], [activeBudgetId, '~'], true, true)
										.toArray()
								: Promise.resolve(this._monthlyMetadataList.slice()),
							typeof db.sync_queue.where === 'function'
								? db.sync_queue.where('budget_id').equals(activeBudgetId).toArray()
								: db.sync_queue.toArray(),
							needSchedRefresh
								? db.scheduled_transactions.where('budget_id').equals(activeBudgetId).toArray()
								: Promise.resolve([] as ScheduledTransactionEntry[]),
							needSchedRefresh
								? db.scheduled_subtransactions.where('budget_id').equals(activeBudgetId).toArray()
								: Promise.resolve([] as Subtransaction[])
						]);

					idbReadMs = performance.now() - txStart;

					return [
						rCats,
						rGroups,
						rBudgets,
						rMetadata,
						rQueueRows,
						rSchedTxs,
						rSchedSubtxs
					] as const;
				});

			let activeWindowTxs: Transaction[] = [];
			let scopedSubtxs: Subtransaction[] = [];
			if (needTxRefresh) {
				if (usePatchedMemoryTxCache) {
					activeWindowTxs = Array.from(this._activeWindowTxsById.values());
					if (activeWindowTxs.length > 0) {
						collectSplitCandidateParentIds(activeWindowTxs, rawCats);
						if (candidateParentIdSet.size > 0) {
							scopedSubtxs = Array.from(this._activeWindowSubtxsById.values());
						}
					}
				} else {
					const txReadLockStart = performance.now();
					[activeWindowTxs, scopedSubtxs] = await db.transaction(
						'r',
						[db.transactions, db.subtransactions],
						async () => {
							const txReadStart = performance.now();
							txLockWaitMs += Math.max(0, txReadStart - txReadLockStart);
							const rActiveWindowTxs = await db.transactions
								.where('[budget_id+date]')
								.between([activeBudgetId, activeCutoff], [activeBudgetId, '9999-12-31'])
								.toArray();
							let rSubtxs: Subtransaction[] = [];
							if (rActiveWindowTxs.length > 0) {
								collectSplitCandidateParentIds(rActiveWindowTxs, rawCats);
								if (candidateParentIdSet.size > 0) {
									rSubtxs = await db.subtransactions
										.where('transaction_id')
										.anyOf(Array.from(candidateParentIdSet))
										.toArray();
								}
							}
							idbReadMs += performance.now() - txReadStart;
							return [rActiveWindowTxs, rSubtxs] as const;
						}
					);
					this._activeWindowTxsById.clear();
					for (const t of activeWindowTxs) {
						if (!t.deleted) {
							this._activeWindowTxsById.set(t.id, t);
						}
					}
					this._activeWindowSubtxsById.clear();
					for (const st of scopedSubtxs) {
						if (!st.deleted && (!st.budget_id || st.budget_id === activeBudgetId)) {
							this._activeWindowSubtxsById.set(st.id, st);
						}
					}
					this._txCacheBudgetId = activeBudgetId;
					this._txCacheCutoff = activeCutoff;
				}
			}
			const rawQueue = allQueueRows.filter(
				(item) => !item.budget_id || item.budget_id === activeBudgetId
			);

			const currentActiveBudgetId =
				emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
			if (currentActiveBudgetId && currentActiveBudgetId !== activeBudgetId) {
				return;
			}

			const activeWindowSubtxs: Subtransaction[] = [];
			if (needTxRefresh && candidateParentIdSet.size > 0) {
				for (const st of scopedSubtxs) {
					if (
						!st.deleted &&
						(!st.budget_id || st.budget_id === activeBudgetId) &&
						candidateParentIdSet.has(st.transaction_id)
					) {
						activeWindowSubtxs.push(st);
					}
				}
			}
			const idbMs = performance.now() - idbStart;

			const cats = needCats ? rawCats : rawCats.slice();
			const groups = needGroups ? rawGroups : rawGroups.slice();
			let allBudgets = rawBudgets;
			const metadataList = rawMetadata;
			const queue = rawQueue;

			// 1. Sort Categories and Groups only when reloaded
			if (needCats) {
				cats.sort((a, b) => {
					const sa = a.sort_order ?? 0;
					const sb = b.sort_order ?? 0;
					if (sa !== sb) return sa - sb;
					return a.name.localeCompare(b.name);
				});
			}

			if (needGroups) {
				groups.sort((a, b) => {
					const sa = a.sort_order ?? 0;
					const sb = b.sort_order ?? 0;
					if (sa !== sb) return sa - sb;
					return a.name.localeCompare(b.name);
				});
			}

			// Extract unique months from all available datasets (including active queue/recent edits)
			// before overlaying optimistic state so forward rollover propagation covers the full horizon.
			const activeRecentEdits = emberSync.getActiveRecentEdits(activeBudgetId);
			const activeQueueItems = queue
				.filter((item) => item.status === 'pending' || item.status === 'syncing')
				.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

			let maxMetaMonth = '';
			for (let i = 0; i < metadataList.length; i++) {
				if (metadataList[i].month > maxMetaMonth) {
					maxMetaMonth = metadataList[i].month;
				}
			}

			const protectedBudgetKeys = new Set<string>();
			for (const edit of activeRecentEdits) {
				if (edit.categoryId && edit.month) {
					protectedBudgetKeys.add(`${edit.categoryId}_${edit.month}`);
				}
			}
			for (const item of activeQueueItems) {
				if (isBudgetAssignmentItem(item) && item.category_id && item.month) {
					protectedBudgetKeys.add(`${item.category_id}_${item.month}`);
				} else if (item.operation_type === 'snooze' || item.month.endsWith('_snooze')) {
					const realMonth = item.month.replace('_snooze', '');
					if (item.category_id && realMonth) {
						protectedBudgetKeys.add(`${item.category_id}_${realMonth}`);
					}
				}
			}

			// Self-heal legacy ghost synthetic future rows persisted beyond maxMetaMonth
			if (needBudgets && maxMetaMonth && maxMetaMonth >= currentMonthStr) {
				const cleanBudgets: MonthlyBudget[] = [];
				const ghostDeleteKeys: [string, string][] = [];
				for (let i = 0; i < allBudgets.length; i++) {
					const b = allBudgets[i];
					const bKey = `${b.category_id}_${b.month}`;
					if (!protectedBudgetKeys.has(bKey) && isGhostSyntheticBudgetRow(b, maxMetaMonth)) {
						ghostDeleteKeys.push([b.category_id, b.month]);
					} else {
						cleanBudgets.push(b);
					}
				}
				if (ghostDeleteKeys.length > 0) {
					allBudgets = cleanBudgets;
					log.debug('repository.pruning_ghost_future_budgets', {
						count: ghostDeleteKeys.length,
						maxMetaMonth
					});
					if (typeof db.monthly_budgets.bulkDelete === 'function') {
						void (async () => {
							try {
								for (let i = 0; i < ghostDeleteKeys.length; i += 1000) {
									await db.monthly_budgets.bulkDelete(ghostDeleteKeys.slice(i, i + 1000));
								}
							} catch (err) {
								log.warn('repository.prune_ghost_future_budgets_failed', {
									reason: err instanceof Error ? err.message : String(err)
								});
							}
						})();
					}
				}
			}

			const uniqueMonthSet = new Set<string>();
			for (let i = 0; i < metadataList.length; i++) {
				uniqueMonthSet.add(metadataList[i].month);
			}
			for (let i = 0; i < allBudgets.length; i++) {
				const b = allBudgets[i];
				if ((b as SyntheticMonthlyBudget)._syntheticFutureRollover) continue;
				if (
					maxMetaMonth &&
					maxMetaMonth >= currentMonthStr &&
					!protectedBudgetKeys.has(`${b.category_id}_${b.month}`) &&
					isGhostSyntheticBudgetRow(b, maxMetaMonth)
				) {
					continue;
				}
				uniqueMonthSet.add(b.month);
			}
			for (const edit of activeRecentEdits) {
				if (edit.month) uniqueMonthSet.add(edit.month);
			}
			for (const item of activeQueueItems) {
				if (isBudgetAssignmentItem(item) && item.month) {
					uniqueMonthSet.add(item.month);
				}
			}
			const keys = Array.from(uniqueMonthSet).sort();

			let computedAllMonths: string[] = [];
			if (keys.length === 0) {
				const startMonth = adjustMonthStr(currentMonthStr, -12);
				const endMonth = adjustMonthStr(currentMonthStr, 12);
				computedAllMonths = generateContinuousMonths(startMonth, endMonth);
			} else {
				const startMonth = keys[0];
				const maxKnownMonth =
					keys[keys.length - 1] > currentMonthStr ? keys[keys.length - 1] : currentMonthStr;
				const endMonth = adjustMonthStr(maxKnownMonth, 6);
				computedAllMonths = generateContinuousMonths(startMonth, endMonth);
			}

			// 1.1 Synthesize baseline positive rollover rows for unmaterialized current/future months
			// so both rawMonthlyBudgetsMap and scheduled projections share accurate positive rollovers.
			const activeCategoryIds = new Set<string>();
			for (const c of cats) {
				if (!c.deleted) activeCategoryIds.add(c.category_id);
			}
			const syntheticFutureRollovers = synthesizeFutureRolloverBudgets(
				allBudgets,
				computedAllMonths,
				currentMonthStr,
				activeBudgetId,
				activeCategoryIds
			);
			if (syntheticFutureRollovers.length > 0) {
				allBudgets.push(...syntheticFutureRollovers);
			}

			// 1.2 Overlay any in-flight optimistic edits (sync_queue + recentEdits) that may not yet have
			// committed when refreshAllFromDB() began its parallel IndexedDB read.
			let catsOverlayMutated = false;
			let groupsOverlayMutated = false;
			let metaOverlayMutated = false;
			let nextHistoricalCache = this._historicalBudgetsCache;
			let nextHistoricalBudgetedTotals = this._historicalBudgetedTotals;
			let nextHistoricalOverspendingTotals = this._historicalOverspendingTotals;
			let historicalCacheMutated = false;

			if (activeQueueItems.length > 0 || activeRecentEdits.length > 0) {
				const hasHistoricalEdit =
					activeRecentEdits.some((e) => e.month && e.month < activeCutoff) ||
					activeQueueItems.some((item) => {
						if (isBudgetAssignmentItem(item) && item.month) {
							return item.month < activeCutoff;
						}
						if (item.operation_type === 'snooze' || item.month.endsWith('_snooze')) {
							return item.month.replace('_snooze', '') < activeCutoff;
						}
						return false;
					});

				if (hasHistoricalEdit && this._historicalBudgetsCache.length > 0) {
					const activeKeySet = new Set(allBudgets.map((b) => `${b.category_id}_${b.month}`));
					for (const hb of this._historicalBudgetsCache) {
						if (!activeKeySet.has(`${hb.category_id}_${hb.month}`)) {
							allBudgets.push(hb);
						}
					}
				}

				const catsById = new Map<string, Category>();
				const catsIdxById = new Map<string, number>();
				for (let i = 0; i < cats.length; i++) {
					catsById.set(cats[i].category_id, cats[i]);
					catsIdxById.set(cats[i].category_id, i);
				}
				const groupsById = new Map<string, CategoryGroup>();
				const groupsIdxById = new Map<string, number>();
				for (let i = 0; i < groups.length; i++) {
					groupsById.set(groups[i].group_id, groups[i]);
					groupsIdxById.set(groups[i].group_id, i);
				}
				const budgetsByKey = new Map<string, MonthlyBudget>();
				const budgetsIdxByKey = new Map<string, number>();
				for (let i = 0; i < allBudgets.length; i++) {
					const k = `${allBudgets[i].category_id}_${allBudgets[i].month}`;
					budgetsByKey.set(k, allBudgets[i]);
					budgetsIdxByKey.set(k, i);
				}
				const metaByMonth = new Map<string, MonthlyMetadata>();
				const metaIdxByMonth = new Map<string, number>();
				for (let i = 0; i < metadataList.length; i++) {
					metaByMonth.set(metadataList[i].month, metadataList[i]);
					metaIdxByMonth.set(metadataList[i].month, i);
				}

				const cloneCatForOverlay = (catId: string): Category | undefined => {
					const existing = catsById.get(catId);
					if (!existing) return undefined;
					const cloned: Category = { ...existing };
					catsById.set(catId, cloned);
					const idx = catsIdxById.get(catId);
					if (idx !== undefined) cats[idx] = cloned;
					catsOverlayMutated = true;
					return cloned;
				};

				const cloneGroupForOverlay = (groupId: string): CategoryGroup | undefined => {
					const existing = groupsById.get(groupId);
					if (!existing) return undefined;
					const cloned: CategoryGroup = { ...existing };
					groupsById.set(groupId, cloned);
					const idx = groupsIdxById.get(groupId);
					if (idx !== undefined) groups[idx] = cloned;
					groupsOverlayMutated = true;
					return cloned;
				};

				const cloneBudgetForOverlay = (bKey: string): MonthlyBudget | undefined => {
					const existing = budgetsByKey.get(bKey);
					if (!existing) return undefined;
					const cloned: MonthlyBudget = { ...existing };
					budgetsByKey.set(bKey, cloned);
					const idx = budgetsIdxByKey.get(bKey);
					if (idx !== undefined) allBudgets[idx] = cloned;
					return cloned;
				};

				const cloneMetaForOverlay = (mStr: string): MonthlyMetadata | undefined => {
					const existing = metaByMonth.get(mStr);
					if (!existing) return undefined;
					const cloned: MonthlyMetadata = { ...existing };
					metaByMonth.set(mStr, cloned);
					const idx = metaIdxByMonth.get(mStr);
					if (idx !== undefined) metadataList[idx] = cloned;
					metaOverlayMutated = true;
					return cloned;
				};

				const expectedBudgetEdits = new Map<
					string,
					{ categoryId: string; month: string; budgeted: number }
				>();

				for (const edit of activeRecentEdits) {
					expectedBudgetEdits.set(`${edit.categoryId}_${edit.month}`, edit);
				}

				for (const item of activeQueueItems) {
					const op = item.operation_type;
					if (isBudgetAssignmentItem(item) && item.budgeted !== undefined) {
						expectedBudgetEdits.set(`${item.category_id}_${item.month}`, {
							categoryId: item.category_id,
							month: item.month,
							budgeted: item.budgeted
						});
					} else if (op === 'snooze' || item.month.endsWith('_snooze')) {
						const realMonth = item.month.replace('_snooze', '');
						const snoozeKey = `${item.category_id}_${realMonth}`;
						const existingB = cloneBudgetForOverlay(snoozeKey);
						if (existingB) {
							existingB.goal_snoozed_at = item.goal_snoozed_at ?? null;
						} else {
							const seededRollover = resolvePriorRolloverBalance(
								item.category_id,
								realMonth,
								budgetsByKey,
								allBudgets,
								activeBudgetId
							);
							const created: MonthlyBudget = {
								category_id: item.category_id,
								budget_id: activeBudgetId,
								month: realMonth,
								budgeted: 0,
								activity: 0,
								balance: seededRollover,
								goal_snoozed_at: item.goal_snoozed_at ?? null
							};
							budgetsIdxByKey.set(snoozeKey, allBudgets.length);
							allBudgets.push(created);
							budgetsByKey.set(snoozeKey, created);
						}
					} else if (op === 'target' || item.month === 'target') {
						const cat = cloneCatForOverlay(item.category_id);
						if (cat) {
							cat.goal_type = item.goal_type ?? null;
							cat.goal_target = item.goal_target ?? null;
							cat.goal_target_month = item.goal_target_month ?? null;
							cat.goal_needs_whole_amount = item.goal_needs_whole_amount ?? null;
							cat.goal_cadence = item.goal_cadence ?? null;
							cat.goal_cadence_frequency = item.goal_cadence_frequency ?? null;
							cat.goal_day = item.goal_day ?? null;
							if (item.goal_created_on !== undefined) {
								cat.goal_created_on = item.goal_created_on;
								cat.goal_creation_month = item.goal_created_on;
							}
						}
					} else if (op === 'note' || item.month === 'note') {
						const cat = cloneCatForOverlay(item.category_id);
						if (cat) cat.note = item.note ?? null;
					} else if (op === 'month_note' || item.month === 'month_note') {
						const mStr = item.category_id;
						const existingMeta = cloneMetaForOverlay(mStr);
						if (existingMeta) {
							existingMeta.note = item.note ?? null;
						} else {
							const createdMeta: MonthlyMetadata = {
								id: `${activeBudgetId}_${mStr}`,
								budget_id: activeBudgetId,
								month: mStr,
								income: 0,
								to_be_budgeted: 0,
								note: item.note ?? null
							};
							metaIdxByMonth.set(mStr, metadataList.length);
							metadataList.push(createdMeta);
							metaByMonth.set(mStr, createdMeta);
							metaOverlayMutated = true;
						}
					} else if (
						op === 'rename_category' ||
						item.month === 'rename_category' ||
						item.month === 'rename'
					) {
						if (item.category_name) {
							const cat = cloneCatForOverlay(item.category_id);
							if (cat) cat.name = item.category_name;
						}
					} else if (
						op === 'hide_category' ||
						item.month === 'hide_category' ||
						item.month === 'hide'
					) {
						const cat = cloneCatForOverlay(item.category_id);
						if (cat) cat.hidden = true;
					} else if (
						op === 'unhide_category' ||
						item.month === 'unhide_category' ||
						item.month === 'unhide'
					) {
						const cat = cloneCatForOverlay(item.category_id);
						if (cat) cat.hidden = false;
					} else if (
						op === 'delete_category' ||
						item.month === 'delete_category' ||
						item.month === 'delete'
					) {
						const cat = cloneCatForOverlay(item.category_id);
						if (cat) cat.deleted = true;
					} else if (
						op === 'create_category' ||
						item.month === 'create_category' ||
						item.month === 'create'
					) {
						if (!catsById.has(item.category_id) && item.category_group_id) {
							const newCat: Category = {
								category_id: item.category_id,
								group_id: item.category_group_id,
								budget_id: activeBudgetId,
								name: item.category_name || 'New Category',
								hidden: false,
								deleted: false
							};
							catsIdxById.set(newCat.category_id, cats.length);
							cats.push(newCat);
							catsById.set(newCat.category_id, newCat);
							catsOverlayMutated = true;
						}
					} else if (
						op === 'rename_master_category' ||
						item.month === 'rename_master_category' ||
						item.month === 'rename_group'
					) {
						if (item.category_name) {
							const grp = cloneGroupForOverlay(item.category_id);
							if (grp) grp.name = item.category_name;
						}
					} else if (
						op === 'hide_master_category' ||
						item.month === 'hide_master_category' ||
						item.month === 'hide_group'
					) {
						const grp = cloneGroupForOverlay(item.category_id);
						if (grp) grp.hidden = true;
					} else if (
						op === 'unhide_master_category' ||
						item.month === 'unhide_master_category' ||
						item.month === 'unhide_group'
					) {
						const grp = cloneGroupForOverlay(item.category_id);
						if (grp) grp.hidden = false;
					} else if (
						op === 'delete_master_category' ||
						item.month === 'delete_master_category' ||
						item.month === 'delete_group'
					) {
						const grp = cloneGroupForOverlay(item.category_id);
						if (grp) grp.deleted = true;
						for (let i = 0; i < cats.length; i++) {
							if (cats[i].group_id === item.category_id && !cats[i].deleted) {
								const clonedCat = cloneCatForOverlay(cats[i].category_id);
								if (clonedCat) clonedCat.deleted = true;
							}
						}
					}
				}

				if (expectedBudgetEdits.size > 0) {
					const sortedBudgetEdits = Array.from(expectedBudgetEdits.values()).sort((a, b) =>
						a.month.localeCompare(b.month)
					);
					for (const edit of sortedBudgetEdits) {
						const existingB = budgetsByKey.get(`${edit.categoryId}_${edit.month}`);
						if (!existingB || Math.abs(existingB.budgeted - edit.budgeted) > 0.005) {
							const didApply = applyBudgetDeltaToCollections(
								budgetsByKey,
								allBudgets,
								metaByMonth,
								computedAllMonths,
								activeBudgetId,
								edit.categoryId,
								edit.month,
								edit.budgeted,
								undefined,
								undefined,
								budgetsIdxByKey,
								metadataList,
								metaIdxByMonth
							);
							if (didApply) metaOverlayMutated = true;
						}
					}
				}

				if (hasHistoricalEdit) {
					const updatedHist: MonthlyBudget[] = [];
					const activeOnly: MonthlyBudget[] = [];
					const updatedHistBudgeted: Record<string, number> = {};
					const updatedHistOverspent: Record<string, number> = {};
					const excludedForHist =
						typeof emberSync.getExcludedSystemCategoryIds === 'function'
							? emberSync.getExcludedSystemCategoryIds(activeBudgetId)
							: undefined;

					for (const b of allBudgets) {
						if (b.month < activeCutoff) {
							updatedHist.push(b);
							if (!excludedForHist?.has(b.category_id)) {
								updatedHistBudgeted[b.month] = roundToCent(
									(updatedHistBudgeted[b.month] || 0) + b.budgeted
								);
								if (b.balance < -0.005) {
									updatedHistOverspent[b.month] = roundToCent(
										(updatedHistOverspent[b.month] || 0) + Math.abs(b.balance)
									);
								}
							}
						} else {
							activeOnly.push(b);
						}
					}

					// Preserve any unmerged historical rows from _historicalBudgetsCache
					if (this._historicalBudgetsCache.length > 0 && updatedHist.length === 0) {
						nextHistoricalCache = this._historicalBudgetsCache;
					} else {
						const updatedHistKeys = new Set(updatedHist.map((b) => `${b.category_id}_${b.month}`));
						for (const hb of this._historicalBudgetsCache) {
							if (!updatedHistKeys.has(`${hb.category_id}_${hb.month}`)) {
								updatedHist.push(hb);
								if (!excludedForHist?.has(hb.category_id)) {
									updatedHistBudgeted[hb.month] = roundToCent(
										(updatedHistBudgeted[hb.month] || 0) + hb.budgeted
									);
									if (hb.balance < -0.005) {
										updatedHistOverspent[hb.month] = roundToCent(
											(updatedHistOverspent[hb.month] || 0) + Math.abs(hb.balance)
										);
									}
								}
							}
						}
						nextHistoricalCache = updatedHist;
						nextHistoricalBudgetedTotals = updatedHistBudgeted;
						nextHistoricalOverspendingTotals = updatedHistOverspent;
						historicalCacheMutated = true;
					}

					allBudgets.length = 0;
					for (const ab of activeOnly) {
						allBudgets.push(ab);
					}
				}
			}

			log.debug('repository.loaded_active_budgets', {
				count: allBudgets.length,
				cutoff: activeCutoff
			});
			const budgetedTotals: Record<string, number> = {};
			const overspendingTotals: Record<string, number> = {};
			const excludedCatIds =
				typeof emberSync.getExcludedSystemCategoryIds === 'function'
					? emberSync.getExcludedSystemCategoryIds(activeBudgetId)
					: undefined;
			const internalCatIds =
				typeof emberSync.getInternalSystemCategoryIds === 'function'
					? emberSync.getInternalSystemCategoryIds(activeBudgetId)
					: undefined;
			const tombstonedCatIds =
				typeof emberSync.getTombstonedCategoryIds === 'function'
					? emberSync.getTombstonedCategoryIds(activeBudgetId)
					: undefined;
			const deletedCatIds = new Set<string>();
			for (const c of cats) {
				if (c.deleted) deletedCatIds.add(c.category_id);
			}
			const presentBudgetKeys = new Set<string>();

			for (const b of allBudgets) {
				if (deletedCatIds.has(b.category_id) || tombstonedCatIds?.has(b.category_id)) {
					continue;
				}
				presentBudgetKeys.add(`${b.category_id}_${b.month}`);
				if (!internalCatIds?.has(b.category_id)) {
					budgetedTotals[b.month] = roundToCent((budgetedTotals[b.month] || 0) + b.budgeted);
				}
				if (!excludedCatIds?.has(b.category_id) && b.balance < -0.005) {
					overspendingTotals[b.month] = roundToCent(
						(overspendingTotals[b.month] || 0) + Math.abs(b.balance)
					);
				}
			}

			const untrackedBudgetedEntries =
				typeof emberSync.getExcludedBudgetedEntries === 'function'
					? emberSync.getExcludedBudgetedEntries(activeBudgetId)
					: undefined;
			if (untrackedBudgetedEntries && untrackedBudgetedEntries.size > 0) {
				for (const [uKey, uVal] of untrackedBudgetedEntries.entries()) {
					if (presentBudgetKeys.has(uKey) || !Number.isFinite(uVal) || Math.abs(uVal) <= 0.005) {
						continue;
					}
					const sep = uKey.lastIndexOf('_');
					if (sep <= 0) continue;
					const uMonth = uKey.slice(sep + 1);
					if (uMonth >= activeCutoff) {
						budgetedTotals[uMonth] = roundToCent((budgetedTotals[uMonth] || 0) + uVal);
					}
				}
			}

			// 1.5 Extract uncategorized candidates and map categories with transactions in active window
			const hasTxsKeys = new Set<string>();
			let computedUncategorizedTransactions: UncategorizedTransactionEntry[] =
				this._uncategorizedTransactions;
			if (needTxRefresh) {
				const activeWindowTxMap = new Map<string, Transaction>();
				const uncatCandidates: Transaction[] = [];
				for (const t of activeWindowTxs) {
					activeWindowTxMap.set(t.id, t);
					if (
						t.deleted ||
						t.is_pending ||
						t.source === 'matched_pending' ||
						t.source === 'matched_import'
					) {
						continue;
					}
					if (!t.category_id && !t.transfer_account_id) {
						uncatCandidates.push(t);
					}
					if (t.category_id && t.date) {
						const month = t.date.slice(0, 7) + '-01';
						hasTxsKeys.add(`${t.category_id}_${month}`);
					}
				}

				// Map all split parents (even when every subtransaction is categorized) and track categorized split activity
				const splitParentIds = new Set<string>();
				const uncatSubtxs: Subtransaction[] = [];
				for (const st of activeWindowSubtxs) {
					if (st.transaction_id) {
						splitParentIds.add(st.transaction_id);
					}
					if (!st.category_id) {
						uncatSubtxs.push(st);
					} else if (st.transaction_id) {
						const parent = activeWindowTxMap.get(st.transaction_id);
						if (
							parent &&
							!parent.deleted &&
							!parent.is_pending &&
							parent.source !== 'matched_pending' &&
							parent.source !== 'matched_import' &&
							parent.date
						) {
							const month = parent.date.slice(0, 7) + '-01';
							hasTxsKeys.add(`${st.category_id}_${month}`);
						}
					}
				}

				// 2. Resolve Uncategorized Transactions using targeted indexed reads
				computedUncategorizedTransactions = [];
				if (uncatCandidates.length > 0 || uncatSubtxs.length > 0) {
					const parentIds = [...new Set(uncatSubtxs.map((st) => st.transaction_id))];
					const matchedIds = uncatCandidates
						.map((t) => t.matched_transaction_id)
						.filter((id): id is string => Boolean(id));
					const idsToFetch = [...new Set([...parentIds, ...matchedIds])].filter(
						(id) => !activeWindowTxMap.has(id)
					);

					const fetchedTxsRaw =
						idsToFetch.length > 0 ? await db.transactions.bulkGet(idsToFetch) : [];
					if (
						idsToFetch.length > 0 &&
						(emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || activeBudgetId) !==
							activeBudgetId
					) {
						return;
					}
					const txsMap = new Map<string, Transaction>(activeWindowTxMap);
					for (const t of fetchedTxsRaw) {
						if (t && (!t.budget_id || t.budget_id === activeBudgetId)) {
							txsMap.set(t.id, t);
						}
					}

					const validUncatTxs = uncatCandidates.filter((t) => {
						if (
							splitParentIds.has(t.id) ||
							(t.id.includes('_') && splitParentIds.has(t.id.split('_')[0]))
						) {
							return false;
						}
						const meta = t.account_id ? emberSync.accountMeta[t.account_id] : null;
						if (meta && !meta.onBudget) return false;
						if (t.matched_transaction_id) {
							const matched = txsMap.get(t.matched_transaction_id);
							if (
								matched &&
								(matched.category_id ||
									matched.transfer_account_id ||
									splitParentIds.has(matched.id) ||
									(matched.id.includes('_') && splitParentIds.has(matched.id.split('_')[0])))
							) {
								return false;
							}
						}
						return true;
					});

					const validUncatSubtxs: UncategorizedTransactionEntry[] = [];
					for (const st of uncatSubtxs) {
						const parent = txsMap.get(st.transaction_id);
						if (
							!parent ||
							!parent.date ||
							parent.deleted ||
							parent.is_pending ||
							parent.source === 'matched_pending' ||
							parent.source === 'matched_import'
						) {
							continue;
						}
						const meta = parent.account_id ? emberSync.accountMeta[parent.account_id] : null;
						if (meta && !meta.onBudget) continue;
						validUncatSubtxs.push({
							id: st.id,
							date: parent.date,
							amount: st.amount,
							payee: parent.payee || 'Split Transaction',
							memo: st.memo || parent.memo || '',
							parentDeleted: parent.deleted,
							parentPending: parent.is_pending,
							accountId: parent.account_id
						});
					}

					computedUncategorizedTransactions = [
						...validUncatTxs.map((t) => ({
							id: t.id,
							date: t.date,
							amount: t.amount,
							payee: t.payee || 'Transaction',
							memo: t.memo || ''
						})),
						...validUncatSubtxs
					];
				}
			}

			for (const u of computedUncategorizedTransactions) {
				if (!u.date) continue;
				const month = u.date.slice(0, 7) + '-01';
				if (u.amount < 0) {
					overspendingTotals[month] = roundToCent(
						(overspendingTotals[month] || 0) + Math.abs(u.amount)
					);
				}
			}

			// 6. Scheduled Transactions mapping using in-memory schedTxs
			let computedScheduledTransactions = this._scheduledTransactions;
			if (needSchedRefresh) {
				const schedParentMap = new Map(schedTxs.map((p) => [p.id, p]));

				const projMonths = settingsService.scheduledProjectionMonths;
				let horizonMonthStr = '';
				if (projMonths === 0) {
					const lastAllMonth =
						computedAllMonths.length > 0 ? computedAllMonths[computedAllMonths.length - 1] : '';
					if (lastAllMonth) {
						const [lyStr, lmStr] = lastAllMonth.split('-');
						const ly = parseInt(lyStr, 10);
						const lm = parseInt(lmStr, 10);
						const lastDay = new Date(ly, lm, 0).getDate();
						horizonMonthStr = `${lyStr}-${lmStr}-${String(lastDay).padStart(2, '0')}`;
					}
				} else {
					const todayDate = new Date();
					const endOfTargetMonth = new Date(
						todayDate.getFullYear(),
						todayDate.getMonth() + projMonths,
						0
					);
					const y = endOfTargetMonth.getFullYear();
					const m = String(endOfTargetMonth.getMonth() + 1).padStart(2, '0');
					const d = String(endOfTargetMonth.getDate()).padStart(2, '0');
					horizonMonthStr = `${y}-${m}-${d}`;
				}
				if (!horizonMonthStr) {
					const nowRef = new Date();
					const endOfFallbackMonth = new Date(nowRef.getFullYear(), nowRef.getMonth() + 3, 0);
					const y = endOfFallbackMonth.getFullYear();
					const m = String(endOfFallbackMonth.getMonth() + 1).padStart(2, '0');
					const d = String(endOfFallbackMonth.getDate()).padStart(2, '0');
					horizonMonthStr = `${y}-${m}-${d}`;
				}

				const nowDate = new Date();
				const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

				const mappedSchedTxs = [];
				for (const t of schedTxs) {
					if (t.deleted || !t.date) continue;
					const occDates = generateScheduledOccurrences(
						t.date,
						t.frequency,
						todayStr,
						currentMonthStr,
						horizonMonthStr
					);
					for (const occDate of occDates) {
						mappedSchedTxs.push({
							...t,
							date: occDate,
							occurrence_id: `${t.id}_${occDate}`
						});
					}
				}

				const mappedSchedSubTxs = [];
				const orphanedSchedSubtxIds: string[] = [];
				for (const st of schedSubtxs) {
					if (st.deleted) {
						orphanedSchedSubtxIds.push(st.id);
						continue;
					}
					const parent = schedParentMap.get(st.transaction_id);
					if (!parent || parent.deleted) {
						orphanedSchedSubtxIds.push(st.id);
						continue;
					}
					if (!parent.date) continue;

					const occDates = generateScheduledOccurrences(
						parent.date,
						parent.frequency,
						todayStr,
						currentMonthStr,
						horizonMonthStr
					);
					for (const occDate of occDates) {
						mappedSchedSubTxs.push({
							id: st.id,
							occurrence_id: `${st.id}_${occDate}`,
							transaction_id: st.transaction_id,
							category_id: st.category_id,
							date: occDate,
							amount: st.amount,
							payee: parent.payee,
							memo: st.memo || parent.memo || '',
							account_id: parent.account_id,
							upcoming_instances: parent.upcoming_instances,
							isSubtransaction: true
						});
					}
				}

				if (orphanedSchedSubtxIds.length > 0) {
					db.scheduled_subtransactions.bulkDelete(orphanedSchedSubtxIds).catch((err) => {
						log.warn('repository.prune_orphaned_sched_subtx_failed', {
							reason: err instanceof Error ? err.message : String(err)
						});
					});
				}

				// Prune any transactions in db.transactions that have been converted to scheduled transactions
				if (needTxRefresh && activeWindowTxs.length > 0) {
					const schedTxIdSet = new Set(schedTxs.filter((p) => !p.deleted).map((p) => p.id));
					const staleConvertedTxIds = activeWindowTxs
						.filter((t) => schedTxIdSet.has(t.id))
						.map((t) => t.id);
					if (staleConvertedTxIds.length > 0) {
						db.transactions.bulkDelete(staleConvertedTxIds).catch((err) => {
							log.warn('repository.prune_converted_tx_failed', {
								reason: err instanceof Error ? err.message : String(err)
							});
						});
						db.subtransactions
							.where('transaction_id')
							.anyOf(staleConvertedTxIds)
							.delete()
							.catch((err) => {
								log.warn('repository.prune_converted_subtx_failed', {
									reason: err instanceof Error ? err.message : String(err)
								});
							});
					}
				}

				computedScheduledTransactions = [...mappedSchedTxs, ...mappedSchedSubTxs];
			}

			// Merge cached historical budgets older than activeCutoff so we avoid scanning/summing them on every cycle
			const combinedBudgets =
				nextHistoricalCache.length > 0 ? [...nextHistoricalCache, ...allBudgets] : allBudgets;
			for (const [m, total] of Object.entries(nextHistoricalBudgetedTotals)) {
				budgetedTotals[m] = roundToCent((budgetedTotals[m] || 0) + total);
			}
			for (const [m, total] of Object.entries(nextHistoricalOverspendingTotals)) {
				overspendingTotals[m] = roundToCent((overspendingTotals[m] || 0) + total);
			}

			const postAwaitBudgetId =
				emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
			if (postAwaitBudgetId && postAwaitBudgetId !== activeBudgetId) {
				return;
			}

			// Synchronously assign all reactive properties at once to prevent Svelte UI tearing
			if (this._loadedBudgetId !== activeBudgetId) {
				this._loadedHistoricalMonths.clear();
				this._loadedBudgetId = activeBudgetId;
			}
			if (historicalCacheMutated) {
				this._historicalBudgetsCache = nextHistoricalCache;
				this._historicalBudgetedTotals = nextHistoricalBudgetedTotals;
				this._historicalOverspendingTotals = nextHistoricalOverspendingTotals;
			}
			this._loadedActiveCutoff = activeCutoff;
			if (needCats || catsOverlayMutated) {
				this._categories = cats;
			}
			if (needGroups || groupsOverlayMutated) {
				this._groups = groups;
			}
			this._monthlyBudgets = combinedBudgets;
			this.rebuildBudgetIndex(combinedBudgets);
			this._fullRefreshRev++;
			this._monthlyBudgetedTotals = budgetedTotals;
			this._monthlyOverspendingTotals = overspendingTotals;
			const monthsChanged =
				computedAllMonths.length !== this._allMonths.length ||
				computedAllMonths[0] !== this._allMonths[0] ||
				computedAllMonths[computedAllMonths.length - 1] !==
					this._allMonths[this._allMonths.length - 1];
			if (monthsChanged) {
				this._allMonths = computedAllMonths;
			}
			if (
				needMetadata ||
				metaOverlayMutated ||
				activeQueueItems.length > 0 ||
				activeRecentEdits.length > 0
			) {
				this._monthlyMetadataList = metadataList;
				this.rebuildMetaIndex(metadataList);
			}
			this._syncQueue = queue;
			if (needSchedRefresh) {
				this._scheduledTransactions = computedScheduledTransactions;
			}
			if (needTxRefresh) {
				this._uncategorizedTransactions = computedUncategorizedTransactions;
				this._activityHasTransactions = hasTxsKeys;
			}
			this._loading = false;

			// Phase 2: Asynchronously hydrate remaining historical monthly budgets in background
			// Defer to allow the active 24-month window to render immediately and settle.
			// Only run if not already hydrated for this budget session.
			if (this._hasHydratedHistoryForBudget !== activeBudgetId) {
				if (this._hydrationTimer) clearTimeout(this._hydrationTimer);
				this._hydrationTimer = setTimeout(() => {
					this.hydrateHistoricalBudgetsInBackground(activeCutoff);
				}, 2000);
			}

			const refreshMs = performance.now() - refreshStart;
			if (isInitialLoad || refreshMs >= 20) {
				log.metric('perf.refresh_from_db_ms', refreshMs, {
					initial: isInitialLoad,
					scoped: !(
						needCats &&
						needGroups &&
						needBudgets &&
						needMetadata &&
						needTxRefresh &&
						needSchedRefresh
					),
					budgetsRefresh: needBudgets,
					budgetRows: allBudgets.length,
					txRefresh: needTxRefresh,
					schedRefresh: needSchedRefresh,
					idbMs: Math.round(idbMs * 10) / 10,
					txLockWaitMs: Math.round(txLockWaitMs * 10) / 10,
					idbReadMs: Math.round(idbReadMs * 10) / 10,
					cats: bucketCount(cats.length, [50, 150]),
					months: bucketCount(computedAllMonths.length, [12, 36]),
					txns: bucketCount(activeWindowTxs.length, [500, 2500])
				});
			}

			if (
				this.isEmberSyncMode &&
				emberSync.isInitialBackfillComplete &&
				activeQueueItems.length === 0 &&
				activeRecentEdits.length === 0 &&
				cats.length > 0 &&
				allBudgets.length > 0
			) {
				const skipOrphanCheck =
					typeof emberSync.hasExcludedSystemCategoryIds === 'function'
						? !emberSync.hasExcludedSystemCategoryIds(activeBudgetId)
						: false;
				const excludedIds = emberSync.getExcludedSystemCategoryIds(activeBudgetId);
				const tombstonedIds =
					typeof emberSync.getTombstonedCategoryIds === 'function'
						? emberSync.getTombstonedCategoryIds(activeBudgetId)
						: undefined;
				const ignoredCategoryIds =
					tombstonedIds && tombstonedIds.size > 0
						? new Set<string>([...excludedIds, ...tombstonedIds])
						: excludedIds;
				checkBudgetInvariants({
					budgetId: activeBudgetId,
					currentMonthStr,
					activeCutoff,
					categories: cats,
					budgets: allBudgets,
					metadataList,
					budgetedTotals,
					ignoredCategoryIds,
					skipOrphanCheck
				});
			}

			const lastUndoRefreshTs =
				typeof emberSync.getLastUndoRedoTs === 'function' ? emberSync.getLastUndoRedoTs() : 0;
			if (lastUndoRefreshTs > 0 && Date.now() - lastUndoRefreshTs < 5_000) {
				emitUndoRtaCheckTelemetry({
					phase: 'refresh',
					currentMonthStr,
					metadataList,
					budgetedTotals,
					overspendingTotals,
					recentEdits: activeRecentEdits.length,
					queuedItems: activeQueueItems.length,
					needMeta: needMetadata
				});
			}
		} catch (err) {
			log.error('repository.refresh_failed', err);
		} finally {
			this._isRefreshing = false;
			if (this._pendingRefreshAgain) {
				this._pendingRefreshAgain = false;
				this.scheduleRefresh(30);
			}
		}
	}

	// Reactive Getters
	get categories() {
		return this._categories;
	}
	get groups() {
		return this._groups;
	}
	get monthlyBudgets() {
		return this._monthlyBudgets;
	}
	get monthlyBudgetsByKey(): ReadonlyMap<string, MonthlyBudget> {
		const list = this._monthlyBudgets;
		const view = this._monthlyBudgetsByKeyView;
		if (this._budgetsByKey.size !== list.length) {
			this._budgetIdxByKey.clear();
			this._budgetsByKey.clear();
			for (let i = 0; i < list.length; i++) {
				const b = list[i];
				const key = `${b.category_id}_${b.month}`;
				this._budgetIdxByKey.set(key, i);
				this._budgetsByKey.set(key, b);
			}
		}
		return view;
	}
	get categoryBudgetRevs(): ReadonlyMap<string, number> {
		return this._categoryBudgetRevsView;
	}
	get fullRefreshRev(): number {
		return this._fullRefreshRev;
	}
	get monthlyMetadataList() {
		return this._monthlyMetadataList;
	}
	get syncQueue() {
		return this._syncQueue;
	}
	get allMonths() {
		return this._allMonths;
	}
	get monthlyBudgetedTotals() {
		return this._monthlyBudgetedTotals;
	}
	get monthlyOverspendingTotals() {
		return this._monthlyOverspendingTotals;
	}
	get scheduledTransactions() {
		return this._scheduledTransactions;
	}
	get uncategorizedTransactions() {
		return this._uncategorizedTransactions;
	}
	get isLoading() {
		return this._loading;
	}
	get dbVersion() {
		return this._dbVersion;
	}
	get activityHasTransactions() {
		return this._activityHasTransactions;
	}

	setSyncQueue(items: SyncQueueItem[]) {
		this._syncQueue = items;
	}

	optimisticUpdate(categoryId: string, month: string, newBudgeted: number) {
		this.optimisticBulkUpdate([{ categoryId, month, newBudgeted }]);
	}

	optimisticBulkUpdate(updates: Array<{ categoryId: string; month: string; newBudgeted: number }>) {
		if (updates.length === 0) return;

		const activeBudgetId = emberSync.activeBudgetId || '';
		const budgetsList = this._monthlyBudgets.slice();
		const prevBudgetsLen = budgetsList.length;
		if (this._budgetIdxByKey.size !== budgetsList.length && budgetsList.length > 0) {
			this.rebuildBudgetIndex(budgetsList);
		}

		const sortedUpdates = [...updates].sort((a, b) => a.month.localeCompare(b.month));
		const touchedCatIds = new Set<string>();
		const extraMonths = new Set<string>();
		let minEditedMonth = '';
		let maxEditedMonth = '';
		for (const u of sortedUpdates) {
			touchedCatIds.add(u.categoryId);
			if (u.month) {
				extraMonths.add(u.month);
				if (!minEditedMonth || u.month < minEditedMonth) minEditedMonth = u.month;
				if (!maxEditedMonth || u.month > maxEditedMonth) maxEditedMonth = u.month;
				const prevM = adjustMonthStr(u.month, -1);
				if (prevM) extraMonths.add(prevM);
			}
		}

		let effectiveAllMonths = this._allMonths;
		if (effectiveAllMonths.length > 0 && (minEditedMonth || maxEditedMonth)) {
			const curStart = effectiveAllMonths[0];
			const curEnd = effectiveAllMonths[effectiveAllMonths.length - 1];
			const nextStart = minEditedMonth && minEditedMonth < curStart ? minEditedMonth : curStart;
			const nextEnd = maxEditedMonth && maxEditedMonth > curEnd ? maxEditedMonth : curEnd;
			if (nextStart !== curStart || nextEnd !== curEnd) {
				effectiveAllMonths = generateContinuousMonths(nextStart, nextEnd);
			}
		}

		const activeCutoff = this._loadedActiveCutoff;
		const origHistRowsByKey = new Map<string, MonthlyBudget>();
		const budgetsMap = new Map<string, MonthlyBudget>();
		const budgetsIdxMap = new Map<string, number>();
		for (const catId of touchedCatIds) {
			for (let i = 0; i < effectiveAllMonths.length; i++) {
				const key = `${catId}_${effectiveAllMonths[i]}`;
				const idx = this._budgetIdxByKey.get(key);
				if (idx !== undefined) {
					const existingRow = budgetsList[idx];
					budgetsMap.set(key, existingRow);
					budgetsIdxMap.set(key, idx);
					if (activeCutoff && existingRow.month < activeCutoff) {
						origHistRowsByKey.set(key, existingRow);
					}
				}
			}
			for (const m of extraMonths) {
				const key = `${catId}_${m}`;
				if (budgetsMap.has(key)) continue;
				const idx = this._budgetIdxByKey.get(key);
				if (idx !== undefined) {
					const existingRow = budgetsList[idx];
					budgetsMap.set(key, existingRow);
					budgetsIdxMap.set(key, idx);
					if (activeCutoff && existingRow.month < activeCutoff) {
						origHistRowsByKey.set(key, existingRow);
					}
				}
			}
		}

		const metadataList = this._monthlyMetadataList.slice();
		if (this._metaIdxByMonth.size !== metadataList.length && metadataList.length > 0) {
			this.rebuildMetaIndex(metadataList);
		}
		const metadataByMonth = new Map<string, MonthlyMetadata>();
		for (let i = 0; i < metadataList.length; i++) {
			metadataByMonth.set(metadataList[i].month, metadataList[i]);
		}

		const budgetedTotals = { ...this._monthlyBudgetedTotals };
		const overspendingTotals = { ...this._monthlyOverspendingTotals };

		let anyChanged = false;

		for (const u of sortedUpdates) {
			const parsed = isNaN(u.newBudgeted) ? 0 : roundToCent(u.newBudgeted);
			const changed = applyBudgetDeltaToCollections(
				budgetsMap,
				budgetsList,
				metadataByMonth,
				effectiveAllMonths,
				activeBudgetId,
				u.categoryId,
				u.month,
				parsed,
				budgetedTotals,
				overspendingTotals,
				budgetsIdxMap,
				metadataList,
				this._metaIdxByMonth
			);
			if (changed) anyChanged = true;
		}

		if (!anyChanged) return;

		for (let i = prevBudgetsLen; i < budgetsList.length; i++) {
			const b = budgetsList[i];
			this._budgetIdxByKey.set(`${b.category_id}_${b.month}`, i);
		}
		for (const [key, row] of budgetsMap.entries()) {
			this._budgetsByKey.set(key, row);
		}
		if (activeCutoff) {
			let histIdxByKey: Map<string, number> | null = null;
			for (const [key, row] of budgetsMap.entries()) {
				if (row.month >= activeCutoff) continue;
				const prev = origHistRowsByKey.get(key);
				if (prev === row) continue;
				if (!histIdxByKey) {
					this._historicalBudgetsCache = this._historicalBudgetsCache.slice();
					histIdxByKey = new Map<string, number>();
					for (let i = 0; i < this._historicalBudgetsCache.length; i++) {
						const hb = this._historicalBudgetsCache[i];
						histIdxByKey.set(`${hb.category_id}_${hb.month}`, i);
					}
				}
				const prevHist =
					prev ??
					(histIdxByKey.has(key)
						? this._historicalBudgetsCache[histIdxByKey.get(key)!]
						: undefined);
				const hIdx = histIdxByKey.get(key);
				if (hIdx !== undefined) {
					this._historicalBudgetsCache[hIdx] = row;
				} else {
					histIdxByKey.set(key, this._historicalBudgetsCache.length);
					this._historicalBudgetsCache.push(row);
				}
				const oldBudgeted = prevHist ? prevHist.budgeted : 0;
				const budgetDiff = roundToCent(row.budgeted - oldBudgeted);
				if (Math.abs(budgetDiff) > 0.0001) {
					this._historicalBudgetedTotals[row.month] = roundToCent(
						(this._historicalBudgetedTotals[row.month] || 0) + budgetDiff
					);
				}
				const oldOver = prevHist && prevHist.balance < -0.005 ? Math.abs(prevHist.balance) : 0;
				const newOver = row.balance < -0.005 ? Math.abs(row.balance) : 0;
				const overDiff = roundToCent(newOver - oldOver);
				if (Math.abs(overDiff) > 0.0001) {
					this._historicalOverspendingTotals[row.month] = Math.max(
						0,
						roundToCent((this._historicalOverspendingTotals[row.month] || 0) + overDiff)
					);
				}
			}
		}
		if (effectiveAllMonths !== this._allMonths) {
			this._allMonths = effectiveAllMonths;
		}
		this._monthlyBudgets = budgetsList;
		this.refreshBudgetsByKeyView();
		this.bumpCategoryBudgetRevs(touchedCatIds);
		this._monthlyMetadataList = metadataList;
		this._monthlyBudgetedTotals = budgetedTotals;
		this._monthlyOverspendingTotals = overspendingTotals;
	}

	optimisticUpdateTarget(
		categoryId: string,
		goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null,
		goalTarget: number | null,
		goalTargetMonth: string | null = null,
		goalNeedsWholeAmount: boolean | null = null,
		goalCadence: number | null = null,
		goalCadenceFrequency: number | null = null,
		goalDay: number | null = null,
		categoryName?: string,
		goalCreatedOn?: string | null
	) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const updatedCat: Category = {
				...this._categories[catIdx],
				goal_type: goalType,
				goal_target: goalTarget,
				goal_target_month: goalTargetMonth,
				goal_needs_whole_amount: goalNeedsWholeAmount,
				goal_cadence: goalCadence,
				goal_cadence_frequency: goalCadenceFrequency,
				goal_day: goalDay
			};
			if (goalCreatedOn !== undefined) {
				updatedCat.goal_created_on = goalCreatedOn;
				updatedCat.goal_creation_month = goalCreatedOn;
			}
			if (categoryName) {
				updatedCat.name = categoryName;
			}
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = updatedCat;
			this._categories = nextCategories;
		}

		let nextBudgets: MonthlyBudget[] | null = null;
		for (let i = 0; i < this._monthlyBudgets.length; i++) {
			const mb = this._monthlyBudgets[i];
			if (mb.category_id !== categoryId) continue;
			if (
				mb.goal_target !== null ||
				mb.goal_under_funded !== null ||
				mb.goal_percentage_complete !== null ||
				mb.goal_overall_left !== null ||
				mb.goal_overall_funded !== null
			) {
				if (!nextBudgets) {
					nextBudgets = this._monthlyBudgets.slice();
				}
				const clearedRow: MonthlyBudget = {
					...mb,
					goal_target: null,
					goal_under_funded: null,
					goal_percentage_complete: null,
					goal_overall_left: null,
					goal_overall_funded: null
				};
				nextBudgets[i] = clearedRow;
				this._budgetsByKey.set(`${mb.category_id}_${mb.month}`, clearedRow);
			}
		}
		if (nextBudgets) {
			this._monthlyBudgets = nextBudgets;
			this.refreshBudgetsByKeyView();
		}
		this.bumpCategoryBudgetRevs([categoryId]);
	}

	optimisticUpdateCategoryNote(categoryId: string, note: string | null) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = {
				...nextCategories[catIdx],
				note
			};
			this._categories = nextCategories;
		}
	}

	optimisticUpdateMonthNote(month: string, note: string | null) {
		const activeBudgetId = emberSync.activeBudgetId || '';
		if (
			this._metaIdxByMonth.size !== this._monthlyMetadataList.length &&
			this._monthlyMetadataList.length > 0
		) {
			this.rebuildMetaIndex(this._monthlyMetadataList);
		}
		const metaIdx = this._metaIdxByMonth.get(month);
		if (metaIdx !== undefined) {
			const nextMetadata = this._monthlyMetadataList.slice();
			nextMetadata[metaIdx] = {
				...nextMetadata[metaIdx],
				note
			};
			this._monthlyMetadataList = nextMetadata;
		} else {
			const nextMetadata = [
				...this._monthlyMetadataList,
				{
					id: activeBudgetId ? `${activeBudgetId}_${month}` : month,
					budget_id: activeBudgetId,
					month,
					income: 0,
					to_be_budgeted: 0,
					note
				}
			];
			this._metaIdxByMonth.set(month, nextMetadata.length - 1);
			this._monthlyMetadataList = nextMetadata;
		}
	}

	optimisticSnoozeUpdate(categoryId: string, month: string, isSnoozed: boolean) {
		const activeBudgetId = emberSync.activeBudgetId || '';
		if (
			this._budgetIdxByKey.size !== this._monthlyBudgets.length &&
			this._monthlyBudgets.length > 0
		) {
			this.rebuildBudgetIndex(this._monthlyBudgets);
		}
		const key = `${categoryId}_${month}`;
		const targetBudgetIdx = this._budgetIdxByKey.get(key);
		const snoozeVal = isSnoozed ? new Date().toISOString() : null;
		let nextRow: MonthlyBudget;
		if (targetBudgetIdx !== undefined) {
			const updated = this._monthlyBudgets.slice();
			nextRow = {
				...updated[targetBudgetIdx],
				goal_snoozed_at: snoozeVal
			};
			updated[targetBudgetIdx] = nextRow;
			this._monthlyBudgets = updated;
		} else {
			const seededRollover = resolvePriorRolloverBalance(
				categoryId,
				month,
				this._budgetsByKey,
				this._monthlyBudgets,
				activeBudgetId
			);
			nextRow = {
				category_id: categoryId,
				budget_id: activeBudgetId || undefined,
				month,
				budgeted: 0,
				activity: 0,
				balance: seededRollover,
				goal_snoozed_at: snoozeVal
			};
			const updated = [...this._monthlyBudgets, nextRow];
			this._budgetIdxByKey.set(key, updated.length - 1);
			this._monthlyBudgets = updated;
		}
		this._budgetsByKey.set(key, nextRow);
		if (this._loadedActiveCutoff && month < this._loadedActiveCutoff) {
			const histIdx = this._historicalBudgetsCache.findIndex(
				(hb) => hb.category_id === categoryId && hb.month === month
			);
			if (histIdx !== -1) {
				const nextHist = this._historicalBudgetsCache.slice();
				nextHist[histIdx] = nextRow;
				this._historicalBudgetsCache = nextHist;
			} else {
				this._historicalBudgetsCache = [...this._historicalBudgetsCache, nextRow];
			}
		}
		this.refreshBudgetsByKeyView();
		this.bumpCategoryBudgetRevs([categoryId]);
	}

	optimisticRenameCategory(categoryId: string, newName: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = {
				...nextCategories[catIdx],
				name: newName
			};
			this._categories = nextCategories;
		}
	}

	optimisticHideCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = {
				...nextCategories[catIdx],
				hidden: true
			};
			this._categories = nextCategories;
		}
	}

	optimisticUnhideCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = {
				...nextCategories[catIdx],
				hidden: false
			};
			this._categories = nextCategories;
		}
	}

	optimisticRenameCategoryGroup(groupId: string, newName: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			const nextGroups = this._groups.slice();
			nextGroups[gIdx] = {
				...nextGroups[gIdx],
				name: newName
			};
			this._groups = nextGroups;
		}
	}

	optimisticHideCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			const nextGroups = this._groups.slice();
			nextGroups[gIdx] = {
				...nextGroups[gIdx],
				hidden: true
			};
			this._groups = nextGroups;
		}
	}

	optimisticAddCategory(category: Category) {
		const exists = this._categories.some((c) => c.category_id === category.category_id);
		if (!exists) {
			this._categories = [...this._categories, category];
		}
	}

	reconcileCreatedCategoryId(tempCategoryId: string, realCategoryId?: string | null) {
		if (!tempCategoryId || tempCategoryId === realCategoryId) return;
		if (realCategoryId) {
			const realAlreadyInMemory = this._categories.some((c) => c.category_id === realCategoryId);
			if (realAlreadyInMemory) {
				this._categories = this._categories.filter((c) => c.category_id !== tempCategoryId);
				this._monthlyBudgets = this._monthlyBudgets.filter((b) => b.category_id !== tempCategoryId);
			} else {
				this._categories = this._categories.map((c) =>
					c.category_id === tempCategoryId ? { ...c, category_id: realCategoryId } : c
				);
				this._monthlyBudgets = this._monthlyBudgets.map((b) =>
					b.category_id === tempCategoryId ? { ...b, category_id: realCategoryId } : b
				);
			}
		} else {
			this._categories = this._categories.filter((c) => c.category_id !== tempCategoryId);
			this._monthlyBudgets = this._monthlyBudgets.filter((b) => b.category_id !== tempCategoryId);
		}
		this.rebuildBudgetIndex(this._monthlyBudgets);
		this._fullRefreshRev++;
	}

	optimisticUnhideCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			const nextGroups = this._groups.slice();
			nextGroups[gIdx] = {
				...nextGroups[gIdx],
				hidden: false
			};
			this._groups = nextGroups;
		}
	}

	private purgeDeletedCategoryBudgets(catIdSet: Set<string>) {
		if (catIdSet.size === 0) return;

		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
		if (typeof emberSync.markCategoryTombstoned === 'function') {
			for (const catId of catIdSet) {
				emberSync.markCategoryTombstoned(catId, activeBudgetId || undefined);
			}
		}

		const nextBudgets: MonthlyBudget[] = [];
		const nextBudgetedTotals = { ...this._monthlyBudgetedTotals };
		const nextOverspendingTotals = { ...this._monthlyOverspendingTotals };
		let removedAny = false;

		for (const b of this._monthlyBudgets) {
			if (catIdSet.has(b.category_id)) {
				removedAny = true;
				this._budgetsByKey.delete(`${b.category_id}_${b.month}`);
				if (Math.abs(b.budgeted) > 0.0001) {
					nextBudgetedTotals[b.month] = roundToCent(
						(nextBudgetedTotals[b.month] || 0) - b.budgeted
					);
				}
				if (b.balance < -0.005) {
					nextOverspendingTotals[b.month] = Math.max(
						0,
						roundToCent((nextOverspendingTotals[b.month] || 0) - Math.abs(b.balance))
					);
				}
			} else {
				nextBudgets.push(b);
			}
		}

		if (removedAny) {
			this._monthlyBudgets = nextBudgets;
			this.rebuildBudgetIndex(nextBudgets);
			this._monthlyBudgetedTotals = nextBudgetedTotals;
			this._monthlyOverspendingTotals = nextOverspendingTotals;
		}

		if (this._historicalBudgetsCache.length > 0) {
			const nextHist: MonthlyBudget[] = [];
			const nextHistBudgeted = { ...this._historicalBudgetedTotals };
			const nextHistOver = { ...this._historicalOverspendingTotals };
			let histRemoved = false;
			for (const b of this._historicalBudgetsCache) {
				if (catIdSet.has(b.category_id)) {
					histRemoved = true;
					if (Math.abs(b.budgeted) > 0.0001) {
						nextHistBudgeted[b.month] = roundToCent((nextHistBudgeted[b.month] || 0) - b.budgeted);
					}
					if (b.balance < -0.005) {
						nextHistOver[b.month] = Math.max(
							0,
							roundToCent((nextHistOver[b.month] || 0) - Math.abs(b.balance))
						);
					}
				} else {
					nextHist.push(b);
				}
			}
			if (histRemoved) {
				this._historicalBudgetsCache = nextHist;
				this._historicalBudgetedTotals = nextHistBudgeted;
				this._historicalOverspendingTotals = nextHistOver;
			}
		}
	}

	optimisticDeleteCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			const nextCategories = this._categories.slice();
			nextCategories[catIdx] = {
				...nextCategories[catIdx],
				deleted: true
			};
			this._categories = nextCategories;
		}
		this.purgeDeletedCategoryBudgets(new Set([categoryId]));
	}

	optimisticDeleteCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			const nextGroups = this._groups.slice();
			nextGroups[gIdx] = {
				...nextGroups[gIdx],
				deleted: true
			};
			this._groups = nextGroups;
		}
		let nextCategories: Category[] | null = null;
		const deletedChildCatIds = new Set<string>();
		for (let i = 0; i < this._categories.length; i++) {
			if (this._categories[i].group_id === groupId) {
				deletedChildCatIds.add(this._categories[i].category_id);
				if (!this._categories[i].deleted) {
					if (!nextCategories) {
						nextCategories = this._categories.slice();
					}
					nextCategories[i] = {
						...nextCategories[i],
						deleted: true
					};
				}
			}
		}
		if (nextCategories) {
			this._categories = nextCategories;
		}
		this.purgeDeletedCategoryBudgets(deletedChildCatIds);
	}

	// Async checker method to check local db population
	async getCategoryCount(): Promise<number> {
		return db.categories.count();
	}

	private _isHydratingHistory = false;

	private async hydrateHistoricalBudgetsInBackground(cutoffMonth: string) {
		if (this._isHydratingHistory) return;
		this._isHydratingHistory = true;
		try {
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';

			if (!activeBudgetId) {
				this._isHydratingHistory = false;
				return;
			}

			const historicalBudgets = await db.monthly_budgets
				.where('[budget_id+month]')
				.between([activeBudgetId, ''], [activeBudgetId, cutoffMonth], true, false)
				.toArray();

			const postAwaitBudgetId =
				emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
			if (postAwaitBudgetId && postAwaitBudgetId !== activeBudgetId) {
				return;
			}

			this._hasHydratedHistoryForBudget = activeBudgetId;

			if (historicalBudgets.length === 0) {
				this._isHydratingHistory = false;
				return;
			}

			// Merge historical budgets with cached historical & in-memory budgets (avoiding duplicates)
			const existingKeySet = new Set(
				this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`)
			);
			const existingHistKeySet = new Set(
				this._historicalBudgetsCache.map((b) => `${b.category_id}_${b.month}`)
			);
			const missingHistorical = historicalBudgets.filter(
				(b) => !existingKeySet.has(`${b.category_id}_${b.month}`)
			);
			const newHistCacheItems = historicalBudgets.filter(
				(b) => !existingHistKeySet.has(`${b.category_id}_${b.month}`)
			);
			if (newHistCacheItems.length > 0) {
				this._historicalBudgetsCache = [...this._historicalBudgetsCache, ...newHistCacheItems];
				for (const b of newHistCacheItems) {
					this._historicalBudgetedTotals[b.month] = roundToCent(
						(this._historicalBudgetedTotals[b.month] || 0) + b.budgeted
					);
					if (b.balance < -0.005) {
						this._historicalOverspendingTotals[b.month] = roundToCent(
							(this._historicalOverspendingTotals[b.month] || 0) + Math.abs(b.balance)
						);
					}
				}
			}

			if (missingHistorical.length > 0) {
				const newBudgetedTotals = { ...this._monthlyBudgetedTotals };
				const newOverspendingTotals = { ...this._monthlyOverspendingTotals };

				for (const b of missingHistorical) {
					newBudgetedTotals[b.month] = roundToCent((newBudgetedTotals[b.month] || 0) + b.budgeted);
					if (b.balance < -0.005) {
						newOverspendingTotals[b.month] = roundToCent(
							(newOverspendingTotals[b.month] || 0) + Math.abs(b.balance)
						);
					}
				}

				const prevLen = this._monthlyBudgets.length;
				const nextBudgets = [...this._monthlyBudgets, ...missingHistorical];
				if (this._budgetIdxByKey.size !== prevLen && prevLen > 0) {
					this.rebuildBudgetIndex(nextBudgets);
				} else {
					for (let i = prevLen; i < nextBudgets.length; i++) {
						const b = nextBudgets[i];
						const key = `${b.category_id}_${b.month}`;
						this._budgetIdxByKey.set(key, i);
						this._budgetsByKey.set(key, b);
					}
					this.refreshBudgetsByKeyView();
				}
				this._monthlyBudgets = nextBudgets;
				this._monthlyBudgetedTotals = newBudgetedTotals;
				this._monthlyOverspendingTotals = newOverspendingTotals;
				this._fullRefreshRev++;

				log.debug('repository.background_hydration_complete', {
					addedCount: missingHistorical.length
				});
			}
		} catch (err) {
			log.error('repository.background_hydration_failed', err);
		} finally {
			this._isHydratingHistory = false;
		}
	}

	/**
	 * On-demand fallback: ensures a specific month's budget data is in memory
	 * if the user navigates directly to a historical month before background hydration finishes.
	 */
	async ensureMonthLoaded(month: string) {
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
		if (!activeBudgetId) return;

		if (this._loadedBudgetId === activeBudgetId) {
			if (
				this._hasHydratedHistoryForBudget === activeBudgetId ||
				(this._loadedActiveCutoff !== null && month >= this._loadedActiveCutoff) ||
				this._loadedHistoricalMonths.has(month)
			) {
				return;
			}
		}

		const ensureStart = performance.now();
		try {
			const monthBudgets = await db.monthly_budgets
				.where('[budget_id+month]')
				.equals([activeBudgetId, month])
				.toArray();
			const postAwaitBudgetId =
				emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
			if (postAwaitBudgetId && postAwaitBudgetId !== activeBudgetId) {
				return;
			}
			if (this._loadedBudgetId !== activeBudgetId) {
				this._loadedHistoricalMonths.clear();
				this._historicalBudgetsCache = [];
				this._historicalBudgetedTotals = {};
				this._historicalOverspendingTotals = {};
				this._loadedBudgetId = activeBudgetId;
			}
			if (monthBudgets.length > 0) {
				const existingKeySet = new Set(
					this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`)
				);
				const existingHistKeySet = new Set(
					this._historicalBudgetsCache.map((b) => `${b.category_id}_${b.month}`)
				);
				const missing = monthBudgets.filter(
					(b) => !existingKeySet.has(`${b.category_id}_${b.month}`)
				);
				if (this._loadedActiveCutoff && month < this._loadedActiveCutoff) {
					const newHistItems = monthBudgets.filter(
						(b) => !existingHistKeySet.has(`${b.category_id}_${b.month}`)
					);
					if (newHistItems.length > 0) {
						this._historicalBudgetsCache = [...this._historicalBudgetsCache, ...newHistItems];
						for (const b of newHistItems) {
							this._historicalBudgetedTotals[b.month] = roundToCent(
								(this._historicalBudgetedTotals[b.month] || 0) + b.budgeted
							);
							if (b.balance < -0.005) {
								this._historicalOverspendingTotals[b.month] = roundToCent(
									(this._historicalOverspendingTotals[b.month] || 0) + Math.abs(b.balance)
								);
							}
						}
					}
				}
				if (missing.length > 0) {
					const newBudgetedTotals = { ...this._monthlyBudgetedTotals };
					const newOverspendingTotals = { ...this._monthlyOverspendingTotals };

					for (const b of missing) {
						newBudgetedTotals[b.month] = roundToCent(
							(newBudgetedTotals[b.month] || 0) + b.budgeted
						);
						if (b.balance < -0.005) {
							newOverspendingTotals[b.month] = roundToCent(
								(newOverspendingTotals[b.month] || 0) + Math.abs(b.balance)
							);
						}
					}

					const prevLen = this._monthlyBudgets.length;
					const nextBudgets = [...this._monthlyBudgets, ...missing];
					if (this._budgetIdxByKey.size !== prevLen && prevLen > 0) {
						this.rebuildBudgetIndex(nextBudgets);
					} else {
						for (let i = prevLen; i < nextBudgets.length; i++) {
							const b = nextBudgets[i];
							const key = `${b.category_id}_${b.month}`;
							this._budgetIdxByKey.set(key, i);
							this._budgetsByKey.set(key, b);
						}
						this.refreshBudgetsByKeyView();
					}
					this._monthlyBudgets = nextBudgets;
					this._monthlyBudgetedTotals = newBudgetedTotals;
					this._monthlyOverspendingTotals = newOverspendingTotals;
					this._fullRefreshRev++;
				}
			}
			this._loadedHistoricalMonths.add(month);
			const ensureMs = performance.now() - ensureStart;
			if (ensureMs >= 50) {
				log.metric('perf.ensure_month_ms', ensureMs);
			}
		} catch (err) {
			log.error('repository.ensure_month_failed', err, { month });
		}
	}

	// Disposal hook
	destroy() {
		if (browser && typeof window !== 'undefined') {
			window.removeEventListener('ynab-db-mutated', this.handleDbMutated);
		}
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._hydrationTimer) {
			clearTimeout(this._hydrationTimer);
			this._hydrationTimer = null;
		}
	}
}

export const budgetRepository = new BudgetRepository();
