<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { createLogger } from '$lib/services/logger';
	import { formatCurrency, formatCurrencyWithSymbol, evaluateMathExpression } from '$lib/utils';
	import { roundToCent } from '$lib/services/targetAndAutoAssignEngine';
	import { syncManager } from '$lib/services/syncQueue.svelte';
	import type { Category, CategoryGroup, MonthlyBudget } from '$lib/db';

	const log = createLogger('MoveMoneyModal');

	interface Props {
		sourceCategoryId: string;
		sourceCategoryName: string;
		sourceMonth: string; // Format: YYYY-MM-DD
		sourceAvailable: number;
		targetRect: DOMRect | null;
		categories: Category[];
		groups: CategoryGroup[];
		budgetLookupMap: Map<string, MonthlyBudget>;
		rtaAmount: number;
		onClose: () => void;
		onMoved?: (sourceCatId: string, targetCatId: string, amount: number) => void;
	}

	let {
		sourceCategoryId,
		sourceCategoryName,
		sourceMonth,
		sourceAvailable,
		targetRect,
		categories,
		groups,
		budgetLookupMap,
		rtaAmount,
		onClose,
		onMoved
	}: Props = $props();

	// Component State
	let direction = $state<'to' | 'from'>('to');
	let amountInput = $state('');
	let selectedTargetId = $state<string | null>(null);
	let selectedTargetName = $state<string>('');
	let searchQuery = $state<string>('');
	let isDropdownOpen = $state<boolean>(false);
	let isSubmitting = $state<boolean>(false);
	let modalHeight = $state<number>(0);

	let inputRef = $state<HTMLInputElement | null>(null);
	let comboboxInputRef = $state<HTMLInputElement | null>(null);
	let dropdownRef = $state<HTMLElement | null>(null);

	// Parse amount input including math formulas (e.g. 50 + 25)
	function parseAmount(val: string): number | null {
		const cleaned = val.replace(/[^0-9.,'+\-*/() ]/g, '').trim();
		if (!cleaned) return null;
		const mathVal = evaluateMathExpression(cleaned);
		if (mathVal !== null && !isNaN(mathVal) && mathVal > 0) {
			return mathVal;
		}
		return null;
	}

	let parsedAmount = $derived(parseAmount(amountInput));
	let isValid = $derived(
		parsedAmount !== null && roundToCent(parsedAmount) > 0 && !!selectedTargetId
	);

	// Get available balance for a category in sourceMonth
	function getCategoryBalance(catId: string): number {
		const b = budgetLookupMap.get(`${catId}_${sourceMonth}`);
		return b ? b.balance : 0;
	}

	// Filter and organize categories by group for the dropdown
	let readyToAssignMatches = $derived.by(() => {
		if (!searchQuery.trim()) return true;
		const q = searchQuery.toLowerCase();
		return (
			'ready to assign'.includes(q) ||
			'inflow'.includes(q) ||
			'to be budgeted'.includes(q) ||
			'rta'.includes(q)
		);
	});

	let filteredGroups = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const result: Array<{
			group_id: string;
			name: string;
			categories: Category[];
		}> = [];

		// Visible category groups
		const visibleGroups = groups.filter(
			(g) => !g.hidden && !g.deleted && g.name.trim().toLowerCase() !== 'hidden categories'
		);

		for (const g of visibleGroups) {
			const groupCats = categories.filter(
				(c) =>
					c.group_id === g.group_id &&
					!c.hidden &&
					!c.deleted &&
					c.category_id !== sourceCategoryId &&
					(!q || c.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q))
			);

			if (groupCats.length > 0) {
				result.push({
					group_id: g.group_id,
					name: g.name,
					categories: groupCats
				});
			}
		}

		return result;
	});

	// Flat list of selectable options for keyboard navigation
	let flatOptions = $derived.by(() => {
		const list: Array<{ id: string; name: string }> = [];
		if (readyToAssignMatches) {
			list.push({ id: 'ready_to_assign', name: 'Ready to Assign' });
		}
		for (const g of filteredGroups) {
			for (const c of g.categories) {
				list.push({ id: c.category_id, name: c.name });
			}
		}
		return list;
	});

	let highlightedIndex = $state<number>(-1);

	function selectTarget(id: string, name: string) {
		selectedTargetId = id;
		selectedTargetName = name;
		searchQuery = name;
		isDropdownOpen = false;
		highlightedIndex = -1;
	}

	// Dynamic Modal & Arrow Positioning
	let position = $derived.by(() => {
		if (!targetRect) return { top: 0, left: 0, arrowLeft: 0, arrowPosition: 'top' as const };

		const modalW = 320;
		const spacing = 8;
		const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
		const buttonCenterX = targetRect.left + targetRect.width / 2;

		let left = buttonCenterX - modalW / 2;
		if (left < 10) left = 10;
		if (left + modalW > viewportWidth - 10) {
			left = viewportWidth - modalW - 10;
		}

		const arrowLeft = Math.max(16, Math.min(modalW - 32, buttonCenterX - left - 15));

		const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
		const estimatedHeight = modalHeight > 0 ? modalHeight : 220;
		const spaceBelow = viewportHeight - targetRect.bottom;
		const placeBelow = spaceBelow > estimatedHeight + spacing || spaceBelow > targetRect.top;

		let top: number;
		let arrowPosition: 'top' | 'bottom';

		if (placeBelow) {
			top = targetRect.bottom + spacing;
			arrowPosition = 'top';
		} else {
			top = targetRect.top - estimatedHeight - spacing;
			arrowPosition = 'bottom';
		}

		return { top, left, arrowLeft, arrowPosition };
	});

	// Submit money movement
	async function handleMoveSubmit() {
		if (!isValid || !parsedAmount || !selectedTargetId || isSubmitting) return;
		const amountToMove = roundToCent(parsedAmount);
		if (amountToMove <= 0) return;

		try {
			isSubmitting = true;

			const currentSourceBudgeted =
				budgetLookupMap.get(`${sourceCategoryId}_${sourceMonth}`)?.budgeted ?? 0;

			if (direction === 'to') {
				// Moving money OUT of source category INTO target category
				const newSourceBudgeted = roundToCent(currentSourceBudgeted - amountToMove);

				if (selectedTargetId === 'ready_to_assign') {
					await syncManager.bulkUpdateBudgets([
						{
							categoryId: sourceCategoryId,
							month: sourceMonth,
							newBudgeted: newSourceBudgeted,
							categoryName: sourceCategoryName
						}
					]);
				} else {
					const currentTargetBudgeted =
						budgetLookupMap.get(`${selectedTargetId}_${sourceMonth}`)?.budgeted ?? 0;
					const newTargetBudgeted = roundToCent(currentTargetBudgeted + amountToMove);

					await syncManager.bulkUpdateBudgets([
						{
							categoryId: sourceCategoryId,
							month: sourceMonth,
							newBudgeted: newSourceBudgeted,
							categoryName: sourceCategoryName
						},
						{
							categoryId: selectedTargetId,
							month: sourceMonth,
							newBudgeted: newTargetBudgeted,
							categoryName: selectedTargetName
						}
					]);
				}
				onMoved?.(sourceCategoryId, selectedTargetId, amountToMove);
			} else {
				// Moving money FROM target category INTO source category
				const newSourceBudgeted = roundToCent(currentSourceBudgeted + amountToMove);

				if (selectedTargetId === 'ready_to_assign') {
					await syncManager.bulkUpdateBudgets([
						{
							categoryId: sourceCategoryId,
							month: sourceMonth,
							newBudgeted: newSourceBudgeted,
							categoryName: sourceCategoryName
						}
					]);
				} else {
					const currentTargetBudgeted =
						budgetLookupMap.get(`${selectedTargetId}_${sourceMonth}`)?.budgeted ?? 0;
					const newTargetBudgeted = roundToCent(currentTargetBudgeted - amountToMove);

					await syncManager.bulkUpdateBudgets([
						{
							categoryId: sourceCategoryId,
							month: sourceMonth,
							newBudgeted: newSourceBudgeted,
							categoryName: sourceCategoryName
						},
						{
							categoryId: selectedTargetId,
							month: sourceMonth,
							newBudgeted: newTargetBudgeted,
							categoryName: selectedTargetName
						}
					]);
				}
				onMoved?.(selectedTargetId, sourceCategoryId, amountToMove);
			}

			onClose();
		} catch (e: unknown) {
			log.error('move_money.failed', e);
		} finally {
			isSubmitting = false;
		}
	}

	function handleAmountKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (isValid) {
				handleMoveSubmit();
			} else if (!selectedTargetId) {
				// Move focus to category dropdown
				isDropdownOpen = true;
				tick().then(() => comboboxInputRef?.focus());
			}
		}
	}

	function handleComboboxKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			if (isDropdownOpen) {
				isDropdownOpen = false;
			} else {
				onClose();
			}
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (!isDropdownOpen) {
				isDropdownOpen = true;
			} else {
				highlightedIndex = Math.min(flatOptions.length - 1, highlightedIndex + 1);
			}
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (isDropdownOpen) {
				highlightedIndex = Math.max(0, highlightedIndex - 1);
			}
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (isDropdownOpen && highlightedIndex >= 0 && highlightedIndex < flatOptions.length) {
				const opt = flatOptions[highlightedIndex];
				selectTarget(opt.id, opt.name);
			} else if (isValid) {
				handleMoveSubmit();
			}
		}
	}

	function setDirection(newDirection: 'to' | 'from') {
		if (direction === newDirection) return;
		direction = newDirection;
		if (newDirection === 'to') {
			amountInput = sourceAvailable > 0 ? formatCurrency(sourceAvailable) : formatCurrency(0);
		} else {
			amountInput =
				sourceAvailable < 0 ? formatCurrency(Math.abs(sourceAvailable)) : formatCurrency(0);
		}
		tick().then(() => {
			if (inputRef) {
				inputRef.focus();
				inputRef.select();
			}
		});
	}

	onMount(() => {
		if (sourceAvailable > 0) {
			direction = 'to';
			amountInput = formatCurrency(sourceAvailable);
		} else if (sourceAvailable < 0) {
			direction = 'from';
			amountInput = formatCurrency(Math.abs(sourceAvailable));
		} else {
			direction = 'from';
			amountInput = formatCurrency(0);
		}

		// Focus and select the amount input on open
		if (inputRef) {
			inputRef.focus();
			inputRef.select();
		}

		// Handle clicks outside dropdown inside the modal
		const handleDocumentClick = (e: MouseEvent) => {
			const target = e.target as HTMLElement;
			if (!target.closest('.dropdown-container')) {
				isDropdownOpen = false;
			}
		};

		window.addEventListener('click', handleDocumentClick);
		return () => {
			window.removeEventListener('click', handleDocumentClick);
		};
	});
</script>

<div
	class="modal-overlay active ynab-u modal-popup modal-budget modal-budget-move-money"
	role="presentation"
	onclick={onClose}
	style="pointer-events: auto;"
>
	<div
		use:dialogFocusTrap={{ trapTab: true, restoreFocus: true, autoFocus: false }}
		class="modal"
		role="dialog"
		aria-modal="true"
		aria-label="Move money for {sourceCategoryName}"
		tabindex="-1"
		style="top: {position.top}px; left: {position.left}px;"
		onclick={(e) => {
			if (!(e.target as HTMLElement)?.closest('.dropdown-container')) {
				isDropdownOpen = false;
			}
			e.stopPropagation();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			} else {
				e.stopPropagation();
			}
		}}
		bind:clientHeight={modalHeight}
	>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				handleMoveSubmit();
			}}
			class="modal-content"
		>
			<div class="move-header-row">
				<label for="move-money-amount-input" title="Move money between categories"> Move </label>
				<div class="move-direction-toggle" role="group" aria-label="Transfer Direction">
					<button
						type="button"
						class="direction-btn {direction === 'to' ? 'is-active' : ''}"
						aria-pressed={direction === 'to'}
						onclick={() => setDirection('to')}
					>
						To...
					</button>
					<button
						type="button"
						class="direction-btn {direction === 'from' ? 'is-active' : ''}"
						aria-pressed={direction === 'from'}
						onclick={() => setDirection('from')}
					>
						From...
					</button>
				</div>
			</div>

			<div class="ynab-new-currency-input is-editing move-money-amount legacy-currency-input">
				<div class="input-wrapper">
					<input
						id="move-money-amount-input"
						bind:this={inputRef}
						bind:value={amountInput}
						class="ember-text-field ember-view"
						placeholder="enter an amount"
						type="text"
						autocomplete="off"
						onkeydown={handleAmountKeyDown}
					/>
				</div>
			</div>

			<label for="move-money-category-input">
				{direction === 'to' ? 'To' : 'From'}
			</label>

			<div class="dropdown-container categories-dropdown-container">
				<div class="dropdown-textbox-container">
					<input
						id="move-money-category-input"
						bind:this={comboboxInputRef}
						bind:value={searchQuery}
						class="ember-text-field ember-view query user-data"
						autocomplete="off"
						role="combobox"
						aria-expanded={isDropdownOpen}
						aria-controls="move-money-categories-menu"
						aria-activedescendant={isDropdownOpen &&
						highlightedIndex >= 0 &&
						flatOptions[highlightedIndex]
							? `move-money-option-${flatOptions[highlightedIndex].id}`
							: undefined}
						type="text"
						placeholder=""
						onfocus={() => {
							isDropdownOpen = true;
						}}
						oninput={() => {
							selectedTargetId = '';
							selectedTargetName = '';
							isDropdownOpen = true;
							highlightedIndex = 0;
						}}
						onkeydown={handleComboboxKeyDown}
					/>
					<button
						type="button"
						class="dropdown-textbox-button"
						aria-label="Toggle category list"
						title="Toggle category list"
						onclick={(e) => {
							e.stopPropagation();
							isDropdownOpen = !isDropdownOpen;
							if (isDropdownOpen) {
								tick().then(() => comboboxInputRef?.focus());
							}
						}}
						tabindex="-1"
					>
						<svg
							class="ynab-new-icon dropdown-textbox-icon"
							width="10"
							height="10"
							viewBox="0 0 10 10"
						>
							<path d="M 1 3.5 L 5 7.5 L 9 3.5 Z" fill="currentColor" />
						</svg>
					</button>
				</div>

				{#if isDropdownOpen}
					<div
						bind:this={dropdownRef}
						id="move-money-categories-menu"
						class="dropdown-modal"
						role="listbox"
					>
						<div class="dropdown-modal-header">Plan Categories</div>
						<div class="dropdown-modal-body">
							<ul class="dropdown-list">
								{#if readyToAssignMatches}
									<li class="user-data section-item" role="presentation">Inflow:</li>
									<li
										id="move-money-option-ready_to_assign"
										class="user-data"
										role="option"
										aria-selected={selectedTargetId === 'ready_to_assign'}
										onmousedown={(e) => e.preventDefault()}
										onclick={() => selectTarget('ready_to_assign', 'Ready to Assign')}
										onkeydown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												selectTarget('ready_to_assign', 'Ready to Assign');
											}
										}}
									>
										<div
											class="dropdown-list-button {selectedTargetId === 'ready_to_assign'
												? 'is-selected'
												: ''} {highlightedIndex >= 0 &&
											flatOptions[highlightedIndex]?.id === 'ready_to_assign'
												? 'is-highlighted'
												: ''}"
										>
											<div class="category-item-container">
												<div class="category-name truncate" title="Ready to Assign">
													Ready to Assign
												</div>
												<div class="category-available" title={formatCurrencyWithSymbol(rtaAmount)}>
													<span
														class="user-data currency tabular-nums {rtaAmount > 0
															? 'positive'
															: rtaAmount < 0
																? 'negative'
																: 'zero'}"
													>
														{formatCurrencyWithSymbol(rtaAmount)}
													</span>
												</div>
											</div>
										</div>
									</li>
								{/if}

								{#each filteredGroups as group (group.group_id)}
									<li class="user-data section-item" role="presentation">{group.name}:</li>
									{#each group.categories as cat (cat.category_id)}
										{@const bal = getCategoryBalance(cat.category_id)}
										<li
											id="move-money-option-{cat.category_id}"
											class="user-data"
											role="option"
											aria-selected={selectedTargetId === cat.category_id}
											onmousedown={(e) => e.preventDefault()}
											onclick={() => selectTarget(cat.category_id, cat.name)}
											onkeydown={(e) => {
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													selectTarget(cat.category_id, cat.name);
												}
											}}
										>
											<div
												class="dropdown-list-button {selectedTargetId === cat.category_id
													? 'is-selected'
													: ''} {highlightedIndex >= 0 &&
												flatOptions[highlightedIndex]?.id === cat.category_id
													? 'is-highlighted'
													: ''}"
											>
												<div class="category-item-container">
													<div class="category-name truncate" title={cat.name}>{cat.name}</div>
													<div class="category-available" title={formatCurrencyWithSymbol(bal)}>
														<span
															class="user-data currency tabular-nums {bal > 0
																? 'positive'
																: bal < 0
																	? 'negative'
																	: 'zero'}"
														>
															{formatCurrencyWithSymbol(bal)}
														</span>
													</div>
												</div>
											</div>
										</li>
									{/each}
								{/each}

								{#if !readyToAssignMatches && filteredGroups.length === 0}
									<li class="dropdown-empty-message">No matching categories</li>
								{/if}
							</ul>
						</div>
					</div>
				{/if}
			</div>

			<div class="modal-actions">
				<button class="ynab-button secondary button-cancel" type="button" onclick={onClose}>
					Cancel
				</button>
				<button disabled={!isValid || isSubmitting} class="ynab-button primary" type="submit">
					OK
				</button>
			</div>
		</form>

		<!-- Tooltip Arrow -->
		{#if position.arrowPosition === 'top'}
			<svg
				class="modal-arrow arrow-top"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				style="left: {position.arrowLeft}px;"
			>
				<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" fill="currentColor"></path>
			</svg>
		{:else}
			<svg
				class="modal-arrow arrow-bottom"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				style="left: {position.arrowLeft}px;"
			>
				<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" fill="currentColor"></path>
			</svg>
		{/if}
	</div>
</div>
