<script lang="ts">
	import { formatMonthHeader, formatCurrencyWithSymbol } from '$lib/utils';
	import type { Category } from '$lib/db';

	interface TargetStatus {
		goal_type: 'MF' | 'NEED' | 'TB' | 'TBD' | string;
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

	interface Budget {
		budgeted: number;
		activity: number;
		balance: number;
	}

	interface Props {
		tStatus: TargetStatus;
		budget: Budget;
		isSnoozed: boolean;
		width: number;
		category?: Category | null;
	}

	let { tStatus, budget, isSnoozed, width, category }: Props = $props();

	const effectiveGoalType = $derived(isSnoozed ? 'NONE' : tStatus.goal_type);
	const shouldShowTooltip = $derived(
		effectiveGoalType !== 'NONE' || Math.abs(budget.activity) > 0.005
	);

	interface GoalDescriptionParts {
		prefix: string;
		boldAmount?: string;
		suffix?: string;
		byDate: string;
	}

	interface GoalStatusParts {
		highlight?: string;
		highlightTabular?: boolean;
		prefix?: string;
		boldAmount?: string;
		middle?: string;
		boldSecondAmount?: string;
		suffix?: string;
	}

	function getGoalDescriptionParts(): GoalDescriptionParts {
		const goalType = category?.goal_type ?? tStatus.goal_type;
		const targetVal = tStatus.perPeriodTarget ?? category?.goal_target ?? tStatus.goal_target;
		const needsWhole =
			category?.goal_needs_whole_amount ?? tStatus.goal_needs_whole_amount ?? false;
		const cadence = category?.goal_cadence ?? tStatus.goal_cadence ?? 1;
		const frequency = category?.goal_cadence_frequency ?? tStatus.goal_cadence_frequency ?? 1;
		const targetMonth = tStatus.goal_target_month ?? category?.goal_target_month;
		const dayOfWeek = category?.goal_day ?? tStatus.goal_day;
		const catType = category?.type;

		const formattedAmount = formatCurrencyWithSymbol(targetVal);

		// 1. Credit Card Payoff
		if (catType === 'creditCardPayment') {
			if (goalType === 'TBD' && targetMonth) {
				return {
					prefix: 'Pay off balance',
					byDate: `by ${formatMonthHeader(targetMonth)}`
				};
			} else {
				return {
					prefix: 'Pay ',
					boldAmount: formattedAmount,
					suffix: ' monthly',
					byDate: 'Credit Card Payoff'
				};
			}
		}

		// 2. Target Balance
		if (goalType === 'TB') {
			return {
				prefix: 'Have a balance of ',
				boldAmount: formattedAmount,
				byDate: 'Target Balance'
			};
		}
		if (goalType === 'TBD') {
			return {
				prefix: 'Have a balance of ',
				boldAmount: formattedAmount,
				byDate: targetMonth ? `by ${formatMonthHeader(targetMonth)}` : 'Target Balance'
			};
		}

		// 3. Set aside another vs Refill up to
		const action = needsWhole ? 'Set aside another ' : 'Refill up to ';

		if (cadence === 0) {
			return {
				prefix: needsWhole ? 'Set aside ' : 'Fill up to ',
				boldAmount: formattedAmount,
				byDate: targetMonth ? `by ${formatMonthHeader(targetMonth)}` : ''
			};
		} else if (cadence === 2) {
			// Weekly
			const weekdays = [
				'Sunday',
				'Monday',
				'Tuesday',
				'Wednesday',
				'Thursday',
				'Friday',
				'Saturday'
			];
			const dayName =
				dayOfWeek !== null && dayOfWeek !== undefined && dayOfWeek >= 0 && dayOfWeek <= 6
					? weekdays[dayOfWeek]
					: '';
			const freqText = frequency > 1 ? `every ${frequency} weeks` : 'weekly';
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ` ${freqText}`,
				byDate: dayName ? `every ${dayName}` : ''
			};
		} else if (cadence === 1) {
			if (frequency > 1 || targetMonth) {
				const freqText = frequency > 1 ? `every ${frequency} months` : 'each month';
				return {
					prefix: action,
					boldAmount: formattedAmount,
					suffix: ` ${freqText}`,
					byDate: targetMonth ? `by ${formatMonthHeader(targetMonth)}` : ''
				};
			}
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ' each month',
				byDate:
					dayOfWeek !== null && dayOfWeek !== undefined && dayOfWeek > 0
						? `by the ${getOrdinal(dayOfWeek)} of the month`
						: 'by the last day of the month'
			};
		} else if (cadence === 13) {
			const freqText = frequency > 1 ? `every ${frequency} years` : 'yearly';
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ` ${freqText}`,
				byDate: targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : ''
			};
		} else if (cadence === 14) {
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ' every 2 years',
				byDate: targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : ''
			};
		} else if (cadence >= 3 && cadence <= 12) {
			const monthsInterval = cadence - 1;
			const unit = monthsInterval === 1 ? 'month' : 'months';
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ` every ${monthsInterval} ${unit}`,
				byDate: targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : ''
			};
		} else {
			const monthsInterval = Math.max(1, frequency * 12);
			return {
				prefix: action,
				boldAmount: formattedAmount,
				suffix: ` every ${monthsInterval} months`,
				byDate: targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : ''
			};
		}
	}

	interface Segment {
		cls: string; // CSS class
		width: number; // % within its section
	}

	interface Section {
		flex: number; // % of total bar width
		segments: Segment[];
	}

	/**
	 * Computes the YNAB-native multi-section bar layout.
	 *
	 * YNAB bar anatomy:
	 *   - Sections represent money "buckets": rollover (prev balance) + current month's target
	 *   - Section widths: proportional to pool = prev + max(budgeted, target)
	 *   - Segments within each section: spending (darker) then remaining (bright)
	 *   - Colors: is-fully-funded (green), is-fully-funded-spending (slate), is-partially-funded (amber)
	 *
	 * Balance-based targets (TB, TBD, NEED-refill):
	 *   - Whole bar = target; section flex = min(100, (balance+spending)/target * 100)
	 *   - Segments reflect proportions of (spending, balance) within that section
	 */
	function getOrdinal(day: number): string {
		const s = ['th', 'st', 'nd', 'rd'];
		const v = day % 100;
		return day + (s[(v - 20) % 10] || s[v] || s[0]);
	}

	function getGoalStatusParts(): GoalStatusParts | null {
		const { goal_target, isMet, needsMore } = tStatus;
		const isOnTrackOrMet = !!(tStatus.isOnTrack ?? isMet);
		const { activity, balance } = budget;
		const spending = Math.max(0, -activity);
		const target = goal_target;

		const isOverspent = balance < -0.005;
		const isFullySpent = Math.abs(balance) <= 0.005 && spending > 0.005;

		if (effectiveGoalType === 'NONE') {
			if (isOverspent) {
				const fundedAmount = Math.max(0, balance + spending);
				return {
					highlight: 'Overspent',
					prefix: '. ',
					boldAmount: formatCurrencyWithSymbol(spending),
					middle: ' of ',
					boldSecondAmount: formatCurrencyWithSymbol(fundedAmount)
				};
			}
			if (isFullySpent) {
				return { highlight: 'Fully Spent' };
			}
			if (spending > 0.005) {
				return {
					prefix: 'Spent ',
					boldAmount: formatCurrencyWithSymbol(spending),
					middle: ' of ',
					boldSecondAmount: formatCurrencyWithSymbol(balance + spending)
				};
			}
			return null;
		}

		if (isOverspent) {
			const fundedAmount = Math.max(0, balance + spending);
			return {
				highlight: 'Overspent',
				prefix: '. ',
				boldAmount: formatCurrencyWithSymbol(spending),
				middle: ' of ',
				boldSecondAmount: formatCurrencyWithSymbol(fundedAmount)
			};
		}

		if (isFullySpent) {
			return { highlight: 'Fully Spent' };
		}

		if (isOnTrackOrMet || needsMore <= 0.005) {
			const label = !isMet && tStatus.isOnTrack ? 'On Track' : 'Funded';
			if (spending > 0.005) {
				return {
					highlight: label,
					prefix: '. Spent ',
					boldAmount: formatCurrencyWithSymbol(spending),
					middle: ' of ',
					boldSecondAmount: formatCurrencyWithSymbol(balance + spending)
				};
			} else {
				return { highlight: label };
			}
		}

		// Underfunded (needsMore > 0.005)
		if (spending > 0.005) {
			const denominator = effectiveGoalType === 'NEED' ? target : balance + spending;
			return {
				prefix: 'Spent ',
				boldAmount: formatCurrencyWithSymbol(spending),
				middle: ' of ',
				boldSecondAmount: formatCurrencyWithSymbol(denominator)
			};
		}

		// No spending, underfunded
		return getNeededSubParts();
	}

	function getNeededSubParts(): GoalStatusParts {
		const { needsMore } = tStatus;
		const cadence = category?.goal_cadence ?? tStatus.goal_cadence ?? 1;
		let dueDateText = 'this month';
		if (cadence === 2) {
			dueDateText = 'this month';
		} else if (!tStatus.goal_target_month && tStatus.goal_day && tStatus.goal_day > 0) {
			dueDateText = `by the ${getOrdinal(tStatus.goal_day)}`;
		} else if (tStatus.goal_target_month && !tStatus.isFutureGoal) {
			dueDateText = `by ${formatMonthHeader(tStatus.goal_target_month)}`;
		}
		return {
			highlight: formatCurrencyWithSymbol(needsMore),
			highlightTabular: true,
			suffix: ` more needed ${dueDateText}`
		};
	}

	function computeSections(): Section[] {
		const { goal_type, goal_target, isMet, goal_needs_whole_amount } = tStatus;
		const isFundedThisMonth = !!(tStatus.isOnTrack ?? isMet);
		const { budgeted, activity, balance } = budget;

		// No target → empty bar (unless goal_type === 'NONE')
		if (!goal_type || (goal_type !== 'NONE' && (!goal_target || goal_target <= 0))) {
			return [{ flex: 100, segments: [] }];
		}

		// Snoozed → fully funded look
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

		// ── CASE 0: NO TARGET CATEGORY ──────────────────────────────────────────
		if (goal_type === 'NONE') {
			if (isOverspent) {
				const overspentAmount = Math.abs(balance);
				const fundedAmount = Math.max(0, balance + spending);
				const segs: Segment[] = [];
				if (fundedAmount > 0.005) {
					segs.push({ cls: 'is-fully-funded-spending', width: (fundedAmount / spending) * 100 });
				}
				if (overspentAmount > 0.005) {
					segs.push({ cls: 'is-overspent', width: (overspentAmount / spending) * 100 });
				}
				return [{ flex: 100, segments: segs }];
			}

			// Not overspent
			const total = balance + spending;
			if (total <= 0.005) {
				// No money -> empty bar
				return [{ flex: 100, segments: [] }];
			}

			const segs: Segment[] = [];
			if (spending > 0.005) {
				segs.push({ cls: 'is-fully-funded-spending', width: (spending / total) * 100 });
			}
			if (balance > 0.005) {
				segs.push({ cls: 'is-fully-funded', width: (balance / total) * 100 });
			}
			return [{ flex: 100, segments: segs }];
		}

		// ── CASE 1: OVERSPENT CATEGORY ──────────────────────────────────────────
		if (isOverspent) {
			const overspentAmount = Math.abs(balance);
			const fundedAmount = Math.max(0, balance + spending); // total positive available cash before overspending
			const prev = Math.max(0, fundedAmount - budgeted); // rollover before overspending

			// Classify target type
			const isSimpleBalance =
				goal_type === 'TB' ||
				(goal_type === 'NEED' && goal_needs_whole_amount === false && !tStatus.goal_target_month);

			if (isSimpleBalance) {
				const pool = Math.max(target, spending);
				const sectionFlex = pool > 0 ? Math.min(100, (spending / pool) * 100) : 100;
				const segs: Segment[] = [];
				if (fundedAmount > 0.005) {
					segs.push({ cls: spentColor, width: (fundedAmount / spending) * 100 });
				}
				if (overspentAmount > 0.005) {
					segs.push({ cls: 'is-overspent', width: (overspentAmount / spending) * 100 });
				}
				return [{ flex: sectionFlex, segments: segs }];
			}

			// For date-savings or whole-amount:
			const hasPrev = prev > 0.005;
			if (hasPrev) {
				const spendFromPrev = Math.min(spending, prev);
				const spendFromCurrent = Math.max(0, spending - spendFromPrev);
				const spendFromCurrentFunded = Math.min(spendFromCurrent, budgeted);
				const spendFromCurrentOverspent = Math.max(0, spendFromCurrent - spendFromCurrentFunded);

				const section2Size = Math.max(target, budgeted + spendFromCurrentOverspent);
				const pool = prev + section2Size;

				const flex1 = (prev / pool) * 100;
				const flex2 = (section2Size / pool) * 100;

				const segs1: Segment[] = [{ cls: spentColor, width: 100 }];

				const segs2: Segment[] = [];
				if (spendFromCurrentFunded > 0.005) {
					segs2.push({
						cls: spentColor,
						width: (spendFromCurrentFunded / section2Size) * 100
					});
				}
				if (spendFromCurrentOverspent > 0.005) {
					segs2.push({
						cls: 'is-overspent',
						width: (spendFromCurrentOverspent / section2Size) * 100
					});
				}

				return [
					{ flex: flex1, segments: segs1 },
					{ flex: flex2, segments: segs2 }
				];
			} else {
				// No rollover
				const sectionSize = Math.max(target, spending);
				const segs: Segment[] = [];
				if (fundedAmount > 0.005) {
					segs.push({ cls: spentColor, width: (fundedAmount / sectionSize) * 100 });
				}
				if (overspentAmount > 0.005) {
					segs.push({ cls: 'is-overspent', width: (overspentAmount / sectionSize) * 100 });
				}
				return [{ flex: 100, segments: segs }];
			}
		}

		// ── CASE 2: NORMAL (NOT OVERSPENT) ──────────────────────────────────────
		const prev = Math.max(0, balance - budgeted - activity); // = balance - budgeted + spending
		const creationBal = tStatus.creationBalance ?? 0;

		const isTrueBalance = tStatus.isTrueBalanceGoal ?? (goal_type === 'TB' || goal_type === 'TBD');
		const isDateNeed = tStatus.isDateBasedNeed ?? (goal_type === 'NEED' && !!tStatus.isDateBased);
		const isMonthlyOrWeeklyRefill =
			tStatus.isRefillGoal ??
			(goal_type === 'NEED' && !goal_needs_whole_amount && !tStatus.isDateBased);

		// --- 2A: TRUE BALANCE GOALS (TB, TBD) ---
		if (isTrueBalance) {
			return [
				{
					flex: 100,
					segments: tStatus.percent > 0.005 ? [{ cls: color, width: tStatus.percent }] : []
				}
			];
		}

		// --- 2B: DATE-BASED NEED GOALS (Multi-Month / Yearly Set Aside or Refill) ---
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

		// --- 2C: MONTHLY / WEEKLY REFILL GOALS (rollover counts toward target) ---
		if (isMonthlyOrWeeklyRefill) {
			const totalAvailableBeforeSpending = Math.max(0, balance + spending);
			const pool = Math.max(target, totalAvailableBeforeSpending);
			const segs: Segment[] = [];
			if (spending > 0.005 && pool > 0) {
				segs.push({ cls: spentColor, width: Math.min(100, (spending / pool) * 100) });
			}
			if (balance > 0.005 && pool > 0) {
				segs.push({ cls: color, width: Math.min(100, (balance / pool) * 100) });
			}
			return [{ flex: 100, segments: segs }];
		}

		// --- 2D: WHOLE-AMOUNT MONTHLY / WEEKLY GOALS (MF, Set Aside Another) ---
		const hasPrev = prev > 0.005;

		if (hasPrev) {
			const pool = prev + target;
			const flex1 = (prev / pool) * 100;
			const flex2 = (target / pool) * 100;

			const spendFromPrev = Math.min(spending, prev);
			const spendFromCurrent = Math.max(0, spending - spendFromPrev);

			const segs1: Segment[] = [];
			if (spendFromPrev > 0.005) {
				segs1.push({ cls: spentColor, width: (spendFromPrev / prev) * 100 });
			}
			const remainPrev = prev - spendFromPrev;
			if (remainPrev > 0.005) {
				segs1.push({ cls: color, width: (remainPrev / prev) * 100 });
			}
			if (segs1.length === 0) segs1.push({ cls: color, width: 100 });

			const segs2: Segment[] = [];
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
			const segs: Segment[] = [];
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

	let sections = $derived(computeSections());

	let opensDown = $state(false);
	let barElement: HTMLDivElement | null = $state(null);

	function handleMouseEnter() {
		if (!barElement) return;
		const rect = barElement.getBoundingClientRect();
		const table = barElement.closest('table');
		const thead = table?.querySelector('thead');
		const topBoundary = thead ? thead.getBoundingClientRect().bottom : 0;

		const spaceAbove = rect.top - topBoundary;
		const spaceBelow = window.innerHeight - rect.bottom;

		opensDown = spaceAbove < 160 && spaceBelow > spaceAbove;
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={barElement}
	onmouseenter={handleMouseEnter}
	style="width: {width}px;"
	class="group/tbar absolute bottom-0 left-0 z-[15] h-[3px] cursor-help overflow-visible transition-[height] duration-150 ease-out hover:z-50 hover:h-[5.5px]"
>
	<!-- Multi-section YNAB-native progress bar -->
	<figure class="ynab-new-budget-bar-v2 is-visuals-refresh h-full" role="group">
		{#each sections as section, sIdx (sIdx)}
			<div
				class="ynab-new-budget-bar-v2-section ynab-new-budget-bar-v2-section-funded h-full"
				style="flex-basis: {section.flex}%;"
			>
				{#each section.segments as seg, segIdx (seg.cls + '_' + segIdx)}
					<div class="ynab-new-budget-bar-v2-segment {seg.cls}" style="width: {seg.width}%;"></div>
				{/each}
			</div>
		{/each}
	</figure>

	<!-- Tooltip popup expanding on hover -->
	{#if shouldShowTooltip}
		{@const statusParts = getGoalStatusParts()}
		<div
			class="goal-tooltip-popover pointer-events-none absolute left-1/2 z-[500] w-60 -translate-x-1/2 scale-95 rounded-2xl border border-[var(--ynab-border-default)] bg-ynab-bg-popover/95 p-3 text-left font-sans leading-normal opacity-0 shadow-2xl backdrop-blur-md transition-all duration-200 ease-out select-none group-hover/tbar:scale-100 group-hover/tbar:opacity-100 {opensDown
				? 'top-full mt-2.5'
				: 'bottom-full mb-2.5'}"
		>
			<div
				class="flex items-center justify-between text-[9px] font-extrabold tracking-widest text-[var(--ynab-color-text-secondary)] uppercase"
			>
				<span>Category Status</span>
				{#if effectiveGoalType !== 'NONE'}
					<span
						class="{(tStatus.isOnTrack ?? tStatus.isMet)
							? 'bg-emerald-500/10 text-[var(--ynab-color-positive)]'
							: 'bg-amber-500/10 text-[var(--ynab-color-warning)]'} rounded px-1.5 py-0.5 font-extrabold tabular-nums"
						>{tStatus.percent}%</span
					>
				{/if}
			</div>
			{#if statusParts}
				<div class="mt-1.5 text-[12px] text-[var(--ynab-color-text-primary)]">
					{#if statusParts.highlight}<strong
							class="highlighted-message-part font-bold text-[var(--ynab-color-text-primary)] {statusParts.highlightTabular
								? 'tabular-nums'
								: ''}">{statusParts.highlight}</strong
						>{/if}{#if statusParts.prefix}<span>{statusParts.prefix}</span
						>{/if}{#if statusParts.boldAmount}<strong
							class="font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
							>{statusParts.boldAmount}</strong
						>{/if}{#if statusParts.middle}<span>{statusParts.middle}</span
						>{/if}{#if statusParts.boldSecondAmount}<strong
							class="font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
							>{statusParts.boldSecondAmount}</strong
						>{/if}{#if statusParts.suffix}<span>{statusParts.suffix}</span>{/if}
				</div>
			{/if}
			{#if Math.max(0, -budget.activity) > 0.005 && tStatus.needsMore > 0.005}
				{@const neededSub = getNeededSubParts()}
				<div class="mt-1 text-[11px] text-[var(--ynab-color-text-secondary)]">
					{#if neededSub.highlight}<strong
							class="highlighted-message-part font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
							>{neededSub.highlight}</strong
						>{/if}{#if neededSub.suffix}<span>{neededSub.suffix}</span>{/if}
				</div>
			{/if}
			{#if effectiveGoalType !== 'NONE'}
				{@const desc = getGoalDescriptionParts()}
				<div
					class="mt-1.5 border-t border-[var(--ynab-border-default)] pt-1.5 text-[10px] leading-normal font-semibold text-[var(--ynab-color-text-secondary)]"
				>
					<div>
						<span>{desc.prefix}</span>{#if desc.boldAmount}<strong
								class="font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
								>{desc.boldAmount}</strong
							>{/if}{#if desc.suffix}<span>{desc.suffix}</span>{/if}
					</div>
					{#if desc.byDate}
						<div class="mt-0.5 text-[9px] text-[var(--ynab-color-text-secondary)] opacity-80">
							{desc.byDate}
						</div>
					{/if}
				</div>
			{/if}

			{#if opensDown}
				<!-- Centered Caret pointing up towards progress bar -->
				<div
					class="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-ynab-bg-popover/95"
				></div>
				<div
					class="absolute bottom-full left-1/2 -z-10 mb-[1px] -translate-x-1/2 border-4 border-transparent border-b-[var(--ynab-border-default)]"
				></div>
			{:else}
				<!-- Centered Caret pointing down towards progress bar -->
				<div
					class="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-ynab-bg-popover/95"
				></div>
				<div
					class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent border-t-[var(--ynab-border-default)]"
				></div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.goal-tooltip-popover {
		--ynab-border-default: var(--separatorStandard, var(--border-card));
		--ynab-color-text-primary: var(--labelPrimary, var(--ynab-label-primary));
		--ynab-color-text-secondary: var(--labelSecondary);
		--ynab-color-positive: var(--currencyPositive, var(--color-emerald-400));
		--ynab-color-warning: var(--currencyCaution, var(--color-amber-400));
	}
</style>
