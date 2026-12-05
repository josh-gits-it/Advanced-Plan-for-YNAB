import type { MonthlyBudget, MonthlyMetadata } from '../db';

function roundToCent(val: number): number {
	return Math.round((val + Number.EPSILON) * 100) / 100;
}

function getPreviousMonth(monthStr: string): string {
	if (!monthStr) return '';
	const [yStr, mStr, dStr] = monthStr.split('-');
	let y = parseInt(yStr, 10);
	let m = parseInt(mStr, 10) - 1;
	if (m < 1) {
		m = 12;
		y--;
	}
	return dStr !== undefined
		? `${y}-${String(m).padStart(2, '0')}-01`
		: `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Identifies legacy ghost synthetic rollover rows persisted beyond the furthest real
 * monthly_metadata month (e.g. by pre-cap syncQueue runs). Real YNAB rows either fall
 * within maxRealMonth or carry non-zero financial/outflow/goal data.
 */
export function isGhostSyntheticBudgetRow(row: MonthlyBudget, maxRealMonth: string): boolean {
	if (!maxRealMonth || !row.month || row.month <= maxRealMonth) return false;
	return (
		Math.abs(row.budgeted || 0) < 0.001 &&
		Math.abs(row.activity || 0) < 0.001 &&
		row.cash_outflows == null &&
		row.credit_outflows == null &&
		row.goal_target == null &&
		row.goal_percentage_complete == null &&
		row.goal_overall_funded == null &&
		row.goal_overall_left == null &&
		row.goal_snoozed_at == null
	);
}

export function computeCashOverspending(
	balance: number,
	creditOutflows: number | null | undefined
): number {
	if (balance >= -0.005) return 0;
	const creditAbs = Math.abs(creditOutflows ?? 0);
	return Math.max(0, roundToCent(Math.abs(balance) - creditAbs));
}

export function adjustOptimisticGoalUnderFunded(
	target: MonthlyBudget,
	oldBudgeted: number,
	newBudgeted: number
): void {
	target.goal_percentage_complete = null;
	target.goal_overall_funded = null;
	target.goal_overall_left = null;

	if (target.goal_under_funded !== undefined && target.goal_under_funded !== null) {
		const oldUF = roundToCent(target.goal_under_funded);
		const diff = roundToCent(newBudgeted - oldBudgeted);
		if (oldUF > 0.005) {
			const priorRequired = roundToCent(oldBudgeted + oldUF);
			target.goal_under_funded = Math.max(0, roundToCent(priorRequired - newBudgeted));
		} else if (diff < -0.005) {
			// Clear cached 0 so computeUnifiedTargetStatus recomputes exact underfunding from manualRequired
			target.goal_under_funded = null;
		} else {
			target.goal_under_funded = 0;
		}
	}
}

export interface BudgetEditUpdate {
	categoryId: string;
	month: string;
	newBudgeted: number;
}

export interface AppliedBudgetEdit extends BudgetEditUpdate {
	parsedBudgeted: number;
	oldBudgeted: number;
	movementAmount: number;
}

export interface PropagateBudgetEditsParams {
	updates: BudgetEditUpdate[];
	budgetId?: string;
	catBudgetsByCategory: Map<string, Map<string, MonthlyBudget>>;
	metaByMonth: Map<string, MonthlyMetadata>;
	allMonthsSorted?: string[];
	maxMaterializedByCategory?: Map<string, string>;
	alwaysMarkEditedCellDirty?: boolean;
}

export interface PropagateBudgetEditsResult {
	dirtyBudgets: Map<string, MonthlyBudget>;
	dirtyMetaMonths: Set<string>;
	appliedUpdates: AppliedBudgetEdit[];
}

/**
 * Pure chronological rollover-clamped propagation of budget assignment edits across
 * monthly_budgets and monthly_metadata. Shared by syncQueue.persistBudgetUpdatesToDexie
 * and emberSync immediate Undo/Redo propagation.
 */
export function propagateBudgetEditsToRows(
	params: PropagateBudgetEditsParams
): PropagateBudgetEditsResult {
	const {
		updates,
		budgetId,
		catBudgetsByCategory,
		metaByMonth,
		allMonthsSorted = [],
		maxMaterializedByCategory,
		alwaysMarkEditedCellDirty = false
	} = params;

	const dirtyBudgets = new Map<string, MonthlyBudget>();
	const dirtyMetaMonths = new Set<string>();
	const appliedUpdates: AppliedBudgetEdit[] = [];

	if (updates.length === 0) {
		return { dirtyBudgets, dirtyMetaMonths, appliedUpdates };
	}

	const sortedUpdates = [...updates].sort((a, b) => a.month.localeCompare(b.month));

	for (const u of sortedUpdates) {
		const parsedBudgeted = roundToCent(Number.isNaN(u.newBudgeted) ? 0 : u.newBudgeted);
		let byMonth = catBudgetsByCategory.get(u.categoryId);
		if (!byMonth) {
			byMonth = new Map<string, MonthlyBudget>();
			catBudgetsByCategory.set(u.categoryId, byMonth);
		}
		let target = byMonth.get(u.month);

		const oldBudgeted = roundToCent(target?.budgeted ?? 0);
		const movementAmount = roundToCent(parsedBudgeted - oldBudgeted);
		appliedUpdates.push({
			...u,
			parsedBudgeted,
			oldBudgeted,
			movementAmount
		});

		if (!target) {
			if (!alwaysMarkEditedCellDirty && Math.abs(movementAmount) < 0.001) {
				continue;
			}
			const prevMonthStr = getPreviousMonth(u.month);
			const prevB = byMonth.get(prevMonthStr);
			const rollover = prevB ? Math.max(0, roundToCent(prevB.balance)) : 0;
			target = {
				category_id: u.categoryId,
				month: u.month,
				budgeted: parsedBudgeted,
				activity: 0,
				balance: rollover,
				goal_under_funded: null,
				budget_id: budgetId || undefined
			};
			byMonth.set(u.month, target);
		} else {
			if (!target.budget_id && budgetId) {
				target.budget_id = budgetId;
			}
			if (Math.abs(movementAmount) >= 0.001 || alwaysMarkEditedCellDirty) {
				adjustOptimisticGoalUnderFunded(target, oldBudgeted, parsedBudgeted);
				target.budgeted = parsedBudgeted;
			}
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

		let maxMaterialized = maxMaterializedByCategory?.get(u.categoryId) || '';
		if (!maxMaterialized) {
			for (const mKey of byMonth.keys()) {
				if (mKey > maxMaterialized) maxMaterialized = mKey;
			}
		}

		const hasFullTimeline =
			allMonthsSorted.length > 0 &&
			allMonthsSorted.includes(u.month) &&
			(!maxMaterialized || allMonthsSorted[allMonthsSorted.length - 1] >= maxMaterialized);
		const monthTimeline = hasFullTimeline
			? allMonthsSorted
			: Array.from(new Set([...allMonthsSorted, ...byMonth.keys(), u.month])).sort((a, b) =>
					a.localeCompare(b)
				);

		const editIdx = monthTimeline.indexOf(u.month);
		if (editIdx === -1) {
			if (Math.abs(movementAmount) >= 0.001 || alwaysMarkEditedCellDirty) {
				const oldBal = roundToCent(target.balance ?? 0);
				const newBal = roundToCent(oldBal + movementAmount);
				target.balance = newBal;
				recordCashOverDelta(u.month, oldBal, newBal, target.credit_outflows);
				dirtyBudgets.set(`${u.categoryId}_${u.month}`, target);
			}
		} else {
			let incomingDelta = movementAmount;
			const hasBudgetMovement = Math.abs(movementAmount) >= 0.001;
			for (let i = editIdx; i < monthTimeline.length; i++) {
				const m = monthTimeline[i];
				if (i > editIdx && (!maxMaterialized || m > maxMaterialized) && !byMonth.has(m)) {
					continue;
				}
				const b = byMonth.get(m);
				if (!b) {
					if (i > editIdx && Math.abs(incomingDelta) >= 0.001) {
						const prevM = monthTimeline[i - 1];
						const prevB = byMonth.get(prevM);
						const newBal = prevB
							? Math.max(0, roundToCent(prevB.balance))
							: Math.max(0, incomingDelta);
						const oldBal = Math.max(0, roundToCent(newBal - incomingDelta));
						const created: MonthlyBudget = {
							category_id: u.categoryId,
							month: m,
							budgeted: 0,
							activity: 0,
							balance: newBal,
							goal_under_funded: null,
							budget_id: budgetId || undefined
						};
						byMonth.set(m, created);
						dirtyBudgets.set(`${u.categoryId}_${m}`, created);
						incomingDelta = roundToCent(Math.max(0, newBal) - Math.max(0, oldBal));
					}
					continue;
				}

				if (i > editIdx && hasBudgetMovement) {
					const needsGoalClear =
						b.goal_under_funded !== null ||
						b.goal_percentage_complete !== null ||
						b.goal_overall_funded !== null ||
						b.goal_overall_left !== null;
					if (needsGoalClear) {
						b.goal_under_funded = null;
						b.goal_percentage_complete = null;
						b.goal_overall_funded = null;
						b.goal_overall_left = null;
						dirtyBudgets.set(`${u.categoryId}_${m}`, b);
					}
				}

				if (Math.abs(incomingDelta) >= 0.001) {
					const oldBal = roundToCent(b.balance ?? 0);
					const newBal = roundToCent(oldBal + incomingDelta);
					b.balance = newBal;
					recordCashOverDelta(m, oldBal, newBal, b.credit_outflows);
					dirtyBudgets.set(`${u.categoryId}_${m}`, b);
					incomingDelta = roundToCent(Math.max(0, newBal) - Math.max(0, oldBal));
				} else if (i === editIdx && alwaysMarkEditedCellDirty) {
					dirtyBudgets.set(`${u.categoryId}_${m}`, b);
				}
			}
		}

		if (Math.abs(movementAmount) >= 0.001) {
			for (const [m, meta] of metaByMonth.entries()) {
				if (m === u.month) {
					meta.budgeted = roundToCent((meta.budgeted || 0) + movementAmount);
					meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - movementAmount);
					if (meta.available_to_budget !== undefined) {
						meta.available_to_budget = roundToCent(
							(meta.available_to_budget || 0) - movementAmount
						);
					}
					dirtyMetaMonths.add(m);
				} else if (m > u.month) {
					meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - movementAmount);
					if (meta.available_to_budget !== undefined) {
						meta.available_to_budget = roundToCent(
							(meta.available_to_budget || 0) - movementAmount
						);
					}
					dirtyMetaMonths.add(m);
				}
			}
		}

		for (const [overMonth, overDelta] of cashOverDeltaByMonth.entries()) {
			if (Math.abs(overDelta) < 0.005) continue;
			const overMeta = metaByMonth.get(overMonth);
			if (overMeta && overMeta.over_spent !== undefined) {
				const nextAbs = Math.max(0, roundToCent(Math.abs(overMeta.over_spent || 0) + overDelta));
				overMeta.over_spent = nextAbs < 0.005 ? 0 : -nextAbs;
				dirtyMetaMonths.add(overMonth);
			}
			for (const [k, meta] of metaByMonth.entries()) {
				if (k > overMonth) {
					meta.to_be_budgeted = roundToCent((meta.to_be_budgeted || 0) - overDelta);
					if (meta.available_to_budget !== undefined) {
						meta.available_to_budget = roundToCent((meta.available_to_budget || 0) - overDelta);
					}
					dirtyMetaMonths.add(k);
				}
			}
		}
	}

	return { dirtyBudgets, dirtyMetaMonths, appliedUpdates };
}
