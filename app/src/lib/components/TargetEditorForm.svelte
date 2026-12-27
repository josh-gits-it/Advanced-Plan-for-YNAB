<script lang="ts">
	import { formatCurrencyWithSymbol, formatMonthHeader, getCurrencyFormat } from '$lib/utils';
	import { getOrdinal, parseTargetAmount } from '$lib/services/targetAndAutoAssignEngine';

	interface Props {
		idPrefix?: string;
		hasTarget: boolean;
		isSaving?: boolean;
		inspectorMonth: string | null;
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
		warningMessage?: string | null;
		saveLabel?: string;
		onSetTargetFrequency: (freq: 'weekly' | 'monthly' | 'yearly' | 'custom') => void;
		onTargetAmountInput: (e: Event & { currentTarget: HTMLInputElement }) => void;
		onTargetAmountBlur: () => void;
		onTargetAmountKeyDown: (e: KeyboardEvent) => void;
		onTargetCapAmountInput: (e: Event & { currentTarget: HTMLInputElement }) => void;
		onTargetCapAmountBlur: () => void;
		onTargetCapAmountKeyDown: (e: KeyboardEvent) => void;
		onSaveTarget: () => void;
		onDeleteTarget: () => void;
		onCancel: () => void;
	}

	let {
		idPrefix = '',
		hasTarget,
		isSaving = false,
		inspectorMonth,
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
		warningMessage = null,
		saveLabel = 'Save Target',
		onSetTargetFrequency,
		onTargetAmountInput,
		onTargetAmountBlur,
		onTargetAmountKeyDown,
		onTargetCapAmountInput,
		onTargetCapAmountBlur,
		onTargetCapAmountKeyDown,
		onSaveTarget,
		onDeleteTarget,
		onCancel
	}: Props = $props();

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
						disabled={isSaving}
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

<!-- EDIT TARGET FORM MODE -->
<div class="ynab-new-inspector-goals-edit-goal">
	<div class="budget-inspector-goals-edit-section">
		<div class="goal-body">
			<dl>
				<dd>
					<!-- Segmented Control Bar -->
					<div class="segmented-control textOnlyOption frequency-group" role="tablist">
						<button
							class="segmented-control-button frequency-group-button {targetFrequency === 'weekly'
								? 'selected'
								: ''}"
							aria-selected={targetFrequency === 'weekly'}
							role="tab"
							tabindex={targetFrequency === 'weekly' ? 0 : -1}
							id="{idPrefix}frequency_weekly"
							type="button"
							disabled={isSaving}
							onclick={() => onSetTargetFrequency('weekly')}
							onkeydown={(e) => handleFrequencyTabKeyDown(e, 0)}
						>
							Weekly
						</button>
						<button
							class="segmented-control-button frequency-group-button {targetFrequency === 'monthly'
								? 'selected'
								: ''}"
							aria-selected={targetFrequency === 'monthly'}
							role="tab"
							tabindex={targetFrequency === 'monthly' ? 0 : -1}
							id="{idPrefix}frequency_monthly"
							type="button"
							disabled={isSaving}
							onclick={() => onSetTargetFrequency('monthly')}
							onkeydown={(e) => handleFrequencyTabKeyDown(e, 1)}
						>
							Monthly
						</button>
						<button
							class="segmented-control-button frequency-group-button {targetFrequency === 'yearly'
								? 'selected'
								: ''}"
							aria-selected={targetFrequency === 'yearly'}
							role="tab"
							tabindex={targetFrequency === 'yearly' ? 0 : -1}
							id="{idPrefix}frequency_yearly"
							type="button"
							disabled={isSaving}
							onclick={() => onSetTargetFrequency('yearly')}
							onkeydown={(e) => handleFrequencyTabKeyDown(e, 2)}
						>
							Yearly
						</button>
						<button
							class="segmented-control-button frequency-group-button {targetFrequency === 'custom'
								? 'selected'
								: ''}"
							aria-selected={targetFrequency === 'custom'}
							role="tab"
							tabindex={targetFrequency === 'custom' ? 0 : -1}
							id="{idPrefix}frequency_custom"
							type="button"
							disabled={isSaving}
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
										disabled={isSaving}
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
							<dd class="ynab-new-inspector-goals-day-of-week goal-options-select user-data">
								<div class="x-select-container">
									<select
										class="js-x-select"
										aria-label="Select Day of Week"
										disabled={isSaving}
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
											disabled={isSaving}
											bind:value={targetFormBehavior}
										>
											<option value="refill"
												>Refill up to {formatCurrencyWithSymbol(parsedFormAmount)}/week</option
											>
											<option value="set_aside"
												>Set aside another {formatCurrencyWithSymbol(parsedFormAmount)}/week</option
											>
											<option value="capped_set_aside"
												>Set aside {formatCurrencyWithSymbol(parsedFormAmount)}/week up to a balance</option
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
							<dd class="ynab-new-inspector-goals-day-of-month goal-options-select user-data">
								<div class="x-select-container">
									<select
										class="js-x-select"
										aria-label="Select Day of Month"
										disabled={isSaving}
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
											disabled={isSaving}
											bind:value={targetFormBehavior}
										>
											<option value="refill"
												>Refill up to {formatCurrencyWithSymbol(parsedFormAmount)}</option
											>
											<option value="set_aside"
												>Set aside another {formatCurrencyWithSymbol(parsedFormAmount)}</option
											>
											<option value="capped_set_aside"
												>Set aside {formatCurrencyWithSymbol(parsedFormAmount)} up to a balance</option
											>
											<option value="balance"
												>Have a balance of {formatCurrencyWithSymbol(parsedFormAmount)}</option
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
											disabled={isSaving}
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
											disabled={isSaving}
											bind:value={targetFormBehavior}
										>
											<option value="refill"
												>Refill up to {formatCurrencyWithSymbol(parsedFormAmount)}</option
											>
											<option value="set_aside"
												>Set aside another {formatCurrencyWithSymbol(parsedFormAmount)}</option
											>
											<option value="balance"
												>Have a balance of {formatCurrencyWithSymbol(parsedFormAmount)}</option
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
											disabled={isSaving}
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
											disabled={isSaving}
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
								disabled={isSaving}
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
											disabled={isSaving}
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
											disabled={isSaving}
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
						class="ynab-switch {targetFormCreationMonth === inspectorMonth?.slice(0, 7)
							? 'on'
							: 'off'} cursor-pointer text-left"
						role="checkbox"
						aria-checked={targetFormCreationMonth === inspectorMonth?.slice(0, 7)}
						type="button"
						disabled={isSaving}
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
							<span class="block text-[10px] text-[var(--ynab-color-text-secondary)]">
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

		{#if warningMessage}
			<div
				class="mt-2.5 rounded-lg border border-[color-mix(in_srgb,var(--ynab-color-warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-warning)_10%,transparent)] px-2.5 py-2 text-[10.5px] leading-snug text-[var(--ynab-color-text-primary)]"
			>
				{warningMessage}
			</div>
		{/if}

		<!-- GOAL ACTIONS FOOTER -->
		<div class="goal-actions">
			<div class="actions flex items-center justify-between">
				<div class="actions-left">
					{#if hasTarget}
						<button
							class="ghost-button destructive type-body-large flex cursor-pointer items-center disabled:opacity-50"
							type="button"
							disabled={isSaving}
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
						class="ghost-button primary type-body-large cursor-pointer disabled:opacity-50"
						type="button"
						disabled={isSaving}
						onclick={onCancel}
					>
						Cancel
					</button>
					<button
						class="ynab-button primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
						type="button"
						disabled={isSaving || isCappedFormInvalid}
						onclick={onSaveTarget}
					>
						{isSaving ? 'Saving...' : saveLabel}
					</button>
				</div>
			</div>
		</div>
	</div>
</div>
