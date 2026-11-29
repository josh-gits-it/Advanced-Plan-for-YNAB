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
<div class="flex flex-col space-y-1 border-b border-[var(--ynab-border-default)] pb-3">
	<div class="flex items-center justify-between">
		<div class="text-[10px] font-bold text-[var(--ynab-color-accent)]">
			Category Group Inspector
		</div>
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
	<div class="flex items-center justify-between">
		<div
			class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 items-center space-x-1.5"
		>
			<div class="user-entered-text min-w-0 flex-1">
				<h4
					class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-[var(--ynab-color-text-primary)]"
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
				</h4>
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
	</div>
</div>

<!-- Target Section (Mirrors single category) -->
<div
	class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-3.5 font-sans"
>
	<button
		type="button"
		onclick={() => (isTargetSectionOpen = !isTargetSectionOpen)}
		aria-expanded={isTargetSectionOpen}
		class="flex w-full cursor-pointer items-center justify-between rounded px-0.5 text-left transition duration-150 focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
	>
		<div
			class="flex items-center space-x-1.5 text-xs font-bold text-[var(--ynab-color-text-primary)]"
		>
			<Target class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]" />
			<span>Target Status</span>
		</div>
		{#if isTargetSectionOpen}
			<ChevronDown class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]" />
		{:else}
			<ChevronRight class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]" />
		{/if}
	</button>

	{#if isTargetSectionOpen}
		<div transition:slide={{ duration: 150 }} class="flex flex-col pt-0.5">
			{#if !groupSettings.groupTargetType && !editingGroupTarget}
				<div class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center">
					<div class="space-y-1">
						<h5 class="text-xs font-bold text-[var(--ynab-color-text-primary)]">No Group Target</h5>
						<p
							class="text-[11px] leading-normal font-medium text-[var(--ynab-color-text-secondary)]"
						>
							Set a target to manage this entire group's funding goals together.
						</p>
					</div>
					<button
						type="button"
						onclick={() => (editingGroupTarget = true)}
						class="cursor-pointer rounded-lg border border-[color-mix(in_srgb,var(--ynab-color-accent)_35%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-accent)_10%,transparent)] px-3 py-1.5 text-[10.5px] font-bold text-[var(--ynab-color-accent)] transition hover:bg-[color-mix(in_srgb,var(--ynab-color-accent)_20%,transparent)]"
					>
						+ Set a Group Target
					</button>
				</div>
			{:else if editingGroupTarget}
				<!-- target input form -->
				<div class="flex flex-col space-y-3 pt-2">
					<div>
						<label
							for="groupTargetType"
							class="mb-1 block text-[10px] font-bold text-[var(--ynab-color-text-secondary)]"
							>Target Type</label
						>
						<select
							id="groupTargetType"
							bind:value={groupTargetTypeInput}
							disabled={isSavingTarget}
							class="w-full rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-1.5 text-xs text-[var(--ynab-color-text-primary)] outline-none focus:border-[var(--ynab-color-accent)] focus:ring-1 focus:ring-[color-mix(in_srgb,var(--ynab-color-accent)_40%,transparent)] disabled:opacity-60"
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
							<label
								for="groupTargetAmount"
								class="mb-1 block text-[10px] font-bold text-[var(--ynab-color-text-secondary)]"
								>Amount</label
							>
							<input
								id="groupTargetAmount"
								type="text"
								inputmode="decimal"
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
														: evaluateMathExpression(String(groupTargetAmountInput ?? '')) || 0
											});
											await new Promise((resolve) => setTimeout(resolve, 150));
											editingGroupTarget = false;
										} finally {
											isSavingTarget = false;
										}
									}
								}}
								class="w-full rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-1.5 text-xs text-[var(--ynab-color-text-primary)] tabular-nums outline-none focus:border-[var(--ynab-color-accent)] focus:ring-1 focus:ring-[color-mix(in_srgb,var(--ynab-color-accent)_40%,transparent)] disabled:opacity-60"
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
												: evaluateMathExpression(String(groupTargetAmountInput ?? '')) || 0
									});
									await new Promise((resolve) => setTimeout(resolve, 150));
									editingGroupTarget = false;
								} finally {
									isSavingTarget = false;
								}
							}}
							disabled={isSavingTarget}
							class="flex cursor-pointer items-center space-x-1.5 rounded-lg bg-[var(--ynab-color-accent)] px-4 py-1.5 text-[11px] font-bold tracking-wide text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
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
							class="cursor-pointer rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-4 py-1.5 text-[11px] font-bold tracking-wide text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:opacity-50"
						>
							Cancel
						</button>
					</div>
				</div>
			{:else}
				<div class="flex flex-col space-y-3 pt-2">
					<!-- Simplified Target Info for now -->
					<div
						class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2"
					>
						<span class="text-xs font-semibold text-[var(--ynab-color-text-secondary)]"
							>{groupSettings.groupTargetType}</span
						>
						<span class="font-mono text-xs font-bold text-[var(--ynab-color-accent)] tabular-nums"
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
						class="w-full cursor-pointer rounded border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-1.5 text-[10px] font-bold tracking-wide text-[var(--ynab-color-text-primary)] transition hover:border-[var(--ynab-color-accent)] hover:text-[var(--ynab-color-accent)]"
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
	class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-3.5 font-sans"
>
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
				<span>Auto-Assign</span>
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
			{#if !isCalculatingTotals && autoAssignOptionTotals.underfunded > 0}
				<div class="flex flex-col">
					<button
						type="button"
						onclick={() => onRunGroupAutoAssign('underfunded')}
						disabled={isAssigningInProgress}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[color-mix(in_srgb,var(--ynab-color-accent)_40%,transparent)] bg-[var(--ynab-color-accent)] px-3.5 py-2.5 text-[11px] font-black tracking-wider text-white uppercase shadow-sm transition duration-150 hover:scale-[1.01] hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Underfunded</span>
						<span class="rounded-md bg-white/15 px-2 py-0.5 font-mono text-white tabular-nums"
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
						class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>{opt.label}</span>
						<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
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
						class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[color-mix(in_srgb,var(--ynab-color-positive)_35%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-positive)_12%,transparent)] px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-[var(--ynab-color-positive)] uppercase shadow-sm transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-positive)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--ynab-color-positive)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span>Reduce Overfunding</span>
						<span
							class="rounded-md bg-[color-mix(in_srgb,var(--ynab-color-positive)_15%,transparent)] px-2 py-0.5 font-mono text-[var(--ynab-color-positive)] tabular-nums"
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
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Available Amount</span>
					<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
						>{isCalculatingTotals
							? '...'
							: formatCurrencyWithSymbol(autoAssignOptionTotals.reset_available || 0)}</span
					>
				</button>
				<button
					type="button"
					onclick={() => onRunGroupAutoAssign('reset_assigned')}
					disabled={isAssigningInProgress}
					class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-3 py-2 text-left text-[11px] font-bold text-[var(--ynab-color-text-secondary)] transition duration-150 hover:border-[color-mix(in_srgb,var(--ynab-color-accent)_45%,var(--ynab-border-default))] hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span>Reset Assigned Amount</span>
					<span class="font-mono text-[var(--ynab-color-text-primary)] tabular-nums"
						>{formatCurrencyWithSymbol(0)}</span
					>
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
			class="w-full resize-none rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] px-3 py-2 font-sans text-xs leading-relaxed font-medium text-[var(--ynab-color-text-primary)] transition outline-none placeholder:text-[var(--ynab-color-text-secondary)] focus:border-[var(--ynab-color-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--ynab-color-accent)_15%,transparent)]"
		></textarea>
	</div>

	<div
		class="flex items-center justify-end px-0.5 pt-1 text-[10px] font-semibold text-[var(--ynab-color-text-secondary)]"
	>
		<button
			type="button"
			onclick={() => onSaveGroupSettings(inspectorGroupId, { note: groupNoteText })}
			class="cursor-pointer rounded border border-[color-mix(in_srgb,var(--ynab-color-accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-accent)_10%,transparent)] px-2.5 py-1 font-bold text-[var(--ynab-color-accent)] transition select-none hover:bg-[color-mix(in_srgb,var(--ynab-color-accent)_22%,transparent)] active:scale-95"
		>
			Save Note
		</button>
	</div>
</InspectorCard>
