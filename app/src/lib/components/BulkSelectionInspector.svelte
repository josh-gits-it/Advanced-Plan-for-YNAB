<script lang="ts">
	import { slide } from 'svelte/transition';
	import { RefreshCw, X } from '@lucide/svelte';
	import { formatCurrencyWithSymbol, formatMonthHeader } from '$lib/utils';
	import { settingsService } from '$lib/services/settingsService.svelte';

	interface Props {
		selectedCount: number;
		inspectorMonth: string | null;
		isAutoAssignSectionOpen?: boolean;
		isAssigningInProgress: boolean;
		autoAssignOptionTotals: Record<string, number>;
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
		onCancelSelection: () => void;
	}

	let {
		selectedCount,
		inspectorMonth,
		isAutoAssignSectionOpen = $bindable(true),
		isAssigningInProgress,
		autoAssignOptionTotals,
		onRunAutoAssign,
		onCancelSelection
	}: Props = $props();

	const showRtaRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only') &&
			Math.abs(autoAssignOptionTotals.rta_remaining || 0) > 0.005
	);
	const showRolloverRemaining = $derived(
		(settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only') &&
			Math.abs(autoAssignOptionTotals.rollover_rta_remaining || 0) > 0.005
	);
</script>

<!-- State B: Bulk Selection (Multiple Categories Selected) -->
<div class="budget-breakdown">
	<div class="budget-inspector-category-header">
		<div class="budget-inspector-category flex w-full items-center justify-between">
			<div
				class="inspector-category-name user-data mr-1.5 flex min-w-0 flex-1 items-center space-x-1.5"
			>
				<div class="user-entered-text min-w-0 flex-1">
					<h1
						class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-[var(--labelHeading,var(--ynab-color-text-primary))]"
					>
						{selectedCount} Categories Selected
					</h1>
					<div
						class="mt-0.5 text-[10.5px] leading-tight font-medium text-[var(--ynab-color-text-secondary)]"
					>
						Bulk Selection{inspectorMonth ? ` · ${formatMonthHeader(inspectorMonth)}` : ''}
					</div>
				</div>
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
					aria-controls="controls-bulk-auto-assign"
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
			<div transition:slide={{ duration: 150 }} class="card-body" id="controls-bulk-auto-assign">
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
											? 'Assign remaining Ready to Assign across selected categories.'
											: 'Deduct negative Ready to Assign from selected categories (clamped to 0).'}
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
											? 'Assign remaining Rollover RTA across selected categories.'
											: 'Deduct negative Rollover RTA from selected categories (clamped to 0).'}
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
								title="Fund selected categories with their historical average assigned."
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
								title="Assign historical average spent across selected categories."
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
											>{formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}</span
										></strong
									>
								</div>
							</button>
							<button
								class="budget-inspector-button reset-assigned-amount"
								title="Reset all assigned amounts for the selected categories this month, in case you want a do-over."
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
									title="Reduce overassigned funding for selected categories."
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

				<button
					type="button"
					onclick={onCancelSelection}
					disabled={isAssigningInProgress}
					class="ynab-button secondary mt-3 w-full cursor-pointer"
				>
					Cancel Selection
				</button>
			</div>
		{/if}
	</section>

	<!-- Bulk Operation Guide Card -->
	<section class="card">
		<div class="card-roll-up">
			<h2>Bulk Operation Guide</h2>
		</div>
		<div
			class="card-body space-y-2 text-[11px] leading-relaxed text-[var(--ynab-color-text-secondary)]"
		>
			<p>
				Applying auto-assign will recalculate targets or averages for all {selectedCount} selected categories{inspectorMonth
					? ` in ${formatMonthHeader(inspectorMonth)}`
					: ''} at once.
			</p>
			<hr />
			<ul class="space-y-1">
				<li>
					<strong class="text-[var(--ynab-color-text-primary)]">Underfunded</strong> refuels active targets
					to match goals.
				</li>
				<li>
					<strong class="text-[var(--ynab-color-text-primary)]">Assigned Last</strong> replicates the
					exact values from last month.
				</li>
				<li>
					<strong class="text-[var(--ynab-color-text-primary)]">Spent Last</strong> offsets average spending
					to mirror last month's actual activity.
				</li>
			</ul>
		</div>
	</section>
</div>
