<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ChevronDown, ChevronRight, RefreshCw, Sparkles, X } from '@lucide/svelte';
	import { formatCurrencyWithSymbol, formatMonthHeader } from '$lib/utils';

	interface Props {
		selectedCount: number;
		inspectorMonth: string | null;
		isAutoAssignSectionOpen?: boolean;
		isAssigningInProgress: boolean;
		isCalculatingTotals: boolean;
		autoAssignOptionTotals: Record<string, number>;
		onRunAutoAssign: (
			option:
				| 'underfunded'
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
		isCalculatingTotals,
		autoAssignOptionTotals,
		onRunAutoAssign,
		onCancelSelection
	}: Props = $props();
</script>

<!-- State B: Bulk Selection (Multiple Categories Selected) -->
<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3">
	<div class="flex items-center justify-between">
		<div class="text-[10px] font-bold text-indigo-400">Bulk Inspector</div>
		<button
			type="button"
			onclick={(e) => {
				e.stopPropagation();
				onCancelSelection();
			}}
			class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-850 hover:text-slate-200"
			title="Collapse Inspector"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
	<h4 class="text-sm font-black text-slate-100">
		{selectedCount} Categories Selected
	</h4>
</div>

<div
	class="flex flex-col space-y-3 rounded-xl border border-indigo-950/20 bg-indigo-500/[0.02] p-3.5 font-sans"
>
	<!-- Header (clickable) -->
	<button
		type="button"
		onclick={() => (isAutoAssignSectionOpen = !isAutoAssignSectionOpen)}
		class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"
	>
		<div
			class="flex items-center space-x-1.5 text-[9.5px] font-black tracking-widest text-indigo-400/90 uppercase"
		>
			{#if isAssigningInProgress}
				<RefreshCw class="h-3.5 w-3.5 animate-spin text-indigo-400" />
				<span>Assigning...</span>
			{:else}
				<Sparkles class="h-3.5 w-3.5 animate-pulse text-indigo-400" />
				<span>Bulk Auto-Assign</span>
			{/if}
		</div>
		{#if isAutoAssignSectionOpen}
			<ChevronDown class="h-3.5 w-3.5 text-slate-500" />
		{:else}
			<ChevronRight class="h-3.5 w-3.5 text-slate-500" />
		{/if}
	</button>

	{#if isAutoAssignSectionOpen}
		<div transition:slide={{ duration: 150 }} class="flex flex-col space-y-3.5 pt-0.5">
			<!-- Group 1: Underfunded -->
			{#if !isCalculatingTotals && autoAssignOptionTotals.underfunded > 0}
				<div class="flex flex-col">
					<button
						type="button"
						onclick={() => onRunAutoAssign('underfunded')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-indigo-500/35 bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 py-2.5 text-[11px] font-black tracking-wider text-slate-100 uppercase shadow-md shadow-indigo-950/35 transition duration-150 hover:scale-[1.01] hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Underfunded</span>
						<span class="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-100 tabular-nums"
							>{formatCurrencyWithSymbol(autoAssignOptionTotals.underfunded)}</span
						>
					</button>
				</div>
			{/if}

			<!-- Group 2: History Logic -->
			<div class="flex flex-col space-y-1.5">
				{#each [{ id: 'assigned_last' as const, label: 'Assigned Last Month' }, { id: 'spent_last' as const, label: 'Spent Last Month' }, { id: 'avg_assigned' as const, label: 'Average Assigned' }, { id: 'avg_spent' as const, label: 'Average Spent' }] as opt (opt.id)}
					<button
						type="button"
						onclick={() => onRunAutoAssign(opt.id)}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>{opt.label}</span>
						<span class="font-mono text-slate-200 tabular-nums"
							>{isCalculatingTotals
								? '...'
								: formatCurrencyWithSymbol(autoAssignOptionTotals[opt.id] || 0)}</span
						>
					</button>
				{/each}
			</div>

			<!-- Group 3: Resets -->
			<div class="flex flex-col space-y-1.5">
				{#if !isCalculatingTotals && autoAssignOptionTotals.reduce_overfunding > 0}
					<button
						type="button"
						onclick={() => onRunAutoAssign('reduce_overfunding')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Reduce Overfunding</span>
						<span
							class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300 tabular-nums"
							>{isCalculatingTotals
								? '...'
								: formatCurrencyWithSymbol(-(autoAssignOptionTotals.reduce_overfunding || 0))}</span
						>
					</button>
				{/if}
				<button
					type="button"
					onclick={() => onRunAutoAssign('reset_available')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Available Amount</span>
					<span class="font-mono text-slate-200 tabular-nums"
						>{isCalculatingTotals
							? '...'
							: formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}</span
					>
				</button>
				<button
					type="button"
					onclick={() => onRunAutoAssign('reset_assigned')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Assigned Amount</span>
					<span class="font-mono text-slate-200 tabular-nums">{formatCurrencyWithSymbol(0)}</span>
				</button>
			</div>

			<button
				type="button"
				onclick={onCancelSelection}
				disabled={isAssigningInProgress}
				class="w-full cursor-pointer rounded-lg border border-slate-800 bg-slate-900/55 py-1.5 text-xs font-bold text-slate-400 transition hover:bg-slate-850 hover:text-slate-200"
			>
				Cancel Selection
			</button>
		</div>
	{/if}
</div>

<div
	class="space-y-2 rounded-lg border border-slate-850 bg-slate-950/20 p-3.5 text-xs leading-relaxed font-semibold text-slate-400"
>
	<div class="font-sans text-[9.5px] font-bold tracking-wider text-indigo-400 uppercase">
		Bulk Operation Guide
	</div>
	<p class="font-sans text-[11px] leading-relaxed font-medium text-slate-400/90">
		Applying auto-assign will recalculate targets or averages for all {selectedCount}
		selected categories in {formatMonthHeader(inspectorMonth || '')} at once.
	</p>
	<div class="h-[1px] bg-slate-850"></div>
	<p class="text-[10px] leading-normal font-medium text-slate-500">
		• <strong>Underfunded</strong> refuels active targets to match goals.<br />
		• <strong>Assigned Last</strong> replicates the exact values from last month.<br />
		• <strong>Spent Last</strong> offsets average spending to mirror last month's actual activity.
	</p>
</div>
