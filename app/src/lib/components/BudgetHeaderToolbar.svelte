<script lang="ts">
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { formatMonthHeader, getMonthString } from '$lib/utils';
	import { Calendar, Settings } from '@lucide/svelte';

	interface Props {
		anchorMonthStr: string;
		currentMonthStr: string;
		allMonths: string[];
		showMonthPicker: boolean;
		pickerYear: number;
		minPickerYear: number;
		maxPickerYear: number;
		scrubberMax: number;
		sliderValue: number;
		isHoveringSlider: boolean;
		hoveredMonthVal: string | null;
		hoverTooltipX: number;
		canUndo: boolean;
		canRedo: boolean;
		onStepMonth: (delta: number) => void;
		onToggleMonthPicker: () => void;
		onPrevPickerYear: () => void;
		onNextPickerYear: () => void;
		onSelectMonth: (mStr: string) => void;
		onJumpToToday: () => void;
		onSliderMouseMove: (e: MouseEvent) => void;
		onSliderMouseEnter: () => void;
		onSliderMouseLeave: () => void;
		onSliderInput: (val: number) => void;
		onUndo: () => void;
		onRedo: () => void;
		onTriggerRecentMoves: () => void;
		onOpenSettings: () => void;
	}

	let {
		anchorMonthStr,
		currentMonthStr,
		allMonths,
		showMonthPicker,
		pickerYear,
		minPickerYear,
		maxPickerYear,
		scrubberMax,
		sliderValue,
		isHoveringSlider,
		hoveredMonthVal,
		hoverTooltipX,
		canUndo,
		canRedo,
		onStepMonth,
		onToggleMonthPicker,
		onPrevPickerYear,
		onNextPickerYear,
		onSelectMonth,
		onJumpToToday,
		onSliderMouseMove,
		onSliderMouseEnter,
		onSliderMouseLeave,
		onSliderInput,
		onUndo,
		onRedo,
		onTriggerRecentMoves,
		onOpenSettings
	}: Props = $props();
</script>

<div class="flex flex-col border-b border-[var(--ynab-border-default)] bg-ynab-bg-header-bar">
	<!-- Unified Space-Efficient HUD Control Panel -->
	<div
		class="flex flex-col justify-between gap-5 p-4.5 px-6 select-none lg:flex-row lg:items-center"
	>
		<!-- Center: Month Navigation & Scrolling HUD -->
		<div class="flex max-w-3xl flex-1 items-center gap-4 lg:max-w-4xl">
			<!-- Native YNAB Month Navigation -->
			<div
				class="budget-header-item budget-header-calendar relative flex items-center gap-2"
				style="width: 176px; flex-shrink: 0;"
				data-month-picker-container
			>
				<button
					onclick={() => onStepMonth(-1)}
					class="budget-header-calendar-prev"
					aria-label="previous month budget"
					type="button"
				>
					<svg class="ynab-new-icon" width="30" height="30">
						<use href="#icon_sprite_chevron_left_circle"></use>
					</svg>
				</button>

				<div
					class="budget-header-calendar-date"
					style="width: 104px; display: flex; justify-content: center;"
				>
					<button
						onclick={onToggleMonthPicker}
						class="budget-header-calendar-date-button"
						style="width: 100%; display: flex; justify-content: center; align-items: center; gap: 4px;"
						type="button"
						aria-expanded={showMonthPicker}
						aria-haspopup="dialog"
					>
						{anchorMonthStr ? formatMonthHeader(anchorMonthStr) : 'Select Month'}
						<svg class="ynab-new-icon" width="12" height="12">
							<use href="#icon_sprite_caret_down"></use>
						</svg>
					</button>
				</div>

				<button
					onclick={() => onStepMonth(1)}
					class="budget-header-calendar-next"
					aria-label="next month budget"
					type="button"
				>
					<svg class="ynab-new-icon" width="30" height="30">
						<use href="#icon_sprite_chevron_right_circle"></use>
					</svg>
				</button>

				<!-- YNAB Native Month Picker Popover -->
				{#if showMonthPicker}
					<div
						use:dialogFocusTrap={{ trapTab: false, restoreFocus: true, autoFocus: true }}
						class="modal absolute top-full left-1/2 z-50 mt-3 -translate-x-1/2 select-none"
						role="dialog"
						aria-label="Select budget month"
						tabindex="-1"
						onkeydown={(e) => {
							if (e.key === 'Escape') {
								e.preventDefault();
								e.stopPropagation();
								onToggleMonthPicker();
							}
						}}
						style="display: block; width: 224px; position: absolute !important; opacity: 1 !important; transform: scale(1) !important; pointer-events: auto !important; z-index: 50 !important;"
					>
						<div class="ynab-calendar">
							<div class="month-picker">
								<!-- Year selector -->
								<div class="month-picker-years">
									<div class="month-picker-years-item month-picker-prev-year">
										<button
											onclick={onPrevPickerYear}
											disabled={pickerYear <= minPickerYear}
											class="ghost-button primary is-icon-only type-body month-picker-nav-button"
											title="Previous Year"
											type="button"
										>
											<svg class="ynab-new-icon" width="24" height="24">
												<use href="#icon_sprite_chevron_left_circle"></use>
											</svg>
										</button>
									</div>
									<div class="month-picker-years-item month-picker-selected-year tabular-nums">
										{pickerYear}
									</div>
									<div class="month-picker-years-item month-picker-next-year">
										<button
											onclick={onNextPickerYear}
											disabled={pickerYear >= maxPickerYear}
											class="ghost-button primary is-icon-only type-body month-picker-nav-button"
											title="Next Year"
											type="button"
										>
											<svg class="ynab-new-icon" width="24" height="24">
												<use href="#icon_sprite_chevron_right_circle"></use>
											</svg>
										</button>
									</div>
								</div>

								<!-- Months grid -->
								<div class="month-picker-months">
									{#each Array.from({ length: 12 }, (_, i) => i) as monthIndex (monthIndex)}
										{@const monthDate = new Date(pickerYear, monthIndex, 1)}
										{@const mStr = getMonthString(monthDate)}
										{@const isCurrentMonth = mStr === getMonthString(new Date())}
										{@const isSelected = mStr === anchorMonthStr}
										{@const isDisabled = allMonths.length > 0 && !allMonths.includes(mStr)}

										<button
											onclick={() => !isDisabled && onSelectMonth(mStr)}
											class="ghost-button secondary type-body month-picker-months-item
												{isSelected ? 'is-selected' : ''} 
												{isCurrentMonth ? 'is-current-month' : ''} 
												{isDisabled ? 'is-disabled' : ''}"
											aria-label={monthDate.toLocaleDateString('en-US', {
												month: 'short',
												year: 'numeric'
											})}
											type="button"
											disabled={isDisabled}
										>
											{monthDate.toLocaleDateString('en-US', { month: 'short' })}
										</button>
									{/each}
								</div>
							</div>
						</div>

						<!-- Modal Arrow pointing up -->
						<svg
							class="modal-arrow"
							viewBox="0 0 100 100"
							preserveAspectRatio="none"
							style="left: 50%; transform: translateX(-50%); bottom: 100%; height: 0.9375rem; width: 1.875rem;"
						>
							<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
						</svg>
					</div>
				{/if}
			</div>

			<!-- Today Button Column (Fixed Space, always reserved to prevent layout/slider shift) -->
			<div
				style="width: 92px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; margin-right: 8px;"
			>
				<button
					type="button"
					onclick={onJumpToToday}
					class="ynab-button secondary button budget-header-go-to-today w-full cursor-pointer text-center select-none"
					title="Jump to Current Month"
					style={anchorMonthStr === currentMonthStr
						? 'visibility: hidden; pointer-events: none;'
						: ''}
				>
					Today
				</button>
			</div>

			<!-- Scroll Tracking Scrubber -->
			<div
				role="presentation"
				class="relative hidden h-10 flex-1 items-center rounded-xl border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] px-4 text-xs transition-all duration-150 select-none sm:flex"
				onmouseenter={onSliderMouseEnter}
				onmouseleave={onSliderMouseLeave}
				onmousemove={onSliderMouseMove}
			>
				{#if scrubberMax > 0}
					<div class="flex w-full items-center gap-3">
						<span
							class="text-[12px] font-semibold whitespace-nowrap text-[var(--ynab-color-text-primary)] opacity-60 select-none"
						>
							{formatMonthHeader(allMonths[0])}
						</span>

						<div class="relative flex h-2 flex-1 items-center">
							<input
								type="range"
								aria-label="Scroll budget months"
								min="0"
								max={scrubberMax}
								value={sliderValue === -1 ? 0 : sliderValue}
								oninput={(e) => {
									const val = parseInt(e.currentTarget.value);
									onSliderInput(val);
								}}
								class="month-scrubber-slider py-1.5 focus:outline-none"
							/>
						</div>

						<span
							class="text-[12px] font-semibold whitespace-nowrap text-[var(--ynab-color-text-primary)] opacity-60 select-none"
						>
							{formatMonthHeader(allMonths[allMonths.length - 1])}
						</span>
					</div>
				{/if}

				<!-- Hover Month Tooltip -->
				{#if isHoveringSlider && hoveredMonthVal}
					<div
						class="pointer-events-none absolute top-full z-50 mt-2 flex -translate-x-1/2 transform items-center gap-1.5 rounded-md border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap text-[var(--ynab-color-text-primary)] shadow-lg"
						style="left: {hoverTooltipX}px;"
					>
						<Calendar class="h-3.5 w-3.5 text-[var(--ynab-color-accent)]" />
						<span>{hoveredMonthVal}</span>
					</div>
				{/if}
			</div>
		</div>

		<!-- Right: Quick Actions -->
		<div class="flex items-center justify-end gap-4">
			<span
				class="undo-redo-container js-undo-redo-container flex items-center gap-1"
				style="display: inline-flex !important; align-items: center !important; gap: 4px !important;"
			>
				<button
					disabled={!canUndo}
					onclick={onUndo}
					class="ghost-button primary type-body undo-button"
					type="button"
					title="Undo last action (Ctrl+Z)"
				>
					<svg class="ynab-new-icon" width="12" height="12">
						<use href="#icon_sprite_undo"></use>
					</svg>
					Undo
				</button>
				<button
					disabled={!canRedo}
					onclick={onRedo}
					class="ghost-button primary type-body redo-button"
					type="button"
					title="Redo action (Ctrl+Y)"
				>
					<svg class="ynab-new-icon" width="12" height="12">
						<use href="#icon_sprite_redo"></use>
					</svg>
					Redo
				</button>
				<button
					onclick={onTriggerRecentMoves}
					class="ghost-button primary type-body recent-moves-button"
					type="button"
					title="Recent Moves"
				>
					<svg class="ynab-new-icon" width="12" height="12">
						<use href="#icon_sprite_clock_arrow_back"></use>
					</svg>
					Recent Moves
				</button>
			</span>
			<button
				type="button"
				onclick={onOpenSettings}
				class="ghost-button primary type-body settings-button"
				title="Settings"
				style="display: inline-flex !important; align-items: center !important; gap: 6px !important; cursor: pointer;"
			>
				<Settings class="h-3.5 w-3.5" />
				Settings
			</button>
		</div>
	</div>
</div>
