// app/src/lib/services/ynabInvariantMonitor.ts
// Isolated-world mathematical & reconciliation invariant checks against YNAB-native calculations.
// Emits privacy-safe warnings (no category names, payees, dollar amounts, or UUIDs).

import type { Category, MonthlyBudget, MonthlyMetadata } from '../db';
import { adjustMonthStr } from '../utils';
import { createLogger } from './logger';
import { bucketCount, telemetryService } from './telemetry';

const log = createLogger('invariant');

export interface BudgetInvariantParams {
	budgetId: string;
	currentMonthStr: string;
	activeCutoff: string;
	categories: Category[];
	budgets: MonthlyBudget[];
	metadataList: MonthlyMetadata[];
	budgetedTotals: Record<string, number>;
	excludedBudgetedTotals?: Readonly<Record<string, number>>;
	ignoredCategoryIds?: ReadonlySet<string>;
	skipOrphanCheck?: boolean;
}

const reportedInvariantKeys = new Set<string>();

export function resetInvariantMonitorForTests(): void {
	reportedInvariantKeys.clear();
}

function reportOnce(key: string, event: string, meta: Record<string, unknown>): void {
	if (reportedInvariantKeys.has(key)) return;
	reportedInvariantKeys.add(key);
	log.warn(event, meta);
}

export function bucketDollarDelta(absDelta: number): string {
	if (!Number.isFinite(absDelta) || absDelta <= 1) return '$0.01-$1';
	if (absDelta <= 50) return '$1-$50';
	return '$50+';
}

export function monthOffsetFrom(monthStr: string, currentMonthStr: string): number {
	const [y1, m1] = monthStr.split('-').map((n) => parseInt(n, 10));
	const [y2, m2] = currentMonthStr.split('-').map((n) => parseInt(n, 10));
	if (
		!Number.isFinite(y1) ||
		!Number.isFinite(m1) ||
		!Number.isFinite(y2) ||
		!Number.isFinite(m2)
	) {
		return 0;
	}
	return (y1 - y2) * 12 + (m1 - m2);
}

export function checkBudgetInvariants(params: BudgetInvariantParams): void {
	const {
		budgetId,
		currentMonthStr,
		activeCutoff,
		categories,
		budgets,
		metadataList,
		budgetedTotals,
		excludedBudgetedTotals,
		ignoredCategoryIds,
		skipOrphanCheck
	} = params;

	// A. Non-finite financial values check
	const budgetFields: Array<
		keyof Pick<MonthlyBudget, 'budgeted' | 'activity' | 'balance' | 'goal_under_funded'>
	> = ['budgeted', 'activity', 'balance', 'goal_under_funded'];
	const nonFiniteBudgetCounts = new Map<string, number>();
	for (const row of budgets) {
		for (const field of budgetFields) {
			const val = row[field];
			if (val !== undefined && val !== null && !Number.isFinite(val)) {
				nonFiniteBudgetCounts.set(field, (nonFiniteBudgetCounts.get(field) ?? 0) + 1);
			}
		}
	}
	for (const [field, count] of nonFiniteBudgetCounts.entries()) {
		reportOnce(`nan:monthly_budgets:${field}`, 'invariant.non_finite_value', {
			table: 'monthly_budgets',
			field,
			count: bucketCount(count, [1, 10])
		});
	}

	const metaFields: Array<
		keyof Pick<MonthlyMetadata, 'income' | 'to_be_budgeted' | 'budgeted' | 'available_to_budget'>
	> = ['income', 'to_be_budgeted', 'budgeted', 'available_to_budget'];
	const nonFiniteMetaCounts = new Map<string, number>();
	for (const row of metadataList) {
		for (const field of metaFields) {
			const val = row[field];
			if (val !== undefined && val !== null && !Number.isFinite(val)) {
				nonFiniteMetaCounts.set(field, (nonFiniteMetaCounts.get(field) ?? 0) + 1);
			}
		}
	}
	for (const [field, count] of nonFiniteMetaCounts.entries()) {
		reportOnce(`nan:monthly_metadata:${field}`, 'invariant.non_finite_value', {
			table: 'monthly_metadata',
			field,
			count: bucketCount(count, [1, 10])
		});
	}

	// B. Monthly budgeted sum vs YNAB native monthly_metadata.budgeted
	for (const meta of metadataList) {
		if (meta.budgeted === undefined || meta.budgeted === null || !Number.isFinite(meta.budgeted)) {
			continue;
		}
		if (meta.month < activeCutoff || meta.month > currentMonthStr) {
			continue;
		}
		const untrackedBudgeted = excludedBudgetedTotals?.[meta.month] ?? 0;
		const sumBudgeted = (budgetedTotals[meta.month] ?? 0) + untrackedBudgeted;
		const diff = Math.abs(sumBudgeted - meta.budgeted);
		if (diff > 0.02) {
			const offset = monthOffsetFrom(meta.month, currentMonthStr);
			reportOnce(`sum:${budgetId}:${offset}`, 'invariant.budgeted_sum_mismatch', {
				monthOffset: offset,
				deltaBucket: bucketDollarDelta(diff)
			});
		}
	}

	// C. Orphaned non-zero category budgets missing from categories list
	if (!skipOrphanCheck) {
		const knownCatIds = new Set<string>();
		for (const cat of categories) {
			knownCatIds.add(cat.category_id);
		}
		const orphanCatIds = new Set<string>();
		for (const b of budgets) {
			if (knownCatIds.has(b.category_id) || ignoredCategoryIds?.has(b.category_id)) continue;
			if (
				Math.abs(b.budgeted || 0) > 0.005 ||
				Math.abs(b.activity || 0) > 0.005 ||
				Math.abs(b.balance || 0) > 0.005
			) {
				orphanCatIds.add(b.category_id);
			}
		}
		if (orphanCatIds.size > 0) {
			reportOnce(`orphan:${budgetId}`, 'invariant.orphan_category_budgets', {
				orphanCats: bucketCount(orphanCatIds.size, [0, 1, 5, 20])
			});
		}
	}

	// D. Missing native cash_outflows & credit_outflows on active current-month rows
	let activeCurrentRows = 0;
	let missingNativeCalcsRows = 0;
	for (const b of budgets) {
		if (b.month !== currentMonthStr || ignoredCategoryIds?.has(b.category_id)) continue;
		if (Math.abs(b.budgeted || 0) > 0.005 || Math.abs(b.activity || 0) > 0.005) {
			activeCurrentRows++;
			if (b.cash_outflows == null && b.credit_outflows == null) {
				missingNativeCalcsRows++;
			}
		}
	}
	if (activeCurrentRows >= 3 && missingNativeCalcsRows / activeCurrentRows > 0.5) {
		reportOnce(`missing_calcs:${budgetId}`, 'invariant.missing_native_calcs', {
			activeRows: bucketCount(activeCurrentRows, [5, 25, 100])
		});
	}
}

export interface UndoRtaCheckParams {
	phase: 'refresh' | 'delta_patch';
	currentMonthStr: string;
	metadataList: MonthlyMetadata[];
	budgetedTotals: Record<string, number>;
	overspendingTotals: Record<string, number>;
	recentEdits: number;
	queuedItems: number;
	needMeta: boolean;
}

function classifyNumberState(val: number | undefined | null): 'missing' | 'zero' | 'pos' | 'neg' {
	if (val === undefined || val === null || !Number.isFinite(val)) return 'missing';
	if (Math.abs(val) < 0.005) return 'zero';
	return val > 0 ? 'pos' : 'neg';
}

function classifySign(val: number): '-' | '0' | '+' {
	if (!Number.isFinite(val) || Math.abs(val) < 0.005) return '0';
	return val > 0 ? '+' : '-';
}

function bucketDiffOrZero(val: number): string {
	const abs = Math.abs(val);
	if (!Number.isFinite(abs) || abs < 0.005) return '0';
	return bucketDollarDelta(abs);
}

/**
 * Emits a privacy-safe telemetry snapshot after undo/redo and follow-up delta syncs
 * so Rollover RTA drift can be isolated (no dollar amounts, UUIDs, names, or exact dates).
 */
export function emitUndoRtaCheckTelemetry(params: UndoRtaCheckParams): void {
	const {
		phase,
		currentMonthStr,
		metadataList,
		budgetedTotals,
		overspendingTotals,
		recentEdits,
		queuedItems,
		needMeta
	} = params;

	const prevMonthStr = adjustMonthStr(currentMonthStr, -1);
	let currMeta: MonthlyMetadata | undefined;
	let prevMeta: MonthlyMetadata | undefined;
	for (let i = 0; i < metadataList.length; i++) {
		const m = metadataList[i];
		if (m.month === currentMonthStr) currMeta = m;
		else if (m.month === prevMonthStr) prevMeta = m;
		if (currMeta && prevMeta) break;
	}

	const leftover = prevMeta ? (prevMeta.available_to_budget ?? prevMeta.to_be_budgeted ?? 0) : 0;
	const overspendingPrev =
		prevMeta && prevMeta.over_spent !== undefined
			? Math.abs(prevMeta.over_spent)
			: overspendingTotals[prevMonthStr] || 0;
	const currSum = budgetedTotals[currentMonthStr] || 0;
	const assignedThis = currMeta?.budgeted !== undefined ? currMeta.budgeted : currSum;
	const rolloverRta = leftover - overspendingPrev - assignedThis;

	const currDiff = currMeta?.budgeted !== undefined ? currMeta.budgeted - currSum : 0;
	const prevSum = budgetedTotals[prevMonthStr] || 0;
	const prevDiff = prevMeta?.budgeted !== undefined ? prevMeta.budgeted - prevSum : 0;

	telemetryService.record({
		world: 'content',
		kind: 'event',
		scope: 'budgetRepository',
		name: 'sync.undo_rta_check',
		meta: {
			phase,
			recentEdits,
			queuedItems,
			needMeta,
			prevHasMeta: Boolean(prevMeta),
			prevAtbState: classifyNumberState(prevMeta?.available_to_budget),
			prevOverZero: Math.abs(prevMeta?.over_spent ?? 0) < 0.005,
			currBudgetedState: classifyNumberState(currMeta?.budgeted),
			currSumDiff: bucketDiffOrZero(currDiff),
			currSumSign: classifySign(currDiff),
			prevSumDiff: bucketDiffOrZero(prevDiff),
			rolloverSign: classifySign(rolloverRta)
		}
	});
}
