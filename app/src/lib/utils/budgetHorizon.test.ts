import { describe, expect, it } from 'vitest';
import type { MonthlyBudget, MonthlyMetadata } from '../db';
import {
	adjustOptimisticGoalUnderFunded,
	computeCashOverspending,
	isGhostSyntheticBudgetRow,
	propagateBudgetEditsToRows
} from './budgetHorizon';

describe('isGhostSyntheticBudgetRow', () => {
	const baseGhost: MonthlyBudget = {
		category_id: 'cat-1',
		budget_id: 'budget-a',
		month: '2035-06-01',
		budgeted: 0,
		activity: 0,
		balance: 120,
		goal_under_funded: null
	};

	it('returns true for zero-budgeted, zero-activity rows with no native calc/goal fields beyond maxRealMonth', () => {
		expect(isGhostSyntheticBudgetRow(baseGhost, '2027-05-01')).toBe(true);
	});

	it('returns false when row.month <= maxRealMonth or maxRealMonth is empty', () => {
		expect(isGhostSyntheticBudgetRow(baseGhost, '2035-06-01')).toBe(false);
		expect(isGhostSyntheticBudgetRow(baseGhost, '2036-01-01')).toBe(false);
		expect(isGhostSyntheticBudgetRow(baseGhost, '')).toBe(false);
	});

	it('returns false when row has non-zero budgeted, non-zero activity, native outflows, or goal/snooze data', () => {
		expect(isGhostSyntheticBudgetRow({ ...baseGhost, budgeted: 50 }, '2027-05-01')).toBe(false);
		expect(isGhostSyntheticBudgetRow({ ...baseGhost, activity: -12 }, '2027-05-01')).toBe(false);
		expect(isGhostSyntheticBudgetRow({ ...baseGhost, cash_outflows: 0 }, '2027-05-01')).toBe(false);
		expect(isGhostSyntheticBudgetRow({ ...baseGhost, credit_outflows: 0 }, '2027-05-01')).toBe(
			false
		);
		expect(isGhostSyntheticBudgetRow({ ...baseGhost, goal_target: 100 }, '2027-05-01')).toBe(false);
		expect(
			isGhostSyntheticBudgetRow(
				{ ...baseGhost, goal_snoozed_at: '2026-12-01T00:00:00Z' },
				'2027-05-01'
			)
		).toBe(false);
	});
});

describe('computeCashOverspending & adjustOptimisticGoalUnderFunded', () => {
	it('computes cash overspending excluding credit card spending', () => {
		expect(computeCashOverspending(10, 0)).toBe(0);
		expect(computeCashOverspending(-50, -20)).toBe(30);
		expect(computeCashOverspending(-50, -80)).toBe(0);
	});

	it('updates goal_under_funded proportionally and clears cached 0 on decrease', () => {
		const row: MonthlyBudget = {
			category_id: 'c1',
			month: '2026-12-01',
			budgeted: 50,
			activity: 0,
			balance: 50,
			goal_under_funded: 50,
			goal_percentage_complete: 50,
			goal_overall_funded: 50,
			goal_overall_left: 50
		};
		adjustOptimisticGoalUnderFunded(row, 50, 80);
		expect(row.goal_under_funded).toBe(20);
		expect(row.goal_percentage_complete).toBeNull();

		row.goal_under_funded = 0;
		adjustOptimisticGoalUnderFunded(row, 80, 60);
		expect(row.goal_under_funded).toBeNull();
	});
});

describe('propagateBudgetEditsToRows', () => {
	it('propagates balance rollovers, overspending clamping, and metadata RTA chronologically', () => {
		const catMap = new Map<string, MonthlyBudget>([
			[
				'2026-12-01',
				{
					category_id: 'c1',
					budget_id: 'b1',
					month: '2026-12-01',
					budgeted: 100,
					activity: -120,
					balance: -20,
					cash_outflows: -120,
					credit_outflows: 0
				}
			],
			[
				'2027-01-01',
				{
					category_id: 'c1',
					budget_id: 'b1',
					month: '2027-01-01',
					budgeted: 50,
					activity: 0,
					balance: 50
				}
			]
		]);
		const metaByMonth = new Map<string, MonthlyMetadata>([
			[
				'2026-12-01',
				{
					id: 'b1_2026-12-01',
					budget_id: 'b1',
					month: '2026-12-01',
					income: 500,
					budgeted: 100,
					to_be_budgeted: 400,
					available_to_budget: 400,
					over_spent: -20
				}
			],
			[
				'2027-01-01',
				{
					id: 'b1_2027-01-01',
					budget_id: 'b1',
					month: '2027-01-01',
					income: 0,
					budgeted: 50,
					to_be_budgeted: 330,
					available_to_budget: 330,
					over_spent: 0
				}
			]
		]);

		// Increase Dec budgeted from 100 -> 150 (+50): covers -$20 cash overspending and rolls +$30 to Jan
		const res = propagateBudgetEditsToRows({
			updates: [{ categoryId: 'c1', month: '2026-12-01', newBudgeted: 150 }],
			budgetId: 'b1',
			catBudgetsByCategory: new Map([['c1', catMap]]),
			metaByMonth,
			allMonthsSorted: ['2026-12-01', '2027-01-01'],
			maxMaterializedByCategory: new Map([['c1', '2027-01-01']])
		});

		expect(res.dirtyBudgets.size).toBe(2);
		expect(catMap.get('2026-12-01')?.balance).toBe(30);
		expect(catMap.get('2027-01-01')?.balance).toBe(80);
		expect(metaByMonth.get('2026-12-01')?.over_spent).toBe(0);
		expect(metaByMonth.get('2026-12-01')?.available_to_budget).toBe(350);
		// Jan RTA drops by 50 (from budgeted +50) and recovers +20 (from Dec cash overspending cleared) => 300
		expect(metaByMonth.get('2027-01-01')?.available_to_budget).toBe(300);
	});

	it('skips zero-diff updates cleanly when alwaysMarkEditedCellDirty is false (Undo/Redo default)', () => {
		const catMap = new Map<string, MonthlyBudget>([
			[
				'2026-12-01',
				{
					category_id: 'c1',
					budget_id: 'b1',
					month: '2026-12-01',
					budgeted: 100,
					activity: 0,
					balance: 100
				}
			]
		]);
		const metaByMonth = new Map<string, MonthlyMetadata>([
			[
				'2026-12-01',
				{
					id: 'b1_2026-12-01',
					budget_id: 'b1',
					month: '2026-12-01',
					income: 500,
					budgeted: 100,
					to_be_budgeted: 400,
					available_to_budget: 400
				}
			]
		]);

		const res = propagateBudgetEditsToRows({
			updates: [{ categoryId: 'c1', month: '2026-12-01', newBudgeted: 100 }],
			budgetId: 'b1',
			catBudgetsByCategory: new Map([['c1', catMap]]),
			metaByMonth
		});

		expect(res.dirtyBudgets.size).toBe(0);
		expect(res.dirtyMetaMonths.size).toBe(0);
		expect(res.appliedUpdates[0].movementAmount).toBe(0);
	});
});
