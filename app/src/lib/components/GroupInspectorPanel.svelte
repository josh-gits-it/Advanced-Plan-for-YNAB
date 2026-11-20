<script lang="ts">
	import { slide } from 'svelte/transition';
	import {
		ChevronDown,
		ChevronRight,
		FileText,
		RefreshCw,
		Sparkles,
		Target,
		X
	} from '@lucide/svelte';
	import { type Category, type CategoryGroup } from '$lib/db';
	import {
		evaluateMathExpression,
		formatCurrencyWithSymbol,
		getGroupCompanionSettings
	} from '$lib/utils';
	import InspectorCard from '$lib/components/InspectorCard.svelte';

	interface Props {
		inspectorGroupId: string;
		categories: Category[];
		groups: CategoryGroup[];
		isTargetSectionOpen?: boolean;
		editingGroupTarget?: boolean;
		isSavingTarget?: boolean;
		groupTargetTypeInput?: 'TB' | 'TBD' | 'MF' | 'NEED' | 'none';
		groupTargetAmountInput?: string;
		isAutoAssignSectionOpen?: boolean;
		isAssigningInProgress: boolean;
		isCalculatingTotals: boolean;
		autoAssignOptionTotals: Record<string, number>;
		groupNoteText?: string;
		onCancelSelection: () => void;
		onOpenEditCategoryModal: (
			categoryId: string,
			categoryName: string,
			targetElement: HTMLElement | null,
			isGroup: boolean,
			isHidden: boolean
		) => void;
		onSaveGroupSettings: (
			groupId: string,
			updates: {
				note?: string | null;
				targetType?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
				targetAmount?: number | null;
				targetMonth?: string | null;
				targetNeedsWhole?: boolean | null;
			}
		) => Promise<void>;
		onRunGroupAutoAssign: (option: string) => void;
		onGroupNoteKeyDown: (e: KeyboardEvent) => void;
	}

	let {
		inspectorGroupId,
		categories,
		groups,
		isTargetSectionOpen = $bindable(true),
		editingGroupTarget = $bindable(false),
		isSavingTarget = $bindable(false),
		groupTargetTypeInput = $bindable('none'),
		groupTargetAmountInput = $bindable(''),
		isAutoAssignSectionOpen = $bindable(true),
		isAssigningInProgress,
		isCalculatingTotals,
		autoAssignOptionTotals,
		groupNoteText = $bindable(''),
		onCancelSelection,
		onOpenEditCategoryModal,
		onSaveGroupSettings,
		onRunGroupAutoAssign,
		onGroupNoteKeyDown
	}: Props = $props();

	let groupCats = $derived(
		categories.filter((c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted)
	);
	let groupSettings = $derived(getGroupCompanionSettings(groupCats));
	let currentGroup = $derived(groups.find((g) => g.group_id === inspectorGroupId));
</script>

<!-- State C: Group Inspector -->
<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3">
	<div class="flex items-center justify-between">
		<div class="text-[10px] font-bold text-indigo-400">Category Group Inspector</div>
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
	<div class="flex items-center justify-between">
		<div
			class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 cursor-pointer items-center space-x-1.5"
			role="button"
			tabindex="0"
			onclick={(e) => {
				if (currentGroup && currentGroup.group_id !== 'hidden_group_virtual') {
					e.stopPropagation();
					onOpenEditCategoryModal(
						currentGroup.group_id,
						currentGroup.name,
						e.currentTarget,
						true,
						!!currentGroup.hidden
					);
				}
			}}
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					if (currentGroup && currentGroup.group_id !== 'hidden_group_virtual') {
						e.preventDefault();
						e.stopPropagation();
						onOpenEditCategoryModal(
							currentGroup.group_id,
							currentGroup.name,
							e.currentTarget,
							true,
							!!currentGroup.hidden
						);
					}
				}
			}}
		>
			<div class="user-entered-text min-w-0 flex-1">
				<h4
					class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-slate-100"
				>
					{currentGroup?.name || 'Category Group'}
				</h4>
			</div>
			{#if currentGroup && currentGroup.group_id !== 'hidden_group_virtual'}
				<button
					class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--labelSecondary,#a0a0a0)] transition hover:text-[var(--labelPrimary,#222222)]"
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
	</div>
</div>

<!-- Target Section (Mirrors single category) -->
<div
	class="flex flex-col space-y-3 rounded-xl border border-indigo-950/20 bg-indigo-500/[0.02] p-3.5 font-sans"
>
	<button
		type="button"
		onclick={() => (isTargetSectionOpen = !isTargetSectionOpen)}
		class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"
	>
		<div class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]">
			<Target class="h-3.5 w-3.5 text-[var(--labelSecondary,#a0a0a0)]" />
			<span>Target Status</span>
		</div>
		{#if isTargetSectionOpen}
			<ChevronDown class="h-3.5 w-3.5 text-slate-500" />
		{:else}
			<ChevronRight class="h-3.5 w-3.5 text-slate-500" />
		{/if}
	</button>

	{#if isTargetSectionOpen}
		<div transition:slide={{ duration: 150 }} class="flex flex-col pt-0.5">
			{#if !groupSettings.groupTargetType && !editingGroupTarget}
				<div class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center">
					<div class="space-y-1">
						<h5 class="text-xs font-bold text-slate-350">No Group Target</h5>
						<p class="text-[11px] leading-normal font-medium text-slate-500">
							Set a target to manage this entire group's funding goals together.
						</p>
					</div>
					<button
						type="button"
						onclick={() => (editingGroupTarget = true)}
						class="cursor-pointer rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-[10.5px] font-bold text-indigo-400 transition hover:bg-indigo-500/20"
					>
						+ Set a Group Target
					</button>
				</div>
			{:else if editingGroupTarget}
				<!-- target input form -->
				<div class="flex flex-col space-y-3 pt-2">
					<div>
						<label for="groupTargetType" class="mb-1 block text-[10px] font-bold text-slate-400"
							>Target Type</label
						>
						<select
							id="groupTargetType"
							bind:value={groupTargetTypeInput}
							disabled={isSavingTarget}
							class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 disabled:opacity-60"
						>
							<option value="none">No Target</option>
							<option value="NEED">Needed for Spending</option>
							<option value="TB">Target Category Balance</option>
							<option value="TBD">Target Category Balance by Date</option>
							<option value="MF">Monthly Savings Builder</option>
						</select>
					</div>

					{#if groupTargetTypeInput !== 'none'}
						<div>
							<label for="groupTargetAmount" class="mb-1 block text-[10px] font-bold text-slate-400"
								>Amount</label
							>
							<input
								id="groupTargetAmount"
								type="number"
								step="0.01"
								bind:value={groupTargetAmountInput}
								disabled={isSavingTarget}
								onkeydown={async (e) => {
									if (e.key === 'Enter') {
										if (isSavingTarget) return;
										isSavingTarget = true;
										try {
											await onSaveGroupSettings(inspectorGroupId, {
												targetType: groupTargetTypeInput === 'none' ? null : groupTargetTypeInput,
												targetAmount:
													groupTargetTypeInput === 'none'
														? null
														: evaluateMathExpression(groupTargetAmountInput) || 0
											});
											await new Promise((resolve) => setTimeout(resolve, 150));
											editingGroupTarget = false;
										} finally {
											isSavingTarget = false;
										}
									}
								}}
								class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 tabular-nums outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 disabled:opacity-60"
								placeholder="0.00"
							/>
						</div>
					{/if}

					<div class="flex items-center space-x-2 pt-2">
						<button
							type="button"
							onclick={async () => {
								if (isSavingTarget) return;
								isSavingTarget = true;
								try {
									await onSaveGroupSettings(inspectorGroupId, {
										targetType: groupTargetTypeInput === 'none' ? null : groupTargetTypeInput,
										targetAmount:
											groupTargetTypeInput === 'none'
												? null
												: evaluateMathExpression(groupTargetAmountInput) || 0
									});
									await new Promise((resolve) => setTimeout(resolve, 150));
									editingGroupTarget = false;
								} finally {
									isSavingTarget = false;
								}
							}}
							disabled={isSavingTarget}
							class="flex cursor-pointer items-center space-x-1.5 rounded-lg bg-indigo-500 px-4 py-1.5 text-[11px] font-bold tracking-wide text-white shadow-sm transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
						>
							{#if isSavingTarget}
								<div
									class="h-3 w-3 animate-spin rounded-full border border-white border-t-transparent"
								></div>
							{/if}
							<span>Save</span>
						</button>
						<button
							type="button"
							onclick={() => (editingGroupTarget = false)}
							disabled={isSavingTarget}
							class="cursor-pointer rounded-lg bg-slate-800 px-4 py-1.5 text-[11px] font-bold tracking-wide text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
						>
							Cancel
						</button>
					</div>
				</div>
			{:else}
				<div class="flex flex-col space-y-3 pt-2">
					<!-- Simplified Target Info for now -->
					<div
						class="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-900/50 px-3 py-2"
					>
						<span class="text-xs font-semibold text-slate-400">{groupSettings.groupTargetType}</span
						>
						<span class="font-mono text-xs font-bold text-indigo-400 tabular-nums"
							>{formatCurrencyWithSymbol(groupSettings.groupTargetAmount || 0)}</span
						>
					</div>
					<button
						type="button"
						onclick={() => {
							groupTargetTypeInput = groupSettings.groupTargetType || 'none';
							groupTargetAmountInput = groupSettings.groupTargetAmount
								? groupSettings.groupTargetAmount.toString()
								: '';
							editingGroupTarget = true;
						}}
						class="w-full cursor-pointer rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-[10px] font-bold tracking-wide text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-700 hover:text-indigo-300"
					>
						Edit Target
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<!-- Auto-Assign Section -->
<div
	class="flex flex-col space-y-3 rounded-xl border border-indigo-950/20 bg-indigo-500/[0.02] p-3.5 font-sans"
>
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
				<span>Auto-Assign</span>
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
						onclick={() => onRunGroupAutoAssign('underfunded')}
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
				{#each [{ id: 'assigned_last', label: 'Assigned Last Month' }, { id: 'spent_last', label: 'Spent Last Month' }, { id: 'avg_assigned', label: 'Average Assigned' }, { id: 'avg_spent', label: 'Average Spent' }] as opt (opt.id)}
					<button
						type="button"
						onclick={() => onRunGroupAutoAssign(opt.id)}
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
						onclick={() => onRunGroupAutoAssign('reduce_overfunding')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Reduce Overfunding</span>
						<span
							class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300 tabular-nums"
							>{isCalculatingTotals
								? '...'
								: formatCurrencyWithSymbol(
										-Math.abs(autoAssignOptionTotals.reduce_overfunding || 0)
									)}</span
						>
					</button>
				{/if}
				<button
					type="button"
					onclick={() => onRunGroupAutoAssign('reset_available')}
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
					onclick={() => onRunGroupAutoAssign('reset_assigned')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Assigned Amount</span>
					<span class="font-mono text-slate-200 tabular-nums">{formatCurrencyWithSymbol(0)}</span>
				</button>
			</div>
		</div>
	{/if}
</div>

<!-- Group Notes Section -->
<InspectorCard title="Group Notes">
	{#snippet icon()}
		<FileText class="h-3.5 w-3.5" />
	{/snippet}

	<div class="relative">
		<textarea
			bind:value={groupNoteText}
			onkeydown={onGroupNoteKeyDown}
			placeholder="Add a group note... (Press Enter to save, Shift+Enter for new line)"
			rows="6"
			class="w-full resize-none rounded-lg border border-slate-850 bg-slate-950/70 px-3 py-2 font-sans text-xs leading-relaxed font-medium text-slate-200 placeholder-slate-600 transition outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/10"
		></textarea>
	</div>

	<div class="flex items-center justify-end px-0.5 pt-1 text-[10px] font-semibold text-slate-500">
		<button
			type="button"
			onclick={() => onSaveGroupSettings(inspectorGroupId, { note: groupNoteText })}
			class="cursor-pointer rounded border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-1 font-bold text-indigo-400 transition select-none hover:bg-indigo-500/25 hover:text-indigo-300 active:scale-95"
		>
			Save Note
		</button>
	</div>
</InspectorCard>
