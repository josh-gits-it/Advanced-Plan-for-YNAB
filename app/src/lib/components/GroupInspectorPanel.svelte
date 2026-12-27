<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ArrowRight, Calendar, RefreshCw, Target, X } from '@lucide/svelte';
	import { type Category, type CategoryGroup } from '$lib/db';
	import {
		formatCurrencyWithSymbol,
		formatMonthHeader,
		getGroupCompanionSettings,
		snapshotCategoryTarget
	} from '$lib/utils';
	import {
		autoResize,
		getAvailablePillClass,
		getProgressPiePath,
		getTargetInspectorTexts as getTargetInspectorTextsEngine,
		roundToCent,
		type GroupRebalanceResult,
		type GroupTargetStatus
	} from '$lib/services/targetAndAutoAssignEngine';
	import { settingsService } from '$lib/services/settingsService.svelte';
	import TargetEditorForm from '$lib/components/TargetEditorForm.svelte';

	interface Props {
		inspectorGroupId: string;
		inspectorMonth: string | null;
		currentMonthStr: string;
		allMonths: string[];
		isTransitioningView: boolean;
		categories: Category[];
		groups: CategoryGroup[];
		isGroupBudgeted?: boolean;
		groupTargetStatus: GroupTargetStatus | null;
		groupAvailableBalance: number;
		groupRollover: number;
		groupAssigned: number;
		groupCashSpending: number;
		groupCreditSpending: number;
		groupScheduledActivity?: number;
		groupUpcomingCount: number;
		groupUpcomingTotal: number;
		groupRebalance?: GroupRebalanceResult | null;
		isAvailableBalanceSectionOpen?: boolean;
		isTargetSectionOpen?: boolean;
		editingGroupTarget?: boolean;
		isSavingTarget?: boolean;
		targetFrequency?: 'weekly' | 'monthly' | 'yearly' | 'custom';
		targetFormAmount?: string;
		targetFormDayOfWeek?: number;
		targetFormDayOfMonth?: number | null;
		targetFormDate?: string;
		targetFormBehavior?: 'refill' | 'set_aside' | 'capped_set_aside' | 'balance';
		targetFormCapAmount?: string;
		targetFormRepeat?: boolean;
		targetFormCadenceFreq?: number;
		targetFormCadenceUnit?: 1 | 2;
		targetFormCreationMonth?: string | null;
		targetOriginalCreationMonth: string | null;
		isAutoAssignSectionOpen?: boolean;
		isAssigningInProgress: boolean;
		autoAssignOptionTotals: Record<string, number>;
		groupNoteText?: string;
		isEditingGroupNote?: boolean;
		isMouseOverGroupNotesCard?: boolean;
		onCancelSelection: () => void;
		onOpenEditCategoryModal: (
			categoryId: string,
			categoryName: string,
			targetElement: HTMLElement | null,
			isGroup: boolean,
			isHidden: boolean
		) => void;
		onOpenTransactionModal: (
			id: string,
			name: string,
			monthStr: string,
			activityVal: number,
			isGroup?: boolean,
			targetElement?: HTMLElement,
			includeScheduled?: boolean
		) => void;
		onSetTargetFrequency: (freq: 'weekly' | 'monthly' | 'yearly' | 'custom') => void;
		onTargetAmountInput: (e: Event & { currentTarget: HTMLInputElement }) => void;
		onTargetAmountBlur: () => void;
		onTargetAmountKeyDown: (e: KeyboardEvent) => void;
		onTargetCapAmountInput: (e: Event & { currentTarget: HTMLInputElement }) => void;
		onTargetCapAmountBlur: () => void;
		onTargetCapAmountKeyDown: (e: KeyboardEvent) => void;
		onSaveGroupTarget: () => void;
		onDeleteGroupTarget: () => void;
		onOpenEditGroupTargetMode: (status?: GroupTargetStatus | null) => void;
		onNavigateToMonth: (matchMonth: string) => void;
		onToggleGroupSnooze: (e?: Event) => void;
		onRunGroupAutoAssign: (option: string) => void;
		onCoverGroupOverspending: () => void;
		onGroupNoteKeyDown: (e: KeyboardEvent) => void;
	}

	let {
		inspectorGroupId,
		inspectorMonth,
		currentMonthStr,
		allMonths,
		isTransitioningView,
		categories,
		groups,
		isGroupBudgeted = false,
		groupTargetStatus,
		groupAvailableBalance,
		groupRollover,
		groupAssigned,
		groupCashSpending,
		groupCreditSpending,
		groupScheduledActivity = 0,
		groupUpcomingCount,
		groupUpcomingTotal,
		groupRebalance = null,
		isAvailableBalanceSectionOpen = $bindable(true),
		isTargetSectionOpen = $bindable(true),
		editingGroupTarget = $bindable(false),
		isSavingTarget = false,
		targetFrequency = $bindable('monthly'),
		targetFormAmount = $bindable(''),
		targetFormDayOfWeek = $bindable(6),
		targetFormDayOfMonth = $bindable(null),
		targetFormDate = $bindable(''),
		targetFormBehavior = $bindable('refill'),
		targetFormCapAmount = $bindable(''),
		targetFormRepeat = $bindable(true),
		targetFormCadenceFreq = $bindable(1),
		targetFormCadenceUnit = $bindable(1),
		targetFormCreationMonth = $bindable(null),
		targetOriginalCreationMonth,
		isAutoAssignSectionOpen = $bindable(true),
		isAssigningInProgress,
		autoAssignOptionTotals,
		groupNoteText = $bindable(''),
		isEditingGroupNote = $bindable(false),
		isMouseOverGroupNotesCard = $bindable(false),
		onCancelSelection,
		onOpenEditCategoryModal,
		onOpenTransactionModal,
		onSetTargetFrequency,
		onTargetAmountInput,
		onTargetAmountBlur,
		onTargetAmountKeyDown,
		onTargetCapAmountInput,
		onTargetCapAmountBlur,
		onTargetCapAmountKeyDown,
		onSaveGroupTarget,
		onDeleteGroupTarget,
		onOpenEditGroupTargetMode,
		onNavigateToMonth,
		onToggleGroupSnooze,
		onRunGroupAutoAssign,
		onCoverGroupOverspending,
		onGroupNoteKeyDown
	}: Props = $props();

	const showRtaRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only') &&
			Math.abs(autoAssignOptionTotals.rta_remaining || 0) > 0.005
	);
	const showRolloverRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only') &&
			Math.abs(autoAssignOptionTotals.rollover_rta_remaining || 0) > 0.005
	);

	let groupCats = $derived(
		categories.filter((c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted)
	);
	let groupSettings = $derived(getGroupCompanionSettings(groupCats));
	let currentGroup = $derived(groups.find((g) => g.group_id === inspectorGroupId));
	let existingSubTargetCount = $derived(
		groupCats.filter((c) => snapshotCategoryTarget(c) !== null).length
	);

	const groupActivity = $derived(
		roundToCent(groupCashSpending + groupCreditSpending + groupScheduledActivity)
	);

	const rebalanceSummaryText = $derived.by(() => {
		if (!groupRebalance || groupRebalance.coverableAmount <= 0.005) return '';
		const donors = groupRebalance.updates.filter((u) => u.role === 'donor');
		const deficits = groupRebalance.updates.filter((u) => u.role === 'deficit');
		if (donors.length === 0 || deficits.length === 0) return '';
		const donorLabel =
			donors.length === 1
				? donors[0].categoryName
				: `${donors[0].categoryName} + ${donors.length - 1} other${donors.length > 2 ? 's' : ''}`;
		const deficitLabel =
			deficits.length === 1
				? deficits[0].categoryName
				: `${deficits[0].categoryName} + ${deficits.length - 1} other${deficits.length > 2 ? 's' : ''}`;
		return `${donorLabel} → ${deficitLabel}`;
	});

	function getTargetFundedValue(s: GroupTargetStatus) {
		return s.isTrueBalanceGoal
			? s.balance
			: s.isDateBasedNeed || s.isCappedTarget
				? (s.overallFunded ?? s.balance)
				: s.assigned;
	}
</script>

<!-- State C: Group Inspector -->
<div class="budget-breakdown">
	<div class="budget-inspector-category-header">
		<div class="budget-inspector-category flex w-full items-center justify-between">
			<div
				class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 items-center space-x-1.5"
			>
				<div class="user-entered-text min-w-0 flex-1">
					<h1
						class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-[var(--labelHeading,var(--ynab-color-text-primary))]"
					>
						{#if currentGroup && currentGroup.group_id !== 'hidden_group_virtual'}
							<button
								type="button"
								class="w-full cursor-pointer border-0 bg-transparent p-0 text-left break-words whitespace-normal"
								style="font: inherit; color: inherit;"
								onclick={(e) => {
									e.stopPropagation();
									onOpenEditCategoryModal(
										currentGroup.group_id,
										currentGroup.name,
										e.currentTarget,
										true,
										!!currentGroup.hidden
									);
								}}
							>
								{currentGroup.name}
							</button>
						{:else}
							{currentGroup?.name || 'Category Group'}
						{/if}
					</h1>
					<div
						class="mt-0.5 text-[10.5px] leading-tight font-medium text-[var(--ynab-color-text-secondary)]"
					>
						Category Group{isGroupBudgeted ? ' · Group Budgeted' : ''}
					</div>
				</div>
				{#if currentGroup && currentGroup.group_id !== 'hidden_group_virtual'}
					<button
						class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--ynab-color-text-secondary)] transition hover:text-[var(--ynab-color-text-primary)]"
						aria-label="Edit category group: {currentGroup.name}"
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							onOpenEditCategoryModal(
								currentGroup.group_id,
								currentGroup.name,
								e.currentTarget,
								true,
								!!currentGroup.hidden
							);
						}}
					>
						<svg class="ynab-new-icon fill-secondary" width="16" height="16">
							<use href="#icon_sprite_pencil"></use>
						</svg>
					</button>
				{/if}
			</div>

			<button
				type="button"
				onclick={(e) => {
					e.stopPropagation();
					onCancelSelection();
				}}
				class="shrink-0 cursor-pointer rounded-lg border border-[var(--ynab-border-default)] p-1 text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
				title="Collapse Inspector"
				aria-label="Collapse Inspector"
			>
				<X class="h-3.5 w-3.5" />
			</button>
		</div>
	</div>

	<!-- Available Balance Section -->
	<section class="card budget-breakdown-available-balance">
		<div class="card-roll-up flex w-full items-center justify-between gap-2">
			<h2 class="min-w-0 flex-1">
				<button
					class="flex w-full cursor-pointer items-center rounded border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
					style="font: inherit; color: inherit;"
					type="button"
					onclick={() => (isAvailableBalanceSectionOpen = !isAvailableBalanceSectionOpen)}
					aria-expanded={isAvailableBalanceSectionOpen}
					aria-controls="controls-group-available-balance"
				>
					Available Balance
					<svg
						class="ynab-new-icon card-chevron ml-1 transition-transform {isAvailableBalanceSectionOpen
							? 'rotate-0'
							: '-rotate-90'}"
						width="12"
						height="12"
					>
						<use href="#icon_sprite_chevron_down"></use>
					</svg>
				</button>
			</h2>
			<span
				class="ynab-new-budget-available-number js-budget-available-number user-data flex shrink-0 items-center gap-1 {getAvailablePillClass(
					groupAvailableBalance,
					groupTargetStatus,
					!!groupTargetStatus?.goal_snoozed_at
				)}"
			>
				{#if groupTargetStatus && groupTargetStatus.hasTarget && groupTargetStatus.appliesThisMonth}
					{@const isSnoozed = !!groupTargetStatus.goal_snoozed_at}
					{@const isCompleted =
						!isSnoozed &&
						groupAvailableBalance >= -0.005 &&
						(groupTargetStatus.isMet || groupTargetStatus.percent >= 100)}
					{#if isCompleted}
						<svg
							width="13"
							height="13"
							viewBox="-1 -1 2 2"
							class="icon-circle-progress complete fill-current"
							xmlns="http://www.w3.org/2000/svg"
						>
							<circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle>
							<circle r=".65" cx="0" cy="0" class="inner" clip-path="url(#ap-goal-check-clip)"
							></circle>
						</svg>
					{:else if isSnoozed}
						<svg width="13" height="13" class="icon-snooze fill-current" viewBox="0 0 48 47">
							<path
								d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"
							></path>
						</svg>
					{:else}
						<svg
							width="13"
							height="13"
							viewBox="-1 -1 2 2"
							class="icon-circle-progress fill-current"
							xmlns="http://www.w3.org/2000/svg"
						>
							<circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle>
							{#if groupTargetStatus.percent > 0}
								<path
									class="inner"
									d={getProgressPiePath(groupTargetStatus.percent)}
									transform="scale(0.65)"
								></path>
							{/if}
						</svg>
					{/if}
				{/if}
				<span
					class="user-data currency tabular-nums {groupAvailableBalance > 0
						? 'positive'
						: groupAvailableBalance < 0
							? 'negative'
							: 'zero'}">{formatCurrencyWithSymbol(groupAvailableBalance)}</span
				>
			</span>
		</div>

		{#if isAvailableBalanceSectionOpen}
			<div
				transition:slide={{ duration: 150 }}
				class="card-body"
				id="controls-group-available-balance"
			>
				<div class="ynab-breakdown">
					<div>
						<div>Cash Left Over From Last Month</div>
						<div class="user-data" title={formatCurrencyWithSymbol(groupRollover)}>
							<span
								class="user-data currency tabular-nums {groupRollover > 0
									? 'positive'
									: groupRollover < 0
										? 'negative'
										: 'zero'}">{formatCurrencyWithSymbol(groupRollover)}</span
							>
						</div>
					</div>

					<div>
						<div>Assigned This Month</div>
						<div class="user-data" title={formatCurrencyWithSymbol(groupAssigned)}>
							<span
								class="user-data currency tabular-nums {groupAssigned > 0
									? 'positive'
									: groupAssigned < 0
										? 'negative'
										: 'zero'}"
								>{groupAssigned > 0 ? '+' : ''}{formatCurrencyWithSymbol(groupAssigned)}</span
							>
						</div>
					</div>

					<div>
						<div>Cash Spending</div>
						<div title={formatCurrencyWithSymbol(groupCashSpending)}>
							<span
								class="user-data currency tabular-nums {groupCashSpending < 0
									? 'negative'
									: 'zero'}">{formatCurrencyWithSymbol(groupCashSpending)}</span
							>
						</div>
					</div>

					<div>
						<div>Credit Spending</div>
						<div title={formatCurrencyWithSymbol(groupCreditSpending)}>
							<span
								class="user-data currency tabular-nums {groupCreditSpending < 0
									? 'negative'
									: 'zero'}">{formatCurrencyWithSymbol(groupCreditSpending)}</span
							>
						</div>
					</div>

					{#if settingsService.enableScheduledInActivity && Math.abs(groupScheduledActivity) > 0.005}
						<div>
							<div>Scheduled Activity</div>
							<div title={formatCurrencyWithSymbol(groupScheduledActivity)}>
								<span
									class="user-data currency tabular-nums {groupScheduledActivity < 0
										? 'negative'
										: groupScheduledActivity > 0
											? 'positive'
											: 'zero'}"
									>{groupScheduledActivity > 0 ? '+' : ''}{formatCurrencyWithSymbol(
										groupScheduledActivity
									)}</span
								>
							</div>
						</div>
					{/if}
				</div>

				{#if groupRebalance && groupRebalance.coverableAmount > 0.005}
					<div
						class="mt-2 rounded-lg border border-[color-mix(in_srgb,var(--ynab-color-warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-warning)_10%,transparent)] p-2.5"
					>
						<div class="flex items-center justify-between gap-2 text-[11px] font-bold">
							<span class="text-[var(--ynab-color-text-primary)]">Overspending in Group</span>
							<span class="font-mono text-[var(--ynab-color-negative)] tabular-nums"
								>-{formatCurrencyWithSymbol(groupRebalance.totalDeficit)}</span
							>
						</div>
						{#if rebalanceSummaryText}
							<p class="mt-1 text-[10.5px] leading-snug text-[var(--ynab-color-text-secondary)]">
								Move <span class="font-semibold text-[var(--ynab-color-text-primary)] tabular-nums"
									>{formatCurrencyWithSymbol(groupRebalance.coverableAmount)}</span
								>
								({rebalanceSummaryText})
								{#if groupRebalance.remainingDeficit > 0.005}
									<span class="block text-[var(--ynab-color-negative)]">
										{formatCurrencyWithSymbol(groupRebalance.remainingDeficit)} remains overspent.
									</span>
								{/if}
							</p>
						{/if}
						<button
							type="button"
							disabled={isAssigningInProgress}
							onclick={onCoverGroupOverspending}
							class="mt-2 w-full cursor-pointer rounded-md border border-[color-mix(in_srgb,var(--ynab-color-warning)_45%,transparent)] bg-[var(--ynab-color-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--ynab-color-text-primary)] transition hover:border-[var(--ynab-color-accent)] hover:text-[var(--ynab-color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)] disabled:cursor-not-allowed disabled:opacity-50"
						>
							Cover Overspending ({formatCurrencyWithSymbol(groupRebalance.coverableAmount)})
						</button>
					</div>
				{/if}

				{#if groupUpcomingCount > 0}
					<div
						class="loan-account-inspector-record-payment-message inspector-message positive mt-2"
					>
						<div class="inspector-message-row">
							<button
								type="button"
								onclick={(e) => {
									onOpenTransactionModal(
										inspectorGroupId,
										currentGroup?.name || 'Category Group',
										inspectorMonth || '',
										groupActivity,
										true,
										e.currentTarget,
										true
									);
								}}
								class="inspector-message-label future-transactions-link cursor-pointer border-0 bg-transparent p-0 text-left"
								style="font: inherit; color: inherit;"
								title="Click here to show the full list of upcoming transactions for this group."
							>
								{groupUpcomingCount} Upcoming Transaction{groupUpcomingCount > 1 ? 's' : ''}
							</button>
							<div
								class="inspector-message-currency"
								title={formatCurrencyWithSymbol(groupUpcomingTotal)}
							>
								<span
									class="user-data currency tabular-nums {groupUpcomingTotal < 0
										? 'negative'
										: groupUpcomingTotal > 0
											? 'positive'
											: 'zero'}">{formatCurrencyWithSymbol(groupUpcomingTotal)}</span
								>
							</div>
						</div>
						{#if !settingsService.enableScheduledInActivity}
							<div
								class="inspector-message-row mt-1 border-t border-[color-mix(in_srgb,var(--ynab-border-default)_30%,transparent)] pt-1"
							>
								<div
									class="inspector-message-label"
									title="This is how much you can safely spend without touching money set aside for upcoming transactions."
								>
									Available After Upcoming
								</div>
								<div
									class="inspector-message-currency"
									title={formatCurrencyWithSymbol(groupAvailableBalance + groupUpcomingTotal)}
								>
									<span
										class="user-data currency tabular-nums {groupAvailableBalance +
											groupUpcomingTotal >
										0
											? 'positive'
											: groupAvailableBalance + groupUpcomingTotal < 0
												? 'negative'
												: 'zero'}"
										>{formatCurrencyWithSymbol(groupAvailableBalance + groupUpcomingTotal)}</span
									>
								</div>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</section>

	<!-- Target Card -->
	<section class="card target-inspector-card">
		<div class="ynab-new-inspector-goals">
			<div class="card-roll-up flex w-full items-center justify-between">
				<h2 class="min-w-0 flex-1">
					<button
						class="flex w-full cursor-pointer items-center justify-between rounded border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
						style="font: inherit; color: inherit;"
						type="button"
						onclick={() => (isTargetSectionOpen = !isTargetSectionOpen)}
						aria-expanded={isTargetSectionOpen}
						aria-controls="controls-group-target"
					>
						<span class="flex items-center">
							{#if groupTargetStatus && groupTargetStatus.hasTarget && groupTargetStatus.appliesThisMonth}
								{@const isTargetPositive =
									groupTargetStatus.isMet ||
									groupTargetStatus.isOnTrack ||
									!!groupTargetStatus.goal_snoozed_at}
								{#if !groupTargetStatus.goal_snoozed_at && groupAvailableBalance >= -0.005 && groupTargetStatus.isMet}
									<svg
										width="14"
										height="14"
										viewBox="-1 -1 2 2"
										class="icon-circle-progress complete mr-1.5 inline-block align-middle text-[var(--ynab-color-positive)]"
										xmlns="http://www.w3.org/2000/svg"
									>
										<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"></circle>
										<circle r=".65" cx="0" cy="0" class="inner" clip-path="url(#ap-goal-check-clip)"
										></circle>
									</svg>
								{:else if groupTargetStatus.goal_snoozed_at}
									<svg
										width="14"
										height="14"
										class="icon-snooze mr-1.5 inline-block align-middle text-[var(--ynab-color-positive)]"
										viewBox="0 0 48 47"
									>
										<path
											d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"
										></path>
									</svg>
								{:else}
									<svg
										width="14"
										height="14"
										viewBox="-1 -1 2 2"
										class="icon-circle-progress mr-1.5 inline-block align-middle {isTargetPositive
											? 'text-[var(--ynab-color-positive)]'
											: 'text-[var(--ynab-color-warning)]'}"
										xmlns="http://www.w3.org/2000/svg"
									>
										<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"></circle>
										{#if groupTargetStatus.percent > 0}
											<path
												class="inner"
												d={getProgressPiePath(groupTargetStatus.percent)}
												transform="scale(0.65)"
											></path>
										{/if}
									</svg>
								{/if}
							{:else}
								<Target
									class="mr-1.5 inline-block h-4 w-4 align-middle text-[var(--ynab-color-text-secondary)]"
								/>
							{/if}
							<span class="align-middle">Group Target</span>
							<svg
								class="ynab-new-icon card-chevron ml-1 transition-transform {isTargetSectionOpen
									? 'rotate-0'
									: '-rotate-90'}"
								width="12"
								height="12"
							>
								<use href="#icon_sprite_chevron_down"></use>
							</svg>
						</span>
					</button>
				</h2>
			</div>

			{#if isTargetSectionOpen}
				<div transition:slide={{ duration: 150 }} class="card-body" id="controls-group-target">
					<div class="target-inspector">
						{#if editingGroupTarget}
							<TargetEditorForm
								idPrefix="group_"
								hasTarget={!!groupTargetStatus?.hasTarget}
								isSaving={isSavingTarget}
								{inspectorMonth}
								bind:targetFrequency
								bind:targetFormAmount
								bind:targetFormDayOfWeek
								bind:targetFormDayOfMonth
								bind:targetFormDate
								bind:targetFormBehavior
								bind:targetFormCapAmount
								bind:targetFormRepeat
								bind:targetFormCadenceFreq
								bind:targetFormCadenceUnit
								bind:targetFormCreationMonth
								{targetOriginalCreationMonth}
								warningMessage={existingSubTargetCount > 0
									? `Saves and removes ${existingSubTargetCount} existing category target${existingSubTargetCount === 1 ? '' : 's'} while this group target is active. Deleting the group target restores them automatically.`
									: null}
								saveLabel={existingSubTargetCount > 0 ? 'Save & Replace' : 'Save Target'}
								{onSetTargetFrequency}
								{onTargetAmountInput}
								{onTargetAmountBlur}
								{onTargetAmountKeyDown}
								{onTargetCapAmountInput}
								{onTargetCapAmountBlur}
								{onTargetCapAmountKeyDown}
								onSaveTarget={onSaveGroupTarget}
								onDeleteTarget={onDeleteGroupTarget}
								onCancel={() => (editingGroupTarget = false)}
							/>
						{:else if !groupTargetStatus || !groupTargetStatus.hasTarget}
							<!-- NO GROUP TARGET SETUP -->
							<div
								class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
							>
								<div class="space-y-1">
									<h5 class="text-xs font-bold text-[var(--ynab-color-text-primary)]">
										No Group Target
									</h5>
									<p
										class="text-[11px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]"
									>
										Set a target to manage this entire group's funding goals together.
									</p>
								</div>
								<button
									type="button"
									onclick={() => onOpenEditGroupTargetMode(groupTargetStatus)}
									class="ynab-button secondary cursor-pointer !px-3 !py-1.5 !text-[11px] !font-bold"
								>
									+ Set a Group Target
								</button>
							</div>
						{:else if !groupTargetStatus.appliesThisMonth}
							<!-- FUTURE GROUP TARGET SETUP -->
							<div
								class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
							>
								<div
									class="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--fillSecondary,color-mix(in_srgb,var(--ynab-color-text-primary)_6%,transparent))] text-[var(--ynab-color-text-secondary)]"
								>
									<Calendar class="h-4.5 w-4.5" />
								</div>
								<div class="space-y-1">
									<h5 class="text-xs font-bold text-[var(--ynab-color-text-primary)]">
										Target Starts in {groupTargetStatus.goal_creation_month
											? formatMonthHeader(groupTargetStatus.goal_creation_month)
											: 'Future Month'}
									</h5>
									<p
										class="mx-auto max-w-[240px] text-[11px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]"
									>
										A group target begins in {groupTargetStatus.goal_creation_month
											? formatMonthHeader(groupTargetStatus.goal_creation_month)
											: 'a future month'}. None is active for {inspectorMonth
											? formatMonthHeader(inspectorMonth)
											: 'this month'}.
									</p>
								</div>
								<div class="mt-1 flex items-center justify-center gap-2">
									{#if groupTargetStatus.goal_creation_month}
										<button
											type="button"
											onclick={() => {
												if (isTransitioningView || !groupTargetStatus.goal_creation_month) return;
												const rawCreation = groupTargetStatus.goal_creation_month;
												const matchMonth = allMonths.find((m) =>
													m.startsWith(rawCreation.slice(0, 7))
												);
												if (matchMonth) {
													onNavigateToMonth(matchMonth);
												}
											}}
											class="ynab-button secondary inline-flex cursor-pointer items-center gap-1 !px-2.5 !py-1 !text-[11px] !font-bold"
										>
											<span>Go to {formatMonthHeader(groupTargetStatus.goal_creation_month)}</span>
											<ArrowRight class="h-3 w-3" />
										</button>
									{/if}
									<button
										type="button"
										onclick={() => onOpenEditGroupTargetMode(groupTargetStatus)}
										class="ghost-button primary cursor-pointer !px-2.5 !py-1 !text-[11px] !font-bold"
									>
										Edit Target
									</button>
								</div>
							</div>
						{:else}
							{@const texts = getTargetInspectorTextsEngine(groupTargetStatus, categories)}
							<!-- ACTIVE GROUP TARGET DISPLAY MODE -->
							<div class="target-inspector-header">
								<div class="header-bottom">
									<h2 class="target-behavior">
										{texts.behavior}
									</h2>
									<div class="target-by-date">
										{texts.byDate}
									</div>
								</div>
							</div>

							<hr />

							<div class="donut-container">
								<div class="donut-wrapper">
									{#if groupTargetStatus.isMet}
										<svg class="ynab-new-icon progress-complete-icon" width="16" height="16">
											<use href="#icon_sprite_check_circle_fill"></use>
										</svg>
										<div class="donut" style="clip: rect(auto, auto, auto, auto);">
											<div
												class="left half-circle positive"
												style="transform: rotate(360deg);"
											></div>
											<div
												class="right half-circle positive"
												style="transform: rotate(180deg);"
											></div>
										</div>
									{:else if groupTargetStatus.isOnTrack || groupTargetStatus.goal_snoozed_at}
										<span class="label tabular-nums">
											<span class="percent">{groupTargetStatus.percent}</span><span>%</span>
										</span>
										<div
											class="donut"
											style={groupTargetStatus.percent > 50
												? 'clip: rect(auto, auto, auto, auto);'
												: 'clip: rect(0px, 1em, 1em, 0.5em);'}
										>
											<div
												class="left half-circle positive"
												style="transform: rotate({Math.round(groupTargetStatus.percent * 3.6)}deg);"
											></div>
											<div
												class="right half-circle positive"
												style="transform: rotate({groupTargetStatus.percent > 50 ? 180 : 0}deg);"
											></div>
										</div>
									{:else}
										<span class="label tabular-nums">
											<span class="percent">{groupTargetStatus.percent}</span><span>%</span>
										</span>
										<div
											class="donut"
											style={groupTargetStatus.percent > 50
												? 'clip: rect(auto, auto, auto, auto);'
												: 'clip: rect(0px, 1em, 1em, 0.5em);'}
										>
											<div
												class="left half-circle warning"
												style="transform: rotate({Math.round(groupTargetStatus.percent * 3.6)}deg);"
											></div>
											<div
												class="right half-circle warning"
												style="transform: rotate({groupTargetStatus.percent > 50 ? 180 : 0}deg);"
											></div>
										</div>
									{/if}
									<div class="shadow"></div>
								</div>
							</div>

							<div
								class="impact-message {groupTargetStatus.isMet ||
								groupTargetStatus.isOnTrack ||
								groupTargetStatus.goal_snoozed_at
									? 'positive'
									: 'warning'}"
							>
								<div class="impact-message-content">
									{#if groupTargetStatus.isMet}
										{#if groupTargetStatus.isCappedTarget}
											You've reached your <span class="tabular-nums"
												>{formatCurrencyWithSymbol(
													groupTargetStatus.goal_balance_cap ?? groupTargetStatus.goal_target
												)}</span
											> balance cap!
										{:else}
											You've met your group target!
										{/if}
									{:else if groupTargetStatus.goal_snoozed_at}
										You've snoozed this group target for the month.
									{:else if groupTargetStatus.isOnTrack}
										{#if groupTargetStatus.isCappedTarget}
											You're on track! <span class="tabular-nums"
												>{formatCurrencyWithSymbol(groupTargetStatus.overallFunded ?? 0)}</span
											>
											of
											<span class="tabular-nums"
												>{formatCurrencyWithSymbol(
													groupTargetStatus.goal_balance_cap ?? groupTargetStatus.goal_target
												)}</span
											> cap.
										{:else}
											You're on track to meet your group target!
										{/if}
									{:else if groupTargetStatus.isCappedTarget && groupTargetStatus.monthlyNeedsMore > 0.005 && (groupTargetStatus.overallNeedsMore ?? 0) <= groupTargetStatus.monthlyNeedsMore + 0.005}
										Assign <span class="tabular-nums"
											>{formatCurrencyWithSymbol(groupTargetStatus.monthlyNeedsMore)}</span
										>
										to reach your
										<span class="tabular-nums"
											>{formatCurrencyWithSymbol(
												groupTargetStatus.goal_balance_cap ?? groupTargetStatus.goal_target
											)}</span
										> cap.
									{:else}
										You need <span class="tabular-nums"
											>{formatCurrencyWithSymbol(groupTargetStatus.monthlyNeedsMore)}</span
										> more this month.
									{/if}
								</div>
							</div>

							<div class="target-breakdown">
								{#if groupTargetStatus.isCappedTarget}
									<div class="target-breakdown-item">
										<div class="target-breakdown-item-label">Balance Cap</div>
										<div class="target-breakdown-item-value">
											<span class="user-data currency tabular-nums"
												>{formatCurrencyWithSymbol(
													groupTargetStatus.goal_balance_cap ?? groupTargetStatus.goal_target
												)}</span
											>
										</div>
									</div>
									<div class="target-breakdown-item">
										<div class="target-breakdown-item-label">This Month's Target</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {groupTargetStatus.isMet ||
												groupTargetStatus.isOnTrack ||
												groupTargetStatus.goal_snoozed_at
													? 'positive'
													: 'warning'}">{formatCurrencyWithSymbol(groupTargetStatus.required)}</span
											>
										</div>
									</div>
									<div class="target-breakdown-item">
										<div class="target-breakdown-item-label">Funded Toward Cap</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {getTargetFundedValue(
													groupTargetStatus
												) > 0
													? 'positive'
													: getTargetFundedValue(groupTargetStatus) < 0
														? 'negative'
														: 'zero'}"
												>{formatCurrencyWithSymbol(getTargetFundedValue(groupTargetStatus))}</span
											>
										</div>
									</div>
									<hr />
									<div class="target-breakdown-item font-bold">
										<div class="target-breakdown-item-label">To Go</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {groupTargetStatus.isMet
													? 'zero'
													: groupTargetStatus.isOnTrack || groupTargetStatus.goal_snoozed_at
														? ''
														: 'warning'}"
												>{formatCurrencyWithSymbol(groupTargetStatus.overallNeedsMore ?? 0)}</span
											>
										</div>
									</div>
								{:else}
									<div class="target-breakdown-item">
										<div class="target-breakdown-item-label">
											{#if groupTargetStatus.isTrueBalanceGoal}
												Balance Needed{groupTargetStatus.goal_target_month
													? ` by ${formatMonthHeader(groupTargetStatus.goal_target_month)}`
													: ''}
											{:else if groupTargetStatus.isDateBasedNeed}
												Amount Needed{groupTargetStatus.goal_target_month
													? ` by ${formatMonthHeader(groupTargetStatus.goal_target_month)}`
													: ''}
											{:else}
												Amount to Assign This Month
											{/if}
										</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {groupTargetStatus.isMet ||
												groupTargetStatus.isOnTrack ||
												groupTargetStatus.goal_snoozed_at
													? 'positive'
													: 'warning'}"
												>{formatCurrencyWithSymbol(
													groupTargetStatus.isBalanceGoal
														? (groupTargetStatus.goal_target ?? 0)
														: groupTargetStatus.required
												)}</span
											>
										</div>
									</div>
									<div class="target-breakdown-item">
										<div class="target-breakdown-item-label">
											{#if groupTargetStatus.isTrueBalanceGoal}
												Current Balance
											{:else if groupTargetStatus.isDateBasedNeed}
												Funded So Far
											{:else}
												Assigned So Far
											{/if}
										</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {getTargetFundedValue(
													groupTargetStatus
												) > 0
													? 'positive'
													: getTargetFundedValue(groupTargetStatus) < 0
														? 'negative'
														: 'zero'}"
												>{formatCurrencyWithSymbol(getTargetFundedValue(groupTargetStatus))}</span
											>
										</div>
									</div>
									<hr />
									<div class="target-breakdown-item font-bold">
										<div class="target-breakdown-item-label">To Go</div>
										<div class="target-breakdown-item-value">
											<span
												class="user-data currency tabular-nums {groupTargetStatus.isMet
													? 'zero'
													: groupTargetStatus.isOnTrack || groupTargetStatus.goal_snoozed_at
														? ''
														: 'warning'}"
												>{formatCurrencyWithSymbol(groupTargetStatus.needsMore)}</span
											>
										</div>
									</div>
								{/if}
							</div>

							<button
								class="ynab-button secondary w-full cursor-pointer"
								type="button"
								onclick={() => onOpenEditGroupTargetMode(groupTargetStatus)}
							>
								Edit Target
							</button>

							{#if inspectorMonth && inspectorMonth.slice(0, 7) === currentMonthStr.slice(0, 7)}
								<div class="goal-snooze">
									<button
										class="ynab-switch {groupTargetStatus.goal_snoozed_at
											? 'on'
											: 'off'} cursor-pointer"
										role="checkbox"
										aria-checked={!!groupTargetStatus.goal_snoozed_at}
										type="button"
										onclick={onToggleGroupSnooze}
									>
										<svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"
											><rect></rect><circle></circle></svg
										>
										Snooze target for this month
									</button>
									<span
										class="info-icon-tooltip inline-flex items-center"
										role="img"
										aria-label="Snoozing a target ignores its funding requirement in the budget cell alerts for this month."
										title="Snoozing a target ignores its funding requirement in the budget cell alerts for this month."
									>
										<svg class="ynab-new-icon" width="16" height="16" aria-hidden="true">
											<use href="#icon_sprite_question_mark_circle"></use>
										</svg>
									</span>
								</div>
							{/if}
						{/if}
					</div>
				</div>
			{/if}
		</div>
	</section>

	<!-- Auto-Assign Section -->
	<section class="card budget-breakdown-auto-assign">
		<div class="card-roll-up flex w-full items-center justify-between">
			<h2 class="min-w-0 flex-1">
				<button
					class="flex w-full cursor-pointer items-center justify-between rounded border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
					style="font: inherit; color: inherit;"
					type="button"
					onclick={() => (isAutoAssignSectionOpen = !isAutoAssignSectionOpen)}
					aria-expanded={isAutoAssignSectionOpen}
					aria-controls="controls-group-auto-assign"
				>
					<span class="flex items-center">
						{#if isAssigningInProgress}
							<RefreshCw
								class="mr-1.5 inline-block h-4 w-4 animate-spin align-middle text-[var(--ynab-color-accent)]"
							/>
							<span class="align-middle">Assigning...</span>
						{:else}
							<svg class="ynab-new-icon mr-1.5 align-middle" width="16" height="16">
								<use href="#icon_sprite_lightning"></use>
							</svg>
							<span class="align-middle">Auto-Assign</span>
						{/if}
						<svg
							class="ynab-new-icon card-chevron ml-1 transition-transform {isAutoAssignSectionOpen
								? 'rotate-0'
								: '-rotate-90'}"
							width="12"
							height="12"
						>
							<use href="#icon_sprite_chevron_down"></use>
						</svg>
					</span>
				</button>
			</h2>
		</div>

		{#if isAutoAssignSectionOpen}
			<div transition:slide={{ duration: 150 }} class="card-body" id="controls-group-auto-assign">
				<div class="inspector-quick-budget">
					{#if autoAssignOptionTotals.underfunded > 0}
						<div class="mb-3.5">
							<button
								class="budget-inspector-button underfunded"
								type="button"
								onclick={() => onRunGroupAutoAssign('underfunded')}
								disabled={isAssigningInProgress}
							>
								<div>Underfunded</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.underfunded || 0)}
										><span class="user-data currency warning tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.underfunded)}</span
										></strong
									>
								</div>
							</button>
						</div>
					{/if}

					{#if showRtaRemaining || showRolloverRemaining}
						<div class="option-groups mb-3.5">
							<div>
								{#if showRtaRemaining}
									{@const rtaVal = autoAssignOptionTotals.rta_remaining || 0}
									<button
										class="budget-inspector-button rta-remaining"
										title={rtaVal > 0
											? 'Assign remaining Ready to Assign across this group.'
											: 'Deduct negative Ready to Assign from this group (clamped to 0).'}
										type="button"
										onclick={() => onRunGroupAutoAssign('rta_remaining')}
										disabled={isAssigningInProgress}
									>
										<div>Ready to Assign</div>
										<div>
											<strong class="user-data" title={formatCurrencyWithSymbol(rtaVal)}
												><span
													class="user-data currency tabular-nums {rtaVal > 0
														? 'positive'
														: 'negative'}">{formatCurrencyWithSymbol(rtaVal)}</span
												></strong
											>
										</div>
									</button>
								{/if}
								{#if showRolloverRemaining}
									{@const rolloverVal = autoAssignOptionTotals.rollover_rta_remaining || 0}
									<button
										class="budget-inspector-button rollover-rta-remaining"
										title={rolloverVal > 0
											? 'Assign remaining Rollover RTA across this group.'
											: 'Deduct negative Rollover RTA from this group (clamped to 0).'}
										type="button"
										onclick={() => onRunGroupAutoAssign('rollover_rta_remaining')}
										disabled={isAssigningInProgress}
									>
										<div>Rollover RTA</div>
										<div>
											<strong class="user-data" title={formatCurrencyWithSymbol(rolloverVal)}
												><span
													class="user-data currency tabular-nums {rolloverVal > 0
														? 'positive'
														: 'negative'}">{formatCurrencyWithSymbol(rolloverVal)}</span
												></strong
											>
										</div>
									</button>
								{/if}
							</div>
						</div>
					{/if}

					<div class="option-groups">
						<div>
							<button
								class="budget-inspector-button assigned-last month"
								type="button"
								onclick={() => onRunGroupAutoAssign('assigned_last')}
								disabled={isAssigningInProgress}
							>
								<div>Assigned Last Month</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.assigned_last || 0)}
										><span class="user-data currency positive tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.assigned_last || 0)}</span
										></strong
									>
								</div>
							</button>
							<button
								class="budget-inspector-button spent-last month"
								type="button"
								onclick={() => onRunGroupAutoAssign('spent_last')}
								disabled={isAssigningInProgress}
							>
								<div>Spent Last Month</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.spent_last || 0)}
										><span class="user-data currency positive tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.spent_last || 0)}</span
										></strong
									>
								</div>
							</button>
							<button
								class="budget-inspector-button average-assigned"
								title="Fund categories in this group with their historical average assigned."
								type="button"
								onclick={() => onRunGroupAutoAssign('avg_assigned')}
								disabled={isAssigningInProgress}
							>
								<div>Average Assigned</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.avg_assigned || 0)}
										><span class="user-data currency positive tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.avg_assigned || 0)}</span
										></strong
									>
								</div>
							</button>
							<button
								class="budget-inspector-button average-spent"
								title="Assign historical average spent across categories in this group."
								type="button"
								onclick={() => onRunGroupAutoAssign('avg_spent')}
								disabled={isAssigningInProgress}
							>
								<div>Average Spent</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.avg_spent || 0)}
										><span class="user-data currency positive tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.avg_spent || 0)}</span
										></strong
									>
								</div>
							</button>
						</div>
						<div>
							<button
								class="budget-inspector-button set-available-amount-to-zero"
								title="Want to start from zero?"
								type="button"
								onclick={() => onRunGroupAutoAssign('reset_available')}
								disabled={isAssigningInProgress}
							>
								<div>Reset Available Amount</div>
								<div>
									<strong
										class="user-data"
										title={formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}
										><span class="user-data currency zero tabular-nums"
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}</span
										></strong
									>
								</div>
							</button>
							<button
								class="budget-inspector-button reset-assigned-amount"
								title="Reset all assigned amounts for this group this month, in case you want a do-over."
								type="button"
								onclick={() => onRunGroupAutoAssign('reset_assigned')}
								disabled={isAssigningInProgress}
							>
								<div>Reset Assigned Amount</div>
								<div>
									<strong class="user-data" title={formatCurrencyWithSymbol(0)}
										><span class="user-data currency zero tabular-nums"
											>{formatCurrencyWithSymbol(0)}</span
										></strong
									>
								</div>
							</button>
							{#if autoAssignOptionTotals.reduce_overfunding > 0}
								<button
									class="budget-inspector-button reduce-overfunding"
									title="Reduce overassigned funding for this group."
									type="button"
									onclick={() => onRunGroupAutoAssign('reduce_overfunding')}
									disabled={isAssigningInProgress}
								>
									<div>Reduce Overfunding</div>
									<div>
										<strong
											class="user-data"
											title={formatCurrencyWithSymbol(
												-(autoAssignOptionTotals.reduce_overfunding || 0)
											)}
											><span class="user-data currency negative tabular-nums"
												>{formatCurrencyWithSymbol(
													-(autoAssignOptionTotals.reduce_overfunding || 0)
												)}</span
											></strong
										>
									</div>
								</button>
							{/if}
						</div>
					</div>
				</div>
			</div>
		{/if}
	</section>

	<!-- Group Notes Section -->
	<section class="card">
		<div
			class="inspector-notes {isEditingGroupNote || isMouseOverGroupNotesCard ? 'is-editing' : ''}"
			role="presentation"
			onmousedown={(e) => e.stopPropagation()}
			onmouseup={(e) => e.stopPropagation()}
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
			onmouseenter={() => (isMouseOverGroupNotesCard = true)}
			onmouseleave={() => (isMouseOverGroupNotesCard = false)}
		>
			<h2>Group Notes</h2>
			<p class="inspector-category-note user-data">
				<textarea
					bind:value={groupNoteText}
					use:autoResize={{
						value: groupNoteText,
						isEditing: isEditingGroupNote
					}}
					readonly={!isEditingGroupNote}
					class={isEditingGroupNote ? 'is-editing' : ''}
					onfocus={() => {
						if (!isEditingGroupNote) {
							groupNoteText = groupSettings.groupNote || '';
							isEditingGroupNote = true;
						}
					}}
					onmousedown={(e) => {
						if (!isEditingGroupNote) {
							groupNoteText = groupSettings.groupNote || '';
							isEditingGroupNote = true;
						} else {
							e.stopPropagation();
						}
					}}
					onmouseup={(e) => {
						if (isEditingGroupNote) e.stopPropagation();
					}}
					onclick={(e) => {
						if (isEditingGroupNote) e.stopPropagation();
					}}
					onkeydown={(e) => {
						if (e.key === 'Enter' && !e.shiftKey) {
							onGroupNoteKeyDown(e);
							isEditingGroupNote = false;
						} else if (e.key === 'Escape') {
							groupNoteText = groupSettings.groupNote || '';
							isEditingGroupNote = false;
							e.currentTarget.blur();
						}
					}}
					placeholder="Click to enter a group note..."
				></textarea>
			</p>
		</div>
	</section>
</div>
