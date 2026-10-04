<script lang="ts">
	import { formatCurrency, formatMonthHeader, formatCurrencyWithSymbol } from '$lib/utils';

	interface TargetStatus {
		goal_type: 'MF' | 'NEED' | 'TB' | 'TBD' | string;
		isMet: boolean;
		isOnTrack?: boolean;
		isBalanceGoal?: boolean;
		percent: number;
		isFutureGoal: boolean;
		isFullyFunded: boolean;
		assigned: number;
		balance?: number;
		required: number;
		needsMore: number;
		goal_target: number;
		goal_target_month?: string | null;
		goal_day?: number | null;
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
		category?: any;
	}

	let { tStatus, budget, isSnoozed, width, category }: Props = $props();

	const effectiveGoalType = $derived(isSnoozed ? 'NONE' : tStatus.goal_type);
	const shouldShowTooltip = $derived(
		effectiveGoalType !== 'NONE' || Math.abs(budget.activity) > 0.005
	);

	function getGoalDescriptionTexts(): { behavior: string; byDate: string } {
		const goalType = category?.goal_type ?? tStatus.goal_type;
		const targetVal = category?.goal_target ?? tStatus.goal_target;
		const needsWhole =
			category?.goal_needs_whole_amount ?? tStatus.goal_needs_whole_amount ?? false;
		const cadence = category?.goal_cadence ?? 1;
		const frequency = category?.goal_cadence_frequency ?? 1;
		const targetMonth = category?.goal_target_month ?? tStatus.goal_target_month;
		const dayOfWeek = category?.goal_day ?? tStatus.goal_day;
		const catType = category?.type;

		const formattedAmount = `<span class="font-bold text-slate-200">${formatCurrencyWithSymbol(targetVal)}</span>`;
		let behavior = '';
		let byDate = '';

		// 1. Credit Card Payoff
		if (catType === 'creditCardPayment') {
			if (goalType === 'TBD' && targetMonth) {
				behavior = 'Pay off balance';
				byDate = `by ${formatMonthHeader(targetMonth)}`;
			} else {
				behavior = `Pay ${formattedAmount} monthly`;
				byDate = 'Credit Card Payoff';
			}
			return { behavior, byDate };
		}

		// 2. Target Balance
		if (goalType === 'TB') {
			behavior = `Have a balance of ${formattedAmount}`;
			byDate = 'Target Balance';
			return { behavior, byDate };
		}
		if (goalType === 'TBD') {
			behavior = `Have a balance of ${formattedAmount}`;
			byDate = targetMonth ? `by ${formatMonthHeader(targetMonth)}` : 'Target Balance';
			return { behavior, byDate };
		}

		// 3. Set aside another vs Refill up to
		const action = needsWhole ? 'Set aside another' : 'Refill up to';

		if (cadence === 2) {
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
			behavior = `${action} ${formattedAmount} ${freqText}`;
			byDate = dayName ? `every ${dayName}s` : '';
		} else if (cadence === 1) {
			// Monthly
			const freqText = frequency > 1 ? `every ${frequency} months` : 'each month';
			behavior = `${action} ${formattedAmount} ${freqText}`;
			const dueDay = dayOfWeek !== null && dayOfWeek !== undefined && dayOfWeek > 0 ? dayOfWeek : 1;
			byDate = `by the ${getOrdinal(dueDay)} of the month`;
		} else if (cadence === 12) {
			// Yearly
			const freqText = frequency > 1 ? `every ${frequency} years` : 'yearly';
			behavior = `${action} ${formattedAmount} ${freqText}`;
			byDate = targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : '';
		} else if (cadence === 13) {
			// Custom in years
			const freqText = frequency > 1 ? `every ${frequency} years` : 'every year';
			behavior = `${action} ${formattedAmount} ${freqText}`;
			byDate = '';
		} else {
			// Multi-month period
			const unit = cadence === 1 ? 'month' : 'months';
			behavior = `${action} ${formattedAmount} every ${cadence} ${unit}`;
			byDate = targetMonth ? `by the end of ${formatMonthHeader(targetMonth)}` : '';
		}

		return { behavior, byDate };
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

	function getGoalStatusHTML(): string {
		const { goal_target, isMet, needsMore } = tStatus;
		const { budgeted, activity, balance } = budget;
		const spending = Math.max(0, -activity);
		const target = goal_target;

		const isOverspent = balance < -0.005;
		const isFullySpent = Math.abs(balance) <= 0.005 && spending > 0.005;

		if (effectiveGoalType === 'NONE') {
			if (isOverspent) {
				const fundedAmount = Math.max(0, balance + spending);
				return `<span class="highlighted-message-part">Overspent</span>. ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(fundedAmount)}`;
			}
			if (isFullySpent) {
				return `<span class="highlighted-message-part">Fully Spent</span>`;
			}
			if (spending > 0.005) {
				return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
			}
			return '';
		}

		if (isOverspent) {
			const fundedAmount = Math.max(0, balance + spending);
			return `<span class="highlighted-message-part">Overspent</span>. ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(fundedAmount)}`;
		}

		if (isFullySpent) {
			return `<span class="highlighted-message-part">Fully Spent</span>`;
		}

		if (isMet || needsMore <= 0.005) {
			if (spending > 0.005) {
				const label = tStatus.isFutureGoal ? 'On Track' : 'Funded';
				return `<span class="highlighted-message-part">${label}</span>. Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
			} else {
				const label = tStatus.isFutureGoal ? 'On Track' : 'Funded';
				return `<span class="highlighted-message-part">${label}</span>`;
			}
		}

		// Underfunded (needsMore > 0.005)
		if (spending > 0.005) {
			if (effectiveGoalType === 'NEED') {
				return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(target)}`;
			} else {
				return `Spent ${formatCurrencyWithSymbol(spending)} of ${formatCurrencyWithSymbol(balance + spending)}`;
			}
		}

		// No spending, underfunded
		let dueDateText = 'this month';
		if (tStatus.goal_target_month) {
			dueDateText = `by ${formatMonthHeader(tStatus.goal_target_month)}`;
		} else if (tStatus.goal_day) {
			dueDateText = `by the ${getOrdinal(tStatus.goal_day)}`;
		}

		return `<span class="highlighted-message-part">${formatCurrencyWithSymbol(needsMore)}</span> more needed ${dueDateText}`;
	}

	function getNeededSubHTML(): string {
		const { needsMore } = tStatus;
		let dueDateText = 'this month';
		if (tStatus.goal_target_month) {
			dueDateText = `by ${formatMonthHeader(tStatus.goal_target_month)}`;
		} else if (tStatus.goal_day) {
			dueDateText = `by the ${getOrdinal(tStatus.goal_day)}`;
		}
		return `<span class="highlighted-message-part">${formatCurrencyWithSymbol(needsMore)}</span> more needed ${dueDateText}`;
	}

	function computeSections(): Section[] {
		const { goal_type, goal_target, isMet, goal_needs_whole_amount } = tStatus;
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

		const color = isMet ? 'is-fully-funded' : 'is-partially-funded';
		const spentColor = isMet ? 'is-fully-funded-spending' : 'is-partially-funded-spending';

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

		// Classify target type using pre-computed target status metadata
		const isBalanceGoal = tStatus.isBalanceGoal ?? (goal_type === 'TB' || goal_type === 'TBD');

		// --- BALANCE GOALS (TB, TBD, refill NEED, yearly date NEED) ---
		if (isBalanceGoal) {
			if (creationBal > 0.005) {
				const pool = creationBal + target;
				const flex1 = (creationBal / pool) * 100;
				const flex2 = (target / pool) * 100;
				const savedAboveCreation = Math.max(0, balance - creationBal);
				const fill2 = Math.min(100, (savedAboveCreation / target) * 100);

				return [
					{ flex: flex1, segments: [{ cls: color, width: 100 }] },
					{ flex: flex2, segments: fill2 > 0.005 ? [{ cls: color, width: fill2 }] : [] }
				];
			} else {
				return [
					{
						flex: 100,
						segments: tStatus.percent > 0.005 ? [{ cls: color, width: tStatus.percent }] : []
					}
				];
			}
		}

		// --- WHOLE-AMOUNT (MF / NEED with whole_amount) ---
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
			const remainCurrent = isMet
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
			const remaining = isMet ? Math.max(0, target - spending) : Math.max(0, budgeted - spending);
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
		<div
			class="pointer-events-none absolute left-1/2 z-[500] w-60 -translate-x-1/2 scale-95 rounded-2xl border border-slate-800/80 bg-ynab-bg-popover/95 p-3 text-left font-sans leading-normal opacity-0 shadow-2xl backdrop-blur-md transition-all duration-200 ease-out select-none group-hover/tbar:scale-100 group-hover/tbar:opacity-100 {opensDown
				? 'top-full mt-2.5'
				: 'bottom-full mb-2.5'}"
		>
			<div
				class="flex items-center justify-between text-[9px] font-extrabold tracking-widest text-slate-400 uppercase"
			>
				<span>Category Status</span>
				{#if effectiveGoalType !== 'NONE'}
					<span
						class="{(tStatus.isOnTrack ?? tStatus.isMet)
							? 'bg-emerald-500/10 text-emerald-400'
							: 'bg-amber-500/10 text-amber-400'} rounded px-1.5 py-0.5 font-extrabold"
						>{tStatus.percent}%</span
					>
				{/if}
			</div>
			<div class="mt-1.5 text-[12px] text-slate-200">
				{@html getGoalStatusHTML()}
			</div>
			{#if Math.max(0, -budget.activity) > 0.005 && tStatus.needsMore > 0.005}
				<div class="mt-1 text-[11px] text-slate-400">
					{@html getNeededSubHTML()}
				</div>
			{/if}
			{#if effectiveGoalType !== 'NONE'}
				{@const desc = getGoalDescriptionTexts()}
				<div
					class="mt-1.5 border-t border-slate-800/80 pt-1.5 text-[10px] leading-normal font-semibold text-slate-400"
				>
					<div>{@html desc.behavior}</div>
					{#if desc.byDate}
						<div class="mt-0.5 text-[9px] text-slate-500">{desc.byDate}</div>
					{/if}
				</div>
			{/if}

			{#if opensDown}
				<!-- Centered Caret pointing up towards progress bar -->
				<div
					class="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-ynab-bg-popover/95"
				></div>
				<div
					class="absolute bottom-full left-1/2 -z-10 mb-[1px] -translate-x-1/2 border-4 border-transparent border-b-slate-800/80"
				></div>
			{:else}
				<!-- Centered Caret pointing down towards progress bar -->
				<div
					class="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-ynab-bg-popover/95"
				></div>
				<div
					class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent border-t-slate-800/80"
				></div>
			{/if}
		</div>
	{/if}
</div>
