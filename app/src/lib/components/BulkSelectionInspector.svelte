<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ChevronDown, ChevronRight, RefreshCw, Sparkles, X } from '@lucide/svelte';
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
<div class="flex flex-col space-y-1 border-b border-[var(--ynab-border-default)] pb-3">
	<div class="flex items-center justify-between">
		<div class="text-[10px] font-bold text-[var(--ynab-color-accent)]">Bulk Inspector</div>
		<button
			type="button"
			onclick={(e) => {
				e.stopPropagation();
				onCancelSelection();
			}}
			class="cursor-pointer rounded-lg border border-[var(--ynab-border-default)] p-1 text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
			title="Collapse Inspector"
			aria-label="Collapse Inspector"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
	<h4 class="text-sm font-black text-[var(--ynab-color-text-primary)]">
		{selectedCount} Categories Selected
	</h4>
</div>

<div
	class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-3.5 font-sans"
>
	<!-- Header (clickable) -->
	<button
		type="button"
		onclick={() => (isAutoAssignSectionOpen = !isAutoAssignSectionOpen)}
		aria-expanded={isAutoAssignSectionOpen}
		class="flex w-full cursor-pointer items-center justify-between rounded px-0.5 text-left transition duration-150 focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
	>
		<div
			class="flex items-center space-x-1.5 text-[9.5px] font-black tracking-widest text-[var(--ynab-color-accent)] uppercase"
		>
			{#if isAssigningInProgress}
				<RefreshCw class="h-3.5 w-3.5 animate-spin text-[var(--ynab-color-accent)]" />
				<span>Assigning...</span>
			{:else}
				<Sparkles class="h-3.5 w-3.5 animate-pulse text-[var(--ynab-color-accent)]" />
				<span>Bulk Auto-Assign</span>
			{/if}
		</div>
		{#if isAutoAssignSectionOpen}
			<ChevronDown class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]" />
		{:else}
			<ChevronRight class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]" />
		{/if}
	</button>

	{#if isAutoAssignSectionOpen}
		<div transition:slide={{ duration: 150 }} class="flex flex-col space-y-3.5 pt-0.5">
			<!-- Group 1: Underfunded -->
			{#if autoAssignOptionTotals.underfunded > 0}
				<div class="flex flex-col">
					<button
						type="button"
						onclick={() => onRunAutoAssign('underfunded')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[color-mix(in_srgb,var(--ynab-color-accent)_40%,transparent)] bg-[var(--ynab-color-accent)] px-3.5 py-2.5 text-[11px] font-black tracking-wider text-[var(--buttonPrimaryLabel,var(--ynab-color-surface))] uppercase shadow-sm transition duration-150 hover:scale-[1.01] hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Underfunded</span>
						<span
							class="rounded-md bg-[color-mix(in_srgb,currentColor_15%,transparent)] px-2 py-0.5 font-mono text-[var(--buttonPrimaryLabel,var(--ynab-color-surface))] tabular-nums"
							>{formatCurrencyWithSymbol(autoAssignOptionTotals.underfunded)}</span
						>
					</button>
				</div>
			{/if}

			{#if showRtaRemaining || showRolloverRemaining}
				<div class="flex flex-col space-y-1.5">
					{#if showRtaRemaining}
						{@const rtaVal = autoAssignOptionTotals.rta_remaining || 0}
						<button
							type="button"
							title={rtaVal > 0
								? 'Assign remaining Ready to Assign across selected categories.'
								: 'Deduct negative Ready to Assign from selected categories (clamped to 0).'}
							onclick={() => onRunAutoAssign('rta_remaining')}
							disabled={isAssigningInProgress}
							class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span>Ready to Assign</span>
							<span
								class="font-mono tabular-nums"
								style="color: {rtaVal > 0
									? 'var(--ynab-color-positive)'
									: 'var(--ynab-color-negative)'};">{formatCurrencyWithSymbol(rtaVal)}</span
							>
						</button>
					{/if}
					{#if showRolloverRemaining}
						{@const rolloverVal = autoAssignOptionTotals.rollover_rta_remaining || 0}
						<button
							type="button"
							title={rolloverVal > 0
								? 'Assign remaining Rollover RTA across selected categories.'
								: 'Deduct negative Rollover RTA from selected categories (clamped to 0).'}
							onclick={() => onRunAutoAssign('rollover_rta_remaining')}
							disabled={isAssigningInProgress}
							class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span>Rollover RTA</span>
							<span
								class="font-mono tabular-nums"
								style="color: {rolloverVal > 0
									? 'var(--ynab-color-positive)'
									: 'var(--ynab-color-negative)'};">{formatCurrencyWithSymbol(rolloverVal)}</span
							>
						</button>
					{/if}
				</div>
			{/if}

			<!-- Group 2: History Logic -->
			<div class="flex flex-col space-y-1.5">
				{#each [{ id: 'assigned_last' as const, label: 'Assigned Last Month' }, { id: 'spent_last' as const, label: 'Spent Last Month' }, { id: 'avg_assigned' as const, label: 'Average Assigned' }, { id: 'avg_spent' as const, label: 'Average Spent' }] as opt (opt.id)}
					<button
						type="button"
						onclick={() => onRunAutoAssign(opt.id)}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>{opt.label}</span>
						<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
							>{formatCurrencyWithSymbol(autoAssignOptionTotals[opt.id] || 0)}</span
						>
					</button>
				{/each}
			</div>

			<!-- Group 3: Resets -->
			<div class="flex flex-col space-y-1.5">
				{#if autoAssignOptionTotals.reduce_overfunding > 0}
					<button
						type="button"
						onclick={() => onRunAutoAssign('reduce_overfunding')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[color-mix(in_srgb,var(--ynab-color-positive)_35%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-positive)_12%,transparent)] px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-[var(--ynab-color-positive)] uppercase shadow-sm transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-positive)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--ynab-color-positive)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Reduce Overfunding</span>
						<span
							class="rounded-md bg-[color-mix(in_srgb,var(--ynab-color-positive)_15%,transparent)] px-2 py-0.5 font-mono text-[var(--ynab-color-positive)] tabular-nums"
							>{formatCurrencyWithSymbol(-(autoAssignOptionTotals.reduce_overfunding || 0))}</span
						>
					</button>
				{/if}
				<button
					type="button"
					onclick={() => onRunAutoAssign('reset_available')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Available Amount</span>
					<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
						>{formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}</span
					>
				</button>
				<button
					type="button"
					onclick={() => onRunAutoAssign('reset_assigned')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Assigned Amount</span>
					<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
						>{formatCurrencyWithSymbol(0)}</span
					>
				</button>
			</div>

			<button
				type="button"
				onclick={onCancelSelection}
				disabled={isAssigningInProgress}
				class="w-full cursor-pointer rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] py-1.5 text-xs font-bold text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
			>
				Cancel Selection
			</button>
		</div>
	{/if}
</div>

<div
	class="space-y-2 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-3.5 text-xs leading-relaxed font-semibold text-[var(--ynab-color-text-secondary)]"
>
	<div
		class="font-sans text-[9.5px] font-bold tracking-wider text-[var(--ynab-color-accent)] uppercase"
	>
		Bulk Operation Guide
	</div>
	<p
		class="font-sans text-[11px] leading-relaxed font-medium text-[var(--ynab-color-text-secondary)]"
	>
		Applying auto-assign will recalculate targets or averages for all {selectedCount}
		selected categories in {formatMonthHeader(inspectorMonth || '')} at once.
	</p>
	<div class="h-[1px] bg-[var(--ynab-border-default)]"></div>
	<p class="text-[10px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]">
		• <strong class="text-[var(--ynab-color-text-primary)]">Underfunded</strong> refuels active
		targets to match goals.<br />
		• <strong class="text-[var(--ynab-color-text-primary)]">Assigned Last</strong> replicates the
		exact values from last month.<br />
		• <strong class="text-[var(--ynab-color-text-primary)]">Spent Last</strong> offsets average spending
		to mirror last month's actual activity.
	</p>
</div>
