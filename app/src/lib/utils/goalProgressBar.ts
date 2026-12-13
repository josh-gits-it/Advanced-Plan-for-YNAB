import type { Category } from '$lib/db';
import type { TargetStatusLike } from '$lib/services/targetAndAutoAssignEngine';

export interface GoalProgressTargetStatus {
	goal_type: 'MF' | 'NEED' | 'TB' | 'TBD' | 'CAPPED_MF' | string;
	isCustomTarget?: boolean;
	isCappedTarget?: boolean;
	goal_balance_cap?: number | null;
	isMet: boolean;
	isOnTrack?: boolean;
	isTrueBalanceGoal?: boolean;
	isDateBasedNeed?: boolean;
	isRefillGoal?: boolean;
	isBalanceGoal?: boolean;
	isDateBased?: boolean;
	percent: number;
	isFutureGoal: boolean;
	isFullyFunded: boolean;
	assigned: number;
	balance?: number;
	overallFunded?: number;
	required: number;
	needsMore: number;
	monthlyNeedsMore?: number;
	goal_target: number;
	perPeriodTarget?: number;
	goal_target_month?: string | null;
	goal_day?: number | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_needs_whole_amount?: boolean | null;
	creationBalance?: number;
}

export interface GoalProgressBudget {
	budgeted: number;
	activity: number;
	balance: number;
}

export interface GoalProgressSegment {
	cls: string;
	width: number;
}

export interface GoalProgressSection {
	flex: number;
	segments: GoalProgressSegment[];
}

/**
 * Resolves the status object passed to `getTargetInspectorTexts` for the progress bar tooltip,
 * prioritizing computed `tStatus.*` fields over raw `category.*` fields so custom targets
 * (`CAPPED_MF`) are never clobbered by stale or default-false native category columns.
 */
export function buildGoalDescriptionStatus(
	tStatus: GoalProgressTargetStatus,
	category?: Category | null
): TargetStatusLike {
	const targetVal = tStatus.perPeriodTarget ?? category?.goal_target ?? tStatus.goal_target;
	const resolvedGoalType =
		(tStatus.goal_type && tStatus.goal_type !== 'NONE' ? tStatus.goal_type : undefined) ??
		category?.goal_type ??
		tStatus.goal_type;

	return {
		...tStatus,
		category: category ?? undefined,
		goal_type: resolvedGoalType,
		perPeriodTarget: targetVal,
		goal_needs_whole_amount:
			tStatus.goal_needs_whole_amount ?? category?.goal_needs_whole_amount ?? false,
		goal_cadence: tStatus.goal_cadence ?? category?.goal_cadence ?? 1,
		goal_cadence_frequency: tStatus.goal_cadence_frequency ?? category?.goal_cadence_frequency ?? 1,
		goal_target_month: tStatus.goal_target_month ?? category?.goal_target_month,
		goal_day: tStatus.goal_day ?? category?.goal_day
	};
}

/**
 * Computes the YNAB-native multi-section progress bar layout.
 */
export function computeGoalProgressSections(
	tStatus: GoalProgressTargetStatus,
	budget: GoalProgressBudget,
	isSnoozed: boolean
): GoalProgressSection[] {
	const { goal_type, goal_target, isMet, goal_needs_whole_amount } = tStatus;
	const isFundedThisMonth = !!(tStatus.isOnTrack ?? isMet);
	const { budgeted, activity, balance } = budget;

	// No target -> empty bar (unless goal_type === 'NONE')
	if (!goal_type || (goal_type !== 'NONE' && (!goal_target || goal_target <= 0))) {
		return [{ flex: 100, segments: [] }];
	}

	// Snoozed -> fully funded look
	if (isSnoozed) {
		return [{ flex: 100, segments: [{ cls: 'is-fully-funded', width: 100 }] }];
	}

	const target = goal_target;
	const spending = Math.max(0, -activity); // positive dollars spent
	const isOverspent = balance < -0.005;

	const color = isFundedThisMonth ? 'is-fully-funded' : 'is-partially-funded';
	const spentColor = isFundedThisMonth
		? 'is-fully-funded-spending'
		: 'is-partially-funded-spending';

	// CASE 0: NO TARGET CATEGORY
	if (goal_type === 'NONE') {
		if (isOverspent) {
			const overspentAmount = Math.abs(balance);
			const fundedAmount = Math.max(0, balance + spending);
			if (spending <= 0.005) {
				return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
			}
			const totalPool = Math.max(spending, fundedAmount + overspentAmount);
			if (totalPool <= 0.005) {
				return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
			}
			const segs: GoalProgressSegment[] = [];
			if (fundedAmount > 0.005) {
				segs.push({
					cls: 'is-fully-funded-spending',
					width: Math.min(100, (fundedAmount / totalPool) * 100)
				});
			}
			if (overspentAmount > 0.005) {
				segs.push({
					cls: 'is-overspent',
					width: Math.min(100, (overspentAmount / totalPool) * 100)
				});
			}
			return [{ flex: 100, segments: segs }];
		}

		const total = balance + spending;
		if (total <= 0.005) {
			return [{ flex: 100, segments: [] }];
		}

		const segs: GoalProgressSegment[] = [];
		if (spending > 0.005) {
			segs.push({ cls: 'is-fully-funded-spending', width: (spending / total) * 100 });
		}
		if (balance > 0.005) {
			segs.push({ cls: 'is-fully-funded', width: (balance / total) * 100 });
		}
		return [{ flex: 100, segments: segs }];
	}

	// CASE 1: OVERSPENT CATEGORY
	if (isOverspent) {
		const overspentAmount = Math.abs(balance);
		const fundedAmount = Math.max(0, balance + spending);
		if (spending <= 0.005) {
			return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
		}

		const prev = Math.max(0, balance - budgeted + spending);

		const isSimpleBalance =
			goal_type === 'TB' ||
			goal_type === 'CAPPED_MF' ||
			Boolean(tStatus.isCappedTarget) ||
			(goal_type === 'NEED' && goal_needs_whole_amount === false && !tStatus.goal_target_month);

		if (isSimpleBalance) {
			const totalAmount = Math.max(spending, fundedAmount + overspentAmount);
			if (totalAmount <= 0.005) {
				return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
			}
			const pool = Math.max(target, totalAmount);
			const sectionFlex = pool > 0.005 ? Math.min(100, (totalAmount / pool) * 100) : 100;
			const segs: GoalProgressSegment[] = [];
			if (fundedAmount > 0.005) {
				segs.push({ cls: spentColor, width: Math.min(100, (fundedAmount / totalAmount) * 100) });
			}
			if (overspentAmount > 0.005) {
				segs.push({
					cls: 'is-overspent',
					width: Math.min(100, (overspentAmount / totalAmount) * 100)
				});
			}
			return [{ flex: sectionFlex, segments: segs }];
		}

		const hasPrev = prev > 0.005;
		if (hasPrev) {
			const spendFromPrev = Math.min(spending, prev);
			const spendFromCurrent = Math.max(0, spending - spendFromPrev);
			const effectiveBudgeted = Math.max(0, budgeted);
			const spendFromCurrentFunded = Math.min(spendFromCurrent, effectiveBudgeted);
			const spendFromCurrentOverspent = Math.max(
				overspentAmount,
				spendFromCurrent - spendFromCurrentFunded
			);

			const section2Size = Math.max(
				target,
				effectiveBudgeted + spendFromCurrentOverspent,
				spendFromCurrentFunded + spendFromCurrentOverspent
			);
			const pool = prev + section2Size;
			if (pool <= 0.005 || section2Size <= 0.005) {
				return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
			}

			const flex1 = (prev / pool) * 100;
			const flex2 = (section2Size / pool) * 100;

			const segs1: GoalProgressSegment[] = [{ cls: spentColor, width: 100 }];

			const segs2: GoalProgressSegment[] = [];
			if (spendFromCurrentFunded > 0.005) {
				segs2.push({
					cls: spentColor,
					width: Math.min(100, (spendFromCurrentFunded / section2Size) * 100)
				});
			}
			if (spendFromCurrentOverspent > 0.005) {
				segs2.push({
					cls: 'is-overspent',
					width: Math.min(100, (spendFromCurrentOverspent / section2Size) * 100)
				});
			}

			return [
				{ flex: flex1, segments: segs1 },
				{ flex: flex2, segments: segs2 }
			];
		} else {
			const sectionSize = Math.max(target, spending, fundedAmount + overspentAmount);
			if (sectionSize <= 0.005) {
				return [{ flex: 100, segments: [{ cls: 'is-overspent', width: 100 }] }];
			}
			const segs: GoalProgressSegment[] = [];
			if (fundedAmount > 0.005) {
				segs.push({ cls: spentColor, width: Math.min(100, (fundedAmount / sectionSize) * 100) });
			}
			if (overspentAmount > 0.005) {
				segs.push({
					cls: 'is-overspent',
					width: Math.min(100, (overspentAmount / sectionSize) * 100)
				});
			}
			return [{ flex: 100, segments: segs }];
		}
	}

	// CASE 2: NORMAL (NOT OVERSPENT)
	const prev = Math.max(0, balance - budgeted - activity);
	const creationBal = tStatus.creationBalance ?? 0;

	const isTrueBalance = tStatus.isTrueBalanceGoal ?? (goal_type === 'TB' || goal_type === 'TBD');
	const isDateNeed = tStatus.isDateBasedNeed ?? (goal_type === 'NEED' && !!tStatus.isDateBased);
	const isCapped = goal_type === 'CAPPED_MF' || Boolean(tStatus.isCappedTarget);
	const isMonthlyOrWeeklyRefill =
		isCapped ||
		(tStatus.isRefillGoal ??
			(goal_type === 'NEED' && !goal_needs_whole_amount && !tStatus.isDateBased));

	// 2A: TRUE BALANCE GOALS (TB, TBD)
	if (isTrueBalance) {
		return [
			{
				flex: 100,
				segments: tStatus.percent > 0.005 ? [{ cls: color, width: tStatus.percent }] : []
			}
		];
	}

	// 2B: DATE-BASED NEED GOALS (Multi-Month / Yearly Set Aside or Refill)
	if (isDateNeed) {
		if (goal_needs_whole_amount && creationBal > 0.005) {
			const pool = creationBal + target;
			const flex1 = (creationBal / pool) * 100;
			const flex2 = (target / pool) * 100;
			const fundedCycle = tStatus.overallFunded ?? Math.max(0, balance - creationBal);
			const fill2 = Math.min(100, (fundedCycle / target) * 100);

			return [
				{ flex: flex1, segments: [{ cls: color, width: 100 }] },
				{ flex: flex2, segments: fill2 > 0.005 ? [{ cls: color, width: fill2 }] : [] }
			];
		}
		return [
			{
				flex: 100,
				segments: tStatus.percent > 0.005 ? [{ cls: color, width: tStatus.percent }] : []
			}
		];
	}

	// 2C: MONTHLY / WEEKLY REFILL & CAPPED GOALS (rollover counts toward cap/target)
	if (isMonthlyOrWeeklyRefill) {
		const totalAvailableBeforeSpending = Math.max(0, balance + spending);
		const pool = Math.max(target, totalAvailableBeforeSpending);
		const segs: GoalProgressSegment[] = [];
		if (spending > 0.005 && pool > 0) {
			segs.push({ cls: spentColor, width: Math.min(100, (spending / pool) * 100) });
		}
		if (balance > 0.005 && pool > 0) {
			segs.push({ cls: color, width: Math.min(100, (balance / pool) * 100) });
		}
		return [{ flex: 100, segments: segs }];
	}

	// 2D: WHOLE-AMOUNT MONTHLY / WEEKLY GOALS (MF, Set Aside Another)
	const hasPrev = prev > 0.005;

	if (hasPrev) {
		const pool = prev + target;
		const flex1 = (prev / pool) * 100;
		const flex2 = (target / pool) * 100;

		const spendFromPrev = Math.min(spending, prev);
		const spendFromCurrent = Math.max(0, spending - spendFromPrev);

		const segs1: GoalProgressSegment[] = [];
		if (spendFromPrev > 0.005) {
			segs1.push({ cls: spentColor, width: (spendFromPrev / prev) * 100 });
		}
		const remainPrev = prev - spendFromPrev;
		if (remainPrev > 0.005) {
			segs1.push({ cls: color, width: (remainPrev / prev) * 100 });
		}
		if (segs1.length === 0) segs1.push({ cls: color, width: 100 });

		const segs2: GoalProgressSegment[] = [];
		if (spendFromCurrent > 0.005) {
			segs2.push({
				cls: spentColor,
				width: (spendFromCurrent / target) * 100
			});
		}
		const remainCurrent = isFundedThisMonth
			? Math.max(0, target - spendFromCurrent)
			: Math.max(0, budgeted - spendFromCurrent);
		if (remainCurrent > 0.005) {
			segs2.push({ cls: color, width: (remainCurrent / target) * 100 });
		}

		return [
			{ flex: flex1, segments: segs1 },
			{ flex: flex2, segments: segs2 }
		];
	} else {
		const segs: GoalProgressSegment[] = [];
		if (spending > 0.005) {
			segs.push({
				cls: spentColor,
				width: (spending / target) * 100
			});
		}
		const remaining = isFundedThisMonth
			? Math.max(0, target - spending)
			: Math.max(0, budgeted - spending);
		if (remaining > 0.005) {
			segs.push({ cls: color, width: (remaining / target) * 100 });
		} else if (segs.length === 0 && budgeted > 0.005) {
			segs.push({
				cls: spentColor,
				width: (budgeted / target) * 100
			});
		}

		return [{ flex: 100, segments: segs }];
	}
}
