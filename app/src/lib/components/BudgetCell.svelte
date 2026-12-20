<script lang="ts">
	import { formatCurrencyWithSymbol, formatMonthHeader, evaluateMathExpression } from '$lib/utils';
	import { roundToCent } from '$lib/services/targetAndAutoAssignEngine';
	import { Lock } from '@lucide/svelte';

	interface Props {
		// Data
		categoryId: string;
		categoryName?: string;
		month: string;
		budgeted: number;
		qStatus: 'pending' | 'syncing' | 'failed' | null;
		disabled?: boolean;

		// Class styling contexts
		bgClass: string;
		hoverClass: string;

		// Selection states
		isCurrentlyChecked: boolean;

		// Active cell editing state (only populated for the single active cell)
		isEditing: boolean;
		currentExpression?: string;
		isMathModeActive?: boolean;
		liveCalculationResult?: number | null;

		// Event actions
		onSelectCellRowClick: (e: MouseEvent) => void;
		onSelectCell: (checked: boolean) => void;
		onFocus: (e: FocusEvent) => void;
		onInput: (val: string) => void;
		onBlur: (e: FocusEvent) => void;
		onKeyDown: (e: KeyboardEvent) => void;
		onCancelEdit: () => void;
		children?: import('svelte').Snippet;
	}

	let {
		categoryId,
		categoryName = '',
		month,
		budgeted,
		qStatus: _qStatus,
		disabled = false,
		bgClass,
		hoverClass,
		isCurrentlyChecked,

		isEditing,
		currentExpression = '',
		isMathModeActive = false,
		liveCalculationResult = null,

		onSelectCellRowClick,
		onSelectCell,
		onFocus,
		onInput,
		onBlur,
		onKeyDown,
		onCancelEdit,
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
	let isEditingThis = $derived(isEditing);
	let isSelected = $derived(isCurrentlyChecked);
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
		? 'bg-[color-mix(in_srgb,var(--ynab-color-accent)_4%,transparent)]'
		: bgClass} {hoverClass} border-standard-b cursor-pointer transition-colors duration-200 ease-out has-[.group\/tbar:hover]:z-50"
	onclick={onSelectCellRowClick}
>
	<div class="flex w-full min-w-[110px] items-center">
		<div class="budget-table-cell-checkbox mr-1.5 flex-shrink-0">
			{#if disabled}
				<div class="flex h-[13px] w-[13px] items-center justify-center">
					<span
						class="inline-flex items-center justify-center"
						title="This category is managed at the group level."
					>
						<Lock class="h-3 w-3 text-[var(--ynab-color-text-secondary)]" aria-hidden="true" />
					</span>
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
					class="input-wrapper relative w-full rounded border border-transparent transition-colors duration-150 {disabled
						? ''
						: 'focus-within:bg-[var(--inputBackground,var(--ynab-color-surface))] hover:border-[color:var(--inputBorderActive)] hover:bg-[var(--inputBackground,var(--ynab-color-surface))]'} {isEditingThis
						? 'bg-[var(--inputBackground,var(--ynab-color-surface))]'
						: ''}"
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
								if (isEditingThis) {
									onCancelEdit();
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
								const rounded = roundToCent(calculated);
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
						class="ember-text-field ember-view h-full w-full tabular-nums {isEditingThis
							? 'is-editing'
							: ''}"
						aria-label={categoryName
							? `Assigned for ${categoryName} in ${formatMonthHeader(month)}`
							: `Assigned for ${formatMonthHeader(month)}`}
						title={disabled ? 'This category is managed at the group level.' : undefined}
						style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {!isEditingThis
							? 'opacity: 0; display: block;'
							: 'opacity: 1; display: block;'}"
					/>
					<button
						style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {isEditingThis
							? 'display: none !important; pointer-events: none !important;'
							: 'pointer-events: none;'}"
						class="ynab-multimonth-display-val user-data currency tabular-nums {displayVal === 0
							? 'zero'
							: displayVal < 0
								? 'negative'
								: ''} absolute inset-0 h-full w-full border-none bg-transparent select-none"
						type="button"
						tabindex="-1"
					>
						{formatCurrencyWithSymbol(displayVal)}
					</button>
				</div>

				<!-- Interactive Popup Calculator -->
				{#if isEditingThis && isMathModeActive}
					<div
						class="animate-in fade-in slide-in-from-bottom-2 pointer-events-auto absolute bottom-full left-1/2 z-30 mb-3.5 flex w-64 -translate-x-1/2 flex-col space-y-2 rounded-xl border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-4 font-sans text-[var(--ynab-color-text-primary)] shadow-lg transition-all duration-150 select-none"
					>
						<!-- Title Row -->
						<div class="flex items-center justify-between">
							<span
								class="text-[9px] font-extrabold tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
							>
								Calculator
							</span>
						</div>

						<!-- Expression View -->
						<div
							class="max-w-full truncate py-0.5 text-left font-mono text-xs text-[var(--ynab-color-text-secondary)] tabular-nums"
						>
							{currentExpression || '0'}
						</div>

						<!-- Result Row -->
						<div
							class="flex items-center justify-between border-t border-[var(--ynab-border-default)] pt-2"
						>
							<span class="text-xs font-semibold text-[var(--ynab-color-text-secondary)]">=</span>
							<span
								class="font-mono text-sm font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
							>
								{formatCurrencyWithSymbol(calcVal)}
							</span>
						</div>

						<!-- Save/Cancel Buttons -->
						<div
							class="flex justify-end gap-2 border-t border-[var(--ynab-border-default)] pt-2"
							style="pointer-events: auto;"
						>
							<button
								type="button"
								class="ynab-button secondary cursor-pointer"
								onmousedown={(e) => {
									e.preventDefault();
								}}
								onclick={(e) => {
									e.stopPropagation();
									e.preventDefault();
									isCancelling = true;
									optimisticValue = null;
									inputElement.value = budgeted.toFixed(2);
									onCancelEdit();
									inputElement.blur();
									isCancelling = false;
								}}
							>
								Cancel
							</button>
							<button
								type="button"
								class="ynab-button primary cursor-pointer"
								onmousedown={(e) => {
									e.preventDefault();
								}}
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
							style="border-top-color: var(--ynab-color-surface);"
						></div>
						<div
							class="absolute top-full left-1/2 -z-10 mt-[1px] -translate-x-1/2 border-4 border-transparent"
							style="border-top-color: var(--ynab-border-default);"
						></div>
					</div>
				{/if}
			</div>
		</div>

		<!-- Bottom decorators slot -->
		{@render children?.()}
	</div>
</td>
