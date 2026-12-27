<script lang="ts">
	import {
		db,
		type Category,
		type MonthlyBudget,
		type MonthlyMetadata,
		type Transaction
	} from '$lib/db';
	import { syncManager } from '$lib/services/syncQueue.svelte';
	import { historyManager } from '$lib/services/history.svelte';
	import {
		formatCurrency,
		formatCurrencyWithSymbol,
		setCurrencyFormat,
		formatMonthHeader,
		parseCategoryNote,
		formatCategoryNote,
		getCustomTargetSignature,
		getGroupBudgetEvents,
		getGroupBudgetStatus,
		getGroupCompanionSettings,
		snapshotCategoryTarget,
		stripGroupTargetSettings,
		type GroupCompanionSettings,
		evaluateMathExpression,
		getTodayDateStr,
		getTrailing12Months
	} from '$lib/utils';

	import { emberSync } from '$lib/services/emberSync.svelte';
	import { createLogger } from '$lib/services/logger';
	import { subscribeBridgeMessage, type BridgeMessageDetail } from '$lib/services/bridgeBus';
	import GoalProgressBar from '$lib/components/GoalProgressBar.svelte';
	import BudgetCell from '$lib/components/BudgetCell.svelte';
	import RecentMovesModal from '$lib/components/RecentMovesModal.svelte';
	import MoveMoneyModal from '$lib/components/MoveMoneyModal.svelte';
	import EditCategoryModal from '$lib/components/EditCategoryModal.svelte';
	import AddCategoryModal from '$lib/components/AddCategoryModal.svelte';

	const log = createLogger('budgetPage');
	const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	import ActivityModal from '$lib/components/ActivityModal.svelte';
	import SettingsModal from '$lib/components/SettingsModal.svelte';
	import ReadyToAssignBanner from '$lib/components/ReadyToAssignBanner.svelte';
	import BudgetHeaderToolbar from '$lib/components/BudgetHeaderToolbar.svelte';
	import BudgetStatusOverlays from '$lib/components/BudgetStatusOverlays.svelte';
	import BulkSelectionInspector from '$lib/components/BulkSelectionInspector.svelte';
	import GroupInspectorPanel from '$lib/components/GroupInspectorPanel.svelte';
	import CategoryInspectorPanel from '$lib/components/CategoryInspectorPanel.svelte';
	import {
		roundToCent,
		getProgressPiePath,
		normalizeDateToYMD,
		parseTargetAmount,
		getAvailablePillClass,
		getAvailableTooltipText,
		computeCellTargetStatusEngine,
		computeInspectorTargetStatusEngine,
		calculateAutoAssignEngine,
		computeRemainingRtaUpdates,
		computeGroupBudgetedRemainingRta,
		buildGroupAggregateBudgetMap,
		computeGroupUnifiedTargetStatus,
		computeGroupRebalanceUpdates,
		applyDeficitCoverToProjectedAssignments,
		type GroupTargetStatus,
		type TargetStatusLike
	} from '$lib/services/targetAndAutoAssignEngine';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { budgetRepository } from '$lib/services/budgetRepository.svelte';
	import { settingsService } from '$lib/services/settingsService.svelte';
	import { fade } from 'svelte/transition';
	import { Tween } from 'svelte/motion';
	import { cubicOut, cubicInOut } from 'svelte/easing';
	import { onMount, tick, untrack } from 'svelte';

	function isAdvancedPlanActive(): boolean {
		if (!budgetRepository.isEmberSyncMode) return true;
		const container = document.getElementById('ynab-advanced-plan-container');
		return !!container && container.style.visibility === 'visible';
	}

	function handleWindowMousedownCapture(e: MouseEvent) {
		if (!isAdvancedPlanActive()) return;
		if (!isEditingNote && !isEditingGroupNote) return;
		const target = e.target as HTMLElement;
		if (!target.closest('.inspector-notes')) {
			if (isEditingNote) {
				saveCategoryNote();
				isEditingNote = false;
			}
			if (isEditingGroupNote) {
				if (inspectorGroupId) {
					void saveGroupSettings(inspectorGroupId, { note: groupNoteText });
				}
				isEditingGroupNote = false;
			}
		}
	}
	import {
		ChevronDown,
		ChevronRight,
		RefreshCw,
		Search,
		X,
		FileText,
		Layers,
		Zap
	} from '@lucide/svelte';

	let lastProgrammaticScrollLeft = -1;
	let scrollAnimationId: number | null = null;
	let inspectorOpenTimeout: ReturnType<typeof setTimeout> | null = null;
	let autoAlignTimeout: ReturnType<typeof setTimeout> | null = null;
	let deferredScrollTimeout: ReturnType<typeof setTimeout> | null = null;

	function scheduleDeferredScroll(callback: () => void, delayMs = 50) {
		if (deferredScrollTimeout) clearTimeout(deferredScrollTimeout);
		deferredScrollTimeout = setTimeout(() => {
			deferredScrollTimeout = null;
			callback();
		}, delayMs);
	}

	function cancelScrollAnimation() {
		if (scrollAnimationId !== null) {
			cancelAnimationFrame(scrollAnimationId);
			scrollAnimationId = null;
			isTransitioningView = false;
		}
	}

	function animateScroll(container: HTMLDivElement, target: number, duration = 400) {
		cancelScrollAnimation();

		const start = container.scrollLeft;
		const change = target - start;
		if (Math.abs(change) < 1) {
			container.scrollLeft = target;
			isTransitioningView = false;
			return;
		}

		const startTime = performance.now();

		function easeOutCubic(t: number) {
			return 1 - Math.pow(1 - t, 3);
		}

		function animate(currentTime: number) {
			const elapsed = currentTime - startTime;
			const progress = Math.min(elapsed / duration, 1);
			const easedProgress = easeOutCubic(progress);

			const currentPosition = start + change * easedProgress;
			lastProgrammaticScrollLeft = currentPosition;
			container.scrollLeft = currentPosition;

			if (progress < 1) {
				scrollAnimationId = requestAnimationFrame(animate);
			} else {
				isTransitioningView = false;
				scrollAnimationId = null;
			}
		}

		scrollAnimationId = requestAnimationFrame(animate);
	}

	function getScrollLeftForMonth(monthStr: string, customInspectorWidth?: number): number {
		if (viewMonthsCount === 1) return 0;
		if (!tableScrollContainer || !monthStr) return 0;
		const idx = allMonths.indexOf(monthStr);
		if (idx === -1) return 0;

		const currentInspectorWidth =
			customInspectorWidth !== undefined ? customInspectorWidth : activeInspectorWidth;
		const activeInspectorMonth = hasInspectorSelection
			? customInspectorWidth !== undefined
				? selectedMonth
				: inspectorMonth
			: null;

		const inspectorIdx = activeInspectorMonth ? allMonths.indexOf(activeInspectorMonth) : -1;
		const left =
			categoryColumnWidth +
			idx * animatedMonthWidth.current +
			(inspectorIdx !== -1 && inspectorIdx < idx ? currentInspectorWidth : 0);

		const visibleWidth = tableScrollContainer.clientWidth - categoryColumnWidth;
		const activeMonthInspectorWidth = activeInspectorMonth === monthStr ? currentInspectorWidth : 0;
		const hasInspector = activeMonthInspectorWidth > 0;

		let targetScroll: number;

		if (hasInspector && animatedMonthWidth.current + activeMonthInspectorWidth > visibleWidth) {
			// Combined width is wider than visible screen: split 50/50 centered
			const combinedWidth = animatedMonthWidth.current + activeMonthInspectorWidth;
			targetScroll =
				left + combinedWidth / 2 - tableScrollContainer.clientWidth / 2 - categoryColumnWidth / 2;
		} else if (!hasInspector && viewMonthsCount === 2) {
			// Special breakpoint: when exactly 2 months fit, align selected month to the right, previous month to the left
			targetScroll = left - animatedMonthWidth.current - categoryColumnWidth;
		} else {
			// Center the month's budget fields only, and let the inspector expand to the right
			targetScroll =
				left +
				animatedMonthWidth.current / 2 -
				tableScrollContainer.clientWidth / 2 -
				categoryColumnWidth / 2;

			if (hasInspector) {
				// Constrain the inspector's right edge within the right side of the window viewport
				const rightEdgeOfInspector = left + animatedMonthWidth.current + activeMonthInspectorWidth;
				const minScrollNeeded = rightEdgeOfInspector - tableScrollContainer.clientWidth;
				if (targetScroll < minScrollNeeded) {
					targetScroll = minScrollNeeded;
				}
			}
		}

		return targetScroll;
	}

	function scrollToMonth(monthStr: string, behavior: 'smooth' | 'auto' = 'smooth') {
		if (!tableScrollContainer || !monthStr) return;
		if (viewMonthsCount === 1) {
			tableScrollContainer.scrollLeft = 0;
			return;
		}
		if (isMobileMode && hasInspectorSelection) {
			// In mobile full-width mode, let the width expansion effect handle positioning
			return;
		}
		isTransitioningView = true;

		// Instantly update the debounced anchor month to force loadedMonths to update and render DOM
		debouncedAnchorMonthStr = monthStr;

		// Calculate the final scroll position assuming the inspector finishes its transition
		const targetInspectorWidth = hasInspectorSelection ? maxInspectorWidth : 0;
		const targetInspectorMonth = hasInspectorSelection ? selectedMonth : null;
		const finalScrollWidth =
			allMonths.length * animatedMonthWidth.current +
			categoryColumnWidth +
			(targetInspectorMonth ? maxInspectorWidth : 0);
		const maxScroll = finalScrollWidth - tableScrollContainer.clientWidth;

		const targetScrollLeft = Math.max(
			0,
			Math.min(maxScroll, getScrollLeftForMonth(monthStr, targetInspectorWidth))
		);
		lastProgrammaticScrollLeft = targetScrollLeft;

		if (behavior === 'smooth') {
			animateScroll(tableScrollContainer, targetScrollLeft, 280);
		} else {
			cancelScrollAnimation();
			isTransitioningView = true;
			// Wait for Svelte DOM to apply new columns from the debounced anchor change
			tick().then(() => {
				if (tableScrollContainer) {
					// Recalculate targetScrollLeft based on the settled DOM/dimensions
					const freshTargetInspectorWidth = hasInspectorSelection ? maxInspectorWidth : 0;
					const freshTargetInspectorMonth = hasInspectorSelection ? selectedMonth : null;
					const freshFinalScrollWidth =
						allMonths.length * animatedMonthWidth.current +
						categoryColumnWidth +
						(freshTargetInspectorMonth ? maxInspectorWidth : 0);
					const freshMaxScroll = freshFinalScrollWidth - tableScrollContainer.clientWidth;

					const freshTargetScrollLeft = Math.max(
						0,
						Math.min(freshMaxScroll, getScrollLeftForMonth(monthStr, freshTargetInspectorWidth))
					);

					lastProgrammaticScrollLeft = freshTargetScrollLeft;
					tableScrollContainer.scrollLeft = freshTargetScrollLeft;
				}
				tick().then(() => {
					isTransitioningView = false;
				});
			});
		}
	}

	// 1. Reactive state populated directly from budgetRepository (Svelte 5 Runes)
	let categories = $derived(budgetRepository.categories);
	let categoryByIdMap = $derived.by(() => {
		const map = new Map<string, Category>();
		for (const c of categories) {
			map.set(c.category_id, c);
		}
		return map;
	});
	let groups = $derived(budgetRepository.groups);
	let monthlyBudgets = $derived(budgetRepository.monthlyBudgets);
	let syncQueue = $derived(budgetRepository.syncQueue);
	let monthlyBudgetedTotals = $derived(budgetRepository.monthlyBudgetedTotals);
	let monthlyOverspendingTotals = $derived(budgetRepository.monthlyOverspendingTotals);
	let monthlyMetadataList = $derived(budgetRepository.monthlyMetadataList);
	let uncategorizedTransactions = $derived(budgetRepository.uncategorizedTransactions);

	// 1.1 Derive Uncategorized Transactions Month Stats
	let uncategorizedMonthStats = $derived.by(() => {
		const stats: Record<string, { activity: number; balance: number }> = {};
		for (const m of allMonths) {
			stats[m] = { activity: 0, balance: 0 };
		}
		for (const tx of uncategorizedTransactions) {
			if (!tx.date) continue;
			const month = tx.date.slice(0, 7) + '-01';
			if (stats[month]) {
				stats[month].activity += tx.amount;
			}
		}
		// Since uncategorized balance does not roll over, balance is equal to activity for each month
		for (const m of allMonths) {
			stats[m].balance = stats[m].activity;
		}
		return stats;
	});

	let showUncategorizedRow = $derived.by(() => {
		for (const m of visibleMonths) {
			if (Math.abs(uncategorizedMonthStats[m]?.activity || 0) > 0.001) {
				return true;
			}
		}
		return false;
	});

	let monthlyMetadataMap = $derived.by(() => {
		const map = new Map<string, MonthlyMetadata>();
		for (const item of monthlyMetadataList) {
			map.set(item.month, item);
		}
		return map;
	});

	// Compute a map of `${category_id}_${month}` -> sum of scheduled transaction amounts
	let scheduledCategoryMonthSums = $derived.by(() => {
		const sums = new Map<string, number>();
		if (!settingsService.enableScheduledInActivity) {
			return sums;
		}
		for (const tx of budgetRepository.scheduledTransactions) {
			if (!tx.category_id || !tx.date || tx.deleted) continue;
			// Convert YYYY-MM-DD date to YYYY-MM-01 month string
			const month = tx.date.slice(0, 7) + '-01';
			const key = `${tx.category_id}_${month}`;
			sums.set(key, (sums.get(key) || 0) + tx.amount);
		}
		return sums;
	});

	class OverlayBudgetMap extends Map<string, MonthlyBudget> {
		readonly #base: ReadonlyMap<string, MonthlyBudget>;
		readonly #overrides: ReadonlyMap<string, MonthlyBudget> | null;

		constructor(
			base: ReadonlyMap<string, MonthlyBudget>,
			overrides: ReadonlyMap<string, MonthlyBudget> | null = null
		) {
			super();
			this.#base = base;
			this.#overrides = overrides && overrides.size > 0 ? overrides : null;
		}

		override get(key: string): MonthlyBudget | undefined {
			if (this.#overrides) {
				const hit = this.#overrides.get(key);
				if (hit !== undefined) return hit;
			}
			return this.#base.get(key);
		}

		override has(key: string): boolean {
			return (this.#overrides?.has(key) ?? false) || this.#base.has(key);
		}

		override get size(): number {
			if (!this.#overrides) return this.#base.size;
			let extra = 0;
			for (const k of this.#overrides.keys()) {
				if (!this.#base.has(k)) extra++;
			}
			return this.#base.size + extra;
		}
	}

	// Raw monthly budgets lookup map backed directly by budgetRepository's incrementally maintained Map
	// Wrapping in O(1) OverlayBudgetMap preserves Svelte 5 identity invalidation without cloning 20k entries.
	let rawMonthlyBudgetsMap = $derived.by((): Map<string, MonthlyBudget> => {
		void budgetRepository.fullRefreshRev;
		void budgetRepository.categoryBudgetRevs;
		void monthlyBudgets;
		return new OverlayBudgetMap(budgetRepository.monthlyBudgetsByKey);
	});

	// Compute only the sparse scheduled-transaction overrides + per-category signatures
	let scheduledOverlayData = $derived.by(() => {
		const emptyOverrides = new Map<string, MonthlyBudget>();
		const emptyPerCatSig = new Map<string, string>();
		if (!settingsService.enableScheduledInActivity || scheduledCategoryMonthSums.size === 0) {
			return { overrides: emptyOverrides, perCatSig: emptyPerCatSig };
		}

		// Start propagation at the earliest month present in scheduled sums and only scan
		// categories that actually have scheduled transactions.
		let earliestSchedMonth = '';
		const scheduledCatIds = new Set<string>();
		for (const key of scheduledCategoryMonthSums.keys()) {
			const sepIdx = key.lastIndexOf('_');
			if (sepIdx <= 0) continue;
			const catId = key.slice(0, sepIdx);
			const month = key.slice(sepIdx + 1);
			scheduledCatIds.add(catId);
			if (!earliestSchedMonth || month < earliestSchedMonth) {
				earliestSchedMonth = month;
			}
		}
		if (!earliestSchedMonth || scheduledCatIds.size === 0) {
			return { overrides: emptyOverrides, perCatSig: emptyPerCatSig };
		}

		const sortedMonths = allMonths
			.filter((m) => m >= earliestSchedMonth)
			.sort((a, b) => a.localeCompare(b));
		if (sortedMonths.length === 0) {
			return { overrides: emptyOverrides, perCatSig: emptyPerCatSig };
		}

		const overrides = new Map<string, MonthlyBudget>();
		const perCatSig = new Map<string, string>();
		const baseMap = rawMonthlyBudgetsMap;

		for (const c of categories) {
			if (!scheduledCatIds.has(c.category_id)) continue;
			let prevRawBalance = 0;
			let prevAdj = 0;
			let isFirstMonth = true;
			const sigParts: string[] = [];

			for (const m of sortedMonths) {
				const key = `${c.category_id}_${m}`;
				const b = baseMap.get(key) || {
					category_id: c.category_id,
					month: m,
					budgeted: 0,
					activity: 0,
					balance: 0
				};

				const schedSum = scheduledCategoryMonthSums.get(key) || 0;

				let startDiff = 0;
				if (isFirstMonth) {
					isFirstMonth = false;
				} else {
					// Rollover starting balance difference due to previous month's scheduled adjustments
					startDiff = Math.max(0, prevRawBalance) - Math.max(0, prevRawBalance - prevAdj);
				}

				// The adjustment in this month is the starting difference minus the new scheduled transactions
				const currentAdj = startDiff - schedSum;
				if (currentAdj !== 0 || schedSum !== 0) {
					const adjustedActivity = roundToCent(b.activity + schedSum);
					const endingBalance = roundToCent(b.balance - currentAdj);
					overrides.set(key, {
						...b,
						activity: adjustedActivity,
						balance: endingBalance,
						_scheduledAdjusted: true
					} as MonthlyBudget);
					sigParts.push(`${m}:${adjustedActivity},${endingBalance}`);
				}

				prevRawBalance = b.balance;
				prevAdj = currentAdj;
			}

			if (sigParts.length > 0) {
				perCatSig.set(c.category_id, sigParts.join('|'));
			}
		}

		return { overrides, perCatSig };
	});

	// Fast O(1) derived lookup map adjusted for scheduled transactions without cloning the base 20k Map
	let budgetLookupMap = $derived.by((): Map<string, MonthlyBudget> => {
		const base = rawMonthlyBudgetsMap;
		if (scheduledOverlayData.overrides.size === 0) {
			return base;
		}
		return new OverlayBudgetMap(
			budgetRepository.monthlyBudgetsByKey,
			scheduledOverlayData.overrides
		);
	});

	let syncQueueLookupMap = $derived.by(() => {
		const map = new Map<string, 'pending' | 'syncing' | 'failed'>();
		for (const item of syncQueue) {
			map.set(`${item.category_id}_${item.month}`, item.status);
		}
		return map;
	});

	// Active Ready to Assign popover month toggle state
	let activeRtaPopupMonth = $state<string | null>(null);
	let rtaPopupShowTransactions = $state(false);
	let rtaPopupTransactions = $state<
		Array<{
			id?: string;
			accountId?: string | null;
			accountName?: string;
			date: string;
			payee: string;
			memo: string;
			amount: number;
			isScheduled?: boolean;
		}>
	>([]);
	let rtaPopupLoading = $state(false);

	// Track which category groups are collapsed
	let collapsedGroups = $state<Record<string, boolean>>({});
	let isHiddenGroupLoading = $state(false);
	let isHiddenGroupLoaded = $state(false);
	let hiddenGroupTimeout: ReturnType<typeof setTimeout> | null = null;

	function isGroupCollapsed(groupId: string): boolean {
		if (collapsedGroups[groupId] !== undefined) {
			return collapsedGroups[groupId];
		}
		return groupId === 'hidden_group_virtual';
	}

	function getGroupCategories(groupId: string): Category[] {
		if (groupId === 'hidden_group_virtual') {
			const hiddenGroupIds = new Set(
				groups.filter((g) => g.hidden && !g.deleted).map((g) => g.group_id)
			);
			return categories.filter((c) => !c.deleted && (c.hidden || hiddenGroupIds.has(c.group_id)));
		}
		return categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
	}

	function getVisibleCategories(): Category[] {
		const hiddenGroupIds = new Set(
			groups.filter((g) => g.hidden || g.deleted).map((g) => g.group_id)
		);
		return categories.filter(
			(c) => !c.deleted && !c.hidden && c.group_id !== 'internal' && !hiddenGroupIds.has(c.group_id)
		);
	}

	// Quick search filter for category names
	let searchQuery = $state('');

	// 1.7 Interactive calculator and keyboard math state
	let activeEditingCell = $state<{ categoryId: string; month: string } | null>(null);
	let activeEditingGroupCell = $state<{ groupId: string; month: string } | null>(null);
	let currentExpression = $state('');

	// 1.8 Auto-Assign selection and calculation states
	let selectedMonth = $state<string | null>(null);
	let selectedCategoryIds = $state<Set<string>>(new Set());
	let selectedGroupId = $state<string | null>(null);
	let hasInspectorSelection = $derived(
		(selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth !== null
	);
	let isAssigningInProgress = $state(false);

	// Target Settings & Editor states (Read-only status HUD active)
	let isTargetSectionOpen = $state(true);
	let isAutoAssignSectionOpen = $state(true);
	let currentTheme = $state<'light' | 'dark' | 'system'>('system');
	let targetThemeColor = $state<'light' | 'dark'>('dark');
	let activeAssignModalMonth = $state<string | null>(null);
	let activeNoteModalMonth = $state<string | null>(null);
	let editingNoteText = $state<string>('');
	let showSettingsModal = $state(false);
	let showRecentMovesModal = $state(false);

	$effect(() => {
		if (import.meta.env.DEV && typeof window !== 'undefined') {
			const debugWin = window as unknown as Record<string, unknown>;
			debugWin.budgetRepository = budgetRepository;
			debugWin.syncManager = syncManager;
		}
		const savedTheme = localStorage.getItem('ynab-companion-theme') as
			| 'light'
			| 'dark'
			| 'system'
			| null;
		if (savedTheme) {
			currentTheme = savedTheme;
		}
	});

	$effect(() => {
		localStorage.setItem('ynab-companion-theme', currentTheme);

		const applyTheme = (theme: 'light' | 'dark' | 'system') => {
			const root =
				document.getElementById('ynab-advanced-plan-container') || document.documentElement;
			root.classList.remove('light', 'dark');

			let resolvedTheme: 'light' | 'dark';
			if (theme === 'system') {
				if (document.body && document.body.classList.contains('theme-dark')) {
					resolvedTheme = 'dark';
				} else if (document.body && document.body.classList.contains('theme-light')) {
					resolvedTheme = 'light';
				} else {
					const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
					resolvedTheme = prefersDark ? 'dark' : 'light';
				}
			} else {
				resolvedTheme = theme;
			}

			root.classList.add(resolvedTheme);
			root.setAttribute('data-theme', resolvedTheme);
			targetThemeColor = resolvedTheme;
		};

		applyTheme(currentTheme);

		if (currentTheme === 'system') {
			const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
			const handler = () => applyTheme('system');
			mediaQuery.addEventListener('change', handler);

			const bodyObserver = new MutationObserver(() => applyTheme('system'));
			bodyObserver.observe(document.body, {
				attributes: true,
				attributeFilter: ['class']
			});

			return () => {
				mediaQuery.removeEventListener('change', handler);
				bodyObserver.disconnect();
			};
		}
	});

	let tableWrapperHeight = $state(0);
	let tableWrapperWidth = $state(0);
	let tableScrollContainer = $state<HTMLDivElement | null>(null);
	let tableHeaderHeight = $state(150);
	let monthHeaderRowHeight = $state(146);

	let immediateIncomeId = $state('');
	let deferredIncomeId = $state('');
	let incomeCategoryIds = $derived([immediateIncomeId, deferredIncomeId].filter(Boolean));

	function syncIncomeCategoryIdsFromStorage(budgetId?: string) {
		const bid = budgetId || emberSync.activeBudgetId;
		immediateIncomeId =
			(bid
				? localStorage.getItem(`ynab_immediate_income_category_id_${bid}`)
				: localStorage.getItem('ynab_immediate_income_category_id')) || '';
		deferredIncomeId =
			(bid
				? localStorage.getItem(`ynab_deferred_income_category_id_${bid}`)
				: localStorage.getItem('ynab_deferred_income_category_id')) || '';
	}

	$effect(() => {
		const activeId = emberSync.activeBudgetId;
		void budgetRepository.dbVersion;
		syncIncomeCategoryIdsFromStorage(activeId);
	});

	// 1.5 Viewport Window & Pagination States (for 15-Year / 180 Months Scale)
	const today = new Date();
	const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;

	function getInitialMonthFromUrl(): string | null {
		if (typeof window === 'undefined') return null;
		const match = window.location.pathname.match(/\/budget\/(\d{4})(\d{2})/i);
		if (match) {
			const year = parseInt(match[1], 10);
			const month = parseInt(match[2], 10);
			if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
				return `${match[1]}-${match[2]}-01`;
			}
		}
		return null;
	}

	let allMonths = $derived(budgetRepository.allMonths);
	let isInitialLoading = $state(true);
	let isExtensionUpdateBannerDismissed = $state(false);
	let showExtensionUpdateBanner = $derived(
		emberSync.extensionUpdateRequired && !isExtensionUpdateBannerDismissed
	);

	// Month Picker dropdown popup state
	let showMonthPicker = $state(false);
	let pickerYear = $state(new Date().getFullYear());

	let minPickerYear = $derived(
		allMonths.length > 0 ? parseInt(allMonths[0].split('-')[0]) : new Date().getFullYear()
	);
	let maxPickerYear = $derived(
		allMonths.length > 0
			? parseInt(allMonths[allMonths.length - 1].split('-')[0])
			: new Date().getFullYear()
	);

	function toggleMonthPicker() {
		if (showMonthPicker) {
			showMonthPicker = false;
		} else {
			if (anchorMonthStr) {
				const y = parseInt(anchorMonthStr.split('-')[0]);
				if (!isNaN(y)) {
					pickerYear = y;
				}
			} else {
				pickerYear = new Date().getFullYear();
			}
			showMonthPicker = true;
		}
	}

	function prevPickerYear() {
		if (pickerYear > minPickerYear) {
			pickerYear -= 1;
		}
	}

	function nextPickerYear() {
		if (pickerYear < maxPickerYear) {
			pickerYear += 1;
		}
	}

	let emberSyncStatus = $state(emberSync.status);
	let emberSyncError = $state(emberSync.errorMessage);

	const handleEmberSyncStatusChange: NonNullable<typeof emberSync.onStatusChange> = (
		status,
		errorMsg
	) => {
		emberSyncStatus = status;
		emberSyncError = errorMsg;
	};
	emberSync.onStatusChange = handleEmberSyncStatusChange;

	$effect(() => {
		const ready = categories.length > 0 && groups.length > 0 && allMonths.length > 0;

		if (!ready) {
			isInitialLoading = true;
			hasAutoAligned = false;
			return;
		}

		if (budgetRepository.isEmberSyncMode) {
			const targetMonths =
				requiredLoadingMonths.length > 0 ? requiredLoadingMonths : [currentMonthStr];
			const hasRequiredMonths =
				targetMonths.length > 0 &&
				targetMonths.every(
					(m) =>
						monthlyMetadataMap.has(m) || budgetRepository.monthlyBudgets.some((b) => b.month === m)
				);
			const isDone =
				emberSync.isInitialBackfillComplete ||
				(hasRequiredMonths &&
					(monthlyMetadataMap.size > 0 || budgetRepository.monthlyBudgets.length > 0));
			if (emberSyncStatus === 'ready' && isDone) {
				isInitialLoading = false;
			} else if (
				categories.length > 0 &&
				groups.length > 0 &&
				budgetRepository.monthlyBudgets.length > 0
			) {
				// We already have categories and monthly budgets in memory; keep UI interactive and avoid splash flicker during background syncs
				isInitialLoading = false;
			} else {
				isInitialLoading = true;
				hasAutoAligned = false;
			}
		} else {
			const syncReady = syncManager.isInitialSyncComplete;
			if (syncReady) {
				isInitialLoading = false;
			} else {
				isInitialLoading = true;
				hasAutoAligned = false;
			}
		}

		// In extension mode, if the Ember store reported an error, stop showing the loading screen
		// and let the error message render inside the app body.
		if (budgetRepository.isEmberSyncMode && emberSyncStatus === 'error') {
			isInitialLoading = false;
		}
	});

	let preferredCategoryColumnWidth = $state(260);
	const minCategoryColWidth = 180;
	let maxCategoryColWidth = $derived(Math.max(260, Math.min(520, tableWrapperWidth / 3)));
	let categoryColumnWidth = $derived(
		Math.max(minCategoryColWidth, Math.min(preferredCategoryColumnWidth, maxCategoryColWidth))
	);

	let recentMovesScrollInterval: ReturnType<typeof setInterval> | null = null;
	let cleanupCategoryResize: (() => void) | null = null;

	function clearRecentMovesScrollInterval() {
		if (recentMovesScrollInterval !== null) {
			clearInterval(recentMovesScrollInterval);
			recentMovesScrollInterval = null;
		}
	}

	onMount(() => {
		const stored = localStorage.getItem('ynab_category_column_width');
		if (stored) {
			const parsed = parseInt(stored, 10);
			if (!isNaN(parsed) && parsed >= minCategoryColWidth) {
				preferredCategoryColumnWidth = parsed;
			}
		}

		return () => {
			cancelScrollAnimation();
			if (scrollDebounceTimeout) {
				clearTimeout(scrollDebounceTimeout);
				scrollDebounceTimeout = null;
			}
			if (snapTimeout) {
				clearTimeout(snapTimeout);
				snapTimeout = null;
			}
			if (hiddenGroupTimeout) {
				clearTimeout(hiddenGroupTimeout);
				hiddenGroupTimeout = null;
			}
			if (inspectorOpenTimeout) {
				clearTimeout(inspectorOpenTimeout);
				inspectorOpenTimeout = null;
			}
			if (autoAlignTimeout) {
				clearTimeout(autoAlignTimeout);
				autoAlignTimeout = null;
			}
			if (deferredScrollTimeout) {
				clearTimeout(deferredScrollTimeout);
				deferredScrollTimeout = null;
			}
			clearRecentMovesScrollInterval();
			cleanupCategoryResize?.();
			if (emberSync.onStatusChange === handleEmberSyncStatusChange) {
				emberSync.onStatusChange = undefined;
			}
		};
	});

	function handleCategoryResizeStart(e: MouseEvent) {
		e.preventDefault();
		e.stopPropagation();
		cleanupCategoryResize?.();

		const startX = e.clientX;
		const startWidth = categoryColumnWidth;

		function onMouseMove(moveEvent: MouseEvent) {
			const deltaX = moveEvent.clientX - startX;
			preferredCategoryColumnWidth = Math.max(
				minCategoryColWidth,
				Math.min(startWidth + deltaX, maxCategoryColWidth)
			);
		}

		function cleanup() {
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('mouseup', onMouseUp);
			if (cleanupCategoryResize === cleanup) {
				cleanupCategoryResize = null;
			}
		}

		function onMouseUp() {
			localStorage.setItem('ynab_category_column_width', preferredCategoryColumnWidth.toString());
			cleanup();
		}

		cleanupCategoryResize = cleanup;
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mouseup', onMouseUp);
	}

	function handleCategoryResizeTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		cleanupCategoryResize?.();

		const startX = e.touches[0].clientX;
		const startWidth = categoryColumnWidth;

		function onTouchMove(moveEvent: TouchEvent) {
			if (moveEvent.touches.length !== 1) return;
			const deltaX = moveEvent.touches[0].clientX - startX;
			preferredCategoryColumnWidth = Math.max(
				minCategoryColWidth,
				Math.min(startWidth + deltaX, maxCategoryColWidth)
			);
		}

		function cleanup() {
			window.removeEventListener('touchmove', onTouchMove);
			window.removeEventListener('touchend', onTouchEnd);
			if (cleanupCategoryResize === cleanup) {
				cleanupCategoryResize = null;
			}
		}

		function onTouchEnd() {
			localStorage.setItem('ynab_category_column_width', preferredCategoryColumnWidth.toString());
			cleanup();
		}

		cleanupCategoryResize = cleanup;
		window.addEventListener('touchmove', onTouchMove, { passive: false });
		window.addEventListener('touchend', onTouchEnd);
	}

	let viewMonthsCount = $derived.by(() => {
		if (tableWrapperWidth === 0) return 6;
		const available = tableWrapperWidth - categoryColumnWidth;
		const calculated = Math.floor(available / 360);
		return Math.max(1, Math.min(6, calculated));
	});
	let anchorMonthStr = $state(getInitialMonthFromUrl() || currentMonthStr);
	let isTransitioningView = $state(false);
	let isLayoutReflowing = $state(false);
	let hasAutoAligned = $state(false);
	let sliderValue = $derived(allMonths.indexOf(anchorMonthStr));

	// Animation transition states for closing column smoothly
	let inspectorMonth = $state<string | null>(null);
	let inspectorCategoryIds = $state<Set<string>>(new Set());
	let inspectorGroupId = $state<string | null>(null);

	// Target form editor state
	let isTargetEditMode = $state(false);
	let targetFrequency = $state<'weekly' | 'monthly' | 'yearly' | 'custom'>('monthly');
	let targetFormAmount = $state('');
	let targetFormDayOfWeek = $state(6); // 0 = Sunday, 6 = Saturday (default Saturday)
	let targetFormDayOfMonth = $state<number | null>(null); // null = Last day
	let targetFormDate = $state(''); // YYYY-MM-DD format
	let targetFormBehavior = $state<'refill' | 'set_aside' | 'capped_set_aside' | 'balance'>(
		'refill'
	);
	let targetFormCapAmount = $state('');
	let targetFormRepeat = $state(true);
	let targetFormCadenceFreq = $state(1); // 1..11
	let targetFormCadenceUnit = $state<1 | 2>(1); // 1 = Month, 2 = Year
	let targetFormCreationMonth = $state<string | null>(null); // YYYY-MM
	let targetOriginalCreationMonth = $state<string | null>(null); // YYYY-MM

	// Collapse state for Available Balance section
	let isAvailableBalanceSectionOpen = $state(true);
	let isEditingNote = $state(false);
	let isMouseOverNotesCard = $state(false);

	// Category Notes editor states
	let editingNoteValue = $state('');
	let activeDraftCategoryId = $state('');

	const selectedCategory = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1) return null;
		const selId = Array.from(inspectorCategoryIds)[0];
		return categories.find((c) => c.category_id === selId) || null;
	});

	$effect(() => {
		if (selectedCategory) {
			const selId = selectedCategory.category_id;
			if (activeDraftCategoryId !== selId) {
				const parsed = parseCategoryNote(selectedCategory.note);
				editingNoteValue = parsed.userNote;
				activeDraftCategoryId = selId;
				isTargetEditMode = false;
			}
		} else {
			editingNoteValue = '';
			activeDraftCategoryId = '';
			isTargetEditMode = false;
		}
	});

	async function saveCategoryNote() {
		if (!selectedCategory) return;

		const catName = selectedCategory.name;
		const catId = selectedCategory.category_id;

		const parsed = parseCategoryNote(selectedCategory.note);
		const combinedNote = formatCategoryNote(editingNoteValue, parsed.settings);

		await syncManager.updateNote(catId, combinedNote.trim() || null, catName);
	}

	async function saveMonthNote(monthStr: string) {
		const noteVal = editingNoteText.trim() || null;
		activeNoteModalMonth = null;
		await syncManager.updateMonthNote(monthStr, noteVal);
	}

	let cashSpending = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return 0;
		const selId = Array.from(inspectorCategoryIds)[0];
		const budgetForMonth = budgetLookupMap.get(`${selId}_${inspectorMonth}`);
		if (!budgetForMonth) return 0;
		if (budgetForMonth.cash_outflows !== undefined && budgetForMonth.cash_outflows !== null) {
			return budgetForMonth.cash_outflows;
		}
		const rawBudget = rawMonthlyBudgetsMap.get(`${selId}_${inspectorMonth}`);
		return rawBudget ? rawBudget.activity : 0;
	});

	let creditSpending = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return 0;
		const selId = Array.from(inspectorCategoryIds)[0];
		const budgetForMonth = budgetLookupMap.get(`${selId}_${inspectorMonth}`);
		if (!budgetForMonth) return 0;
		if (budgetForMonth.credit_outflows !== undefined && budgetForMonth.credit_outflows !== null) {
			return budgetForMonth.credit_outflows;
		}
		return 0;
	});

	let inspectorScheduledActivity = $derived.by(() => {
		if (
			!settingsService.enableScheduledInActivity ||
			inspectorCategoryIds.size !== 1 ||
			!inspectorMonth
		) {
			return 0;
		}
		const selId = Array.from(inspectorCategoryIds)[0];
		return scheduledCategoryMonthSums.get(`${selId}_${inspectorMonth}`) || 0;
	});

	let upcomingTransactionsForCategory = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return [];
		const selId = Array.from(inspectorCategoryIds)[0];
		const monthPrefix = inspectorMonth.slice(0, 7);
		return budgetRepository.scheduledTransactions.filter(
			(tx) => !tx.deleted && tx.category_id === selId && tx.date && tx.date.startsWith(monthPrefix)
		);
	});

	let upcomingTotal = $derived(
		upcomingTransactionsForCategory.reduce((sum, tx) => sum + (tx.amount || 0), 0)
	);

	let upcomingCount = $derived(upcomingTransactionsForCategory.length);

	function openEditTargetMode(status?: TargetStatusLike | null, isGroup: boolean = false) {
		const targetStatus = status || (isGroup ? inspectorGroupTargetStatus : selectedTargetStatus);
		const category = isGroup
			? targetStatus?.category
			: targetStatus?.category || selectedCategory;

		const hasTarget = targetStatus ? targetStatus.hasTarget : !!(category && category.goal_type);

		if (!hasTarget) {
			targetFrequency = 'monthly';
			targetFormAmount = '';
			targetFormCapAmount = '';
			targetFormDayOfWeek = 6;
			targetFormDayOfMonth = null;
			targetFormDate = '';
			targetFormBehavior = 'refill';
			targetFormRepeat = true;
			targetFormCadenceFreq = 1;
			targetFormCadenceUnit = 1;
			targetFormCreationMonth = null;
			targetOriginalCreationMonth = null;
		} else if (targetStatus?.isCappedTarget || targetStatus?.goal_type === 'CAPPED_MF') {
			const rawCreatedOn =
				targetStatus?.goal_created_on ||
				targetStatus?.goal_creation_month ||
				category?.goal_created_on ||
				category?.goal_creation_month;
			targetOriginalCreationMonth = rawCreatedOn ? String(rawCreatedOn).slice(0, 7) : null;
			targetFormCreationMonth = targetOriginalCreationMonth;

			const periodVal = targetStatus?.perPeriodTarget ?? 0;
			const capVal = targetStatus?.goal_balance_cap ?? targetStatus?.goal_target ?? 0;
			targetFormAmount = periodVal > 0 && !isNaN(periodVal) ? formatCurrency(periodVal) : '';
			targetFormCapAmount = capVal > 0 && !isNaN(capVal) ? formatCurrency(capVal) : '';

			const cadence = targetStatus?.goal_cadence ?? 1;
			const goalDay = targetStatus?.goal_day ?? null;
			if (cadence === 2) {
				targetFrequency = 'weekly';
				targetFormDayOfWeek =
					typeof goalDay === 'number' && goalDay >= 0 && goalDay <= 6 ? goalDay : 6;
			} else {
				targetFrequency = 'monthly';
				targetFormDayOfMonth = typeof goalDay === 'number' ? goalDay : null;
			}
			targetFormBehavior = 'capped_set_aside';
		} else {
			targetFormCapAmount = '';
			const rawCreatedOn =
				targetStatus?.goal_created_on ||
				targetStatus?.goal_creation_month ||
				category?.goal_created_on ||
				category?.goal_creation_month;
			targetOriginalCreationMonth = rawCreatedOn ? String(rawCreatedOn).slice(0, 7) : null;
			targetFormCreationMonth = targetOriginalCreationMonth;

			const targetVal =
				targetStatus?.perPeriodTarget ?? category?.goal_target ?? targetStatus?.goal_target;
			targetFormAmount = targetVal != null && !isNaN(targetVal) ? formatCurrency(targetVal) : '';

			const cadence = targetStatus?.goal_cadence ?? category?.goal_cadence;
			const cadenceFreq =
				targetStatus?.goal_cadence_frequency ?? category?.goal_cadence_frequency ?? 1;
			const goalType = targetStatus?.goal_type ?? category?.goal_type;
			const rawDate =
				targetStatus?.raw_goal_target_month ||
				category?.goal_target_month ||
				targetStatus?.goal_target_month;
			const targetMonth = normalizeDateToYMD(rawDate);
			const goalDay = targetStatus?.goal_day ?? category?.goal_day;
			const needsWhole = !!(
				targetStatus?.goal_needs_whole_amount ?? category?.goal_needs_whole_amount
			);

			if (cadence === 2) {
				// Weekly
				targetFrequency = 'weekly';
				targetFormDayOfWeek =
					typeof goalDay === 'number' && goalDay >= 0 && goalDay <= 6 ? goalDay : 6;
				targetFormBehavior = needsWhole ? 'set_aside' : 'refill';
			} else if (
				(cadence === 13 && cadenceFreq === 1) ||
				(targetMonth &&
					(cadence === null || cadence === undefined) &&
					goalType !== 'TB' &&
					goalType !== 'MF')
			) {
				// Yearly (cadence 13 with frequency 1)
				targetFrequency = 'yearly';
				targetFormDate = targetMonth || '';
				if (!targetFormDate) {
					const baseMonth = inspectorMonth || currentMonthStr || getTodayDateStr().slice(0, 7);
					const [y, m] = baseMonth.split('-').map(Number);
					const nextY = isNaN(y) ? new Date().getFullYear() + 1 : y + 1;
					const nextM = isNaN(m) ? 1 : m;
					targetFormDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
				}
				if (goalType === 'TBD') {
					targetFormBehavior = 'balance';
				} else if (needsWhole) {
					targetFormBehavior = 'set_aside';
				} else {
					targetFormBehavior = 'refill';
				}
			} else if (
				cadence === 0 ||
				(cadence === 1 && (cadenceFreq > 1 || !!targetMonth)) ||
				(cadence && cadence >= 3)
			) {
				// Custom (one-time cadence 0, multi-month cadence 1 with freq>1 or due date, legacy 3..12, multi-year 13/14)
				targetFrequency = 'custom';
				targetFormDate = targetMonth || '';
				if (!targetFormDate) {
					const baseMonth = inspectorMonth || currentMonthStr || getTodayDateStr().slice(0, 7);
					const [y, m] = baseMonth.split('-').map(Number);
					const nextY = isNaN(y) ? new Date().getFullYear() : y;
					const nextM = isNaN(m) ? 1 : m;
					targetFormDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
				}
				if (goalType === 'TBD') {
					targetFormBehavior = 'balance';
				} else if (needsWhole) {
					targetFormBehavior = 'set_aside';
				} else {
					targetFormBehavior = 'refill';
				}
				if (cadence === 0) {
					targetFormRepeat = false;
					targetFormCadenceUnit = 1;
					targetFormCadenceFreq = 1;
				} else if (cadence === 13) {
					targetFormRepeat = true;
					targetFormCadenceUnit = 2; // Year
					targetFormCadenceFreq = cadenceFreq > 1 ? cadenceFreq : 1;
				} else if (cadence === 14) {
					targetFormRepeat = true;
					targetFormCadenceUnit = 2; // Year (biennial)
					targetFormCadenceFreq = 2;
				} else if (cadence === 1) {
					targetFormRepeat = true;
					targetFormCadenceUnit = 1; // Month
					targetFormCadenceFreq = Math.max(1, cadenceFreq);
				} else {
					// Legacy fixed presets 3..12 -> (cadence - 1) months
					targetFormRepeat = true;
					targetFormCadenceUnit = 1; // Month
					targetFormCadenceFreq = Math.max(1, cadence - 1);
				}
			} else {
				// Monthly
				targetFrequency = 'monthly';
				targetFormDayOfMonth = typeof goalDay === 'number' ? goalDay : null;
				if (goalType === 'TB') {
					targetFormBehavior = 'balance';
				} else if (goalType === 'MF') {
					targetFormBehavior = 'set_aside';
				} else {
					targetFormBehavior = needsWhole ? 'set_aside' : 'refill';
				}
			}
		}
		if (isGroup) {
			editingGroupTarget = true;
		} else {
			isTargetEditMode = true;
		}
	}

	function setTargetFrequency(freq: 'weekly' | 'monthly' | 'yearly' | 'custom') {
		targetFrequency = freq;
		const activeTargetStatus = inspectorGroupId ? inspectorGroupTargetStatus : selectedTargetStatus;
		const activeTargetCategory = inspectorGroupId
			? activeTargetStatus?.category
			: selectedCategory;
		if ((freq === 'yearly' || freq === 'custom') && targetFormBehavior === 'capped_set_aside') {
			targetFormBehavior = 'set_aside';
		}
		if (freq === 'yearly') {
			if (!targetFormDate) {
				const existingDate = normalizeDateToYMD(
					activeTargetStatus?.raw_goal_target_month ||
						activeTargetCategory?.goal_target_month ||
						activeTargetStatus?.goal_target_month
				);
				if (existingDate) {
					targetFormDate = existingDate;
				} else {
					const baseMonth = inspectorMonth || currentMonthStr || getTodayDateStr().slice(0, 7);
					const [y, m] = baseMonth.split('-').map(Number);
					const nextY = isNaN(y) ? new Date().getFullYear() + 1 : y + 1;
					const nextM = isNaN(m) ? 1 : m;
					targetFormDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
				}
			}
		} else if (freq === 'custom') {
			if (!targetFormDate) {
				const existingDate = normalizeDateToYMD(
					activeTargetStatus?.raw_goal_target_month ||
						activeTargetCategory?.goal_target_month ||
						activeTargetStatus?.goal_target_month
				);
				if (existingDate) {
					targetFormDate = existingDate;
				} else {
					const baseMonth = inspectorMonth || currentMonthStr || getTodayDateStr().slice(0, 7);
					const [y, m] = baseMonth.split('-').map(Number);
					const nextY = isNaN(y) ? new Date().getFullYear() : y;
					const nextM = isNaN(m) ? 1 : m;
					targetFormDate = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
				}
			}
		} else if (freq === 'weekly') {
			if (targetFormDayOfWeek === undefined || targetFormDayOfWeek === null) {
				targetFormDayOfWeek = activeTargetCategory?.goal_day ?? 6;
			}
			if (targetFormBehavior === 'balance') {
				targetFormBehavior = 'refill';
			}
		} else if (freq === 'monthly') {
			if (targetFormDayOfMonth === undefined) {
				targetFormDayOfMonth = activeTargetCategory?.goal_day ?? null;
			}
		}
	}

	function sanitizeTargetAmountInput(raw: string): string {
		return raw.replace(/[^0-9.,+\-*/() ]/g, '');
	}

	function formatTargetAmountOnBlur(raw: string): string | null {
		if (!raw.trim()) return null;
		const num = parseTargetAmount(raw);
		return !isNaN(num) && num >= 0 ? formatCurrency(num) : null;
	}

	function handleTargetAmountInput(e: Event & { currentTarget: HTMLInputElement }) {
		targetFormAmount = sanitizeTargetAmountInput(e.currentTarget.value);
	}

	function handleTargetAmountBlur() {
		const formatted = formatTargetAmountOnBlur(targetFormAmount);
		if (formatted !== null) {
			targetFormAmount = formatted;
		}
	}

	function handleTargetAmountKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			handleTargetAmountBlur();
			(e.currentTarget as HTMLInputElement)?.blur();
		}
	}

	function handleTargetCapAmountInput(e: Event & { currentTarget: HTMLInputElement }) {
		targetFormCapAmount = sanitizeTargetAmountInput(e.currentTarget.value);
	}

	function handleTargetCapAmountBlur() {
		const formatted = formatTargetAmountOnBlur(targetFormCapAmount);
		if (formatted !== null) {
			targetFormCapAmount = formatted;
		}
	}

	function handleTargetCapAmountKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			handleTargetCapAmountBlur();
			(e.currentTarget as HTMLInputElement)?.blur();
		}
	}

	async function saveTarget() {
		if (inspectorCategoryIds.size !== 1) return;
		const categoryId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === categoryId);
		if (!category) return;

		const amount = roundToCent(parseTargetAmount(targetFormAmount));
		if (isNaN(amount) || amount < 0) return;

		const normalizedCurrentMonth =
			currentMonthStr.length === 7 ? `${currentMonthStr}-01` : `${currentMonthStr.slice(0, 7)}-01`;
		const effectiveMonth = inspectorMonth
			? `${inspectorMonth.slice(0, 7)}-01`
			: normalizedCurrentMonth;

		const parsedNote = parseCategoryNote(category.note);
		const existingCustomTarget = parsedNote.settings.customTarget ?? null;
		const existingCreatedOn =
			category.goal_created_on ||
			category.goal_creation_month ||
			(existingCustomTarget?.startMonth ? `${existingCustomTarget.startMonth}-01` : null);
		const normalizedFormCreationMonth = targetFormCreationMonth
			? `${targetFormCreationMonth.slice(0, 7)}-01`
			: null;
		const normalizedOriginalCreationMonth = targetOriginalCreationMonth
			? `${targetOriginalCreationMonth.slice(0, 7)}-01`
			: null;

		if (
			(targetFrequency === 'monthly' || targetFrequency === 'weekly') &&
			targetFormBehavior === 'capped_set_aside'
		) {
			const capAmount = roundToCent(parseTargetAmount(targetFormCapAmount));
			if (amount <= 0 || isNaN(capAmount) || capAmount <= 0) return;

			const createdOn =
				normalizedFormCreationMonth &&
				normalizedFormCreationMonth !== normalizedOriginalCreationMonth
					? normalizedFormCreationMonth
					: existingCreatedOn
						? `${existingCreatedOn.slice(0, 7)}-01`
						: effectiveMonth;

			const existingSnoozed = existingCustomTarget?.snoozedMonths ?? [];
			parsedNote.settings.customTarget = {
				type: 'CAPPED_MF',
				cadence: targetFrequency,
				amount,
				cap: capAmount,
				startMonth: createdOn.slice(0, 7),
				day: targetFrequency === 'weekly' ? targetFormDayOfWeek : targetFormDayOfMonth,
				...(existingSnoozed.length > 0 ? { snoozedMonths: existingSnoozed } : {})
			};

			const nextNote = formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
			const noteChanged = nextNote !== (category.note ?? null);
			const shouldClearNativeTarget = Boolean(category.goal_type);
			const groupCats = categories.filter(
				(c) => c.group_id === category.group_id && !c.hidden && !c.deleted
			);
			const parentHasGroupTarget = !!getGroupCompanionSettings(groupCats).groupTargetType;

			if (parentHasGroupTarget) {
				stripGroupTargetSettings(parsedNote.settings);
				delete parsedNote.settings.savedTargetBeforeGroup;
				const updatedEditedNote =
					formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
				const siblingRestores = buildRestoreGroupTargetsBatch(category.group_id, categoryId);
				await syncManager.bulkUpdateTargetsAndNotes([
					...siblingRestores,
					{
						categoryId,
						categoryName: category.name,
						note: { value: updatedEditedNote },
						...(shouldClearNativeTarget
							? {
									target: {
										goalType: null,
										goalTarget: null,
										goalTargetMonth: null,
										goalNeedsWholeAmount: null,
										goalCadence: null,
										goalCadenceFrequency: null,
										goalDay: null,
										goalCreatedOn: null
									}
								}
							: {})
					}
				]);
			} else if (noteChanged || shouldClearNativeTarget) {
				await syncManager.updateTargetAndNote({
					categoryId,
					categoryName: category.name,
					...(noteChanged ? { note: { value: nextNote } } : {}),
					...(shouldClearNativeTarget
						? {
								target: {
									goalType: null,
									goalTarget: null,
									goalTargetMonth: null,
									goalNeedsWholeAmount: null,
									goalCadence: null,
									goalCadenceFrequency: null,
									goalDay: null,
									goalCreatedOn: null
								}
							}
						: {})
				});
			}

			isTargetEditMode = false;
			return;
		}

		let goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null = null;
		let goalTargetMonth: string | null = null;
		let goalNeedsWholeAmount: boolean | null = false;
		let goalCadence: number | null = null;
		let goalCadenceFrequency: number | null = null;
		let goalDay: number | null = null;

		const normalizedTargetDate = targetFormDate ? normalizeDateToYMD(targetFormDate) : null;

		if (targetFrequency === 'weekly') {
			goalType = 'NEED';
			goalCadence = 2;
			goalCadenceFrequency = 1;
			goalDay = targetFormDayOfWeek;
			goalNeedsWholeAmount = targetFormBehavior === 'set_aside';
		} else if (targetFrequency === 'monthly') {
			goalCadence = 1;
			goalCadenceFrequency = 1;
			goalDay = targetFormDayOfMonth;
			if (targetFormBehavior === 'balance') {
				goalType = 'TB';
				goalNeedsWholeAmount = false;
			} else if (targetFormBehavior === 'set_aside') {
				goalType = 'NEED';
				goalNeedsWholeAmount = true;
			} else {
				goalType = 'NEED';
				goalNeedsWholeAmount = false;
			}
		} else if (targetFrequency === 'yearly') {
			goalCadence = 13;
			goalCadenceFrequency = 1;
			goalTargetMonth = normalizedTargetDate;
			if (targetFormBehavior === 'balance') {
				goalType = 'TBD';
				goalNeedsWholeAmount = false;
			} else if (targetFormBehavior === 'set_aside') {
				goalType = 'NEED';
				goalNeedsWholeAmount = true;
			} else {
				goalType = 'NEED';
				goalNeedsWholeAmount = false;
			}
		} else if (targetFrequency === 'custom') {
			goalTargetMonth = normalizedTargetDate;
			if (targetFormBehavior === 'balance') {
				goalType = 'TBD';
				goalNeedsWholeAmount = false;
			} else if (targetFormBehavior === 'set_aside') {
				goalType = 'NEED';
				goalNeedsWholeAmount = true;
			} else {
				goalType = 'NEED';
				goalNeedsWholeAmount = false;
			}
			if (targetFormRepeat) {
				if (targetFormCadenceUnit === 2) {
					goalCadence = 13;
					goalCadenceFrequency = Math.max(1, targetFormCadenceFreq);
				} else {
					goalCadence = 1;
					goalCadenceFrequency = Math.max(1, targetFormCadenceFreq);
				}
			} else {
				goalCadence = 0;
				goalCadenceFrequency = 1;
			}
		}

		let createdOn: string;
		const existingTargetMonth = normalizeDateToYMD(category.goal_target_month);
		if (
			normalizedFormCreationMonth &&
			normalizedFormCreationMonth !== normalizedOriginalCreationMonth
		) {
			createdOn = normalizedFormCreationMonth;
		} else if (!existingCreatedOn) {
			createdOn = effectiveMonth;
		} else if (
			goalCadence === 0 &&
			goalTargetMonth &&
			goalTargetMonth !== existingTargetMonth &&
			effectiveMonth.slice(0, 7).localeCompare(existingCreatedOn.slice(0, 7)) > 0
		) {
			// Advancing a non-repeating target's due date while viewing a later month starts the new target cycle in that month
			createdOn = effectiveMonth;
		} else {
			createdOn = normalizedFormCreationMonth || `${existingCreatedOn.slice(0, 7)}-01`;
		}

		let cleanedNoteUpdate: { value: string | null } | undefined;
		if (existingCustomTarget) {
			delete parsedNote.settings.customTarget;
			const cleanedNote =
				formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
			if (cleanedNote !== (category.note ?? null)) {
				cleanedNoteUpdate = { value: cleanedNote };
			}
		}

		const groupCats = categories.filter(
			(c) => c.group_id === category.group_id && !c.hidden && !c.deleted
		);
		const parentHasGroupTarget = !!getGroupCompanionSettings(groupCats).groupTargetType;

		if (parentHasGroupTarget) {
			stripGroupTargetSettings(parsedNote.settings);
			delete parsedNote.settings.savedTargetBeforeGroup;
			const updatedEditedNote =
				formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
			const siblingRestores = buildRestoreGroupTargetsBatch(category.group_id, categoryId);
			await syncManager.bulkUpdateTargetsAndNotes([
				...siblingRestores,
				{
					categoryId,
					categoryName: category.name,
					target: {
						goalType,
						goalTarget: amount,
						goalTargetMonth,
						goalNeedsWholeAmount,
						goalCadence,
						goalCadenceFrequency,
						goalDay,
						goalCreatedOn: createdOn
					},
					note: { value: updatedEditedNote }
				}
			]);
		} else {
			await syncManager.updateTargetAndNote({
				categoryId,
				categoryName: category.name,
				target: {
					goalType,
					goalTarget: amount,
					goalTargetMonth,
					goalNeedsWholeAmount,
					goalCadence,
					goalCadenceFrequency,
					goalDay,
					goalCreatedOn: createdOn
				},
				...(cleanedNoteUpdate ? { note: cleanedNoteUpdate } : {})
			});
		}

		isTargetEditMode = false;
	}

	async function deleteTarget() {
		if (inspectorCategoryIds.size !== 1) return;
		const categoryId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === categoryId);
		if (!category) return;

		const parsedNote = parseCategoryNote(category.note);
		let cleanedNoteUpdate: { value: string | null } | undefined;
		if (parsedNote.settings.customTarget) {
			delete parsedNote.settings.customTarget;
			const cleanedNote =
				formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
			if (cleanedNote !== (category.note ?? null)) {
				cleanedNoteUpdate = { value: cleanedNote };
			}
		}

		const shouldClearNativeTarget = Boolean(category.goal_type);
		if (cleanedNoteUpdate || shouldClearNativeTarget) {
			await syncManager.updateTargetAndNote({
				categoryId,
				categoryName: category.name,
				...(cleanedNoteUpdate ? { note: cleanedNoteUpdate } : {}),
				...(shouldClearNativeTarget
					? {
							target: {
								goalType: null,
								goalTarget: null,
								goalTargetMonth: null,
								goalNeedsWholeAmount: null,
								goalCadence: null,
								goalCadenceFrequency: null,
								goalDay: null,
								goalCreatedOn: null
							}
						}
					: {})
			});
		}

		isTargetEditMode = false;
	}

	async function toggleSnooze(event?: Event) {
		if (event) event.preventDefault();
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return;

		const isCurrentMonth = inspectorMonth.slice(0, 7) === currentMonthStr.slice(0, 7);
		if (!isCurrentMonth) return;

		const categoryId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === categoryId);
		if (!category) return;

		if (selectedTargetStatus?.isCustomTarget) {
			const parsedNote = parseCategoryNote(category.note);
			if (!parsedNote.settings.customTarget) return;
			const monthYm = inspectorMonth.slice(0, 7);
			const existing = parsedNote.settings.customTarget.snoozedMonths ?? [];
			const nextSnoozed = existing.includes(monthYm)
				? existing.filter((m) => m !== monthYm)
				: [...existing, monthYm].sort((a, b) => a.localeCompare(b));
			parsedNote.settings.customTarget = {
				...parsedNote.settings.customTarget,
				snoozedMonths: nextSnoozed
			};
			const nextNote = formatCategoryNote(parsedNote.userNote, parsedNote.settings).trim() || null;
			await syncManager.updateNote(categoryId, nextNote, category.name);
			return;
		}

		const budgetForMonth = rawMonthlyBudgetsMap.get(`${categoryId}_${inspectorMonth}`);
		const currentlySnoozed = !!budgetForMonth?.goal_snoozed_at;

		await syncManager.snoozeTarget(categoryId, inspectorMonth, !currentlySnoozed, category.name);
	}

	function handleGroupNoteKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			saveGroupSettings(inspectorGroupId!, { note: groupNoteText });
			const textarea = e.currentTarget as HTMLTextAreaElement;
			if (textarea) textarea.blur();
		}
	}

	// Create a Svelte 5 Tween for the inspector column width
	const animatedInspectorWidth = new Tween(0, {
		duration: 220,
		easing: cubicOut
	});

	// Create a Svelte 5 Tween for the month column width (resizes smoothly between 3M and 6M+)
	const animatedMonthWidth = new Tween(350, {
		duration: 300,
		easing: cubicInOut
	});

	let maxInspectorWidth = $derived(
		tableWrapperWidth < 1280 ? Math.max(300, (tableWrapperWidth - categoryColumnWidth) / 2) : 360
	);

	let targetInspectorWidth = $derived(hasInspectorSelection ? maxInspectorWidth : 0);

	let isMobileMode = $derived(
		(viewMonthsCount === 1 || tableWrapperWidth < 1280) &&
			(hasInspectorSelection || animatedInspectorWidth.current > 0)
	);

	let activeInspectorWidth = $derived(
		isMobileMode ? targetInspectorWidth : animatedInspectorWidth.current
	);

	let targetMonthWidth = $derived(
		tableWrapperWidth < 1280
			? targetInspectorWidth > 0
				? Math.max(300, tableWrapperWidth - categoryColumnWidth - targetInspectorWidth)
				: Math.max(360, (tableWrapperWidth - categoryColumnWidth) / viewMonthsCount)
			: Math.max(360, (tableWrapperWidth - categoryColumnWidth) / viewMonthsCount)
	);

	$effect(() => {
		animatedMonthWidth.set(targetMonthWidth, {
			duration: isMobileMode || isTransitioningView || isLayoutReflowing ? 0 : 300
		});
	});

	let lastWrapperWidth = 0;
	$effect(() => {
		const currentWidth = tableWrapperWidth;
		if (currentWidth > 0 && currentWidth !== lastWrapperWidth) {
			lastWrapperWidth = currentWidth;
			isLayoutReflowing = true;
			// Wait for Svelte DOM layout to settle, then snap scroll to anchor month
			tick().then(() => {
				if (anchorMonthStr) {
					scrollToMonth(anchorMonthStr, 'auto');
				}
				tick().then(() => {
					isLayoutReflowing = false;
				});
			});
		}
	});

	let lastKnownScrollLeft = $state(0);
	let lastKnownScrollTop = 0;
	let lastKnownClientWidth = 0;
	let lastKnownClientHeight = 0;
	let lastActiveInspectorMonth = $state<string | null>(null);

	$effect(() => {
		if (selectedMonth) {
			lastActiveInspectorMonth = selectedMonth;
		}
	});

	let debouncedAnchorMonthStr = $state(untrack(() => anchorMonthStr));
	let scrollDebounceTimeout: ReturnType<typeof setTimeout> | null = null;
	let isUserScrolling = $state(false);
	let snapTimeout: ReturnType<typeof setTimeout> | null = null;

	$effect(() => {
		const currentAnchor = anchorMonthStr;
		if (!currentAnchor) return;

		if (isTransitioningView || lastProgrammaticScrollLeft !== -1 || viewMonthsCount === 1) {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			debouncedAnchorMonthStr = currentAnchor;
		} else {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			scrollDebounceTimeout = setTimeout(() => {
				scrollDebounceTimeout = null;
				untrack(() => {
					debouncedAnchorMonthStr = currentAnchor;
				});
			}, 200);
		}
	});

	function snapToClosestMonth() {
		if (viewMonthsCount === 1 || !tableScrollContainer) return;
		if (isUserScrolling || isTransitioningView) {
			return;
		}

		const currentScroll = tableScrollContainer.scrollLeft;

		let closestMonth = allMonths[0];
		let minDiff = Infinity;

		for (const month of allMonths) {
			const target = getScrollLeftForMonth(month);
			const diff = Math.abs(currentScroll - target);
			if (diff < minDiff) {
				minDiff = diff;
				closestMonth = month;
			}
		}

		const finalTarget = getScrollLeftForMonth(closestMonth);

		if (Math.abs(currentScroll - finalTarget) > 2) {
			isTransitioningView = true;
			animateScroll(tableScrollContainer, finalTarget, 300);
		}
	}

	function handleScrollEnd() {
		isUserScrolling = false;
		if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
		debouncedAnchorMonthStr = anchorMonthStr;

		if (snapTimeout) clearTimeout(snapTimeout);
		snapTimeout = setTimeout(() => {
			snapTimeout = null;
			snapToClosestMonth();
		}, 500);
	}

	$effect(() => {
		if (
			(isMobileMode || viewMonthsCount === 1) &&
			anchorMonthStr &&
			selectedMonth &&
			selectedMonth !== anchorMonthStr
		) {
			selectedMonth = anchorMonthStr;
		}
	});

	$effect(() => {
		// Run this effect ONLY when the animated column width changes (resizing columns)
		void animatedMonthWidth.current;

		untrack(() => {
			const activeMonth = anchorMonthStr;
			if (activeMonth && tableScrollContainer && !isTransitioningView && !isMobileMode) {
				tableScrollContainer.scrollLeft = getScrollLeftForMonth(activeMonth);
			}
		});
	});

	$effect(() => {
		// Lock scroll target in mobile full-width mode
		if (isMobileMode && tableScrollContainer && lastActiveInspectorMonth) {
			lastProgrammaticScrollLeft = 0;
			tableScrollContainer.scrollLeft = 0;
		}
	});

	$effect(() => {
		const isVisible =
			(selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth !== null;
		untrack(() => {
			if (inspectorOpenTimeout) {
				clearTimeout(inspectorOpenTimeout);
				inspectorOpenTimeout = null;
			}
			if (isVisible) {
				inspectorMonth = selectedMonth;
				inspectorCategoryIds = new Set(selectedCategoryIds);
				inspectorGroupId = selectedGroupId;
				const duration = isMobileMode ? 0 : 220;

				if (isMobileMode) {
					// Instantly set width on mobile synchronously to avoid layout thrashing and flashing
					animatedInspectorWidth.set(maxInspectorWidth, { duration: 0 });
				} else {
					// Defer start of open width tween to allow Svelte DOM updates and browser layout to settle
					inspectorOpenTimeout = setTimeout(() => {
						inspectorOpenTimeout = null;
						if ((selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth) {
							animatedInspectorWidth.set(maxInspectorWidth, { duration });
						}
					}, 50);
				}
			} else {
				const duration = isMobileMode ? 0 : 220;
				isTransitioningView = true;

				// Smoothly scroll to keep the anchor month centered as the inspector closes
				if (anchorMonthStr && tableScrollContainer && !isMobileMode) {
					scrollToMonth(anchorMonthStr, 'smooth');
				}

				if (isMobileMode) {
					// Instantly set width on mobile synchronously to avoid layout thrashing and flashing
					animatedInspectorWidth.set(0, { duration: 0 }).then(() => {
						inspectorMonth = null;
						inspectorCategoryIds = new Set();
						inspectorGroupId = null;
						isTransitioningView = false;
					});
				} else {
					animatedInspectorWidth.set(0, { duration }).then(() => {
						if (animatedInspectorWidth.current === 0) {
							inspectorMonth = null;
							inspectorCategoryIds = new Set();
							inspectorGroupId = null;
						}
						isTransitioningView = false;
					});
				}
			}
		});
	});

	let liveCalculationResult = $derived.by(() => {
		if (!currentExpression) return null;
		return evaluateMathExpression(currentExpression);
	});

	let isMathModeActive = $derived.by(() => {
		if (!activeEditingCell || !currentExpression) return false;
		// Ignore simple positive/negative numbers
		if (/^-?\d*\.?\d*$/.test(currentExpression.trim())) {
			return false;
		}
		return /[+\-*/]/.test(currentExpression);
	});

	// Moved 1.5 Viewport Window & Pagination States block up to resolve block scope variable issues.

	// Dynamic sliding window of months to query and load budget data (buffered active month +/- 12 months)
	let loadedMonths = $state<string[]>([]);

	$effect(() => {
		if (allMonths.length === 0) {
			loadedMonths = [];
			return;
		}

		const activeMonth = debouncedAnchorMonthStr;
		const anchorIdx = allMonths.indexOf(activeMonth);

		// Load a tight horizontal buffer around the viewport to keep rendered DOM cell count small
		const targetSize = viewMonthsCount === 1 ? 13 : Math.min(11, viewMonthsCount + 4);
		const maxAvailableSize = Math.min(allMonths.length, targetSize);

		if (anchorIdx === -1) {
			untrack(() => {
				if (loadedMonths.length !== maxAvailableSize) {
					loadedMonths = allMonths.slice(0, maxAvailableSize);
				}
			});
			return;
		}

		untrack(() => {
			const currentStartIdx = loadedMonths.length > 0 ? allMonths.indexOf(loadedMonths[0]) : -1;
			const currentEndIdx =
				loadedMonths.length > 0 ? allMonths.indexOf(loadedMonths[loadedMonths.length - 1]) : -1;

			// Re-center if layout width changed, range is uninitialized, or anchor is too close to boundaries
			const edgeBuffer = Math.max(2, Math.min(3, viewMonthsCount));
			const needsReCenter =
				loadedMonths.length !== maxAvailableSize ||
				currentStartIdx === -1 ||
				currentEndIdx === -1 ||
				(anchorIdx - currentStartIdx < edgeBuffer && currentStartIdx > 0) ||
				(currentEndIdx - anchorIdx < edgeBuffer && currentEndIdx < allMonths.length - 1);

			if (needsReCenter) {
				const beforeCount = Math.floor((targetSize - 1) / 2);
				let start = Math.max(0, anchorIdx - beforeCount);
				let end = Math.min(allMonths.length, start + targetSize);
				if (end - start < targetSize) {
					start = Math.max(0, end - targetSize);
				}
				loadedMonths = allMonths.slice(start, end);
			}
		});
	});

	// All months in the bounded timeline are rendered in the grid
	let visibleMonths = $derived(
		viewMonthsCount === 1 || isMobileMode ? (anchorMonthStr ? [anchorMonthStr] : []) : loadedMonths
	);

	let requiredLoadingMonths = $derived.by(() => {
		const defaultAnchor = anchorMonthStr || currentMonthStr;
		const base = visibleMonths.length > 0 ? visibleMonths : defaultAnchor ? [defaultAnchor] : [];
		if (base.length === 0) return [];

		const sorted = [...base].sort();
		const earliest = sorted[0];
		const latest = sorted[sorted.length - 1];

		const set = new Set<string>(base);

		if (earliest && earliest.includes('-')) {
			let [earliestY, earliestM] = earliest.split('-').map(Number);
			for (let i = 1; i <= 2; i++) {
				let m = earliestM - i;
				let y = earliestY;
				while (m < 1) {
					m += 12;
					y--;
				}
				set.add(`${y}-${String(m).padStart(2, '0')}-01`);
			}
		}

		if (latest && latest.includes('-')) {
			let [latestY, latestM] = latest.split('-').map(Number);
			for (let i = 1; i <= 2; i++) {
				let m = latestM + i;
				let y = latestY;
				while (m > 12) {
					m -= 12;
					y++;
				}
				set.add(`${y}-${String(m).padStart(2, '0')}-01`);
			}
		}

		return Array.from(set).sort();
	});

	let leftSpacerWidth = $derived.by(() => {
		if (viewMonthsCount === 1 || isMobileMode) return 0;
		if (allMonths.length === 0 || loadedMonths.length === 0) return 0;
		const startIdx = allMonths.indexOf(loadedMonths[0]);
		return startIdx > 0 ? startIdx * animatedMonthWidth.current : 0;
	});

	let rightSpacerWidth = $derived.by(() => {
		if (viewMonthsCount === 1 || isMobileMode) return 0;
		if (allMonths.length === 0 || loadedMonths.length === 0) return 0;
		const startIdx = allMonths.indexOf(loadedMonths[0]);
		const remaining = allMonths.length - startIdx - loadedMonths.length;
		return remaining > 0 ? remaining * animatedMonthWidth.current : 0;
	});

	// Auto-populate mock data on initial load if database is empty (dev preview only)
	$effect(() => {
		if (!import.meta.env.DEV) return;
		if (budgetRepository.isEmberSyncMode) return; // Never load mock data in extension sync mode
		budgetRepository.getCategoryCount().then((count) => {
			// Safeguard against async race: re-verify sync mode before loading mock data
			if (budgetRepository.isEmberSyncMode) return;
			if (count === 0) {
				void handleResetMockData();
			}
		});
	});

	// Capture-phase keydown handler for CTRL+A/CMD+A to bypass YNAB's native app capture
	$effect(() => {
		const handleKeyDownCapture = (e: KeyboardEvent) => {
			if (!isAdvancedPlanActive()) return;
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !e.altKey) {
				if (
					showSettingsModal ||
					showRecentMovesModal ||
					showMoveMoneyModal ||
					showEditCategoryModal ||
					showAddCategoryModal ||
					showTxModal
				) {
					return;
				}
				const targetEl = e.target instanceof HTMLElement ? e.target : null;
				if (
					targetEl &&
					(targetEl.isContentEditable || targetEl.closest('[role="dialog"], .modal-overlay'))
				) {
					return;
				}
				const isInputFocused =
					document.activeElement instanceof HTMLInputElement ||
					document.activeElement instanceof HTMLTextAreaElement;
				if (isInputFocused) {
					e.preventDefault();
					e.stopImmediatePropagation();
					(document.activeElement as HTMLInputElement | HTMLTextAreaElement).select();
				} else {
					e.preventDefault();
					e.stopImmediatePropagation();
					const monthStr = selectedMonth || anchorMonthStr || currentMonthStr;
					handleSelectAllMonth(monthStr, true);
				}
			}
		};
		window.addEventListener('keydown', handleKeyDownCapture, true);
		return () => {
			window.removeEventListener('keydown', handleKeyDownCapture, true);
		};
	});

	// Moved currentMonthStr block up to top of script scope to use it in state initialization

	let hoveredMonthVal = $state<string | null>(null);
	let hoverTooltipX = $state(0);
	let isHoveringSlider = $state(false);

	function handleSliderMouseMove(event: MouseEvent) {
		const container = event.currentTarget as HTMLDivElement;
		const rect = container.getBoundingClientRect();
		const clientX = event.clientX;

		hoverTooltipX = clientX - rect.left;

		const slider = container.querySelector('input[type="range"]') as HTMLInputElement;
		if (!slider) return;

		const sliderRect = slider.getBoundingClientRect();
		// Account for WebKit/Blink default range slider thumb padding (~8px half-width of a 16px thumb)
		// to ensure the hover tooltip matches the browser's native range click mapping exactly.
		const thumbWidth = 16;
		const activeWidth = sliderRect.width - thumbWidth;
		const relativeX = clientX - sliderRect.left - thumbWidth / 2;
		let pct = activeWidth > 0 ? relativeX / activeWidth : 0;
		if (pct < 0) pct = 0;
		if (pct > 1) pct = 1;

		const hoveredIndex = Math.round(pct * (allMonths.length - 1));
		const targetMonth = allMonths[hoveredIndex];
		if (targetMonth) {
			hoveredMonthVal = formatMonthHeader(targetMonth);
		}
	}

	function jumpToCurrentMonth() {
		if (isTransitioningView) return;
		const todayIdx = getTodayIndex();
		const todayMonth = allMonths[todayIdx];
		if (todayMonth) {
			anchorMonthStr = todayMonth;
			if (selectedMonth) {
				selectedMonth = todayMonth;
			}
			budgetRepository.ensureMonthLoaded(todayMonth);
			scrollToMonth(todayMonth, 'smooth');
		}
	}
	function stepMonth(dir: number) {
		if (isTransitioningView) return;
		const idx = allMonths.indexOf(anchorMonthStr);
		if (idx !== -1 && idx + dir >= 0 && idx + dir < allMonths.length) {
			const targetMonth = allMonths[idx + dir];
			anchorMonthStr = targetMonth;
			if (selectedMonth) {
				selectedMonth = targetMonth;
			}
			budgetRepository.ensureMonthLoaded(targetMonth);
			scrollToMonth(targetMonth, 'smooth');
		}
	}
	function selectMonth(mStr: string) {
		if (allMonths.includes(mStr)) {
			anchorMonthStr = mStr;
			if (selectedMonth) {
				selectedMonth = mStr;
			}
			budgetRepository.ensureMonthLoaded(mStr);
			scrollToMonth(mStr, 'auto');
			showMonthPicker = false;
		}
	}
	let scrubberMax = $derived(allMonths.length > 0 ? allMonths.length - 1 : 0);
	const sessionStartTime = Date.now();

	const canUndo = $derived(historyManager.canUndo);
	const canRedo = $derived(historyManager.canRedo);

	function undo() {
		historyManager.undo();
	}

	function redo() {
		historyManager.redo();
	}

	function triggerRecentMoves() {
		showRecentMovesModal = true;
	}

	function getTodayIndex(): number {
		const today = new Date();
		const todayMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		const idx = allMonths.indexOf(todayMonthStr);
		if (idx !== -1) {
			return idx;
		}
		// Fallback checking by YYYY-MM prefix if exact YYYY-MM-DD match isn't found
		const fallbackStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
		const fIdx = allMonths.findIndex((m) => m.startsWith(fallbackStr));
		if (fIdx !== -1) {
			return fIdx;
		}
		// Fallback to the latest database month if today isn't in the timeline pool
		return allMonths.length - 1;
	}

	function handleManualScrollStart() {
		cancelScrollAnimation();
		lastProgrammaticScrollLeft = -1;
		isUserScrolling = true;
		if (snapTimeout) clearTimeout(snapTimeout);
	}

	function handleNotePopupWheel(e: WheelEvent) {
		e.stopPropagation();

		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault();
			return;
		}

		const target = e.target as HTMLElement | null;
		const textarea = target?.closest('textarea') as HTMLTextAreaElement | null;

		if (!textarea) {
			e.preventDefault();
			return;
		}

		const { scrollTop, scrollHeight, clientHeight } = textarea;
		const isScrollable = scrollHeight > clientHeight;

		if (!isScrollable) {
			e.preventDefault();
			return;
		}

		const isScrollingDown = e.deltaY > 0;
		const isScrollingUp = e.deltaY < 0;
		const isAtTop = scrollTop <= 0.5;
		const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;

		if ((isScrollingDown && isAtBottom) || (isScrollingUp && isAtTop)) {
			e.preventDefault();
		}
	}

	function handleTableScroll(e: Event) {
		const container = e.currentTarget as HTMLDivElement;
		if (!container) return;

		// Ignore scroll events during layout reflows or programmatic transitions
		if (isLayoutReflowing || isTransitioningView) {
			return;
		}

		// Prevent browser-triggered auto-scroll jumps when typing inside the notes textarea
		if ((isEditingNote || isEditingGroupNote) && container.scrollLeft !== lastKnownScrollLeft) {
			container.scrollLeft = lastKnownScrollLeft;
			return;
		}

		const currentScroll = container.scrollLeft;
		const currentScrollTop = container.scrollTop;
		const deltaX = Math.abs(currentScroll - lastKnownScrollLeft);

		if (showTxModal) {
			if (deltaX > 1) {
				showTxModal = false;
			} else if (activeTargetElement) {
				const containerRect = container.getBoundingClientRect();
				const cellRect = activeTargetElement.getBoundingClientRect();
				if (
					cellRect.bottom < containerRect.top + tableHeaderHeight ||
					cellRect.top > containerRect.bottom
				) {
					showTxModal = false;
				} else {
					targetRect = cellRect;
				}
			}
		}

		if (showMoveMoneyModal) {
			if (deltaX > 1) {
				showMoveMoneyModal = false;
			} else if (activeMoveMoneyElement) {
				const containerRect = container.getBoundingClientRect();
				const cellRect = activeMoveMoneyElement.getBoundingClientRect();
				if (
					cellRect.bottom < containerRect.top + tableHeaderHeight ||
					cellRect.top > containerRect.bottom
				) {
					showMoveMoneyModal = false;
				} else {
					moveMoneyTargetRect = cellRect;
				}
			}
		}

		if (viewMonthsCount === 1) return;

		if (snapTimeout) clearTimeout(snapTimeout);

		const currentClientWidth = container.clientWidth;
		const currentClientHeight = container.clientHeight;
		const sizeChanged =
			lastKnownClientWidth === 0 ||
			currentClientWidth !== lastKnownClientWidth ||
			currentClientHeight !== lastKnownClientHeight;
		lastKnownClientWidth = currentClientWidth;
		lastKnownClientHeight = currentClientHeight;

		if (sizeChanged) {
			lastKnownScrollLeft = currentScroll;
			return;
		}

		if (activeRtaPopupMonth !== null) {
			activeRtaPopupMonth = null;
		}

		const deltaY = Math.abs(currentScrollTop - lastKnownScrollTop);

		lastKnownScrollLeft = currentScroll;
		lastKnownScrollTop = currentScrollTop;

		// If the scroll was primarily vertical, ignore it for horizontal month mapping
		if (deltaY > deltaX) {
			return;
		}

		// Bypass updating anchorMonthStr if the scroll was programmatically triggered to this exact target position.
		const isProgrammatic =
			lastProgrammaticScrollLeft !== -1 && Math.abs(currentScroll - lastProgrammaticScrollLeft) < 3;
		if (isProgrammatic) {
			return;
		}

		// If it's a manual scroll, instantly cancel any active snap or programmatic animation
		if (isTransitioningView) {
			cancelScrollAnimation();
		}

		isUserScrolling = true;

		// Standard scroll handler
		const viewportWidth = container.clientWidth;
		const scrollCenter = currentScroll + viewportWidth / 2;
		const startX = categoryColumnWidth;

		let currentX = startX;
		let foundMonth = '';

		for (const mDate of allMonths) {
			const colWidth =
				animatedMonthWidth.current + (inspectorMonth === mDate ? activeInspectorWidth : 0);
			if (scrollCenter >= currentX && scrollCenter < currentX + colWidth) {
				foundMonth = mDate;
				break;
			}
			currentX += colWidth;
		}

		if (foundMonth && foundMonth !== anchorMonthStr) {
			// Close Category Inspector if user scrolled manually (sanity check fallback)
			if (lastProgrammaticScrollLeft === -1) {
				anchorMonthStr = foundMonth;
			}
		}

		lastKnownScrollLeft = currentScroll;
	}

	// Auto-align viewport to show initial month (from URL if present, else Today's month) in the middle on startup once loaded
	$effect(() => {
		if (allMonths.length > 0 && !hasAutoAligned) {
			hasAutoAligned = true;
			const urlMonth = getInitialMonthFromUrl();
			const targetMonth =
				(urlMonth && allMonths.includes(urlMonth) ? urlMonth : null) ||
				(anchorMonthStr && allMonths.includes(anchorMonthStr) ? anchorMonthStr : null) ||
				allMonths[getTodayIndex()];

			anchorMonthStr = targetMonth;

			// Wait for DOM layout, then center scroll area
			if (autoAlignTimeout) clearTimeout(autoAlignTimeout);
			autoAlignTimeout = setTimeout(() => {
				autoAlignTimeout = null;
				scrollToMonth(targetMonth, 'auto');
			}, 100);
		}
	});

	// Watch for background syncs that expand the timeline backwards (like historical backfills).
	// When new columns are prepended, the browser's native scrollLeft points to the wrong month.
	// This watcher synchronously shifts scrollLeft and snaps the container back to the user's anchor month.
	let previousFirstMonth = $state<string | null>(null);
	$effect(() => {
		if (allMonths.length > 0 && previousFirstMonth && allMonths[0] !== previousFirstMonth) {
			const prependedCount = allMonths.indexOf(previousFirstMonth);
			if (prependedCount > 0 && tableScrollContainer) {
				const shiftPx = prependedCount * animatedMonthWidth.current;
				tableScrollContainer.scrollLeft += shiftPx;
				lastProgrammaticScrollLeft += shiftPx;
			}
			if (anchorMonthStr && !isInitialLoading) {
				untrack(() => {
					// Wait for the new DOM columns to render, then snap scrollLeft before the browser paints
					tick().then(() => {
						scrollToMonth(anchorMonthStr, 'auto');
					});
				});
			}
		}
		if (allMonths.length > 0) {
			previousFirstMonth = allMonths[0];
		}
	});

	// 3. Derived Grid Data Structure (flattens category groups & rows)
	const emptyGridBudgetCache = new Map<string, MonthlyBudget>();

	function getStableGridBudget(categoryId: string, month: string): MonthlyBudget {
		const key = `${categoryId}_${month}`;
		const found = budgetLookupMap.get(key);
		if (found) return found;
		let placeholder = emptyGridBudgetCache.get(key);
		if (!placeholder) {
			placeholder = {
				category_id: categoryId,
				month,
				budgeted: 0,
				activity: 0,
				balance: 0
			};
			emptyGridBudgetCache.set(key, placeholder);
		}
		return placeholder;
	}

	let gridData = $derived.by(() => {
		if (groups.length === 0) return [];

		const filteredCats = categories.filter((c) =>
			c.name.toLowerCase().includes(searchQuery.toLowerCase())
		);

		// Find standard visible groups (excluding any official YNAB "Hidden Categories" group to avoid duplicates with our virtual one)
		const visibleGroupsList = groups.filter(
			(g) => !g.hidden && !g.deleted && g.name.trim().toLowerCase() !== 'hidden categories'
		);
		const hiddenGroupIds = new Set(
			groups.filter((g) => g.hidden && !g.deleted).map((g) => g.group_id)
		);

		// Pre-group non-hidden, non-deleted categories by group_id in a single O(C) pass
		const catsByGroup = new Map<string, Category[]>();
		for (const c of filteredCats) {
			if (!c.hidden && !c.deleted) {
				const list = catsByGroup.get(c.group_id);
				if (list) {
					list.push(c);
				} else {
					catsByGroup.set(c.group_id, [c]);
				}
			}
		}

		const mappedVisible = visibleGroupsList
			.map((g) => {
				const groupCats = catsByGroup.get(g.group_id) || [];

				const rows = groupCats.map((c) => {
					const rowBudgets: Record<string, MonthlyBudget> = {};

					for (const m of visibleMonths) {
						rowBudgets[m] = getStableGridBudget(c.category_id, m);
					}

					return {
						category: c,
						budgets: rowBudgets
					};
				});

				return {
					group: g,
					rows,
					summaryRows: rows
				};
			})
			.filter((group) => group.rows.length > 0 || searchQuery === '');

		// Handle hidden categories (either c.hidden or belonging to a hidden group)
		const hiddenCats = filteredCats.filter(
			(c) => !c.deleted && (c.hidden || hiddenGroupIds.has(c.group_id))
		);

		if (hiddenCats.length > 0) {
			const hiddenRows = hiddenCats.map((c) => {
				const rowBudgets: Record<string, MonthlyBudget> = {};

				for (const m of visibleMonths) {
					rowBudgets[m] = getStableGridBudget(c.category_id, m);
				}

				return {
					category: c,
					budgets: rowBudgets
				};
			});

			mappedVisible.push({
				group: {
					group_id: 'hidden_group_virtual',
					name: 'Hidden Categories',
					hidden: false,
					deleted: false
				},
				rows: isHiddenGroupLoaded || searchQuery !== '' ? hiddenRows : [],
				summaryRows: hiddenRows
			});
		}

		return mappedVisible;
	});

	let groupTotalsMap = $derived.by(() => {
		const map = new Map<
			string,
			{
				budgeted: number;
				activity: number;
				balance: number;
				hasSchedActivity: boolean;
				hasSchedAvailable: boolean;
				targetStatus: GroupTargetStatus | null;
			}
		>();
		const schedEnabled = settingsService.enableScheduledInActivity;
		for (const group of gridData) {
			const groupId = group.group.group_id;
			const activeGroupCats = group.summaryRows
				.map((r) => r.category)
				.filter((c) => !c.hidden && !c.deleted);
			const groupSettings = getGroupCompanionSettings(activeGroupCats);
			const hasGroupTarget = !!groupSettings.groupTargetType;
			const groupBudgetMap = hasGroupTarget
				? buildGroupAggregateBudgetMap(
						groupId,
						activeGroupCats,
						allMonths.length > 0 ? allMonths : visibleMonths,
						budgetLookupMap,
						groupSettings.groupTargetSnoozedMonths
					)
				: undefined;

			for (const mStr of visibleMonths) {
				let budgeted = 0;
				let activity = 0;
				let balance = 0;
				let hasSchedActivity = false;
				let hasSchedAvailable = false;
				for (const r of group.summaryRows) {
					const b = r.budgets[mStr];
					if (b) {
						budgeted += b.budgeted;
						activity += b.activity;
						balance += b.balance;

						if (schedEnabled) {
							const key = `${r.category.category_id}_${mStr}`;
							if ((scheduledCategoryMonthSums.get(key) || 0) !== 0) {
								hasSchedActivity = true;
							}
							const rawB = rawMonthlyBudgetsMap.get(key);
							const rawBalance = rawB ? rawB.balance : 0;
							if (Math.abs(b.balance - rawBalance) > 0.001) {
								hasSchedAvailable = true;
							}
						}
					}
				}
				const targetStatus = hasGroupTarget
					? computeGroupUnifiedTargetStatus(
							groupId,
							group.group.name,
							activeGroupCats,
							groupSettings,
							mStr,
							budgetLookupMap,
							groupBudgetMap,
							allMonths
						)
					: null;
				map.set(`${groupId}_${mStr}`, {
					budgeted,
					activity,
					balance,
					hasSchedActivity,
					hasSchedAvailable,
					targetStatus
				});
			}
		}
		return map;
	});

	let visibleCategoryIds = $derived.by(() => {
		const list: string[] = [];
		for (const g of gridData) {
			if (!isGroupCollapsed(g.group.group_id)) {
				for (const r of g.rows) {
					list.push(r.category.category_id);
				}
			}
		}
		return list;
	});

	// 5. Derive Month-specific aggregates for month column sub-headers
	let monthStats = $derived.by(() => {
		const stats: Record<
			string,
			{
				budgeted: number;
				activity: number;
				available: number;
				hasScheduledActivity: boolean;
				hasScheduledAvailable: boolean;
			}
		> = {};

		const schedMonthSums = new Map<string, number>();
		if (settingsService.enableScheduledInActivity) {
			for (const tx of budgetRepository.scheduledTransactions) {
				if (!tx.category_id || !tx.date || tx.deleted) continue;
				const month = tx.date.slice(0, 7) + '-01';
				schedMonthSums.set(month, (schedMonthSums.get(month) || 0) + tx.amount);
			}
		}

		for (const m of visibleMonths) {
			let budgeted = 0;
			let activity = 0;
			let available = 0;
			let rawAvailableTotal = 0;

			for (const c of categories) {
				if (c.deleted) continue;
				const adjustedB = budgetLookupMap.get(`${c.category_id}_${m}`);
				if (adjustedB) {
					budgeted += adjustedB.budgeted;
					activity += adjustedB.activity;
					available += adjustedB.balance;
				}

				const rawB = rawMonthlyBudgetsMap.get(`${c.category_id}_${m}`);
				if (rawB) {
					rawAvailableTotal += rawB.balance;
				}
			}

			// Add uncategorized transactions stats
			const uncat = uncategorizedMonthStats[m];
			if (uncat) {
				activity += uncat.activity;
				available += uncat.balance;
				rawAvailableTotal += uncat.balance;
			}

			const schedMonthSum = schedMonthSums.get(m) || 0;

			stats[m] = {
				budgeted,
				activity,
				available,
				hasScheduledActivity: settingsService.enableScheduledInActivity && schedMonthSum !== 0,
				hasScheduledAvailable:
					settingsService.enableScheduledInActivity &&
					Math.abs(available - rawAvailableTotal) > 0.001
			};
		}

		return stats;
	});

	function isEligibleScheduledInflow(
		tx: (typeof budgetRepository.scheduledTransactions)[number],
		yearMonth: string
	): boolean {
		if (!tx.category_id || !tx.date || tx.deleted) return false;
		if (!incomeCategoryIds.includes(tx.category_id)) return false;
		if (!tx.date.startsWith(yearMonth)) return false;
		// YNAB only populates upcoming_instances for the near term (~30 days), so only
		// consult it for the current/past month to avoid dropping projected future months.
		const currentYearMonth = currentMonthStr.slice(0, 7);
		if (
			yearMonth <= currentYearMonth &&
			tx.upcoming_instances &&
			tx.upcoming_instances.length > 0
		) {
			return tx.upcoming_instances.some((d: string) => d.startsWith(yearMonth));
		}
		return true;
	}

	// 5.1 Derive Complete RTA Breakdown and Rollovers for all calendar timeline months
	let rtaBreakdowns = $derived.by(() => {
		const breakdowns: Record<
			string,
			{
				leftover: number;
				overspendingPrev: number;
				inflow: number;
				assignedThis: number;
				assignedFuture: number;
				total: number;
				prevMonthStr: string;
				rolloverRta: number;
				hasScheduledDot?: boolean;
				nativeLeftover?: number;
				scheduledInflow?: number;
			}
		> = {};

		// Pre-compute scheduled inflow per month in a single O(k) pass, where k = scheduled
		// transactions. Shares eligibility logic with loadRtaInflowTransactions.
		const scheduledInflowByMonth = new Map<string, number>();
		if (settingsService.enableScheduledInActivity && incomeCategoryIds.length > 0) {
			for (const tx of budgetRepository.scheduledTransactions) {
				if (!tx.date) continue;
				const yearMonth = tx.date.slice(0, 7);
				if (!isEligibleScheduledInflow(tx, yearMonth)) continue;
				const month = yearMonth + '-01';
				scheduledInflowByMonth.set(
					month,
					(scheduledInflowByMonth.get(month) || 0) + (tx.amount || 0)
				);
			}
		}

		// Calculate Ledger / available_to_budget for all months chronologically
		const availableToBudgetMap: Record<string, number> = {};

		// Sort all months chronologically to run forward calculations
		const sortedAllMonths = [...allMonths].sort((a, b) => a.localeCompare(b));

		for (let i = 0; i < sortedAllMonths.length; i++) {
			const m = sortedAllMonths[i];
			const meta = monthlyMetadataMap.get(m);
			const scheduledInflow = scheduledInflowByMonth.get(m) ?? 0;

			if (settingsService.enableScheduledInActivity) {
				if (m <= currentMonthStr) {
					availableToBudgetMap[m] =
						(meta && meta.available_to_budget !== undefined
							? meta.available_to_budget
							: meta
								? (meta.available_to_budget ?? meta.to_be_budgeted)
								: 0) + scheduledInflow;
				} else {
					if (i > 0) {
						const prevM = sortedAllMonths[i - 1];
						const prevVal = availableToBudgetMap[prevM] || 0;
						const meta_prev = monthlyMetadataMap.get(prevM);
						const overspentPrev =
							meta_prev && meta_prev.over_spent !== undefined
								? Math.abs(meta_prev.over_spent)
								: monthlyOverspendingTotals[prevM] || 0;
						const nativeInflow = meta ? (meta.immediate_income ?? meta.income) : 0;
						const inflow = nativeInflow + scheduledInflow;
						const budgeted = meta
							? (meta.budgeted ?? (monthlyBudgetedTotals[m] || 0))
							: monthlyBudgetedTotals[m] || 0;
						availableToBudgetMap[m] = prevVal + inflow - overspentPrev - budgeted;
					} else {
						availableToBudgetMap[m] =
							(meta ? (meta.available_to_budget ?? meta.to_be_budgeted) : 0) + scheduledInflow;
					}
				}
			} else {
				if (meta && meta.available_to_budget !== undefined) {
					availableToBudgetMap[m] = meta.available_to_budget;
				} else {
					if (i > 0) {
						const prevM = sortedAllMonths[i - 1];
						const prevVal = availableToBudgetMap[prevM] || 0;
						const meta_prev = monthlyMetadataMap.get(prevM);
						const overspentPrev =
							meta_prev && meta_prev.over_spent !== undefined
								? Math.abs(meta_prev.over_spent)
								: monthlyOverspendingTotals[prevM] || 0;
						const inflow = meta ? (meta.immediate_income ?? meta.income) : 0;
						const budgeted = meta
							? (meta.budgeted ?? (monthlyBudgetedTotals[m] || 0))
							: monthlyBudgetedTotals[m] || 0;
						availableToBudgetMap[m] = prevVal + inflow - overspentPrev - budgeted;
					} else {
						availableToBudgetMap[m] = meta ? (meta.available_to_budget ?? meta.to_be_budgeted) : 0;
					}
				}
			}
		}

		// Pre-compute suffix sums of budgeted amounts: suffixBudgeted.get(m) is the total
		// budgeted in all months strictly AFTER m. Built in one O(n) backwards pass so the
		// assignedFuture lookup below is O(1) instead of O(n) per outer-loop iteration.
		const suffixBudgeted = new Map<string, number>();
		{
			let running = 0;
			for (let j = allMonths.length - 1; j >= 0; j--) {
				const mj = allMonths[j];
				suffixBudgeted.set(mj, running);
				const metaj = monthlyMetadataMap.get(mj);
				running += metaj?.budgeted !== undefined ? metaj.budgeted : monthlyBudgetedTotals[mj] || 0;
			}
		}

		// 2. Build Breakdowns for the visible range of months
		for (let i = 0; i < allMonths.length; i++) {
			const m = allMonths[i];
			const meta = monthlyMetadataMap.get(m);

			// Helper to get previous month string
			const parts = m.split('-');
			let prevY = parseInt(parts[0]);
			let prevM = parseInt(parts[1]) - 1;
			if (prevM === 0) {
				prevM = 12;
				prevY--;
			}
			const prevMonthStr = `${prevY}-${String(prevM).padStart(2, '0')}-01`;
			const meta_prev = monthlyMetadataMap.get(prevMonthStr);

			// leftover: available_to_budget from last month
			let leftover = availableToBudgetMap[prevMonthStr] || 0;
			if (Math.abs(leftover) < 0.005) leftover = 0;

			// inflow: immediate_income this month
			const nativeInflow =
				meta && meta.immediate_income !== undefined
					? meta.immediate_income
					: meta
						? meta.income
						: 0;
			const scheduledInflow = scheduledInflowByMonth.get(m) ?? 0;
			const inflow = nativeInflow + scheduledInflow;

			// overspendingPrev: over_spent from last month
			const overspendingPrev =
				meta_prev && meta_prev.over_spent !== undefined
					? Math.abs(meta_prev.over_spent)
					: monthlyOverspendingTotals[prevMonthStr] || 0;

			// assignedThis: budgeted this month
			const assignedThis =
				meta && meta.budgeted !== undefined ? meta.budgeted : monthlyBudgetedTotals[m] || 0;

			// baseRTA: available_to_budget of this month from YNAB API
			const baseRTA = availableToBudgetMap[m] || 0;

			// assignedFuture: sum of budgeted amounts in all months after m.
			// Previously an O(n) inner loop here made the whole breakdown O(n²).
			// Now resolved via the suffix-sum table computed just above the loop.
			let assignedFuture = suffixBudgeted.get(m) ?? 0;
			if (Math.abs(assignedFuture) < 0.005) assignedFuture = 0;

			// total: Adjusted Total RTA (base RTA - positive future assignments)
			// Negative future net budgeting does not inflate earlier months' RTA, and future
			// budgeting can only reduce positive baseRTA to 0, not drive it negative.
			let total = baseRTA < 0 ? baseRTA : Math.max(0, baseRTA - Math.max(0, assignedFuture));
			if (Math.abs(total) < 0.005) total = 0;

			// rolloverRta: Rollover RTA = leftover - overspendingPrev - assignedThis
			let rolloverRta = leftover - overspendingPrev - assignedThis;
			if (Math.abs(rolloverRta) < 0.005) rolloverRta = 0;

			const nativeLeftover = meta_prev
				? (meta_prev.available_to_budget ?? meta_prev.to_be_budgeted ?? 0)
				: 0;
			const hasScheduledDot =
				settingsService.enableScheduledInActivity &&
				(scheduledInflow > 0 || Math.abs(leftover - nativeLeftover) > 0.001);

			breakdowns[m] = {
				leftover,
				overspendingPrev,
				inflow,
				assignedThis,
				assignedFuture,
				total,
				prevMonthStr: formatMonthHeader(prevMonthStr) || 'prev. month',
				rolloverRta,
				hasScheduledDot,
				nativeLeftover,
				scheduledInflow
			};
		}

		return breakdowns;
	});

	$effect(() => {
		if (import.meta.env.DEV && typeof window !== 'undefined') {
			const debugWin = window as unknown as Record<string, unknown>;
			debugWin.rtaBreakdowns = rtaBreakdowns;
			debugWin.currentMonthStr = currentMonthStr;
			debugWin.db = db;
		}
	});

	// Sync active month and user metadata from isolated-world bridge bus
	$effect(() => {
		const handleExtMessage = async (detail: BridgeMessageDetail) => {
			const { type, payload } = detail || {};
			if (type === 'ACTIVATED') {
				const targetMonthStr = getInitialMonthFromUrl();
				if (targetMonthStr && allMonths.includes(targetMonthStr)) {
					anchorMonthStr = targetMonthStr;
					scrollToMonth(targetMonthStr, 'auto');
				}
			} else if (type === 'INITIAL_USER_DATA') {
				const data = payload as
					| {
							budget_version?: {
								id?: string;
								budget_id?: string;
								currency_format?: Parameters<typeof setCurrencyFormat>[0] | string;
								date_format?: unknown;
							};
							user_budget?: unknown;
					  }
					| undefined;
				const { budget_version, user_budget } = data || {};
				if (budget_version && user_budget) {
					// 1. Store currency and date formats
					if (budget_version.currency_format) {
						setCurrencyFormat(
							budget_version.currency_format as Parameters<typeof setCurrencyFormat>[0]
						);
					}
					if (budget_version.date_format) {
						localStorage.setItem(
							'ynab_date_format',
							typeof budget_version.date_format === 'string'
								? budget_version.date_format
								: JSON.stringify(budget_version.date_format)
						);
					}

					// 2. Budget switch detection - prefer budget_version.id (version UUID) to match URL and IndexedDB
					const incomingBudgetId = budget_version.id || budget_version.budget_id;
					if (
						incomingBudgetId &&
						STRICT_UUID_RE.test(incomingBudgetId) &&
						emberSync.activeBudgetId !== incomingBudgetId
					) {
						log.debug('budget_switch_initial_user_data');
						await emberSync.switchActiveBudget(incomingBudgetId, {
							requestFreshData: false,
							setLoadingStatus: false
						});
					}
				}
			} else if (type === 'BUDGET_SWITCH_STARTING') {
				const data = payload as { budgetId?: string } | undefined;
				const budgetId = data?.budgetId;
				if (budgetId && STRICT_UUID_RE.test(budgetId) && emberSync.activeBudgetId !== budgetId) {
					log.debug('budget_switch_starting');
					await emberSync.switchActiveBudget(budgetId);
				}
			}
		};
		return subscribeBridgeMessage((detail) => {
			void handleExtMessage(detail);
		});
	});

	// Update the native YNAB "Plan" nav sidebar link to point to our active advanced plan view month
	$effect(() => {
		if (typeof document !== 'undefined' && anchorMonthStr) {
			const planLink = document.querySelector<HTMLAnchorElement>('.navlink-budget a');
			if (planLink) {
				const href = planLink.getAttribute('href');
				if (href) {
					const match = href.match(/^\/([^/]+)\/budget/);
					if (match) {
						const budgetId = match[1];
						if (STRICT_UUID_RE.test(budgetId)) {
							const newMonthParam = anchorMonthStr.replace(/-/g, '').slice(0, 6);
							const targetHref = `/${budgetId}/budget/${newMonthParam}`;
							if (planLink.getAttribute('href') !== targetHref) {
								planLink.setAttribute('href', targetHref);
							}
							// Synchronize the browser's address bar path and hash as we scroll/navigate months
							const targetHrefWithHash = `${targetHref}#advanced`;
							if (
								window.location.hash.includes('advanced') &&
								window.location.pathname + window.location.hash !== targetHrefWithHash
							) {
								window.history.replaceState(null, '', targetHrefWithHash);
							}
						}
					}
				}
			}
		}
	});

	function toggleRtaPopup(monthStr: string, event: MouseEvent | KeyboardEvent | Event) {
		event.stopPropagation();
		if (activeRtaPopupMonth === monthStr) {
			activeRtaPopupMonth = null;
		} else {
			activeAssignModalMonth = null;
			activeNoteModalMonth = null;
			activeRtaPopupMonth = monthStr;
			rtaPopupShowTransactions = false;
			rtaPopupTransactions = [];
		}
	}

	let rtaInflowRequestSeq = 0;

	async function loadRtaInflowTransactions(monthStr: string) {
		const requestSeq = ++rtaInflowRequestSeq;
		rtaPopupLoading = true;
		rtaPopupShowTransactions = true;
		rtaPopupTransactions = [];

		const yearMonth = monthStr.slice(0, 7);

		if (incomeCategoryIds.length === 0) {
			syncIncomeCategoryIdsFromStorage();
		}

		if (incomeCategoryIds.length === 0) {
			rtaPopupTransactions = [];
			rtaPopupLoading = false;
			return;
		}

		try {
			const curBudgetId = emberSync.activeBudgetId;
			const incomeCategoryIdSet = new Set(incomeCategoryIds);
			const scheduledTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.id).filter(Boolean)
			);
			const scheduledParentTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.transaction_id).filter(Boolean)
			);

			// Query month transactions strictly scoped to the active budget via [budget_id+date]
			const txsInMonth = curBudgetId
				? await db.transactions
						.where('[budget_id+date]')
						.between(
							[curBudgetId, `${yearMonth}-01`],
							[curBudgetId, `${yearMonth}-31T23:59:59.999Z`]
						)
						.toArray()
				: await db.transactions
						.where('date')
						.between(`${yearMonth}-01`, `${yearMonth}-31T23:59:59.999Z`)
						.toArray();
			if (requestSeq !== rtaInflowRequestSeq) return;

			const validParentMap = new Map<string, Transaction>();
			const regularTxs: Transaction[] = [];
			for (const t of txsInMonth) {
				if (
					t.deleted ||
					t.is_pending ||
					t.source === 'matched_pending' ||
					t.source === 'matched_import' || // Skip shadow half of matched pairs
					scheduledTxIds.has(t.id) ||
					scheduledParentTxIds.has(t.id) ||
					!t.date.startsWith(yearMonth)
				) {
					continue;
				}
				validParentMap.set(t.id, t);
				if (incomeCategoryIdSet.has(t.category_id)) {
					regularTxs.push(t);
				}
			}

			// Deduplicate matched transaction pairs: when a pending import is matched to a
			// manually-entered transaction, both records can end up cleared (neither
			// is_pending nor source=matched_pending) yet both reference each other via
			// matched_transaction_id. Keep only the manually-entered side (the one whose
			// matched_transaction_id points to the other) by excluding any transaction whose
			// id appears as the matched_transaction_id of another transaction in the set.
			const matchedImportIds = new Set<string>(
				regularTxs
					.filter((t) => t.matched_transaction_id)
					.map((t) => t.matched_transaction_id as string)
			);
			const dedupedRegularTxs = regularTxs.filter((t) => !matchedImportIds.has(t.id));

			// Query subtransactions scoped to this month's valid parent transactions and active budget
			const parentIds = Array.from(validParentMap.keys());
			const subTxs =
				parentIds.length > 0
					? await db.subtransactions
							.where('transaction_id')
							.anyOf(parentIds)
							.filter(
								(st) =>
									!st.deleted &&
									(!curBudgetId || !st.budget_id || st.budget_id === curBudgetId) &&
									incomeCategoryIdSet.has(st.category_id) &&
									!scheduledTxIds.has(st.id) &&
									!scheduledTxIds.has(st.transaction_id)
							)
							.toArray()
					: [];
			if (requestSeq !== rtaInflowRequestSeq) return;

			let matchedSubTxs: Array<{
				id?: string;
				rowKey?: string;
				accountId?: string | null;
				accountName?: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (subTxs.length > 0) {
				matchedSubTxs = subTxs
					.map((st) => {
						const parent = validParentMap.get(st.transaction_id);
						if (!parent) return null;
						const accountName =
							parent.accountName ||
							parent.account_name ||
							(parent.account_id
								? emberSync.accounts[parent.account_id] || 'Unknown Account'
								: 'Unknown Account');
						return {
							id: parent.id,
							rowKey: st.id,
							accountId: parent.account_id,
							accountName,
							date: parent.date,
							payee: parent.payee || 'Split Transaction',
							memo: st.memo || parent.memo || '',
							amount: st.amount,
							isScheduled: false
						};
					})
					.filter((item) => item !== null);
			}

			const mappedRegularTxs = dedupedRegularTxs.map((t) => {
				const accountName =
					t.accountName ||
					t.account_name ||
					(t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account');
				return {
					id: t.id,
					rowKey: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: t.payee || 'Transaction',
					memo: t.memo || '',
					amount: t.amount,
					isScheduled: false
				};
			});

			// Optionally scheduled transactions (since Ready to Assign can also have scheduled inflows)
			let mappedSchedTxs: Array<{
				id?: string;
				rowKey?: string;
				accountId?: string | null;
				accountName?: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (settingsService.enableScheduledInActivity) {
				const matches = budgetRepository.scheduledTransactions.filter((tx) =>
					isEligibleScheduledInflow(tx, yearMonth)
				);

				mappedSchedTxs = matches.map((t) => {
					const accountName = t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account';
					return {
						id: t.id,
						rowKey: t.occurrence_id || `${t.id}_${t.date}`,
						accountId: t.account_id,
						accountName,
						date: t.date,
						payee:
							t.payee ||
							(t.isSubtransaction ? 'Scheduled Split Transaction' : 'Scheduled Transaction'),
						memo: t.memo || '',
						amount: t.amount,
						isScheduled: true
					};
				});
			}

			const seenRtaIds = new Set<string>();
			const combinedRta: typeof mappedSchedTxs = [];
			for (const tx of [...mappedSchedTxs, ...mappedRegularTxs, ...matchedSubTxs]) {
				const dedupKey = tx.rowKey || tx.id;
				if (dedupKey) {
					if (seenRtaIds.has(dedupKey)) continue;
					seenRtaIds.add(dedupKey);
				}
				combinedRta.push(tx);
			}
			combinedRta.sort((a, b) => b.date.localeCompare(a.date));
			if (requestSeq !== rtaInflowRequestSeq) return;
			rtaPopupTransactions = combinedRta;
		} catch (err) {
			log.warn('rta_inflow_query_failed', {
				reason: err instanceof Error ? err.message : String(err)
			});
		} finally {
			if (requestSeq === rtaInflowRequestSeq) {
				rtaPopupLoading = false;
			}
		}
	}

	function handleRtaTransactionClick(tx: { id?: string; accountId?: string | null }) {
		activeRtaPopupMonth = null;
		onTransactionClick(tx);
	}

	// 5.2 Derive target status details for a single selected category via unified target engine
	let selectedTargetStatus = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return null;

		const selId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === selId);
		if (!category) return null;

		return computeInspectorTargetStatusEngine(category, inspectorMonth, budgetLookupMap);
	});

	// 6. Action Handlers
	async function handleResetMockData() {
		if (!import.meta.env.DEV) return;
		hasAutoAligned = false;
		const { generateMockYnabResponse } = await import('$lib/services/ynabSync');
		const mockResponse = generateMockYnabResponse();
		syncManager.resetToMockData(mockResponse);
	}

	// Group Budgeting Helpers & Event Handlers
	function resolveGroupBudgetStatus(
		groupId: string,
		month: string
	): { active: boolean; amount: number | null } {
		const cached = groupBudgetStatusMap.get(`${groupId}_${month}`);
		if (cached !== undefined) {
			return cached;
		}
		const events = groupEventsMap.get(groupId);
		if (!events || events.length === 0) {
			return { active: false, amount: null };
		}
		return getGroupBudgetStatus({ events }, month);
	}

	function isGroupBudgeted(groupId: string, month: string): boolean {
		return resolveGroupBudgetStatus(groupId, month).active;
	}

	function getGroupBudgetAmount(groupId: string, month: string): number | null {
		return resolveGroupBudgetStatus(groupId, month).amount;
	}

	async function enableGroupBudget(
		groupId: string,
		month: string,
		initialAmount: number,
		groupName: string
	) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		await applyGroupBudgetAndDistribute(groupId, month, initialAmount, groupName);
	}

	function getInMemoryAverageSpending(categoryId: string, month: string): number {
		const trailingMonths = getTrailing12Months(month);
		let sum = 0;
		let count = 0;
		for (const m of trailingMonths) {
			const b = rawMonthlyBudgetsMap.get(`${categoryId}_${m}`) as
				| (MonthlyBudget & { _syntheticFutureRollover?: boolean })
				| undefined;
			if (b && !b._syntheticFutureRollover) {
				sum += typeof b.activity === 'number' ? Math.max(0, -b.activity) : 0;
				count++;
			}
		}
		return count === 0 ? 0 : roundToCent(sum / count);
	}

	async function disableGroupBudget(groupId: string, month: string, groupName: string) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		syncManager.addLog(
			`Deactivating group-level budgeting for group "${groupName}" in ${formatMonthHeader(month)}...`,
			'info'
		);

		const searchMonth = month.slice(0, 7); // YYYY-MM
		const noteUpdates: Array<{ categoryId: string; note: string | null; categoryName: string }> =
			[];

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);

			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({ type: 'disabled', month: searchMonth });

			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings) || null;
			if (combinedNote !== (cat.note ?? null)) {
				noteUpdates.push({
					categoryId: cat.category_id,
					note: combinedNote,
					categoryName: cat.name
				});
			}
		}

		if (noteUpdates.length > 0) {
			await syncManager.bulkUpdateNotes(noteUpdates);
		}

		syncManager.addLog(
			`Group-level budgeting deactivated for "${groupName}" in ${formatMonthHeader(month)}.`,
			'success'
		);
	}

	function computeGroupBudgetPlan(
		groupId: string,
		month: string,
		totalGroupBudget: number
	): {
		noteUpdates: Array<{ categoryId: string; note: string | null; categoryName: string }>;
		budgetUpdates: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}>;
	} {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) {
			return { noteUpdates: [], budgetUpdates: [] };
		}

		// Compute current assignments, balances, and trailing average spendings from in-memory maps
		const oldAssignments: number[] = [];
		const balances: number[] = [];
		const averageSpendings: number[] = [];

		for (const cat of groupCats) {
			const budget = budgetLookupMap.get(`${cat.category_id}_${month}`);
			oldAssignments.push(budget ? budget.budgeted : 0);
			balances.push(budget ? budget.balance : 0);
			averageSpendings.push(getInMemoryAverageSpending(cat.category_id, month));
		}

		const oldTotal = oldAssignments.reduce((sum, a) => sum + a, 0);
		const reduction = oldTotal - totalGroupBudget;

		let assignments: number[];
		if (reduction > 0.001) {
			// Drawdown case: reduction relative to available balances
			assignments = syncManager.calculateDrawdownDistribution(oldAssignments, balances, reduction);
		} else {
			// Normal case: default ratio-based distribution
			assignments = syncManager.calculateRatioDistribution(totalGroupBudget, averageSpendings);
		}
		// Post-pass: cover any projected category deficits from the largest projected sibling surpluses
		assignments = applyDeficitCoverToProjectedAssignments(
			groupCats.map((c) => ({ categoryId: c.category_id, categoryName: c.name })),
			oldAssignments,
			balances,
			assignments
		);

		const searchMonth = month.slice(0, 7); // YYYY-MM
		const noteUpdates: Array<{ categoryId: string; note: string | null; categoryName: string }> =
			[];
		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);

			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({ type: 'active', month: searchMonth, amount: totalGroupBudget });

			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings) || null;
			if (combinedNote !== (cat.note ?? null)) {
				noteUpdates.push({
					categoryId: cat.category_id,
					note: combinedNote,
					categoryName: cat.name
				});
			}
		}

		const budgetUpdates: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}> = [];
		for (let i = 0; i < groupCats.length; i++) {
			const cat = groupCats[i];
			const newBudgeted = assignments[i];
			const oldBudgeted = oldAssignments[i];

			if (Math.abs(newBudgeted - oldBudgeted) > 0.001) {
				budgetUpdates.push({
					categoryId: cat.category_id,
					month,
					newBudgeted,
					categoryName: cat.name
				});
			}
		}

		return { noteUpdates, budgetUpdates };
	}

	async function applyGroupBudgetAndDistribute(
		groupId: string,
		month: string,
		totalGroupBudget: number,
		groupName: string
	) {
		const { noteUpdates, budgetUpdates } = computeGroupBudgetPlan(
			groupId,
			month,
			totalGroupBudget
		);
		if (noteUpdates.length === 0 && budgetUpdates.length === 0) return;

		await syncManager.bulkUpdateNotesAndBudgets(noteUpdates, budgetUpdates);

		syncManager.addLog(
			`Distributed group budget of $${totalGroupBudget.toFixed(2)} for "${groupName}" in ${formatMonthHeader(month)}.`,
			'success'
		);
	}

	async function handleGroupBudgetBlur(
		event: FocusEvent,
		groupId: string,
		month: string,
		oldValue: number,
		groupName: string
	) {
		if (
			activeEditingGroupCell?.groupId === groupId &&
			activeEditingGroupCell?.month === month
		) {
			activeEditingGroupCell = null;
		}
		const input = event.currentTarget as HTMLInputElement;
		const valStr = input.value.trim();

		const calculated = evaluateMathExpression(valStr);
		if (calculated === null || isNaN(calculated) || !isFinite(calculated)) {
			input.value = oldValue.toFixed(2);
			return;
		}

		const newValue = roundToCent(calculated);
		input.value = newValue.toFixed(2);

		if (Math.abs(newValue - oldValue) > 0.001) {
			await applyGroupBudgetAndDistribute(groupId, month, newValue, groupName);
		}
	}

	function handleGroupBudgetKeyDown(
		event: KeyboardEvent,
		groupId: string,
		month: string,
		oldValue: number,
		_groupName: string
	) {
		const input = event.currentTarget as HTMLInputElement;

		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			input.value = oldValue.toFixed(2);
			input.blur();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			input.blur();
		}
	}

	function handleCellFocus(e: FocusEvent, categoryId: string, month: string) {
		activeEditingCell = { categoryId, month };
		const targetInput = e.currentTarget as HTMLInputElement;
		const rawVal = targetInput.value.replace(/[^0-9.,'+\-*/() ]/g, '');
		currentExpression = rawVal;
		targetInput.value = rawVal;
		if (selectedMonth !== month) {
			isTransitioningView = true;
		}
		selectedMonth = month;
		selectedCategoryIds = new Set([categoryId]);
		selectedGroupId = null;
		anchorMonthStr = month;
		targetInput.select();
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		scheduleDeferredScroll(() => {
			if (selectedCategoryIds.size > 0 && selectedMonth === month) {
				scrollToMonth(month, 'smooth');
			}
		});
	}

	function handleCellInput(val: string) {
		currentExpression = val.replace(/[^0-9.,'+\-*/() ]/g, '');
	}

	async function handleCellBlur(
		event: FocusEvent,
		categoryId: string,
		month: string,
		oldValue: number,
		categoryName: string
	) {
		const input = event.currentTarget as HTMLInputElement;
		if (activeEditingCell?.categoryId === categoryId && activeEditingCell?.month === month) {
			activeEditingCell = null;
		}

		const liveOldValue = budgetLookupMap.get(`${categoryId}_${month}`)?.budgeted ?? oldValue;
		const valStr = input.value.replace(/[^0-9.,'+\-*/() ]/g, '').trim();

		let resolvedValue: number;
		if (valStr === '') {
			resolvedValue = 0;
			input.value = '0.00';
		} else {
			const calculated = evaluateMathExpression(valStr);
			if (calculated === null || isNaN(calculated) || !isFinite(calculated)) {
				// Revert on incomplete formulas, invalid characters, or math errors like division by zero
				input.value = liveOldValue.toFixed(2);
				return;
			}
			resolvedValue = roundToCent(calculated);
			input.value = resolvedValue.toFixed(2);
		}

		if (Math.abs(resolvedValue - liveOldValue) > 0.001) {
			await syncManager.updateBudget(categoryId, month, resolvedValue, categoryName);
		}
	}

	function handleCellKeyDown(
		event: KeyboardEvent,
		categoryId: string,
		month: string,
		oldValue: number,
		_categoryName: string
	) {
		const input = event.currentTarget as HTMLInputElement;

		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			input.value = oldValue.toFixed(2);
			activeEditingCell = null;
			handleCancelSelection();
			input.blur();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			input.blur();
		} else if (event.key === 'Tab') {
			event.preventDefault();
			event.stopPropagation();
			const idx = visibleCategoryIds.indexOf(categoryId);
			if (idx !== -1 && visibleCategoryIds.length > 0) {
				const delta = event.shiftKey ? -1 : 1;
				for (let step = 1; step <= visibleCategoryIds.length; step++) {
					const nextIdx =
						(((idx + delta * step) % visibleCategoryIds.length) + visibleCategoryIds.length) %
						visibleCategoryIds.length;
					const nextCatId = visibleCategoryIds[nextIdx];
					const selector = `input[data-category-id="${CSS.escape(nextCatId)}"][data-month="${CSS.escape(month)}"]`;
					const nextInput = document.querySelector(selector) as HTMLInputElement | null;
					if (nextInput && !nextInput.disabled) {
						nextInput.focus();
						tick().then(() => {
							nextInput.select();
						});
						break;
					}
				}
			}
		} else if (['+', '-', '*', '/'].includes(event.key)) {
			const opKey = event.key;
			const currentVal = input.value;
			const isEmpty = currentVal.trim() === '';

			// Allow native '-' entry for negative numbers only when the input is empty
			if (opKey === '-' && isEmpty) {
				return;
			}

			event.preventDefault();

			// Case A: Trailing operator exists - replace it to switch operator easily
			if (/[+\-*/]\s*$/.test(currentVal)) {
				input.value = currentVal.replace(/[+\-*/]\s*$/, opKey + ' ');
			}
			// Case B: An active math expression exists - evaluate instantly and setup for next operation
			else if (/[\d)]\s*[+\-*/]\s*[\d(]/.test(currentVal)) {
				const calculated = evaluateMathExpression(currentVal);
				if (calculated !== null && !isNaN(calculated)) {
					input.value = calculated.toFixed(2) + ' ' + opKey + ' ';
				} else {
					input.value = currentVal.trim() + ' ' + opKey + ' ';
				}
			}
			// Case C: Single value/number or initial entry - append operator to end of value
			else {
				input.value = currentVal.trim() + ' ' + opKey + ' ';
			}

			input.selectionStart = input.selectionEnd = input.value.length;
			currentExpression = input.value;
		}
	}

	function getCellQueueStatus(categoryId: string, month: string) {
		return syncQueueLookupMap.get(`${categoryId}_${month}`) || null;
	}

	function toggleGroupCollapse(groupId: string) {
		const wasCollapsed = isGroupCollapsed(groupId);

		if (groupId === 'hidden_group_virtual') {
			if (wasCollapsed) {
				if (hiddenGroupTimeout) clearTimeout(hiddenGroupTimeout);
				// Trigger asynchronous loading
				isHiddenGroupLoading = true;
				collapsedGroups[groupId] = false;

				hiddenGroupTimeout = setTimeout(() => {
					isHiddenGroupLoading = false;
					isHiddenGroupLoaded = true;
					hiddenGroupTimeout = null;
				}, 1000); // 1.0s loading delay
			} else {
				if (hiddenGroupTimeout) {
					clearTimeout(hiddenGroupTimeout);
					hiddenGroupTimeout = null;
				}
				collapsedGroups[groupId] = true;
				isHiddenGroupLoading = false;
				isHiddenGroupLoaded = false;
			}
		} else {
			collapsedGroups[groupId] = !wasCollapsed;
		}
	}

	// Move Money Modal States
	let showMoveMoneyModal = $state(false);
	let moveMoneySourceCatId = $state('');
	let moveMoneySourceCatName = $state('');
	let moveMoneyMonth = $state('');
	let moveMoneySourceAvailable = $state(0);
	let moveMoneyTargetRect = $state<DOMRect | null>(null);
	let activeMoveMoneyElement = $state<HTMLElement | null>(null);

	function openMoveMoneyModal(
		categoryId: string,
		categoryName: string,
		monthStr: string,
		availableVal: number,
		targetElement?: HTMLElement
	) {
		activeRtaPopupMonth = null;
		showTxModal = false;
		moveMoneySourceCatId = categoryId;
		moveMoneySourceCatName = categoryName;
		moveMoneyMonth = monthStr;
		moveMoneySourceAvailable = availableVal;
		moveMoneyTargetRect = targetElement ? targetElement.getBoundingClientRect() : null;
		activeMoveMoneyElement = targetElement || null;
		showMoveMoneyModal = true;
	}

	// Edit Category Modal States
	let showEditCategoryModal = $state(false);
	let editCategoryId = $state('');
	let editCategoryName = $state('');
	let editCategoryIsGroup = $state(false);
	let editCategoryIsHidden = $state(false);
	let editCategoryTargetRect = $state<DOMRect | null>(null);

	function openEditCategoryModal(
		categoryId: string,
		categoryName: string,
		targetElement?: HTMLElement | null,
		isGroup: boolean = false,
		isHidden: boolean = false
	) {
		activeRtaPopupMonth = null;
		showTxModal = false;
		showMoveMoneyModal = false;
		showAddCategoryModal = false;
		editCategoryId = categoryId;
		editCategoryName = categoryName;
		editCategoryIsGroup = isGroup;
		editCategoryIsHidden = isHidden;
		editCategoryTargetRect = targetElement ? targetElement.getBoundingClientRect() : null;
		showEditCategoryModal = true;
	}

	// Add Category Modal States
	let showAddCategoryModal = $state(false);
	let addCategoryGroupId = $state('');
	let addCategoryGroupName = $state('');
	let addCategoryTargetRect = $state<DOMRect | null>(null);

	function openAddCategoryModal(
		groupId: string,
		groupName: string,
		targetElement?: HTMLElement | null
	) {
		activeRtaPopupMonth = null;
		showTxModal = false;
		showMoveMoneyModal = false;
		showEditCategoryModal = false;
		addCategoryGroupId = groupId;
		addCategoryGroupName = groupName;
		addCategoryTargetRect = targetElement ? targetElement.getBoundingClientRect() : null;
		showAddCategoryModal = true;
	}

	// Transaction Overlay Modal States
	let showTxModal = $state(false);
	let selectedCategoryName = $state('');
	let selectedTxMonth = $state('');
	let modalTransactions = $state<
		Array<{
			id?: string;
			rowKey?: string;
			accountId?: string | null;
			accountName?: string;
			date: string;
			payee: string;
			memo: string;
			amount: number;
			isScheduled?: boolean;
			parentTransactionId?: string | null;
		}>
	>([]);
	let isLoadingTransactions = $state(false);

	let targetRect = $state<DOMRect | null>(null);
	let activeTargetElement = $state<HTMLElement | null>(null);
	let modalHeight = $state(0);

	let position = $derived.by(() => {
		if (!targetRect) return { top: 0, left: 0, arrowLeft: 0, arrowPosition: 'top' as const };

		const modalWidth = 520;
		const spacing = 12;

		const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
		const buttonCenterX = targetRect.left + targetRect.width / 2;

		let left = buttonCenterX - modalWidth / 2;
		if (left < 16) left = 16;
		if (left + modalWidth > viewportWidth - 16) {
			left = viewportWidth - modalWidth - 16;
		}

		let arrowLeft = buttonCenterX - left;
		if (arrowLeft < 24) arrowLeft = 24;
		if (arrowLeft > modalWidth - 24) arrowLeft = modalWidth - 24;

		const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
		const spaceBelow = viewportHeight - targetRect.bottom;
		const placeBelow = spaceBelow > 340 || spaceBelow > targetRect.top;

		let top: number;
		let arrowPosition: 'top' | 'bottom';

		if (placeBelow) {
			top = targetRect.bottom + spacing;
			arrowPosition = 'top';
		} else {
			top = targetRect.top - modalHeight - spacing;
			arrowPosition = 'bottom';
		}

		return { top, left, arrowLeft, arrowPosition };
	});

	let txModalRequestSeq = 0;

	async function openTransactionModal(
		id: string,
		name: string,
		monthStr: string,
		activityVal: number,
		isGroup: boolean = false,
		targetElement?: HTMLElement,
		includeScheduled: boolean = false
	) {
		const requestSeq = ++txModalRequestSeq;
		activeRtaPopupMonth = null;
		if (emberSync.initPromise) {
			await emberSync.initPromise;
			if (requestSeq !== txModalRequestSeq) return;
		}
		targetRect = targetElement ? targetElement.getBoundingClientRect() : null;
		activeTargetElement = targetElement || null;
		selectedCategoryName = name;
		selectedTxMonth = monthStr;
		showTxModal = true;

		isLoadingTransactions = true;
		modalTransactions = [];

		const yearMonth = monthStr.slice(0, 7);

		if (id === 'uncategorized') {
			try {
				const curBudgetId = emberSync.activeBudgetId;
				const txsInMonth = curBudgetId
					? await db.transactions
							.where('[budget_id+date]')
							.between(
								[curBudgetId, `${yearMonth}-01`],
								[curBudgetId, `${yearMonth}-31T23:59:59.999Z`]
							)
							.toArray()
					: await db.transactions
							.where('date')
							.between(`${yearMonth}-01`, `${yearMonth}-31T23:59:59.999Z`)
							.toArray();
				if (requestSeq !== txModalRequestSeq) return;

				const matchedIdsToFetch = txsInMonth
					.map((t) => t.matched_transaction_id)
					.filter((id): id is string => Boolean(id));
				const fetchedMatched =
					matchedIdsToFetch.length > 0 ? await db.transactions.bulkGet(matchedIdsToFetch) : [];
				if (requestSeq !== txModalRequestSeq) return;
				const matchedTxsMap = new Map<string, Transaction>(
					fetchedMatched.filter((t): t is Transaction => t !== undefined).map((t) => [t.id, t])
				);

				const parentTxIdSet = new Set<string>();
				for (const t of txsInMonth) {
					parentTxIdSet.add(t.id);
					if (t.id.includes('_')) {
						parentTxIdSet.add(t.id.split('_')[0]);
					}
					if (t.matched_transaction_id) {
						parentTxIdSet.add(t.matched_transaction_id);
						if (t.matched_transaction_id.includes('_')) {
							parentTxIdSet.add(t.matched_transaction_id.split('_')[0]);
						}
					}
				}
				for (const mt of matchedTxsMap.values()) {
					parentTxIdSet.add(mt.id);
					if (mt.id.includes('_')) {
						parentTxIdSet.add(mt.id.split('_')[0]);
					}
				}
				const parentTxIds = [...parentTxIdSet];
				const subtxs =
					parentTxIds.length > 0
						? await db.subtransactions
								.where('transaction_id')
								.anyOf(parentTxIds)
								.filter((st) => !curBudgetId || !st.budget_id || st.budget_id === curBudgetId)
								.toArray()
						: [];
				if (requestSeq !== txModalRequestSeq) return;
				const splitParentIds = new Set(subtxs.map((st) => st.transaction_id));

				const txs = txsInMonth.filter((t) => {
					if (
						t.deleted ||
						t.is_pending ||
						t.source === 'matched_pending' ||
						t.source === 'matched_import' || // Skip shadow half of matched pairs
						t.category_id ||
						t.transfer_account_id ||
						splitParentIds.has(t.id) ||
						(t.id.includes('_') && splitParentIds.has(t.id.split('_')[0]))
					) {
						return false;
					}
					const meta = t.account_id ? emberSync.accountMeta[t.account_id] : null;
					if (meta && !meta.onBudget) return false;

					// Exclude matched transactions where the other side is categorized or is a split parent
					if (t.matched_transaction_id) {
						const matchedTx = matchedTxsMap.get(t.matched_transaction_id);
						if (
							matchedTx &&
							(matchedTx.category_id ||
								matchedTx.transfer_account_id ||
								splitParentIds.has(matchedTx.id) ||
								(matchedTx.id.includes('_') && splitParentIds.has(matchedTx.id.split('_')[0])))
						) {
							return false;
						}
					}

					return true;
				});

				const uncatSubtxs = subtxs.filter((st) => !st.deleted && !st.category_id);
				const parentMap = new Map<string, Transaction>();
				for (const t of txsInMonth) {
					parentMap.set(t.id, t);
					if (t.id.includes('_')) {
						const baseId = t.id.split('_')[0];
						if (!parentMap.has(baseId)) parentMap.set(baseId, t);
					}
				}
				const missingParentIds = [
					...new Set(
						uncatSubtxs.map((st) => st.transaction_id).filter((pid) => !parentMap.has(pid))
					)
				];
				if (missingParentIds.length > 0) {
					const parentsRaw = await db.transactions.bulkGet(missingParentIds);
					if (requestSeq !== txModalRequestSeq) return;
					for (const p of parentsRaw) {
						if (p) parentMap.set(p.id, p);
					}
				}

				const matchedSubTxs = uncatSubtxs
					.map((st) => {
						const parent = parentMap.get(st.transaction_id);
						if (
							!parent ||
							!parent.date.startsWith(yearMonth) ||
							parent.deleted ||
							parent.is_pending ||
							parent.source === 'matched_pending' ||
							parent.source === 'matched_import'
						)
							return null;

						const meta = parent.account_id ? emberSync.accountMeta[parent.account_id] : null;
						if (meta && !meta.onBudget) return null;

						const accountName =
							parent.accountName ||
							parent.account_name ||
							(parent.account_id
								? emberSync.accounts[parent.account_id] || 'Unknown Account'
								: 'Unknown Account');
						return {
							id: parent.id,
							accountId: parent.account_id,
							accountName,
							date: parent.date,
							payee: parent.payee || 'Split Transaction',
							memo: st.memo || parent.memo || '',
							amount: st.amount,
							isScheduled: false
						};
					})
					.filter((item): item is NonNullable<typeof item> => item !== null);

				const mappedRegularTxs = txs.map((t) => {
					const accountName =
						t.accountName ||
						t.account_name ||
						(t.account_id
							? emberSync.accounts[t.account_id] || 'Unknown Account'
							: 'Unknown Account');
					return {
						id: t.id,
						accountId: t.account_id,
						accountName,
						date: t.date,
						payee: t.payee || 'Transaction',
						memo: t.memo || '',
						amount: t.amount,
						isScheduled: false
					};
				});

				const results = [...mappedRegularTxs, ...matchedSubTxs].sort((a, b) =>
					b.date.localeCompare(a.date)
				);

				if (requestSeq !== txModalRequestSeq) return;
				modalTransactions = results;
			} catch (err) {
				log.warn('uncat_tx_query_failed', {
					reason: err instanceof Error ? err.message : String(err)
				});
			}

			if (requestSeq !== txModalRequestSeq) return;
			if (
				import.meta.env.DEV &&
				modalTransactions.length === 0 &&
				!budgetRepository.isEmberSyncMode
			) {
				await generateSimulatedTransactions(id, name, monthStr, activityVal, false, requestSeq);
			}
			if (requestSeq !== txModalRequestSeq) return;
			isLoadingTransactions = false;
			return;
		}

		let targetCategories: Category[];
		if (isGroup) {
			targetCategories = getGroupCategories(id);
		} else {
			targetCategories = categories.filter((c) => c.category_id === id);
		}
		const categoryIdSet = new Set(targetCategories.map((c) => c.category_id));

		try {
			const curBudgetId = emberSync.activeBudgetId;
			const scheduledTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.id).filter(Boolean)
			);
			const scheduledParentTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.transaction_id).filter(Boolean)
			);

			// A. Query month transactions strictly scoped to active budget via [budget_id+date]
			const txsInMonth = curBudgetId
				? await db.transactions
						.where('[budget_id+date]')
						.between(
							[curBudgetId, `${yearMonth}-01`],
							[curBudgetId, `${yearMonth}-31T23:59:59.999Z`]
						)
						.toArray()
				: await db.transactions
						.where('date')
						.between(`${yearMonth}-01`, `${yearMonth}-31T23:59:59.999Z`)
						.toArray();
			if (requestSeq !== txModalRequestSeq) return;

			const validParentMap = new Map<string, Transaction>();
			const regularTxs: Transaction[] = [];
			for (const t of txsInMonth) {
				if (
					t.deleted ||
					t.is_pending ||
					t.source === 'matched_pending' ||
					t.source === 'matched_import' || // Skip shadow half of matched pairs
					scheduledTxIds.has(t.id) ||
					scheduledParentTxIds.has(t.id) ||
					!t.date.startsWith(yearMonth)
				) {
					continue;
				}
				validParentMap.set(t.id, t);
				if (categoryIdSet.has(t.category_id)) {
					regularTxs.push(t);
				}
			}

			// Deduplicate matched transaction pairs
			const matchedImportIds = new Set<string>(
				regularTxs
					.filter((t) => t.matched_transaction_id)
					.map((t) => t.matched_transaction_id as string)
			);
			const dedupedRegularTxs = regularTxs.filter((t) => !matchedImportIds.has(t.id));

			// B. Query subtransactions scoped to this month's valid parents and active budget
			const parentIds = Array.from(validParentMap.keys());
			const subTxs =
				parentIds.length > 0
					? await db.subtransactions
							.where('transaction_id')
							.anyOf(parentIds)
							.filter(
								(st) =>
									!st.deleted &&
									(!curBudgetId || !st.budget_id || st.budget_id === curBudgetId) &&
									categoryIdSet.has(st.category_id) &&
									!scheduledTxIds.has(st.id) &&
									!scheduledTxIds.has(st.transaction_id)
							)
							.toArray()
					: [];
			if (requestSeq !== txModalRequestSeq) return;

			let matchedSubTxs: Array<{
				id: string;
				rowKey?: string;
				accountId: string | null | undefined;
				accountName: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (subTxs.length > 0) {
				matchedSubTxs = subTxs
					.map((st) => {
						const parent = validParentMap.get(st.transaction_id);
						if (!parent) return null;

						let payeeName = parent.payee || 'Split Transaction';
						if (isGroup) {
							const cat = st.category_id ? categoryByIdMap.get(st.category_id) : undefined;
							if (cat) payeeName = `[${cat.name}] ${payeeName}`;
						}

						const accountName =
							parent.accountName ||
							parent.account_name ||
							(parent.account_id
								? emberSync.accounts[parent.account_id] || 'Unknown Account'
								: 'Unknown Account');
						return {
							id: parent.id,
							rowKey: st.id,
							accountId: parent.account_id,
							accountName,
							date: parent.date,
							payee: payeeName,
							memo: st.memo || parent.memo || '',
							amount: st.amount,
							isScheduled: false
						};
					})
					.filter((item): item is NonNullable<typeof item> => item !== null);
			}

			const mappedRegularTxs = dedupedRegularTxs.map((t) => {
				let payeeName = t.payee || 'Transaction';
				if (isGroup) {
					const cat = t.category_id ? categoryByIdMap.get(t.category_id) : undefined;
					if (cat) payeeName = `[${cat.name}] ${payeeName}`;
				}
				const accountName =
					t.accountName ||
					t.account_name ||
					(t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account');
				return {
					id: t.id,
					rowKey: t.id,
					accountId: t.account_id,
					accountName,
					date: t.date,
					payee: payeeName,
					memo: t.memo || '',
					amount: t.amount,
					isScheduled: false
				};
			});

			// C. Query scheduled transactions from pre-calculated memory array if enabled
			let mappedSchedTxs: typeof modalTransactions = [];

			if (settingsService.enableScheduledInActivity || includeScheduled) {
				const matches = budgetRepository.scheduledTransactions.filter(
					(tx) => !tx.deleted && categoryIdSet.has(tx.category_id) && tx.date.startsWith(yearMonth)
				);

				mappedSchedTxs = matches.map((t) => {
					let payeeName =
						t.payee ||
						(t.isSubtransaction ? 'Scheduled Split Transaction' : 'Scheduled Transaction');
					if (isGroup) {
						const cat = t.category_id ? categoryByIdMap.get(t.category_id) : undefined;
						if (cat) payeeName = `[${cat.name}] ${payeeName}`;
					}
					const accountName = t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account';
					return {
						id: t.id,
						rowKey: t.occurrence_id || `${t.id}_${t.date}`,
						accountId: t.account_id,
						accountName,
						date: t.date,
						payee: payeeName,
						memo: t.memo || '',
						amount: t.amount,
						isScheduled: true,
						parentTransactionId: t.transaction_id || null
					};
				});
			}

			// D. Combine, deduplicate by rowKey/ID, and sort
			const seenTxIds = new Set<string>();
			const results: typeof modalTransactions = [];
			for (const tx of [...mappedSchedTxs, ...mappedRegularTxs, ...matchedSubTxs]) {
				const dedupKey = tx.rowKey || tx.id;
				if (dedupKey) {
					if (seenTxIds.has(dedupKey)) continue;
					seenTxIds.add(dedupKey);
				}
				results.push(tx);
			}
			results.sort((a, b) => b.date.localeCompare(a.date));

			if (requestSeq !== txModalRequestSeq) return;
			modalTransactions = results;
		} catch (err) {
			log.warn('tx_query_failed', {
				reason: err instanceof Error ? err.message : String(err)
			});
		}

		if (requestSeq !== txModalRequestSeq) return;
		if (
			import.meta.env.DEV &&
			modalTransactions.length === 0 &&
			!budgetRepository.isEmberSyncMode
		) {
			await generateSimulatedTransactions(id, name, monthStr, activityVal, isGroup, requestSeq);
		}
		if (requestSeq !== txModalRequestSeq) return;
		isLoadingTransactions = false;
	}

	function onTransactionClick(tx: { id?: string; accountId?: string | null }) {
		if (!tx.id) return;

		showTxModal = false;

		try {
			window.postMessage(
				{
					namespace: 'YNAB_EXT_DELTA_SYNC',
					type: 'NAVIGATE_TO_TRANSACTION',
					payload: {
						accountId: tx.accountId || null,
						transactionId: tx.id
					}
				},
				window.location.origin
			);
		} catch (err) {
			log.warn('post_nav_message_failed', {
				reason: err instanceof Error ? err.message : String(err)
			});
		}
	}

	async function generateSimulatedTransactions(
		id: string,
		name: string,
		monthStr: string,
		activityVal: number,
		isGroup: boolean = false,
		requestSeq?: number
	) {
		if (!import.meta.env.DEV) return;
		const { generateSimulatedTransactions: generateSimulatedTransactionsEngine } =
			await import('$lib/dev/simulatedTransactions');
		if (requestSeq !== undefined && requestSeq !== txModalRequestSeq) return;
		const groupCats = isGroup ? getGroupCategories(id) : [];
		modalTransactions = generateSimulatedTransactionsEngine(
			id,
			name,
			monthStr,
			activityVal,
			isGroup,
			groupCats
		);
	}

	// 1.7.5 Row-level cell target status helper & memoization cache
	const groupEventsMap = $derived.by(() => {
		const byGroup = new Map<string, Category[]>();
		for (const c of categories) {
			if (c.hidden || c.deleted) continue;
			let list = byGroup.get(c.group_id);
			if (!list) {
				list = [];
				byGroup.set(c.group_id, list);
			}
			list.push(c);
		}
		const eventsMap = new Map<string, ReturnType<typeof getGroupBudgetEvents>>();
		for (const [groupId, groupCats] of byGroup) {
			eventsMap.set(groupId, getGroupBudgetEvents(groupCats));
		}
		return eventsMap;
	});

	const groupBudgetStatusMap = $derived.by(() => {
		const statusMap = new Map<string, { active: boolean; amount: number | null }>();
		for (const [groupId, events] of groupEventsMap) {
			for (const mStr of visibleMonths) {
				statusMap.set(`${groupId}_${mStr}`, getGroupBudgetStatus({ events }, mStr));
			}
		}
		return statusMap;
	});

	const groupCompanionSettingsMap = $derived.by(() => {
		const byGroup = new Map<string, Category[]>();
		for (const c of categories) {
			if (c.hidden || c.deleted) continue;
			let list = byGroup.get(c.group_id);
			if (!list) {
				list = [];
				byGroup.set(c.group_id, list);
			}
			list.push(c);
		}
		const settingsMap = new Map<string, GroupCompanionSettings>();
		for (const [groupId, groupCats] of byGroup) {
			settingsMap.set(groupId, getGroupCompanionSettings(groupCats));
		}
		return settingsMap;
	});

	const cellTargetStatusMemo = new Map<
		string,
		{
			fullRev: number;
			catRev: number;
			goalSig: string;
			schedSig: string;
			visibleKey: string;
			results: Map<string, ReturnType<typeof computeCellTargetStatusEngine>>;
		}
	>();

	const customTargetSignatureByCatId = $derived.by(() => {
		const map = new Map<string, string>();
		for (const cat of categories) {
			if (cat.note) {
				const sig = getCustomTargetSignature(cat.note);
				if (sig) {
					map.set(cat.category_id, sig);
				}
			}
		}
		return map;
	});

	function buildCategoryGoalSignature(
		category: Category,
		groupTargetType: string,
		customTargetSig: string
	): string {
		return [
			category.goal_type ?? '',
			String(category.goal_target ?? ''),
			category.goal_creation_month ?? '',
			category.goal_created_on ?? '',
			category.goal_target_month ?? '',
			category.goal_needs_whole_amount ? '1' : '0',
			String(category.goal_cadence ?? ''),
			String(category.goal_cadence_frequency ?? ''),
			String(category.goal_day ?? ''),
			category.type ?? '',
			groupTargetType,
			customTargetSig
		].join('|');
	}

	let cellTargetStatusMap = $derived.by(() => {
		const map = new Map<string, ReturnType<typeof computeCellTargetStatusEngine>>();
		const visibleKey = visibleMonths.join(',');
		const fullRev = budgetRepository.fullRefreshRev;
		const catRevs = budgetRepository.categoryBudgetRevs;
		const schedPerCatSig = scheduledOverlayData.perCatSig;
		const lookup = budgetLookupMap;

		for (const group of gridData) {
			if (isGroupCollapsed(group.group.group_id)) continue;
			const groupTargetType =
				groupCompanionSettingsMap.get(group.group.group_id)?.groupTargetType ?? '';

			for (const row of group.rows) {
				const cat = row.category;
				const catRev = catRevs.get(cat.category_id) ?? 0;
				const customTargetSig = customTargetSignatureByCatId.get(cat.category_id) ?? '';
				const goalSig = buildCategoryGoalSignature(cat, groupTargetType, customTargetSig);
				const schedSig = schedPerCatSig.get(cat.category_id) ?? '';
				const cached = cellTargetStatusMemo.get(cat.category_id);

				if (
					cached &&
					cached.fullRev === fullRev &&
					cached.catRev === catRev &&
					cached.goalSig === goalSig &&
					cached.schedSig === schedSig &&
					cached.visibleKey === visibleKey
				) {
					for (const [k, v] of cached.results) {
						map.set(k, v);
					}
					continue;
				}

				const results = new Map<string, ReturnType<typeof computeCellTargetStatusEngine>>();
				for (const mStr of visibleMonths) {
					const key = `${cat.category_id}_${mStr}`;
					const status = computeCellTargetStatusEngine(
						cat,
						mStr,
						categories,
						lookup,
						groupCompanionSettingsMap
					);
					results.set(key, status);
					map.set(key, status);
				}
				cellTargetStatusMemo.set(cat.category_id, {
					fullRev,
					catRev,
					goalSig,
					schedSig,
					visibleKey,
					results
				});
			}
		}

		if (cellTargetStatusMemo.size > categories.length + 50) {
			const activeIds = new Set(categories.map((c) => c.category_id));
			for (const cachedId of cellTargetStatusMemo.keys()) {
				if (!activeIds.has(cachedId)) {
					cellTargetStatusMemo.delete(cachedId);
				}
			}
		}

		return map;
	});

	function getCellTargetStatus(category: Category, monthStr: string) {
		const key = `${category.category_id}_${monthStr}`;
		if (cellTargetStatusMap.has(key)) {
			return cellTargetStatusMap.get(key) ?? null;
		}
		return computeCellTargetStatus(category, monthStr);
	}

	function computeCellTargetStatus(category: Category, monthStr: string) {
		return computeCellTargetStatusEngine(
			category,
			monthStr,
			categories,
			budgetLookupMap,
			groupCompanionSettingsMap
		);
	}

	function calculateAutoAssign(catId: string, monthStr: string, option: string): number {
		return calculateAutoAssignEngine(
			catId,
			monthStr,
			option,
			categories,
			budgetLookupMap,
			rawMonthlyBudgetsMap,
			groupCompanionSettingsMap
		);
	}

	function calculateBulkAutoAssignTotal(catIds: string[], month: string, option: string): number {
		let total = 0;
		for (const catId of catIds) {
			try {
				total += calculateAutoAssign(catId, month, option);
			} catch (e) {
				// Prevent failure, default to 0 for this category
			}
		}
		return roundToCent(total);
	}

	let headerAutoAssignTotals = $derived.by(() => {
		if (!activeAssignModalMonth) {
			return {
				underfunded: 0,
				assigned_last: 0,
				spent_last: 0,
				avg_assigned: 0,
				avg_spent: 0,
				reset_available: 0,
				reset_assigned: 0
			};
		}
		const month = activeAssignModalMonth;
		const visibleCats = getVisibleCategories();
		const activeCats = visibleCats
			.filter((c) => !isGroupBudgeted(c.group_id, month))
			.map((c) => c.category_id);

		// Compute underfunded cleanly: use collective group target for any group with groupTargetType
		// (even if group-budgeted), and individual category targets for all other unlocked groups.
		const catsByGroup = new Map<string, Category[]>();
		for (const cat of visibleCats) {
			let list = catsByGroup.get(cat.group_id);
			if (!list) {
				list = [];
				catsByGroup.set(cat.group_id, list);
			}
			list.push(cat);
		}
		let underfunded = 0;
		const nonTargetedCatIds: string[] = [];
		for (const [groupId, groupCats] of catsByGroup) {
			const groupSettings =
				groupCompanionSettingsMap.get(groupId) ?? getGroupCompanionSettings(groupCats);
			if (groupSettings.groupTargetType) {
				underfunded = roundToCent(
					underfunded + computeGroupTargetAutoAssign(groupCats, month, groupSettings).underfunded
				);
			} else if (!isGroupBudgeted(groupId, month)) {
				for (const c of groupCats) nonTargetedCatIds.push(c.category_id);
			}
		}
		if (nonTargetedCatIds.length > 0) {
			underfunded = roundToCent(
				underfunded + calculateBulkAutoAssignTotal(nonTargetedCatIds, month, 'underfunded')
			);
		}

		return {
			underfunded,
			assigned_last: calculateBulkAutoAssignTotal(activeCats, month, 'assigned_last'),
			spent_last: calculateBulkAutoAssignTotal(activeCats, month, 'spent_last'),
			avg_assigned: calculateBulkAutoAssignTotal(activeCats, month, 'avg_assigned'),
			avg_spent: calculateBulkAutoAssignTotal(activeCats, month, 'avg_spent'),
			reset_available: calculateBulkAutoAssignTotal(activeCats, month, 'reset_available'),
			reset_assigned: calculateBulkAutoAssignTotal(activeCats, month, 'reset_assigned')
		};
	});

	// Target synchronization effect removed to reflect read-only target status view

	function computeGroupTargetAutoAssign(
		groupCats: Category[],
		monthStr: string,
		groupSettings: GroupCompanionSettings
	): { currentlyAssigned: number; underfunded: number; reduce_overfunding: number } {
		if (!groupSettings.groupTargetType || groupSettings.groupTargetAmount === null) {
			return { currentlyAssigned: 0, underfunded: 0, reduce_overfunding: 0 };
		}

		let currentlyAssigned = 0;
		let totalPositiveAvailable = 0;
		for (const cat of groupCats) {
			const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
			if (!b) continue;
			currentlyAssigned += b.budgeted;
			if (b.balance > 0) {
				totalPositiveAvailable += b.balance;
			}
		}
		currentlyAssigned = roundToCent(currentlyAssigned);
		totalPositiveAvailable = roundToCent(totalPositiveAvailable);

		const groupId = groupCats[0]?.group_id ?? '';
		const groupName = groups.find((g) => g.group_id === groupId)?.name ?? 'Group';
		const status = computeGroupUnifiedTargetStatus(
			groupId,
			groupName,
			groupCats,
			groupSettings,
			monthStr,
			budgetLookupMap,
			undefined,
			allMonths
		);

		if (!status || !status.hasTarget || !status.appliesThisMonth || status.goal_snoozed_at) {
			return { currentlyAssigned, underfunded: 0, reduce_overfunding: 0 };
		}

		const underfunded = roundToCent(Math.max(0, status.monthlyNeedsMore));
		let reduce_overfunding: number;
		if (status.isCappedTarget) {
			const capAmount = roundToCent(status.goal_balance_cap ?? status.goal_target);
			const overallFunded = roundToCent(status.overallFunded ?? status.balance);
			const rawOverfunding = roundToCent(Math.max(0, overallFunded - capAmount));
			reduce_overfunding = roundToCent(
				Math.min(rawOverfunding, Math.max(0, currentlyAssigned), totalPositiveAvailable)
			);
		} else if (status.isTrueBalanceGoal) {
			const rawOverfunding = roundToCent(Math.max(0, status.balance - status.goal_target));
			reduce_overfunding = roundToCent(
				Math.min(rawOverfunding, Math.max(0, currentlyAssigned), totalPositiveAvailable)
			);
		} else {
			const rawOverfunding = roundToCent(Math.max(0, currentlyAssigned - status.required));
			reduce_overfunding = roundToCent(Math.min(rawOverfunding, totalPositiveAvailable));
		}

		return { currentlyAssigned, underfunded, reduce_overfunding };
	}

	let autoAssignOptionTotals: Record<string, number> = $derived.by(() => {
		const month = selectedMonth;
		const catIds =
			selectedCategoryIds.size > 0
				? Array.from(selectedCategoryIds).filter((catId) => {
						if (!month) return false;
						const cat = categoryByIdMap.get(catId);
						return cat ? !isGroupBudgeted(cat.group_id, month) : false;
					})
				: selectedGroupId
					? categories
							.filter((c) => c.group_id === selectedGroupId && !c.hidden && !c.deleted)
							.map((c) => c.category_id)
					: [];
		void categories; // Explicit dependency trigger for target updates!
		void monthlyBudgets; // Explicit dependency trigger for budget updates!

		if (!month || catIds.length === 0) {
			return {
				underfunded: 0,
				rta_remaining: 0,
				rollover_rta_remaining: 0,
				assigned_last: 0,
				spent_last: 0,
				avg_assigned: 0,
				avg_spent: 0,
				reset_available: 0,
				reset_assigned: 0,
				reduce_overfunding: 0
			};
		}

		let underfunded = calculateBulkAutoAssignTotal(catIds, month, 'underfunded');
		const assigned_last = calculateBulkAutoAssignTotal(catIds, month, 'assigned_last');
		const spent_last = calculateBulkAutoAssignTotal(catIds, month, 'spent_last');
		const avg_assigned = calculateBulkAutoAssignTotal(catIds, month, 'avg_assigned');
		const avg_spent = calculateBulkAutoAssignTotal(catIds, month, 'avg_spent');
		const reset_available = calculateBulkAutoAssignTotal(catIds, month, 'reset_available');
		const reset_assigned = calculateBulkAutoAssignTotal(catIds, month, 'reset_assigned');
		let reduce_overfunding = calculateBulkAutoAssignTotal(catIds, month, 'reduce_overfunding');

		const rtaCatItems = catIds
			.map((id) => {
				const cat = categoryByIdMap.get(id);
				if (!cat) return null;
				const currBudget = budgetLookupMap.get(`${id}_${month}`);
				return {
					categoryId: id,
					categoryName: cat.name,
					currentAssigned: currBudget ? currBudget.budgeted : 0
				};
			})
			.filter((x): x is NonNullable<typeof x> => x !== null);
		const breakdown = rtaBreakdowns[month];
		let rta_remaining = computeRemainingRtaUpdates(rtaCatItems, breakdown?.total ?? 0).totalDelta;
		let rollover_rta_remaining = computeRemainingRtaUpdates(
			rtaCatItems,
			breakdown?.rolloverRta ?? 0
		).totalDelta;

		// Override underfunded / reduce_overfunding calculations for groups based on collective group-level target
		if (selectedGroupId && selectedCategoryIds.size === 0) {
			const groupCats = categories.filter(
				(c) => c.group_id === selectedGroupId && !c.hidden && !c.deleted
			);
			const groupSettings = getGroupCompanionSettings(groupCats);
			const groupTotals = computeGroupTargetAutoAssign(groupCats, month, groupSettings);
			underfunded = groupTotals.underfunded;
			reduce_overfunding = groupTotals.reduce_overfunding;

			if (isGroupBudgeted(selectedGroupId, month)) {
				rta_remaining = computeGroupBudgetedRemainingRta(
					groupTotals.currentlyAssigned,
					breakdown?.total ?? 0
				).delta;
				rollover_rta_remaining = computeGroupBudgetedRemainingRta(
					groupTotals.currentlyAssigned,
					breakdown?.rolloverRta ?? 0
				).delta;
			}
		}

		return {
			underfunded,
			rta_remaining,
			rollover_rta_remaining,
			assigned_last,
			spent_last,
			avg_assigned,
			avg_spent,
			reset_available,
			reset_assigned,
			reduce_overfunding
		};
	});

	function handleSelectCellRowClick(catId: string, monthStr: string) {
		if (selectedMonth !== monthStr) {
			isTransitioningView = true;
		}
		selectedMonth = monthStr;
		selectedCategoryIds = new Set([catId]);
		selectedGroupId = null;
		anchorMonthStr = monthStr;
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		scheduleDeferredScroll(() => {
			if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
				scrollToMonth(monthStr, 'smooth');
			}
		});
	}

	function handleSelectCell(catId: string, monthStr: string, checked: boolean) {
		if (checked) {
			if (selectedMonth !== monthStr) {
				isTransitioningView = true;
				selectedMonth = monthStr;
				selectedCategoryIds = new Set([catId]);
				selectedGroupId = null;
			} else {
				selectedCategoryIds.add(catId);
				selectedCategoryIds = new Set(selectedCategoryIds);
				selectedGroupId = null;
			}
			anchorMonthStr = monthStr;
			// Defer scrolling to match the deferred width tween and avoid initial render lag
			scheduleDeferredScroll(() => {
				if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
					scrollToMonth(monthStr, 'smooth');
				}
			});
		} else {
			if (selectedMonth === monthStr) {
				selectedCategoryIds.delete(catId);
				selectedCategoryIds = new Set(selectedCategoryIds);
				if (selectedCategoryIds.size === 0 && !selectedGroupId) {
					selectedMonth = null;
				}
			}
		}
	}

	function handleSelectGroupCategories(groupId: string, monthStr: string, select: boolean) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		const isDifferentMonth = selectedMonth !== monthStr;
		if (isDifferentMonth) {
			isTransitioningView = true;
		}
		selectedMonth = monthStr;
		selectedGroupId = null; // Clear group inspector selection

		const newSet = isDifferentMonth ? new Set<string>() : new Set(selectedCategoryIds);

		for (const cat of groupCats) {
			if (select) {
				newSet.add(cat.category_id);
			} else {
				newSet.delete(cat.category_id);
			}
		}

		selectedCategoryIds = newSet;
		anchorMonthStr = monthStr;

		// If no categories are selected anymore, cancel selection completely
		if (selectedCategoryIds.size === 0) {
			handleCancelSelection();
		}
	}

	function handleSelectGroup(groupId: string, monthStr: string, checked: boolean) {
		if (isGroupBudgeted(groupId, monthStr)) {
			if (checked) {
				handleSelectGroupInspector(groupId, monthStr);
			} else {
				if (selectedMonth === monthStr && selectedGroupId === groupId) {
					handleCancelSelection();
				}
			}
		} else {
			handleSelectGroupCategories(groupId, monthStr, checked);
		}
	}

	async function handleUnlockGroup(groupId: string, monthStr: string, groupName: string) {
		await disableGroupBudget(groupId, monthStr, groupName);

		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length > 0) {
			selectedMonth = monthStr;
			selectedGroupId = null; // Clear group inspector selection
			selectedCategoryIds = new Set(groupCats.map((c) => c.category_id));
			anchorMonthStr = monthStr;
		} else {
			handleCancelSelection();
		}
	}
	function handleSelectAllMonth(monthStr: string, checked: boolean) {
		const visibleCats = getVisibleCategories();
		if (checked) {
			if (selectedMonth !== monthStr) {
				isTransitioningView = true;
			}
			selectedMonth = monthStr;
			selectedCategoryIds = new Set(visibleCats.map((c) => c.category_id));
			selectedGroupId = null;
			anchorMonthStr = monthStr;
			// Defer scrolling to match the deferred width tween and avoid initial render lag
			scheduleDeferredScroll(() => {
				if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
					scrollToMonth(monthStr, 'smooth');
				}
			});
		} else {
			if (selectedMonth === monthStr) {
				selectedCategoryIds = new Set();
				selectedMonth = null;
			}
		}
	}

	// Group Inspector state
	let groupNoteText = $state('');
	let isEditingGroupNote = $state(false);
	let isMouseOverGroupNotesCard = $state(false);
	let activeDraftGroupId = $state('');
	let editingGroupTarget = $state(false);
	let isSavingTarget = $state(false);

	let inspectorGroupTargetStatus = $derived.by(() => {
		if (!inspectorGroupId || !inspectorMonth) return null;
		const groupCats = categories.filter(
			(c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted
		);
		const groupSettings = getGroupCompanionSettings(groupCats);
		if (!groupSettings.groupTargetType) return null;
		const groupName = groups.find((g) => g.group_id === inspectorGroupId)?.name ?? 'Category Group';
		return computeGroupUnifiedTargetStatus(
			inspectorGroupId,
			groupName,
			groupCats,
			groupSettings,
			inspectorMonth,
			budgetLookupMap,
			undefined,
			allMonths
		);
	});

	let inspectorGroupRebalance = $derived.by(() => {
		if (!inspectorGroupId || !inspectorMonth) return null;
		const groupCats = categories.filter(
			(c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted
		);
		if (groupCats.length < 2) return null;
		const groupSettings = getGroupCompanionSettings(groupCats);
		if (!groupSettings.groupTargetType) return null;
		const items = groupCats.map((cat) => {
			const b = budgetLookupMap.get(`${cat.category_id}_${inspectorMonth}`);
			return {
				categoryId: cat.category_id,
				categoryName: cat.name,
				currentBudgeted: b ? b.budgeted : 0,
				currentBalance: b ? b.balance : 0
			};
		});
		const result = computeGroupRebalanceUpdates(items);
		return result.coverableAmount > 0.005 ? result : null;
	});

	let inspectorGroupStats = $derived.by(() => {
		if (!inspectorGroupId || !inspectorMonth) {
			return {
				availableBalance: 0,
				rollover: 0,
				assigned: 0,
				cashSpending: 0,
				creditSpending: 0,
				scheduledActivity: 0,
				upcomingCount: 0,
				upcomingTotal: 0
			};
		}
		const groupCats = categories.filter(
			(c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted
		);
		const groupCatIds = new Set(groupCats.map((c) => c.category_id));
		let availableBalance = 0;
		let rollover = 0;
		let assigned = 0;
		let cashSpending = 0;
		let creditSpending = 0;
		let scheduledActivity = 0;
		const schedEnabled = settingsService.enableScheduledInActivity;

		for (const cat of groupCats) {
			const key = `${cat.category_id}_${inspectorMonth}`;
			const b = budgetLookupMap.get(key);
			if (b) {
				availableBalance += b.balance;
				assigned += b.budgeted;
				rollover += Math.max(0, roundToCent(b.balance - b.budgeted - b.activity));
				if (b.cash_outflows !== undefined && b.cash_outflows !== null) {
					cashSpending += b.cash_outflows;
				} else {
					const rawBudget = rawMonthlyBudgetsMap.get(key);
					cashSpending += rawBudget ? rawBudget.activity : 0;
				}
				if (b.credit_outflows !== undefined && b.credit_outflows !== null) {
					creditSpending += b.credit_outflows;
				}
			}
			if (schedEnabled) {
				scheduledActivity += scheduledCategoryMonthSums.get(key) || 0;
			}
		}

		const monthPrefix = inspectorMonth.slice(0, 7);
		let upcomingCount = 0;
		let upcomingTotal = 0;
		for (const tx of budgetRepository.scheduledTransactions) {
			if (!tx.deleted && groupCatIds.has(tx.category_id) && tx.date?.startsWith(monthPrefix)) {
				upcomingCount++;
				upcomingTotal += tx.amount || 0;
			}
		}

		return {
			availableBalance: roundToCent(availableBalance),
			rollover: roundToCent(rollover),
			assigned: roundToCent(assigned),
			cashSpending: roundToCent(cashSpending),
			creditSpending: roundToCent(creditSpending),
			scheduledActivity: roundToCent(scheduledActivity),
			upcomingCount,
			upcomingTotal: roundToCent(upcomingTotal)
		};
	});

	$effect(() => {
		if (inspectorGroupId) {
			const id = inspectorGroupId;
			if (activeDraftGroupId !== id) {
				const groupCats = categories.filter((c) => c.group_id === id && !c.hidden && !c.deleted);
				const groupSettings = getGroupCompanionSettings(groupCats);
				groupNoteText = groupSettings.groupNote || '';
				isEditingGroupNote = false;
				editingGroupTarget = false;
				activeDraftGroupId = id;
			}
		} else {
			groupNoteText = '';
			isEditingGroupNote = false;
			activeDraftGroupId = '';
			editingGroupTarget = false;
		}
	});

	function buildRestoreGroupTargetsBatch(groupId: string, excludeCategoryId?: string) {
		const groupCats = categories.filter(
			(c) =>
				c.group_id === groupId && !c.hidden && !c.deleted && c.category_id !== excludeCategoryId
		);
		const batch: Array<{
			categoryId: string;
			categoryName: string;
			target?: {
				goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
				goalTarget: number | null;
				goalTargetMonth?: string | null;
				goalNeedsWholeAmount?: boolean | null;
				goalCadence?: number | null;
				goalCadenceFrequency?: number | null;
				goalDay?: number | null;
				goalCreatedOn?: string | null;
			};
			note?: { value: string | null };
		}> = [];

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			const oldNote = cat.note ?? null;
			const saved = parsed.settings.savedTargetBeforeGroup ?? null;

			stripGroupTargetSettings(parsed.settings);
			delete parsed.settings.savedTargetBeforeGroup;

			let targetUpdate:
				| {
						goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
						goalTarget: number | null;
						goalTargetMonth?: string | null;
						goalNeedsWholeAmount?: boolean | null;
						goalCadence?: number | null;
						goalCadenceFrequency?: number | null;
						goalDay?: number | null;
						goalCreatedOn?: string | null;
				  }
				| undefined;

			if (saved?.kind === 'native') {
				targetUpdate = {
					goalType: saved.goalType,
					goalTarget: saved.goalTarget,
					goalTargetMonth: saved.goalTargetMonth ?? null,
					goalNeedsWholeAmount: !!saved.goalNeedsWholeAmount,
					goalCadence: saved.goalCadence ?? null,
					goalCadenceFrequency: saved.goalCadenceFrequency ?? null,
					goalDay: saved.goalDay ?? null,
					goalCreatedOn: saved.goalCreatedOn ?? null
				};
				delete parsed.settings.customTarget;
			} else if (saved?.kind === 'custom') {
				parsed.settings.customTarget = saved.customTarget;
				if (cat.goal_type) {
					targetUpdate = {
						goalType: null,
						goalTarget: null,
						goalTargetMonth: null,
						goalNeedsWholeAmount: null,
						goalCadence: null,
						goalCadenceFrequency: null,
						goalDay: null,
						goalCreatedOn: null
					};
				}
			}

			const finalNote = formatCategoryNote(parsed.userNote, parsed.settings).trim() || null;
			if (targetUpdate || finalNote !== oldNote) {
				batch.push({
					categoryId: cat.category_id,
					categoryName: cat.name,
					...(targetUpdate ? { target: targetUpdate } : {}),
					...(finalNote !== oldNote ? { note: { value: finalNote } } : {})
				});
			}
		}

		return batch;
	}

	// Sync logic for group settings
	async function saveGroupSettings(
		groupId: string,
		updates: {
			note?: string | null;
			targetType?: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | null;
			targetAmount?: number | null;
			targetMonth?: string | null;
			targetNeedsWhole?: boolean | null;
			targetCadence?: number | null;
			targetCadenceFrequency?: number | null;
			targetDay?: number | null;
			targetCreatedOn?: string | null;
			targetCap?: number | null;
			targetSnoozedMonths?: string[] | null;
		}
	) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		if (updates.targetType === null) {
			const restoreBatch = buildRestoreGroupTargetsBatch(groupId);
			if (restoreBatch.length > 0) {
				await syncManager.bulkUpdateTargetsAndNotes(restoreBatch);
			}
			return;
		}

		const isSettingGroupTarget = updates.targetType !== undefined && updates.targetType !== null;
		const atomicBatch: Array<{
			categoryId: string;
			categoryName: string;
			target?: {
				goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
				goalTarget: number | null;
				goalTargetMonth?: string | null;
				goalNeedsWholeAmount?: boolean | null;
				goalCadence?: number | null;
				goalCadenceFrequency?: number | null;
				goalDay?: number | null;
				goalCreatedOn?: string | null;
			};
			note?: { value: string | null };
		}> = [];
		const noteUpdates: Array<{ categoryId: string; note: string | null; categoryName: string }> =
			[];

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			const oldNote = cat.note ?? null;
			let clearNativeTarget = false;

			if (updates.note !== undefined) {
				if (updates.note === null || updates.note === '') {
					delete parsed.settings.groupNote;
				} else {
					parsed.settings.groupNote = updates.note;
				}
			}
			if (isSettingGroupTarget && updates.targetType) {
				// Snapshot existing live target once (never overwrite an existing backup on edit)
				if (!parsed.settings.savedTargetBeforeGroup) {
					const existingSnapshot = snapshotCategoryTarget(cat);
					if (existingSnapshot) {
						parsed.settings.savedTargetBeforeGroup = existingSnapshot;
					}
				}
				if (parsed.settings.customTarget) {
					delete parsed.settings.customTarget;
				}
				if (cat.goal_type) {
					clearNativeTarget = true;
				}

				parsed.settings.groupTargetType = updates.targetType;
				if (updates.targetAmount !== undefined) {
					if (updates.targetAmount === null) delete parsed.settings.groupTargetAmount;
					else parsed.settings.groupTargetAmount = updates.targetAmount;
				}
				if (updates.targetMonth !== undefined) {
					if (updates.targetMonth === null) delete parsed.settings.groupTargetMonth;
					else parsed.settings.groupTargetMonth = updates.targetMonth;
				}
				if (updates.targetNeedsWhole !== undefined) {
					if (updates.targetNeedsWhole === null) delete parsed.settings.groupTargetNeedsWholeAmount;
					else parsed.settings.groupTargetNeedsWholeAmount = updates.targetNeedsWhole;
				}
				if (updates.targetCadence !== undefined) {
					if (updates.targetCadence === null) delete parsed.settings.groupTargetCadence;
					else parsed.settings.groupTargetCadence = updates.targetCadence;
				}
				if (updates.targetCadenceFrequency !== undefined) {
					if (updates.targetCadenceFrequency === null)
						delete parsed.settings.groupTargetCadenceFrequency;
					else parsed.settings.groupTargetCadenceFrequency = updates.targetCadenceFrequency;
				}
				if (updates.targetDay !== undefined) {
					if (updates.targetDay === null) delete parsed.settings.groupTargetDay;
					else parsed.settings.groupTargetDay = updates.targetDay;
				}
				if (updates.targetCreatedOn !== undefined) {
					if (updates.targetCreatedOn === null) delete parsed.settings.groupTargetCreatedOn;
					else parsed.settings.groupTargetCreatedOn = updates.targetCreatedOn;
				}
				if (updates.targetCap !== undefined) {
					if (updates.targetCap === null) delete parsed.settings.groupTargetCap;
					else parsed.settings.groupTargetCap = updates.targetCap;
				}
			}
			if (updates.targetSnoozedMonths !== undefined) {
				if (!updates.targetSnoozedMonths || updates.targetSnoozedMonths.length === 0) {
					delete parsed.settings.groupTargetSnoozedMonths;
				} else {
					parsed.settings.groupTargetSnoozedMonths = updates.targetSnoozedMonths;
				}
			}

			const newNote = formatCategoryNote(parsed.userNote, parsed.settings);
			const finalNote = newNote || null;

			if (isSettingGroupTarget) {
				if (clearNativeTarget || finalNote !== oldNote) {
					atomicBatch.push({
						categoryId: cat.category_id,
						categoryName: cat.name,
						...(clearNativeTarget
							? {
									target: {
										goalType: null,
										goalTarget: null,
										goalTargetMonth: null,
										goalNeedsWholeAmount: null,
										goalCadence: null,
										goalCadenceFrequency: null,
										goalDay: null,
										goalCreatedOn: null
									}
								}
							: {}),
						...(finalNote !== oldNote ? { note: { value: finalNote } } : {})
					});
				}
			} else if (finalNote !== oldNote) {
				noteUpdates.push({
					categoryId: cat.category_id,
					note: finalNote,
					categoryName: cat.name
				});
			}
		}

		if (isSettingGroupTarget) {
			if (atomicBatch.length > 0) {
				await syncManager.bulkUpdateTargetsAndNotes(atomicBatch);
			}
		} else if (noteUpdates.length > 0) {
			await syncManager.bulkUpdateNotes(noteUpdates);
		}
	}

	async function saveGroupTarget() {
		if (!inspectorGroupId || isSavingTarget) return;
		const targetGroupId = inspectorGroupId;
		const amount = roundToCent(parseTargetAmount(targetFormAmount));
		if (isNaN(amount) || amount <= 0) return;

		const groupCats = categories.filter(
			(c) => c.group_id === targetGroupId && !c.hidden && !c.deleted
		);
		const groupSettings = getGroupCompanionSettings(groupCats);

		const normalizedCurrentMonth =
			currentMonthStr.length === 7 ? `${currentMonthStr}-01` : `${currentMonthStr.slice(0, 7)}-01`;
		const effectiveMonth = inspectorMonth
			? `${inspectorMonth.slice(0, 7)}-01`
			: normalizedCurrentMonth;
		const existingCreatedOn = groupSettings.groupTargetCreatedOn ?? null;
		const normalizedFormCreationMonth = targetFormCreationMonth
			? `${targetFormCreationMonth.slice(0, 7)}-01`
			: null;
		const normalizedOriginalCreationMonth = targetOriginalCreationMonth
			? `${targetOriginalCreationMonth.slice(0, 7)}-01`
			: null;

		isSavingTarget = true;
		try {
			if (
				(targetFrequency === 'monthly' || targetFrequency === 'weekly') &&
				targetFormBehavior === 'capped_set_aside'
			) {
				const capAmount = roundToCent(parseTargetAmount(targetFormCapAmount));
				if (isNaN(capAmount) || capAmount <= 0) return;

				const createdOn =
					normalizedFormCreationMonth &&
					normalizedFormCreationMonth !== normalizedOriginalCreationMonth
						? normalizedFormCreationMonth
						: existingCreatedOn
							? `${existingCreatedOn.slice(0, 7)}-01`
							: effectiveMonth;

				await saveGroupSettings(targetGroupId, {
					targetType: 'CAPPED_MF',
					targetAmount: amount,
					targetCap: capAmount,
					targetMonth: null,
					targetNeedsWhole: true,
					targetCadence: targetFrequency === 'weekly' ? 2 : 1,
					targetCadenceFrequency: 1,
					targetDay: targetFrequency === 'weekly' ? targetFormDayOfWeek : targetFormDayOfMonth,
					targetCreatedOn: createdOn
				});
				if (inspectorGroupId === targetGroupId) editingGroupTarget = false;
				return;
			}

			let targetType: 'TB' | 'TBD' | 'MF' | 'NEED' = 'NEED';
			let targetMonth: string | null = null;
			let targetNeedsWhole = false;
			let targetCadence: number | null = null;
			let targetCadenceFrequency: number | null = null;
			let targetDay: number | null = null;
			const normalizedTargetDate = targetFormDate ? normalizeDateToYMD(targetFormDate) : null;

			if (targetFrequency === 'weekly') {
				targetType = 'NEED';
				targetCadence = 2;
				targetCadenceFrequency = 1;
				targetDay = targetFormDayOfWeek;
				targetNeedsWhole = targetFormBehavior === 'set_aside';
			} else if (targetFrequency === 'monthly') {
				targetCadence = 1;
				targetCadenceFrequency = 1;
				targetDay = targetFormDayOfMonth;
				if (targetFormBehavior === 'balance') {
					targetType = 'TB';
					targetNeedsWhole = false;
				} else if (targetFormBehavior === 'set_aside') {
					targetType = 'NEED';
					targetNeedsWhole = true;
				} else {
					targetType = 'NEED';
					targetNeedsWhole = false;
				}
			} else if (targetFrequency === 'yearly') {
				targetCadence = 13;
				targetCadenceFrequency = 1;
				targetMonth = normalizedTargetDate;
				if (targetFormBehavior === 'balance') {
					targetType = 'TBD';
					targetNeedsWhole = false;
				} else if (targetFormBehavior === 'set_aside') {
					targetType = 'NEED';
					targetNeedsWhole = true;
				} else {
					targetType = 'NEED';
					targetNeedsWhole = false;
				}
			} else if (targetFrequency === 'custom') {
				targetMonth = normalizedTargetDate;
				if (targetFormBehavior === 'balance') {
					targetType = 'TBD';
					targetNeedsWhole = false;
				} else if (targetFormBehavior === 'set_aside') {
					targetType = 'NEED';
					targetNeedsWhole = true;
				} else {
					targetType = 'NEED';
					targetNeedsWhole = false;
				}
				if (targetFormRepeat) {
					targetCadence = targetFormCadenceUnit === 2 ? 13 : 1;
					targetCadenceFrequency = Math.max(1, targetFormCadenceFreq);
				} else {
					targetCadence = 0;
					targetCadenceFrequency = 1;
				}
			}

			let createdOn: string;
			const existingTargetMonth = normalizeDateToYMD(groupSettings.groupTargetMonth);
			if (
				normalizedFormCreationMonth &&
				normalizedFormCreationMonth !== normalizedOriginalCreationMonth
			) {
				createdOn = normalizedFormCreationMonth;
			} else if (!existingCreatedOn) {
				createdOn = effectiveMonth;
			} else if (
				targetCadence === 0 &&
				targetMonth &&
				targetMonth !== existingTargetMonth &&
				effectiveMonth.slice(0, 7).localeCompare(existingCreatedOn.slice(0, 7)) > 0
			) {
				createdOn = effectiveMonth;
			} else {
				createdOn = normalizedFormCreationMonth || `${existingCreatedOn.slice(0, 7)}-01`;
			}

			await saveGroupSettings(targetGroupId, {
				targetType,
				targetAmount: amount,
				targetMonth,
				targetNeedsWhole,
				targetCadence,
				targetCadenceFrequency,
				targetDay,
				targetCreatedOn: createdOn,
				targetCap: null
			});
			if (inspectorGroupId === targetGroupId) editingGroupTarget = false;
		} finally {
			isSavingTarget = false;
		}
	}

	async function deleteGroupTarget() {
		if (!inspectorGroupId || isSavingTarget) return;
		const targetGroupId = inspectorGroupId;
		isSavingTarget = true;
		try {
			await saveGroupSettings(targetGroupId, { targetType: null });
			if (inspectorGroupId === targetGroupId) editingGroupTarget = false;
		} finally {
			isSavingTarget = false;
		}
	}

	async function toggleGroupSnooze(event?: Event) {
		if (event) event.preventDefault();
		if (!inspectorGroupId || !inspectorMonth) return;
		const isCurrentMonth = inspectorMonth.slice(0, 7) === currentMonthStr.slice(0, 7);
		if (!isCurrentMonth) return;

		const groupCats = categories.filter(
			(c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted
		);
		const groupSettings = getGroupCompanionSettings(groupCats);
		if (!groupSettings.groupTargetType) return;

		const monthYm = inspectorMonth.slice(0, 7);
		const existing = groupSettings.groupTargetSnoozedMonths ?? [];
		const nextSnoozed = existing.includes(monthYm)
			? existing.filter((m) => m !== monthYm)
			: [...existing, monthYm].sort((a, b) => a.localeCompare(b));

		await saveGroupSettings(inspectorGroupId, { targetSnoozedMonths: nextSnoozed });
	}

	async function runCoverGroupOverspending() {
		if (!inspectorGroupId || !inspectorMonth || isAssigningInProgress) return;
		const rebalance = inspectorGroupRebalance;
		if (!rebalance || rebalance.updates.length === 0) return;

		isAssigningInProgress = true;
		try {
			const monthStr = inspectorMonth;
			await syncManager.bulkUpdateBudgets(
				rebalance.updates.map((u) => ({
					categoryId: u.categoryId,
					month: monthStr,
					newBudgeted: u.newBudgeted,
					categoryName: u.categoryName
				}))
			);
			const groupName =
				groups.find((g) => g.group_id === inspectorGroupId)?.name ?? 'Category Group';
			syncManager.addLog(
				`Covered ${formatCurrencyWithSymbol(rebalance.coverableAmount)} of overspending within "${groupName}" (${formatMonthHeader(monthStr)}).`,
				'success'
			);
		} finally {
			isAssigningInProgress = false;
		}
	}

	function handleSelectGroupInspector(groupId: string, monthStr: string) {
		if (selectedMonth !== monthStr) {
			isTransitioningView = true;
		}
		selectedMonth = monthStr;
		selectedCategoryIds = new Set();
		selectedGroupId = groupId;
		anchorMonthStr = monthStr;
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		scheduleDeferredScroll(() => {
			if (selectedGroupId === groupId && selectedMonth === monthStr) {
				scrollToMonth(monthStr, 'smooth');
			}
		});
	}

	function handleCancelSelection() {
		selectedCategoryIds = new Set();
		selectedGroupId = null;
		selectedMonth = null;
	}

	function isGroupChecked(groupId: string, monthStr: string): boolean {
		if (selectedMonth !== monthStr) return false;
		if (selectedGroupId === groupId) return true;
		const groupCats = getGroupCategories(groupId);
		if (groupCats.length === 0) return false;
		return groupCats.every((c) => selectedCategoryIds.has(c.category_id));
	}

	function isGroupIndeterminate(groupId: string, monthStr: string): boolean {
		if (selectedMonth !== monthStr) return false;
		const groupCats = getGroupCategories(groupId);
		const count = groupCats.filter((c) => selectedCategoryIds.has(c.category_id)).length;
		return count > 0 && count < groupCats.length;
	}

	function isMonthChecked(monthStr: string): boolean {
		if (selectedMonth !== monthStr) return false;
		const visibleCats = getVisibleCategories();
		if (visibleCats.length === 0) return false;
		return visibleCats.every((c) => selectedCategoryIds.has(c.category_id));
	}

	async function runGroupAutoAssign(option: string) {
		if (!selectedMonth || !selectedGroupId || isAssigningInProgress) return;
		isAssigningInProgress = true;

		try {
			const monthStr = selectedMonth;
			const groupId = selectedGroupId;
			const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
			const groupSettings = getGroupCompanionSettings(groupCats);

			// If using 'underfunded', handle it with group target distribution. If no group target is defined, do nothing (do not fallback to individual category targets)
			if (option === 'underfunded') {
				const { currentlyAssigned, underfunded: amountNeeded } = computeGroupTargetAutoAssign(
					groupCats,
					monthStr,
					groupSettings
				);
				if (amountNeeded > 0) {
					const newTotalBudget = roundToCent(currentlyAssigned + amountNeeded);
					const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';

					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);
				}
				return;
			}

			// If using 'reduce_overfunding', reduce collective group budget down to target (capped by positive available balance). If no group target is defined, do nothing (do not fallback to individual category targets)
			if (option === 'reduce_overfunding') {
				const { currentlyAssigned, reduce_overfunding: overfunding } = computeGroupTargetAutoAssign(
					groupCats,
					monthStr,
					groupSettings
				);
				if (overfunding > 0) {
					const newTotalBudget = roundToCent(currentlyAssigned - overfunding);
					const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';

					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);
				}
				return;
			}

			// Handle remaining Ready to Assign / Rollover RTA (positive assigns across group; negative deducts clamped to 0)
			if (option === 'rta_remaining' || option === 'rollover_rta_remaining') {
				const breakdown = rtaBreakdowns[monthStr];
				const rtaAmount = roundToCent(
					option === 'rta_remaining' ? (breakdown?.total ?? 0) : (breakdown?.rolloverRta ?? 0)
				);
				if (Math.abs(rtaAmount) < 0.005) return;

				if (isGroupBudgeted(groupId, monthStr)) {
					const currentlyAssigned = roundToCent(
						groupCats.reduce((sum, cat) => {
							const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
							return sum + (b ? b.budgeted : 0);
						}, 0)
					);
					const { newTotalBudget, delta } = computeGroupBudgetedRemainingRta(
						currentlyAssigned,
						rtaAmount
					);
					if (Math.abs(delta) < 0.005) return;
					const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';
					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);
					return;
				}

				const catItems = groupCats.map((cat) => {
					const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
					return {
						categoryId: cat.category_id,
						categoryName: cat.name,
						currentAssigned: b ? b.budgeted : 0
					};
				});
				const { updates } = computeRemainingRtaUpdates(catItems, rtaAmount);
				if (updates.length > 0) {
					await syncManager.bulkUpdateBudgets(
						updates.map((u) => ({
							categoryId: u.categoryId,
							month: monthStr,
							newBudgeted: u.newBudgeted,
							categoryName: u.categoryName
						}))
					);
					syncManager.addLog(
						`Group Auto-Assign (${option === 'rta_remaining' ? 'Ready to Assign' : 'Rollover RTA'}) completed for ${updates.length} categories in ${formatMonthHeader(monthStr)}!`,
						'success'
					);
				}
				return;
			}

			// Otherwise, iterate through all sub-categories and apply standard auto-assign
			const updatesToApply: Array<{
				categoryId: string;
				month: string;
				newBudgeted: number;
				categoryName: string;
			}> = [];
			for (const cat of groupCats) {
				const catId = cat.category_id;
				const finalValue = calculateAutoAssign(catId, monthStr, option);

				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;

				if (Math.abs(finalValue - oldValue) > 0.001) {
					updatesToApply.push({
						categoryId: catId,
						month: monthStr,
						newBudgeted: finalValue,
						categoryName: cat.name
					});
				}
			}

			if (updatesToApply.length > 0) {
				await syncManager.bulkUpdateBudgets(updatesToApply);
				syncManager.addLog(
					`Group Auto-Assign completed for ${updatesToApply.length} categories in ${formatMonthHeader(monthStr)}!`,
					'success'
				);
			}

			// If group was locked, update only the active lock event total without redistributing per-category assignments
			if (isGroupBudgeted(groupId, monthStr)) {
				const assignedByCat = new Map(updatesToApply.map((u) => [u.categoryId, u.newBudgeted]));
				let currentlyAssigned = 0;
				groupCats.forEach((cat) => {
					const budgeted = assignedByCat.has(cat.category_id)
						? assignedByCat.get(cat.category_id)!
						: budgetLookupMap.get(`${cat.category_id}_${monthStr}`)?.budgeted || 0;
					currentlyAssigned += budgeted;
				});
				const newTotalBudget = roundToCent(currentlyAssigned);
				const searchMonth = monthStr.slice(0, 7);
				const latestCats = await db.categories.bulkGet(groupCats.map((c) => c.category_id));
				const noteUpdates: Array<{
					categoryId: string;
					note: string | null;
					categoryName: string;
				}> = [];
				for (let i = 0; i < groupCats.length; i++) {
					const cat = groupCats[i];
					const latestCat = latestCats[i] || cat;
					const parsed = parseCategoryNote(latestCat.note);
					parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
					parsed.settings.events.push({
						type: 'active',
						month: searchMonth,
						amount: newTotalBudget
					});
					const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings) || null;
					if (combinedNote !== (latestCat.note ?? null)) {
						noteUpdates.push({
							categoryId: cat.category_id,
							note: combinedNote,
							categoryName: cat.name
						});
					}
				}
				if (noteUpdates.length > 0) {
					await syncManager.bulkUpdateNotes(noteUpdates);
				}
			}
		} finally {
			isAssigningInProgress = false;
		}
	}

	async function runAutoAssign(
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
	) {
		if (!selectedMonth || selectedCategoryIds.size === 0 || isAssigningInProgress) return;
		isAssigningInProgress = true;

		const monthStr = selectedMonth;
		const catsToProcess = Array.from(selectedCategoryIds);
		const updatesToApply: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}> = [];

		try {
			syncManager.addLog(
				`Starting bulk Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`,
				'info'
			);

			if (option === 'rta_remaining' || option === 'rollover_rta_remaining') {
				const breakdown = rtaBreakdowns[monthStr];
				const rtaAmount = roundToCent(
					option === 'rta_remaining' ? (breakdown?.total ?? 0) : (breakdown?.rolloverRta ?? 0)
				);
				const catItems = catsToProcess
					.map((catId) => {
						const category = categoryByIdMap.get(catId);
						if (!category || isGroupBudgeted(category.group_id, monthStr)) return null;
						const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
						return {
							categoryId: catId,
							categoryName: category.name,
							currentAssigned: currBudget ? currBudget.budgeted : 0
						};
					})
					.filter((x): x is NonNullable<typeof x> => x !== null);
				const { updates } = computeRemainingRtaUpdates(catItems, rtaAmount);
				if (updates.length > 0) {
					await syncManager.bulkUpdateBudgets(
						updates.map((u) => ({
							categoryId: u.categoryId,
							month: monthStr,
							newBudgeted: u.newBudgeted,
							categoryName: u.categoryName
						}))
					);
				}
				syncManager.addLog(
					`Auto-Assign (${option === 'rta_remaining' ? 'Ready to Assign' : 'Rollover RTA'}) completed for ${updates.length} categories in ${formatMonthHeader(monthStr)}!`,
					'success'
				);
				return;
			}

			for (const catId of catsToProcess) {
				const category = categoryByIdMap.get(catId);
				if (!category) continue;

				if (isGroupBudgeted(category.group_id, monthStr)) {
					continue;
				}

				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === 'underfunded') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = roundToCent(currentAmount + assignedValue);
				} else if (option === 'reduce_overfunding') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = roundToCent(currentAmount - assignedValue);
				}

				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;

				if (Math.abs(finalValue - oldValue) > 0.001) {
					updatesToApply.push({
						categoryId: catId,
						month: monthStr,
						newBudgeted: finalValue,
						categoryName: category.name
					});
				}
			}

			if (updatesToApply.length > 0) {
				await syncManager.bulkUpdateBudgets(updatesToApply);
			}

			syncManager.addLog(
				`Bulk Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`,
				'success'
			);
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : String(err);
			syncManager.addLog(`Auto-Assign error: ${message}`, 'error');
		} finally {
			isAssigningInProgress = false;
		}
	}

	async function runMonthAutoAssign(
		monthStr: string,
		option:
			| 'underfunded'
			| 'assigned_last'
			| 'spent_last'
			| 'avg_assigned'
			| 'avg_spent'
			| 'reset_available'
			| 'reset_assigned'
	) {
		if (isAssigningInProgress) return;
		isAssigningInProgress = true;
		activeAssignModalMonth = null; // Close modal immediately

		const catsToProcess = getVisibleCategories().map((c) => c.category_id);
		const updatesToApply: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}> = [];

		try {
			syncManager.addLog(
				`Starting header Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`,
				'info'
			);

			const groupTargetedGroupIds = new Set<string>();
			const groupNoteUpdates: Array<{
				categoryId: string;
				note: string | null;
				categoryName: string;
			}> = [];

			if (option === 'underfunded') {
				const catsByGroup = new Map<string, Category[]>();
				for (const catId of catsToProcess) {
					const cat = categoryByIdMap.get(catId);
					if (!cat) continue;
					let list = catsByGroup.get(cat.group_id);
					if (!list) {
						list = [];
						catsByGroup.set(cat.group_id, list);
					}
					list.push(cat);
				}

				for (const [groupId, groupCats] of catsByGroup) {
					const groupSettings =
						groupCompanionSettingsMap.get(groupId) ?? getGroupCompanionSettings(groupCats);
					if (!groupSettings.groupTargetType) continue;
					groupTargetedGroupIds.add(groupId);
					const { currentlyAssigned, underfunded: amountNeeded } = computeGroupTargetAutoAssign(
						groupCats,
						monthStr,
						groupSettings
					);
					if (amountNeeded > 0) {
						const newTotalBudget = roundToCent(currentlyAssigned + amountNeeded);
						const plan = computeGroupBudgetPlan(groupId, monthStr, newTotalBudget);
						groupNoteUpdates.push(...plan.noteUpdates);
						updatesToApply.push(...plan.budgetUpdates);
					}
				}
			}

			for (const catId of catsToProcess) {
				const category = categoryByIdMap.get(catId);
				if (!category) continue;

				if (groupTargetedGroupIds.has(category.group_id)) {
					continue;
				}
				if (isGroupBudgeted(category.group_id, monthStr)) {
					continue;
				}

				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === 'underfunded') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = roundToCent(currentAmount + assignedValue);
				}

				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;

				if (Math.abs(finalValue - oldValue) > 0.001) {
					updatesToApply.push({
						categoryId: catId,
						month: monthStr,
						newBudgeted: finalValue,
						categoryName: category.name
					});
				}
			}

			// Emit notes and budget assignments together before starting the sync worker so
			// YNAB commits one ChangeSet and a single Undo reverts both individual categories
			// and the group budget assignment field.
			if (groupNoteUpdates.length > 0 || updatesToApply.length > 0) {
				await syncManager.bulkUpdateNotesAndBudgets(groupNoteUpdates, updatesToApply);
			}

			syncManager.addLog(
				`Header Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`,
				'success'
			);
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : String(err);
			syncManager.addLog(`Header Auto-Assign error: ${message}`, 'error');
		} finally {
			isAssigningInProgress = false;
		}
	}
</script>

<svelte:head>
	{#if !budgetRepository.isEmberSyncMode}
		<title>Advanced Plan for YNAB</title>
	{/if}
</svelte:head>

<svelte:window
	onmousedowncapture={handleWindowMousedownCapture}
	onclick={(e) => {
		if (!isAdvancedPlanActive()) return;
		if (activeRtaPopupMonth !== null) {
			const target = e.target as HTMLElement;
			if (!target.closest('[data-rta-container]')) {
				activeRtaPopupMonth = null;
			}
		}
		if (activeAssignModalMonth !== null) {
			const target = e.target as HTMLElement;
			if (!target.closest('.ynab-assign-modal') && !target.closest('.header-icon-button')) {
				activeAssignModalMonth = null;
			}
		}
		if (activeNoteModalMonth !== null) {
			const target = e.target as HTMLElement;
			if (
				!target.closest('.ynab-multimonth-note-popover') &&
				!target.closest('.header-icon-button')
			) {
				activeNoteModalMonth = null;
			}
		}
		if (showMonthPicker) {
			const target = e.target as HTMLElement;
			if (!target.closest('[data-month-picker-container]')) {
				showMonthPicker = false;
			}
		}
		if (showTxModal) {
			const target = e.target as HTMLElement;
			if (
				!target.closest('.modal') &&
				!target.closest('.budget-activity') &&
				!target.closest('.budget-table-cell-activity')
			) {
				showTxModal = false;
			}
		}
		if (showMoveMoneyModal) {
			const target = e.target as HTMLElement;
			if (
				!target.closest('.modal') &&
				!target.closest('.modal-budget-move-money') &&
				!target.closest('.ynab-new-budget-available-number')
			) {
				showMoveMoneyModal = false;
			}
		}
		if (showEditCategoryModal) {
			const target = e.target as HTMLElement;
			if (
				!target.closest('.modal') &&
				!target.closest('.modal-budget-edit-category') &&
				!target.closest('.budget-table-cell-edit-category') &&
				!target.closest('.inspector-category-edit')
			) {
				showEditCategoryModal = false;
			}
		}
		if (showAddCategoryModal) {
			const target = e.target as HTMLElement;
			if (
				!target.closest('.modal') &&
				!target.closest('.modal-add-sub-category') &&
				!target.closest('.budget-table-cell-add-category')
			) {
				showAddCategoryModal = false;
			}
		}
	}}
	onkeydown={(e) => {
		if (!isAdvancedPlanActive()) return;
		// Keyboard Shortcuts for Undo/Redo
		if ((e.ctrlKey || e.metaKey) && !e.altKey) {
			const isInputFocused =
				document.activeElement instanceof HTMLInputElement ||
				document.activeElement instanceof HTMLTextAreaElement;
			if (!isInputFocused) {
				if (e.key.toLowerCase() === 'z') {
					if (e.shiftKey) {
						e.preventDefault();
						redo();
					} else {
						e.preventDefault();
						undo();
					}
				} else if (e.key.toLowerCase() === 'y') {
					e.preventDefault();
					redo();
				}
			}
		}

		if (e.key === 'Escape') {
			if (showSettingsModal) {
				e.preventDefault();
				showSettingsModal = false;
			} else if (showRecentMovesModal) {
				e.preventDefault();
				showRecentMovesModal = false;
			} else if (showTxModal) {
				e.preventDefault();
				showTxModal = false;
			} else if (showMoveMoneyModal) {
				e.preventDefault();
				showMoveMoneyModal = false;
			} else if (showAddCategoryModal) {
				e.preventDefault();
				showAddCategoryModal = false;
			} else if (showEditCategoryModal) {
				e.preventDefault();
				showEditCategoryModal = false;
			} else if (activeNoteModalMonth !== null) {
				e.preventDefault();
				activeNoteModalMonth = null;
			} else if (activeRtaPopupMonth !== null) {
				e.preventDefault();
				activeRtaPopupMonth = null;
			} else if (activeAssignModalMonth !== null) {
				e.preventDefault();
				activeAssignModalMonth = null;
			} else if (showMonthPicker) {
				e.preventDefault();
				showMonthPicker = false;
			} else if (selectedCategoryIds.size > 0 || selectedGroupId !== null) {
				e.preventDefault();
				handleCancelSelection();
				if (document.activeElement instanceof HTMLInputElement) {
					document.activeElement.blur();
				}
			}
		}
	}}
/>

<div
	class="ynab-advanced-plan-root {targetThemeColor} absolute inset-0 overflow-hidden bg-ynab-bg-cards-container font-sans text-[var(--ynab-color-text-primary)] {isEditingNote ||
	isEditingGroupNote
		? 'is-editing-note'
		: ''}"
	data-theme={targetThemeColor}
	style="display: grid; grid-template-rows: auto minmax(0, 1fr);"
	role="none"
	onkeydown={(e) => {
		const target = e.target as HTMLElement;
		if (
			target &&
			(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
			e.key !== 'Escape'
		) {
			e.stopPropagation();
		}
	}}
	onkeyup={(e) => {
		const target = e.target as HTMLElement;
		if (
			target &&
			(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
			e.key !== 'Escape'
		) {
			e.stopPropagation();
		}
	}}
	onkeypress={(e) => {
		const target = e.target as HTMLElement;
		if (
			target &&
			(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') &&
			e.key !== 'Escape'
		) {
			e.stopPropagation();
		}
	}}
>
	<!-- Shared SVG definitions for goal progress checkmarks -->
	<svg
		width="0"
		height="0"
		aria-hidden="true"
		focusable="false"
		style="position: absolute; pointer-events: none; overflow: hidden;"
	>
		<defs>
			<clipPath id="ap-goal-check-clip">
				<path
					class="checkmark"
					transform="scale(.015) rotate(90) translate(-35, -28)"
					d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"
				></path>
			</clipPath>
		</defs>
	</svg>

	<!-- MAIN BUDGET SPREADSHEET GRID HEADER -->
	<div class="flex flex-col">
		{#if showExtensionUpdateBanner}
			<div
				class="ap-ext-update-banner flex items-center justify-between gap-3 border-b px-6 py-2 text-xs font-medium"
				role="status"
				aria-live="polite"
			>
				<div class="flex min-w-0 items-center gap-2.5">
					<span
						class="ap-ext-update-icon flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
					>
						<RefreshCw class="h-3.5 w-3.5" />
					</span>
					<span class="truncate">
						Advanced Plan for YNAB was updated. Refresh this page to load the latest version.
					</span>
				</div>
				<div class="flex shrink-0 items-center gap-2">
					<button
						type="button"
						class="ap-ext-update-refresh-btn cursor-pointer rounded-md px-3 py-1 text-xs font-bold transition hover:opacity-90"
						onclick={() => window.location.reload()}
					>
						Refresh Now
					</button>
					<button
						type="button"
						class="ap-ext-update-dismiss-btn flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition"
						aria-label="Dismiss update banner"
						onclick={() => (isExtensionUpdateBannerDismissed = true)}
					>
						<X class="h-3.5 w-3.5" />
					</button>
				</div>
			</div>
		{/if}

		<BudgetHeaderToolbar
			{anchorMonthStr}
			{currentMonthStr}
			{allMonths}
			{showMonthPicker}
			{pickerYear}
			{minPickerYear}
			{maxPickerYear}
			{scrubberMax}
			{sliderValue}
			{isHoveringSlider}
			{hoveredMonthVal}
			{hoverTooltipX}
			{canUndo}
			{canRedo}
			onStepMonth={(delta) => stepMonth(delta)}
			onToggleMonthPicker={toggleMonthPicker}
			onPrevPickerYear={prevPickerYear}
			onNextPickerYear={nextPickerYear}
			onSelectMonth={(mStr) => selectMonth(mStr)}
			onJumpToToday={jumpToCurrentMonth}
			onSliderMouseMove={handleSliderMouseMove}
			onSliderMouseEnter={() => (isHoveringSlider = true)}
			onSliderMouseLeave={() => {
				isHoveringSlider = false;
				hoveredMonthVal = null;
			}}
			onSliderInput={(val) => {
				const targetMonth = allMonths[val];
				anchorMonthStr = targetMonth;
				if (selectedMonth) {
					selectedMonth = targetMonth;
				}
				budgetRepository.ensureMonthLoaded(targetMonth);
				scrollToMonth(targetMonth, 'auto');
			}}
			onUndo={undo}
			onRedo={redo}
			onTriggerRecentMoves={triggerRecentMoves}
			onOpenSettings={() => (showSettingsModal = true)}
		/>
	</div>

	<!-- Horizontal Budget Grid Table Wrapper -->
	<div class="relative h-full w-full overflow-hidden">
		<!-- Horizontal Budget Grid Table -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={tableScrollContainer}
			style="overflow-anchor: none;"
			class="absolute inset-0 overflow-x-auto overflow-y-scroll"
			onscroll={handleTableScroll}
			onscrollend={handleScrollEnd}
			onmousedown={handleManualScrollStart}
			ontouchstart={handleManualScrollStart}
			onwheel={handleManualScrollStart}
			bind:clientHeight={tableWrapperHeight}
			bind:clientWidth={tableWrapperWidth}
		>
			<div
				style="padding-left: {leftSpacerWidth}px; padding-right: {rightSpacerWidth}px; width: fit-content;"
			>
				<table
					class="w-full table-fixed border-separate border-spacing-0 text-left"
					style="--ap-month-width: {animatedMonthWidth.current}px; min-width: {visibleMonths.length *
						animatedMonthWidth.current +
						categoryColumnWidth +
						(inspectorMonth ? activeInspectorWidth : 0)}px;"
				>
					<colgroup>
						<col style="width: {categoryColumnWidth}px;" />
						{#each visibleMonths as mDate (mDate)}
							<col style="width: {(animatedMonthWidth.current * 135) / 350}px;" />
							<col style="width: {(animatedMonthWidth.current * 95) / 350}px;" />
							<col style="width: {(animatedMonthWidth.current * 120) / 350}px;" />
							<col style="width: {inspectorMonth === mDate ? activeInspectorWidth : 0}px;" />
						{/each}
					</colgroup>
					<!-- Main Header Rows -->
					<thead
						class="{activeRtaPopupMonth !== null ||
						activeAssignModalMonth !== null ||
						activeNoteModalMonth !== null
							? 'relative z-[60]'
							: ''} bg-ynab-sticky-cat"
						bind:clientHeight={tableHeaderHeight}
					>
						<!-- Row 1: Month Names -->
						<tr class="bg-ynab-sticky-cat select-none" bind:clientHeight={monthHeaderRowHeight}>
							<!-- Sticky Category Title Header (spans both header rows now) -->
							<th
								rowspan="2"
								class="sticky-border-r-b sticky top-0 left-0 z-40 bg-ynab-sticky-cat px-5 py-3.5 align-middle text-[12px] font-bold tracking-wider text-[color:var(--labelHeading)] uppercase select-none"
								style="width: {categoryColumnWidth}px; min-width: {categoryColumnWidth}px; max-width: {categoryColumnWidth}px;"
							>
								<div class="flex w-full flex-col gap-2">
									<span
										class="text-left text-[12px] font-bold tracking-wider text-[color:var(--labelHeading)] uppercase"
										>Categories</span
									>
									<!-- Filter Categories Search Bar -->
									<div
										class="relative w-full font-normal text-[var(--ynab-color-text-primary)] normal-case select-text"
									>
										<Search
											class="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--ynab-color-text-secondary)]"
										/>
										<input
											type="text"
											placeholder="Filter categories..."
											bind:value={searchQuery}
											style="border-color: var(--ynab-color-accent);"
											class="w-full rounded-lg border bg-[color-mix(in_srgb,var(--ynab-color-surface)_65%,transparent)] py-1.5 pr-7 pl-8 text-[12px] text-[var(--ynab-color-text-primary)] transition placeholder:text-[var(--ynab-color-text-secondary)] focus:border-[var(--ynab-color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
										/>
										{#if searchQuery}
											<button
												type="button"
												aria-label="Clear search"
												onclick={() => (searchQuery = '')}
												class="absolute top-2.5 right-2 text-[var(--ynab-color-text-secondary)] hover:text-[var(--ynab-color-text-primary)]"
											>
												<X class="h-3.5 w-3.5" />
											</button>
										{/if}
									</div>
								</div>
							</th>

							{#each visibleMonths as mDate (mDate)}
								{@const isCurrent = mDate === currentMonthStr}
								{@const isOdd = parseInt(mDate.split('-')[1]) % 2 === 1}
								{@const solidBg = isCurrent
									? 'bg-ynab-bg-current sticky-border-r-b-t-current'
									: isOdd
										? 'bg-ynab-bg-odd sticky-border-r-b'
										: 'bg-ynab-bg-even sticky-border-r-b'}
								{@const monthNoteText = monthlyMetadataMap.get(mDate)?.note}
								<th
									id="month-header-{mDate}"
									colspan={4}
									class="sticky top-0 {activeRtaPopupMonth === mDate ||
									activeAssignModalMonth === mDate ||
									activeNoteModalMonth === mDate
										? 'z-[60]'
										: 'z-20'} px-4 py-3 text-center select-none {solidBg}"
								>
									<div class="flex flex-col items-center space-y-2 py-0.5">
										<div class="flex items-center justify-center space-x-1.5">
											<span
												class="text-[18px] tracking-wide {isCurrent
													? 'text-[var(--ynab-color-accent)]'
													: 'text-[var(--ynab-color-text-primary)]'}"
												>{formatMonthHeader(mDate)}</span
											>
											{#if isCurrent}
												<span
													class="py-0.2 rounded border border-[color-mix(in_srgb,var(--ynab-color-accent)_35%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-accent)_18%,transparent)] px-1.5 text-[9px] font-extrabold tracking-wider text-[var(--ynab-color-accent)] uppercase shadow-sm"
													>Current</span
												>
											{/if}
										</div>

										<!-- Ready to Assign Badge & Popup -->
										{#if rtaBreakdowns[mDate]}
											<ReadyToAssignBanner
												{mDate}
												breakdown={rtaBreakdowns[mDate]}
												isOpen={activeRtaPopupMonth === mDate}
												showTransactions={rtaPopupShowTransactions}
												isLoadingTransactions={rtaPopupLoading}
												transactions={rtaPopupTransactions}
												onToggle={(e) => toggleRtaPopup(mDate, e)}
												onClose={() => (activeRtaPopupMonth = null)}
												onBackToBreakdown={() => (rtaPopupShowTransactions = false)}
												onLoadInflowTransactions={() => loadRtaInflowTransactions(mDate)}
												onTransactionClick={(tx) => handleRtaTransactionClick(tx)}
											/>

											<!-- Row of Function Icons -->
											<div class="month-header-icon-row">
												<!-- Auto-Assign Icon Wrapper -->
												<div class="header-icon-wrapper">
													<button
														class="header-icon-button {activeAssignModalMonth === mDate
															? 'active'
															: ''}"
														title="Auto-Assign"
														type="button"
														onclick={(e) => {
															e.stopPropagation();
															activeRtaPopupMonth = null;
															activeNoteModalMonth = null;
															activeAssignModalMonth =
																activeAssignModalMonth === mDate ? null : mDate;
														}}
													>
														<Zap size={18} />
													</button>

													{#if activeAssignModalMonth === mDate}
														<div
															id="assign-modal-{mDate}"
															use:dialogFocusTrap={{
																trapTab: false,
																restoreFocus: true,
																autoFocus: true
															}}
															transition:fade={{ duration: 100 }}
															class="modal ynab-assign-modal centered-popover absolute top-full z-30 mt-3.5 w-80 text-left font-sans select-none"
															role="dialog"
															aria-modal="false"
															aria-label="Auto-Assign for {formatMonthHeader(mDate)}"
															tabindex="-1"
															style="display: block !important; position: absolute !important;"
															onwheel={(e) => {
																e.stopPropagation();
																e.preventDefault();
															}}
														>
															<div class="budget-breakdown-assign-money">
																<div class="modal-content">
																	<div class="budget-breakdown-assign-money-controls">
																		<button type="button" class="active">
																			<svg class="ynab-new-icon" width="16" height="16">
																				<use href="#icon_sprite_lightning"></use>
																			</svg>
																			Auto
																		</button>
																		<button
																			type="button"
																			onclick={() => {
																				activeAssignModalMonth = null;
																			}}
																		>
																			Cancel
																		</button>
																	</div>
																	<div class="inspector-quick-budget">
																		<div class="option-groups">
																			<div>
																				<button
																					class="budget-inspector-button js-focus-on-start underfunded"
																					type="button"
																					onclick={() => runMonthAutoAssign(mDate, 'underfunded')}
																				>
																					<div>Underfunded</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.underfunded
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.underfunded >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.underfunded
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																			</div>
																			<div>
																				<button
																					class="budget-inspector-button assigned-last month"
																					type="button"
																					onclick={() => runMonthAutoAssign(mDate, 'assigned_last')}
																				>
																					<div>Assigned Last Month</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.assigned_last
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.assigned_last >
																								0
																									? 'positive'
																									: headerAutoAssignTotals.assigned_last < 0
																										? 'negative'
																										: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.assigned_last
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																				<button
																					class="budget-inspector-button spent-last month"
																					type="button"
																					onclick={() => runMonthAutoAssign(mDate, 'spent_last')}
																				>
																					<div>Spent Last Month</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.spent_last
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.spent_last >
																								0
																									? 'positive'
																									: headerAutoAssignTotals.spent_last < 0
																										? 'negative'
																										: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.spent_last
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																				<button
																					class="budget-inspector-button average-assigned"
																					title="Feeling average? Fund all of your categories with your historical average assigned."
																					type="button"
																					onclick={() => runMonthAutoAssign(mDate, 'avg_assigned')}
																				>
																					<div>Average Assigned</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.avg_assigned
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.avg_assigned >
																								0
																									? 'positive'
																									: headerAutoAssignTotals.avg_assigned < 0
																										? 'negative'
																										: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.avg_assigned
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																				<button
																					class="budget-inspector-button average-spent"
																					title="Assign your historical average spent. Though you're above average in my book."
																					type="button"
																					onclick={() => runMonthAutoAssign(mDate, 'avg_spent')}
																				>
																					<div>Average Spent</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.avg_spent
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.avg_spent >
																								0
																									? 'positive'
																									: headerAutoAssignTotals.avg_spent < 0
																										? 'negative'
																										: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.avg_spent
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																			</div>
																			<div>
																				<button
																					class="budget-inspector-button set-available amount to zero"
																					title="Want to start from zero? Set the available amounts of all of your categories to {formatCurrencyWithSymbol(
																						0
																					)}, making the funds ready to assign. It's like a mini Fresh Start!"
																					type="button"
																					onclick={() =>
																						runMonthAutoAssign(mDate, 'reset_available')}
																				>
																					<div>Reset Available Amounts</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.reset_available
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.reset_available !==
																								0
																									? 'negative'
																									: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.reset_available
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																				<button
																					class="budget-inspector-button reset-assigned amount"
																					title="Reset all assigned amounts for this month, in case you want a do-over."
																					type="button"
																					onclick={() =>
																						runMonthAutoAssign(mDate, 'reset_assigned')}
																				>
																					<div>Reset Assigned Amounts</div>
																					<div>
																						<strong
																							class="user-data"
																							title={formatCurrencyWithSymbol(
																								headerAutoAssignTotals.reset_assigned
																							)}
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.reset_assigned !==
																								0
																									? 'negative'
																									: 'zero'}"
																							>
																								{formatCurrencyWithSymbol(
																									headerAutoAssignTotals.reset_assigned
																								)}
																							</span>
																						</strong>
																					</div>
																				</button>
																			</div>
																		</div>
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

												<!-- Note Icon Wrapper -->
												<div class="header-icon-wrapper">
													<button
														class="header-icon-button {monthNoteText ||
														activeNoteModalMonth === mDate
															? 'active'
															: ''}"
														title={monthNoteText
															? monthNoteText.length > 120
																? monthNoteText.slice(0, 120) + '...'
																: monthNoteText
															: 'Month Note'}
														type="button"
														onclick={(e) => {
															e.stopPropagation();
															activeRtaPopupMonth = null;
															activeAssignModalMonth = null;
															if (activeNoteModalMonth === mDate) {
																activeNoteModalMonth = null;
															} else {
																activeNoteModalMonth = mDate;
																editingNoteText = monthNoteText || '';
															}
														}}
													>
														<FileText size={18} />
													</button>

													{#if monthNoteText}
														<span class="note-indicator-dot"></span>
													{/if}

													{#if activeNoteModalMonth === mDate}
														<div
															id="month-note-popup-{mDate}"
															use:dialogFocusTrap={{
																trapTab: false,
																restoreFocus: true,
																autoFocus: true
															}}
															transition:fade={{ duration: 100 }}
															class="ynab-multimonth-note-popover absolute top-full z-30 mt-3.5 flex w-72 flex-col space-y-3.5 rounded-2xl border border-[var(--ynab-border-default)] bg-ynab-bg-popover/95 p-4 text-left font-sans shadow-2xl backdrop-blur-xl select-none"
															role="dialog"
															aria-modal="false"
															aria-label="Month note for {formatMonthHeader(mDate)}"
															tabindex="-1"
															style="display: block !important; position: absolute !important;"
															onwheel={handleNotePopupWheel}
														>
															<div class="modal-content">
																<textarea
																	class="ember-text-area ember-view user-data h-24 w-full resize-none rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] p-2.5 text-xs text-[var(--ynab-color-text-primary)] transition-colors focus:border-[var(--ynab-color-accent)] focus:ring-1 focus:ring-[var(--ynab-color-accent)] focus-visible:outline-none"
																	placeholder="Enter a note..."
																	bind:value={editingNoteText}
																	onkeydown={(e) => {
																		if (e.key === 'Enter' && !e.shiftKey) {
																			e.preventDefault();
																			saveMonthNote(mDate);
																		}
																	}}
																></textarea>
															</div>

															<div class="modal-actions flex justify-end">
																<button
																	class="ynab-button primary rounded-lg bg-[var(--ynab-color-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--buttonPrimaryLabel,var(--ynab-color-surface))] transition-opacity hover:opacity-90"
																	type="button"
																	onclick={() => saveMonthNote(mDate)}
																>
																	OK
																</button>
															</div>

															<!-- Modal Arrow pointing up -->
															<svg
																class="modal-arrow"
																viewBox="0 0 100 100"
																preserveAspectRatio="none"
															>
																<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
															</svg>
														</div>
													{/if}
												</div>
											</div>
										{/if}
									</div>
								</th>
							{/each}
						</tr>

						<!-- Row 2: Assigned, Activity, Available Column Labels & Aggregates -->
						<tr
							class="border-b border-[var(--ynab-border-default)] bg-ynab-bg-even-header text-[9px] font-bold text-[var(--ynab-color-text-secondary)] uppercase select-none"
						>
							{#each visibleMonths as mDate (mDate)}
								{@const isCurrent = mDate === currentMonthStr}
								{@const isOdd = parseInt(mDate.split('-')[1]) % 2 === 1}
								{@const solidBg = isCurrent
									? 'bg-ynab-bg-current-header'
									: isOdd
										? 'bg-ynab-bg-odd-header'
										: 'bg-ynab-bg-even-header'}

								<!-- Assigned Header with inline Select All Checkbox -->
								<th
									style="top: {monthHeaderRowHeight}px;"
									class="sticky-border-b sticky z-20 w-[135px] px-1.5 py-2 text-right {solidBg}"
								>
									<div class="mb-1.5 flex w-full items-center justify-between">
										<div class="budget-table-cell-checkbox">
											<button
												class="ynab-checkbox ynab-checkbox-button"
												role="checkbox"
												aria-checked={isMonthChecked(mDate)}
												onclick={(e) => {
													e.stopPropagation();
													handleSelectAllMonth(mDate, !isMonthChecked(mDate));
												}}
												type="button"
												title="Select all in month"
											>
												<svg
													class="ynab-new-icon ynab-checkbox-button-square {isMonthChecked(mDate)
														? 'is-checked'
														: ''}"
													width="13"
													height="13"
												>
													<use href="#icon_sprite_check"></use>
												</svg>
											</button>
										</div>
										<span
											class="block pr-2 text-xs font-medium tracking-wider text-[var(--ynab-color-text-secondary)] uppercase select-none"
											>Assigned</span
										>
									</div>
									{#if monthStats[mDate]}
										<div class="mt-1.5 w-full pr-2 text-right">
											<span
												class="currency text-sm font-bold text-[color:var(--labelHeading)] tabular-nums select-all"
											>
												{formatCurrencyWithSymbol(monthStats[mDate].budgeted)}
											</span>
										</div>
									{/if}
								</th>

								<!-- Activity Header -->
								<th
									style="top: {monthHeaderRowHeight}px;"
									class="sticky-border-b sticky z-20 w-[105px] px-1.5 py-2 text-right {solidBg} relative"
									title={monthStats[mDate]?.hasScheduledActivity
										? 'Includes scheduled transactions (planning)'
										: ''}
								>
									{#if monthStats[mDate]?.hasScheduledActivity}
										<span class="scheduled-indicator-dot"></span>
									{/if}
									<span
										class="mb-1 block pr-[2px] text-right text-xs font-medium tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
										>Activity</span
									>
									{#if monthStats[mDate]}
										<div class="mt-1.5 flex w-full items-center justify-end pr-[2px] text-right">
											<span
												class="currency tabular-nums {monthStats[mDate].activity < 0
													? 'zero'
													: ''} text-sm font-bold text-[color:var(--labelHeading)]"
											>
												{formatCurrencyWithSymbol(monthStats[mDate].activity)}
											</span>
										</div>
									{/if}
								</th>

								<!-- Available Header -->
								<th
									style="top: {monthHeaderRowHeight}px;"
									class="sticky-border-r-b sticky z-20 w-[115px] px-1.5 py-2 text-right {solidBg} relative"
									title={monthStats[mDate]?.hasScheduledAvailable
										? 'Includes scheduled transactions (planning)'
										: ''}
								>
									{#if monthStats[mDate]?.hasScheduledAvailable}
										<span class="scheduled-indicator-dot"></span>
									{/if}
									<span
										class="mb-1 block pr-3 text-right text-xs font-medium tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
										>Available</span
									>
									{#if monthStats[mDate]}
										{@const val = monthStats[mDate].available}
										<div class="flex w-full items-center justify-end pr-1 text-right">
											<div
												class="ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none {val >
												0
													? 'positive'
													: val < 0
														? 'negative'
														: 'zero'} font-bold"
											>
												{formatCurrencyWithSymbol(val)}
											</div>
										</div>
									{/if}
								</th>

								{@const isInspectorVisible = inspectorMonth === mDate}
								<th
									class="ynab-inspector-cell sticky border-[var(--ynab-border-default)] text-left {solidBg} relative align-middle select-text {isInspectorVisible
										? 'z-20 overflow-visible border-r-4 border-r-[var(--ynab-border-default)]'
										: 'z-20 overflow-hidden'}"
									style="top: {monthHeaderRowHeight}px; transition: {isMobileMode
										? 'none'
										: 'opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1)'}; opacity: {isInspectorVisible
										? 1
										: 0}; pointer-events: {isInspectorVisible
										? 'auto'
										: 'none'}; width: {inspectorMonth === mDate
										? activeInspectorWidth
										: 0}px; min-width: {inspectorMonth === mDate
										? activeInspectorWidth
										: 0}px; max-width: {inspectorMonth === mDate
										? activeInspectorWidth
										: 0}px; padding: 0;"
								>
									<!-- Vertically Fixed Side panel -->
									{#if isInspectorVisible}
										<aside
											class="budget-inspector absolute top-full left-0 z-20 flex flex-col space-y-4 overflow-y-auto border-r-4 border-b border-[var(--ynab-border-default)] p-4.5 font-sans text-xs leading-normal font-normal text-[var(--ynab-color-text-primary)] !normal-case shadow-2xl select-text"
											style="width: {maxInspectorWidth}px; max-width: {maxInspectorWidth}px; height: {tableWrapperHeight -
												tableHeaderHeight}px; max-height: {tableWrapperHeight -
												tableHeaderHeight}px; opacity: {activeInspectorWidth /
												maxInspectorWidth}; pointer-events: {selectedCategoryIds.size > 0 ||
											selectedGroupId
												? 'auto'
												: 'none'}; clip-path: inset(0px {Math.max(
												0,
												maxInspectorWidth - activeInspectorWidth
											)}px 0px 0px); will-change: opacity, clip-path; background-color: var(--backgroundGroupedPrimary, var(--ynab-color-surface));"
										>
											{#if inspectorGroupId}
												<!-- State C: Group Inspector -->
												<GroupInspectorPanel
													{inspectorGroupId}
													{inspectorMonth}
													{currentMonthStr}
													{allMonths}
													{isTransitioningView}
													{categories}
													{groups}
													isGroupBudgeted={!!inspectorMonth &&
														isGroupBudgeted(inspectorGroupId, inspectorMonth)}
													groupTargetStatus={inspectorGroupTargetStatus}
													groupAvailableBalance={inspectorGroupStats.availableBalance}
													groupRollover={inspectorGroupStats.rollover}
													groupAssigned={inspectorGroupStats.assigned}
													groupCashSpending={inspectorGroupStats.cashSpending}
													groupCreditSpending={inspectorGroupStats.creditSpending}
													groupScheduledActivity={inspectorGroupStats.scheduledActivity}
													groupUpcomingCount={inspectorGroupStats.upcomingCount}
													groupUpcomingTotal={inspectorGroupStats.upcomingTotal}
													groupRebalance={inspectorGroupRebalance}
													bind:isAvailableBalanceSectionOpen
													bind:isTargetSectionOpen
													bind:editingGroupTarget
													{isSavingTarget}
													bind:targetFrequency
													bind:targetFormAmount
													bind:targetFormDayOfWeek
													bind:targetFormDayOfMonth
													bind:targetFormDate
													bind:targetFormBehavior
													bind:targetFormCapAmount
													bind:targetFormRepeat
													bind:targetFormCadenceFreq
													bind:targetFormCadenceUnit
													bind:targetFormCreationMonth
													{targetOriginalCreationMonth}
													bind:isAutoAssignSectionOpen
													{isAssigningInProgress}
													{autoAssignOptionTotals}
													bind:groupNoteText
													bind:isEditingGroupNote
													bind:isMouseOverGroupNotesCard
													onCancelSelection={handleCancelSelection}
													onOpenEditCategoryModal={openEditCategoryModal}
													onOpenTransactionModal={openTransactionModal}
													onSetTargetFrequency={setTargetFrequency}
													onTargetAmountInput={handleTargetAmountInput}
													onTargetAmountBlur={handleTargetAmountBlur}
													onTargetAmountKeyDown={handleTargetAmountKeyDown}
													onTargetCapAmountInput={handleTargetCapAmountInput}
													onTargetCapAmountBlur={handleTargetCapAmountBlur}
													onTargetCapAmountKeyDown={handleTargetCapAmountKeyDown}
													onSaveGroupTarget={saveGroupTarget}
													onDeleteGroupTarget={deleteGroupTarget}
													onOpenEditGroupTargetMode={(s) => openEditTargetMode(s, true)}
													onNavigateToMonth={(matchMonth) => {
														anchorMonthStr = matchMonth;
														selectedMonth = matchMonth;
														inspectorMonth = matchMonth;
														scrollToMonth(matchMonth, 'smooth');
													}}
													onToggleGroupSnooze={toggleGroupSnooze}
													onRunGroupAutoAssign={runGroupAutoAssign}
													onCoverGroupOverspending={runCoverGroupOverspending}
													onGroupNoteKeyDown={handleGroupNoteKeyDown}
												/>
											{:else if inspectorCategoryIds.size === 1}
												<!-- State A: Single Selection -->
												<CategoryInspectorPanel
													status={selectedTargetStatus}
													{categories}
													{inspectorMonth}
													{currentMonthStr}
													{allMonths}
													{isTransitioningView}
													{cashSpending}
													{creditSpending}
													scheduledActivity={inspectorScheduledActivity}
													{upcomingCount}
													{upcomingTotal}
													bind:isAvailableBalanceSectionOpen
													bind:isTargetSectionOpen
													bind:isTargetEditMode
													bind:targetFrequency
													bind:targetFormAmount
													bind:targetFormDayOfWeek
													bind:targetFormDayOfMonth
													bind:targetFormDate
													bind:targetFormBehavior
													bind:targetFormCapAmount
													bind:targetFormRepeat
													bind:targetFormCadenceFreq
													bind:targetFormCadenceUnit
													bind:targetFormCreationMonth
													{targetOriginalCreationMonth}
													bind:isAutoAssignSectionOpen
													{isAssigningInProgress}
													{autoAssignOptionTotals}
													bind:isEditingNote
													bind:isMouseOverNotesCard
													bind:editingNoteValue
													parentGroupTargetName={selectedCategory &&
													groupCompanionSettingsMap.get(selectedCategory.group_id)?.groupTargetType
														? (groups.find((g) => g.group_id === selectedCategory?.group_id)
																?.name ?? 'Category Group')
														: null}
													onViewGroupTarget={() => {
														if (selectedCategory && inspectorMonth) {
															handleSelectGroupInspector(selectedCategory.group_id, inspectorMonth);
														}
													}}
													onCancelSelection={handleCancelSelection}
													onOpenEditCategoryModal={openEditCategoryModal}
													onOpenMoveMoneyModal={openMoveMoneyModal}
													onOpenTransactionModal={openTransactionModal}
													onSetTargetFrequency={setTargetFrequency}
													onTargetAmountInput={handleTargetAmountInput}
													onTargetAmountBlur={handleTargetAmountBlur}
													onTargetAmountKeyDown={handleTargetAmountKeyDown}
													onTargetCapAmountInput={handleTargetCapAmountInput}
													onTargetCapAmountBlur={handleTargetCapAmountBlur}
													onTargetCapAmountKeyDown={handleTargetCapAmountKeyDown}
													onSaveTarget={saveTarget}
													onDeleteTarget={deleteTarget}
													onOpenEditTargetMode={openEditTargetMode}
													onNavigateToMonth={(matchMonth) => {
														anchorMonthStr = matchMonth;
														selectedMonth = matchMonth;
														inspectorMonth = matchMonth;
														scrollToMonth(matchMonth, 'smooth');
													}}
													onToggleSnooze={toggleSnooze}
													onRunAutoAssign={runAutoAssign}
													onSaveCategoryNote={saveCategoryNote}
												/>
											{:else}
												<BulkSelectionInspector
													selectedCount={inspectorCategoryIds.size}
													{inspectorMonth}
													bind:isAutoAssignSectionOpen
													{isAssigningInProgress}
													{autoAssignOptionTotals}
													onRunAutoAssign={(opt) => runAutoAssign(opt)}
													onCancelSelection={handleCancelSelection}
												/>
											{/if}
										</aside>
									{/if}
								</th>
							{/each}
						</tr>
					</thead>
					<!-- Table Body -->
					<tbody
						class="divide-y divide-[color-mix(in_srgb,var(--ynab-border-default)_45%,transparent)]"
					>
						{#if showUncategorizedRow}
							<tr class="group is-sub-category transition-colors duration-150">
								<!-- Sticky Category Title Column -->
								<td
									class="sticky-border-r-b sticky left-0 z-[30] bg-ynab-sticky-cat px-4 py-1.5 pl-8 text-sm font-normal text-[color:var(--labelPrimary)] transition-colors duration-150 group-hover:bg-ynab-sticky-cat-hover"
									title="Uncategorized Transactions"
								>
									<div class="flex w-full min-w-0 items-center overflow-hidden">
										<div class="budget-table-cell-name w-full min-w-0">
											<div
												class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"
											>
												<div class="budget-table-cell-edit-category-label">
													<span title="Uncategorized Transactions" class="block truncate"
														>Uncategorized Transactions</span
													>
												</div>
											</div>
										</div>
									</div>
								</td>

								<!-- In-Grid Month Cells -->
								{#each visibleMonths as mStr (mStr)}
									{@const stats = uncategorizedMonthStats[mStr] || { activity: 0, balance: 0 }}
									{@const isCurrent = mStr === currentMonthStr}
									{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
									{@const bgClass = isCurrent
										? 'bg-[color-mix(in_srgb,var(--ynab-color-accent)_2%,transparent)]'
										: isOdd
											? 'bg-ynab-cell-odd'
											: 'bg-transparent'}
									{@const hoverClass = 'group-hover:bg-ynab-row-hover'}

									<!-- Column 1: Assigned (Static non-editable `-` label) -->
									<td
										class="border-standard-b relative px-1.5 py-1.5 align-middle transition-colors duration-150 {bgClass} {hoverClass} text-center font-medium text-[var(--ynab-color-text-secondary)] select-none"
									>
										-
									</td>

									<!-- Column 2: Activity (Read-only button for modal) -->
									<td
										class="border-standard-b relative px-1.5 py-1.5 text-right align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
									>
										{#if stats.activity !== 0}
											<div
												class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
											>
												<button
													class="budget-number user-data"
													tabindex="0"
													type="button"
													onclick={(e) => {
														e.stopPropagation();
														openTransactionModal(
															'uncategorized',
															'Uncategorized Transactions',
															mStr,
															stats.activity,
															false,
															e.currentTarget
														);
													}}
												>
													<span
														class="user-data currency tabular-nums {stats.activity < 0
															? 'zero'
															: ''} font-medium"
													>
														{formatCurrencyWithSymbol(stats.activity)}
													</span>
												</button>
											</div>
										{:else}
											<div
												class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
											>
												<div class="budget-number user-data px-1" aria-disabled="true">
													<span
														class="user-data currency zero font-medium text-[color:var(--labelTertiary)] tabular-nums"
														>{formatCurrencyWithSymbol(0)}</span
													>
												</div>
											</div>
										{/if}
									</td>

									<!-- Column 3: Available (Read-only status capsule) -->
									<td
										class="border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
									>
										<div class="flex w-full items-center justify-end pr-1 text-right">
											<div
												class="ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none {stats.balance >
												0
													? 'positive'
													: stats.balance < 0
														? 'negative'
														: 'zero'} font-semibold"
											>
												{formatCurrencyWithSymbol(stats.balance)}
											</div>
										</div>
									</td>

									{@const isInspectorVisible = inspectorMonth === mStr}
									<td
										class="overflow-hidden bg-[color-mix(in_srgb,var(--ynab-color-background)_15%,transparent)] align-middle {bgClass} {hoverClass} border-[var(--ynab-border-default)] {isInspectorVisible
											? 'border-r-4 border-r-[var(--ynab-border-default)]'
											: ''}"
										style="padding: 0;"
									>
									</td>
								{/each}
							</tr>
						{/if}

						{#each gridData as group (group.group.group_id)}
							<!-- Category Group Section Header Row -->
							<tr
								class="group is-master-category transition-colors duration-150 {group.group
									.group_id === 'hidden_group_virtual' && isHiddenGroupLoading
									? 'animate-pulse'
									: ''}"
							>
								<!-- Sticky Group Name Column -->
								<td
									class="sticky-border-r-b sticky left-0 z-[30] cursor-pointer bg-ynab-sticky-group-cat px-4 py-1.5 align-middle text-sm font-bold text-[color:var(--labelHeading)] transition-colors duration-150 select-none group-hover:bg-ynab-sticky-group-cat-hover"
									onclick={() =>
										handleSelectGroupInspector(
											group.group.group_id,
											anchorMonthStr || currentMonthStr
										)}
									title={group.group.name}
								>
									<div class="flex w-full min-w-0 items-center space-x-2 overflow-hidden">
										{#if group.group.group_id === 'hidden_group_virtual' && isHiddenGroupLoading}
											<RefreshCw
												class="mr-1 h-3.5 w-3.5 animate-spin text-[color:var(--labelPrimary)]"
											/>
										{:else}
											<button
												type="button"
												class="flex h-3.5 w-3.5 items-center justify-center rounded transition-colors hover:bg-[color-mix(in_srgb,var(--ynab-color-text-secondary)_20%,transparent)] focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
												onclick={(e) => {
													e.stopPropagation();
													toggleGroupCollapse(group.group.group_id);
												}}
												title={isGroupCollapsed(group.group.group_id)
													? 'Expand group'
													: 'Collapse group'}
											>
												{#if isGroupCollapsed(group.group.group_id)}
													<ChevronRight class="h-3.5 w-3.5" />
												{:else}
													<ChevronDown class="h-3.5 w-3.5" />
												{/if}
											</button>
										{/if}
										<div
											class="budget-table-cell-name flex w-full min-w-0 items-center justify-between"
										>
											<div
												class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"
											>
												<div class="budget-table-cell-edit-category-label">
													<button
														type="button"
														title={group.group.name}
														class="cursor-pointer truncate text-left hover:underline"
														onclick={(e) => {
															if (group.group.group_id !== 'hidden_group_virtual') {
																e.stopPropagation();
																openEditCategoryModal(
																	group.group.group_id,
																	group.group.name,
																	e.currentTarget,
																	true,
																	!!group.group.hidden
																);
															}
														}}
													>
														{group.group.name}
													</button>
												</div>
											</div>
											{#if group.group.group_id !== 'hidden_group_virtual'}
												<button
													type="button"
													class="budget-table-cell-add-category ml-1 inline-flex shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 opacity-0 shadow-none transition-opacity outline-none group-hover:opacity-100 hover:bg-transparent focus:opacity-100 focus:outline-none"
													aria-label="Add Category"
													title="Add Category"
													onclick={(e) => {
														e.stopPropagation();
														openAddCategoryModal(
															group.group.group_id,
															group.group.name,
															e.currentTarget
														);
													}}
												>
													<svg
														class="ynab-new-icon fill-current text-[var(--ynab-color-accent)] hover:opacity-80"
														width="14"
														height="14"
														viewBox="0 0 16 16"
													>
														<use href="#icon_sprite_plus_circle_fill"></use>
														<path
															fill-rule="evenodd"
															d="M8 15A7 7 0 1 0 8 1a7 7 0 0 0 0 14zm.75-10.25a.75.75 0 0 0-1.5 0v2.5h-2.5a.75.75 0 0 0 0 1.5h2.5v2.5a.75.75 0 0 0 1.5 0v-2.5h2.5a.75.75 0 0 0 0-1.5h-2.5v-2.5z"
															clip-rule="evenodd"
														/>
													</svg>
												</button>
											{/if}
										</div>
									</div>
								</td>

								{#each visibleMonths as mStr (mStr)}
									{@const isCurrent = mStr === currentMonthStr}
									{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
									{@const bgClass = isCurrent
										? 'bg-ynab-group-current'
										: isOdd
											? 'bg-ynab-group-odd'
											: 'bg-ynab-group-even'}
									{@const hoverClass = 'group-hover:bg-ynab-sticky-group-cat-hover'}

									{@const groupTotals = groupTotalsMap.get(`${group.group.group_id}_${mStr}`) ?? {
										budgeted: 0,
										activity: 0,
										balance: 0,
										hasSchedActivity: false,
										hasSchedAvailable: false,
										targetStatus: null
									}}

									<!-- Group Assigned Sum -->
									<td
										class="group/cell border-standard-b relative px-1.5 py-1.5 align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150 has-[.group\/tbar:hover]:z-50"
										onclick={(e) => {
											handleSelectGroupInspector(group.group.group_id, mStr);
											if (isGroupBudgeted(group.group.group_id, mStr)) {
												const target = e.target as HTMLElement;
												if (target && target.tagName !== 'INPUT') {
													const currentTarget = e.currentTarget as HTMLElement | null;
													if (currentTarget) {
														const input = currentTarget.querySelector(
															'input[type="text"]'
														) as HTMLInputElement;
														if (input) input.focus({ preventScroll: true });
													}
												}
											}
										}}
									>
										<div class="relative flex w-full items-center space-x-1">
											<div class="budget-table-cell-checkbox">
												<button
													class="ynab-checkbox ynab-checkbox-button"
													role="checkbox"
													aria-checked={isGroupChecked(group.group.group_id, mStr)}
													onclick={(e) => {
														e.stopPropagation();
														handleSelectGroup(
															group.group.group_id,
															mStr,
															!isGroupChecked(group.group.group_id, mStr)
														);
													}}
													type="button"
													title="Select entire group"
												>
													<svg
														class="ynab-new-icon ynab-checkbox-button-square {isGroupChecked(
															group.group.group_id,
															mStr
														)
															? 'is-checked'
															: isGroupIndeterminate(group.group.group_id, mStr)
																? 'is-partial'
																: ''}"
														width="13"
														height="13"
													>
														<use
															href={isGroupIndeterminate(group.group.group_id, mStr) &&
															!isGroupChecked(group.group.group_id, mStr)
																? '#icon_sprite_minus'
																: '#icon_sprite_check'}
														></use>
													</svg>
												</button>
											</div>
											{#if isGroupBudgeted(group.group.group_id, mStr)}
												<!-- Active Group Budgeting -->
												<button
													type="button"
													onclick={(e) => {
														e.stopPropagation();
														handleUnlockGroup(group.group.group_id, mStr, group.group.name);
													}}
													class="flex-shrink-0 cursor-pointer rounded border border-[color-mix(in_srgb,var(--ynab-color-warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-warning)_12%,transparent)] p-1 text-[var(--ynab-color-warning)] transition-colors hover:bg-[color-mix(in_srgb,var(--ynab-color-warning)_22%,transparent)] focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
													title="Group budgeting active — click to edit categories individually"
													aria-label="Deactivate group budgeting for {group.group
														.name} in {formatMonthHeader(mStr)}"
												>
													<Layers class="h-3.5 w-3.5" />
												</button>
												{@const groupBudgetVal = getGroupBudgetAmount(group.group.group_id, mStr)}
												{@const displayGroupBudget = groupBudgetVal ?? 0}
												{@const isEditingGroupCell =
													activeEditingGroupCell?.groupId === group.group.group_id &&
													activeEditingGroupCell?.month === mStr}
												<div class="budget-table-cell-budgeted min-w-0 flex-1 pr-1 pl-1.5">
													<div class="ynab-new-currency-input w-full">
														<div
															class="input-wrapper relative w-full rounded focus-within:bg-[var(--inputBackground,var(--ynab-color-surface))] hover:bg-[var(--inputBackground,var(--ynab-color-surface))] {isEditingGroupCell
																? 'bg-[var(--inputBackground,var(--ynab-color-surface))]'
																: ''}"
														>
															<input
																type="text"
																value={groupBudgetVal === null
																	? ''
																	: formatCurrency(groupBudgetVal)}
																onblur={(e) =>
																	handleGroupBudgetBlur(
																		e,
																		group.group.group_id,
																		mStr,
																		groupBudgetVal || 0,
																		group.group.name
																	)}
																onkeydown={(e) =>
																	handleGroupBudgetKeyDown(
																		e,
																		group.group.group_id,
																		mStr,
																		groupBudgetVal || 0,
																		group.group.name
																	)}
																onclick={(e) => {
																	e.stopPropagation();
																	handleSelectGroupInspector(group.group.group_id, mStr);
																}}
																onfocus={(e) => {
																	activeEditingGroupCell = {
																		groupId: group.group.group_id,
																		month: mStr
																	};
																	handleSelectGroupInspector(group.group.group_id, mStr);
																	e.currentTarget.select();
																}}
																class="ember-text-field ember-view h-full w-full tabular-nums {isEditingGroupCell
																	? 'is-editing'
																	: ''}"
																aria-label="Group budget for {group.group
																	.name} in {formatMonthHeader(mStr)}"
																style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {!isEditingGroupCell
																	? 'opacity: 0; display: block;'
																	: 'opacity: 1; display: block;'}"
															/>
															<button
																type="button"
																tabindex="-1"
																style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important; {isEditingGroupCell
																	? 'display: none !important; pointer-events: none !important;'
																	: 'pointer-events: none;'}"
																class="ynab-multimonth-display-val user-data currency font-bold text-[color:var(--labelHeading)] tabular-nums {displayGroupBudget ===
																0
																	? 'zero'
																	: displayGroupBudget < 0
																		? 'negative'
																		: ''} absolute inset-0 h-full w-full border-none bg-transparent select-none"
															>
																{formatCurrencyWithSymbol(displayGroupBudget)}
															</button>
														</div>
													</div>
												</div>
											{:else}
												<!-- Inactive mode: Hover-reveal toggle to switch to group budgeting -->
												<button
													type="button"
													onclick={(e) => {
														e.stopPropagation();
														enableGroupBudget(
															group.group.group_id,
															mStr,
															groupTotals.budgeted,
															group.group.name
														);
														handleSelectGroupInspector(group.group.group_id, mStr);
													}}
													class="flex-shrink-0 cursor-pointer rounded p-1 text-[var(--ynab-color-text-secondary)] opacity-0 transition-opacity duration-150 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 hover:bg-[color-mix(in_srgb,var(--ynab-color-text-secondary)_15%,transparent)] hover:text-[var(--ynab-color-accent)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
													title="Switch to group budgeting"
													aria-label="Switch to group budgeting for {group.group
														.name} in {formatMonthHeader(mStr)}"
												>
													<Layers class="h-3.5 w-3.5" />
												</button>
												<div class="flex-grow text-right">
													<span
														style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important;"
														class="ynab-multimonth-display-val user-data currency font-bold text-[color:var(--labelHeading)] tabular-nums select-all"
													>
														{formatCurrencyWithSymbol(groupTotals.budgeted)}
													</span>
												</div>
											{/if}
										</div>
										{#if groupTotals.targetStatus && groupTotals.targetStatus.hasTarget && groupTotals.targetStatus.appliesThisMonth}
											<GoalProgressBar
												tStatus={groupTotals.targetStatus}
												budget={{
													budgeted: groupTotals.budgeted,
													activity: groupTotals.activity,
													balance: groupTotals.balance
												}}
												isSnoozed={!!groupTotals.targetStatus.goal_snoozed_at}
												isGroup={true}
											/>
										{/if}
									</td>

									<!-- Group Activity Sum -->
									<td
										class="border-standard-b relative px-1.5 py-1.5 text-right align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
										onclick={() => handleSelectGroupInspector(group.group.group_id, mStr)}
										title={groupTotals.hasSchedActivity
											? 'Includes scheduled transactions (planning)'
											: ''}
									>
										{#if groupTotals.hasSchedActivity}
											<span class="scheduled-indicator-dot"></span>
										{/if}
										{#if groupTotals.activity !== 0 || groupTotals.hasSchedActivity}
											<div
												class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
											>
												<button
													class="budget-number user-data"
													tabindex="0"
													type="button"
													onclick={(e) => {
														e.stopPropagation();
														openTransactionModal(
															group.group.group_id,
															group.group.name,
															mStr,
															groupTotals.activity,
															true,
															e.currentTarget
														);
													}}
												>
													<span
														class="user-data currency tabular-nums {groupTotals.activity < 0
															? 'zero'
															: ''} font-bold"
														>{formatCurrencyWithSymbol(groupTotals.activity)}</span
													>
												</button>
											</div>
										{:else}
											<div
												class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
											>
												<div class="budget-number user-data px-1" aria-disabled="true">
													<span
														class="user-data currency zero font-bold text-[color:var(--labelHeading)] tabular-nums"
														>{formatCurrencyWithSymbol(0)}</span
													>
												</div>
											</div>
										{/if}
									</td>

									<!-- Group Available Sum -->
									{@const gt = groupTotals.targetStatus}
									{@const gtActive = !!(gt && gt.hasTarget && gt.appliesThisMonth)}
									{@const gtSnoozed = !!(gtActive && gt?.goal_snoozed_at)}
									{@const groupAvailableTitle = [
										gtActive && gt
											? gtSnoozed
												? 'Group target snoozed for this month'
												: gt.isMet
													? `Group target met (${formatCurrencyWithSymbol(
															gt.isCappedTarget
																? (gt.goal_balance_cap ?? gt.goal_target)
																: gt.isTrueBalanceGoal
																	? gt.balance
																	: gt.isDateBasedNeed
																		? (gt.overallFunded ?? gt.balance)
																		: gt.assigned
														)} of ${formatCurrencyWithSymbol(
															gt.isCappedTarget
																? (gt.goal_balance_cap ?? gt.goal_target)
																: gt.isBalanceGoal
																	? gt.goal_target
																	: gt.required
														)})`
													: gt.isOnTrack
														? 'On track to meet group target'
														: `Group target: need ${formatCurrencyWithSymbol(gt.monthlyNeedsMore)} more this month`
											: '',
										groupTotals.hasSchedAvailable
											? 'Includes scheduled transactions (planning)'
											: ''
									]
										.filter(Boolean)
										.join(' • ')}
									<td
										class="border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
										onclick={(e) => {
											e.stopPropagation();
											handleSelectGroupInspector(group.group.group_id, mStr);
										}}
										title={groupAvailableTitle}
									>
										{#if groupTotals.hasSchedAvailable}
											<span class="scheduled-indicator-dot"></span>
										{/if}
										<div class="flex w-full items-center justify-end pr-1 text-right">
											<div
												class="ynab-new-budget-available-number user-data inline-flex max-w-fit items-center font-bold tabular-nums transition duration-150 select-none {getAvailablePillClass(
													groupTotals.balance,
													gt,
													gtSnoozed
												)}"
											>
												{#if gtActive && gt}
													{#if !gtSnoozed && groupTotals.balance >= -0.005 && (gt.isMet || gt.percent >= 100)}
														<svg
															width="12"
															height="12"
															viewBox="-1 -1 2 2"
															class="icon-circle-progress complete"
															xmlns="http://www.w3.org/2000/svg"
														>
															<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
															></circle>
															<circle
																r=".65"
																cx="0"
																cy="0"
																class="inner"
																clip-path="url(#ap-goal-check-clip)"
															></circle>
														</svg>
													{:else if gtSnoozed}
														<svg width="12" height="12" class="icon-snooze" viewBox="0 0 48 47">
															<path
																d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"
															></path>
														</svg>
													{:else}
														<svg
															width="12"
															height="12"
															viewBox="-1 -1 2 2"
															class="icon-circle-progress"
															xmlns="http://www.w3.org/2000/svg"
														>
															<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
															></circle>
															{#if gt.percent > 0}
																<path
																	class="inner"
																	d={getProgressPiePath(gt.percent)}
																	transform="scale(0.65)"
																></path>
															{/if}
														</svg>
													{/if}
												{/if}
												<span>{formatCurrencyWithSymbol(groupTotals.balance)}</span>
											</div>
										</div>
									</td>

									{@const isInspectorVisible = inspectorMonth === mStr}
									<td
										class="overflow-hidden bg-[color-mix(in_srgb,var(--ynab-color-background)_15%,transparent)] align-middle {bgClass} {hoverClass} border-[var(--ynab-border-default)] {isInspectorVisible
											? 'border-r-4 border-r-[var(--ynab-border-default)]'
											: ''}"
										style="padding: 0;"
									>
									</td>
								{/each}
							</tr>

							<!-- Individual Category Row Items -->
							{#if !isGroupCollapsed(group.group.group_id)}
								{#if group.group.group_id === 'hidden_group_virtual' && isHiddenGroupLoading}
									<!-- Loading Row with pulsed spinner overlay -->
									<tr
										class="border-b border-[color-mix(in_srgb,var(--ynab-border-default)_35%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-surface)_20%,transparent)]"
									>
										<td
											colspan={1 + visibleMonths.length * 4}
											class="px-5 py-6 text-center font-medium text-[var(--ynab-color-text-secondary)]"
										>
											<div class="flex items-center justify-center space-x-3 select-none">
												<div
													class="h-4.5 w-4.5 animate-spin rounded-full border-2 border-[var(--ynab-color-accent)] border-t-transparent"
												></div>
												<span
													class="text-[13px] font-bold tracking-wide text-[var(--ynab-color-accent)]"
													>Loading Hidden Categories from database...</span
												>
											</div>
										</td>
									</tr>
								{:else}
									{#each group.rows as row (row.category.category_id)}
										{@const isRowSelected =
											selectedMonth && selectedCategoryIds.has(row.category.category_id)}
										<tr class="group is-sub-category transition-colors duration-150">
											<!-- Sticky Category Title Column -->
											<td
												class="sticky left-0 z-[30] px-4 py-1.5 pl-8 {isRowSelected
													? 'bg-ynab-sticky-cat-selected font-bold text-[var(--ynab-color-accent)] group-hover:bg-ynab-sticky-cat-selected-hover'
													: 'bg-ynab-sticky-cat text-[color:var(--labelPrimary)] group-hover:bg-ynab-sticky-cat-hover'} sticky-border-r-b cursor-pointer text-sm font-normal transition-colors duration-150"
												onclick={() =>
													handleSelectCellRowClick(row.category.category_id, anchorMonthStr)}
												title={row.category.name}
											>
												<div class="flex w-full min-w-0 items-center overflow-hidden">
													<div class="budget-table-cell-name w-full min-w-0">
														<div
															class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"
														>
															<div class="budget-table-cell-edit-category-label">
																<button
																	type="button"
																	title={row.category.name}
																	class="cursor-pointer truncate text-left hover:underline"
																	onclick={(e) => {
																		e.stopPropagation();
																		openEditCategoryModal(
																			row.category.category_id,
																			row.category.name,
																			e.currentTarget,
																			false,
																			!!row.category.hidden
																		);
																	}}
																>
																	{row.category.name}
																</button>
															</div>
														</div>
													</div>
												</div>
											</td>

											<!-- In-Grid Month Cells -->
											{#each visibleMonths as mStr (mStr)}
												{@const budget = row.budgets[mStr] || {
													budgeted: 0,
													activity: 0,
													balance: 0
												}}
												{@const qStatus = getCellQueueStatus(row.category.category_id, mStr)}
												{@const isCurrent = mStr === currentMonthStr}
												{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
												{@const bgClass = isCurrent
													? 'bg-[color-mix(in_srgb,var(--ynab-color-accent)_2%,transparent)]'
													: isOdd
														? 'bg-ynab-cell-odd'
														: 'bg-transparent'}
												{@const hoverClass = 'group-hover:bg-ynab-row-hover'}
												{@const tStatus = getCellTargetStatus(row.category, mStr)}
												{@const isEditingThisCell =
													activeEditingCell?.categoryId === row.category.category_id &&
													activeEditingCell?.month === mStr}
												<!-- Column 1: Assigned (Editable Input) -->
												<BudgetCell
													categoryId={row.category.category_id}
													categoryName={row.category.name}
													month={mStr}
													budgeted={budget.budgeted}
													{qStatus}
													disabled={isGroupBudgeted(row.category.group_id, mStr)}
													{bgClass}
													{hoverClass}
													isCurrentlyChecked={selectedMonth === mStr &&
														selectedCategoryIds.has(row.category.category_id)}
													isEditing={isEditingThisCell}
													currentExpression={isEditingThisCell ? currentExpression : ''}
													isMathModeActive={isEditingThisCell && isMathModeActive}
													liveCalculationResult={isEditingThisCell ? liveCalculationResult : null}
													onCancelEdit={() => {
														if (
															activeEditingCell?.categoryId === row.category.category_id &&
															activeEditingCell?.month === mStr
														) {
															activeEditingCell = null;
														}
													}}
													onSelectCellRowClick={(e) => {
														if (isGroupBudgeted(row.category.group_id, mStr)) {
															handleSelectCellRowClick(row.category.category_id, mStr);
															return;
														}
														const target = e.target as HTMLElement;
														if (target && target.tagName !== 'INPUT') {
															const currentTarget = e.currentTarget as HTMLElement | null;
															if (currentTarget) {
																const input = currentTarget.querySelector(
																	'input[type="text"]'
																) as HTMLInputElement;
																if (input) input.focus({ preventScroll: true });
															}
														}
													}}
													onSelectCell={(checked) =>
														handleSelectCell(row.category.category_id, mStr, checked)}
													onFocus={(e) => handleCellFocus(e, row.category.category_id, mStr)}
													onInput={handleCellInput}
													onBlur={(e) =>
														handleCellBlur(
															e,
															row.category.category_id,
															mStr,
															budget.budgeted,
															row.category.name
														)}
													onKeyDown={(e) =>
														handleCellKeyDown(
															e,
															row.category.category_id,
															mStr,
															budget.budgeted,
															row.category.name
														)}
												>
													{#if tStatus !== null && !tStatus.isGroupTarget}
														<GoalProgressBar
															{tStatus}
															{budget}
															isSnoozed={!!(tStatus.goal_snoozed_at || budget?.goal_snoozed_at)}
															category={row.category}
														/>
													{/if}
												</BudgetCell>

												<!-- Column 2: Activity (Read-only button for modal) -->
												{@const hasSchedActivity =
													settingsService.enableScheduledInActivity &&
													(scheduledCategoryMonthSums.get(`${row.category.category_id}_${mStr}`) ||
														0) !== 0}
												{@const hasTransactions =
													budget.activity !== 0 ||
													hasSchedActivity ||
													budgetRepository.activityHasTransactions.has(
														`${row.category.category_id}_${mStr}`
													)}
												<td
													class="border-standard-b relative px-1.5 py-1.5 text-right align-middle {selectedMonth ===
														mStr && selectedCategoryIds.has(row.category.category_id)
														? 'bg-[color-mix(in_srgb,var(--ynab-color-accent)_4%,transparent)]'
														: bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
													onclick={() => handleSelectCellRowClick(row.category.category_id, mStr)}
													title={hasSchedActivity
														? 'Includes scheduled transactions (planning)'
														: ''}
												>
													{#if hasSchedActivity}
														<span class="scheduled-indicator-dot"></span>
													{/if}
													{#if hasTransactions}
														<div
															class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
														>
															<button
																class="budget-number user-data"
																tabindex="0"
																type="button"
																onclick={(e) => {
																	e.stopPropagation();
																	openTransactionModal(
																		row.category.category_id,
																		row.category.name,
																		mStr,
																		budget.activity,
																		false,
																		e.currentTarget
																	);
																}}
															>
																<span
																	class="user-data currency tabular-nums {budget.activity <= 0
																		? 'zero'
																		: ''} font-medium"
																>
																	{formatCurrencyWithSymbol(budget.activity)}
																</span>
															</button>
														</div>
													{:else}
														<div
															class="budget-table-cell-activity budget-table-cell-flexed w-full justify-end"
														>
															<div class="budget-number user-data px-1" aria-disabled="true">
																<span
																	class="user-data currency zero font-medium text-[color:var(--labelTertiary)] tabular-nums"
																	>{formatCurrencyWithSymbol(0)}</span
																>
															</div>
														</div>
													{/if}
												</td>

												<!-- Column 3: Available (Read-only status capsule) -->
												{@const rawB = rawMonthlyBudgetsMap.get(
													`${row.category.category_id}_${mStr}`
												)}
												{@const rawBalance = rawB ? rawB.balance : 0}
												{@const hasSchedAvailable =
													settingsService.enableScheduledInActivity &&
													Math.abs(budget.balance - rawBalance) > 0.001}
												<td
													class="border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle {selectedMonth ===
														mStr && selectedCategoryIds.has(row.category.category_id)
														? 'bg-[color-mix(in_srgb,var(--ynab-color-accent)_4%,transparent)]'
														: bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
													onclick={() => handleSelectCellRowClick(row.category.category_id, mStr)}
													title={hasSchedAvailable
														? 'Includes scheduled transactions (planning)'
														: ''}
												>
													{#if hasSchedAvailable}
														<span class="scheduled-indicator-dot"></span>
													{/if}
													<div class="flex w-full items-center justify-end pr-1 text-right">
														<button
															type="button"
															class="ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none {getAvailablePillClass(
																budget.balance,
																tStatus,
																!!(tStatus?.goal_snoozed_at || budget?.goal_snoozed_at)
															)} flex cursor-pointer items-center gap-1 font-semibold"
															title={getAvailableTooltipText(row.category, budget, tStatus, mStr)}
															onclick={(e) => {
																e.stopPropagation();
																openMoveMoneyModal(
																	row.category.category_id,
																	row.category.name,
																	mStr,
																	budget.balance,
																	e.currentTarget
																);
															}}
														>
															{#if tStatus !== null && tStatus.hasTarget && tStatus.goal_type !== 'NONE'}
																{@const progressPercent = tStatus.percent ?? 0}
																{@const isSnoozed = !!(
																	tStatus.goal_snoozed_at || budget?.goal_snoozed_at
																)}
																{@const isCompleted =
																	!isSnoozed &&
																	budget.balance >= -0.005 &&
																	(tStatus.isMet || progressPercent >= 100)}
																{#if isCompleted}
																	<!-- Completed Checkmark SVG -->
																	<svg
																		width="12"
																		height="12"
																		viewBox="-1 -1 2 2"
																		class="icon-circle-progress complete"
																		xmlns="http://www.w3.org/2000/svg"
																	>
																		<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
																		></circle>
																		<circle
																			r=".65"
																			cx="0"
																			cy="0"
																			class="inner"
																			clip-path="url(#ap-goal-check-clip)"
																		></circle>
																	</svg>
																{:else if isSnoozed}
																	<!-- Snoozed (Zz) SVG -->
																	<svg
																		width="12"
																		height="12"
																		class="icon-snooze"
																		viewBox="0 0 48 47"
																	>
																		<path
																			d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 46 0"
																		></path>
																	</svg>
																{:else}
																	<!-- In-Progress Pie Progress SVG -->
																	<svg
																		width="12"
																		height="12"
																		viewBox="-1 -1 2 2"
																		class="icon-circle-progress"
																		xmlns="http://www.w3.org/2000/svg"
																	>
																		<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
																		></circle>
																		{#if progressPercent > 0}
																			<path
																				class="inner"
																				d={getProgressPiePath(progressPercent)}
																				transform="scale(0.65)"
																			></path>
																		{/if}
																	</svg>
																{/if}
															{/if}
															<span>{formatCurrencyWithSymbol(budget.balance)}</span>
														</button>
													</div>
												</td>

												{@const isInspectorVisible = inspectorMonth === mStr}
												<td
													class="overflow-hidden border-[var(--ynab-border-default)] bg-[color-mix(in_srgb,var(--ynab-color-background)_15%,transparent)] align-middle {isInspectorVisible
														? 'border-r-4 border-r-[var(--ynab-border-default)]'
														: ''}"
													style="padding: 0;"
												>
												</td>
											{/each}
										</tr>
									{/each}
								{/if}
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		</div>

		<!-- Full-height Column Resizer Handle -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="group/resize absolute top-0 bottom-0 z-40 flex w-2.5 cursor-col-resize items-center justify-center transition-all duration-150 select-none hover:bg-[color-mix(in_srgb,var(--ynab-color-accent)_10%,transparent)] active:bg-[color-mix(in_srgb,var(--ynab-color-accent)_30%,transparent)]"
			style="left: {categoryColumnWidth - 5}px;"
			onmousedown={handleCategoryResizeStart}
			ontouchstart={handleCategoryResizeTouchStart}
			ondblclick={() => {
				preferredCategoryColumnWidth = 260;
				localStorage.setItem('ynab_category_column_width', '260');
			}}
			title="Double-click to reset to default (260px)"
		>
			<div
				class="h-full w-[1px] bg-[color-mix(in_srgb,var(--ynab-border-default)_80%,transparent)] transition-colors group-hover/resize:bg-[var(--ynab-color-accent)] group-active/resize:bg-[var(--ynab-color-accent)]"
			></div>
		</div>
	</div>

	<BudgetStatusOverlays
		{isInitialLoading}
		isEmberSyncMode={budgetRepository.isEmberSyncMode}
		syncStatus={emberSyncStatus}
		errorMessage={emberSyncError || emberSync.errorMessage}
		{targetThemeColor}
		onRetry={() => {
			emberSync.requestBudget();
			isInitialLoading = true;
		}}
	/>

	{#if showTxModal}
		<ActivityModal
			{selectedCategoryName}
			{selectedTxMonth}
			{isLoadingTransactions}
			{modalTransactions}
			{position}
			bind:modalHeight
			onClose={() => (showTxModal = false)}
			onTransactionClick={(tx) => onTransactionClick(tx)}
		/>
	{/if}

	{#if showSettingsModal}
		<SettingsModal onClose={() => (showSettingsModal = false)} />
	{/if}

	{#if showRecentMovesModal}
		<RecentMovesModal
			{sessionStartTime}
			onClose={() => (showRecentMovesModal = false)}
			onSelectCategory={(categoryId, monthStr) => {
				selectedCategoryIds = new Set([categoryId]);
				selectedGroupId = null;
				selectedMonth = monthStr;

				// 1. Expand the parent category group if it is collapsed
				const cat = categoryByIdMap.get(categoryId);
				const groupId = cat?.group_id || cat?.category_group_id || cat?.master_category_id;
				if (groupId && collapsedGroups[groupId]) {
					collapsedGroups[groupId] = false;
				}

				// 2. Change the view to that month
				if (allMonths.includes(monthStr)) {
					anchorMonthStr = monthStr;
					scrollToMonth(monthStr, 'smooth');
				}

				// 3. Scroll the category row vertically into view using robust polling & collision-free scrollTo
				clearRecentMovesScrollInterval();
				let attempts = 0;
				recentMovesScrollInterval = setInterval(() => {
					const el = document.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`);
					const rowEl = el?.closest('tr');
					if (rowEl && tableScrollContainer) {
						clearRecentMovesScrollInterval();

						const container = tableScrollContainer;
						const containerRect = container.getBoundingClientRect();
						const rowRect = rowEl.getBoundingClientRect();

						// Calculate target vertical position to center the row in the scroll viewport
						const relativeOffset = rowRect.top - containerRect.top;
						const targetScrollTop =
							container.scrollTop +
							relativeOffset -
							container.clientHeight / 2 +
							rowRect.height / 2;

						container.scrollTo({
							top: targetScrollTop,
							behavior: 'smooth'
						});
					}
					attempts++;
					if (attempts > 15) {
						clearRecentMovesScrollInterval();
					}
				}, 50);
			}}
		/>
	{/if}

	{#if showMoveMoneyModal}
		<MoveMoneyModal
			sourceCategoryId={moveMoneySourceCatId}
			sourceCategoryName={moveMoneySourceCatName}
			sourceMonth={moveMoneyMonth}
			sourceAvailable={moveMoneySourceAvailable}
			targetRect={moveMoneyTargetRect}
			{categories}
			{groups}
			{budgetLookupMap}
			rtaAmount={rtaBreakdowns[moveMoneyMonth]?.total ?? 0}
			onClose={() => (showMoveMoneyModal = false)}
		/>
	{/if}

	{#if showEditCategoryModal}
		<EditCategoryModal
			categoryId={editCategoryId}
			categoryName={editCategoryName}
			targetRect={editCategoryTargetRect}
			isGroup={editCategoryIsGroup}
			isHidden={editCategoryIsHidden}
			onClose={() => (showEditCategoryModal = false)}
			onRenamed={(catId, newName) => {
				if (selectedCategoryName === editCategoryName) {
					selectedCategoryName = newName;
				}
			}}
			onDeleted={(catId) => {
				if (selectedCategoryIds.has(catId)) {
					selectedCategoryIds.delete(catId);
					selectedCategoryIds = new Set(selectedCategoryIds);
				}
				if (selectedCategoryName === editCategoryName) {
					selectedCategoryName = '';
				}
			}}
		/>
	{/if}

	{#if showAddCategoryModal}
		<AddCategoryModal
			groupId={addCategoryGroupId}
			groupName={addCategoryGroupName}
			targetRect={addCategoryTargetRect}
			onClose={() => (showAddCategoryModal = false)}
			onCreated={(newCat) => {
				if (isGroupCollapsed(newCat.group_id)) {
					toggleGroupCollapse(newCat.group_id);
				}
			}}
		/>
	{/if}
</div>

<style>
	.ap-ext-update-banner {
		background-color: color-mix(in srgb, var(--ynab-color-accent) 12%, var(--ynab-color-surface));
		border-color: var(--ynab-border-default);
		color: var(--ynab-color-text-primary);
	}

	.ap-ext-update-icon {
		background-color: color-mix(in srgb, var(--ynab-color-accent) 18%, transparent);
		color: var(--ynab-color-accent);
	}

	.ap-ext-update-refresh-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.375rem 0.75rem;
		border-radius: 0.375rem;
		line-height: 1.25;
		font-size: 0.75rem;
		font-weight: 700;
		white-space: nowrap;
		background-color: var(--buttonPrimaryBg, var(--ynab-color-accent));
		color: var(--buttonPrimaryLabel, var(--ynab-color-surface));
		border: none;
		cursor: pointer;
		transition:
			background-color 150ms ease,
			opacity 150ms ease;
	}

	.ap-ext-update-refresh-btn:hover {
		background-color: var(--buttonPrimaryHoverBg, var(--ynab-color-accent));
		opacity: 0.92;
	}

	.ap-ext-update-dismiss-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border-radius: 0.375rem;
		background-color: transparent;
		color: var(--ynab-color-text-secondary);
		border: none;
		cursor: pointer;
	}

	.ap-ext-update-dismiss-btn:hover {
		background-color: color-mix(in srgb, var(--ynab-color-text-secondary) 14%, transparent);
		color: var(--ynab-color-text-primary);
	}
</style>
