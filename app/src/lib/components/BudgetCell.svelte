<script lang="ts">
	import { formatCurrencyWithSymbol, evaluateMathExpression } from '$lib/utils';
	import { Lock } from '@lucide/svelte';

	interface Props {
		// Data
		categoryId: string;
		month: string;
		budgeted: number;
		qStatus: 'pending' | 'syncing' | 'failed' | null;
		disabled?: boolean;

		// Class styling contexts
		bgClass: string;
		hoverClass: string;

		// Selection states
		selectedMonth: string | null;
		selectedCategoryIds: Set<string>;
		isCurrentlyChecked: boolean;

		// Global input editing state references
		activeEditingCell: { categoryId: string; month: string } | null;
		currentExpression: string;
		isMathModeActive: boolean;
		liveCalculationResult: number | null;
		liveCalculationError: boolean;

		// Event actions
		onSelectCellRowClick: (e: MouseEvent) => void;
		onSelectCell: (checked: boolean) => void;
		onFocus: (e: FocusEvent) => void;
		onInput: (val: string) => void;
		onBlur: (e: FocusEvent) => void;
		onKeyDown: (e: KeyboardEvent) => void;
		children?: import('svelte').Snippet;
	}

	let {
		categoryId,
		month,
		budgeted,
		qStatus: _qStatus,
		disabled = false,
		bgClass,
		hoverClass,
		selectedMonth,
		selectedCategoryIds,
		isCurrentlyChecked,

		activeEditingCell = $bindable(),
		currentExpression = $bindable(),
		isMathModeActive = $bindable(),
		liveCalculationResult = $bindable(),
		liveCalculationError: _liveCalculationError,

		onSelectCellRowClick,
		onSelectCell,
		onFocus,
		onInput,
		onBlur,
		onKeyDown,
		children
	}: Props = $props();

	// Optimistic UI value tracking to prevent reverting/flickering during database write latency
	let optimisticValue: string | null = $state(null);
	let lastBudgeted: number = $state(untrackBudgeted());
	let isCancelling = false;

	function untrackBudgeted(): number {
		return budgeted;
	}

	// Computed cell selectors
	let inputElement: HTMLInputElement;
	let isEditingThis = $derived(
		activeEditingCell?.categoryId === categoryId && activeEditingCell?.month === month
	);
	let isSelected = $derived(selectedMonth === month && selectedCategoryIds.has(categoryId));
	let displayVal = $derived(
		optimisticValue !== null ? (evaluateMathExpression(optimisticValue) ?? 0) : budgeted
	);
	let calcVal = $derived(
		liveCalculationResult !== null
			? liveCalculationResult
			: (evaluateMathExpression(currentExpression) ?? budgeted)
	);

	$effect(() => {
		if (budgeted !== lastBudgeted) {
			optimisticValue = null;
			lastBudgeted = budgeted;
		} else if (
			optimisticValue !== null &&
			Math.abs((evaluateMathExpression(optimisticValue) ?? 0) - budgeted) < 0.005
		) {
			optimisticValue = null;
		}
	});
</script>

<td
	class="group/cell relative px-1.5 py-1.5 align-middle {isSelected
		? 'bg-indigo-500/[0.04]'
		: bgClass} {hoverClass} border-standard-b cursor-pointer transition-colors duration-200 ease-out has-[.group\/tbar:hover]:z-50"
	onclick={onSelectCellRowClick}
>
	<div class="flex w-full min-w-[110px] items-center">
		<div class="budget-table-cell-checkbox mr-1.5 flex-shrink-0">
			{#if disabled}
				<div class="flex h-[13px] w-[13px] items-center justify-center">
					<Lock
						class="h-3 w-3 text-[color:var(--labelTertiary)]"
						title="This category is managed at the group level."
					/>
				</div>
			{:else}
				<button
					class="ynab-checkbox ynab-checkbox-button"
					role="checkbox"
					aria-checked={isCurrentlyChecked}
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						onSelectCell(!isCurrentlyChecked);
					}}
					title="Select category"
				>
					<svg
						class="ynab-new-icon ynab-checkbox-button-square {isCurrentlyChecked
							? 'is-checked'
							: ''}"
						width="13"
						height="13"
					>
						<use href="#icon_sprite_check"></use>
					</svg>
				</button>
			{/if}
		</div>

		<div class="budget-table-cell-budgeted flex-1">
			<div class="ynab-new-currency-input w-full {disabled ? 'is-disabled' : ''}">
				<div
					class="input-wrapper relative w-full rounded border border-transparent hover:border-[color:var(--inputBorderActive)]"
				>
					<input
						bind:this={inputElement}
						type="text"
						placeholder="0.00"
						value={isEditingThis
							? currentExpression
							: optimisticValue !== null
								? optimisticValue
								: budgeted.toString()}
						data-category-id={categoryId}
						data-month={month}
						{disabled}
						onfocus={onFocus}
						oninput={(e) => {
							let val = e.currentTarget.value.replace(/[^0-9.,'+\-*/() ]/g, '');
							onInput(val);
							e.currentTarget.value = val;
						}}
						onblur={(e) => {
							if (isCancelling) {
								optimisticValue = null;
								e.currentTarget.value = budgeted.toFixed(2);
								if (
									activeEditingCell?.categoryId === categoryId &&
									activeEditingCell?.month === month
								) {
									activeEditingCell = null;
								}
								isCancelling = false;
								return;
							}
							const val = e.currentTarget.value.replace(/[^0-9.,'+\-*/() ]/g, '').trim();
							if (val === '') {
								const formatted = '0.00';
								optimisticValue = Math.abs(budgeted) < 0.005 ? null : formatted;
								e.currentTarget.value = formatted;
								onBlur(e);
								return;
							}
							const calculated = evaluateMathExpression(val);
							if (calculated !== null && !isNaN(calculated) && isFinite(calculated)) {
								const rounded = Math.round((calculated + Number.EPSILON) * 100) / 100;
								const formatted = rounded.toFixed(2);
								optimisticValue = Math.abs(rounded - budgeted) < 0.005 ? null : formatted;
								e.currentTarget.value = formatted;
							} else {
								optimisticValue = null;
								e.currentTarget.value = budgeted.toFixed(2);
							}
							onBlur(e);
						}}
						onkeydown={(e) => {
							if (e.key === 'Escape') {
								isCancelling = true;
								optimisticValue = null;
							}
							onKeyDown(e);
						}}
						class="ember-text-field ember-view h-full w-full {isEditingThis ? 'is-editing' : ''}"
						title={disabled ? 'This category is managed at the group level.' : undefined}
						style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {!isEditingThis
							? 'opacity: 0; display: block;'
							: 'opacity: 1; display: block;'}"
					/>
					<button
						style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {isEditingThis
							? 'display: none !important; pointer-events: none !important;'
							: 'pointer-events: none;'}"
						class="ynab-multimonth-display-val user-data currency tabular-nums {(optimisticValue !==
						null
							? (evaluateMathExpression(optimisticValue) ?? 0)
							: budgeted) === 0
							? 'zero'
							: (optimisticValue !== null
										? (evaluateMathExpression(optimisticValue) ?? 0)
										: budgeted) < 0
								? 'negative'
								: ''} absolute inset-0 h-full w-full border-none bg-transparent select-none"
						type="button"
						tabindex="-1"
					>
						{formatCurrencyWithSymbol(displayVal)}
					</button>
				</div>

				<!-- Interactive Popup Calculator -->
				{#if isMathModeActive && isEditingThis}
					<div
						class="animate-in fade-in slide-in-from-bottom-2 pointer-events-auto absolute bottom-full left-1/2 z-30 mb-3.5 flex w-64 -translate-x-1/2 flex-col space-y-2 rounded-xl p-4 font-sans shadow-[0_10px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)] transition-all duration-150 select-none"
						style="background-color: var(--backgroundPrimary, #ffffff); border: 1px solid var(--ynab-separator-standard, #e2e8f0); color: var(--labelPrimary, #0f172a);"
					>
						<!-- Title Row -->
						<div class="flex items-center justify-between">
							<span
								class="text-[9px] font-extrabold tracking-wider uppercase"
								style="color: var(--labelTertiary, #94a3b8);"
							>
								Calculator
							</span>
						</div>

						<!-- Expression View -->
						<div
							class="max-w-full truncate py-0.5 text-left font-mono text-xs"
							style="color: var(--labelSecondary, #475569);"
						>
							{currentExpression || '0'}
						</div>

						<!-- Result Row -->
						<div
							class="flex items-center justify-between pt-2"
							style="border-top: 1px solid var(--ynab-separator-standard, #e2e8f0);"
						>
							<span class="text-xs font-semibold" style="color: var(--labelTertiary, #94a3b8);"
								>=</span
							>
							<span
								class="font-mono text-sm font-bold"
								style="color: var(--labelPrimary, #0f172a);"
							>
								{formatCurrencyWithSymbol(calcVal)}
							</span>
						</div>

						<!-- Save/Cancel Buttons -->
						<div
							class="flex justify-end gap-2 pt-2"
							style="border-top: 1px solid var(--ynab-separator-standard, #e2e8f0); pointer-events: auto;"
						>
							<button
								type="button"
								class="ynab-button secondary cursor-pointer"
								onmousedown={() => {
									isCancelling = true;
								}}
								onclick={(e) => {
									e.stopPropagation();
									e.preventDefault();
									inputElement.value = budgeted.toFixed(2);
									activeEditingCell = null;
									isCancelling = false;
								}}
							>
								Cancel
							</button>
							<button
								type="button"
								class="ynab-button primary cursor-pointer"
								onclick={(e) => {
									e.stopPropagation();
									e.preventDefault();
									inputElement.blur();
								}}
							>
								Save
							</button>
						</div>

						<!-- Centered Caret pointing down to input -->
						<div
							class="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent"
							style="border-top-color: var(--backgroundPrimary, #ffffff);"
						></div>
						<div
							class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent"
							style="border-top-color: var(--ynab-separator-standard, #e2e8f0);"
						></div>
					</div>
				{/if}
			</div>
		</div>

		<!-- Bottom decorators slot -->
		{@render children?.()}
	</div>
</td>
