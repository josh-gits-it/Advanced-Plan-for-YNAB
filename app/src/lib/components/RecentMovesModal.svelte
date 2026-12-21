<script lang="ts">
	import { onMount } from 'svelte';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { db } from '$lib/db';
	import { budgetRepository } from '$lib/services/budgetRepository.svelte';
	import { emberSync } from '$lib/services/emberSync.svelte';
	import { createLogger } from '$lib/services/logger';
	import { syncManager } from '$lib/services/syncQueue.svelte';
	import { roundToCent } from '$lib/services/targetAndAutoAssignEngine';
	import { formatCurrencyWithSymbol, getTodayDateStr } from '$lib/utils';

	const log = createLogger('RecentMovesModal');

	interface Props {
		sessionStartTime: number;
		onClose: () => void;
		onSelectCategory: (categoryId: string, monthStr: string) => void;
	}

	let { sessionStartTime, onClose, onSelectCategory }: Props = $props();

	interface RawMovement {
		id?: string;
		entityId?: string;
		amount?: number;
		source?: string;
		type?: string;
		moveStartedAt?: string;
		moveAcceptedAt?: string;
		performedByUserId?: string;
		toMonthlySubcategoryBudgetId?: string | null;
		fromMonthlySubcategoryBudgetId?: string | null;
	}

	// Component State
	let loading = $state(true);
	let error = $state('');
	let rawMovements = $state<RawMovement[]>([]);
	let membersMap = $state<Record<string, { name: string; initial: string }>>({});

	let categoryNameMap = $state<Record<string, string>>({});
	let selectedMemberId = $state('');
	let activeFilter = $state<'all' | 'moved' | 'assigned'>('all');
	const filterOptions: Array<'all' | 'moved' | 'assigned'> = ['all', 'moved', 'assigned'];
	let activeUserId = $state('');

	function handleFilterTabKeyDown(e: KeyboardEvent, currentIndex: number) {
		let nextIndex: number | null = null;
		if (e.key === 'ArrowRight') {
			nextIndex = (currentIndex + 1) % filterOptions.length;
		} else if (e.key === 'ArrowLeft') {
			nextIndex = (currentIndex - 1 + filterOptions.length) % filterOptions.length;
		} else if (e.key === 'Home') {
			nextIndex = 0;
		} else if (e.key === 'End') {
			nextIndex = filterOptions.length - 1;
		}
		if (nextIndex === null) return;
		e.preventDefault();
		activeFilter = filterOptions[nextIndex];
		const tablist = (e.currentTarget as HTMLElement | null)?.closest('[role="tablist"]');
		const tabs = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
		tabs?.[nextIndex]?.focus();
	}
	let isReverting = $state(false);

	let modalStyle = $state('display: none;');

	function calculatePosition() {
		const rootEl = document.querySelector('.ynab-advanced-plan-root');
		const btn =
			document.querySelector('.recent-moves-button') ||
			document.querySelector('#js-recent-moves-title')?.closest('button') ||
			document.querySelector('button.budget-toolbar-open-recent-moves');
		if (rootEl && btn) {
			const rootRect = rootEl.getBoundingClientRect();
			const rect = btn.getBoundingClientRect();
			const modalWidth = 460;
			const spacing = 8;

			const top = rect.bottom - rootRect.top + spacing;
			// Align right edge of modal with right edge of button
			let left = rect.right - rootRect.left - modalWidth;

			// Ensure it doesn't go off screen left
			if (left < 10) {
				left = 10;
			}

			modalStyle = `position: absolute; top: ${top}px; left: ${left}px; margin: 0;`;
		} else {
			// Fallback: center in viewport
			modalStyle = `position: absolute; top: 20%; left: 50%; transform: translate(-50%, 0); margin: 0;`;
		}
	}

	// Clean up categories and groups on load
	async function loadCategoryNames() {
		try {
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl();
			const repoCats = budgetRepository.categories.filter(
				(c) => !activeBudgetId || !c.budget_id || c.budget_id === activeBudgetId
			);
			const cats =
				repoCats.length > 0
					? repoCats
					: activeBudgetId
						? await db.categories.where('budget_id').equals(activeBudgetId).toArray()
						: [];
			const maps: Record<string, string> = {};
			cats.forEach((c) => {
				maps[c.category_id] = c.name;
			});
			categoryNameMap = maps;
		} catch (e: unknown) {
			log.error('recent_moves.load_categories_failed', e);
		}
	}

	onMount(() => {
		let isMounted = true;
		let positionTimer: ReturnType<typeof setTimeout> | null = null;

		const handleResize = () => calculatePosition();
		const handleWindowKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}
		};
		window.addEventListener('resize', handleResize);
		window.addEventListener('scroll', handleResize, { passive: true });
		window.addEventListener('keydown', handleWindowKeyDown);
		calculatePosition();

		(async () => {
			await loadCategoryNames();
			if (!isMounted) return;
			calculatePosition();

			try {
				loading = true;
				const payload = await emberSync.fetchRecentMoves();
				if (!isMounted) return;
				if (payload.error) {
					error = payload.error;
				} else {
					rawMovements = (payload.movements as RawMovement[]) || [];
					membersMap = payload.members || {};
					activeUserId = payload.activeUserId || '';
				}
			} catch (e: unknown) {
				if (!isMounted) return;
				error = e instanceof Error ? e.message : 'Failed to fetch movements';
			} finally {
				if (isMounted) {
					loading = false;
					positionTimer = setTimeout(() => {
						positionTimer = null;
						if (isMounted) calculatePosition();
					}, 50);
				}
			}
		})();

		return () => {
			isMounted = false;
			if (positionTimer !== null) {
				clearTimeout(positionTimer);
				positionTimer = null;
			}
			window.removeEventListener('resize', handleResize);
			window.removeEventListener('scroll', handleResize);
			window.removeEventListener('keydown', handleWindowKeyDown);
		};
	});

	// Helper to extract month and category ID from Ember MCB string
	function parseMcb(mcbId: string | null) {
		if (!mcbId) return null;
		// e.g. "mcb/2026-04/00000000-0000-0000-0000-000000000000"
		const parts = mcbId.split('/');
		if (parts.length >= 3) {
			const monthPrefix = parts[1]; // "2026-04"
			const categoryId = parts[2];
			return {
				monthStr: `${monthPrefix}-01`, // "2026-04-01"
				categoryId,
				monthLabel: formatMonthLabel(monthPrefix)
			};
		}
		return null;
	}

	// Format "2026-04" -> "Apr 2026"
	function formatMonthLabel(monthPrefix: string): string {
		const [year, month] = monthPrefix.split('-');
		const d = new Date(parseInt(year), parseInt(month) - 1, 1);
		return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
	}

	// Format Date header "2026-07-12" -> "Jul 12, 2026"
	function formatDateHeader(dateStr: string): string {
		const d = new Date(dateStr + 'T00:00:00');
		return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
	}

	// Get human-friendly date sublabel (e.g. "Today", "Yesterday")
	function getDateSublabel(dateStr: string): string {
		const today = new Date();
		today.setHours(0, 0, 0, 0);

		const moveDate = new Date(dateStr + 'T00:00:00');
		moveDate.setHours(0, 0, 0, 0);

		const diffTime = today.getTime() - moveDate.getTime();
		const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

		if (!Number.isFinite(diffDays) || diffDays <= 0) return 'Today';
		if (diffDays === 1) return 'Yesterday';
		return `${diffDays} days ago`;
	}

	// Main Reactive Processing
	let processedMovements = $derived.by(() => {
		const list = rawMovements.map((m) => {
			const toDetails = parseMcb(m.toMonthlySubcategoryBudgetId ?? null);
			const fromDetails = parseMcb(m.fromMonthlySubcategoryBudgetId ?? null);

			const dateVal = m.moveStartedAt || m.moveAcceptedAt || getTodayDateStr();
			let dateStr = dateVal.slice(0, 10);
			if (dateVal.includes('T')) {
				const d = new Date(dateVal);
				const year = d.getFullYear();
				const month = String(d.getMonth() + 1).padStart(2, '0');
				const day = String(d.getDate()).padStart(2, '0');
				dateStr = `${year}-${month}-${day}`;
			}

			const member = m.performedByUserId ? membersMap[m.performedByUserId] : undefined;
			const userName = member ? member.name : 'Everyone';
			const userInitial = member ? member.initial : userName.trim().charAt(0).toUpperCase();

			return {
				id: m.id || m.entityId,
				amount: m.amount || 0,
				userName,
				userInitial,
				source: m.source || '',
				type: m.type || '',
				dateStr,
				timestamp: new Date(dateVal).getTime(),

				toCategoryId: toDetails?.categoryId || '',
				toCategoryName: categoryNameMap[toDetails?.categoryId || ''] || 'Category',
				toMonth: toDetails?.monthStr || '',
				toMonthLabel: toDetails?.monthLabel || '',

				fromCategoryId: fromDetails?.categoryId || null,
				fromCategoryName: fromDetails?.categoryId ? categoryNameMap[fromDetails.categoryId] : null,
				fromMonth: fromDetails?.monthStr || null,
				fromMonthLabel: fromDetails?.monthLabel || null,
				performedByUserId: m.performedByUserId
			};
		});

		// Sort: newest first
		return list.sort((a, b) => b.timestamp - a.timestamp);
	});

	// Filtered Movements
	let filteredMovements = $derived.by(() => {
		return processedMovements.filter((m) => {
			// 1. Member Filter
			if (selectedMemberId && m.performedByUserId !== selectedMemberId) {
				return false;
			}
			// 2. Type Filter (All, Moved, Assigned)
			if (activeFilter === 'moved' && m.fromCategoryId === null) {
				return false;
			}
			if (activeFilter === 'assigned' && m.fromCategoryId !== null) {
				return false;
			}
			return true;
		});
	});

	// Grouped by Day
	let groupedDays = $derived.by(() => {
		const groups: Record<string, typeof filteredMovements> = {};
		filteredMovements.forEach((m) => {
			if (!groups[m.dateStr]) {
				groups[m.dateStr] = [];
			}
			groups[m.dateStr].push(m);
		});

		return Object.keys(groups)
			.sort((a, b) => b.localeCompare(a))
			.map((dateStr) => ({
				dateStr,
				displayDate: formatDateHeader(dateStr),
				dateLabel: getDateSublabel(dateStr),
				rows: groups[dateStr]
			}));
	});

	function handleCategoryClick(catId: string, monthStr: string) {
		onSelectCategory(catId, monthStr);
		onClose();
	}

	type ProcessedMovement = (typeof processedMovements)[number];

	function isRevertible(row: ProcessedMovement): boolean {
		return row.performedByUserId === activeUserId && row.timestamp >= sessionStartTime;
	}

	async function getScopedMonthlyBudget(categoryId: string, month: string) {
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';
		const inMemory = budgetRepository.monthlyBudgets.find(
			(b) =>
				b.category_id === categoryId &&
				b.month === month &&
				(!activeBudgetId || !b.budget_id || b.budget_id === activeBudgetId)
		);
		if (inMemory) return inMemory;

		if (activeBudgetId) {
			const monthRecords = await db.monthly_budgets
				.where('[budget_id+month]')
				.equals([activeBudgetId, month])
				.toArray();
			return monthRecords.find((b) => b.category_id === categoryId);
		}

		return db.monthly_budgets.get([categoryId, month]);
	}

	async function handleRevertClick(row: ProcessedMovement) {
		if (isReverting || !row.toCategoryId || !row.toMonth) return;
		isReverting = true;
		try {
			if (row.fromCategoryId === null) {
				// Revert Assignment
				const budgetRecord = await getScopedMonthlyBudget(row.toCategoryId, row.toMonth);
				const currentBudgeted = budgetRecord?.budgeted || 0;
				const targetBudgeted = roundToCent(currentBudgeted - row.amount / 1000);

				await syncManager.updateBudget(
					row.toCategoryId,
					row.toMonth,
					targetBudgeted,
					row.toCategoryName
				);
			} else {
				// Revert Move/Transfer
				const fromMonth = row.fromMonth || row.toMonth;
				const [toBudgetRecord, fromBudgetRecord] = await Promise.all([
					getScopedMonthlyBudget(row.toCategoryId, row.toMonth),
					getScopedMonthlyBudget(row.fromCategoryId, fromMonth)
				]);

				const currentToBudgeted = toBudgetRecord?.budgeted || 0;
				const currentFromBudgeted = fromBudgetRecord?.budgeted || 0;

				const targetToBudgeted = roundToCent(currentToBudgeted - row.amount / 1000);
				const targetFromBudgeted = roundToCent(currentFromBudgeted + row.amount / 1000);

				await syncManager.bulkUpdateBudgets([
					{
						categoryId: row.toCategoryId,
						month: row.toMonth,
						newBudgeted: targetToBudgeted,
						categoryName: row.toCategoryName
					},
					{
						categoryId: row.fromCategoryId,
						month: fromMonth,
						newBudgeted: targetFromBudgeted,
						categoryName: row.fromCategoryName || 'Category'
					}
				]);
			}

			onClose();
		} catch (e: unknown) {
			log.error('recent_moves.revert_failed', e);
		} finally {
			isReverting = false;
		}
	}
</script>

<div class="custom-modal-overlay" role="presentation" onclick={onClose}>
	<div
		use:dialogFocusTrap={{ trapTab: true, restoreFocus: true, autoFocus: true }}
		class="custom-modal"
		role="dialog"
		aria-modal="true"
		aria-labelledby="recent-moves-modal-title"
		tabindex="-1"
		style={modalStyle}
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}
		}}
	>
		<div class="modal-content">
			<div class="recent-moves-refreshed">
				<!-- Modal Header -->
				<div class="recent-moves-header">
					<div>
						<h2 id="recent-moves-modal-title">Recent Moves</h2>
						<div class="recent-moves-member-filter-wrapper">
							<select
								bind:value={selectedMemberId}
								name="recent-moves-member-filter"
								aria-label="Filter recent moves by member"
								class="recent-moves-member-filter ghost-button primary"
							>
								<option value="">Everyone</option>
								{#each Object.entries(membersMap) as [id, member] (id)}
									<option value={id}>{member.name}</option>
								{/each}
							</select>
							<svg class="ynab-new-icon recent-moves-member-filter-icon" width="8" height="8">
								<use href="#icon_sprite_caret_down"></use>
							</svg>
						</div>
					</div>

					<div
						class="segmented-control textOnlyOption refreshed-recent-moves-filter-options"
						role="tablist"
					>
						<button
							onclick={() => (activeFilter = 'all')}
							onkeydown={(e) => handleFilterTabKeyDown(e, 0)}
							class="segmented-control-button {activeFilter === 'all' ? 'selected' : ''}"
							aria-selected={activeFilter === 'all'}
							role="tab"
							tabindex={activeFilter === 'all' ? 0 : -1}
							type="button"
						>
							All
						</button>
						<button
							onclick={() => (activeFilter = 'moved')}
							onkeydown={(e) => handleFilterTabKeyDown(e, 1)}
							class="segmented-control-button {activeFilter === 'moved' ? 'selected' : ''}"
							aria-selected={activeFilter === 'moved'}
							role="tab"
							tabindex={activeFilter === 'moved' ? 0 : -1}
							type="button"
						>
							Moved
						</button>
						<button
							onclick={() => (activeFilter = 'assigned')}
							onkeydown={(e) => handleFilterTabKeyDown(e, 2)}
							class="segmented-control-button {activeFilter === 'assigned' ? 'selected' : ''}"
							aria-selected={activeFilter === 'assigned'}
							role="tab"
							tabindex={activeFilter === 'assigned' ? 0 : -1}
							type="button"
						>
							Assigned
						</button>
					</div>
				</div>

				<!-- Scrollable Content -->
				<div id="js-recent-moves-day-sections">
					{#if loading}
						<div
							class="flex flex-col items-center justify-center gap-2 py-12 text-[var(--ynab-color-text-secondary)]"
						>
							<div
								class="h-5 w-5 animate-spin rounded-full border-2 border-[var(--ynab-color-accent)] border-t-transparent"
							></div>
							<div class="text-xs">Loading budget movements...</div>
						</div>
					{:else if error}
						<div class="p-4 py-12 text-center text-xs text-[var(--ynab-color-negative)]">
							{error}
						</div>
					{:else if groupedDays.length === 0}
						<div class="py-16 text-center text-xs text-[var(--ynab-color-text-secondary)]">
							No recent money movements found matching filters.
						</div>
					{:else}
						{#each groupedDays as day (day.dateStr)}
							<div class="recent-moves-day-section-refreshed">
								<!-- Day Header -->
								<div class="recent-moves-date-wrapper">
									<div class="recent-moves-date">{day.displayDate}</div>
									{#if day.dateLabel}
										<div class="recent-moves-date-label">{day.dateLabel}</div>
									{/if}
								</div>

								<!-- Rows -->
								<div class="flex flex-col">
									{#each day.rows as row, idx (row.id ? `${row.id}-${idx}` : idx)}
										<div class="refreshed-recent-moves-row-wrapper">
											<!-- Left Icon -->
											<div class="recent-moves-row-icon">
												<svg class="ynab-new-icon" width="16" height="16">
													<use href="#icon_sprite_plus_circle_fill"></use>
												</svg>
											</div>

											<!-- Middle Description -->
											<div class="recent-moves-row-content">
												{#if row.fromCategoryId === null}
													<!-- Assigned -->
													{row.userName} assigned
													<strong class="tabular-nums"
														>{formatCurrencyWithSymbol(row.amount / 1000)}</strong
													>
													<br />
													<span class="money-movement-direction-label">to</span>
													<button
														onclick={() => handleCategoryClick(row.toCategoryId, row.toMonth)}
														class="recent-moves-category-button toCategoryButton"
														type="button"
													>
														<span class="category-label-name">{row.toCategoryName}</span>
														<span class="category-label-month">{row.toMonthLabel}</span>
													</button>
												{:else}
													<!-- Moved -->
													{row.userName} moved
													<strong class="tabular-nums"
														>{formatCurrencyWithSymbol(row.amount / 1000)}</strong
													>
													<br />
													<span class="money-movement-direction-label">from</span>
													<button
														onclick={() =>
															handleCategoryClick(row.fromCategoryId || '', row.fromMonth || '')}
														class="recent-moves-category-button fromCategoryButton"
														type="button"
													>
														<span class="category-label-name">{row.fromCategoryName}</span>
														<span class="category-label-month">{row.fromMonthLabel}</span>
													</button>
													<span class="money-movement-direction-label">to</span>
													<button
														onclick={() => handleCategoryClick(row.toCategoryId, row.toMonth)}
														class="recent-moves-category-button toCategoryButton"
														type="button"
													>
														<span class="category-label-name">{row.toCategoryName}</span>
														<span class="category-label-month">{row.toMonthLabel}</span>
													</button>
												{/if}
											</div>

											<!-- Right Member Avatar / Revert Button -->
											<div class="recent-moves-row-avatar flex items-center gap-2">
												{#if isRevertible(row)}
													<button
														onclick={(e) => {
															e.stopPropagation();
															handleRevertClick(row);
														}}
														disabled={isReverting}
														class="recent-moves-revert-button ghost-button primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
														type="button"
														style="font-size: 10px; font-weight: 500; padding: 2px 6px; margin-right: 4px; border: 1px solid var(--ynab-border-default); border-radius: 4px; line-height: 1.2;"
													>
														Revert
													</button>
												{/if}
												<span
													class="family-member-avatar avatar-one family-member-avatar-small"
													role="presentation"
												>
													<span class="family-member-avatar-initial avatar-text-manager"
														>{row.userInitial}</span
													>
												</span>
											</div>
										</div>
									{/each}
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.custom-modal-overlay {
		position: absolute !important;
		top: 0 !important;
		left: 0 !important;
		right: 0 !important;
		bottom: 0 !important;
		background-color: var(
			--scrimDefault,
			color-mix(in srgb, var(--ynab-color-background) 60%, transparent)
		) !important;
		z-index: 2000 !important;
	}
	.custom-modal {
		background: var(--backgroundGroupedPrimary, var(--ynab-color-surface)) !important;
		border: 1px solid var(--separatorStrong, var(--ynab-border-default)) !important;
		border-radius: 8px !important;
		width: 460px;
		max-height: 75vh;
		display: flex;
		flex-direction: column;
		box-shadow:
			0 10px 30px color-mix(in srgb, var(--ynab-color-text-primary) 15%, transparent),
			0 1px 3px color-mix(in srgb, var(--ynab-color-text-primary) 8%, transparent) !important;
		overflow: hidden;
		z-index: 2001 !important;
	}
	.custom-modal :global(.modal-content) {
		display: flex !important;
		flex-direction: column !important;
		flex: 1 !important;
		min-height: 0 !important;
		max-height: 75vh !important;
	}
	.custom-modal :global(.recent-moves-refreshed) {
		display: flex !important;
		flex-direction: column !important;
		flex: 1 !important;
		min-height: 0 !important;
	}
	.custom-modal :global(#js-recent-moves-day-sections) {
		overflow-y: auto !important;
		flex: 1 !important;
		padding: 0 16px 16px 16px;
	}
</style>
