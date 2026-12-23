<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ArrowRight, Calendar, Target, X } from '@lucide/svelte';
	import { type Category } from '$lib/db';
	import {
		formatCurrencyWithSymbol,
		formatMonthHeader,
		getCurrencyFormat,
		parseCategoryNote
	} from '$lib/utils';
	import {
		autoResize,
		getAvailablePillClass,
		getOrdinal,
		getProgressPiePath,
		getTargetInspectorTexts as getTargetInspectorTextsEngine,
		parseTargetAmount,
		type TargetStatusLike
	} from '$lib/services/targetAndAutoAssignEngine';
	import { settingsService } from '$lib/services/settingsService.svelte';

	interface InspectorTargetStatus extends TargetStatusLike {
		category: Category;
		category_id: string;
		hasTarget: boolean;
		appliesThisMonth: boolean;
		isGroupTarget: boolean;
		goal_type: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | string | null;
		raw_goal_type: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | null;
		isCustomTarget?: boolean;
		isCappedTarget?: boolean;
		goal_balance_cap?: number | null;
		goal_target: number;
		perPeriodTarget: number;
		periodicBudgetLimit?: number;
		goal_creation_month: string | null;
		goal_created_on: string | null;
		goal_target_month: string | null;
		raw_goal_target_month: string | null;
		goal_needs_whole_amount: boolean;
		goal_cadence: number | null;
		goal_cadence_frequency: number | null;
		goal_day: number | null;
		creationBalance: number;
		assigned: number;
		activity: number;
		balance: number;
		prevBalance: number;
		rollover?: number;
		overallFunded: number;
		overallLeft: number;
		required: number;
		isMet: boolean;
		isOnTrack: boolean;
		isTrueBalanceGoal: boolean;
		isDateBasedNeed: boolean;
		isRefillGoal: boolean;
		isBalanceGoal: boolean;
		needsMore: number;
		monthlyNeedsMore: number;
		overallNeedsMore: number;
		percent: number;
		isFullyFunded: boolean;
		isDateBased: boolean;
		isFutureGoal: boolean;
		goal_snoozed_at: string | null;
	}

	interface Props {
		status: InspectorTargetStatus | null;
		categories: Category[];
		inspectorMonth: string | null;
		currentMonthStr: string;
		allMonths: string[];
		isTransitioningView: boolean;
		cashSpending: number;
		creditSpending: number;
		scheduledActivity?: number;
		upcomingCount: number;
		upcomingTotal: number;
		isAvailableBalanceSectionOpen?: boolean;
		isTargetSectionOpen?: boolean;
		isTargetEditMode?: boolean;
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
		isEditingNote?: boolean;
		isMouseOverNotesCard?: boolean;
		editingNoteValue?: string;
		onCancelSelection: () => void;
		onOpenEditCategoryModal: (
			categoryId: string,
			categoryName: string,
			targetElement: HTMLElement | null,
			isGroup: boolean,
			isHidden: boolean
		) => void;
		onOpenMoveMoneyModal: (
			categoryId: string,
			categoryName: string,
			monthStr: string,
			availableVal: number,
			targetElement?: HTMLElement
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
		onSaveTarget: () => void;
		onDeleteTarget: () => void;
		onOpenEditTargetMode: (status?: InspectorTargetStatus | null) => void;
		onNavigateToMonth: (matchMonth: string) => void;
		onToggleSnooze: (e?: Event) => void;
		onRunAutoAssign: (
			option:
				| 'underfunded'
				| 'rta_remaining'
				| 'rollover_rta_remaining'
				| 'assigned_last'
				| 'spent_last'
				| 'avg_assigned'
				| 'avg_spent'
				| 'reset_available'
				| 'reset_assigned'
				| 'reduce_overfunding'
		) => void;
		onSaveCategoryNote: () => void;
	}

	let {
		status,
		categories,
		inspectorMonth,
		currentMonthStr,
		allMonths,
		isTransitioningView,
		cashSpending,
		creditSpending,
		scheduledActivity = 0,
		upcomingCount,
		upcomingTotal,
		isAvailableBalanceSectionOpen = $bindable(true),
		isTargetSectionOpen = $bindable(true),
		isTargetEditMode = $bindable(false),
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
		isEditingNote = $bindable(false),
		isMouseOverNotesCard = $bindable(false),
		editingNoteValue = $bindable(''),
		onCancelSelection,
		onOpenEditCategoryModal,
		onOpenMoveMoneyModal,
		onOpenTransactionModal,
		onSetTargetFrequency,
		onTargetAmountInput,
		onTargetAmountBlur,
		onTargetAmountKeyDown,
		onTargetCapAmountInput,
		onTargetCapAmountBlur,
		onTargetCapAmountKeyDown,
		onSaveTarget,
		onDeleteTarget,
		onOpenEditTargetMode,
		onNavigateToMonth,
		onToggleSnooze,
		onRunAutoAssign,
		onSaveCategoryNote
	}: Props = $props();

	const showRtaRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only') &&
			Math.abs(autoAssignOptionTotals.rta_remaining || 0) > 0.005
	);
	const showRolloverRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only') &&
			Math.abs(autoAssignOptionTotals.rollover_rta_remaining || 0) > 0.005
	);

	const targetFrequencies: Array<'weekly' | 'monthly' | 'yearly' | 'custom'> = [
		'weekly',
		'monthly',
		'yearly',
		'custom'
	];

	function handleFrequencyTabKeyDown(e: KeyboardEvent, currentIndex: number) {
		let nextIndex: number | null = null;
		if (e.key === 'ArrowRight') {
			nextIndex = (currentIndex + 1) % targetFrequencies.length;
		} else if (e.key === 'ArrowLeft') {
			nextIndex = (currentIndex - 1 + targetFrequencies.length) % targetFrequencies.length;
		} else if (e.key === 'Home') {
			nextIndex = 0;
		} else if (e.key === 'End') {
			nextIndex = targetFrequencies.length - 1;
		}
		if (nextIndex === null) return;
		e.preventDefault();
		onSetTargetFrequency(targetFrequencies[nextIndex]);
		const tablist = (e.currentTarget as HTMLElement | null)?.closest('[role="tablist"]');
		const tabs = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
		tabs?.[nextIndex]?.focus();
	}

	function getTargetInspectorTexts(s: InspectorTargetStatus) {
		return getTargetInspectorTextsEngine(s, categories);
	}

	function getTargetFundedValue(s: InspectorTargetStatus) {
		return s.isTrueBalanceGoal
			? s.balance
			: s.isDateBasedNeed || s.isCappedTarget
				? (s.overallFunded ?? s.balance)
				: s.assigned;
	}

	const isCappedBehavior = $derived(
		(targetFrequency === 'monthly' || targetFrequency === 'weekly') &&
			targetFormBehavior === 'capped_set_aside'
	);
	$effect(() => {
		if (
			(targetFrequency === 'yearly' || targetFrequency === 'custom') &&
			targetFormBehavior === 'capped_set_aside'
		) {
			targetFormBehavior = 'set_aside';
		}
	});
	const parsedFormAmount = $derived(parseTargetAmount(targetFormAmount));
	const parsedFormCapAmount = $derived(parseTargetAmount(targetFormCapAmount));
	const isCappedFormInvalid = $derived(
		isCappedBehavior && (parsedFormAmount <= 0 || parsedFormCapAmount <= 0)
	);
	const cappedFormHint = $derived.by(() => {
		if (!isCappedBehavior || parsedFormAmount <= 0 || parsedFormCapAmount <= 0) return '';
		if (targetFrequency === 'monthly' && parsedFormCapAmount <= parsedFormAmount) {
			return 'Cap is at or below monthly amount; behaves like Refill up to cap.';
		}
		if (targetFrequency === 'weekly' && parsedFormCapAmount < parsedFormAmount) {
			return 'Cap is below weekly amount; monthly contribution is capped at the balance limit.';
		}
		return '';
	});
</script>

{#snippet cappedBalanceInput()}
	<dl>
		<dt>Up to a balance of</dt>
		<dd class="user-data">
			<div class="ynab-new-currency-input mod-left-aligned text-input">
				<div class="input-wrapper">
					<span
						class="currency-symbol mr-1 font-medium text-[var(--ynab-color-text-secondary)] select-none"
						>{getCurrencyFormat().currency_symbol}</span
					>
					<input
						class="ember-text-field ember-view tabular-nums"
						title="Balance Cap Amount"
						aria-label="Up to a balance of"
						type="text"
						inputmode="decimal"
						placeholder="0.00"
						bind:value={targetFormCapAmount}
						oninput={onTargetCapAmountInput}
						onblur={onTargetCapAmountBlur}
						onkeydown={onTargetCapAmountKeyDown}
					/>
				</div>
			</div>
			{#if cappedFormHint}
				<p class="mt-1 text-[10.5px] leading-snug text-[var(--ynab-color-text-secondary)]">
					{cappedFormHint}
				</p>
			{/if}
		</dd>
	</dl>
{/snippet}

<!-- State A: Single Selection -->
{#if status}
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
							<button
								type="button"
								class="w-full cursor-pointer border-0 bg-transparent p-0 text-left break-words whitespace-normal"
								style="font: inherit; color: inherit;"
								onclick={(e) => {
									e.stopPropagation();
									onOpenEditCategoryModal(
										status.category.category_id,
										status.category.name,
										e.currentTarget,
										false,
										!!status.category.hidden
									);
								}}
							>
								{status.category.name}
							</button>
						</h1>
					</div>
					<button
						class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--ynab-color-text-secondary)] transition hover:text-[var(--ynab-color-text-primary)]"
						aria-label="Edit category: {status.category.name}"
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							onOpenEditCategoryModal(
								status.category.category_id,
								status.category.name,
								e.currentTarget,
								false,
								!!status.category.hidden
							);
						}}
					>
						<svg class="ynab-new-icon fill-secondary" width="16" height="16">
							<use href="#icon_sprite_pencil"></use>
						</svg>
					</button>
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
						aria-controls="controls-available-balance"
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
				<button
					type="button"
					class="ynab-new-budget-available-number js-budget-available-number user-data flex shrink-0 cursor-pointer items-center gap-1 {getAvailablePillClass(
						status.balance,
						status,
						!!status.goal_snoozed_at
					)}"
					title="Click to move money"
					aria-label="Move money from {status.category.name}, available {formatCurrencyWithSymbol(
						status.balance
					)}"
					onclick={(e) => {
						e.stopPropagation();
						onOpenMoveMoneyModal(
							status.category.category_id,
							status.category.name,
							inspectorMonth || currentMonthStr,
							status.balance,
							e.currentTarget
						);
					}}
				>
					{#if status.hasTarget && status.appliesThisMonth}
						{@const progressPercent = status.percent ?? 0}
						{@const isSnoozed = !!status.goal_snoozed_at}
						{@const isCompleted =
							!isSnoozed && status.balance >= -0.005 && (status.isMet || progressPercent >= 100)}
						{#if isCompleted}
							<!-- Completed Checkmark SVG -->
							<svg
								width="13"
								height="13"
								viewBox="-1 -1 2 2"
								class="icon-circle-progress complete fill-current"
								xmlns="http://www.w3.org/2000/svg"
							>
								<defs>
									<clipPath id="clip-inspect-{status.category.category_id}-{inspectorMonth}">
										<path
											class="checkmark"
											transform="scale(.015) rotate(90) translate(-35, -28)"
											d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"
										></path>
									</clipPath>
								</defs>
								<circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle>
								<circle
									r=".65"
									cx="0"
									cy="0"
									class="inner"
									clip-path="url(#clip-inspect-{status.category.category_id}-{inspectorMonth})"
								></circle>
							</svg>
						{:else if isSnoozed}
							<!-- Snoozed (Zz) SVG -->
							<svg width="13" height="13" class="icon-snooze fill-current" viewBox="0 0 48 47">
								<path
									d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"
								></path>
							</svg>
						{:else}
							<!-- In-Progress Pie Progress SVG -->
							<svg
								width="13"
								height="13"
								viewBox="-1 -1 2 2"
								class="icon-circle-progress fill-current"
								xmlns="http://www.w3.org/2000/svg"
							>
								<defs>
									<clipPath id="clip-inspect-{status.category.category_id}-{inspectorMonth}">
										<path d={getProgressPiePath(progressPercent)}></path>
									</clipPath>
								</defs>
								<circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"></circle>
								<circle
									r=".65"
									cx="0"
									cy="0"
									class="inner"
									clip-path="url(#clip-inspect-{status.category.category_id}-{inspectorMonth})"
								></circle>
							</svg>
						{/if}
					{/if}
					<span
						class="user-data currency tabular-nums {status.balance > 0
							? 'positive'
							: status.balance < 0
								? 'negative'
								: 'zero'}">{formatCurrencyWithSymbol(status.balance)}</span
					>
				</button>
			</div>

			{#if isAvailableBalanceSectionOpen}
				{@const rolloverAmount = status.rollover ?? Math.max(0, status.prevBalance)}
				<div transition:slide={{ duration: 150 }} class="card-body" id="controls-available-balance">
					<div class="ynab-breakdown">
						<div>
							<div>Cash Left Over From Last Month</div>
							<div class="user-data" title={formatCurrencyWithSymbol(rolloverAmount)}>
								<span
									class="user-data currency tabular-nums {rolloverAmount > 0
										? 'positive'
										: rolloverAmount < 0
											? 'negative'
											: 'zero'}">{formatCurrencyWithSymbol(rolloverAmount)}</span
								>
							</div>
						</div>

						<div>
							<div>Assigned This Month</div>
							<div class="user-data" title={formatCurrencyWithSymbol(status.assigned)}>
								<span
									class="user-data currency tabular-nums {status.assigned > 0
										? 'positive'
										: status.assigned < 0
											? 'negative'
											: 'zero'}"
									>{status.assigned > 0 ? '+' : ''}{formatCurrencyWithSymbol(status.assigned)}</span
								>
							</div>
						</div>

						<div>
							<div>Cash Spending</div>
							<div title={formatCurrencyWithSymbol(cashSpending)}>
								<span
									class="user-data currency tabular-nums {cashSpending < 0 ? 'negative' : 'zero'}"
									>{formatCurrencyWithSymbol(cashSpending)}</span
								>
							</div>
						</div>

						<div>
							<div>Credit Spending</div>
							<div title={formatCurrencyWithSymbol(creditSpending)}>
								<span
									class="user-data currency tabular-nums {creditSpending < 0 ? 'negative' : 'zero'}"
									>{formatCurrencyWithSymbol(creditSpending)}</span
								>
							</div>
						</div>

						{#if settingsService.enableScheduledInActivity && Math.abs(scheduledActivity) > 0.005}
							<div>
								<div>Scheduled Activity</div>
								<div title={formatCurrencyWithSymbol(scheduledActivity)}>
									<span
										class="user-data currency tabular-nums {scheduledActivity < 0
											? 'negative'
											: scheduledActivity > 0
												? 'positive'
												: 'zero'}"
										>{scheduledActivity > 0 ? '+' : ''}{formatCurrencyWithSymbol(
											scheduledActivity
										)}</span
									>
								</div>
							</div>
						{/if}
					</div>

					{#if upcomingCount > 0}
						<div
							class="loan-account-inspector-record-payment-message inspector-message positive mt-2"
						>
							<div class="inspector-message-row">
								<button
									type="button"
									onclick={(e) => {
										onOpenTransactionModal(
											status.category.category_id,
											status.category.name,
											inspectorMonth || '',
											status.activity,
											false,
											e.currentTarget,
											true
										);
									}}
									class="inspector-message-label future-transactions-link cursor-pointer border-0 bg-transparent p-0 text-left"
									style="font: inherit; color: inherit;"
									title="Click here to show the full list of upcoming transactions for the month."
								>
									{upcomingCount} Upcoming Transaction{upcomingCount > 1 ? 's' : ''}
								</button>
								<div
									class="inspector-message-currency"
									title={formatCurrencyWithSymbol(upcomingTotal)}
								>
									<span
										class="user-data currency tabular-nums {upcomingTotal < 0
											? 'negative'
											: upcomingTotal > 0
												? 'positive'
												: 'zero'}">{formatCurrencyWithSymbol(upcomingTotal)}</span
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
										title={formatCurrencyWithSymbol(status.balance + upcomingTotal)}
									>
										<span
											class="user-data currency tabular-nums {status.balance + upcomingTotal > 0
												? 'positive'
												: status.balance + upcomingTotal < 0
													? 'negative'
													: 'zero'}"
											>{formatCurrencyWithSymbol(status.balance + upcomingTotal)}</span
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
							aria-controls="controls-target"
						>
							<span class="flex items-center">
								{#if status.hasTarget && status.appliesThisMonth}
									<svg
										width="16"
										height="16"
										viewBox="-1 -1 2 2"
										class="icon-circle-progress complete mr-1.5 inline-block fill-current align-middle {status.isMet ||
										status.isOnTrack ||
										status.goal_snoozed_at
											? 'positive'
											: 'warning'}"
										xmlns="http://www.w3.org/2000/svg"
									>
										<circle r=".9" cx="0" cy="0" stroke-width=".2" fill="none" class="outer"
										></circle>
										<circle r=".65" cx="0" cy="0" class="inner"></circle>
									</svg>
								{:else}
									<!-- Fallback target icon -->
									<Target
										class="mr-1.5 inline-block h-4 w-4 align-middle text-[var(--ynab-color-text-secondary)]"
									/>
								{/if}
								<span class="align-middle">Target</span>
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
					<div transition:slide={{ duration: 150 }} class="card-body" id="controls-target">
						<div class="target-inspector">
							{#if isTargetEditMode}
								<!-- EDIT TARGET FORM MODE -->
								<div class="ynab-new-inspector-goals-edit-goal">
									<div class="budget-inspector-goals-edit-section">
										<div class="goal-body">
											<dl>
												<dd>
													<!-- Segmented Control Bar -->
													<div
														class="segmented-control textOnlyOption frequency-group"
														role="tablist"
													>
														<button
															class="segmented-control-button frequency-group-button {targetFrequency ===
															'weekly'
																? 'selected'
																: ''}"
															aria-selected={targetFrequency === 'weekly'}
															role="tab"
															tabindex={targetFrequency === 'weekly' ? 0 : -1}
															id="frequency_weekly"
															type="button"
															onclick={() => onSetTargetFrequency('weekly')}
															onkeydown={(e) => handleFrequencyTabKeyDown(e, 0)}
														>
															Weekly
														</button>
														<button
															class="segmented-control-button frequency-group-button {targetFrequency ===
															'monthly'
																? 'selected'
																: ''}"
															aria-selected={targetFrequency === 'monthly'}
															role="tab"
															tabindex={targetFrequency === 'monthly' ? 0 : -1}
															id="frequency_monthly"
															type="button"
															onclick={() => onSetTargetFrequency('monthly')}
															onkeydown={(e) => handleFrequencyTabKeyDown(e, 1)}
														>
															Monthly
														</button>
														<button
															class="segmented-control-button frequency-group-button {targetFrequency ===
															'yearly'
																? 'selected'
																: ''}"
															aria-selected={targetFrequency === 'yearly'}
															role="tab"
															tabindex={targetFrequency === 'yearly' ? 0 : -1}
															id="frequency_yearly"
															type="button"
															onclick={() => onSetTargetFrequency('yearly')}
															onkeydown={(e) => handleFrequencyTabKeyDown(e, 2)}
														>
															Yearly
														</button>
														<button
															class="segmented-control-button frequency-group-button {targetFrequency ===
															'custom'
																? 'selected'
																: ''}"
															aria-selected={targetFrequency === 'custom'}
															role="tab"
															tabindex={targetFrequency === 'custom' ? 0 : -1}
															id="frequency_custom"
															type="button"
															onclick={() => onSetTargetFrequency('custom')}
															onkeydown={(e) => handleFrequencyTabKeyDown(e, 3)}
														>
															Custom
														</button>
													</div>

													<!-- AMOUNT INPUT DL -->
													<dl>
														<dt>
															{targetFrequency === 'custom' ? 'Amount' : 'I need'}
														</dt>
														<dd class="user-data">
															<div class="ynab-new-currency-input mod-left-aligned text-input">
																<div class="input-wrapper">
																	<span
																		class="currency-symbol mr-1 font-medium text-[var(--ynab-color-text-secondary)] select-none"
																		>{getCurrencyFormat().currency_symbol}</span
																	>
																	<input
																		class="ember-text-field ember-view tabular-nums"
																		title="Target Amount"
																		aria-label="Target Amount"
																		type="text"
																		inputmode="decimal"
																		placeholder="0.00"
																		bind:value={targetFormAmount}
																		oninput={onTargetAmountInput}
																		onblur={onTargetAmountBlur}
																		onkeydown={onTargetAmountKeyDown}
																	/>
																</div>
															</div>
														</dd>
													</dl>

													{#if targetFrequency === 'weekly'}
														<!-- WEEKLY: DAY OF WEEK -->
														<dl>
															<dt>Every</dt>
															<dd
																class="ynab-new-inspector-goals-day-of-week goal-options-select user-data"
															>
																<div class="x-select-container">
																	<select
																		class="js-x-select"
																		aria-label="Select Day of Week"
																		bind:value={targetFormDayOfWeek}
																	>
																		<option value={0}>Sunday</option>
																		<option value={1}>Monday</option>
																		<option value={2}>Tuesday</option>
																		<option value={3}>Wednesday</option>
																		<option value={4}>Thursday</option>
																		<option value={5}>Friday</option>
																		<option value={6}>Saturday</option>
																	</select>
																</div>
															</dd>
														</dl>
														<!-- WEEKLY: BEHAVIOR DROPDOWN -->
														<dl>
															<dt>Next month I want to</dt>
															<dd>
																<div class="type-dropdown target-behavior-dropdown">
																	<div class="ynab-new-dropdown js-ynab-new-dropdown">
																		<select
																			class="js-x-select w-full"
																			aria-label="Target Behavior"
																			bind:value={targetFormBehavior}
																		>
																			<option value="refill"
																				>Refill up to {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}/week</option
																			>
																			<option value="set_aside"
																				>Set aside another {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}/week</option
																			>
																			<option value="capped_set_aside"
																				>Set aside {formatCurrencyWithSymbol(parsedFormAmount)}/week
																				up to a balance</option
																			>
																		</select>
																	</div>
																</div>
															</dd>
														</dl>
														{#if targetFormBehavior === 'capped_set_aside'}
															{@render cappedBalanceInput()}
														{/if}
													{:else if targetFrequency === 'monthly'}
														<!-- MONTHLY: DAY OF MONTH -->
														<dl>
															<dt>By</dt>
															<dd
																class="ynab-new-inspector-goals-day-of-month goal-options-select user-data"
															>
																<div class="x-select-container">
																	<select
																		class="js-x-select"
																		aria-label="Select Day of Month"
																		bind:value={targetFormDayOfMonth}
																	>
																		<option value={null}>Last Day of Month</option>
																		{#each Array.from({ length: 31 }, (_, i) => 31 - i) as d (d)}
																			<option value={d}>{getOrdinal(d)}</option>
																		{/each}
																	</select>
																</div>
															</dd>
														</dl>
														<!-- MONTHLY: BEHAVIOR DROPDOWN -->
														<dl>
															<dt>Next month I want to</dt>
															<dd>
																<div class="type-dropdown target-behavior-dropdown">
																	<div class="ynab-new-dropdown js-ynab-new-dropdown">
																		<select
																			class="js-x-select w-full"
																			aria-label="Target Behavior"
																			bind:value={targetFormBehavior}
																		>
																			<option value="refill"
																				>Refill up to {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																			<option value="set_aside"
																				>Set aside another {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																			<option value="capped_set_aside"
																				>Set aside {formatCurrencyWithSymbol(parsedFormAmount)} up to
																				a balance</option
																			>
																			<option value="balance"
																				>Have a balance of {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																		</select>
																	</div>
																</div>
															</dd>
														</dl>
														{#if targetFormBehavior === 'capped_set_aside'}
															{@render cappedBalanceInput()}
														{/if}
													{:else if targetFrequency === 'yearly'}
														<!-- YEARLY: DATE PICKER -->
														<dl>
															<dt aria-label="By">By</dt>
															<dd class="ynab-new-inspector-goals-calendar-select">
																<div class="date-picker">
																	<div class="date-picker-input">
																		<input
																			class="ember-text-field ember-view date-picker-input-field user-data"
																			aria-haspopup="true"
																			aria-expanded="false"
																			title="Date"
																			placeholder="YYYY-MM-DD"
																			type="date"
																			bind:value={targetFormDate}
																		/>
																	</div>
																</div>
															</dd>
														</dl>
														<!-- YEARLY: BEHAVIOR DROPDOWN -->
														<dl>
															<dt>Next year I want to</dt>
															<dd>
																<div class="type-dropdown target-behavior-dropdown">
																	<div class="ynab-new-dropdown js-ynab-new-dropdown">
																		<select
																			class="js-x-select w-full"
																			aria-label="Target Behavior"
																			bind:value={targetFormBehavior}
																		>
																			<option value="refill"
																				>Refill up to {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																			<option value="set_aside"
																				>Set aside another {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																			<option value="balance"
																				>Have a balance of {formatCurrencyWithSymbol(
																					parsedFormAmount
																				)}</option
																			>
																		</select>
																	</div>
																</div>
															</dd>
														</dl>
													{:else if targetFrequency === 'custom'}
														<!-- CUSTOM: BEHAVIOR DROPDOWN -->
														<dl>
															<dt>I want to</dt>
															<dd>
																<div class="type-dropdown target-behavior-dropdown">
																	<div class="ynab-new-dropdown js-ynab-new-dropdown">
																		<select
																			class="js-x-select w-full"
																			aria-label="Target Behavior"
																			bind:value={targetFormBehavior}
																		>
																			<option value="refill"
																				>Fill up to {formatCurrencyWithSymbol(
																					parseTargetAmount(targetFormAmount)
																				)}</option
																			>
																			<option value="set_aside"
																				>Set aside another {formatCurrencyWithSymbol(
																					parseTargetAmount(targetFormAmount)
																				)}</option
																			>
																			<option value="balance"
																				>Have a balance of {formatCurrencyWithSymbol(
																					parseTargetAmount(targetFormAmount)
																				)}</option
																			>
																		</select>
																	</div>
																</div>
															</dd>
														</dl>
														<!-- CUSTOM: DUE DATE -->
														<dl>
															<dt aria-label="Due on">Due on</dt>
															<dd class="ynab-new-inspector-goals-calendar-select">
																<div class="date-picker">
																	<div class="date-picker-input">
																		<input
																			class="ember-text-field ember-view date-picker-input-field user-data"
																			aria-haspopup="true"
																			aria-expanded="false"
																			title="Date"
																			placeholder="YYYY-MM-DD"
																			type="date"
																			bind:value={targetFormDate}
																		/>
																	</div>
																</div>
															</dd>
														</dl>
														<!-- CUSTOM: REPEAT TOGGLE -->
														<div class="frequency-repeat mb-2">
															<button
																class="ynab-switch {targetFormRepeat ? 'on' : 'off'} cursor-pointer"
																role="checkbox"
																aria-checked={targetFormRepeat}
																type="button"
																onclick={() => (targetFormRepeat = !targetFormRepeat)}
															>
																<svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"
																	><rect></rect><circle></circle></svg
																>
																Repeat
															</button>
														</div>
														<!-- CUSTOM: REPEAT CADENCE SELECTORS -->
														{#if targetFormRepeat}
															<dl>
																<dt>Every</dt>
																<dd
																	class="ynab-new-inspector-goals-repeats-options user-data flex items-center space-x-2"
																>
																	<div class="x-select-container">
																		<select
																			class="js-x-select cadence-frequency-selector"
																			aria-label="Select Interval"
																			bind:value={targetFormCadenceFreq}
																		>
																			{#each Array.from({ length: 11 }, (_, i) => i + 1) as freq (freq)}
																				<option value={freq}>{freq}</option>
																			{/each}
																		</select>
																	</div>
																	<div class="x-select-container">
																		<select
																			class="js-x-select cadence-selector"
																			aria-label="Select Unit of Time"
																			bind:value={targetFormCadenceUnit}
																		>
																			<option value={1}>Month</option>
																			<option value={2}>Year</option>
																		</select>
																	</div>
																</dd>
															</dl>
														{/if}
													{/if}
												</dd>
											</dl>
											{#if targetOriginalCreationMonth && inspectorMonth && targetOriginalCreationMonth !== inspectorMonth.slice(0, 7)}
												<div
													class="target-start-month-toggle mt-3 border-t border-[var(--ynab-border-default)] pt-2.5"
												>
													<button
														class="ynab-switch {targetFormCreationMonth ===
														inspectorMonth?.slice(0, 7)
															? 'on'
															: 'off'} cursor-pointer text-left"
														role="checkbox"
														aria-checked={targetFormCreationMonth === inspectorMonth?.slice(0, 7)}
														type="button"
														onclick={() => {
															if (targetFormCreationMonth === inspectorMonth?.slice(0, 7)) {
																targetFormCreationMonth = targetOriginalCreationMonth;
															} else if (inspectorMonth) {
																targetFormCreationMonth = inspectorMonth.slice(0, 7);
															}
														}}
													>
														<svg class="switch-toggle" xmlns="http://www.w3.org/2000/svg"
															><rect></rect><circle></circle></svg
														>
														<span class="text-[11.5px] leading-snug">
															Start target in <strong>{formatMonthHeader(inspectorMonth)}</strong>
															<span
																class="block text-[10px] text-[var(--ynab-color-text-secondary)]"
															>
																{#if targetOriginalCreationMonth > inspectorMonth.slice(0, 7)}
																	{targetFormCreationMonth === inspectorMonth.slice(0, 7)
																		? `Will activate immediately in ${formatMonthHeader(inspectorMonth)}`
																		: `Currently scheduled for ${formatMonthHeader(targetOriginalCreationMonth)}`}
																{:else}
																	{targetFormCreationMonth === inspectorMonth.slice(0, 7)
																		? `Will reset cycle and start fresh in ${formatMonthHeader(inspectorMonth)}`
																		: `Currently counting funding since ${formatMonthHeader(targetOriginalCreationMonth)}`}
																{/if}
															</span>
														</span>
													</button>
												</div>
											{/if}
										</div>

										<!-- GOAL ACTIONS FOOTER -->
										<div class="goal-actions">
											<div class="actions flex items-center justify-between">
												<div class="actions-left">
													{#if status.hasTarget}
														<button
															class="ghost-button destructive type-body-large flex cursor-pointer items-center"
															type="button"
															onclick={onDeleteTarget}
														>
															<svg class="ynab-new-icon mr-1" width="16" height="16">
																<use href="#icon_sprite_trash_can"></use>
															</svg>
															Delete
														</button>
													{/if}
												</div>
												<div class="actions-right flex items-center space-x-2">
													<button
														class="ghost-button primary type-body-large cursor-pointer"
														type="button"
														onclick={() => (isTargetEditMode = false)}
													>
														Cancel
													</button>
													<button
														class="ynab-button primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
														type="button"
														disabled={isCappedFormInvalid}
														onclick={onSaveTarget}
													>
														Save Target
													</button>
												</div>
											</div>
										</div>
									</div>
								</div>
							{:else}
								<!-- DISPLAY TARGET MODE -->
								{#if !status.hasTarget}
									<!-- NO TARGET SETUP -->
									<div
										class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
									>
										<div class="space-y-1">
											<h5 class="text-xs font-bold text-[var(--ynab-color-text-primary)]">
												No Target Setup
											</h5>
											<p
												class="text-[11px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]"
											>
												Set a target to keep your budget on track.
											</p>
										</div>
										<button
											type="button"
											onclick={() => onOpenEditTargetMode(status)}
											class="ynab-button secondary cursor-pointer !px-3 !py-1.5 !text-[11px] !font-bold"
										>
											+ Set a Target
										</button>
									</div>
								{:else if !status.appliesThisMonth}
									<!-- FUTURE TARGET SETUP (CHOICE B) -->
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
												Target Starts in {status.goal_creation_month
													? formatMonthHeader(status.goal_creation_month)
													: 'Future Month'}
											</h5>
											<p
												class="mx-auto max-w-[240px] text-[11px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]"
											>
												A target begins in {status.goal_creation_month
													? formatMonthHeader(status.goal_creation_month)
													: 'a future month'}. None is active for {inspectorMonth
													? formatMonthHeader(inspectorMonth)
													: 'this month'}.
											</p>
										</div>
										<div class="mt-1 flex items-center justify-center gap-2">
											{#if status.goal_creation_month}
												<button
													type="button"
													onclick={() => {
														if (isTransitioningView || !status.goal_creation_month) return;
														const rawCreation = status.goal_creation_month;
														const matchMonth = allMonths.find((m) =>
															m.startsWith(rawCreation.slice(0, 7))
														);
														if (matchMonth) {
															onNavigateToMonth(matchMonth);
														}
													}}
													class="ynab-button secondary inline-flex cursor-pointer items-center gap-1 !px-2.5 !py-1 !text-[11px] !font-bold"
												>
													<span>Go to {formatMonthHeader(status.goal_creation_month)}</span>
													<ArrowRight class="h-3 w-3" />
												</button>
											{/if}
											<button
												type="button"
												onclick={() => onOpenEditTargetMode(status)}
												class="ghost-button primary cursor-pointer !px-2.5 !py-1 !text-[11px] !font-bold"
											>
												Edit Target
											</button>
										</div>
									</div>
								{:else}
									{@const texts = getTargetInspectorTexts(status)}
									<!-- ACTIVE NATIVE TARGET STATE -->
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
											{#if status.isMet}
												<!-- Full green ring + checkmark: balance/amount fully achieved -->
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
											{:else if status.isOnTrack || status.goal_snoozed_at}
												<!-- Partial green ring: on track or snoozed for the month -->
												<span class="label tabular-nums">
													<span class="percent">{status.percent}</span><span>%</span>
												</span>
												<div
													class="donut"
													style={status.percent > 50
														? 'clip: rect(auto, auto, auto, auto);'
														: 'clip: rect(0px, 1em, 1em, 0.5em);'}
												>
													<div
														class="left half-circle positive"
														style="transform: rotate({Math.round(status.percent * 3.6)}deg);"
													></div>
													<div
														class="right half-circle positive"
														style="transform: rotate({status.percent > 50 ? 180 : 0}deg);"
													></div>
												</div>
											{:else}
												<!-- Partial yellow ring: underfunded -->
												<span class="label tabular-nums">
													<span class="percent">{status.percent}</span><span>%</span>
												</span>
												<div
													class="donut"
													style={status.percent > 50
														? 'clip: rect(auto, auto, auto, auto);'
														: 'clip: rect(0px, 1em, 1em, 0.5em);'}
												>
													<div
														class="left half-circle warning"
														style="transform: rotate({Math.round(status.percent * 3.6)}deg);"
													></div>
													<div
														class="right half-circle warning"
														style="transform: rotate({status.percent > 50 ? 180 : 0}deg);"
													></div>
												</div>
											{/if}
											<div class="shadow"></div>
										</div>
									</div>

									<div
										class="impact-message {status.isMet ||
										status.isOnTrack ||
										status.goal_snoozed_at
											? 'positive'
											: 'warning'}"
									>
										<div class="impact-message-content">
											{#if status.isMet}
												{#if status.isCappedTarget}
													You've reached your <span class="tabular-nums"
														>{formatCurrencyWithSymbol(
															status.goal_balance_cap ?? status.goal_target
														)}</span
													> balance cap!
												{:else}
													You've met your target!
												{/if}
											{:else if status.goal_snoozed_at}
												You've snoozed this target for the month.
											{:else if status.isOnTrack}
												{#if status.isCappedTarget}
													You're on track! <span class="tabular-nums"
														>{formatCurrencyWithSymbol(status.overallFunded ?? 0)}</span
													>
													of
													<span class="tabular-nums"
														>{formatCurrencyWithSymbol(
															status.goal_balance_cap ?? status.goal_target
														)}</span
													> cap.
												{:else}
													You're on track to meet your target!
												{/if}
											{:else if status.isCappedTarget && status.monthlyNeedsMore > 0.005 && (status.overallNeedsMore ?? 0) <= status.monthlyNeedsMore + 0.005}
												Assign <span class="tabular-nums"
													>{formatCurrencyWithSymbol(status.monthlyNeedsMore)}</span
												>
												to reach your
												<span class="tabular-nums"
													>{formatCurrencyWithSymbol(
														status.goal_balance_cap ?? status.goal_target
													)}</span
												> cap.
											{:else}
												You need <span class="tabular-nums"
													>{formatCurrencyWithSymbol(status.monthlyNeedsMore)}</span
												> more this month.
											{/if}
										</div>
									</div>

									<div class="target-breakdown">
										{#if status.isCappedTarget}
											<div class="target-breakdown-item">
												<div class="target-breakdown-item-label">Balance Cap</div>
												<div class="target-breakdown-item-value">
													<span class="user-data currency tabular-nums"
														>{formatCurrencyWithSymbol(
															status.goal_balance_cap ?? status.goal_target
														)}</span
													>
												</div>
											</div>
											<div class="target-breakdown-item">
												<div class="target-breakdown-item-label">This Month's Target</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {status.isMet ||
														status.isOnTrack ||
														status.goal_snoozed_at
															? 'positive'
															: 'warning'}">{formatCurrencyWithSymbol(status.required)}</span
													>
												</div>
											</div>
											<div class="target-breakdown-item">
												<div class="target-breakdown-item-label">Funded Toward Cap</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {getTargetFundedValue(status) > 0
															? 'positive'
															: getTargetFundedValue(status) < 0
																? 'negative'
																: 'zero'}"
														>{formatCurrencyWithSymbol(getTargetFundedValue(status))}</span
													>
												</div>
											</div>
											<hr />
											<div class="target-breakdown-item font-bold">
												<div class="target-breakdown-item-label">To Go</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {status.isMet
															? 'zero'
															: status.isOnTrack || status.goal_snoozed_at
																? ''
																: 'warning'}"
														>{formatCurrencyWithSymbol(status.overallNeedsMore ?? 0)}</span
													>
												</div>
											</div>
										{:else}
											<div class="target-breakdown-item">
												<div class="target-breakdown-item-label">
													{#if status.isTrueBalanceGoal}
														Balance Needed{status.goal_target_month
															? ` by ${formatMonthHeader(status.goal_target_month)}`
															: ''}
													{:else if status.isDateBasedNeed}
														Amount Needed{status.goal_target_month
															? ` by ${formatMonthHeader(status.goal_target_month)}`
															: ''}
													{:else}
														Amount to Assign This Month
													{/if}
												</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {status.isMet ||
														status.isOnTrack ||
														status.goal_snoozed_at
															? 'positive'
															: 'warning'}"
														>{formatCurrencyWithSymbol(
															status.isBalanceGoal ? (status.goal_target ?? 0) : status.required
														)}</span
													>
												</div>
											</div>
											<div class="target-breakdown-item">
												<div class="target-breakdown-item-label">
													{#if status.isTrueBalanceGoal}
														Current Balance
													{:else if status.isDateBasedNeed}
														Funded So Far
													{:else}
														Assigned So Far
													{/if}
												</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {getTargetFundedValue(status) > 0
															? 'positive'
															: getTargetFundedValue(status) < 0
																? 'negative'
																: 'zero'}"
														>{formatCurrencyWithSymbol(getTargetFundedValue(status))}</span
													>
												</div>
											</div>
											<hr />
											<div class="target-breakdown-item font-bold">
												<div class="target-breakdown-item-label">To Go</div>
												<div class="target-breakdown-item-value">
													<span
														class="user-data currency tabular-nums {status.isMet
															? 'zero'
															: status.isOnTrack || status.goal_snoozed_at
																? ''
																: 'warning'}">{formatCurrencyWithSymbol(status.needsMore)}</span
													>
												</div>
											</div>
										{/if}
									</div>

									<button
										class="ynab-button secondary w-full cursor-pointer"
										type="button"
										onclick={() => onOpenEditTargetMode(status)}
									>
										Edit Target
									</button>

									{#if inspectorMonth && inspectorMonth.slice(0, 7) === currentMonthStr.slice(0, 7)}
										<div class="goal-snooze">
											<button
												class="ynab-switch {status.goal_snoozed_at ? 'on' : 'off'} cursor-pointer"
												role="checkbox"
												aria-checked={!!status.goal_snoozed_at}
												type="button"
												onclick={onToggleSnooze}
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
						aria-controls="controls-auto-assign"
					>
						<span class="flex items-center">
							<svg class="ynab-new-icon mr-1.5 align-middle" width="16" height="16">
								<use href="#icon_sprite_lightning"></use>
							</svg>
							<span class="align-middle">Auto-Assign</span>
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
				<div transition:slide={{ duration: 150 }} class="card-body" id="controls-auto-assign">
					<div class="inspector-quick-budget">
						{#if autoAssignOptionTotals.underfunded > 0}
							<div class="mb-3.5">
								<button
									class="budget-inspector-button underfunded"
									type="button"
									onclick={() => onRunAutoAssign('underfunded')}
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
												? 'Assign remaining Ready to Assign to this category.'
												: 'Deduct negative Ready to Assign from this category (clamped to 0).'}
											type="button"
											onclick={() => onRunAutoAssign('rta_remaining')}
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
												? 'Assign remaining Rollover RTA to this category.'
												: 'Deduct negative Rollover RTA from this category (clamped to 0).'}
											type="button"
											onclick={() => onRunAutoAssign('rollover_rta_remaining')}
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
									onclick={() => onRunAutoAssign('assigned_last')}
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
									onclick={() => onRunAutoAssign('spent_last')}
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
									title="Feeling average? Fund all of your categories with your historical average assigned."
									type="button"
									onclick={() => onRunAutoAssign('avg_assigned')}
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
									title="Assign your historical average spent. Though you're above average in my book."
									type="button"
									onclick={() => onRunAutoAssign('avg_spent')}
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
									onclick={() => onRunAutoAssign('reset_available')}
									disabled={isAssigningInProgress}
								>
									<div>Reset Available Amount</div>
									<div>
										<strong
											class="user-data"
											title={formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}
											><span class="user-data currency zero tabular-nums"
												>{formatCurrencyWithSymbol(
													autoAssignOptionTotals.reset_available || 0
												)}</span
											></strong
										>
									</div>
								</button>
								<button
									class="budget-inspector-button reset-assigned-amount"
									title="Reset all assigned amounts for this month, in case you want a do-over."
									type="button"
									onclick={() => onRunAutoAssign('reset_assigned')}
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
										title="Reduce overassigned categories."
										type="button"
										onclick={() => onRunAutoAssign('reduce_overfunding')}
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

		<!-- Category Notes Section -->
		<section class="card">
			<div
				class="inspector-notes {isEditingNote || isMouseOverNotesCard ? 'is-editing' : ''}"
				role="presentation"
				onmousedown={(e) => e.stopPropagation()}
				onmouseup={(e) => e.stopPropagation()}
				onclick={(e) => e.stopPropagation()}
				onkeydown={(e) => e.stopPropagation()}
				onmouseenter={() => (isMouseOverNotesCard = true)}
				onmouseleave={() => (isMouseOverNotesCard = false)}
			>
				<h2>Notes</h2>
				<p class="inspector-category-note user-data">
					<textarea
						bind:value={editingNoteValue}
						use:autoResize={{
							value: editingNoteValue,
							isEditing: isEditingNote
						}}
						readonly={!isEditingNote}
						class={isEditingNote ? 'is-editing' : ''}
						onfocus={() => {
							if (!isEditingNote) {
								editingNoteValue = parseCategoryNote(status.category.note).userNote;
								isEditingNote = true;
							}
						}}
						onmousedown={(e) => {
							if (!isEditingNote) {
								editingNoteValue = parseCategoryNote(status.category.note).userNote;
								isEditingNote = true;
							} else {
								e.stopPropagation();
							}
						}}
						onmouseup={(e) => {
							if (isEditingNote) e.stopPropagation();
						}}
						onclick={(e) => {
							if (isEditingNote) e.stopPropagation();
						}}
						onkeydown={(e) => {
							if (e.key === 'Enter' && !e.shiftKey) {
								e.preventDefault();
								onSaveCategoryNote();
								isEditingNote = false;
							} else if (e.key === 'Escape') {
								editingNoteValue = parseCategoryNote(status.category.note).userNote;
								isEditingNote = false;
								e.currentTarget.blur();
							}
						}}
						placeholder="Click to enter a note..."
					></textarea>
				</p>
			</div>
		</section>
	</div>
{/if}
