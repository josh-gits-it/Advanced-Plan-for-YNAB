import { describe, expect, it } from 'vitest';
import type { Category, MonthlyBudget } from '$lib/db';
import { formatCategoryNote, type GroupCompanionSettings } from '$lib/utils';
import {
	applyDeficitCoverToProjectedAssignments,
	calculateAutoAssignEngine,
	ceilToCentFromDivision,
	computeCellTargetStatusEngine,
	computeGroupBudgetedRemainingRta,
	computeGroupRebalanceUpdates,
	computeGroupUnifiedTargetStatus,
	computeRemainingRtaUpdates,
	computeUnifiedTargetStatus,
	countWeekdayOccurrencesInMonth,
	getAvailablePillClass,
	getAvailableTooltipText,
	getCadenceMonths,
	getCycleStartMonth,
	getTargetInspectorTexts,
	hasNativeCategoryTarget,
	roundToCent
} from './targetAndAutoAssignEngine';

function makeCategory(overrides: Partial<Category> = {}): Category {
	return {
		category_id: 'cat-1',
		name: 'Groceries',
		group_id: 'grp-1',
		hidden: false,
		deleted: false,
		...overrides
	};
}

function makeBudget(
	categoryId: string,
	month: string,
	overrides: Partial<MonthlyBudget> = {}
): MonthlyBudget {
	return {
		category_id: categoryId,
		month,
		budgeted: 0,
		activity: 0,
		balance: 0,
		...overrides
	};
}

function makeBudgetMap(items: MonthlyBudget[]): Map<string, MonthlyBudget> {
	const map = new Map<string, MonthlyBudget>();
	for (const b of items) {
		map.set(`${b.category_id}_${b.month}`, b);
	}
	return map;
}

describe('computeRemainingRtaUpdates', () => {
	it('assigns positive RTA to a single category and splits evenly with remainder cents across multiple', () => {
		const single = computeRemainingRtaUpdates(
			[{ categoryId: 'c1', categoryName: 'Savings', currentAssigned: 25 }],
			120.5
		);
		expect(single.totalDelta).toBe(120.5);
		expect(single.updates).toEqual([
			{ categoryId: 'c1', categoryName: 'Savings', newBudgeted: 145.5 }
		]);

		const split = computeRemainingRtaUpdates(
			[
				{ categoryId: 'c1', categoryName: 'A', currentAssigned: 0 },
				{ categoryId: 'c2', categoryName: 'B', currentAssigned: 10 },
				{ categoryId: 'c3', categoryName: 'C', currentAssigned: 5 }
			],
			10
		);
		expect(split.totalDelta).toBe(10);
		expect(split.updates).toEqual([
			{ categoryId: 'c1', categoryName: 'A', newBudgeted: 3.34 },
			{ categoryId: 'c2', categoryName: 'B', newBudgeted: 13.33 },
			{ categoryId: 'c3', categoryName: 'C', newBudgeted: 8.33 }
		]);
	});

	it('deducts negative RTA clamping each category at 0 and returns exact clamped totalDelta', () => {
		const clampedSingle = computeRemainingRtaUpdates(
			[{ categoryId: 'c1', categoryName: 'Dining', currentAssigned: 50 }],
			-80
		);
		expect(clampedSingle.totalDelta).toBe(-50);
		expect(clampedSingle.updates).toEqual([
			{ categoryId: 'c1', categoryName: 'Dining', newBudgeted: 0 }
		]);

		const alreadyZero = computeRemainingRtaUpdates(
			[{ categoryId: 'c1', categoryName: 'Dining', currentAssigned: 0 }],
			-80
		);
		expect(alreadyZero.totalDelta).toBe(0);
		expect(alreadyZero.updates).toEqual([]);

		const multiDeduct = computeRemainingRtaUpdates(
			[
				{ categoryId: 'c1', categoryName: 'A', currentAssigned: 0 },
				{ categoryId: 'c2', categoryName: 'B', currentAssigned: 30 },
				{ categoryId: 'c3', categoryName: 'C', currentAssigned: 100 }
			],
			-75
		);
		expect(multiDeduct.totalDelta).toBe(-75);
		expect(multiDeduct.updates).toEqual([
			{ categoryId: 'c2', categoryName: 'B', newBudgeted: 0 },
			{ categoryId: 'c3', categoryName: 'C', newBudgeted: 55 }
		]);
	});

	it('returns empty updates for zero or near-zero RTA or empty category list', () => {
		expect(computeRemainingRtaUpdates([], 100)).toEqual({ updates: [], totalDelta: 0 });
		expect(
			computeRemainingRtaUpdates(
				[{ categoryId: 'c1', categoryName: 'A', currentAssigned: 50 }],
				0.002
			)
		).toEqual({ updates: [], totalDelta: 0 });
	});
});

describe('roundToCent', () => {
	it('rounds positive and negative half-cents symmetrically away from zero', () => {
		expect(roundToCent(1.005)).toBe(1.01);
		expect(roundToCent(-1.005)).toBe(-1.01);
		expect(roundToCent(2.675)).toBe(2.68);
		expect(roundToCent(-2.675)).toBe(-2.68);
		expect(roundToCent(0.005)).toBe(0.01);
		expect(roundToCent(-0.005)).toBe(-0.01);
		expect(roundToCent(0.145)).toBe(0.15);
		expect(roundToCent(-0.145)).toBe(-0.15);
		expect(roundToCent(-35.855)).toBe(-roundToCent(35.855));
	});

	it('eliminates IEEE-754 float drift', () => {
		expect(roundToCent(0.1 + 0.2)).toBe(0.3);
		expect(roundToCent(-(0.1 + 0.2))).toBe(-0.3);
		expect(roundToCent(19.99 * 3)).toBe(59.97);
		expect(roundToCent(123.454)).toBe(123.45);
		expect(roundToCent(-123.454)).toBe(-123.45);
		expect(roundToCent(123.456)).toBe(123.46);
		expect(roundToCent(-123.456)).toBe(-123.46);
	});

	it('normalizes -0 and near-zero negative values to +0', () => {
		expect(Object.is(roundToCent(0), 0)).toBe(true);
		expect(Object.is(roundToCent(-0), 0)).toBe(true);
		expect(Object.is(roundToCent(-0.004), 0)).toBe(true);
		expect(Object.is(roundToCent(0.004), 0)).toBe(true);
	});

	it('returns 0 for non-finite inputs', () => {
		expect(roundToCent(NaN)).toBe(0);
		expect(roundToCent(Infinity)).toBe(0);
		expect(roundToCent(-Infinity)).toBe(0);
	});
});

describe('ceilToCentFromDivision', () => {
	it('rounds up fractional cents like YNAB native targets', () => {
		expect(ceilToCentFromDivision(100, 3)).toBe(33.34);
		expect(ceilToCentFromDivision(0.01, 3)).toBe(0.01);
		expect(ceilToCentFromDivision(10, 6)).toBe(1.67);
	});

	it('avoids adding an extra cent on exact cent divisions', () => {
		expect(ceilToCentFromDivision(0.87, 3)).toBe(0.29);
		expect(ceilToCentFromDivision(100, 4)).toBe(25);
		expect(ceilToCentFromDivision(1200, 12)).toBe(100);
	});

	it('handles non-positive amounts, non-finite inputs, and small divisors safely', () => {
		expect(ceilToCentFromDivision(0, 3)).toBe(0);
		expect(ceilToCentFromDivision(-50, 3)).toBe(0);
		expect(ceilToCentFromDivision(NaN, 3)).toBe(0);
		expect(ceilToCentFromDivision(Infinity, 3)).toBe(0);
		expect(ceilToCentFromDivision(50, 0)).toBe(50);
		expect(ceilToCentFromDivision(50, -2)).toBe(50);
		expect(ceilToCentFromDivision(100, 2.9)).toBe(50);
	});
});

describe('countWeekdayOccurrencesInMonth', () => {
	it('counts weekly occurrences accurately for 28-, 29-, and 31-day months', () => {
		// Feb 2026: 28 days -> every weekday occurs 4 times
		for (let dow = 0; dow <= 6; dow++) {
			expect(countWeekdayOccurrencesInMonth('2026-02-01', dow, 1)).toBe(4);
		}

		// Mar 2026: 31 days starting Sunday (0) -> Sun(0), Mon(1), Tue(2) occur 5 times
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 0, 1)).toBe(5);
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 1, 1)).toBe(5);
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 2, 1)).toBe(5);
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 3, 1)).toBe(4);
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 6, 1)).toBe(4);

		// Feb 2024 (leap year): 29 days starting Thursday (4) -> Thu occurs 5 times
		expect(countWeekdayOccurrencesInMonth('2024-02-01', 4, 1)).toBe(5);
		expect(countWeekdayOccurrencesInMonth('2024-02-01', 5, 1)).toBe(4);
	});

	it('defaults missing weekday to Saturday and invalid months to 4', () => {
		// Jan 2026 starts Thu -> Saturdays are 3, 10, 17, 24, 31 (5)
		expect(countWeekdayOccurrencesInMonth('2026-01-01', null, 1)).toBe(5);
		expect(countWeekdayOccurrencesInMonth('', 0, 1)).toBe(4);
		expect(countWeekdayOccurrencesInMonth('invalid', 0, 1)).toBe(4);
		expect(countWeekdayOccurrencesInMonth('2026-13-01', 0, 1)).toBe(4);
	});

	it('counts biweekly occurrences anchored to anchorDateStr', () => {
		// Sundays in Mar 2026: 1, 8, 15, 22, 29 -> anchored at Mar 1 gives 1, 15, 29 (3)
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 0, 2, '2026-03-01')).toBe(3);
		// Sundays in Apr 2026: 5 (wk 5), 12 (wk 6), 19 (wk 7), 26 (wk 8) -> 12, 26 (2)
		expect(countWeekdayOccurrencesInMonth('2026-04-01', 0, 2, '2026-03-01')).toBe(2);
		// Every 3 weeks from Mar 1 -> Mar 1, Mar 22 (2)
		expect(countWeekdayOccurrencesInMonth('2026-03-01', 0, 3, '2026-03-01')).toBe(2);
	});
});

describe('cadence helpers', () => {
	it('maps YNAB goal_cadence and frequency to month intervals', () => {
		expect(getCadenceMonths(0, 1)).toBe(0);
		expect(getCadenceMonths(1, 1)).toBe(1);
		expect(getCadenceMonths(1, 3)).toBe(3);
		expect(getCadenceMonths(2, 1)).toBe(1);
		expect(getCadenceMonths(4, 1)).toBe(3);
		expect(getCadenceMonths(12, 1)).toBe(11);
		expect(getCadenceMonths(13, 1)).toBe(12);
		expect(getCadenceMonths(13, 2)).toBe(24);
		expect(getCadenceMonths(14, 1)).toBe(24);
	});

	it('computes cycle start month across year boundaries', () => {
		expect(getCycleStartMonth('2026-03-01', 12)).toBe('2025-04-01');
		expect(getCycleStartMonth('2026-06-01', 3)).toBe('2026-04-01');
		expect(getCycleStartMonth('2026-01-01', 1)).toBe('2026-01-01');
	});
});

describe('computeUnifiedTargetStatus', () => {
	it('evaluates monthly savings (MF) underfunded, funded, and pre-creation months', () => {
		const cat = makeCategory({
			goal_type: 'MF',
			goal_target: 200,
			goal_creation_month: '2026-03-01',
			goal_cadence: 1,
			goal_cadence_frequency: 1
		});
		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2026-02-01', { budgeted: 0, balance: 0 }),
			makeBudget('cat-1', '2026-03-01', { budgeted: 199.5, balance: 199.5 }),
			makeBudget('cat-1', '2026-04-01', { budgeted: 200, balance: 399.5 })
		]);

		const before = computeUnifiedTargetStatus(cat, '2026-02-01', budgets);
		expect(before.hasTarget).toBe(true);
		expect(before.appliesThisMonth).toBe(false);
		expect(before.monthlyNeedsMore).toBe(0);

		const partial = computeUnifiedTargetStatus(cat, '2026-03-01', budgets);
		expect(partial.appliesThisMonth).toBe(true);
		expect(partial.required).toBe(200);
		expect(partial.monthlyNeedsMore).toBe(0.5);
		expect(partial.isOnTrack).toBe(false);
		expect(partial.isMet).toBe(false);
		// 199.5 / 200 = 99.75% -> floored to 99 so underfunded never reads 100%
		expect(partial.percent).toBe(99);

		const met = computeUnifiedTargetStatus(cat, '2026-04-01', budgets);
		expect(met.monthlyNeedsMore).toBe(0);
		expect(met.isOnTrack).toBe(true);
		expect(met.isMet).toBe(true);
		expect(met.percent).toBe(100);
	});

	it('evaluates monthly NEED refill (uses rollover) vs set-aside (ignores rollover)', () => {
		const refillCat = makeCategory({
			goal_type: 'NEED',
			goal_target: 300,
			goal_needs_whole_amount: false,
			goal_cadence: 1
		});
		const setAsideCat = makeCategory({
			category_id: 'cat-2',
			goal_type: 'NEED',
			goal_target: 300,
			goal_needs_whole_amount: true,
			goal_cadence: 1
		});
		// Rollover = balance - assigned - activity = 200 - 100 - (-20) = 120
		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2026-03-01', { budgeted: 100, activity: -20, balance: 200 }),
			makeBudget('cat-2', '2026-03-01', { budgeted: 100, activity: -20, balance: 200 })
		]);

		const refill = computeUnifiedTargetStatus(refillCat, '2026-03-01', budgets);
		expect(refill.isRefillGoal).toBe(true);
		expect(refill.required).toBe(180);
		expect(refill.monthlyNeedsMore).toBe(80);
		expect(refill.overallFunded).toBe(220);

		const setAside = computeUnifiedTargetStatus(setAsideCat, '2026-03-01', budgets);
		expect(setAside.isRefillGoal).toBe(false);
		expect(setAside.required).toBe(300);
		expect(setAside.monthlyNeedsMore).toBe(200);
		expect(setAside.overallFunded).toBe(100);
	});

	it('scales weekly targets by exact weekday occurrences in the viewed month', () => {
		const weeklyCat = makeCategory({
			goal_type: 'NEED',
			goal_target: 50,
			goal_cadence: 2,
			goal_cadence_frequency: 1,
			goal_day: 0, // Sunday
			goal_needs_whole_amount: true
		});
		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2026-02-01', { budgeted: 200, balance: 200 }),
			makeBudget('cat-1', '2026-03-01', { budgeted: 200, balance: 200 })
		]);

		// Feb 2026 has 4 Sundays -> $200 target
		const feb = computeUnifiedTargetStatus(weeklyCat, '2026-02-01', budgets);
		expect(feb.perPeriodTarget).toBe(50);
		expect(feb.goal_target).toBe(200);
		expect(feb.monthlyNeedsMore).toBe(0);
		expect(feb.isMet).toBe(true);

		// Mar 2026 has 5 Sundays -> $250 target
		const mar = computeUnifiedTargetStatus(weeklyCat, '2026-03-01', budgets);
		expect(mar.goal_target).toBe(250);
		expect(mar.monthlyNeedsMore).toBe(50);
		expect(mar.isMet).toBe(false);
	});

	it('handles custom cadence, date-based rollover, and cycle reset after target month', () => {
		// Every 3 months ($100 due Mar 2026 -> next cycle due Jun 2026: Apr, May, Jun)
		const quarterlyCat = makeCategory({
			goal_type: 'NEED',
			goal_target: 100,
			goal_cadence: 1,
			goal_cadence_frequency: 3,
			goal_creation_month: '2026-01-01',
			goal_target_month: '2026-03-01',
			goal_needs_whole_amount: false
		});

		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2025-12-01', { budgeted: 0, activity: 0, balance: 0 }),
			makeBudget('cat-1', '2026-01-01', { budgeted: 33.34, activity: 0, balance: 33.34 }),
			makeBudget('cat-1', '2026-02-01', { budgeted: 33.33, activity: 0, balance: 66.67 }),
			makeBudget('cat-1', '2026-03-01', { budgeted: 33.33, activity: -80, balance: 20 }),
			// New cycle starts Apr 2026 with $20 rollover carried from Mar 2026
			makeBudget('cat-1', '2026-04-01', { budgeted: 0, activity: 0, balance: 20 })
		]);

		// In Jan 2026 (3 months remaining): ceil(100 / 3) = 33.34
		const jan = computeUnifiedTargetStatus(quarterlyCat, '2026-01-01', budgets);
		expect(jan.goal_target_month).toBe('2026-03-01');
		expect(jan.required).toBe(33.34);
		expect(jan.isOnTrack).toBe(true);
		expect(jan.isMet).toBe(false);
		expect(jan.isFutureGoal).toBe(true);

		// In Mar 2026 (final month): fundedPrior = 66.67, remaining = 33.33, assigned = 33.33 -> met
		const mar = computeUnifiedTargetStatus(quarterlyCat, '2026-03-01', budgets);
		expect(mar.required).toBe(33.33);
		expect(mar.overallFunded).toBe(100);
		expect(mar.overallLeft).toBe(0);
		expect(mar.isMet).toBe(true);

		// In Apr 2026: cycle resets to Jun 2026; $20 rollover reduces remaining to $80 across 3 months -> ceil(80/3) = 26.67
		const apr = computeUnifiedTargetStatus(quarterlyCat, '2026-04-01', budgets);
		expect(apr.goal_target_month).toBe('2026-06-01');
		expect(apr.required).toBe(26.67);
		expect(apr.overallFunded).toBe(20);
		expect(apr.overallLeft).toBe(80);
	});

	it('completes non-repeating (cadence 0) NEED target after its due month', () => {
		const oneTimeCat = makeCategory({
			goal_type: 'NEED',
			goal_target: 500,
			goal_cadence: 0,
			goal_creation_month: '2026-01-01',
			goal_target_month: '2026-03-01'
		});
		const budgets = makeBudgetMap([makeBudget('cat-1', '2026-04-01', { budgeted: 0, balance: 0 })]);

		const afterDue = computeUnifiedTargetStatus(oneTimeCat, '2026-04-01', budgets);
		expect(afterDue.goal_target_month).toBe('2026-03-01');
		expect(afterDue.required).toBe(0);
		expect(afterDue.overallLeft).toBe(0);
		expect(afterDue.isMet).toBe(true);
		expect(afterDue.percent).toBe(100);
	});

	it('handles snoozed targets and reflects snooze in pill styling', () => {
		const cat = makeCategory({
			goal_type: 'MF',
			goal_target: 150,
			goal_cadence: 1
		});
		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2026-03-01', {
				budgeted: 0,
				balance: 0,
				goal_snoozed_at: '2026-03-05T12:00:00Z'
			})
		]);

		const status = computeUnifiedTargetStatus(cat, '2026-03-01', budgets);
		expect(status.goal_snoozed_at).toBe('2026-03-05T12:00:00Z');
		expect(status.monthlyNeedsMore).toBe(150);
		expect(getAvailablePillClass(0, status, true)).toBe('positive goal');
		expect(getAvailablePillClass(0, status, false)).toBe('cautious goal');
	});

	it('clamps negative rollover to 0 when previous month was overspent', () => {
		const refillCat = makeCategory({
			goal_type: 'NEED',
			goal_target: 200,
			goal_needs_whole_amount: false,
			goal_cadence: 1
		});
		// balance (-50) - assigned (0) - activity (-20) = -30 -> clamped to 0 rollover
		const budgets = makeBudgetMap([
			makeBudget('cat-1', '2026-03-01', { budgeted: 0, activity: -20, balance: -50 })
		]);

		const status = computeUnifiedTargetStatus(refillCat, '2026-03-01', budgets);
		expect(status.required).toBe(200);
		expect(status.monthlyNeedsMore).toBe(200);
	});

	it('evaluates Target Balance (TB) and Target Balance by Date (TBD)', () => {
		const tbCat = makeCategory({
			category_id: 'cat-tb',
			goal_type: 'TB',
			goal_target: 1000
		});
		const tbdCat = makeCategory({
			category_id: 'cat-tbd',
			goal_type: 'TBD',
			goal_target: 1000,
			goal_target_month: '2026-05-01'
		});
		// Rollover 400, activity 0, assigned 100 -> balance 500
		const budgets = makeBudgetMap([
			makeBudget('cat-tb', '2026-03-01', { budgeted: 100, activity: 0, balance: 500 }),
			// Rollover 400, activity 0, assigned 200 -> balance 600; 3 months left (Mar, Apr, May)
			makeBudget('cat-tbd', '2026-03-01', { budgeted: 200, activity: 0, balance: 600 })
		]);

		const tb = computeUnifiedTargetStatus(tbCat, '2026-03-01', budgets);
		expect(tb.isTrueBalanceGoal).toBe(true);
		expect(tb.required).toBe(600);
		expect(tb.monthlyNeedsMore).toBe(500);
		expect(tb.overallNeedsMore).toBe(500);
		expect(tb.isMet).toBe(false);
		expect(tb.percent).toBe(50);

		const tbd = computeUnifiedTargetStatus(tbdCat, '2026-03-01', budgets);
		expect(tbd.isTrueBalanceGoal).toBe(true);
		expect(tbd.isDateBased).toBe(true);
		// Needed from Mar onward: 1000 - 400 = 600 across 3 months = 200/month
		expect(tbd.required).toBe(200);
		expect(tbd.monthlyNeedsMore).toBe(0);
		expect(tbd.isOnTrack).toBe(true);
		expect(tbd.overallNeedsMore).toBe(400);
		expect(tbd.isMet).toBe(false);
		expect(tbd.percent).toBe(60);
	});

	it('uses authoritative mcbc goal_under_funded for Credit Card Payoff by Date targets with goal_target === 0', () => {
		const ccPayoffCat = makeCategory({
			category_id: 'cat-cc',
			name: 'Sapphire Visa',
			type: 'creditCardPayment',
			goal_type: 'TBD',
			goal_target: 0,
			goal_target_month: '2026-12-01'
		});

		const budgets = makeBudgetMap([
			makeBudget('cat-cc', '2026-03-01', {
				budgeted: 50,
				activity: 0,
				balance: 50,
				goal_under_funded: 150,
				goal_overall_funded: 200,
				goal_overall_left: 600,
				goal_percentage_complete: 25
			}),
			makeBudget('cat-cc', '2026-04-01', {
				budgeted: 200,
				activity: 0,
				balance: 250,
				goal_under_funded: 0,
				goal_overall_funded: 400,
				goal_overall_left: 400,
				goal_percentage_complete: 50
			}),
			makeBudget('cat-cc', '2026-12-01', {
				budgeted: 200,
				activity: 0,
				balance: 800,
				goal_under_funded: 0,
				goal_overall_funded: 800,
				goal_overall_left: 0,
				goal_percentage_complete: 100
			})
		]);

		// Underfunded month: must read authoritative goal_under_funded (150) rather than evaluating as $0
		const underfunded = computeUnifiedTargetStatus(ccPayoffCat, '2026-03-01', budgets);
		expect(underfunded.hasTarget).toBe(true);
		expect(underfunded.appliesThisMonth).toBe(true);
		expect(underfunded.required).toBe(200);
		expect(underfunded.monthlyNeedsMore).toBe(150);
		expect(underfunded.overallFunded).toBe(200);
		expect(underfunded.overallLeft).toBe(600);
		expect(underfunded.overallNeedsMore).toBe(600);
		expect(underfunded.isOnTrack).toBe(false);
		expect(underfunded.isMet).toBe(false);
		expect(underfunded.percent).toBe(25);
		expect(getAvailablePillClass(50, underfunded, false)).toBe('cautious goal');
		expect(
			calculateAutoAssignEngine(
				'cat-cc',
				'2026-03-01',
				'underfunded',
				[ccPayoffCat],
				budgets,
				budgets
			)
		).toBe(150);

		// On-track month with remaining debt balance: on track but not fully paid off yet, and not overfunded
		const onTrack = computeUnifiedTargetStatus(ccPayoffCat, '2026-04-01', budgets);
		expect(onTrack.monthlyNeedsMore).toBe(0);
		expect(onTrack.isOnTrack).toBe(true);
		expect(onTrack.isMet).toBe(false);
		expect(onTrack.overallNeedsMore).toBe(400);
		expect(onTrack.percent).toBe(50);
		expect(getAvailablePillClass(250, onTrack, false)).toBe('positive goal');
		expect(
			calculateAutoAssignEngine(
				'cat-cc',
				'2026-04-01',
				'reduce_overfunding',
				[ccPayoffCat],
				budgets,
				budgets
			)
		).toBe(0);

		// Paid off completely
		const paidOff = computeUnifiedTargetStatus(ccPayoffCat, '2026-12-01', budgets);
		expect(paidOff.monthlyNeedsMore).toBe(0);
		expect(paidOff.isOnTrack).toBe(true);
		expect(paidOff.isMet).toBe(true);
		expect(paidOff.percent).toBe(100);
	});
});

describe('computeCellTargetStatusEngine and calculateAutoAssignEngine', () => {
	it('suppresses individual cell target when group has a group companion target (locked group)', () => {
		const groupTargetNote = formatCategoryNote('', {
			events: [],
			groupTargetType: 'MF',
			groupTargetAmount: 500
		});
		const cat1 = makeCategory({
			category_id: 'cat-1',
			group_id: 'grp-locked',
			goal_type: 'MF',
			goal_target: 100,
			note: groupTargetNote
		});
		const cat2 = makeCategory({
			category_id: 'cat-2',
			group_id: 'grp-locked',
			goal_type: 'MF',
			goal_target: 200
		});
		const budgets = makeBudgetMap([
			makeBudget('cat-2', '2026-03-01', { budgeted: 50, balance: 50 })
		]);

		expect(computeCellTargetStatusEngine(cat2, '2026-03-01', [cat1, cat2], budgets)).toBeNull();
	});

	it('calculates underfunded, overspending recovery, reduce_overfunding, and historical auto-assign options', () => {
		const catUnderfunded = makeCategory({
			category_id: 'cat-under',
			goal_type: 'MF',
			goal_target: 100,
			goal_cadence: 1
		});
		const catOverspent = makeCategory({
			category_id: 'cat-over',
			goal_type: 'MF',
			goal_target: 50,
			goal_cadence: 1
		});
		const catSnoozedOverspent = makeCategory({
			category_id: 'cat-snoozed',
			goal_type: 'MF',
			goal_target: 200,
			goal_cadence: 1
		});
		const catOverfunded = makeCategory({
			category_id: 'cat-excess',
			goal_type: 'MF',
			goal_target: 100,
			goal_cadence: 1
		});

		const categories = [catUnderfunded, catOverspent, catSnoozedOverspent, catOverfunded];
		const entries: MonthlyBudget[] = [
			makeBudget('cat-under', '2026-02-01', { budgeted: 80, activity: -60, balance: 20 }),
			makeBudget('cat-under', '2026-03-01', { budgeted: 40, activity: 0, balance: 60 }),
			// Overspent by $75 (> $25 target shortfall)
			makeBudget('cat-over', '2026-03-01', { budgeted: 25, activity: -100, balance: -75 }),
			// Snoozed target ($200) but overspent by $30 -> underfunded recovers only overspending
			makeBudget('cat-snoozed', '2026-03-01', {
				budgeted: 0,
				activity: -30,
				balance: -30,
				goal_snoozed_at: '2026-03-02T00:00:00Z'
			}),
			// Assigned $150 on $100 target, spent $120 -> available $30 caps reduce_overfunding at $30
			makeBudget('cat-excess', '2026-03-01', { budgeted: 150, activity: -120, balance: 30 })
		];
		const budgetMap = makeBudgetMap(entries);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'underfunded',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(60);

		expect(
			calculateAutoAssignEngine(
				'cat-over',
				'2026-03-01',
				'underfunded',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(75);

		expect(
			calculateAutoAssignEngine(
				'cat-snoozed',
				'2026-03-01',
				'underfunded',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(30);

		expect(
			calculateAutoAssignEngine(
				'cat-excess',
				'2026-03-01',
				'reduce_overfunding',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(30);

		expect(
			calculateAutoAssignEngine(
				'cat-snoozed',
				'2026-03-01',
				'reduce_overfunding',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(0);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'assigned_last',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(80);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'spent_last',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(60);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'avg_assigned',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(80);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'avg_spent',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(60);

		expect(
			calculateAutoAssignEngine(
				'cat-over',
				'2026-03-01',
				'reset_available',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(100);

		expect(
			calculateAutoAssignEngine(
				'cat-under',
				'2026-03-01',
				'reset_assigned',
				categories,
				budgetMap,
				budgetMap
			)
		).toBe(0);
	});

	it('excludes synthetic future rollover rows when calculating avg_assigned and avg_spent', () => {
		const cat = makeCategory({ category_id: 'cat-avg' });
		const syntheticFuture = {
			...makeBudget('cat-avg', '2026-04-01', { budgeted: 0, activity: 0, balance: 100 }),
			_syntheticFutureRollover: true
		};
		const map = makeBudgetMap([
			makeBudget('cat-avg', '2026-03-01', { budgeted: 120, activity: -90, balance: 30 }),
			syntheticFuture
		]);

		expect(
			calculateAutoAssignEngine('cat-avg', '2026-05-01', 'avg_assigned', [cat], map, map)
		).toBe(120);
		expect(calculateAutoAssignEngine('cat-avg', '2026-05-01', 'avg_spent', [cat], map, map)).toBe(
			90
		);
	});
});

describe('capped monthly and weekly custom targets (CAPPED_MF)', () => {
	function makeCappedCategory(
		customTarget: {
			cadence: 'monthly' | 'weekly';
			amount: number;
			cap: number;
			startMonth?: string | null;
			day?: number | null;
			snoozedMonths?: string[];
		},
		overrides: Partial<Category> = {}
	): Category {
		const note = formatCategoryNote(overrides.note ?? '', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				...customTarget
			}
		});
		return makeCategory({
			category_id: 'cat-capped',
			name: 'Auto Maintenance',
			...overrides,
			note
		});
	}

	it('handles monthly ramp-up, partial top-off, at-cap, and excess sweep-out scenarios', () => {
		const cat = makeCappedCategory({
			cadence: 'monthly',
			amount: 100,
			cap: 500,
			startMonth: '2026-01'
		});

		// 1. Ramp-up with $0 rollover, $0 assigned
		const sEmpty = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 0 })])
		);
		expect(sEmpty.hasTarget).toBe(true);
		expect(sEmpty.isCappedTarget).toBe(true);
		expect(sEmpty.required).toBe(100);
		expect(sEmpty.monthlyNeedsMore).toBe(100);
		expect(sEmpty.overallFunded).toBe(0);
		expect(sEmpty.overallLeft).toBe(500);
		expect(sEmpty.isOnTrack).toBe(false);
		expect(sEmpty.isMet).toBe(false);
		expect(sEmpty.percent).toBe(0);

		// 2. Partial assignment ($50 of $100)
		const sHalf = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 50, balance: 50 })])
		);
		expect(sHalf.monthlyNeedsMore).toBe(50);
		expect(sHalf.isOnTrack).toBe(false);
		expect(sHalf.percent).toBe(10);

		// 3. Full monthly contribution ($100) -> On Track at 20%
		const sFundedMonth = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 100, balance: 100 })])
		);
		expect(sFundedMonth.monthlyNeedsMore).toBe(0);
		expect(sFundedMonth.isOnTrack).toBe(true);
		expect(sFundedMonth.isMet).toBe(false);
		expect(sFundedMonth.percent).toBe(20);
		expect(getAvailablePillClass(100, sFundedMonth, false)).toBe('positive goal');

		// 4. Partial top-off month ($450 rollover -> requires $50)
		const sTopOffBefore = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 450 })])
		);
		expect(sTopOffBefore.required).toBe(50);
		expect(sTopOffBefore.monthlyNeedsMore).toBe(50);
		expect(sTopOffBefore.isOnTrack).toBe(false);
		expect(sTopOffBefore.percent).toBe(90);

		const sTopOffAfter = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 50, balance: 500 })])
		);
		expect(sTopOffAfter.required).toBe(50);
		expect(sTopOffAfter.monthlyNeedsMore).toBe(0);
		expect(sTopOffAfter.isOnTrack).toBe(true);
		expect(sTopOffAfter.isMet).toBe(true);
		expect(sTopOffAfter.percent).toBe(100);

		// 5. At cap ($500 rollover, $0 assigned) -> $0 required, Met
		const sAtCap = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 500 })])
		);
		expect(sAtCap.required).toBe(0);
		expect(sAtCap.monthlyNeedsMore).toBe(0);
		expect(sAtCap.isOnTrack).toBe(true);
		expect(sAtCap.isMet).toBe(true);
		expect(sAtCap.percent).toBe(100);

		// 6. Over cap + sweeping excess out ($600 rollover, -$100 assigned -> still at $500 cap, stays Met)
		const sSweepExact = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: -100, balance: 500 })])
		);
		expect(sSweepExact.required).toBe(0);
		expect(sSweepExact.monthlyNeedsMore).toBe(0);
		expect(sSweepExact.isOnTrack).toBe(true);
		expect(sSweepExact.isMet).toBe(true);

		// Sweeping below cap ($600 rollover, -$150 assigned -> drops to $450, needs $50)
		const sSweepBelow = computeUnifiedTargetStatus(
			cat,
			'2026-03-01',
			makeBudgetMap([makeBudget('cat-capped', '2026-03-01', { budgeted: -150, balance: 450 })])
		);
		expect(sSweepBelow.monthlyNeedsMore).toBe(50);
		expect(sSweepBelow.isOnTrack).toBe(false);
		expect(sSweepBelow.isMet).toBe(false);
	});

	it('keeps current month green on mid-month spending and resumes next month', () => {
		const cat = makeCappedCategory({
			cadence: 'monthly',
			amount: 100,
			cap: 500,
			startMonth: '2026-01'
		});
		const map = makeBudgetMap([
			// March: rolled over $500, spent $200 -> balance $300
			makeBudget('cat-capped', '2026-03-01', { budgeted: 0, activity: -200, balance: 300 }),
			// April: rolled over $300, $0 assigned -> asks for $100
			makeBudget('cat-capped', '2026-04-01', { budgeted: 0, activity: 0, balance: 300 })
		]);

		const march = computeUnifiedTargetStatus(cat, '2026-03-01', map);
		expect(march.required).toBe(0);
		expect(march.monthlyNeedsMore).toBe(0);
		expect(march.isOnTrack).toBe(true);
		expect(march.isMet).toBe(true);

		const april = computeUnifiedTargetStatus(cat, '2026-04-01', map);
		expect(april.required).toBe(100);
		expect(april.monthlyNeedsMore).toBe(100);
		expect(april.overallFunded).toBe(300);
		expect(april.overallLeft).toBe(200);
		expect(april.isOnTrack).toBe(false);
		expect(april.isMet).toBe(false);
		expect(april.percent).toBe(60);
	});

	it('handles startMonth, snooze, overspending, Auto-Assign, and multi-month projection', () => {
		const cat = makeCappedCategory({
			cadence: 'monthly',
			amount: 100,
			cap: 250,
			startMonth: '2026-04',
			snoozedMonths: ['2026-05']
		});
		const map = makeBudgetMap([
			makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 0 }),
			makeBudget('cat-capped', '2026-04-01', { budgeted: 100, balance: 100 }),
			makeBudget('cat-capped', '2026-05-01', { budgeted: 0, balance: 100 }),
			makeBudget('cat-capped', '2026-06-01', { budgeted: 100, balance: 200 }),
			makeBudget('cat-capped', '2026-07-01', { budgeted: 100, balance: 300 }),
			makeBudget('cat-capped', '2026-08-01', { budgeted: 0, activity: -350, balance: -50 })
		]);

		// Before startMonth
		const beforeStart = computeUnifiedTargetStatus(cat, '2026-03-01', map);
		expect(beforeStart.appliesThisMonth).toBe(false);
		expect(computeCellTargetStatusEngine(cat, '2026-03-01', [cat], map)).toBeNull();
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-03-01', 'underfunded', [cat], map, map)
		).toBe(0);

		// Snoozed month: Underfunded & Reduce Overfunding return 0
		const snoozed = computeUnifiedTargetStatus(cat, '2026-05-01', map);
		expect(snoozed.goal_snoozed_at).toBeTruthy();
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-05-01', 'underfunded', [cat], map, map)
		).toBe(0);
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-05-01', 'reduce_overfunding', [cat], map, map)
		).toBe(0);

		// Multi-month projection in July: rollover $200, cap $250 -> required $50, assigned $100 -> Reduce Overfunding $50
		const july = computeUnifiedTargetStatus(cat, '2026-07-01', map);
		expect(july.required).toBe(50);
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-07-01', 'reduce_overfunding', [cat], map, map)
		).toBe(50);

		// Overspending in August ($300 rollover - $350 activity = -$50 balance) -> Underfunded covers overspending
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-08-01', 'underfunded', [cat], map, map)
		).toBe(50);
	});

	it('supports weekly capped targets across 4-week and 5-week months', () => {
		// Day 0 = Sunday. Feb 2026 has 4 Sundays ($200), Mar 2026 has 5 Sundays ($250).
		const cat = makeCappedCategory({
			cadence: 'weekly',
			amount: 50,
			cap: 500,
			day: 0,
			startMonth: '2026-01'
		});
		const map = makeBudgetMap([
			makeBudget('cat-capped', '2026-02-01', { budgeted: 0, balance: 0 }),
			makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 200 }),
			makeBudget('cat-capped', '2026-04-01', { budgeted: 0, balance: 420 })
		]);

		const feb = computeUnifiedTargetStatus(cat, '2026-02-01', map);
		expect(feb.required).toBe(200);
		expect(feb.perPeriodTarget).toBe(50);

		const mar = computeUnifiedTargetStatus(cat, '2026-03-01', map);
		expect(mar.required).toBe(250);

		// Near cap: rollover $420, cap $500 -> capped at $80
		const apr = computeUnifiedTargetStatus(cat, '2026-04-01', map);
		expect(apr.required).toBe(80);
		expect(apr.monthlyNeedsMore).toBe(80);
	});

	it('gives native targets precedence over custom target notes', () => {
		const cat = makeCappedCategory(
			{ cadence: 'monthly', amount: 100, cap: 500 },
			{
				goal_type: 'TB',
				goal_target: 1000
			}
		);
		const map = makeBudgetMap([
			makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 200 })
		]);

		expect(hasNativeCategoryTarget(cat)).toBe(true);
		const status = computeUnifiedTargetStatus(cat, '2026-03-01', map);
		expect(status.isCustomTarget).toBe(false);
		expect(status.goal_type).toBe('TB');
		expect(status.goal_target).toBe(1000);
		expect(status.required).toBe(800);
		expect(
			calculateAutoAssignEngine('cat-capped', '2026-03-01', 'underfunded', [cat], map, map)
		).toBe(800);

		// Native target snooze also governs over a stale customTarget note without needing background cleanup
		const snoozedMap = makeBudgetMap([
			makeBudget('cat-capped', '2026-03-01', {
				budgeted: 0,
				balance: 200,
				goal_snoozed_at: '2026-03-02T00:00:00Z'
			})
		]);
		const snoozedStatus = computeUnifiedTargetStatus(cat, '2026-03-01', snoozedMap);
		expect(snoozedStatus.isCustomTarget).toBe(false);
		expect(snoozedStatus.goal_snoozed_at).toBe('2026-03-02T00:00:00Z');
		expect(
			calculateAutoAssignEngine(
				'cat-capped',
				'2026-03-01',
				'underfunded',
				[cat],
				snoozedMap,
				snoozedMap
			)
		).toBe(0);
	});

	it('formats inspector and tooltip texts for monthly and weekly capped targets', () => {
		const monthlyCat = makeCappedCategory({
			cadence: 'monthly',
			amount: 100,
			cap: 500,
			day: 15
		});
		const mMap = makeBudgetMap([
			makeBudget('cat-capped', '2026-03-01', { budgeted: 100, balance: 100 })
		]);
		const mStatus = computeUnifiedTargetStatus(monthlyCat, '2026-03-01', mMap);

		expect(getTargetInspectorTexts(mStatus, [monthlyCat])).toEqual({
			behavior: 'Set Aside $100.00 Each Month',
			byDate: 'Up to $500.00 Balance • By the 15th of the Month'
		});
		expect(getAvailableTooltipText(monthlyCat, { balance: 100 }, mStatus, '2026-03-01')).toBe(
			"$100.00 You're on track toward your $500.00 balance cap."
		);

		const weeklyCat = makeCappedCategory({
			cadence: 'weekly',
			amount: 50,
			cap: 400,
			day: 5
		});
		const wMap = makeBudgetMap([
			makeBudget('cat-capped', '2026-03-01', { budgeted: 0, balance: 400 })
		]);
		const wStatus = computeUnifiedTargetStatus(weeklyCat, '2026-03-01', wMap);

		expect(getTargetInspectorTexts(wStatus, [weeklyCat])).toEqual({
			behavior: 'Set Aside $50.00 Each Week',
			byDate: 'Up to $400.00 Balance • Every Friday'
		});
		expect(getAvailableTooltipText(weeklyCat, { balance: 400 }, wStatus, '2026-03-01')).toBe(
			"$400.00 You've reached your $400.00 balance cap!"
		);
	});
});

describe('rollover breakdown & group-target auto-assign suppression', () => {
	it('exposes non-negative rollover reconciling balance = rollover + assigned + activity', () => {
		const cat = makeCategory({
			category_id: 'cat-rollover',
			goal_type: 'MF',
			goal_target: 200,
			goal_creation_month: '2026-01-01'
		});

		// Prior month was overspent (-50): YNAB never rolls negative overspending forward
		const overspentPrevMap = makeBudgetMap([
			makeBudget('cat-rollover', '2026-02-01', { budgeted: 100, activity: -150, balance: -50 }),
			makeBudget('cat-rollover', '2026-03-01', { budgeted: 120, activity: -20, balance: 100 })
		]);
		const overspentStatus = computeUnifiedTargetStatus(cat, '2026-03-01', overspentPrevMap);
		expect(overspentStatus.prevBalance).toBe(-50);
		expect(overspentStatus.rollover).toBe(0);

		// Earliest loaded month without prevBudget still preserves true rollover (balance - assigned - activity)
		const earliestMap = makeBudgetMap([
			makeBudget('cat-rollover', '2026-01-01', { budgeted: 50, activity: -30, balance: 95 })
		]);
		const earliestStatus = computeUnifiedTargetStatus(cat, '2026-01-01', earliestMap);
		expect(earliestStatus.prevBalance).toBe(0);
		expect(earliestStatus.rollover).toBe(75);

		// CAPPED_MF custom target also exposes rollover
		const cappedCat = makeCategory({
			category_id: 'cat-capped-rollover',
			note: formatCategoryNote('', {
				events: [],
				customTarget: {
					type: 'CAPPED_MF',
					amount: 100,
					cap: 500,
					cadence: 'monthly',
					startMonth: '2026-01-01'
				}
			})
		});
		const cappedMap = makeBudgetMap([
			makeBudget('cat-capped-rollover', '2026-02-01', {
				budgeted: 100,
				activity: -40,
				balance: 210
			})
		]);
		const cappedStatus = computeUnifiedTargetStatus(cappedCat, '2026-02-01', cappedMap);
		expect(cappedStatus.rollover).toBe(150);
	});

	it('suppresses individual category target funding in auto-assign when group has an active groupTargetType', () => {
		const cat = makeCategory({
			category_id: 'cat-in-grp',
			group_id: 'grp-target',
			goal_type: 'MF',
			goal_target: 300,
			goal_creation_month: '2026-01-01'
		});

		const groupSettingsMap = new Map<string, GroupCompanionSettings>([
			[
				'grp-target',
				{
					groupNote: '',
					groupTargetType: 'MF',
					groupTargetAmount: 500,
					groupTargetMonth: null,
					groupTargetNeedsWholeAmount: null
				}
			]
		]);

		// Underfunded category (needs $200 more for individual target, but positive balance)
		const underfundedMap = makeBudgetMap([
			makeBudget('cat-in-grp', '2026-03-01', { budgeted: 100, activity: 0, balance: 100 })
		]);
		// Without group target, underfunded = 200
		expect(
			calculateAutoAssignEngine(
				'cat-in-grp',
				'2026-03-01',
				'underfunded',
				[cat],
				underfundedMap,
				underfundedMap
			)
		).toBe(200);
		// With active group target, individual target funding is suppressed -> 0
		expect(
			calculateAutoAssignEngine(
				'cat-in-grp',
				'2026-03-01',
				'underfunded',
				[cat],
				underfundedMap,
				underfundedMap,
				groupSettingsMap
			)
		).toBe(0);

		// Overspent category in a group-targeted group still covers cash overspending, not individual target
		const overspentMap = makeBudgetMap([
			makeBudget('cat-in-grp', '2026-03-01', { budgeted: 50, activity: -90, balance: -40 })
		]);
		expect(
			calculateAutoAssignEngine(
				'cat-in-grp',
				'2026-03-01',
				'underfunded',
				[cat],
				overspentMap,
				overspentMap,
				groupSettingsMap
			)
		).toBe(40);

		// Overfunded category in a group-targeted group suppresses individual reduce_overfunding -> 0
		const overfundedMap = makeBudgetMap([
			makeBudget('cat-in-grp', '2026-03-01', { budgeted: 450, activity: 0, balance: 450 })
		]);
		expect(
			calculateAutoAssignEngine(
				'cat-in-grp',
				'2026-03-01',
				'reduce_overfunding',
				[cat],
				overfundedMap,
				overfundedMap
			)
		).toBe(150);
		expect(
			calculateAutoAssignEngine(
				'cat-in-grp',
				'2026-03-01',
				'reduce_overfunding',
				[cat],
				overfundedMap,
				overfundedMap,
				groupSettingsMap
			)
		).toBe(0);

		// Also suppresses via note-backed fallback when groupSettingsMap is omitted
		const noteTargetedCat = makeCategory({
			category_id: 'cat-note-grp',
			group_id: 'grp-note-target',
			goal_type: 'MF',
			goal_target: 300,
			goal_creation_month: '2026-01-01',
			note: formatCategoryNote('', {
				events: [],
				groupTargetType: 'NEED',
				groupTargetAmount: 600
			})
		});
		const noteMap = makeBudgetMap([
			makeBudget('cat-note-grp', '2026-03-01', { budgeted: 100, activity: 0, balance: 100 })
		]);
		expect(
			calculateAutoAssignEngine(
				'cat-note-grp',
				'2026-03-01',
				'underfunded',
				[noteTargetedCat],
				noteMap,
				noteMap
			)
		).toBe(0);
	});
});

describe('computeGroupBudgetedRemainingRta', () => {
	it('adds positive remaining RTA to positive, zero, or negative assigned totals', () => {
		expect(computeGroupBudgetedRemainingRta(100, 50)).toEqual({
			newTotalBudget: 150,
			delta: 50
		});
		expect(computeGroupBudgetedRemainingRta(0, 75.25)).toEqual({
			newTotalBudget: 75.25,
			delta: 75.25
		});
		expect(computeGroupBudgetedRemainingRta(-50, 30)).toEqual({
			newTotalBudget: -20,
			delta: 30
		});
	});

	it('deducts negative remaining RTA down to 0 when currentlyAssigned is positive', () => {
		expect(computeGroupBudgetedRemainingRta(100, -40)).toEqual({
			newTotalBudget: 60,
			delta: -40
		});
		expect(computeGroupBudgetedRemainingRta(25, -40)).toEqual({
			newTotalBudget: 0,
			delta: -25
		});
	});

	it('returns 0 delta and never adds money when RTA is negative and currentlyAssigned <= 0', () => {
		expect(computeGroupBudgetedRemainingRta(0, -40)).toEqual({
			newTotalBudget: 0,
			delta: 0
		});
		expect(computeGroupBudgetedRemainingRta(-50, -20)).toEqual({
			newTotalBudget: -50,
			delta: 0
		});
		expect(computeGroupBudgetedRemainingRta(100, 0.001)).toEqual({
			newTotalBudget: 100,
			delta: 0
		});
	});
});

describe('computeGroupUnifiedTargetStatus', () => {
	const baseSettings: GroupCompanionSettings = {
		groupNote: '',
		groupTargetType: null,
		groupTargetAmount: null,
		groupTargetMonth: null,
		groupTargetNeedsWholeAmount: null
	};

	const groupCats = [
		makeCategory({ category_id: 'g-1', group_id: 'grp-1', name: 'Dining' }),
		makeCategory({ category_id: 'g-2', group_id: 'grp-1', name: 'Coffee' })
	];

	it('returns null when no target type or non-positive amount is set', () => {
		const bMap = makeBudgetMap([]);
		expect(
			computeGroupUnifiedTargetStatus('grp-1', 'Food', groupCats, baseSettings, '2026-03-01', bMap)
		).toBeNull();
		expect(
			computeGroupUnifiedTargetStatus(
				'grp-1',
				'Food',
				groupCats,
				{ ...baseSettings, groupTargetType: 'MF', groupTargetAmount: 0 },
				'2026-03-01',
				bMap
			)
		).toBeNull();
	});

	it('computes NEED progress across group categories accounting for rollover and needsWhole', () => {
		const bMap = makeBudgetMap([
			makeBudget('g-1', '2026-03-01', { budgeted: 60, activity: 0, balance: 160 }),
			makeBudget('g-2', '2026-03-01', { budgeted: 40, activity: 0, balance: 90 })
		]);
		const status = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{ ...baseSettings, groupTargetType: 'NEED', groupTargetAmount: 500, groupTargetCadence: 1, groupTargetCadenceFrequency: 1 },
			'2026-03-01',
			bMap
		);
		expect(status).not.toBeNull();
		expect(status!.isGroupTarget).toBe(true);
		expect(status!.required).toBe(350);
		expect(status!.assigned).toBe(100);
		expect(status!.monthlyNeedsMore).toBe(250);
		expect(status!.isMet).toBe(false);

		const wholeStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{
				...baseSettings,
				groupTargetType: 'NEED',
				groupTargetAmount: 500,
				groupTargetCadence: 1,
				groupTargetCadenceFrequency: 1,
				groupTargetNeedsWholeAmount: true
			},
			'2026-03-01',
			makeBudgetMap([
				makeBudget('g-1', '2026-03-01', { budgeted: 300, activity: 0, balance: 400 }),
				makeBudget('g-2', '2026-03-01', { budgeted: 200, activity: 0, balance: 250 })
			])
		);
		expect(wholeStatus!.required).toBe(500);
		expect(wholeStatus!.isMet).toBe(true);
		expect(wholeStatus!.percent).toBe(100);
	});

	it('supports weekly, TB balance, CAPPED_MF, future start month, and snoozing', () => {
		const bMap = makeBudgetMap([
			makeBudget('g-1', '2026-03-01', { budgeted: 100, activity: 0, balance: 400 }),
			makeBudget('g-2', '2026-03-01', { budgeted: 100, activity: 0, balance: 350 })
		]);

		const tbStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{ ...baseSettings, groupTargetType: 'TB', groupTargetAmount: 1000 },
			'2026-03-01',
			bMap
		);
		expect(tbStatus!.isTrueBalanceGoal).toBe(true);
		expect(tbStatus!.balance).toBe(750);
		expect(tbStatus!.needsMore).toBe(250);
		expect(tbStatus!.percent).toBe(75);

		// Weekly: 4 Fridays in March 2026 (6, 13, 20, 27) * 50 = 200
		const weeklyStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{
				...baseSettings,
				groupTargetType: 'NEED',
				groupTargetAmount: 50,
				groupTargetCadence: 2,
				groupTargetCadenceFrequency: 1,
				groupTargetDay: 5,
				groupTargetNeedsWholeAmount: true,
				groupTargetCreatedOn: '2026-03-01'
			},
			'2026-03-01',
			bMap
		);
		expect(weeklyStatus!.isMet).toBe(true);
		expect(weeklyStatus!.required).toBe(200);

		const cappedStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{
				...baseSettings,
				groupTargetType: 'CAPPED_MF',
				groupTargetAmount: 100,
				groupTargetCap: 1000,
				groupTargetCadence: 1,
				groupTargetCreatedOn: '2026-01-01'
			},
			'2026-03-01',
			bMap
		);
		expect(cappedStatus!.isCappedTarget).toBe(true);
		expect(cappedStatus!.goal_balance_cap).toBe(1000);
		expect(cappedStatus!.required).toBe(100);
		expect(cappedStatus!.isMet).toBe(false);

		const futureStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{
				...baseSettings,
				groupTargetType: 'MF',
				groupTargetAmount: 200,
				groupTargetCreatedOn: '2026-06-01'
			},
			'2026-03-01',
			bMap
		);
		expect(futureStatus!.hasTarget).toBe(true);
		expect(futureStatus!.appliesThisMonth).toBe(false);

		const snoozedStatus = computeGroupUnifiedTargetStatus(
			'grp-1',
			'Food',
			groupCats,
			{
				...baseSettings,
				groupTargetType: 'TB',
				groupTargetAmount: 1000,
				groupTargetSnoozedMonths: ['2026-03']
			},
			'2026-03-01',
			bMap
		);
		expect(snoozedStatus!.goal_snoozed_at).toBeTruthy();
		expect(snoozedStatus!.monthlyNeedsMore).toBe(250);
		expect(getAvailablePillClass(750, snoozedStatus, !!snoozedStatus!.goal_snoozed_at)).toBe(
			'positive goal'
		);
	});
});

describe('computeGroupRebalanceUpdates & applyDeficitCoverToProjectedAssignments', () => {
	it('covers deficit using largest positive sibling first and preserves sum(budgeted)', () => {
		const res = computeGroupRebalanceUpdates([
			{ categoryId: 'dining', categoryName: 'Dining', currentBudgeted: 100, currentBalance: -40 },
			{ categoryId: 'coffee', categoryName: 'Coffee', currentBudgeted: 100, currentBalance: 100 },
			{ categoryId: 'delivery', categoryName: 'Delivery', currentBudgeted: 20, currentBalance: 20 }
		]);
		expect(res.totalDeficit).toBe(40);
		expect(res.totalSurplus).toBe(120);
		expect(res.coverableAmount).toBe(40);
		expect(res.remainingDeficit).toBe(0);
		expect(res.updates).toEqual([
			{
				categoryId: 'dining',
				categoryName: 'Dining',
				newBudgeted: 140,
				delta: 40,
				role: 'deficit'
			},
			{
				categoryId: 'coffee',
				categoryName: 'Coffee',
				newBudgeted: 60,
				delta: -40,
				role: 'donor'
			}
		]);
		expect(res.updates.reduce((sum, u) => sum + u.delta, 0)).toBe(0);
	});

	it('cascades across multiple donors and allows negative budgeted from rollover surplus', () => {
		const res = computeGroupRebalanceUpdates([
			{ categoryId: 'a', categoryName: 'A', currentBudgeted: 0, currentBalance: -80 },
			{ categoryId: 'b', categoryName: 'B', currentBudgeted: 0, currentBalance: 50 },
			{ categoryId: 'c', categoryName: 'C', currentBudgeted: 20, currentBalance: 45 }
		]);
		expect(res.coverableAmount).toBe(80);
		expect(res.remainingDeficit).toBe(0);
		expect(res.updates).toEqual([
			{ categoryId: 'a', categoryName: 'A', newBudgeted: 80, delta: 80, role: 'deficit' },
			{ categoryId: 'b', categoryName: 'B', newBudgeted: -50, delta: -50, role: 'donor' },
			{ categoryId: 'c', categoryName: 'C', newBudgeted: -10, delta: -30, role: 'donor' }
		]);
	});

	it('caps cover at available surplus when the group as a whole is overspent', () => {
		const res = computeGroupRebalanceUpdates([
			{ categoryId: 'a', categoryName: 'A', currentBudgeted: 0, currentBalance: -100 },
			{ categoryId: 'b', categoryName: 'B', currentBudgeted: 50, currentBalance: 35 }
		]);
		expect(res.coverableAmount).toBe(35);
		expect(res.remainingDeficit).toBe(65);
		expect(res.updates).toEqual([
			{ categoryId: 'a', categoryName: 'A', newBudgeted: 35, delta: 35, role: 'deficit' },
			{ categoryId: 'b', categoryName: 'B', newBudgeted: 15, delta: -35, role: 'donor' }
		]);
	});

	it('returns no updates when all balances are non-negative or all non-positive', () => {
		expect(
			computeGroupRebalanceUpdates([
				{ categoryId: 'a', categoryName: 'A', currentBudgeted: 50, currentBalance: 50 },
				{ categoryId: 'b', categoryName: 'B', currentBudgeted: 20, currentBalance: 0 }
			]).updates
		).toEqual([]);
		expect(
			computeGroupRebalanceUpdates([
				{ categoryId: 'a', categoryName: 'A', currentBudgeted: 0, currentBalance: -20 },
				{ categoryId: 'b', categoryName: 'B', currentBudgeted: 0, currentBalance: 0 }
			]).updates
		).toEqual([]);
	});

	it('shifts projected surplus to cover projected deficits while keeping total group assignment exact', () => {
		const groupCats = [
			{ categoryId: 'dining', categoryName: 'Dining' },
			{ categoryId: 'coffee', categoryName: 'Coffee' }
		];
		// Dining spent $140 (oldBudgeted 100, oldBalance -40); Coffee spent $0 (oldBudgeted 100, oldBalance 100)
		// Ratio split puts 100 on each -> projected balances: Dining -40, Coffee +100
		const adjusted = applyDeficitCoverToProjectedAssignments(
			groupCats,
			[100, 100],
			[-40, 100],
			[100, 100]
		);
		expect(adjusted).toEqual([140, 60]);
		expect(adjusted[0] + adjusted[1]).toBe(200);
	});
});
