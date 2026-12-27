<script lang="ts">
	import { formatMonthHeader, formatCurrencyWithSymbol } from '$lib/utils';
	import {
		buildGoalDescriptionStatus,
		computeGoalProgressSections,
		type GoalProgressBudget,
		type GoalProgressTargetStatus
	} from '$lib/utils/goalProgressBar';
	import { getOrdinal, getTargetInspectorTexts } from '$lib/services/targetAndAutoAssignEngine';
	import type { Category } from '$lib/db';

	interface Props {
		tStatus: GoalProgressTargetStatus;
		budget: GoalProgressBudget;
		isSnoozed: boolean;
		width?: number;
		category?: Category | null;
		isGroup?: boolean;
	}

	let { tStatus, budget, isSnoozed, width, category, isGroup = false }: Props = $props();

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
		const targetVal = tStatus.perPeriodTarget ?? category?.goal_target ?? tStatus.goal_target;
		const formattedAmount = formatCurrencyWithSymbol(targetVal);
		const { behavior, byDate } = getTargetInspectorTexts(
			buildGoalDescriptionStatus(tStatus, category),
			category ? [category] : []
		);

		const amountIndex = formattedAmount ? behavior.indexOf(formattedAmount) : -1;
		if (amountIndex >= 0) {
			return {
				prefix: behavior.slice(0, amountIndex),
				boldAmount: formattedAmount,
				suffix: behavior.slice(amountIndex + formattedAmount.length),
				byDate
			};
		}

		return {
			prefix: behavior,
			byDate
		};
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
		const cadence = tStatus.goal_cadence ?? category?.goal_cadence ?? 1;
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

	let sections = $derived(computeGoalProgressSections(tStatus, budget, isSnoozed));

	let opensDown = $state(false);
	let barElement: HTMLDivElement | null = $state(null);

	let isHovered = $state(false);

	function showTooltip() {
		isHovered = true;
		if (!barElement) return;
		const rect = barElement.getBoundingClientRect();
		const table = barElement.closest('table');
		const thead = table?.querySelector('thead');
		const topBoundary = thead ? thead.getBoundingClientRect().bottom : 0;

		const spaceAbove = rect.top - topBoundary;
		const spaceBelow = window.innerHeight - rect.bottom;

		opensDown = spaceAbove < 160 && spaceBelow > spaceAbove;
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && isHovered) {
			e.preventDefault();
			e.stopPropagation();
			isHovered = false;
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
<div
	bind:this={barElement}
	tabindex={shouldShowTooltip ? 0 : undefined}
	aria-label={shouldShowTooltip
		? isGroup
			? 'Group target progress'
			: 'Category target progress'
		: undefined}
	onmouseenter={showTooltip}
	onmouseleave={() => (isHovered = false)}
	onfocusin={showTooltip}
	onfocusout={() => (isHovered = false)}
	onkeydown={handleKeyDown}
	style={width !== undefined ? `width: ${width}px;` : 'width: var(--ap-month-width, 350px);'}
	class="group/tbar absolute bottom-0 left-0 z-[15] h-[3px] cursor-help overflow-visible transition-[height] duration-150 ease-out hover:z-50 hover:h-[5.5px] focus-visible:z-50 focus-visible:h-[5.5px] focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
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

	<!-- Tooltip popup expanding on hover or keyboard focus -->
	{#if isHovered && shouldShowTooltip}
		{@const statusParts = getGoalStatusParts()}
		<div
			role="tooltip"
			class="goal-tooltip-popover pointer-events-none absolute left-1/2 z-[500] w-60 -translate-x-1/2 scale-100 rounded-2xl border border-[var(--ynab-border-default)] bg-ynab-bg-popover/95 p-3 text-left font-sans leading-normal opacity-100 shadow-2xl backdrop-blur-md transition-all duration-200 ease-out select-none {opensDown
				? 'top-full mt-2.5'
				: 'bottom-full mb-2.5'}"
		>
			<div
				class="flex items-center justify-between text-[9px] font-extrabold tracking-widest text-[var(--ynab-color-text-secondary)] uppercase"
			>
				<span>{isGroup ? 'Group Status' : 'Category Status'}</span>
				{#if effectiveGoalType !== 'NONE'}
					<span
						class="{(tStatus.isOnTrack ?? tStatus.isMet)
							? 'bg-[color-mix(in_srgb,var(--ynab-color-positive)_10%,transparent)] text-[var(--ynab-color-positive)]'
							: 'bg-[color-mix(in_srgb,var(--ynab-color-warning)_10%,transparent)] text-[var(--ynab-color-warning)]'} rounded px-1.5 py-0.5 font-extrabold tabular-nums"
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
			{#if !isSnoozed && Math.max(0, -budget.activity) > 0.005 && tStatus.needsMore > 0.005}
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
