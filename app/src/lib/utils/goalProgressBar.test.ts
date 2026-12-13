import { describe, expect, it } from 'vitest';
import type { Category, MonthlyBudget } from '$lib/db';
import { formatCategoryNote } from '$lib/utils';
import {
	computeUnifiedTargetStatus,
	getTargetInspectorTexts
} from '$lib/services/targetAndAutoAssignEngine';
import {
	buildGoalDescriptionStatus,
	computeGoalProgressSections,
	type GoalProgressTargetStatus
} from './goalProgressBar';

function makeCategory(overrides: Partial<Category> = {}): Category {
	return {
		category_id: 'cat-1',
		group_id: 'grp-1',
		name: 'Auto Maintenance',
		hidden: false,
		deleted: false,
		...overrides
	};
}

function makeBudget(
	category_id: string,
	month: string,
	overrides: Partial<MonthlyBudget> = {}
): MonthlyBudget {
	return {
		category_id,
		month,
		budgeted: 0,
		activity: 0,
		balance: 0,
		...overrides
	};
}

describe('computeGoalProgressSections', () => {
	const cappedCat = makeCategory({
		note: formatCategoryNote('', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 100,
				cap: 500,
				startMonth: '2026-01'
			}
		})
	});

	it('renders proportional cap progress for CAPPED_MF instead of short-circuiting into 100% full bar', () => {
		// 1. Partial monthly contribution ($50 of $100 toward $500 cap -> 10% amber)
		const bPartial = makeBudget('cat-1', '2026-03-01', { budgeted: 50, activity: 0, balance: 50 });
		const sPartial = computeUnifiedTargetStatus(
			cappedCat,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', bPartial]])
		);
		expect(sPartial.isRefillGoal).toBe(false);
		expect(computeGoalProgressSections(sPartial, bPartial, false)).toEqual([
			{ flex: 100, segments: [{ cls: 'is-partially-funded', width: 10 }] }
		]);

		// 2. On-track monthly contribution ($100 of $100 toward $500 cap -> 20% green, NOT 100%)
		const bOnTrack = makeBudget('cat-1', '2026-03-01', {
			budgeted: 100,
			activity: 0,
			balance: 100
		});
		const sOnTrack = computeUnifiedTargetStatus(
			cappedCat,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', bOnTrack]])
		);
		expect(sOnTrack.isOnTrack).toBe(true);
		expect(sOnTrack.isMet).toBe(false);
		expect(computeGoalProgressSections(sOnTrack, bOnTrack, false)).toEqual([
			{ flex: 100, segments: [{ cls: 'is-fully-funded', width: 20 }] }
		]);

		// 3. On-track with rollover ($300 rollover + $100 assigned = $400 of $500 cap -> 80% green single section)
		const bRamp = makeBudget('cat-1', '2026-03-01', { budgeted: 100, activity: 0, balance: 400 });
		const sRamp = computeUnifiedTargetStatus(
			cappedCat,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', bRamp]])
		);
		expect(computeGoalProgressSections(sRamp, bRamp, false)).toEqual([
			{ flex: 100, segments: [{ cls: 'is-fully-funded', width: 80 }] }
		]);

		// 4. Met cap ($500 rollover, $0 assigned -> 100% green)
		const bMet = makeBudget('cat-1', '2026-03-01', { budgeted: 0, activity: 0, balance: 500 });
		const sMet = computeUnifiedTargetStatus(
			cappedCat,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', bMet]])
		);
		expect(computeGoalProgressSections(sMet, bMet, false)).toEqual([
			{ flex: 100, segments: [{ cls: 'is-fully-funded', width: 100 }] }
		]);

		// 5. Mid-month spending while at cap ($500 rollover, -$200 spent, $300 remaining -> 40% spent + 60% green)
		const bSpent = makeBudget('cat-1', '2026-03-01', { budgeted: 0, activity: -200, balance: 300 });
		const sSpent = computeUnifiedTargetStatus(
			cappedCat,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', bSpent]])
		);
		expect(computeGoalProgressSections(sSpent, bSpent, false)).toEqual([
			{
				flex: 100,
				segments: [
					{ cls: 'is-fully-funded-spending', width: 40 },
					{ cls: 'is-fully-funded', width: 60 }
				]
			}
		]);
	});

	it('preserves NEED refill fallback when isRefillGoal is omitted and keeps MF two-section layout', () => {
		const needRefillWithoutFlag: GoalProgressTargetStatus = {
			goal_type: 'NEED',
			goal_needs_whole_amount: false,
			isDateBased: false,
			isMet: false,
			isOnTrack: false,
			percent: 50,
			isFutureGoal: false,
			isFullyFunded: false,
			assigned: 50,
			required: 100,
			needsMore: 50,
			goal_target: 100
		};
		expect(
			computeGoalProgressSections(
				needRefillWithoutFlag,
				{ budgeted: 50, activity: 0, balance: 50 },
				false
			)
		).toEqual([{ flex: 100, segments: [{ cls: 'is-partially-funded', width: 50 }] }]);

		const mfWholeAmount: GoalProgressTargetStatus = {
			goal_type: 'MF',
			goal_needs_whole_amount: true,
			isRefillGoal: false,
			isMet: true,
			isOnTrack: true,
			percent: 100,
			isFutureGoal: false,
			isFullyFunded: true,
			assigned: 100,
			required: 100,
			needsMore: 0,
			goal_target: 100
		};
		// Rollover $100 + assigned $100 -> 2 equal 50/50 sections
		expect(
			computeGoalProgressSections(
				mfWholeAmount,
				{ budgeted: 100, activity: 0, balance: 200 },
				false
			)
		).toEqual([
			{ flex: 50, segments: [{ cls: 'is-fully-funded', width: 100 }] },
			{ flex: 50, segments: [{ cls: 'is-fully-funded', width: 100 }] }
		]);
	});
});

describe('buildGoalDescriptionStatus', () => {
	it('prioritizes tStatus fields over stale or default-false category columns for CAPPED_MF tooltips', () => {
		// Simulate a category whose native goal was cleared/defaulted by Ember ingest
		// (goal_needs_whole_amount: false, stale goal_cadence/goal_day/goal_cadence_frequency)
		const catWithStaleNativeFields = makeCategory({
			goal_type: null,
			goal_needs_whole_amount: false,
			goal_cadence: 1,
			goal_cadence_frequency: 3,
			goal_day: 15,
			note: formatCategoryNote('', {
				events: [],
				customTarget: {
					type: 'CAPPED_MF',
					cadence: 'weekly',
					amount: 50,
					cap: 400,
					day: 5,
					startMonth: '2026-01'
				}
			})
		});

		const b = makeBudget('cat-1', '2026-03-01', { budgeted: 50, balance: 50 });
		const tStatus = computeUnifiedTargetStatus(
			catWithStaleNativeFields,
			'2026-03-01',
			new Map([['cat-1_2026-03-01', b]])
		);

		const resolved = buildGoalDescriptionStatus(tStatus, catWithStaleNativeFields);
		expect(resolved.goal_type).toBe('CAPPED_MF');
		expect(resolved.goal_needs_whole_amount).toBe(true);
		expect(resolved.goal_cadence).toBe(2);
		expect(resolved.goal_cadence_frequency).toBe(1);
		expect(resolved.goal_day).toBe(5);

		expect(getTargetInspectorTexts(resolved, [catWithStaleNativeFields])).toEqual({
			behavior: 'Set Aside $50.00 Each Week',
			byDate: 'Up to $400.00 Balance • Every Friday'
		});
	});
});
