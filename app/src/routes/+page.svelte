<script lang="ts">
	import {
		db,
		type CategoryGroup,
		type Category,
		type MonthlyBudget,
		type SyncQueueItem,
		type MonthlyMetadata,
		type Transaction
	} from '$lib/db';
	import { syncManager, type SyncLog } from '$lib/services/syncQueue.svelte';
	import { historyManager, type HistorySubUpdate } from '$lib/services/history.svelte';
	import { generateMockYnabResponse, ingestYnabBudget } from '$lib/services/ynabSync';
	import {
		formatCurrency,
		formatMonthHeader,
		parseCategoryNote,
		formatCategoryNote,
		getGroupBudgetStatus,
		getGroupCompanionSettings,
		evaluateMathExpression,
		safeEvaluate,
		getTodayDateStr
	} from '$lib/utils';

	import { emberSync } from '$lib/services/emberSync.svelte';
	import InspectorButton from '$lib/components/InspectorButton.svelte';
	import InspectorCard from '$lib/components/InspectorCard.svelte';
	import GoalProgressBar from '$lib/components/GoalProgressBar.svelte';
	import BudgetCell from '$lib/components/BudgetCell.svelte';
	import RecentMovesModal from '$lib/components/RecentMovesModal.svelte';
	import MoveMoneyModal from '$lib/components/MoveMoneyModal.svelte';
	import EditCategoryModal from '$lib/components/EditCategoryModal.svelte';
	import AddCategoryModal from '$lib/components/AddCategoryModal.svelte';
	import AdvancedPlanMark from '$lib/components/branding/AdvancedPlanMark.svelte';
	import { budgetRepository } from '$lib/services/budgetRepository.svelte';
	import { settingsService } from '$lib/services/settingsService.svelte';
	import { fade, slide } from 'svelte/transition';
	import { tweened } from 'svelte/motion';
	import { cubicOut, cubicInOut } from 'svelte/easing';
	import { tick, untrack } from 'svelte';

	function focusWithoutScroll(node: HTMLElement) {
		setTimeout(() => {
			node.focus({ preventScroll: true });
		}, 0);
	}
	function autoResize(node: HTMLTextAreaElement, deps: any) {
		function resize() {
			requestAnimationFrame(() => {
				node.style.height = 'auto';
				node.style.height = node.scrollHeight + 'px';
			});
		}
		resize();
		node.addEventListener('input', resize);
		return {
			update(newDeps: any) {
				resize();
			},
			destroy() {
				node.removeEventListener('input', resize);
			}
		};
	}
	function handleWindowMousedownCapture(e: MouseEvent) {
		if (!isEditingNote) return;
		const target = e.target as HTMLElement;
		if (!target.closest('.inspector-notes')) {
			saveCategoryNote();
			isEditingNote = false;
		}
	}
	import {
		ChevronDown,
		ChevronRight,
		ChevronLeft,
		AlertTriangle,
		Plus,
		HelpCircle,
		Calendar,
		FolderOpen,
		Info,
		CheckSquare,
		Square,
		AlertCircle,
		Settings,
		Eye,
		EyeOff,
		Clock,
		FileCheck,
		TrendingUp,
		DollarSign,
		RefreshCw,
		BookOpen,
		Search,
		Sparkles,
		Terminal,
		Activity,
		Check,
		X,
		Target,
		Calculator,
		Maximize,
		Minimize,
		Sun,
		Moon,
		Monitor,
		ExternalLink,
		Trash2,
		Undo,
		Redo,
		FileText,
		Link,
		Unlink,
		Wifi,
		WifiOff,
		Database,
		Wallet,
		Sliders,
		CheckCircle,
		Zap,
		ArrowRight,
		ArrowLeft
	} from '@lucide/svelte';

	function safeNum(val: any): number {
		if (typeof val === 'number') {
			return isNaN(val) ? 0 : val;
		}
		if (typeof val === 'string') {
			const parsed = parseFloat(val);
			return isNaN(parsed) ? 0 : parsed;
		}
		return 0;
	}

	function cleanPayeeName(payee: any): string {
		if (!payee) return '';
		if (typeof payee === 'object') {
			return (
				payee.userImportedPayee ||
				payee.importedPayee ||
				payee.payeeName ||
				payee.name ||
				String(payee)
			);
		}
		if (typeof payee === 'string' && payee.trim().startsWith('{') && payee.trim().endsWith('}')) {
			try {
				const parsed = JSON.parse(payee);
				return parsed.userImportedPayee || parsed.importedPayee || parsed.payeeName || payee;
			} catch (e) {
				return payee;
			}
		}
		return String(payee);
	}

	function getProgressPiePath(percent: number): string {
		const p = Math.max(0, Math.min(100, percent));
		if (p <= 0) return 'M 0 0';
		if (p >= 100) return 'M 1 0 A 1 1 0 1 1 -0.000001 -1 L 0 0';

		const theta = (p / 100) * 2 * Math.PI;
		const x = Math.cos(theta);
		const y = Math.sin(theta);
		const largeArcFlag = p > 50 ? 1 : 0;
		return `M 1 0 A 1 1 0 ${largeArcFlag} 1 ${x.toFixed(6)} ${y.toFixed(6)} L 0 0`;
	}

	function adjustMonthStr(monthStr: string, delta: number): string {
		if (!monthStr) return '';
		const [yStr, mStr, dStr] = monthStr.split('-');
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m += delta;
		while (m < 1) {
			m += 12;
			y--;
		}
		while (m > 12) {
			m -= 12;
			y++;
		}
		const hasDay = dStr !== undefined;
		return hasDay ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-${String(m).padStart(2, '0')}`;
	}

	let scrollTimeout: any;
	let lastProgrammaticScrollLeft = -1;
	let scrollAnimationId: number | null = null;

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
		const hasActiveSelection = selectedCategoryIds.size > 0 && selectedMonth;
		const activeInspectorMonth = hasActiveSelection
			? customInspectorWidth !== undefined
				? selectedMonth
				: inspectorMonth
			: null;

		const inspectorIdx = activeInspectorMonth ? allMonths.indexOf(activeInspectorMonth) : -1;
		const left =
			categoryColumnWidth +
			idx * $animatedMonthWidth +
			(inspectorIdx !== -1 && inspectorIdx < idx ? currentInspectorWidth : 0);

		const visibleWidth = tableScrollContainer.clientWidth - categoryColumnWidth;
		const activeMonthInspectorWidth = activeInspectorMonth === monthStr ? currentInspectorWidth : 0;
		const hasInspector = activeMonthInspectorWidth > 0;

		let targetScroll: number;

		if (hasInspector && $animatedMonthWidth + activeMonthInspectorWidth > visibleWidth) {
			// Combined width is wider than visible screen: split 50/50 centered
			const combinedWidth = $animatedMonthWidth + activeMonthInspectorWidth;
			targetScroll =
				left + combinedWidth / 2 - tableScrollContainer.clientWidth / 2 - categoryColumnWidth / 2;
		} else if (!hasInspector && viewMonthsCount === 2) {
			// Special breakpoint: when exactly 2 months fit, align selected month to the right, previous month to the left
			targetScroll = left - $animatedMonthWidth - categoryColumnWidth;
		} else {
			// Center the month's budget fields only, and let the inspector expand to the right
			targetScroll =
				left +
				$animatedMonthWidth / 2 -
				tableScrollContainer.clientWidth / 2 -
				categoryColumnWidth / 2;

			if (hasInspector) {
				// Constrain the inspector's right edge within the right side of the window viewport
				const rightEdgeOfInspector = left + $animatedMonthWidth + activeMonthInspectorWidth;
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
		if (isMobileMode && selectedCategoryIds.size > 0) {
			// In mobile full-width mode, let the width expansion effect handle positioning
			return;
		}
		isTransitioningView = true;
		if (scrollTimeout) clearTimeout(scrollTimeout);

		// Instantly update the debounced anchor month to force loadedMonths to update and render DOM
		debouncedAnchorMonthStr = monthStr;

		// Calculate the final scroll position assuming the inspector finishes its transition
		const targetInspectorWidth =
			selectedCategoryIds.size > 0 && selectedMonth ? maxInspectorWidth : 0;
		const targetInspectorMonth =
			selectedCategoryIds.size > 0 && selectedMonth ? selectedMonth : null;
		const finalScrollWidth =
			allMonths.length * $animatedMonthWidth +
			categoryColumnWidth +
			(targetInspectorMonth ? maxInspectorWidth : 0);
		const maxScroll = finalScrollWidth - tableScrollContainer.clientWidth;

		const targetScrollLeft = Math.max(
			0,
			Math.min(maxScroll, getScrollLeftForMonth(monthStr, targetInspectorWidth))
		);
		lastProgrammaticScrollLeft = targetScrollLeft;

		if (behavior === 'smooth') {
			animateScroll(tableScrollContainer, targetScrollLeft, 1000);
		} else {
			cancelScrollAnimation();
			isTransitioningView = true;
			// Wait for Svelte DOM to apply new columns from the debounced anchor change
			tick().then(() => {
				if (tableScrollContainer) {
					// Recalculate targetScrollLeft based on the settled DOM/dimensions
					const freshTargetInspectorWidth =
						selectedCategoryIds.size > 0 && selectedMonth ? maxInspectorWidth : 0;
					const freshTargetInspectorMonth =
						selectedCategoryIds.size > 0 && selectedMonth ? selectedMonth : null;
					const freshFinalScrollWidth =
						allMonths.length * $animatedMonthWidth +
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
			if (!tx.category_id || !tx.date || tx.deleted || (tx as any).is_deleted) continue;
			// Convert YYYY-MM-DD date to YYYY-MM-01 month string
			const month = tx.date.slice(0, 7) + '-01';
			const key = `${tx.category_id}_${month}`;
			sums.set(key, (sums.get(key) || 0) + tx.amount);
		}
		return sums;
	});

	// Raw monthly budgets lookup map for base comparisons
	let rawMonthlyBudgetsMap = $derived.by(() => {
		const map = new Map<string, MonthlyBudget>();
		for (const b of monthlyBudgets) {
			map.set(`${b.category_id}_${b.month}`, b);
		}
		return map;
	});

	// Fast O(1) derived lookup maps to avoid linear searches in loops/cells
	// Adjusted for scheduled transactions and propagating balances with rollover capping
	let budgetLookupMap = $derived.by(() => {
		if (!settingsService.enableScheduledInActivity || scheduledCategoryMonthSums.size === 0) {
			return rawMonthlyBudgetsMap;
		}

		const map = new Map<string, MonthlyBudget>(rawMonthlyBudgetsMap);
		// Sort visible months chronologically for balance rollover propagation
		const sortedMonths = [...allMonths].sort((a, b) => a.localeCompare(b));

		for (const c of categories) {
			let prevRawBalance = 0;
			let prevAdj = 0;
			let isFirstMonth = true;

			for (const m of sortedMonths) {
				const key = `${c.category_id}_${m}`;
				const b = rawMonthlyBudgetsMap.get(key) || {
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
					const endingBalance = b.balance - currentAdj;
					map.set(key, {
						...b,
						activity: b.activity + schedSum,
						balance: endingBalance
					});
				}

				prevRawBalance = b.balance;
				prevAdj = currentAdj;
			}
		}
		return map;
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
	let hiddenGroupTimeout: any = null;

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
		return categories.filter((c) => !c.deleted);
	}

	// Quick search filter for category names
	let searchQuery = $state('');

	// 1.7 Interactive calculator and keyboard math state
	let activeEditingCell = $state<{ categoryId: string; month: string } | null>(null);
	let currentExpression = $state('');

	// 1.8 Auto-Assign selection and calculation states
	let selectedMonth = $state<string | null>(null);
	let selectedCategoryIds = $state<Set<string>>(new Set());
	let selectedGroupId = $state<string | null>(null);
	let isAssigningInProgress = $state(false);

	// Target Settings & Editor states (Read-only status HUD active)
	let showInspectorDetails = $state(false);
	let isTargetSectionOpen = $state(true);
	let isAutoAssignSectionOpen = $state(true);
	let currentTheme = $state<'light' | 'dark' | 'system'>('system');
	let showThemeMenu = $state(false);
	let isChangingTheme = $state(false);
	let targetThemeColor = $state<'light' | 'dark'>('dark');
	let activeAssignModalMonth = $state<string | null>(null);
	let activeNoteModalMonth = $state<string | null>(null);
	let editingNoteText = $state<string>('');
	let showSettingsModal = $state(false);
	let showRecentMovesModal = $state(false);

	function changeTheme(theme: 'light' | 'dark' | 'system') {
		if (typeof window !== 'undefined') {
			let resolved: 'light' | 'dark';
			if (theme === 'system') {
				const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
				resolved = prefersDark ? 'dark' : 'light';
			} else {
				resolved = theme;
			}
			targetThemeColor = resolved;
		}

		isChangingTheme = true;

		setTimeout(() => {
			currentTheme = theme;

			setTimeout(() => {
				isChangingTheme = false;
			}, 450);
		}, 180);
	}

	$effect(() => {
		if (typeof window !== 'undefined') {
			(window as any).budgetRepository = budgetRepository;
			(window as any).syncManager = syncManager;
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
			const root = document.documentElement;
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
			return () => mediaQuery.removeEventListener('change', handler);
		}
	});

	let isFullscreenGrid = $state(false);
	let tableWrapperHeight = $state(0);
	let tableWrapperWidth = $state(0);
	let tableScrollContainer = $state<HTMLDivElement | null>(null);
	let tableHeaderHeight = $state(150);
	let monthHeaderRowHeight = $state(146);

	let immediateIncomeId = $state('');
	let deferredIncomeId = $state('');
	let incomeCategoryIds = $derived([immediateIncomeId, deferredIncomeId].filter(Boolean));

	$effect(() => {
		immediateIncomeId = localStorage.getItem('ynab_immediate_income_category_id') || '';
		deferredIncomeId = localStorage.getItem('ynab_deferred_income_category_id') || '';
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

	const todayMonthStr = currentMonthStr;

	let allMonths = $derived(budgetRepository.allMonths);
	let isInitialLoading = $state(true);

	// Month Picker dropdown popup state
	let showMonthPicker = $state(false);
	let pickerYear = $state(2026);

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

	emberSync.onStatusChange = (status, errorMsg) => {
		emberSyncStatus = status;
		emberSyncError = errorMsg;
	};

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

	let categoryColumnWidth = $state(260);
	const minCategoryColWidth = 180;
	let maxCategoryColWidth = $derived(Math.max(260, Math.min(520, tableWrapperWidth / 3)));

	$effect(() => {
		const stored = localStorage.getItem('ynab_category_column_width');
		if (stored) {
			const parsed = parseInt(stored, 10);
			if (!isNaN(parsed) && parsed >= minCategoryColWidth) {
				categoryColumnWidth = Math.min(parsed, maxCategoryColWidth);
			}
		}
	});

	$effect(() => {
		localStorage.setItem('ynab_category_column_width', categoryColumnWidth.toString());
	});

	$effect(() => {
		if (categoryColumnWidth > maxCategoryColWidth) {
			categoryColumnWidth = maxCategoryColWidth;
		}
	});

	let isResizingCategoryCol = $state(false);

	function handleCategoryResizeStart(e: MouseEvent) {
		e.preventDefault();
		e.stopPropagation();
		isResizingCategoryCol = true;

		const startX = e.clientX;
		const startWidth = categoryColumnWidth;

		function onMouseMove(moveEvent: MouseEvent) {
			const deltaX = moveEvent.clientX - startX;
			categoryColumnWidth = Math.max(
				minCategoryColWidth,
				Math.min(startWidth + deltaX, maxCategoryColWidth)
			);
		}

		function onMouseUp() {
			isResizingCategoryCol = false;
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('mouseup', onMouseUp);
		}

		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mouseup', onMouseUp);
	}

	function handleCategoryResizeTouchStart(e: TouchEvent) {
		if (e.touches.length !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		isResizingCategoryCol = true;

		const startX = e.touches[0].clientX;
		const startWidth = categoryColumnWidth;

		function onTouchMove(moveEvent: TouchEvent) {
			if (moveEvent.touches.length !== 1) return;
			const deltaX = moveEvent.touches[0].clientX - startX;
			categoryColumnWidth = Math.max(
				minCategoryColWidth,
				Math.min(startWidth + deltaX, maxCategoryColWidth)
			);
		}

		function onTouchEnd() {
			isResizingCategoryCol = false;
			window.removeEventListener('touchmove', onTouchMove);
			window.removeEventListener('touchend', onTouchEnd);
		}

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
	let isInspectorLoading = $state(false);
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
	let targetFormBehavior = $state<'refill' | 'set_aside' | 'balance'>('refill');
	let targetFormRepeat = $state(true);
	let targetFormCadenceFreq = $state(1); // 1..11
	let targetFormCadenceUnit = $state<1 | 2>(1); // 1 = Month, 2 = Year
	let targetFormCreationMonth = $state<string | null>(null); // YYYY-MM
	let targetOriginalCreationMonth = $state<string | null>(null); // YYYY-MM

	// Collapse state for Available Balance section
	let isAvailableBalanceSectionOpen = $state(true);
	let isEditingNote = $state(false);
	let isMouseOverNotesCard = $state(false);
	let lastEditStartTime = 0;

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
		return budgetForMonth.activity;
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

	let upcomingTransactionsForCategory = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return [];
		const selId = Array.from(inspectorCategoryIds)[0];
		const monthPrefix = inspectorMonth.slice(0, 7);
		return budgetRepository.scheduledTransactions.filter(
			(tx) =>
				!tx.deleted &&
				!(tx as any).is_deleted &&
				tx.category_id === selId &&
				tx.date &&
				tx.date.startsWith(monthPrefix)
		);
	});

	let upcomingTotal = $derived(
		upcomingTransactionsForCategory.reduce((sum, tx) => sum + (tx.amount || 0), 0)
	);

	let upcomingCount = $derived(upcomingTransactionsForCategory.length);

	function normalizeDateToYMD(dStr?: string | null): string {
		if (!dStr) return '';
		const clean = dStr.trim();
		if (clean.length >= 10) {
			return clean.slice(0, 10);
		}
		if (clean.length === 7 && clean.includes('-')) {
			return `${clean}-01`;
		}
		return clean;
	}

	function openEditTargetMode(status?: any) {
		const targetStatus = status || selectedTargetStatus;
		const category = targetStatus?.category || selectedCategory;

		const hasTarget = targetStatus ? targetStatus.hasTarget : !!(category && category.goal_type);

		if (!hasTarget) {
			targetFrequency = 'monthly';
			targetFormAmount = '';
			targetFormDayOfWeek = 6;
			targetFormDayOfMonth = null;
			targetFormDate = '';
			targetFormBehavior = 'refill';
			targetFormRepeat = true;
			targetFormCadenceFreq = 1;
			targetFormCadenceUnit = 1;
			targetFormCreationMonth = null;
			targetOriginalCreationMonth = null;
		} else {
			const rawCreatedOn =
				targetStatus?.goal_created_on ||
				targetStatus?.goal_creation_month ||
				category?.goal_created_on ||
				category?.goal_creation_month;
			targetOriginalCreationMonth = rawCreatedOn ? String(rawCreatedOn).slice(0, 7) : null;
			targetFormCreationMonth = targetOriginalCreationMonth;

			const targetVal = targetStatus?.goal_target ?? category?.goal_target;
			targetFormAmount = targetVal != null && !isNaN(targetVal) ? formatCurrency(targetVal) : '';

			const cadence = targetStatus?.goal_cadence ?? category?.goal_cadence;
			const cadenceFreq =
				targetStatus?.goal_cadence_frequency ?? category?.goal_cadence_frequency ?? 1;
			const goalType = targetStatus?.goal_type ?? category?.goal_type;
			const rawDate =
				targetStatus?.goal_target_month ||
				targetStatus?.raw_goal_target_month ||
				category?.goal_target_month;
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
				cadence === 12 ||
				(cadence === 13 && cadenceFreq === 1) ||
				(targetMonth &&
					(cadence === null || cadence === undefined || cadence === 12) &&
					goalType !== 'TB' &&
					goalType !== 'MF')
			) {
				// Yearly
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
			} else if (cadence === 0 || (cadence && cadence >= 3)) {
				// Custom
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
				} else {
					targetFormRepeat = true;
					targetFormCadenceUnit = 1; // Month
					targetFormCadenceFreq = Math.max(1, cadence - 2);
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
		isTargetEditMode = true;
	}

	function setTargetFrequency(freq: 'weekly' | 'monthly' | 'yearly' | 'custom') {
		targetFrequency = freq;
		if (freq === 'yearly') {
			if (!targetFormDate) {
				const existingDate = normalizeDateToYMD(
					selectedTargetStatus?.goal_target_month ||
						selectedTargetStatus?.raw_goal_target_month ||
						selectedCategory?.goal_target_month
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
					selectedTargetStatus?.goal_target_month ||
						selectedTargetStatus?.raw_goal_target_month ||
						selectedCategory?.goal_target_month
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
				targetFormDayOfWeek = selectedCategory?.goal_day ?? 6;
			}
			if (targetFormBehavior === 'balance') {
				targetFormBehavior = 'refill';
			}
		} else if (freq === 'monthly') {
			if (targetFormDayOfMonth === undefined) {
				targetFormDayOfMonth = selectedCategory?.goal_day ?? null;
			}
		}
	}

	function parseTargetAmount(val: string): number {
		if (!val) return 0;
		const clean = val.replace(/,/g, '').trim();
		const mathVal = evaluateMathExpression(clean);
		if (mathVal !== null && !isNaN(mathVal)) return mathVal;
		const num = parseFloat(clean);
		return !isNaN(num) ? num : 0;
	}

	function handleTargetAmountInput(e: Event & { currentTarget: HTMLInputElement }) {
		const val = e.currentTarget.value.replace(/[^0-9.,+\-*/() ]/g, '');
		targetFormAmount = val;
	}

	function handleTargetAmountBlur() {
		if (!targetFormAmount.trim()) return;
		const num = parseTargetAmount(targetFormAmount);
		if (!isNaN(num) && num >= 0) {
			targetFormAmount = formatCurrency(num);
		}
	}

	function handleTargetAmountKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			handleTargetAmountBlur();
			(e.currentTarget as HTMLInputElement)?.blur();
		}
	}

	async function saveTarget() {
		if (inspectorCategoryIds.size !== 1) return;
		const categoryId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === categoryId);
		if (!category) return;

		const amount = parseTargetAmount(targetFormAmount);
		if (isNaN(amount) || amount < 0) return;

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
			goalCadence = 12;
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
					goalCadenceFrequency = targetFormCadenceFreq;
				} else {
					goalCadence = targetFormCadenceFreq + 2;
					goalCadenceFrequency = targetFormCadenceFreq;
				}
			} else {
				goalCadence = 0;
				goalCadenceFrequency = null;
			}
		}

		const effectiveMonth = inspectorMonth
			? inspectorMonth.length === 7
				? `${inspectorMonth}-01`
				: inspectorMonth
			: currentMonthStr.length === 7
				? `${currentMonthStr}-01`
				: currentMonthStr;

		const createdOn = targetFormCreationMonth
			? targetFormCreationMonth.length === 7
				? `${targetFormCreationMonth}-01`
				: targetFormCreationMonth
			: category.goal_created_on || category.goal_creation_month || effectiveMonth;

		await syncManager.updateTarget(
			categoryId,
			goalType,
			amount,
			goalTargetMonth,
			goalNeedsWholeAmount,
			goalCadence,
			goalCadenceFrequency,
			goalDay,
			category.name,
			createdOn
		);

		isTargetEditMode = false;
	}

	async function deleteTarget() {
		if (inspectorCategoryIds.size !== 1) return;
		const categoryId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === categoryId);
		if (!category) return;

		await syncManager.updateTarget(
			categoryId,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			category.name,
			null
		);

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

		const budgetForMonth = rawMonthlyBudgetsMap.get(`${categoryId}_${inspectorMonth}`);
		const currentlySnoozed = !!budgetForMonth?.goal_snoozed_at;

		await syncManager.snoozeTarget(categoryId, inspectorMonth, !currentlySnoozed, category.name);
	}

	function handleNoteKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			saveCategoryNote();
		}
	}

	function handleGroupNoteKeyDown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			saveGroupSettings(inspectorGroupId!, { note: groupNoteText });
			const textarea = e.currentTarget as HTMLTextAreaElement;
			if (textarea) textarea.blur();
		}
	}

	// Create a tweened store for the inspector column width
	const animatedInspectorWidth = tweened(0, {
		duration: 1000,
		easing: cubicOut
	});

	// Create a tweened store for the month column width (resizes smoothly between 3M and 6M+)
	const animatedMonthWidth = tweened(350, {
		duration: 300,
		easing: cubicInOut
	});

	let maxInspectorWidth = $derived(
		tableWrapperWidth < 1280 ? Math.max(300, (tableWrapperWidth - categoryColumnWidth) / 2) : 360
	);

	let targetInspectorWidth = $derived(
		selectedCategoryIds.size > 0 && selectedMonth ? maxInspectorWidth : 0
	);

	let isMobileMode = $derived(
		(viewMonthsCount === 1 || tableWrapperWidth < 1280) &&
			(((selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth) ||
				$animatedInspectorWidth > 0)
	);

	let activeInspectorWidth = $derived(
		isMobileMode ? targetInspectorWidth : $animatedInspectorWidth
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

	let isSlidingClosed = $state(false);
	let scrollDirection = $state<'left' | 'right'>('right');
	let startScrollLeft = $state(0);
	let lastKnownScrollLeft = $state(0);
	let lastKnownScrollTop = 0;
	let accumulatedDeltaX = $state(0);
	let lastKnownClientWidth = 0;
	let lastKnownClientHeight = 0;
	let lastActiveInspectorMonth = $state<string | null>(null);

	$effect(() => {
		if (selectedMonth) {
			lastActiveInspectorMonth = selectedMonth;
		}
	});

	let debouncedAnchorMonthStr = $state(untrack(() => anchorMonthStr));
	let scrollDebounceTimeout: any = null;
	let isUserScrolling = $state(false);
	let snapTimeout: any = null;

	$effect(() => {
		const currentAnchor = anchorMonthStr;
		if (!currentAnchor) return;

		if (
			isTransitioningView ||
			isSlidingClosed ||
			lastProgrammaticScrollLeft !== -1 ||
			viewMonthsCount === 1
		) {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			debouncedAnchorMonthStr = currentAnchor;
		} else {
			if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
			scrollDebounceTimeout = setTimeout(() => {
				untrack(() => {
					debouncedAnchorMonthStr = currentAnchor;
				});
			}, 200);
		}
	});

	function snapToClosestMonth() {
		if (viewMonthsCount === 1 || !tableScrollContainer) return;
		if (isUserScrolling || isTransitioningView || isSlidingClosed) {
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
			// Slowly ease to the target over 800ms
			animateScroll(tableScrollContainer, finalTarget, 800);
		}
	}

	function handleScrollEnd() {
		isUserScrolling = false;
		if (scrollDebounceTimeout) clearTimeout(scrollDebounceTimeout);
		debouncedAnchorMonthStr = anchorMonthStr;

		if (snapTimeout) clearTimeout(snapTimeout);
		snapTimeout = setTimeout(() => {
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
		const wMonth = $animatedMonthWidth;

		untrack(() => {
			const activeMonth = anchorMonthStr;
			if (
				activeMonth &&
				tableScrollContainer &&
				!isTransitioningView &&
				!isSlidingClosed &&
				!isMobileMode
			) {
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
		if (isSlidingClosed && tableScrollContainer) {
			const w = $animatedInspectorWidth;
			if (scrollDirection === 'left') {
				const target = startScrollLeft - (maxInspectorWidth - w);
				lastProgrammaticScrollLeft = target;
				tableScrollContainer.scrollLeft = target;
			} else {
				lastProgrammaticScrollLeft = startScrollLeft;
				tableScrollContainer.scrollLeft = startScrollLeft;
			}
		}
	});

	$effect(() => {
		const isVisible =
			(selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth !== null;
		untrack(() => {
			if (isVisible) {
				inspectorMonth = selectedMonth;
				inspectorCategoryIds = new Set(selectedCategoryIds);
				inspectorGroupId = selectedGroupId;
				const duration = isMobileMode ? 0 : 1000;

				if (isMobileMode) {
					// Instantly set width on mobile synchronously to avoid layout thrashing and flashing
					animatedInspectorWidth.set(maxInspectorWidth, { duration: 0 });
					isInspectorLoading = false;
				} else {
					// Defer start of open width tween to allow Svelte DOM updates and browser layout to settle
					setTimeout(() => {
						if ((selectedCategoryIds.size > 0 || selectedGroupId !== null) && selectedMonth) {
							animatedInspectorWidth.set(maxInspectorWidth, { duration }).then(() => {
								isInspectorLoading = false;
							});
						}
					}, 50);
				}
				isSlidingClosed = false;
			} else {
				isInspectorLoading = false;
				const duration = isMobileMode ? 0 : 1000;
				isTransitioningView = true;
				isSlidingClosed = false;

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
						isSlidingClosed = false;
						isTransitioningView = false;
					});
				} else {
					animatedInspectorWidth.set(0, { duration }).then(() => {
						if ($animatedInspectorWidth === 0) {
							inspectorMonth = null;
							inspectorCategoryIds = new Set();
							inspectorGroupId = null;
							isSlidingClosed = false;
						}
						isTransitioningView = false;
					});
				}
			}
		});
	});

	// Action to handle indeterminate checkbox states in Svelte
	function setIndeterminate(node: HTMLInputElement, indeterminate: boolean) {
		node.indeterminate = indeterminate;
		return {
			update(val: boolean) {
				node.indeterminate = val;
			}
		};
	}

	let liveCalculationResult = $derived.by(() => {
		if (!currentExpression) return null;
		return evaluateMathExpression(currentExpression);
	});

	let liveCalculationError = $derived.by(() => {
		if (!currentExpression) return false;
		if (/[\+\-\*\/]/.test(currentExpression)) {
			const res = evaluateMathExpression(currentExpression);
			return res === null || isNaN(res);
		}
		return false;
	});

	let isMathModeActive = $derived.by(() => {
		if (!activeEditingCell || !currentExpression) return false;
		// Ignore simple positive/negative numbers
		if (/^-?\d*\.?\d*$/.test(currentExpression.trim())) {
			return false;
		}
		return /[\+\-\*\/]/.test(currentExpression);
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

		// Load up to 5x what's visible, capped at 21 months (or 25 months on mobile to avoid query thrashing)
		const targetSize = viewMonthsCount === 1 ? 25 : Math.min(21, 5 * viewMonthsCount);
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
			const edgeBuffer = Math.max(3, viewMonthsCount);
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
		return startIdx > 0 ? startIdx * $animatedMonthWidth : 0;
	});

	let rightSpacerWidth = $derived.by(() => {
		if (viewMonthsCount === 1 || isMobileMode) return 0;
		if (allMonths.length === 0 || loadedMonths.length === 0) return 0;
		const startIdx = allMonths.indexOf(loadedMonths[0]);
		const remaining = allMonths.length - startIdx - loadedMonths.length;
		return remaining > 0 ? remaining * $animatedMonthWidth : 0;
	});

	// Auto-populate mock data on initial load if database is empty (dev preview only)
	$effect(() => {
		if (!import.meta.env.DEV) return;
		if (budgetRepository.isEmberSyncMode) return; // Never load mock data in extension sync mode
		budgetRepository.getCategoryCount().then((count) => {
			// Safeguard against async race: re-verify sync mode before loading mock data
			if (budgetRepository.isEmberSyncMode) return;
			if (count === 0) {
				handleResetMockData();
			}
		});
	});

	// Capture-phase keydown handler for CTRL+A/CMD+A to bypass YNAB's native app capture
	$effect(() => {
		const handleKeyDownCapture = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !e.altKey) {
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

	// Helper to find the index of today's calendar month in our timeline pool
	function getMonthString(date: Date) {
		return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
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
	function handleScrubberStart() {}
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

	function formatDateDisplay(dateStr: string): string {
		if (!dateStr || typeof dateStr !== 'string') return '';
		const parts = dateStr.split('-');
		if (parts.length === 3) {
			return `${parts[1]}/${parts[2]}/${parts[0]}`;
		}
		return dateStr;
	}

	function handleManualScrollStart() {
		cancelScrollAnimation();
		lastProgrammaticScrollLeft = -1;
		isUserScrolling = true;
		if (snapTimeout) clearTimeout(snapTimeout);
	}

	function handleModalTableWheel(e: WheelEvent) {
		// Stop event from bubbling up to tableScrollContainer's onwheel listener
		e.stopPropagation();

		// If horizontal wheel/trackpad swipe is dominant, prevent default to avoid shifting month columns
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault();
			return;
		}

		const target = e.target as HTMLElement | null;
		const scrollContainer = target?.closest('.ynab-table-wrapper') as HTMLElement | null;

		if (!scrollContainer) {
			// Cursor is over a non-scrollable part of the popup (header, breakdown panel, buttons, empty area)
			e.preventDefault();
			return;
		}

		const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
		const isScrollable = scrollHeight > clientHeight;

		if (!isScrollable) {
			// Content fits completely without scrollbar; prevent wheel from scrolling background budget table
			e.preventDefault();
			return;
		}

		const isScrollingDown = e.deltaY > 0;
		const isScrollingUp = e.deltaY < 0;
		const isAtTop = scrollTop <= 0.5;
		const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;

		if ((isScrollingDown && isAtBottom) || (isScrollingUp && isAtTop)) {
			// Prevent overscroll chaining to background budget table
			e.preventDefault();
		}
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
		if (isEditingNote && container.scrollLeft !== lastKnownScrollLeft) {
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

		// Handle fluid sliding closed of Category Inspector driven by scroll position (mobile only)
		if (
			isMobileMode &&
			selectedCategoryIds.size > 0 &&
			selectedMonth &&
			lastProgrammaticScrollLeft === -1
		) {
			// Check if we need to initialize sliding closed
			if (!isSlidingClosed) {
				const scrollDiff = currentScroll - lastKnownScrollLeft;
				if (Math.abs(scrollDiff) > 2) {
					isSlidingClosed = true;
					startScrollLeft = lastKnownScrollLeft;
					scrollDirection = scrollDiff > 0 ? 'right' : 'left';
					accumulatedDeltaX = 0;
				}
			}

			if (isSlidingClosed) {
				let targetWidth = maxInspectorWidth;
				if (scrollDirection === 'right') {
					const incrementalDelta = currentScroll - startScrollLeft;
					accumulatedDeltaX = Math.max(
						0,
						Math.min(maxInspectorWidth, accumulatedDeltaX + incrementalDelta)
					);
					targetWidth = maxInspectorWidth - accumulatedDeltaX;
				} else {
					accumulatedDeltaX = Math.max(
						0,
						Math.min(maxInspectorWidth, startScrollLeft - currentScroll)
					);
					targetWidth = maxInspectorWidth - accumulatedDeltaX;
				}

				if (targetWidth <= 0) {
					if (scrollTimeout) clearTimeout(scrollTimeout);
					handleCancelSelection();
					isSlidingClosed = false;
					accumulatedDeltaX = 0;
					lastKnownScrollLeft = currentScroll;
					return;
				}

				if (targetWidth >= maxInspectorWidth) {
					isSlidingClosed = false;
					accumulatedDeltaX = 0;
					animatedInspectorWidth.set(maxInspectorWidth, { duration: 0 });
				} else {
					animatedInspectorWidth.set(targetWidth, { duration: 0 });
				}

				// Debounce timer for snapping when scroll stops
				if (scrollTimeout) clearTimeout(scrollTimeout);
				scrollTimeout = setTimeout(() => {
					if (
						isSlidingClosed &&
						(selectedCategoryIds.size > 0 || selectedGroupId !== null) &&
						selectedMonth
					) {
						const finalWidth = $animatedInspectorWidth;
						if (finalWidth < maxInspectorWidth / 2) {
							animatedInspectorWidth.set(0, { duration: 200 }).then(() => {
								if ($animatedInspectorWidth === 0) {
									handleCancelSelection();
									isSlidingClosed = false;
									accumulatedDeltaX = 0;
								}
							});
						} else {
							animatedInspectorWidth.set(maxInspectorWidth, { duration: 200 }).then(() => {
								isSlidingClosed = false;
								accumulatedDeltaX = 0;
							});
						}
					}
				}, 150);

				lastKnownScrollLeft = currentScroll;
				return;
			}
		}

		// Standard scroll handler (only when not sliding closed)
		const viewportWidth = container.clientWidth;
		const scrollCenter = currentScroll + viewportWidth / 2;
		const startX = categoryColumnWidth;

		let currentX = startX;
		let foundMonth = '';

		for (const mDate of allMonths) {
			const colWidth = $animatedMonthWidth + (inspectorMonth === mDate ? activeInspectorWidth : 0);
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
			setTimeout(() => {
				scrollToMonth(targetMonth, 'auto');
			}, 100);
		}
	});

	// Watch for background syncs that expand the timeline backwards (like historical backfills).
	// When new columns are prepended, the browser's native scrollLeft points to the wrong month.
	// This watcher synchronously shifts scrollLeft and snaps the container back to the user's anchor month.
	let previousFirstMonth = $state<string | null>(null);
	let previousMonthsLength = $state(0);
	$effect(() => {
		if (allMonths.length > 0 && previousFirstMonth && allMonths[0] !== previousFirstMonth) {
			const prependedCount = allMonths.indexOf(previousFirstMonth);
			if (prependedCount > 0 && tableScrollContainer) {
				const shiftPx = prependedCount * $animatedMonthWidth;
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
		previousMonthsLength = allMonths.length;
	});

	// Helper to generate a continuous list of calendar month strings between two dates
	function generateContinuousMonths(startStr: string, endStr: string): string[] {
		const monthsList: string[] = [];
		const [startYStr, startMStr] = startStr.split('-');
		const [endYStr, endMStr] = endStr.split('-');

		let currY = parseInt(startYStr);
		let currM = parseInt(startMStr);
		const endY = parseInt(endYStr);
		const endM = parseInt(endMStr);

		const hasDay = startStr.split('-').length >= 3;

		while (currY < endY || (currY === endY && currM <= endM)) {
			const monthPart = String(currM).padStart(2, '0');
			const monthStr = hasDay ? `${currY}-${monthPart}-01` : `${currY}-${monthPart}`;
			monthsList.push(monthStr);

			currM++;
			if (currM > 12) {
				currM = 1;
				currY++;
			}
		}
		return monthsList;
	}

	// 3. Derived Grid Data Structure (flattens category groups & rows)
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

		const mappedVisible = visibleGroupsList
			.map((g) => {
				const groupCats = filteredCats.filter(
					(c) => c.group_id === g.group_id && !c.hidden && !c.deleted
				);

				const rows = groupCats.map((c) => {
					const rowBudgets: Record<string, MonthlyBudget> = {};

					for (const m of allMonths) {
						const found = budgetLookupMap.get(`${c.category_id}_${m}`);
						rowBudgets[m] = found || {
							category_id: c.category_id,
							month: m,
							budgeted: 0,
							activity: 0,
							balance: 0
						};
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

				for (const m of allMonths) {
					const found = budgetLookupMap.get(`${c.category_id}_${m}`);
					rowBudgets[m] = found || {
						category_id: c.category_id,
						month: m,
						budgeted: 0,
						activity: 0,
						balance: 0
					};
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

		for (const m of visibleMonths) {
			let budgeted = 0;
			let activity = 0;
			let available = 0;
			let rawAvailableTotal = 0;

			for (const c of categories) {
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

			let schedMonthSum = 0;
			if (settingsService.enableScheduledInActivity) {
				for (const tx of budgetRepository.scheduledTransactions) {
					if (!tx.category_id || !tx.date || tx.deleted || (tx as any).is_deleted) continue;
					const month = tx.date.slice(0, 7) + '-01';
					if (month === m) {
						schedMonthSum += tx.amount;
					}
				}
			}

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

		const currentMonthIdx = allMonths.indexOf(currentMonthStr);

		// Pre-compute scheduled inflow per month in a single O(k) pass, where k = scheduled
		// transactions. Previously getScheduledInflowForMonth() was called once per month in
		// each of the two loops below, running the full .filter().reduce() every time.
		const scheduledInflowByMonth = new Map<string, number>();
		if (settingsService.enableScheduledInActivity && incomeCategoryIds.length > 0) {
			for (const tx of budgetRepository.scheduledTransactions) {
				if (!tx.category_id || !tx.date || tx.deleted || (tx as any).is_deleted) continue;
				if (!incomeCategoryIds.includes(tx.category_id)) continue;
				const yearMonth = tx.date.slice(0, 7);
				// If YNAB has populated upcoming_instances, use it to determine whether
				// this specific occurrence has already been cleared. Cleared occurrences
				// are removed from upcoming_instances by YNAB, so if this month's date
				// doesn't appear there the transaction was already counted in
				// meta.immediate_income and we must not add it again.
				if (tx.upcoming_instances && tx.upcoming_instances.length > 0) {
					const stillUpcoming = tx.upcoming_instances.some((d: string) => d.startsWith(yearMonth));
					if (!stillUpcoming) continue;
				}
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

			// total: Adjusted Total RTA (base RTA - assigned in future)
			// Future budgeting can only reduce positive baseRTA to 0, not drive it negative.
			let total = baseRTA < 0 ? baseRTA : Math.max(0, baseRTA - assignedFuture);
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

		// console.log('--- RTA DEBUG ---');
		// console.log('currentMonthIdx:', currentMonthIdx, 'currentMonthStr:', currentMonthStr);
		// console.log('availableToBudgetMap:', availableToBudgetMap);
		// console.log('breakdowns:', breakdowns);

		return breakdowns;
	});

	$effect(() => {
		if (typeof window !== 'undefined') {
			(window as any).rtaBreakdowns = rtaBreakdowns;
			(window as any).currentMonthStr = currentMonthStr;
			(window as any).db = db;
		}
	});

	function getTimestamp(): string {
		const d = new Date();
		return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
	}

	$effect(() => {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Svelte] uncategorizedTransactions updated:`,
			uncategorizedTransactions.length,
			uncategorizedTransactions
		);
		console.log(
			`[${getTimestamp()}] [Advanced Plan Svelte] showUncategorizedRow is:`,
			showUncategorizedRow
		);
	});

	// Sync active month from native YNAB URL when Multi-Month view is activated
	$effect(() => {
		const handleExtMessage = async (e: CustomEvent) => {
			const { type, payload } = e.detail || {};
			if (type === 'ACTIVATED') {
				// console.log('[Advanced Plan] View activated event received. Checking YNAB URL for active month...');
				const targetMonthStr = getInitialMonthFromUrl();
				if (targetMonthStr && allMonths.includes(targetMonthStr)) {
					// console.log(`[Advanced Plan] Auto-aligning advanced plan view to native YNAB active month: ${targetMonthStr}`);
					anchorMonthStr = targetMonthStr;
					scrollToMonth(targetMonthStr, 'auto');
				}
			} else if (type === 'INITIAL_USER_DATA') {
				const { budget_version, user_budget } = payload || {};
				if (budget_version && user_budget) {
					// 1. Store currency and date formats
					if (budget_version.currency_format) {
						localStorage.setItem(
							'ynab_currency_format',
							typeof budget_version.currency_format === 'string'
								? budget_version.currency_format
								: JSON.stringify(budget_version.currency_format)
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
					if (incomingBudgetId && emberSync.activeBudgetId !== incomingBudgetId) {
						console.warn(
							`[Advanced Plan] Budget switch detected in getInitialUserData: ${emberSync.activeBudgetId} -> ${incomingBudgetId}. Switching active budget partition...`
						);
						emberSync.activeBudgetId = incomingBudgetId;
						budgetRepository.clearInMemoryState();
						await budgetRepository.refreshAllFromDB();
					} else if (!emberSync.activeBudgetId && incomingBudgetId) {
						emberSync.activeBudgetId = incomingBudgetId;
					}
				}
			} else if (type === 'BUDGET_SWITCH_STARTING') {
				const { budgetId } = payload || {};
				if (budgetId && emberSync.activeBudgetId !== budgetId) {
					console.warn(
						`[Advanced Plan] BUDGET_SWITCH_STARTING in +page.svelte: switching to ${budgetId}`
					);
					emberSync.activeBudgetId = budgetId;
					budgetRepository.clearInMemoryState();
					await budgetRepository.refreshAllFromDB();
				}
			}
		};
		if (typeof window !== 'undefined') {
			window.addEventListener('YNAB_EXT_MESSAGE', handleExtMessage as unknown as EventListener);
		}
		return () => {
			if (typeof window !== 'undefined') {
				window.removeEventListener(
					'YNAB_EXT_MESSAGE',
					handleExtMessage as unknown as EventListener
				);
			}
		};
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
						const newMonthParam = anchorMonthStr.replace(/-/g, '').slice(0, 6);
						const targetHref = `/${budgetId}/budget/${newMonthParam}`;
						if (planLink.getAttribute('href') !== targetHref) {
							planLink.setAttribute('href', targetHref);
							// console.log(`[Advanced Plan] Updated native Plan link href to match Multi-Month anchor month: ${targetHref}`);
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
	});

	function toggleRtaPopup(monthStr: string, event: MouseEvent | KeyboardEvent | Event) {
		event.stopPropagation();
		if (activeRtaPopupMonth === monthStr) {
			activeRtaPopupMonth = null;
		} else {
			activeRtaPopupMonth = monthStr;
			rtaPopupShowTransactions = false;
			rtaPopupTransactions = [];
		}
	}

	async function loadRtaInflowTransactions(monthStr: string) {
		rtaPopupLoading = true;
		rtaPopupShowTransactions = true;
		rtaPopupTransactions = [];

		const yearMonth = monthStr.slice(0, 7);

		if (incomeCategoryIds.length === 0) {
			rtaPopupTransactions = [];
			rtaPopupLoading = false;
			return;
		}

		try {
			const scheduledTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.id).filter(Boolean)
			);
			const scheduledParentTxIds = new Set(
				budgetRepository.scheduledTransactions
					.map((tx) => tx.transaction_id || (tx as any).parentTransactionId)
					.filter(Boolean)
			);

			// Query regular transactions
			const regularTxs = await db.transactions
				.where('category_id')
				.anyOf(incomeCategoryIds)
				.filter(
					(t) =>
						!t.deleted &&
						!t.is_pending &&
						t.source !== 'matched_pending' &&
						t.source !== 'matched_import' && // Skip shadow half of matched pairs
						!scheduledTxIds.has(t.id) &&
						!scheduledParentTxIds.has(t.id) &&
						t.date.startsWith(yearMonth)
				)
				.toArray();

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

			// Query subtransactions
			const subTxs = await db.subtransactions
				.where('category_id')
				.anyOf(incomeCategoryIds)
				.filter(
					(st) =>
						!st.deleted && !scheduledTxIds.has(st.id) && !scheduledTxIds.has(st.transaction_id)
				)
				.toArray();

			let matchedSubTxs: Array<{
				id?: string;
				accountId?: string | null;
				accountName?: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (subTxs.length > 0) {
				const parentIds = [...new Set(subTxs.map((st) => st.transaction_id))];
				const parents = await db.transactions.bulkGet(parentIds);
				const parentMap = new Map(
					parents.filter((p): p is Transaction => p !== undefined).map((p) => [p.id, p])
				);

				matchedSubTxs = subTxs
					.map((st) => {
						const parent = parentMap.get(st.transaction_id);
						if (
							!parent ||
							!parent.date.startsWith(yearMonth) ||
							parent.is_pending ||
							parent.source === 'matched_pending' ||
							parent.deleted ||
							scheduledTxIds.has(parent.id) ||
							scheduledParentTxIds.has(parent.id)
						)
							return null;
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
				accountId?: string | null;
				accountName?: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (settingsService.enableScheduledInActivity) {
				const matches = budgetRepository.scheduledTransactions.filter(
					(tx) =>
						!tx.deleted &&
						incomeCategoryIds.includes(tx.category_id) &&
						tx.date.startsWith(yearMonth)
				);

				mappedSchedTxs = matches.map((t) => {
					const accountName = t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account';
					return {
						id: t.id,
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
				if (tx.id) {
					if (seenRtaIds.has(tx.id)) continue;
					seenRtaIds.add(tx.id);
				}
				combinedRta.push(tx);
			}
			combinedRta.sort((a, b) => b.date.localeCompare(a.date));
			rtaPopupTransactions = combinedRta;
		} catch (err) {
			console.warn('[Advanced Plan] Failed to load RTA inflow transactions:', err);
		} finally {
			rtaPopupLoading = false;
		}
	}

	function handleRtaTransactionClick(tx: {
		id?: string;
		accountId?: string | null;
		accountName?: string;
		date: string;
		payee: string;
		memo: string;
		amount: number;
		isScheduled?: boolean;
	}) {
		activeRtaPopupMonth = null;
		onTransactionClick(tx);
	}

	// 5.2 Derive target status details for a single selected category
	let selectedTargetStatus = $derived.by(() => {
		if (inspectorCategoryIds.size !== 1 || !inspectorMonth) return null;

		const selId = Array.from(inspectorCategoryIds)[0];
		const category = categories.find((c) => c.category_id === selId);
		if (!category) return null;

		const {
			goal_type,
			goal_target,
			goal_creation_month,
			goal_created_on,
			goal_target_month,
			goal_needs_whole_amount,
			goal_cadence,
			goal_cadence_frequency,
			goal_day
		} = category;

		const targetVal =
			typeof goal_target === 'number' && !isNaN(goal_target)
				? goal_target
				: typeof goal_target === 'string'
					? parseFloat(goal_target) || 0
					: null;

		// Find current month budget stats reactively
		const budgetForMonth = budgetLookupMap.get(`${selId}_${inspectorMonth}`);
		const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
		const activity = budgetForMonth ? safeNum(budgetForMonth.activity) : 0;
		const balance = budgetForMonth ? safeNum(budgetForMonth.balance) : 0;

		// Find previous month budget stats reactively
		const prevMonth = getPreviousMonthStr(inspectorMonth);
		const prevBudget = budgetLookupMap.get(`${selId}_${prevMonth}`);
		const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;

		const hasTarget = !!(goal_type && targetVal !== null && targetVal !== undefined);
		const appliesThisMonth =
			hasTarget &&
			(!goal_creation_month ||
				typeof goal_creation_month !== 'string' ||
				inspectorMonth.localeCompare(goal_creation_month) >= 0);

		let activeTargetMonthStr = goal_target_month;
		let isDateBased = false;
		let isFullyFunded = false;

		if (
			goal_cadence !== null &&
			goal_cadence !== undefined &&
			goal_cadence > 0 &&
			goal_target_month &&
			typeof goal_target_month === 'string'
		) {
			const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
			const [selY, selM] = inspectorMonth.split('-').map(Number);
			const [tgtY, tgtM] = goal_target_month.split('-').map(Number);
			if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
				let recurY = tgtY;
				let recurM = tgtM;
				while ((recurY - selY) * 12 + (recurM - selM) < 0) {
					recurM += cadenceMonths;
					while (recurM > 12) {
						recurM -= 12;
						recurY += 1;
					}
				}
				activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, '0')}-01`;
			}
		}

		let required = 0;
		if (appliesThisMonth && targetVal !== null && targetVal !== undefined) {
			if (activeTargetMonthStr && typeof activeTargetMonthStr === 'string') {
				const [selY, selM] = inspectorMonth.split('-').map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;

					if (goal_type === 'NEED') {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) {
							if (cycleStartMonth === inspectorMonth) {
								cycleStartingRollover = Math.max(0, balance - assigned - activity);
							} else {
								const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
								const prevCycleBudget = budgetLookupMap.get(`${selId}_${prevCycleMonth}`);
								cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
							}
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(inspectorMonth) < 0) {
							const loopBudget = budgetLookupMap.get(`${selId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
						isFullyFunded =
							Math.round((fundedSoFar + assigned) * 100) >= Math.round(targetVal * 100);
					} else {
						const currentRollover =
							diffMonths === 1 ? Math.max(0, balance - assigned - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
						isFullyFunded =
							Math.round((currentRollover + activity + assigned) * 100) >=
							Math.round(targetVal * 100);
					}
				}
			}

			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - assigned - activity);
				switch (goal_type) {
					case 'MF':
						required = targetVal;
						break;
					case 'NEED':
						if (goal_needs_whole_amount) {
							required = targetVal;
						} else {
							required = Math.max(0, targetVal - currentRollover);
						}
						break;
					case 'TB':
					case 'TBD':
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
				}
				required = parseFloat(required.toFixed(2));
				isFullyFunded = Math.round(assigned * 100) >= Math.round(required * 100);
			}
		}

		// For balance-based goals (TB, TBD, and any date-based NEED goal), isMet means the
		// full target balance has been reached. For monthly goals (MF, NEED-whole without
		// date), isMet means this month's required assignment is covered.
		// isOnTrack signals the monthly requirement is met even if the overall goal balance
		// isn't fully accumulated yet.
		const isRefillGoal =
			goal_type === 'NEED' && goal_needs_whole_amount === false && goal_needs_whole_amount !== null;
		const isDateBasedNeed = goal_type === 'NEED' && isDateBased;
		const isBalanceGoal =
			goal_type === 'TB' || goal_type === 'TBD' || isRefillGoal || isDateBasedNeed;
		const isMet = appliesThisMonth
			? isBalanceGoal
				? Math.round(balance * 100) >= Math.round((targetVal ?? 0) * 100)
				: Math.round(assigned * 100) >= Math.round(required * 100)
			: false;
		// Prefer native goal_under_funded for isOnTrack — YNAB's engine handles
		// yearly/custom-cadence on-track calculations correctly; our manual
		// monthly-slice math diverges (e.g. accumulated savings ahead of schedule).
		const nativeUnderFunded = budgetForMonth?.goal_under_funded ?? null;
		const isOnTrack = appliesThisMonth
			? nativeUnderFunded !== null
				? nativeUnderFunded <= 0.005 || Math.round(assigned * 100) >= Math.round(required * 100)
				: Math.round(assigned * 100) >= Math.round(required * 100)
			: false;
		const needsMore = appliesThisMonth
			? isBalanceGoal
				? Math.max(0, parseFloat(((targetVal ?? 0) - balance).toFixed(2)))
				: Math.max(0, parseFloat((required - assigned).toFixed(2)))
			: 0;
		const monthlyNeedsMore = appliesThisMonth
			? Math.max(0, parseFloat((required - assigned).toFixed(2)))
			: 0;

		// Percent reflects how much of the goal is covered by current available funds.
		// For balance-based goals (TB, TBD, NEED-refill), use balance vs. target so that
		// rollover funding is counted. For whole-amount goals (MF, NEED-whole), use
		// assigned vs. required since the full amount must be assigned fresh each cycle.
		// Prefer the native YNAB goal_percentage_complete when available — it's the same
		// value the cell tooltip uses, so this keeps both displays consistent.
		// isWholeAmountGoal = the full target amount must be assigned fresh each cycle
		// (MF, or NEED-whole-amount WITHOUT a date). Date-based NEED goals (yearly
		// "Set Aside") accumulate savings over time, so they use balance/target.
		const isWholeAmountGoal =
			goal_type === 'MF' ||
			(goal_type === 'NEED' && goal_needs_whole_amount === true && !isDateBased);
		const percentNumerator = isWholeAmountGoal ? assigned : balance;
		const percentDenominator =
			(isWholeAmountGoal ? required : (targetVal ?? 0) > 0 ? targetVal : required) ?? 0;
		const calculatedPercent =
			appliesThisMonth && percentDenominator > 0
				? Math.min(100, Math.round((percentNumerator / percentDenominator) * 100))
				: isMet
					? 100
					: 0;

		// Use native YNAB percentage if available; it matches goal_percentage_complete
		// used by the cell tooltip. Fall back to our calculation when absent.
		const nativePercent = budgetForMonth?.goal_percentage_complete ?? null;
		const percent =
			nativePercent !== null && nativePercent > 0
				? Math.min(100, Math.round(nativePercent))
				: isMet && (nativePercent === null || nativePercent === 0)
					? 100
					: calculatedPercent;

		return {
			category,
			hasTarget,
			appliesThisMonth,
			goal_type,
			goal_target: targetVal,
			goal_creation_month,
			goal_created_on: goal_created_on || goal_creation_month || null,
			goal_target_month: activeTargetMonthStr,
			raw_goal_target_month: goal_target_month,
			goal_needs_whole_amount,
			goal_cadence,
			goal_cadence_frequency,
			goal_day: goal_day ?? null,
			assigned,
			activity,
			balance,
			prevBalance,
			required,
			isMet,
			isOnTrack,
			isBalanceGoal,
			needsMore,
			monthlyNeedsMore,
			percent,
			isFullyFunded,
			isDateBased,
			isFutureGoal: isDateBased && inspectorMonth.localeCompare(activeTargetMonthStr || '') < 0,
			goal_snoozed_at: budgetForMonth?.goal_snoozed_at || null
		};
	}); // saveTargetSettings was removed since targets are read-only to match YNAB API capabilities

	// 6. Action Handlers
	function handleResetMockData() {
		hasAutoAligned = false;
		const mockResponse = generateMockYnabResponse();
		syncManager.resetToMockData(mockResponse);
	}

	// Group Budgeting Helpers & Event Handlers
	function isGroupBudgeted(groupId: string, month: string): boolean {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return false;

		return groupCats.some((cat) => {
			const parsed = parseCategoryNote(cat.note);
			const status = getGroupBudgetStatus(parsed.settings, month);
			return status.active;
		});
	}

	function getGroupBudgetAmount(groupId: string, month: string): number | null {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return null;

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			const status = getGroupBudgetStatus(parsed.settings, month);
			if (status.active) {
				return status.amount;
			}
		}
		return null;
	}

	async function enableGroupBudget(
		groupId: string,
		month: string,
		initialAmount: number,
		groupName: string
	) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		// 1. Capture old states
		const updates: HistorySubUpdate[] = [];
		for (const cat of groupCats) {
			const oldBudget = budgetLookupMap.get(`${cat.category_id}_${month}`)?.budgeted || 0;

			updates.push({
				category_id: cat.category_id,
				month: 'note',
				oldNote: cat.note,
				categoryName: cat.name
			});

			updates.push({
				category_id: cat.category_id,
				month: month,
				oldBudgeted: oldBudget,
				categoryName: cat.name
			});
		}

		await applyGroupBudgetAndDistribute(groupId, month, initialAmount, groupName);

		// 2. Capture new states and push history action
		for (const update of updates) {
			if (update.month === 'note') {
				const latestCat = await db.categories.get(update.category_id);
				update.newNote = latestCat?.note;
			} else {
				const newBudget = budgetLookupMap.get(`${update.category_id}_${month}`)?.budgeted || 0;
				update.newBudgeted = newBudget;
			}
		}

		historyManager.pushAction({
			description: `Activate group-level budgeting for "${groupName}" in ${formatMonthHeader(month)}: $${initialAmount.toFixed(2)}`,
			updates
		});
	}

	async function disableGroupBudget(groupId: string, month: string, groupName: string) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		// 1. Capture old states
		const updates: HistorySubUpdate[] = [];
		for (const cat of groupCats) {
			const oldBudget = budgetLookupMap.get(`${cat.category_id}_${month}`)?.budgeted || 0;

			updates.push({
				category_id: cat.category_id,
				month: 'note',
				oldNote: cat.note,
				categoryName: cat.name
			});

			updates.push({
				category_id: cat.category_id,
				month: month,
				oldBudgeted: oldBudget,
				categoryName: cat.name
			});
		}

		syncManager.addLog(
			`Deactivating group-level budgeting for group "${groupName}" in ${formatMonthHeader(month)}...`,
			'info'
		);

		const searchMonth = month.slice(0, 7); // YYYY-MM

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);

			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({ type: 'disabled', month: searchMonth });

			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings);
			await syncManager.updateNote(cat.category_id, combinedNote || null, cat.name);
		}

		syncManager.addLog(
			`Group-level budgeting deactivated for "${groupName}" in ${formatMonthHeader(month)}.`,
			'success'
		);

		await syncManager.redistributeAllActiveGroupBudgets();

		// 2. Capture new states and push history action
		for (const update of updates) {
			if (update.month === 'note') {
				const latestCat = await db.categories.get(update.category_id);
				update.newNote = latestCat?.note;
			} else {
				const newBudget = budgetLookupMap.get(`${update.category_id}_${month}`)?.budgeted || 0;
				update.newBudgeted = newBudget;
			}
		}

		historyManager.pushAction({
			description: `Deactivate group-level budgeting for "${groupName}" in ${formatMonthHeader(month)}`,
			updates
		});
	}

	async function applyGroupBudgetAndDistribute(
		groupId: string,
		month: string,
		totalGroupBudget: number,
		groupName: string
	) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		// Fetch current assignments, balances, and average spendings
		const oldAssignments: number[] = [];
		const balances: number[] = [];
		const averageSpendings: number[] = [];

		for (const cat of groupCats) {
			const budget = budgetLookupMap.get(`${cat.category_id}_${month}`);
			oldAssignments.push(budget ? budget.budgeted : 0);
			balances.push(budget ? budget.balance : 0);

			const avg = await syncManager.getAverageSpending(cat.category_id, month);
			averageSpendings.push(avg);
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

		const searchMonth = month.slice(0, 7); // YYYY-MM
		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);

			parsed.settings.events = parsed.settings.events.filter((e) => e.month !== searchMonth);
			parsed.settings.events.push({ type: 'active', month: searchMonth, amount: totalGroupBudget });

			const combinedNote = formatCategoryNote(parsed.userNote, parsed.settings);
			await syncManager.updateNote(cat.category_id, combinedNote || null, cat.name);
		}

		for (let i = 0; i < groupCats.length; i++) {
			const cat = groupCats[i];
			const newBudgeted = assignments[i];
			const oldBudget = budgetLookupMap.get(`${cat.category_id}_${month}`);
			const oldBudgeted = oldBudget ? oldBudget.budgeted : 0;

			if (Math.abs(newBudgeted - oldBudgeted) > 0.001) {
				await syncManager.updateBudget(cat.category_id, month, newBudgeted, cat.name);
			}
		}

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
		const input = event.currentTarget as HTMLInputElement;
		const valStr = input.value.trim();

		const calculated = evaluateMathExpression(valStr);
		if (calculated !== null && !isNaN(calculated)) {
			input.value = calculated.toFixed(2);
		} else if (/[\+\-\*\/]/.test(valStr) || (calculated !== null && isNaN(calculated))) {
			input.value = oldValue.toFixed(2);
		}

		const newValue = parseFloat(input.value.replace(/,/g, ''));

		if (isNaN(newValue)) {
			input.value = oldValue.toFixed(2);
			return;
		}

		if (Math.abs(newValue - oldValue) > 0.001) {
			const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
			const updates: HistorySubUpdate[] = [];
			for (const cat of groupCats) {
				const oldBudget = budgetLookupMap.get(`${cat.category_id}_${month}`)?.budgeted || 0;

				updates.push({
					category_id: cat.category_id,
					month: 'note',
					oldNote: cat.note,
					categoryName: cat.name
				});

				updates.push({
					category_id: cat.category_id,
					month: month,
					oldBudgeted: oldBudget,
					categoryName: cat.name
				});
			}

			await applyGroupBudgetAndDistribute(groupId, month, newValue, groupName);

			for (const update of updates) {
				if (update.month === 'note') {
					const latestCat = await db.categories.get(update.category_id);
					update.newNote = latestCat?.note;
				} else {
					const newBudget = budgetLookupMap.get(`${update.category_id}_${month}`)?.budgeted || 0;
					update.newBudgeted = newBudget;
				}
			}

			historyManager.pushAction({
				description: `Update group budget for "${groupName}" in ${formatMonthHeader(month)}: $${oldValue.toFixed(2)} → $${newValue.toFixed(2)}`,
				updates
			});
		}
	}

	function handleGroupBudgetKeyDown(
		event: KeyboardEvent,
		groupId: string,
		month: string,
		oldValue: number,
		groupName: string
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
		isInspectorLoading = true;
		activeEditingCell = { categoryId, month };
		const targetInput = e.currentTarget as HTMLInputElement;
		const rawVal = targetInput.value.replace(/[^0-9.+\-*/() ]/g, '');
		currentExpression = rawVal;
		targetInput.value = rawVal;
		if (selectedMonth !== month) {
			isTransitioningView = true;
		}
		selectedMonth = month;
		selectedCategoryIds = new Set([categoryId]);
		selectedGroupId = null;
		// console.log('handleCellFocus assign selection:', { categoryId, month, selectedMonth, selectedCategoryIds: Array.from(selectedCategoryIds), hasCat: selectedCategoryIds.has(categoryId) });
		anchorMonthStr = month;
		targetInput.select();
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		setTimeout(() => {
			if (selectedCategoryIds.size > 0 && selectedMonth === month) {
				scrollToMonth(month, 'smooth');
			}
		}, 50);
	}

	function handleCellInput(val: string) {
		currentExpression = val.replace(/[^0-9.+\-*/() ]/g, '');
	}

	async function handleCellBlur(
		event: FocusEvent,
		categoryId: string,
		month: string,
		oldValue: number,
		categoryName: string
	) {
		const input = event.currentTarget as HTMLInputElement;
		activeEditingCell = null;
		const valStr = input.value.replace(/[^0-9.+\-*/() ]/g, '').trim();

		const calculated = evaluateMathExpression(valStr);
		if (calculated !== null && !isNaN(calculated)) {
			input.value = calculated.toFixed(2);
		} else if (/[\+\-\*\/]/.test(valStr) || (calculated !== null && isNaN(calculated))) {
			// Revert on incomplete formulas, invalid characters, or math errors like division by zero
			input.value = oldValue.toFixed(2);
		}

		const newValue = parseFloat(input.value.replace(/,/g, ''));

		if (isNaN(newValue)) {
			input.value = oldValue.toFixed(2);
			activeEditingCell = null;
			return;
		}

		activeEditingCell = null;

		if (Math.abs(newValue - oldValue) > 0.001) {
			historyManager.pushAction({
				description: `Update "${categoryName}" budget for ${formatMonthHeader(month)}: $${oldValue.toFixed(2)} → $${newValue.toFixed(2)}`,
				updates: [
					{
						category_id: categoryId,
						month: month,
						oldBudgeted: oldValue,
						newBudgeted: newValue,
						categoryName: categoryName
					}
				]
			});
			await syncManager.updateBudget(categoryId, month, newValue, categoryName);
		}
	}

	function handleCellKeyDown(
		event: KeyboardEvent,
		categoryId: string,
		month: string,
		oldValue: number,
		categoryName: string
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
			if (idx !== -1) {
				const delta = event.shiftKey ? -1 : 1;
				let nextIdx = idx + delta;
				if (nextIdx < 0) {
					nextIdx = visibleCategoryIds.length - 1;
				} else if (nextIdx >= visibleCategoryIds.length) {
					nextIdx = 0;
				}
				const nextCatId = visibleCategoryIds[nextIdx];

				const selector = `input[data-category-id="${nextCatId}"][data-month="${month}"]`;
				const nextInput = document.querySelector(selector) as HTMLInputElement | null;
				if (nextInput) {
					nextInput.focus();
					tick().then(() => {
						nextInput.select();
					});
				}
			}
		} else if (['+', '-', '*', '/'].includes(event.key)) {
			const opKey = event.key;
			event.preventDefault();
			const currentVal = input.value;

			// Case A: Trailing operator exists - replace it to switch operator easily
			if (/[\+\-\*\/]\s*$/.test(currentVal)) {
				input.value = currentVal.replace(/[\+\-\*\/]\s*$/, opKey + ' ');
			}
			// Case B: An active math expression exists - evaluate instantly and setup for next operation
			else if (/[\d\)]\s*[\+\-\*\/]\s*[\d\(]/.test(currentVal)) {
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

	function getGroupNoteSyncStatus(groupId: string): 'pending' | 'syncing' | 'failed' | null {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return null;

		let hasSyncing = false;
		let hasPending = false;
		let hasFailed = false;

		for (const cat of groupCats) {
			const status = syncQueueLookupMap.get(`${cat.category_id}_note`);
			if (status === 'syncing') hasSyncing = true;
			else if (status === 'pending') hasPending = true;
			else if (status === 'failed') hasFailed = true;
		}

		if (hasSyncing) return 'syncing';
		if (hasPending) return 'pending';
		if (hasFailed) return 'failed';
		return null;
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

	function getSyncStatusStyles(status: string | null) {
		switch (status) {
			case 'pending':
				return 'border-amber-500/30 hover:border-amber-500/60 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 bg-slate-950 hover:bg-slate-950 group-hover:bg-slate-950 focus:bg-slate-950 text-slate-200';
			case 'syncing':
				return 'border-sky-500/30 hover:border-sky-500/60 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 bg-slate-950 hover:bg-slate-950 group-hover:bg-slate-950 focus:bg-slate-950 text-slate-200';
			case 'failed':
				return 'border-rose-500/30 hover:border-rose-500/60 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15 bg-slate-950 hover:bg-slate-950 group-hover:bg-slate-950 focus:bg-slate-950 text-rose-350';
			default:
				return 'border-slate-800 hover:border-slate-600 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 bg-slate-950 hover:bg-slate-950 group-hover:bg-slate-950 focus:bg-slate-950 text-slate-200 group-hover:border-slate-700';
		}
	}

	// Helper to dynamically format log messages to clean natural language elements
	function formatLogMessage(msg: string): string {
		let html = msg;
		// Bold double quoted parts
		html = html.replace(/"([^"]+)"/g, '<strong class="text-slate-100 font-semibold">$1</strong>');
		// Format specific dates like 2026-05
		html = html.replace(/\b(\d{4}-\d{2})\b/g, (match) => {
			return `<span class="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10.5px] font-semibold text-slate-300 font-sans select-none border border-slate-850/50">${formatMonthHeader(match)}</span>`;
		});
		// Highlight money values
		html = html.replace(
			/\$(\d+(?:\.\d{2})?)/g,
			'<strong class="text-indigo-400 font-mono font-bold">$$$1</strong>'
		);
		// Highlight arrows
		html = html.replace(/→/g, '<span class="text-slate-500 font-bold mx-1">→</span>');
		return html;
	}

	function handleEditTargetInYnab(categoryId: string) {
		const budgetId = emberSync.activeBudgetId || 'mock-ynab-budget-id';
		const monthParam = (inspectorMonth || currentMonthStr).replace(/-/g, '').slice(0, 6);
		const ynabUrl = `https://app.ynab.com/${budgetId}/budget/${monthParam}`;

		if (window.opener) {
			try {
				// Send postMessage directly. The Chrome extension background worker will activate and focus the tab/window.
				window.opener.postMessage(
					{
						type: 'YNAB_NAVIGATE_BUDGET',
						budgetId,
						month: monthParam,
						categoryId
					},
					'https://app.ynab.com'
				);

				syncManager.addLog(
					`Sent target edit request to YNAB parent tab for category "${selectedCategoryName}" (${monthParam}).`,
					'success'
				);
				return;
			} catch (e) {
				console.warn('Failed to postMessage to opener:', e);
			}
		}

		window.open(ynabUrl, '_blank');
		syncManager.addLog(
			`Opened YNAB budget page in a new window for category "${selectedCategoryName}".`,
			'info'
		);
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
	let selectedActivityVal = $state(0);
	let modalTransactions = $state<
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

		let top = 0;
		let arrowPosition: 'top' | 'bottom' = 'top';

		if (placeBelow) {
			top = targetRect.bottom + spacing;
			arrowPosition = 'top';
		} else {
			top = targetRect.top - modalHeight - spacing;
			arrowPosition = 'bottom';
		}

		return { top, left, arrowLeft, arrowPosition };
	});

	async function openTransactionModal(
		id: string,
		name: string,
		monthStr: string,
		activityVal: number,
		isGroup: boolean = false,
		targetElement?: HTMLElement,
		includeScheduled: boolean = false
	) {
		activeRtaPopupMonth = null;
		if (emberSync.initPromise) {
			await emberSync.initPromise;
		}
		targetRect = targetElement ? targetElement.getBoundingClientRect() : null;
		activeTargetElement = targetElement || null;
		selectedCategoryName = name;
		selectedTxMonth = monthStr;
		selectedActivityVal = activityVal;
		showTxModal = true;

		const absVal = Math.abs(activityVal);

		isLoadingTransactions = true;
		modalTransactions = [];

		const yearMonth = monthStr.slice(0, 7);

		if (id === 'uncategorized') {
			try {
				const curBudgetId = emberSync.activeBudgetId;
				const subtxs = curBudgetId
					? await db.subtransactions.where('budget_id').equals(curBudgetId).toArray()
					: await db.subtransactions.toArray();
				const splitParentIds = new Set(subtxs.map((st) => st.transaction_id));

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

				const matchedIdsToFetch = txsInMonth
					.map((t) => t.matched_transaction_id)
					.filter((id): id is string => Boolean(id));
				const fetchedMatched =
					matchedIdsToFetch.length > 0 ? await db.transactions.bulkGet(matchedIdsToFetch) : [];
				const matchedTxsMap = new Map<string, any>(
					fetchedMatched.filter(Boolean).map((t: any) => [t.id, t])
				);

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
								splitParentIds.has(matchedTx.id) ||
								(matchedTx.id.includes('_') && splitParentIds.has(matchedTx.id.split('_')[0])))
						) {
							return false;
						}
					}

					return true;
				});

				const uncatSubtxs = subtxs.filter((st) => !st.deleted && !st.category_id);
				const parentIds = [...new Set(uncatSubtxs.map((st) => st.transaction_id))];
				const parentsRaw = await db.transactions.bulkGet(parentIds);
				const parents = parentsRaw.filter((p): p is any => p !== undefined);
				const parentMap = new Map(parents.map((p) => [p.id, p]));

				const matchedSubTxs = uncatSubtxs
					.map((st) => {
						const parent = parentMap.get(st.transaction_id);
						if (
							!parent ||
							!parent.date.startsWith(yearMonth) ||
							parent.deleted ||
							parent.is_pending ||
							parent.source === 'matched_pending'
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
					.filter((item): item is any => item !== null);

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

				modalTransactions = results;
			} catch (err) {
				console.warn('[Advanced Plan] IndexedDB uncategorized transaction query failed:', err);
			}

			if (modalTransactions.length === 0 && !budgetRepository.isEmberSyncMode) {
				generateSimulatedTransactions(id, name, monthStr, activityVal, false);
			}
			isLoadingTransactions = false;
			return;
		}

		let targetCategories: Category[] = [];
		if (isGroup) {
			targetCategories = getGroupCategories(id);
		} else {
			targetCategories = categories.filter((c) => c.category_id === id);
		}
		const categoryIds = targetCategories.map((c) => c.category_id);

		try {
			const scheduledTxIds = new Set(
				budgetRepository.scheduledTransactions.map((tx) => tx.id).filter(Boolean)
			);
			const scheduledParentTxIds = new Set(
				budgetRepository.scheduledTransactions
					.map((tx) => tx.transaction_id || (tx as any).parentTransactionId)
					.filter(Boolean)
			);

			// A. Query regular transactions from Dexie
			const regularTxs = await db.transactions
				.where('category_id')
				.anyOf(categoryIds)
				.filter(
					(t) =>
						!t.deleted &&
						!t.is_pending &&
						t.source !== 'matched_pending' &&
						t.source !== 'matched_import' && // Skip shadow half of matched pairs
						!scheduledTxIds.has(t.id) &&
						!scheduledParentTxIds.has(t.id) &&
						t.date.startsWith(yearMonth)
				)
				.toArray();

			// Deduplicate matched transaction pairs
			const matchedImportIds = new Set<string>(
				regularTxs
					.filter((t) => t.matched_transaction_id)
					.map((t) => t.matched_transaction_id as string)
			);
			const dedupedRegularTxs = regularTxs.filter((t) => !matchedImportIds.has(t.id));

			// B. Query subtransactions from Dexie
			const subTxs = await db.subtransactions
				.where('category_id')
				.anyOf(categoryIds)
				.filter(
					(st) =>
						!st.deleted && !scheduledTxIds.has(st.id) && !scheduledTxIds.has(st.transaction_id)
				)
				.toArray();

			let matchedSubTxs: Array<{
				id: string;
				accountId: string | null | undefined;
				accountName: string;
				date: string;
				payee: string;
				memo: string;
				amount: number;
				isScheduled?: boolean;
			}> = [];
			if (subTxs.length > 0) {
				const parentIds = [...new Set(subTxs.map((st) => st.transaction_id))];
				const parentsRaw = await db.transactions.bulkGet(parentIds);
				const parents = parentsRaw.filter((p): p is any => p !== undefined);
				const parentMap = new Map(parents.map((p) => [p.id, p]));

				matchedSubTxs = subTxs
					.map((st) => {
						const parent = parentMap.get(st.transaction_id);
						if (
							!parent ||
							parent.deleted ||
							parent.is_pending ||
							!parent.date.startsWith(yearMonth) ||
							parent.source === 'matched_pending' ||
							parent.source === 'matched_import' ||
							scheduledTxIds.has(parent.id) ||
							scheduledParentTxIds.has(parent.id)
						)
							return null;

						let payeeName = parent.payee || 'Split Transaction';
						if (isGroup) {
							const cat = categories.find((c) => c.category_id === st.category_id);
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
							accountId: parent.account_id,
							accountName,
							date: parent.date,
							payee: payeeName,
							memo: st.memo || parent.memo || '',
							amount: st.amount,
							isScheduled: false
						};
					})
					.filter((item): item is any => item !== null);
			}

			const mappedRegularTxs = dedupedRegularTxs.map((t) => {
				let payeeName = t.payee || 'Transaction';
				if (isGroup) {
					const cat = categories.find((c) => c.category_id === t.category_id);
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
			let mappedSchedTxs: any[] = [];
			let matchedSchedSubTxs: any[] = [];

			if (settingsService.enableScheduledInActivity || includeScheduled) {
				const matches = budgetRepository.scheduledTransactions.filter(
					(tx) =>
						!tx.deleted && categoryIds.includes(tx.category_id) && tx.date.startsWith(yearMonth)
				);

				mappedSchedTxs = matches.map((t) => {
					let payeeName =
						t.payee ||
						(t.isSubtransaction ? 'Scheduled Split Transaction' : 'Scheduled Transaction');
					if (isGroup) {
						const cat = categories.find((c) => c.category_id === t.category_id);
						if (cat) payeeName = `[${cat.name}] ${payeeName}`;
					}
					const accountName = t.account_id
						? emberSync.accounts[t.account_id] || 'Unknown Account'
						: 'Unknown Account';
					return {
						id: t.id,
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

			// D. Combine, deduplicate by ID, and sort
			const seenTxIds = new Set<string>();
			const results: any[] = [];
			for (const tx of [
				...mappedSchedTxs,
				...mappedRegularTxs,
				...matchedSubTxs,
				...matchedSchedSubTxs
			]) {
				if (tx.id) {
					if (seenTxIds.has(tx.id)) continue;
					seenTxIds.add(tx.id);
				}
				results.push(tx);
			}
			results.sort((a, b) => b.date.localeCompare(a.date));

			modalTransactions = results;
		} catch (err) {
			console.warn('[Advanced Plan] IndexedDB transaction query failed:', err);
		}

		if (modalTransactions.length === 0 && !budgetRepository.isEmberSyncMode) {
			generateSimulatedTransactions(id, name, monthStr, activityVal, isGroup);
		}
		isLoadingTransactions = false;
	}

	function onTransactionClick(tx: any) {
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
			console.warn('[Advanced Plan] Failed to post navigation message:', err);
		}
	}

	function generateSimulatedTransactions(
		id: string,
		name: string,
		monthStr: string,
		activityVal: number,
		isGroup: boolean = false
	) {
		const txList: Array<{ date: string; payee: string; memo: string; amount: number }> = [];
		const absVal = Math.abs(activityVal);

		if (isGroup) {
			const groupCats = getGroupCategories(id);
			if (groupCats.length > 0) {
				let remainingVal = absVal;
				const activeCats = groupCats.filter(() => Math.random() > 0.3 || groupCats.length === 1);
				const targetCats = activeCats.length > 0 ? activeCats : [groupCats[0]];

				targetCats.forEach((cat, index) => {
					let catVal = 0;
					if (index === targetCats.length - 1) {
						catVal = remainingVal;
					} else {
						catVal = parseFloat((remainingVal * (0.2 + Math.random() * 0.5)).toFixed(2));
						remainingVal = parseFloat((remainingVal - catVal).toFixed(2));
					}

					if (catVal > 0) {
						const subList = generateCategorySimulatedTransactions(cat.name, monthStr, catVal);
						subList.forEach((tx) => {
							txList.push({
								date: tx.date,
								payee: `[${cat.name}] ${tx.payee}`,
								memo: tx.memo,
								amount: tx.amount
							});
						});
					}
				});
			}
		} else {
			const subList = generateCategorySimulatedTransactions(name, monthStr, absVal);
			subList.forEach((tx) => {
				txList.push({
					date: tx.date,
					payee: tx.payee,
					memo: tx.memo,
					amount: tx.amount
				});
			});
		}

		const mockAccounts = [
			'Citi Custom Cash',
			'Citi CostCo Visa Card',
			'Citi Double Cash Card',
			'Cash',
			'Walmart OnePlus Card'
		];
		const finalSign = activityVal < 0 ? -1 : 1;
		modalTransactions = txList
			.map((tx, idx) => ({
				...tx,
				id: `mock-tx-${idx}`,
				accountId: `mock-acc-${idx % mockAccounts.length}`,
				accountName: mockAccounts[idx % mockAccounts.length],
				amount: Math.abs(tx.amount) * finalSign
			}))
			.sort((a, b) => b.date.localeCompare(a.date));
	}

	function generateCategorySimulatedTransactions(
		categoryName: string,
		monthStr: string,
		absVal: number
	) {
		const txList: Array<{ date: string; payee: string; memo: string; amount: number }> = [];
		const [year, month] = monthStr.split('-');
		const dayString = (day: number) => `${year}-${month}-${String(day).padStart(2, '0')}`;

		const catLower = categoryName.toLowerCase();
		let payees = ['General Retailer', 'Online Merchant', 'Corner Store'];
		let memos = ['Regular expense', 'Monthly charge', 'Uncategorized'];

		if (catLower.includes('groceries')) {
			payees = ['Whole Foods Market', 'Kroger Supermarket', "Trader Joe's", 'Local Farmers Market'];
			memos = [
				'Weekly grocery haul',
				'Stocking pantry',
				'Fresh produce',
				'Snacks & organic vegetables'
			];
		} else if (
			catLower.includes('electric') ||
			catLower.includes('power') ||
			catLower.includes('utility')
		) {
			payees = ['Metropolitan Electric Utility'];
			memos = ['Grid usage & service charge'];
		} else if (catLower.includes('water') || catLower.includes('sewer')) {
			payees = ['Municipal Water District'];
			memos = ['Water consumption billing'];
		} else if (catLower.includes('rent') || catLower.includes('mortgage')) {
			payees = ['Apex Property Holdings'];
			memos = ['Residential lease payment'];
		} else if (
			catLower.includes('internet') ||
			catLower.includes('cable') ||
			catLower.includes('phone')
		) {
			payees = ['Gigabit Fiber Broadband', 'Apex Wireless'];
			memos = ['High-speed internet bill', 'Unlimited cell plan service'];
		} else if (catLower.includes('auto') || catLower.includes('gas') || catLower.includes('fuel')) {
			payees = ['Shell Fueling Station', 'ExxonMobil Store', 'Chevron Gas'];
			memos = ['Fuel fill-up', 'Premium unleaded auto fuel', 'Highway toll recharge'];
		} else if (
			catLower.includes('dining') ||
			catLower.includes('restaurants') ||
			catLower.includes('food')
		) {
			payees = [
				'The Daily Grind Cafe',
				'Bella Italia Ristorante',
				'Tokyo Sushi Express',
				'UberEats Delivery'
			];
			memos = [
				'Morning espresso & bagel',
				'Dinner with client',
				'Sushi bento box lunch',
				'Weekend delivery order'
			];
		} else if (
			catLower.includes('medical') ||
			catLower.includes('health') ||
			catLower.includes('doctor')
		) {
			payees = ['Walgreens Pharmacy', 'Community Health Clinic', 'Downtown Dental Care'];
			memos = ['Prescription refill', 'Annual physical exam co-pay', 'Routine dental cleaning'];
		} else if (
			catLower.includes('subs') ||
			catLower.includes('software') ||
			catLower.includes('netflix') ||
			catLower.includes('spotify')
		) {
			payees = ['Netflix Inc.', 'Spotify Premium', 'GitHub Premium', 'Google One Cloud'];
			memos = [
				'4K Family streaming service',
				'Unlimited audio music plan',
				'Developer premium organization seat',
				'1TB cloud storage flat rate'
			];
		}

		const numTransactions = absVal > 150 ? Math.floor(Math.random() * 2) + 2 : 1;
		let remaining = absVal;

		for (let i = 0; i < numTransactions; i++) {
			const date = dayString(Math.floor(Math.random() * 20) + 5);
			const payee = payees[i % payees.length];
			const memo = memos[Math.floor(Math.random() * memos.length)];

			let amount = 0;
			if (i === numTransactions - 1) {
				amount = remaining;
			} else {
				amount = parseFloat((remaining * (0.25 + Math.random() * 0.4)).toFixed(2));
				remaining = parseFloat((remaining - amount).toFixed(2));
			}

			txList.push({
				date,
				payee,
				memo,
				amount: amount
			});
		}

		return txList;
	}

	// 1.7.5 Row-level cell target status helper & memoization cache
	interface CachedTargetStatus {
		sig: string;
		value: any;
	}
	const targetStatusCache = new Map<string, CachedTargetStatus>();

	function getCellTargetStatus(category: Category, monthStr: string) {
		const catId = category.category_id;
		const activeBudgetId = emberSync.activeBudgetId || '';
		const cacheKey = `${activeBudgetId}_${catId}_${monthStr}`;

		const b = budgetLookupMap.get(`${catId}_${monthStr}`);
		const prevMonth = getPreviousMonthStr(monthStr);
		const prevB = budgetLookupMap.get(`${catId}_${prevMonth}`);
		const creationB = category.goal_creation_month
			? budgetLookupMap.get(`${catId}_${category.goal_creation_month}`)
			: null;

		const sig = `${category.goal_type}|${category.goal_target}|${category.goal_target_month}|${category.goal_creation_month}|${category.goal_cadence}|${category.goal_cadence_frequency}|${category.goal_day}|${category.goal_needs_whole_amount}|${category.group_id}|${b?.budgeted ?? 0}|${b?.activity ?? 0}|${b?.balance ?? 0}|${b?.goal_target ?? ''}|${b?.goal_under_funded ?? ''}|${b?.goal_percentage_complete ?? ''}|${b?.goal_snoozed_at ?? ''}|${prevB?.balance ?? 0}|${creationB?.balance ?? 0}`;

		const cached = targetStatusCache.get(cacheKey);
		if (cached && cached.sig === sig) {
			return cached.value;
		}

		if (targetStatusCache.size > 2000) {
			targetStatusCache.clear();
		}

		const result = computeCellTargetStatus(category, monthStr);
		targetStatusCache.set(cacheKey, { sig, value: result });
		return result;
	}

	function computeCellTargetStatus(category: Category, monthStr: string) {
		const groupCats = categories.filter(
			(c) => c.group_id === category.group_id && !c.hidden && !c.deleted
		);
		const groupSettings = getGroupCompanionSettings(groupCats);
		if (groupSettings.groupTargetType) {
			return null;
		}

		const {
			goal_type,
			goal_target,
			goal_creation_month,
			goal_target_month,
			goal_needs_whole_amount,
			goal_cadence,
			goal_cadence_frequency,
			goal_day,
			category_id
		} = category;
		if (!goal_type || goal_target === null || goal_target === undefined) {
			const budgetForMonth = budgetLookupMap.get(`${category_id}_${monthStr}`);
			const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
			return {
				isGroupTarget: false,
				goal_type: 'NONE',
				goal_target: 0,
				isMet: true,
				percent: 0,
				isFutureGoal: false,
				isFullyFunded: true,
				assigned,
				required: 0,
				needsMore: 0,
				goal_needs_whole_amount: false
			};
		}

		// Query current month budget stats reactively
		const budgetForMonth = budgetLookupMap.get(`${category_id}_${monthStr}`);

		// If native YNAB calculations are available in the database, prioritize them!
		if (
			budgetForMonth &&
			budgetForMonth.goal_target !== undefined &&
			budgetForMonth.goal_target !== null
		) {
			const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
			const rawTargetVal = budgetForMonth.goal_target;
			const categoryTargetVal =
				typeof goal_target === 'number' && !isNaN(goal_target) && goal_target > 0
					? goal_target
					: typeof goal_target === 'string'
						? parseFloat(goal_target) || 0
						: 0;
			const rawUnderfunded = budgetForMonth.goal_under_funded ?? 0;
			const required = parseFloat((assigned + rawUnderfunded).toFixed(2));
			const underfunded = Math.max(0, parseFloat((required - assigned).toFixed(2)));
			const isMet = underfunded <= 0.005 || rawUnderfunded <= 0.005;
			const targetVal = rawTargetVal > 0 ? rawTargetVal : isMet ? categoryTargetVal : rawTargetVal;

			// YNAB may store goal_percentage_complete=null for fully-funded MF goals.
			// When isMet is true, treat percent as 100 so the badge shows correctly.
			const rawPercent = budgetForMonth.goal_percentage_complete ?? 0;
			const percent = isMet && rawPercent === 0 ? 100 : rawPercent;
			const isDateBased = goal_target_month !== null && goal_target_month !== undefined;
			const isRefillGoal =
				goal_type === 'NEED' &&
				goal_needs_whole_amount === false &&
				goal_needs_whole_amount !== null;
			const isDateBasedNeed = goal_type === 'NEED' && isDateBased;
			const isBalanceGoal =
				goal_type === 'TB' || goal_type === 'TBD' || isRefillGoal || isDateBasedNeed;
			const isFullyFunded = isMet || percent >= 100;
			const creationBudget = goal_creation_month
				? budgetLookupMap.get(`${category_id}_${goal_creation_month}`)
				: null;
			const creationBalance = creationBudget ? safeNum(creationBudget.balance) : 0;

			return {
				isGroupTarget: false,
				goal_type,
				goal_target: targetVal,
				goal_target_month,
				goal_needs_whole_amount,
				goal_day,
				goal_cadence,
				goal_cadence_frequency,
				creationBalance,
				assigned,
				required,
				isMet,
				isOnTrack: isMet,
				isBalanceGoal,
				needsMore: underfunded,
				percent,
				isFullyFunded,
				isDateBased,
				isFutureGoal:
					isDateBased && goal_target_month ? monthStr.localeCompare(goal_target_month) < 0 : false
			};
		}

		const targetVal =
			typeof goal_target === 'number' && !isNaN(goal_target)
				? goal_target
				: typeof goal_target === 'string'
					? parseFloat(goal_target) || 0
					: 0;

		// Enforce target creation month constraint
		if (
			goal_creation_month &&
			typeof goal_creation_month === 'string' &&
			monthStr.localeCompare(goal_creation_month) < 0
		) {
			return null;
		}

		// Find current month budget stats reactively (already defined above)
		const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
		const activity = budgetForMonth ? safeNum(budgetForMonth.activity) : 0;
		const balance = budgetForMonth ? safeNum(budgetForMonth.balance) : 0;

		// Find previous month budget stats reactively
		const prevMonth = getPreviousMonthStr(monthStr);
		const prevBudget = budgetLookupMap.get(`${category_id}_${prevMonth}`);
		const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;

		let activeTargetMonthStr = goal_target_month;
		let isDateBased = false;
		let isFullyFunded = false;

		if (
			goal_cadence !== null &&
			goal_cadence !== undefined &&
			goal_cadence > 0 &&
			goal_target_month &&
			typeof goal_target_month === 'string'
		) {
			const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
			const [selY, selM] = monthStr.split('-').map(Number);
			const [tgtY, tgtM] = goal_target_month.split('-').map(Number);
			if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
				let recurY = tgtY;
				let recurM = tgtM;
				while ((recurY - selY) * 12 + (recurM - selM) < 0) {
					recurM += cadenceMonths;
					while (recurM > 12) {
						recurM -= 12;
						recurY += 1;
					}
				}
				activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, '0')}-01`;
			}
		}

		let required = 0;
		if (targetVal !== null && targetVal !== undefined) {
			if (activeTargetMonthStr && typeof activeTargetMonthStr === 'string') {
				const [selY, selM] = monthStr.split('-').map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;

					if (goal_type === 'NEED') {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) {
							if (cycleStartMonth === monthStr) {
								cycleStartingRollover = Math.max(0, balance - assigned - activity);
							} else {
								const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
								const prevCycleBudget = budgetLookupMap.get(`${category_id}_${prevCycleMonth}`);
								cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
							}
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = budgetLookupMap.get(`${category_id}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
						isFullyFunded =
							Math.round((fundedSoFar + assigned) * 100) >= Math.round(targetVal * 100);
					} else {
						const currentRollover =
							diffMonths === 1 ? Math.max(0, balance - assigned - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
						isFullyFunded =
							Math.round((currentRollover + activity + assigned) * 100) >=
							Math.round(targetVal * 100);
					}
				}
			}

			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - assigned - activity);
				switch (goal_type) {
					case 'MF':
						required = targetVal;
						break;
					case 'NEED':
						if (goal_needs_whole_amount) {
							required = targetVal;
						} else {
							required = Math.max(0, targetVal - currentRollover);
						}
						break;
					case 'TB':
					case 'TBD':
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
				}
				required = parseFloat(required.toFixed(2));
				isFullyFunded = Math.round(assigned * 100) >= Math.round(required * 100);
			}
		}

		// isMet = monthly requirement has been covered.
		// isBalanceGoal = progress is measured by accumulated balance vs target.
		//   Covers: TB, TBD, NEED-refill (no date), and any NEED with a target date
		//   (yearly "Set Aside", NEED-by-date, etc.) — all accumulate savings over time.
		//   Excludes: MF and NEED-whole-amount without a date (full amount needed fresh each cycle).
		const hasTarget = !!(
			goal_type &&
			targetVal !== null &&
			targetVal !== undefined &&
			targetVal > 0
		);
		const isRefillGoal =
			goal_type === 'NEED' && goal_needs_whole_amount === false && goal_needs_whole_amount !== null;
		const isDateBasedNeed = goal_type === 'NEED' && isDateBased;
		const isBalanceGoal =
			goal_type === 'TB' || goal_type === 'TBD' || isRefillGoal || isDateBasedNeed;
		const needsMore = Math.max(0, parseFloat((required - assigned).toFixed(2)));
		// Prefer YNAB's own goal_under_funded for isMet/isOnTrack — it uses YNAB's engine
		// rather than our manual monthly-slice calculation, which can diverge on yearly
		// and custom-cadence goals.
		const budgetForMonthCell = budgetLookupMap.get(`${category_id}_${monthStr}`);
		const nativeUnderFunded = budgetForMonthCell?.goal_under_funded ?? null;
		const isMet =
			nativeUnderFunded !== null
				? nativeUnderFunded <= 0.005 || Math.round(assigned * 100) >= Math.round(required * 100)
				: Math.round(assigned * 100) >= Math.round(required * 100);
		const isOnTrack = isMet;
		// percent drives the tooltip badge AND is forwarded to GoalProgressBar.
		// Balance-based goals: balance/target (what YNAB's own bar shows).
		// Whole-amount goals without date (MF, NEED-whole-no-date): assigned/required.
		const percent = isBalanceGoal
			? targetVal && targetVal > 0
				? Math.min(100, Math.round((balance / targetVal) * 100))
				: 0
			: required > 0
				? Math.min(100, Math.round((assigned / required) * 100))
				: 0;
		const creationBudget = goal_creation_month
			? budgetLookupMap.get(`${category_id}_${goal_creation_month}`)
			: null;
		const creationBalance = creationBudget ? safeNum(creationBudget.balance) : 0;

		return {
			hasTarget,
			isGroupTarget: false,
			goal_type,
			goal_target: targetVal,
			goal_target_month: activeTargetMonthStr,
			goal_needs_whole_amount,
			goal_day,
			goal_cadence,
			goal_cadence_frequency,
			creationBalance,
			assigned,
			balance,
			required,
			isMet,
			isOnTrack,
			isBalanceGoal,
			needsMore,
			percent,
			isFullyFunded,
			isDateBased,
			isFutureGoal: isDateBased && monthStr.localeCompare(activeTargetMonthStr || '') < 0
		};
	}

	function getOrdinal(day: number): string {
		const s = ['th', 'st', 'nd', 'rd'];
		const v = day % 100;
		return day + (s[(v - 20) % 10] || s[v] || s[0]);
	}

	function getTargetInspectorTexts(status: any) {
		const goalType = status.goal_type;
		const targetVal = status.goal_target;
		const needsWhole = !!status.goal_needs_whole_amount;
		const targetMonth = status.goal_target_month;
		const goalDay = status.goal_day;
		const goalCadence = status.goal_cadence ?? 1;
		const goalFreq = status.goal_cadence_frequency ?? 1;

		const formatted = `${targetVal < 0 ? '-' : ''}$${formatCurrency(Math.abs(targetVal))}`;
		let behavior = '';
		let byDate = '';

		const category = categories.find((c) => c.category_id === status.category_id);
		const catType = category?.type;

		if (catType === 'creditCardPayment') {
			if (goalType === 'TBD' && targetMonth) {
				behavior = 'Pay Off Balance';
				byDate = `By ${formatMonthHeader(targetMonth)}`;
			} else {
				behavior = `Pay ${formatted} Each Month`;
				byDate = 'Credit Card Payoff Goal';
			}
			return { behavior, byDate };
		}

		if (goalType === 'TB') {
			behavior = `Have a Balance of ${formatted}`;
			byDate = 'Target Balance';
			return { behavior, byDate };
		}
		if (goalType === 'TBD') {
			behavior = `Have a Balance of ${formatted}`;
			byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Target Balance';
			return { behavior, byDate };
		}

		const action = needsWhole ? 'Set Aside Another' : 'Refill Up To';

		if (goalCadence === 2) {
			const weekdays = [
				'Sunday',
				'Monday',
				'Tuesday',
				'Wednesday',
				'Thursday',
				'Friday',
				'Saturday'
			];
			const dayName =
				goalDay !== null && goalDay !== undefined && goalDay >= 0 && goalDay <= 6
					? weekdays[goalDay]
					: '';
			const freqText = goalFreq > 1 ? `Every ${goalFreq} Weeks` : 'Each Week';
			behavior = `${action} ${formatted} ${freqText}`;
			byDate = dayName ? `Every ${dayName}` : 'Weekly Goal';
		} else if (goalCadence === 1) {
			const freqText = goalFreq > 1 ? `Every ${goalFreq} Months` : 'Each Month';
			behavior = `${action} ${formatted} ${freqText}`;
			const dueDay = goalDay !== null && goalDay !== undefined && goalDay > 0 ? goalDay : 1;
			byDate = `By the ${getOrdinal(dueDay)} of the Month`;
		} else if (goalCadence === 12) {
			const freqText = goalFreq > 1 ? `Every ${goalFreq} Years` : 'Each Year';
			behavior = `${action} ${formatted} ${freqText}`;
			byDate = targetMonth ? `By the end of ${formatMonthHeader(targetMonth)}` : 'Yearly Goal';
		} else if (goalCadence === 13) {
			const freqText = goalFreq > 1 ? `Every ${goalFreq} Years` : 'Every Year';
			behavior = `${action} ${formatted} ${freqText}`;
			byDate = 'Multi-Year Goal';
		} else {
			const unit = goalCadence === 1 ? 'Month' : 'Months';
			behavior = `${action} ${formatted} Every ${goalCadence} ${unit}`;
			byDate = targetMonth ? `By the end of ${formatMonthHeader(targetMonth)}` : 'Multi-Month Goal';
		}

		return { behavior, byDate };
	}

	function getAvailablePillClass(balance: number, tStatus: any, isSnoozed: boolean): string {
		if (balance < -0.005) return 'negative';

		const hasTarget =
			tStatus?.hasTarget ?? !!(tStatus?.goal_type && (tStatus?.goal_target ?? 0) > 0);

		if (hasTarget && !isSnoozed) {
			const isOnTrack = tStatus.isOnTrack ?? tStatus.isMet ?? (tStatus.needsMore ?? 0) <= 0.005;
			if (!isOnTrack) {
				return 'cautious goal';
			}
		}

		if (hasTarget) return 'positive goal';
		if (balance > 0.005) return 'positive';
		return 'zero';
	}

	function getAvailableTooltipText(
		category: Category,
		budget: any,
		tStatus: any,
		monthStr: string
	): string {
		const formattedBalance =
			budget.balance < 0
				? `-$${formatCurrency(Math.abs(budget.balance))}`
				: `$${formatCurrency(budget.balance)}`;

		if (tStatus === null) {
			return formattedBalance;
		}

		const totalGoal = category.goal_target ?? 0;
		const numerator =
			tStatus.goal_type === 'MF'
				? budget.budgeted
				: tStatus.goal_type === 'NEED'
					? Math.max(0, budget.balance - budget.activity)
					: budget.balance;
		const progressPercent = totalGoal > 0 ? (numerator / totalGoal) * 100 : 0;
		const isCompleted = progressPercent >= 99.99;
		const isSnoozed = !!budget?.goal_snoozed_at;

		let desc = '';
		if (isCompleted) {
			if (tStatus.goal_type === 'MF') {
				desc = `You've funded your $${formatCurrency(totalGoal)} target for the month!`;
			} else if (tStatus.goal_type === 'NEED') {
				desc = tStatus.isDateBased
					? `You've funded your $${formatCurrency(totalGoal)} target!`
					: `You've funded your $${formatCurrency(totalGoal)} target for the month!`;
			} else if (tStatus.goal_type === 'TB' || tStatus.goal_type === 'TBD') {
				desc = `You've reached your $${formatCurrency(totalGoal)} target balance!`;
			}
		} else if (isSnoozed) {
			desc = `Target snoozed for the month.`;
		} else {
			if (tStatus.needsMore > 0) {
				if (tStatus.goal_type === 'MF') {
					desc = `Assign another $${formatCurrency(tStatus.needsMore)} to fund your $${formatCurrency(totalGoal)} target for the month.`;
				} else if (tStatus.goal_type === 'NEED') {
					desc = tStatus.isDateBased
						? `Assign another $${formatCurrency(tStatus.needsMore)} to stay on track for your $${formatCurrency(totalGoal)} target.`
						: `Assign another $${formatCurrency(tStatus.needsMore)} to fund your $${formatCurrency(totalGoal)} target for the month.`;
				} else if (tStatus.goal_type === 'TB') {
					desc = `Assign another $${formatCurrency(tStatus.needsMore)} to reach your $${formatCurrency(totalGoal)} target balance.`;
				} else if (tStatus.goal_type === 'TBD') {
					desc = `Assign another $${formatCurrency(tStatus.needsMore)} to stay on track for your $${formatCurrency(totalGoal)} target balance.`;
				}
			} else {
				desc =
					tStatus.isDateBased && tStatus.goal_target_month
						? `You're on track to fund your $${formatCurrency(totalGoal)} target by ${formatMonthHeader(tStatus.goal_target_month)}.`
						: `You're on track to fund your $${formatCurrency(totalGoal)} target.`;
			}
		}

		return desc ? `${formattedBalance} ${desc}` : formattedBalance;
	}

	// 1.8 Auto-Assign calculation helpers and action handlers
	function getPreviousMonthStr(monthStr: string): string {
		const [yStr, mStr, dStr] = monthStr.split('-');
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m--;
		if (m < 1) {
			m = 12;
			y--;
		}
		const hasDay = dStr !== undefined;
		return hasDay ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-${String(m).padStart(2, '0')}`;
	}

	function getNextMonthStr(monthStr: string): string {
		const [yStr, mStr, dStr] = monthStr.split('-');
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m++;
		if (m > 12) {
			m = 1;
			y++;
		}
		const hasDay = dStr !== undefined;
		return hasDay ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-${String(m).padStart(2, '0')}`;
	}

	function getCadenceMonths(
		goal_cadence: number | null | undefined,
		goal_cadence_frequency: number | null | undefined
	): number {
		const cadence = goal_cadence ?? 1;
		const frequency = goal_cadence_frequency ?? 1;

		// Bracket 2: Fixed-Month Cadences (Frequency Ignored)
		if ((cadence >= 3 && cadence <= 12) || cadence === 14) {
			return cadence;
		}

		// Bracket 1: Standard / Multiplier Cadences
		if (cadence === 13) {
			return 12 * frequency;
		}
		if (cadence === 1 || cadence === 2) {
			return 1 * frequency;
		}
		if (cadence === 0) {
			return 12 * frequency; // fallback
		}

		return (cadence || 12) * frequency;
	}

	function getCycleStartMonth(targetMonthStr: string, cadenceMonths: number): string {
		const [yStr, mStr] = targetMonthStr.split('-');
		let y = parseInt(yStr);
		let m = parseInt(mStr);
		m -= cadenceMonths - 1;
		while (m < 1) {
			m += 12;
			y--;
		}
		return `${y}-${String(m).padStart(2, '0')}-01`;
	}

	function getTrailing12Months(monthStr: string): string[] {
		const monthsList: string[] = [];
		let current = monthStr;
		for (let i = 0; i < 12; i++) {
			current = getPreviousMonthStr(current);
			monthsList.push(current);
		}
		return monthsList;
	}

	function calculateAutoAssign(catId: string, monthStr: string, option: string): number {
		const category = categories.find((c) => c.category_id === catId);
		if (!category) return 0;

		const prevMonth = getPreviousMonthStr(monthStr);

		if (option === 'reset_assigned') {
			return 0;
		}

		if (option === 'reset_available') {
			const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;
			const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			return parseFloat((-(prevBalance + activity)).toFixed(2));
		}

		if (option === 'reduce_overfunding') {
			const {
				goal_type,
				goal_target,
				goal_creation_month,
				goal_target_month,
				goal_needs_whole_amount,
				goal_cadence,
				goal_cadence_frequency
			} = category;
			if (!goal_type || goal_target === null || goal_target === undefined) return 0;

			const targetVal =
				typeof goal_target === 'number' && !isNaN(goal_target)
					? goal_target
					: typeof goal_target === 'string'
						? parseFloat(goal_target) || 0
						: 0;

			if (
				goal_creation_month &&
				typeof goal_creation_month === 'string' &&
				monthStr.localeCompare(goal_creation_month) < 0
			) {
				return 0;
			}

			const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;

			const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			const budgeted = currBudget ? safeNum(currBudget.budgeted) : 0;
			const balance = currBudget ? safeNum(currBudget.balance) : 0;

			let activeTargetMonthStr = goal_target_month;
			if (
				goal_cadence !== null &&
				goal_cadence !== undefined &&
				goal_cadence > 0 &&
				goal_target_month &&
				typeof goal_target_month === 'string'
			) {
				const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
				const [selY, selM] = monthStr.split('-').map(Number);
				const [tgtY, tgtM] = goal_target_month.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					let recurY = tgtY;
					let recurM = tgtM;
					while ((recurY - selY) * 12 + (recurM - selM) < 0) {
						recurM += cadenceMonths;
						while (recurM > 12) {
							recurM -= 12;
							recurY += 1;
						}
					}
					activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, '0')}-01`;
				}
			}

			let required = 0;
			let isDateBased = false;
			if (activeTargetMonthStr && typeof activeTargetMonthStr === 'string') {
				const [selY, selM] = monthStr.split('-').map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;

					if (goal_type === 'NEED') {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) {
							if (cycleStartMonth === monthStr) {
								cycleStartingRollover = Math.max(0, balance - budgeted - activity);
							} else {
								const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
								const prevCycleBudget = budgetLookupMap.get(`${catId}_${prevCycleMonth}`);
								cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
							}
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = budgetLookupMap.get(`${catId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
					} else {
						const currentRollover =
							diffMonths === 1 ? Math.max(0, balance - budgeted - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
					}
				}
			}

			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - budgeted - activity);
				switch (goal_type) {
					case 'MF':
						required = targetVal;
						break;
					case 'NEED':
						if (goal_needs_whole_amount) {
							required = targetVal;
						} else {
							required = Math.max(0, targetVal - currentRollover);
						}
						break;
					case 'TB':
					case 'TBD':
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
					default:
						required = 0;
						break;
				}
				required = parseFloat(required.toFixed(2));
			}

			return parseFloat(Math.max(0, budgeted - required).toFixed(2));
		}

		if (option === 'underfunded') {
			const {
				goal_type,
				goal_target,
				goal_creation_month,
				goal_target_month,
				goal_needs_whole_amount,
				goal_cadence,
				goal_cadence_frequency
			} = category;
			if (!goal_type || goal_target === null || goal_target === undefined) return 0;

			const targetVal =
				typeof goal_target === 'number' && !isNaN(goal_target)
					? goal_target
					: typeof goal_target === 'string'
						? parseFloat(goal_target) || 0
						: 0;

			// Enforce target creation month constraint
			if (
				goal_creation_month &&
				typeof goal_creation_month === 'string' &&
				monthStr.localeCompare(goal_creation_month) < 0
			) {
				return 0;
			}

			// Query previous month budget for rollover balance
			const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
			const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;

			// Query current month budget for activity and budgeted
			const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
			const activity = currBudget ? safeNum(currBudget.activity) : 0;
			const budgeted = currBudget ? safeNum(currBudget.budgeted) : 0;
			const balance = currBudget ? safeNum(currBudget.balance) : 0;

			let activeTargetMonthStr = goal_target_month;
			if (
				goal_cadence !== null &&
				goal_cadence !== undefined &&
				goal_cadence > 0 &&
				goal_target_month &&
				typeof goal_target_month === 'string'
			) {
				const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
				const [selY, selM] = monthStr.split('-').map(Number);
				const [tgtY, tgtM] = goal_target_month.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					let recurY = tgtY;
					let recurM = tgtM;
					while ((recurY - selY) * 12 + (recurM - selM) < 0) {
						recurM += cadenceMonths;
						while (recurM > 12) {
							recurM -= 12;
							recurY += 1;
						}
					}
					activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, '0')}-01`;
				}
			}

			let required = 0;
			let isDateBased = false;
			if (activeTargetMonthStr && typeof activeTargetMonthStr === 'string') {
				const [selY, selM] = monthStr.split('-').map(Number);
				const [tgtY, tgtM] = activeTargetMonthStr.split('-').map(Number);
				if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
					isDateBased = true;
					let diffMonths = (tgtY - selY) * 12 + (tgtM - selM) + 1;
					if (diffMonths < 1) diffMonths = 1;

					if (goal_type === 'NEED') {
						const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
						const cycleStartMonth = getCycleStartMonth(activeTargetMonthStr, cadenceMonths);
						let cycleStartingRollover = 0;
						if (!goal_needs_whole_amount) {
							if (cycleStartMonth === monthStr) {
								cycleStartingRollover = Math.max(0, balance - budgeted - activity);
							} else {
								const prevCycleMonth = getPreviousMonthStr(cycleStartMonth);
								const prevCycleBudget = budgetLookupMap.get(`${catId}_${prevCycleMonth}`);
								cycleStartingRollover = prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0;
							}
						}
						let assignedPrior = 0;
						let currentLoopMonth = cycleStartMonth;
						while (currentLoopMonth.localeCompare(monthStr) < 0) {
							const loopBudget = budgetLookupMap.get(`${catId}_${currentLoopMonth}`);
							assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
							currentLoopMonth = getNextMonthStr(currentLoopMonth);
						}
						const fundedSoFar = cycleStartingRollover + assignedPrior;
						const remainingToFund = Math.max(0, targetVal - fundedSoFar);
						required = parseFloat((remainingToFund / diffMonths).toFixed(2));
					} else {
						const currentRollover =
							diffMonths === 1 ? Math.max(0, balance - budgeted - activity) : prevBalance;
						const neededAmount = Math.max(0, targetVal - (currentRollover + activity));
						required = parseFloat((neededAmount / diffMonths).toFixed(2));
					}
				}
			}

			if (!isDateBased) {
				const currentRollover = Math.max(0, balance - budgeted - activity);
				switch (goal_type) {
					case 'MF':
						required = targetVal;
						break;
					case 'NEED':
						if (goal_needs_whole_amount) {
							required = targetVal;
						} else {
							required = Math.max(0, targetVal - currentRollover);
						}
						break;
					case 'TB':
					case 'TBD':
						required = Math.max(0, targetVal - (currentRollover + activity));
						break;
					default:
						required = 0;
						break;
				}
				required = parseFloat(required.toFixed(2));
			}

			return parseFloat(Math.max(0, required - budgeted).toFixed(2));
		}

		if (option === 'assigned_last') {
			const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
			return prevBudget ? safeNum(prevBudget.budgeted) : 0;
		}

		if (option === 'spent_last') {
			const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
			return prevBudget ? safeNum(Math.abs(safeNum(prevBudget.activity))) : 0;
		}

		if (option === 'avg_assigned') {
			const trailing = getTrailing12Months(monthStr);
			const budgets = monthlyBudgets.filter((b) => b.category_id === catId);

			const matched = budgets.filter((b) => trailing.includes(b.month));
			if (matched.length === 0) return 0;
			const sum = matched.reduce((acc, curr) => acc + (curr ? safeNum(curr.budgeted) : 0), 0);
			return parseFloat((sum / matched.length).toFixed(2));
		}

		if (option === 'avg_spent') {
			const trailing = getTrailing12Months(monthStr);
			const budgets = monthlyBudgets.filter((b) => b.category_id === catId);

			const matched = budgets.filter((b) => trailing.includes(b.month));
			if (matched.length === 0) return 0;
			const sum = matched.reduce(
				(acc, curr) => acc + (curr ? safeNum(Math.abs(safeNum(curr.activity))) : 0),
				0
			);
			return parseFloat((sum / matched.length).toFixed(2));
		}

		return 0;
	}

	let autoAssignOptionTotals = $state<Record<string, number>>({
		underfunded: 0,
		assigned_last: 0,
		spent_last: 0,
		avg_assigned: 0,
		avg_spent: 0,
		reset_available: 0,
		reset_assigned: 0,
		reduce_overfunding: 0
	});
	let isCalculatingTotals = $state(false);

	function calculateBulkAutoAssignTotal(catIds: string[], month: string, option: string): number {
		let total = 0;
		for (const catId of catIds) {
			try {
				total += calculateAutoAssign(catId, month, option);
			} catch (e) {
				// Prevent failure, default to 0 for this category
			}
		}
		return parseFloat(total.toFixed(2));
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
		const activeCats = categories
			.filter((c) => !c.hidden && !c.deleted && c.group_id !== 'internal')
			.map((c) => c.category_id);
		return {
			underfunded: calculateBulkAutoAssignTotal(activeCats, month, 'underfunded'),
			assigned_last: calculateBulkAutoAssignTotal(activeCats, month, 'assigned_last'),
			spent_last: calculateBulkAutoAssignTotal(activeCats, month, 'spent_last'),
			avg_assigned: calculateBulkAutoAssignTotal(activeCats, month, 'avg_assigned'),
			avg_spent: calculateBulkAutoAssignTotal(activeCats, month, 'avg_spent'),
			reset_available: calculateBulkAutoAssignTotal(activeCats, month, 'reset_available'),
			reset_assigned: calculateBulkAutoAssignTotal(activeCats, month, 'reset_assigned')
		};
	});

	// Target synchronization effect removed to reflect read-only target status view

	$effect(() => {
		const month = selectedMonth;
		const catIds =
			selectedCategoryIds.size > 0
				? Array.from(selectedCategoryIds)
				: selectedGroupId
					? categories
							.filter((c) => c.group_id === selectedGroupId && !c.hidden && !c.deleted)
							.map((c) => c.category_id)
					: [];
		const _trigger = categories; // Explicit dependency trigger for target updates!
		const _triggerBudgets = monthlyBudgets; // Explicit dependency trigger for budget updates!

		if (month && catIds.length > 0) {
			isCalculatingTotals = true;

			let underfunded = calculateBulkAutoAssignTotal(catIds, month, 'underfunded');
			const assigned_last = calculateBulkAutoAssignTotal(catIds, month, 'assigned_last');
			const spent_last = calculateBulkAutoAssignTotal(catIds, month, 'spent_last');
			const avg_assigned = calculateBulkAutoAssignTotal(catIds, month, 'avg_assigned');
			const avg_spent = calculateBulkAutoAssignTotal(catIds, month, 'avg_spent');
			const reset_available = calculateBulkAutoAssignTotal(catIds, month, 'reset_available');
			const reset_assigned = calculateBulkAutoAssignTotal(catIds, month, 'reset_assigned');
			let reduce_overfunding = calculateBulkAutoAssignTotal(catIds, month, 'reduce_overfunding');

			// Override underfunded / reduce_overfunding calculations for groups based on collective group-level target
			if (selectedGroupId && selectedCategoryIds.size === 0) {
				const groupCats = categories.filter(
					(c) => c.group_id === selectedGroupId && !c.hidden && !c.deleted
				);
				const groupSettings = getGroupCompanionSettings(groupCats);
				if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
					const currentlyAssigned = groupCats.reduce((sum, cat) => {
						const b = budgetLookupMap.get(`${cat.category_id}_${month}`);
						return sum + (b ? b.budgeted : 0);
					}, 0);

					underfunded = Math.max(0, groupSettings.groupTargetAmount - currentlyAssigned);
					reduce_overfunding = Math.max(0, currentlyAssigned - groupSettings.groupTargetAmount);

					underfunded = parseFloat(underfunded.toFixed(2));
					reduce_overfunding = parseFloat(reduce_overfunding.toFixed(2));
				} else {
					underfunded = 0;
					reduce_overfunding = 0;
				}
			}

			autoAssignOptionTotals = {
				underfunded,
				assigned_last,
				spent_last,
				avg_assigned,
				avg_spent,
				reset_available,
				reset_assigned,
				reduce_overfunding
			};
			isCalculatingTotals = false;
		} else {
			autoAssignOptionTotals = {
				underfunded: 0,
				assigned_last: 0,
				spent_last: 0,
				avg_assigned: 0,
				avg_spent: 0,
				reset_available: 0,
				reset_assigned: 0,
				reduce_overfunding: 0
			};
			isCalculatingTotals = false;
		}
	});

	function handleSelectCellRowClick(catId: string, monthStr: string) {
		isInspectorLoading = true;
		if (selectedMonth !== monthStr) {
			isTransitioningView = true;
		}
		selectedMonth = monthStr;
		selectedCategoryIds = new Set([catId]);
		selectedGroupId = null;
		anchorMonthStr = monthStr;
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		setTimeout(() => {
			if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
				scrollToMonth(monthStr, 'smooth');
			}
		}, 50);
	}

	function handleSelectCell(catId: string, monthStr: string, checked: boolean) {
		if (checked) {
			isInspectorLoading = true;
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
			setTimeout(() => {
				if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
					scrollToMonth(monthStr, 'smooth');
				}
			}, 50);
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

		isInspectorLoading = true;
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
			isInspectorLoading = true;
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
			isInspectorLoading = true;
			if (selectedMonth !== monthStr) {
				isTransitioningView = true;
			}
			selectedMonth = monthStr;
			selectedCategoryIds = new Set(visibleCats.map((c) => c.category_id));
			selectedGroupId = null;
			anchorMonthStr = monthStr;
			// Defer scrolling to match the deferred width tween and avoid initial render lag
			setTimeout(() => {
				if (selectedCategoryIds.size > 0 && selectedMonth === monthStr) {
					scrollToMonth(monthStr, 'smooth');
				}
			}, 50);
		} else {
			if (selectedMonth === monthStr) {
				selectedCategoryIds = new Set();
				selectedMonth = null;
			}
		}
	}

	// Group Inspector state
	let editingGroupNote = $state(false);
	let groupNoteText = $state('');
	let activeDraftGroupId = $state('');

	$effect(() => {
		if (inspectorGroupId) {
			const id = inspectorGroupId;
			if (activeDraftGroupId !== id) {
				const groupCats = categories.filter((c) => c.group_id === id && !c.hidden && !c.deleted);
				const groupSettings = getGroupCompanionSettings(groupCats);
				groupNoteText = groupSettings.groupNote || '';
				activeDraftGroupId = id;
			}
		} else {
			groupNoteText = '';
			activeDraftGroupId = '';
		}
	});

	let editingGroupTarget = $state(false);
	let isSavingTarget = $state(false);
	let groupTargetTypeInput = $state<'TB' | 'TBD' | 'MF' | 'NEED' | 'none'>('none');
	let groupTargetAmountInput = $state<string>('');
	let groupTargetMonthInput = $state<string>('');
	let groupTargetNeedsWholeInput = $state<boolean>(false);

	// Sync logic for group settings
	async function saveGroupSettings(
		groupId: string,
		updates: {
			note?: string | null;
			targetType?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
			targetAmount?: number | null;
			targetMonth?: string | null;
			targetNeedsWhole?: boolean | null;
		}
	) {
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		if (groupCats.length === 0) return;

		const historyUpdates: HistorySubUpdate[] = [];

		for (const cat of groupCats) {
			const parsed = parseCategoryNote(cat.note);
			const oldNote = cat.note;

			if (updates.note !== undefined) {
				if (updates.note === null || updates.note === '') {
					delete parsed.settings.groupNote;
				} else {
					parsed.settings.groupNote = updates.note;
				}
			}
			if (updates.targetType !== undefined) {
				if (updates.targetType === null) {
					delete parsed.settings.groupTargetType;
					delete parsed.settings.groupTargetAmount;
					delete parsed.settings.groupTargetMonth;
					delete parsed.settings.groupTargetNeedsWholeAmount;
				} else {
					parsed.settings.groupTargetType = updates.targetType;
					if (updates.targetAmount !== undefined)
						parsed.settings.groupTargetAmount = updates.targetAmount;
					if (updates.targetMonth !== undefined)
						parsed.settings.groupTargetMonth = updates.targetMonth;
					if (updates.targetNeedsWhole !== undefined)
						parsed.settings.groupTargetNeedsWholeAmount = updates.targetNeedsWhole;
				}
			}

			const newNote = formatCategoryNote(parsed.userNote, parsed.settings);
			const finalNote = newNote || null;

			if (finalNote !== oldNote) {
				historyUpdates.push({
					category_id: cat.category_id,
					month: 'note',
					oldNote: oldNote,
					newNote: finalNote,
					categoryName: cat.name
				});
				await syncManager.updateNote(cat.category_id, finalNote, cat.name);
			}
		}

		if (historyUpdates.length > 0) {
			let desc = 'Update Group Settings';
			if (updates.note !== undefined) {
				desc = `Edit Note for Group "${groups.find((g) => g.group_id === groupId)?.name || 'Group'}"`;
			} else if (updates.targetType !== undefined) {
				if (updates.targetType === null) {
					desc = `Delete Target for Group "${groups.find((g) => g.group_id === groupId)?.name || 'Group'}"`;
				} else {
					desc = `Update Target for Group "${groups.find((g) => g.group_id === groupId)?.name || 'Group'}"`;
				}
			}
			historyManager.pushAction({
				description: desc,
				updates: historyUpdates
			});
		}
	}

	function handleSelectGroupInspector(groupId: string, monthStr: string) {
		isInspectorLoading = true;
		if (selectedMonth !== monthStr) {
			isTransitioningView = true;
		}
		selectedMonth = monthStr;
		selectedCategoryIds = new Set();
		selectedGroupId = groupId;
		anchorMonthStr = monthStr;
		// Defer scrolling to match the deferred width tween and avoid initial render lag
		setTimeout(() => {
			if (selectedGroupId === groupId && selectedMonth === monthStr) {
				scrollToMonth(monthStr, 'smooth');
			}
		}, 50);
	}

	function handleCancelSelection() {
		selectedCategoryIds = new Set();
		selectedGroupId = null;
		selectedMonth = null;
		isSlidingClosed = false;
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

	// 1.9 Check if month column selection is partially ticked
	function isMonthIndeterminate(monthStr: string): boolean {
		if (selectedMonth !== monthStr) return false;
		const visibleCats = getVisibleCategories();
		const count = visibleCats.filter((c) => selectedCategoryIds.has(c.category_id)).length;
		return count > 0 && count < visibleCats.length;
	}

	async function runGroupAutoAssign(option: string) {
		if (!selectedMonth || !selectedGroupId || isAssigningInProgress) return;
		isAssigningInProgress = true;

		const monthStr = selectedMonth;
		const groupId = selectedGroupId;
		const groupCats = categories.filter((c) => c.group_id === groupId && !c.hidden && !c.deleted);
		const groupSettings = getGroupCompanionSettings(groupCats);

		// If using 'underfunded', handle it with group target distribution. If no group target is defined, do nothing (do not fallback to individual category targets)
		if (option === 'underfunded') {
			if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
				let currentlyAssigned = 0;
				groupCats.forEach((cat) => {
					const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
					if (b) currentlyAssigned += b.budgeted;
				});

				const amountNeeded = Math.max(0, groupSettings.groupTargetAmount - currentlyAssigned);
				if (amountNeeded > 0) {
					const newTotalBudget = currentlyAssigned + amountNeeded;
					const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';

					// 1. Capture old states
					const updates: HistorySubUpdate[] = [];
					for (const cat of groupCats) {
						const oldBudget = budgetLookupMap.get(`${cat.category_id}_${monthStr}`)?.budgeted || 0;
						updates.push({
							category_id: cat.category_id,
							month: 'note',
							oldNote: cat.note,
							categoryName: cat.name
						});
						updates.push({
							category_id: cat.category_id,
							month: monthStr,
							oldBudgeted: oldBudget,
							categoryName: cat.name
						});
					}

					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);

					// 2. Capture new states
					for (const update of updates) {
						if (update.month === 'note') {
							const latestCat = await db.categories.get(update.category_id);
							update.newNote = latestCat?.note;
						} else {
							const newBudget =
								budgetLookupMap.get(`${update.category_id}_${monthStr}`)?.budgeted || 0;
							update.newBudgeted = newBudget;
						}
					}

					historyManager.pushAction({
						description: `Group Target Auto-Assign "Underfunded" for "${groupName}" in ${formatMonthHeader(monthStr)}: +$${amountNeeded.toFixed(2)}`,
						updates
					});
				}
			}
			isAssigningInProgress = false;
			return;
		}

		// If using 'reduce_overfunding', reduce collective group budget down to target. If no group target is defined, do nothing (do not fallback to individual category targets)
		if (option === 'reduce_overfunding') {
			if (groupSettings.groupTargetType && groupSettings.groupTargetAmount !== null) {
				let currentlyAssigned = 0;
				groupCats.forEach((cat) => {
					const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
					if (b) currentlyAssigned += b.budgeted;
				});

				const overfunding = Math.max(0, currentlyAssigned - groupSettings.groupTargetAmount);
				if (overfunding > 0) {
					const newTotalBudget = currentlyAssigned - overfunding;
					const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';

					// 1. Capture old states
					const updates: HistorySubUpdate[] = [];
					for (const cat of groupCats) {
						const oldBudget = budgetLookupMap.get(`${cat.category_id}_${monthStr}`)?.budgeted || 0;
						updates.push({
							category_id: cat.category_id,
							month: 'note',
							oldNote: cat.note,
							categoryName: cat.name
						});
						updates.push({
							category_id: cat.category_id,
							month: monthStr,
							oldBudgeted: oldBudget,
							categoryName: cat.name
						});
					}

					await applyGroupBudgetAndDistribute(groupId, monthStr, newTotalBudget, groupName);

					// 2. Capture new states
					for (const update of updates) {
						if (update.month === 'note') {
							const latestCat = await db.categories.get(update.category_id);
							update.newNote = latestCat?.note;
						} else {
							const newBudget =
								budgetLookupMap.get(`${update.category_id}_${monthStr}`)?.budgeted || 0;
							update.newBudgeted = newBudget;
						}
					}

					historyManager.pushAction({
						description: `Group Target Auto-Assign "Reduce Overfunding" for "${groupName}" in ${formatMonthHeader(monthStr)}: -$${overfunding.toFixed(2)}`,
						updates
					});
				}
			}
			isAssigningInProgress = false;
			return;
		}

		// Otherwise, iterate through all sub-categories and apply standard auto-assign
		const historyUpdates: any[] = [];
		const updatesToApply: any[] = [];
		for (const cat of groupCats) {
			const catId = cat.category_id;
			const assignedValue = calculateAutoAssign(catId, monthStr, option as any);
			let finalValue = assignedValue;

			if (option === 'underfunded') {
				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const currentAmount = currBudget ? currBudget.budgeted : 0;
				finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
			} else if (option === 'reduce_overfunding') {
				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const currentAmount = currBudget ? currBudget.budgeted : 0;
				finalValue = parseFloat((currentAmount - assignedValue).toFixed(2));
			}

			const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
			const oldValue = currBudget ? currBudget.budgeted : 0;

			if (Math.abs(finalValue - oldValue) > 0.001) {
				const update = {
					category_id: catId,
					month: monthStr,
					oldBudgeted: oldValue,
					newBudgeted: finalValue,
					categoryName: cat.name
				};
				historyUpdates.push(update);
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
		}

		if (historyUpdates.length > 0) {
			const formattedOption = option.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
			historyManager.pushAction({
				description: `Group Auto-Assign "${formattedOption}" for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}`,
				updates: historyUpdates
			});
			syncManager.addLog(
				`Group Auto-Assign completed for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}!`,
				'success'
			);
		}

		// If group was locked, we should update the lock total note so it doesn't break
		if (isGroupBudgeted(groupId, monthStr)) {
			let currentlyAssigned = 0;
			groupCats.forEach((cat) => {
				const b = budgetLookupMap.get(`${cat.category_id}_${monthStr}`);
				if (b) currentlyAssigned += b.budgeted;
			});
			const groupName = groups.find((g) => g.group_id === groupId)?.name || 'Group';
			await enableGroupBudget(groupId, monthStr, currentlyAssigned, groupName);
		}

		isAssigningInProgress = false;
	}

	async function runAutoAssign(
		option:
			| 'underfunded'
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
		const historyUpdates: {
			category_id: string;
			month: string;
			oldBudgeted: number;
			newBudgeted: number;
			categoryName: string;
		}[] = [];
		const updatesToApply: any[] = [];

		try {
			syncManager.addLog(
				`Starting bulk Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`,
				'info'
			);

			for (const catId of catsToProcess) {
				const category = categories.find((c) => c.category_id === catId);
				if (!category) continue;

				if (isGroupBudgeted(category.group_id, monthStr)) {
					continue;
				}

				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === 'underfunded') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
				} else if (option === 'reduce_overfunding') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount - assignedValue).toFixed(2));
				}

				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;

				if (Math.abs(finalValue - oldValue) > 0.001) {
					historyUpdates.push({
						category_id: catId,
						month: monthStr,
						oldBudgeted: oldValue,
						newBudgeted: finalValue,
						categoryName: category.name
					});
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

			if (historyUpdates.length > 0) {
				const formattedOption = option.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

				historyManager.pushAction({
					description: `Bulk Auto-Assign "${formattedOption}" for ${historyUpdates.length} categories in ${formatMonthHeader(monthStr)}`,
					updates: historyUpdates
				});
			}

			syncManager.addLog(
				`Bulk Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`,
				'success'
			);
		} catch (err: any) {
			syncManager.addLog(`Auto-Assign error: ${err.message}`, 'error');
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

		const catsToProcess = categories
			.filter((c) => !c.hidden && !c.deleted && c.group_id !== 'internal')
			.map((c) => c.category_id);
		const historyUpdates: {
			category_id: string;
			month: string;
			oldBudgeted: number;
			newBudgeted: number;
			categoryName: string;
		}[] = [];
		const updatesToApply: any[] = [];

		try {
			syncManager.addLog(
				`Starting header Auto-Assign for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)} using "${option}"`,
				'info'
			);

			for (const catId of catsToProcess) {
				const category = categories.find((c) => c.category_id === catId);
				if (!category) continue;

				if (isGroupBudgeted(category.group_id, monthStr)) {
					continue;
				}

				const assignedValue = calculateAutoAssign(catId, monthStr, option);
				let finalValue = assignedValue;
				if (option === 'underfunded') {
					const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
					const currentAmount = currBudget ? currBudget.budgeted : 0;
					finalValue = parseFloat((currentAmount + assignedValue).toFixed(2));
				}

				const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
				const oldValue = currBudget ? currBudget.budgeted : 0;

				if (Math.abs(finalValue - oldValue) > 0.001) {
					historyUpdates.push({
						category_id: catId,
						month: monthStr,
						oldBudgeted: oldValue,
						newBudgeted: finalValue,
						categoryName: category.name
					});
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

			if (historyUpdates.length > 0) {
				const formattedOption = option.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

				historyManager.pushAction({
					description: `Header Auto-Assign "${formattedOption}" in ${formatMonthHeader(monthStr)}: ${historyUpdates.length} categories`,
					updates: historyUpdates
				});
			}

			syncManager.addLog(
				`Header Auto-Assign completed for ${catsToProcess.length} categories in ${formatMonthHeader(monthStr)}!`,
				'success'
			);
		} catch (err: any) {
			syncManager.addLog(`Header Auto-Assign error: ${err.message}`, 'error');
		} finally {
			isAssigningInProgress = false;
		}
	}
</script>

<svelte:head>
	<title>Advanced Plan for YNAB</title>
</svelte:head>

<svelte:window
	onmousedowncapture={handleWindowMousedownCapture}
	onclick={(e) => {
		if (activeRtaPopupMonth !== null) {
			const target = e.target as HTMLElement;
			if (!target.closest('[data-rta-container]')) {
				activeRtaPopupMonth = null;
			}
		}
		if (activeAssignModalMonth !== null) {
			const target = e.target as HTMLElement;
			if (!target.closest('[data-rta-container]')) {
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
		if (showThemeMenu) {
			const target = e.target as HTMLElement;
			if (!target.closest('[data-theme-container]')) {
				showThemeMenu = false;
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
			} else if (showThemeMenu) {
				e.preventDefault();
				showThemeMenu = false;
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
	class="ynab-advanced-plan-root absolute inset-0 overflow-hidden bg-ynab-bg-cards-container font-sans text-slate-100 {isEditingNote
		? 'is-editing-note'
		: ''}"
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
	<!-- MAIN BUDGET SPREADSHEET GRID HEADER -->
	<div class="flex flex-col border-b border-slate-800/80 bg-ynab-bg-header-bar">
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
						onclick={() => stepMonth(-1)}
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
							onclick={toggleMonthPicker}
							class="budget-header-calendar-date-button"
							style="width: 100%; display: flex; justify-content: center; align-items: center; gap: 4px;"
							type="button"
						>
							{anchorMonthStr ? formatMonthHeader(anchorMonthStr) : 'Select Month'}
							<svg class="ynab-new-icon" width="12" height="12">
								<use href="#icon_sprite_caret_down"></use>
							</svg>
						</button>
					</div>

					<button
						onclick={() => stepMonth(1)}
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
							class="modal absolute top-full left-1/2 z-50 mt-3 -translate-x-1/2 select-none"
							role="dialog"
							aria-modal="true"
							style="display: block; width: 224px; position: absolute !important; opacity: 1 !important; transform: scale(1) !important; pointer-events: auto !important; z-index: 50 !important;"
						>
							<div class="ynab-calendar">
								<div class="month-picker">
									<!-- Year selector -->
									<div class="month-picker-years">
										<div class="month-picker-years-item month-picker-prev-year">
											<button
												onclick={prevPickerYear}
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
										<div class="month-picker-years-item month-picker-selected-year">
											{pickerYear}
										</div>
										<div class="month-picker-years-item month-picker-next-year">
											<button
												onclick={nextPickerYear}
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
												onclick={() => !isDisabled && selectMonth(mStr)}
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
						onclick={jumpToCurrentMonth}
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
					class="relative hidden h-10 flex-1 items-center rounded-xl px-4 text-xs transition-all duration-150 select-none sm:flex"
					style="background-color: var(--backgroundSecondary, rgba(0, 0, 0, 0.05)); border: 1px solid var(--separatorStandard, rgba(0, 0, 0, 0.1));"
					onmousedown={handleScrubberStart}
					onmouseenter={() => (isHoveringSlider = true)}
					onmouseleave={() => {
						isHoveringSlider = false;
						hoveredMonthVal = null;
					}}
					onmousemove={handleSliderMouseMove}
				>
					{#if scrubberMax > 0}
						<div class="flex w-full items-center gap-3">
							<span
								class="text-[12px] font-semibold whitespace-nowrap text-[color:var(--labelPrimary)] opacity-60 select-none"
							>
								{formatMonthHeader(allMonths[0])}
							</span>

							<div class="relative flex h-2 flex-1 items-center">
								<input
									type="range"
									min="0"
									max={scrubberMax}
									value={sliderValue === -1 ? 0 : sliderValue}
									oninput={(e) => {
										const val = parseInt(e.currentTarget.value);
										const targetMonth = allMonths[val];
										anchorMonthStr = targetMonth;
										if (selectedMonth) {
											selectedMonth = targetMonth;
										}
										budgetRepository.ensureMonthLoaded(targetMonth);
										scrollToMonth(targetMonth, 'auto');
									}}
									class="month-scrubber-slider py-1.5 focus:outline-none"
								/>
							</div>

							<span
								class="text-[12px] font-semibold whitespace-nowrap text-[color:var(--labelPrimary)] opacity-60 select-none"
							>
								{formatMonthHeader(allMonths[allMonths.length - 1])}
							</span>
						</div>
					{/if}

					<!-- Hover Month Tooltip -->
					{#if isHoveringSlider && hoveredMonthVal}
						<div
							class="pointer-events-none absolute top-full z-50 mt-2 flex -translate-x-1/2 transform items-center gap-1.5 rounded-md border border-[color:var(--separatorStrong,#334155)] bg-[color:var(--backgroundPrimary,#0f172a)] px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap text-[color:var(--labelPrimary,#f1f5f9)] shadow-lg"
							style="left: {hoverTooltipX}px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15), 0 2px 4px rgba(0, 0, 0, 0.1);"
						>
							<Calendar class="h-3.5 w-3.5 text-indigo-400" />
							<span>{hoveredMonthVal}</span>
						</div>
					{/if}
				</div>
			</div>

			<!-- Right: Quick Actions -->
			<div class="flex items-center justify-end gap-4" role="cell">
				<span
					class="undo-redo-container js-undo-redo-container flex items-center gap-1"
					style="display: inline-flex !important; align-items: center !important; gap: 4px !important;"
				>
					<button
						disabled={!canUndo}
						onclick={undo}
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
						onclick={redo}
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
						onclick={triggerRecentMoves}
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
					onclick={() => (showSettingsModal = true)}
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
					style="min-width: {visibleMonths.length * $animatedMonthWidth +
						categoryColumnWidth +
						(inspectorMonth ? activeInspectorWidth : 0)}px;"
				>
					<colgroup>
						<col style="width: {categoryColumnWidth}px;" />
						{#each visibleMonths as mDate (mDate)}
							<col style="width: {($animatedMonthWidth * 135) / 350}px;" />
							<col style="width: {($animatedMonthWidth * 95) / 350}px;" />
							<col style="width: {($animatedMonthWidth * 120) / 350}px;" />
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
									<div class="relative w-full font-normal text-slate-200 normal-case select-text">
										<Search class="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
										<input
											type="text"
											placeholder="Filter categories..."
											bind:value={searchQuery}
											style="border-color: var(--color-indigo-400, #818cf8);"
											class="w-full rounded-lg border bg-slate-900/50 py-1.5 pr-7 pl-8 text-[12px] placeholder-slate-500 transition focus:border-indigo-400 focus:outline-none"
										/>
										{#if searchQuery}
											<button
												onclick={() => (searchQuery = '')}
												class="absolute top-2.5 right-2 text-slate-400 hover:text-slate-200"
											>
												<X class="h-3.5 w-3.5" />
											</button>
										{/if}
									</div>
								</div>
							</th>

							{#each visibleMonths as mDate, mIdx (mDate)}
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
													? 'text-indigo-400'
													: 'text-slate-100'}">{formatMonthHeader(mDate)}</span
											>
											{#if isCurrent}
												<span
													class="py-0.2 rounded border border-indigo-500/30 bg-indigo-500/20 px-1.5 text-[9px] font-extrabold tracking-wider text-indigo-300 uppercase shadow-sm shadow-indigo-500/10"
													>Current</span
												>
											{/if}
										</div>

										<!-- Ready to Assign Badge & Popup -->
										{#if rtaBreakdowns[mDate]}
											{@const breakdown = rtaBreakdowns[mDate]}
											<div
												class="relative flex w-full flex-col items-center px-2"
												data-rta-container
											>
												<div class="budget-header-item budget-header-totals relative w-full">
													<div class="flex w-full items-stretch gap-1.5">
														<!-- Total RTA Card -->
														{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only'}
															<div
																class="to-be-budgeted {breakdown.total > 0
																	? 'is-positive'
																	: breakdown.total < 0
																		? 'is-negative'
																		: 'is-zero'} relative flex-1 cursor-pointer"
																onclick={(e) => toggleRtaPopup(mDate, e)}
																role="button"
																tabindex="0"
																onkeydown={(e) => {
																	if (e.key === 'Enter' || e.key === ' ') {
																		e.preventDefault();
																		toggleRtaPopup(mDate, e);
																	}
																}}
																title={breakdown.hasScheduledDot
																	? 'Includes scheduled transactions (planning)'
																	: ''}
															>
																{#if breakdown.hasScheduledDot}
																	<span class="scheduled-indicator-dot"></span>
																{/if}
																<div class="to-be-budgeted-heading-wrapper">
																	<h1 id="rta-heading-total-{mDate}">
																		<div class="to-be-budgeted-amount select-none">
																			<span
																				class="user-data currency {breakdown.total > 0
																					? 'positive'
																					: breakdown.total < 0
																						? 'negative'
																						: 'zero'} tabular-nums"
																			>
																				<bdi>{breakdown.total < 0 ? '-' : ''}$</bdi>{formatCurrency(
																					Math.abs(breakdown.total)
																				)}
																			</span>
																			<svg
																				class="ynab-new-icon"
																				width="10"
																				height="10"
																				aria-hidden="true"
																			>
																				<use href="#icon_sprite_info_circle_fill"></use>
																			</svg>
																		</div>
																		<div class="to-be-budgeted-label select-none">
																			Ready to Assign
																		</div>
																	</h1>
																</div>
															</div>
														{/if}

														<!-- Rollover RTA Card -->
														{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only'}
															<div
																class="to-be-budgeted {breakdown.rolloverRta > 0
																	? 'is-positive'
																	: breakdown.rolloverRta < 0
																		? 'is-negative'
																		: 'is-zero'} relative flex-1 cursor-pointer"
																onclick={(e) => toggleRtaPopup(mDate, e)}
																role="button"
																tabindex="0"
																onkeydown={(e) => {
																	if (e.key === 'Enter' || e.key === ' ') {
																		e.preventDefault();
																		toggleRtaPopup(mDate, e);
																	}
																}}
																title={breakdown.hasScheduledDot
																	? 'Includes scheduled transactions (planning)'
																	: ''}
															>
																{#if breakdown.hasScheduledDot}
																	<span class="scheduled-indicator-dot"></span>
																{/if}
																<div class="to-be-budgeted-heading-wrapper">
																	<h1 id="rta-heading-rollover-{mDate}">
																		<div class="to-be-budgeted-amount select-none">
																			<span
																				class="user-data currency {breakdown.rolloverRta > 0
																					? 'positive'
																					: breakdown.rolloverRta < 0
																						? 'negative'
																						: 'zero'} tabular-nums"
																			>
																				<bdi>{breakdown.rolloverRta < 0 ? '-' : ''}$</bdi
																				>{formatCurrency(Math.abs(breakdown.rolloverRta))}
																			</span>
																			<svg
																				class="ynab-new-icon"
																				width="10"
																				height="10"
																				aria-hidden="true"
																			>
																				<use href="#icon_sprite_info_circle_fill"></use>
																			</svg>
																		</div>
																		<div class="to-be-budgeted-label select-none">Rollover RTA</div>
																	</h1>
																</div>
															</div>
														{/if}
													</div>

													{#if activeRtaPopupMonth === mDate}
														<div
															id="rta-popup-{mDate}"
															transition:fade={{ duration: 100 }}
															class="ynab-multimonth-note-popover absolute {rtaPopupShowTransactions
																? 'showing-transactions'
																: ''}"
															style="display: block !important; position: absolute !important;"
															onwheel={handleModalTableWheel}
														>
															<div class="rta-popup-inner" style="overflow: hidden; width: 100%;">
																<div
																	class="rta-popup-wrapper"
																	style="width: 200%; transform: translateX({rtaPopupShowTransactions
																		? '-50%'
																		: '0'}); display: flex; transition: transform 0.25s ease-in-out;"
																>
																	<!-- PANEL 1: BREAKDOWN -->
																	<div
																		class="rta-popup-panel"
																		style="width: 50%; flex-shrink: 0; box-sizing: border-box;"
																	>
																		<div
																			class="flex w-full flex-col space-y-3.5 text-left font-sans select-none"
																		>
																			<div
																				class="flex items-center justify-between border-b border-slate-850 pb-2.5"
																			>
																				<span
																					class="font-sans text-[11px] font-extrabold tracking-wider text-indigo-400 uppercase"
																					>RTA Breakdown & Rollover</span
																				>
																				<button
																					type="button"
																					onclick={(e) => {
																						e.stopPropagation();
																						activeRtaPopupMonth = null;
																					}}
																					class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
																				>
																					<X class="h-3.5 w-3.5" />
																				</button>
																			</div>

																			<div class="flex flex-col space-y-3 text-xs text-slate-350">
																				<div class="flex items-center justify-between">
																					<span class="relative pr-4 font-medium">
																						Left over from {breakdown.prevMonthStr}
																						{#if breakdown.hasScheduledDot && Math.abs(breakdown.leftover - (breakdown.nativeLeftover ?? 0)) > 0.001}
																							<span
																								class="scheduled-indicator-dot"
																								style="top: 4px !important; right: 0px !important;"
																							></span>
																						{/if}
																					</span>
																					<span class="font-mono font-bold text-slate-200">
																						{breakdown.leftover < 0 ? '-' : ''}${formatCurrency(
																							Math.abs(breakdown.leftover)
																						)}
																					</span>
																				</div>
																				{#if breakdown.overspendingPrev > 0}
																					<div class="flex items-center justify-between">
																						<span class="font-medium"
																							>Overspending in {breakdown.prevMonthStr}</span
																						>
																						<span class="text-rose-405 font-mono font-bold">
																							-${formatCurrency(breakdown.overspendingPrev)}
																						</span>
																					</div>
																				{/if}
																				<div class="flex items-center justify-between">
																					<span class="font-medium">Assigned this month</span>
																					<span class="font-mono font-bold text-slate-200">
																						-${formatCurrency(breakdown.assignedThis)}
																					</span>
																				</div>

																				<!-- Rollover RTA Highlight -->
																				{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only'}
																					<div
																						class="flex items-center justify-between rounded-lg border border-indigo-500/10 bg-indigo-500/5 px-2 py-1.5"
																					>
																						<span class="font-bold text-indigo-300"
																							>Rollover RTA</span
																						>
																						<span class="font-mono font-bold text-indigo-400">
																							{breakdown.rolloverRta < 0
																								? `-$${formatCurrency(Math.abs(breakdown.rolloverRta))}`
																								: `$${formatCurrency(breakdown.rolloverRta)}`}
																						</span>
																					</div>
																				{/if}

																				<div
																					class="flex items-center justify-between border-t border-slate-800/40 pt-1"
																				>
																					<span class="relative pr-4 font-medium">
																						Inflow this month
																						{#if breakdown.hasScheduledDot && (breakdown.scheduledInflow ?? 0) > 0}
																							<span
																								class="scheduled-indicator-dot"
																								style="top: 4px !important; right: 0px !important;"
																							></span>
																						{/if}
																					</span>
																					{#if breakdown.inflow > 0}
																						<button
																							type="button"
																							onclick={(e) => {
																								e.stopPropagation();
																								loadRtaInflowTransactions(mDate);
																							}}
																							class="hover:text-emerald-350 cursor-pointer border-0 bg-transparent p-0 font-mono font-bold text-emerald-400 underline transition"
																						>
																							+${formatCurrency(breakdown.inflow)}
																						</button>
																					{:else}
																						<span class="font-mono font-bold text-emerald-400">
																							+${formatCurrency(breakdown.inflow)}
																						</span>
																					{/if}
																				</div>
																				<div class="flex items-center justify-between">
																					<span class="font-medium">Assigned in future months</span>
																					<span class="font-mono font-bold text-slate-200">
																						-${formatCurrency(breakdown.assignedFuture)}
																					</span>
																				</div>
																			</div>

																			{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only'}
																				<div
																					class="flex items-center justify-between border-t border-slate-850 pt-3 select-text"
																				>
																					<span
																						class="font-sans text-[12.5px] font-extrabold text-slate-200"
																						>Total RTA</span
																					>
																					<span
																						class="font-mono text-[14.5px] font-black {breakdown.total >
																						0
																							? 'text-emerald-400'
																							: breakdown.total === 0
																								? 'text-slate-400'
																								: 'text-rose-400'}"
																					>
																						{breakdown.total < 0
																							? `-$${formatCurrency(Math.abs(breakdown.total))}`
																							: `$${formatCurrency(breakdown.total)}`}
																					</span>
																				</div>
																			{/if}
																		</div>
																	</div>

																	<!-- PANEL 2: TRANSACTIONS LIST -->
																	<div
																		class="rta-popup-panel"
																		style="width: 50%; flex-shrink: 0; box-sizing: border-box; display: flex; flex-direction: column; height: 100%;"
																	>
																		<div class="flex h-full w-full flex-col text-left font-sans">
																			<div class="flex items-center justify-between pb-2">
																				<button
																					type="button"
																					onclick={(e) => {
																						e.stopPropagation();
																						rtaPopupShowTransactions = false;
																					}}
																					class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[11px] font-extrabold tracking-wider text-indigo-400 uppercase transition hover:text-indigo-300"
																				>
																					<ArrowLeft class="h-3.5 w-3.5" />
																					Back
																				</button>
																				<button
																					type="button"
																					onclick={(e) => {
																						e.stopPropagation();
																						activeRtaPopupMonth = null;
																					}}
																					class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
																				>
																					<X class="h-3.5 w-3.5" />
																				</button>
																			</div>

																			<div
																				class="flex-1 space-y-2 pr-1 text-xs"
																				style="overflow: visible !important; max-height: none !important;"
																			>
																				{#if rtaPopupLoading}
																					<div
																						class="flex animate-pulse flex-col items-center justify-center py-12 text-center"
																					>
																						<RefreshCw
																							class="mb-2 h-5 w-5 animate-spin text-[color:var(--labelSecondary)]"
																						/>
																						<p
																							class="text-[10px] font-semibold text-[color:var(--labelSecondary)]"
																						>
																							Loading transactions...
																						</p>
																					</div>
																				{:else if rtaPopupTransactions.length === 0}
																					<div
																						class="flex flex-col items-center justify-center py-12 text-center"
																					>
																						<p
																							class="text-xs font-semibold text-[color:var(--labelSecondary)]"
																						>
																							No Inflow Transactions
																						</p>
																					</div>
																				{:else}
																					<div
																						class="ynab-table-wrapper"
																						style="max-height: 220px !important; overflow-y: auto !important; overscroll-behavior: contain !important;"
																					>
																						<table class="ynab-table ynab-table-5-col">
																							<colgroup>
																								<col style="width: 20%;" />
																								<col style="width: 20%;" />
																								<col style="width: 20%;" />
																								<col style="width: 20%;" />
																								<col style="width: 20%;" />
																							</colgroup>
																							<thead class="ynab-table-head">
																								<tr class="ynab-table-row">
																									<th class="ynab-table-col user-data">Account</th>
																									<th class="ynab-table-col user-data is-sorting"
																										>Date</th
																									>
																									<th class="ynab-table-col user-data">Payee</th>
																									<th class="ynab-table-col user-data">Memo</th>
																									<th class="ynab-table-col user-data amount-column"
																										>Amount</th
																									>
																								</tr>
																							</thead>
																							<tbody class="ynab-table-body">
																								{#each rtaPopupTransactions as tx (tx.id || `${tx.accountName}_${tx.date}_${tx.amount}`)}
																									<tr
																										class="budget-activity ynab-table-row {tx.id
																											? 'cursor-pointer'
																											: ''} {tx.isScheduled
																											? 'italic opacity-60'
																											: ''}"
																										onclick={() => handleRtaTransactionClick(tx)}
																										title={tx.id
																											? 'Click to view in YNAB register'
																											: ''}
																									>
																										<td
																											class="ynab-table-col user-data account-column"
																											title={tx.accountName}>{tx.accountName}</td
																										>
																										<td class="ynab-table-col user-data date-column"
																											>{formatDateDisplay(tx.date)}</td
																										>
																										<td
																											class="ynab-table-col user-data"
																											title={cleanPayeeName(tx.payee)}
																											>{cleanPayeeName(tx.payee)}</td
																										>
																										<td
																											class="ynab-table-col user-data"
																											title={tx.memo}>{tx.memo}</td
																										>
																										<td
																											class="ynab-table-col user-data amount-column {tx.amount <
																											0
																												? 'negative'
																												: tx.amount > 0
																													? 'positive'
																													: ''}"
																											title="{tx.amount < 0
																												? '-'
																												: ''}${formatCurrency(Math.abs(tx.amount))}"
																										>
																											{tx.amount < 0 ? '-' : ''}<bdi>$</bdi
																											>{formatCurrency(Math.abs(tx.amount))}
																										</td>
																									</tr>
																								{/each}
																							</tbody>
																						</table>
																					</div>
																				{/if}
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
															>
																<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
															</svg>
														</div>
													{/if}
												</div>
											</div>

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
															transition:fade={{ duration: 100 }}
															class="modal ynab-assign-modal centered-popover absolute top-full z-30 mt-3.5 w-80 text-left font-sans select-none"
															role="dialog"
															aria-modal="true"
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.underfunded
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.underfunded >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.assigned_last
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.assigned_last >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.spent_last
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.spent_last >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.avg_assigned
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.avg_assigned >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.avg_spent
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.avg_spent >
																								0
																									? 'positive'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
																					title="Want to start from zero? Set the available amounts of all of your categories to $0.00, making the funds ready to assign. It's like a mini Fresh Start!"
																					type="button"
																					onclick={() =>
																						runMonthAutoAssign(mDate, 'reset_available')}
																				>
																					<div>Reset Available Amounts</div>
																					<div>
																						<strong
																							class="user-data"
																							title="${formatCurrency(
																								Math.abs(headerAutoAssignTotals.reset_available)
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.reset_available !==
																								0
																									? 'negative'
																									: 'zero'}"
																							>
																								<bdi
																									>{headerAutoAssignTotals.reset_available < 0
																										? '-'
																										: ''}$</bdi
																								>{formatCurrency(
																									Math.abs(headerAutoAssignTotals.reset_available)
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
																							title="${formatCurrency(
																								headerAutoAssignTotals.reset_assigned
																							)}"
																						>
																							<span
																								class="user-data currency tabular-nums {headerAutoAssignTotals.reset_assigned !==
																								0
																									? 'negative'
																									: 'zero'}"
																							>
																								<bdi>$</bdi>{formatCurrency(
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
															transition:fade={{ duration: 100 }}
															class="ynab-multimonth-note-popover absolute top-full z-30 mt-3.5 flex w-72 flex-col space-y-3.5 rounded-2xl border border-slate-800 bg-ynab-bg-popover/95 p-4 text-left font-sans shadow-2xl backdrop-blur-xl select-none"
															role="dialog"
															aria-modal="true"
															style="display: block !important; position: absolute !important;"
															onwheel={handleNotePopupWheel}
														>
															<div class="modal-content">
																<textarea
																	class="ember-text-area ember-view user-data border-slate-750 h-24 w-full resize-none rounded-lg border bg-slate-900 p-2.5 text-xs text-slate-100 transition-colors outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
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
																	class="ynab-button primary rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-500"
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
							class="border-b border-slate-800 bg-ynab-bg-even-header text-[9px] font-bold text-slate-400 uppercase select-none"
						>
							{#each visibleMonths as mDate, mIdx (mDate)}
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
											class="block pr-2 text-xs font-medium tracking-wider text-slate-455 uppercase select-none"
											>Assigned</span
										>
									</div>
									{#if monthStats[mDate]}
										<div class="mt-1.5 w-full pr-2 text-right">
											<span
												class="currency text-sm font-bold text-[color:var(--labelHeading)] tabular-nums select-all"
											>
												{monthStats[mDate].budgeted < 0 ? '-' : ''}<bdi>$</bdi>{formatCurrency(
													Math.abs(monthStats[mDate].budgeted)
												)}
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
										class="mb-1 block pr-[2px] text-right text-xs font-medium tracking-wider text-slate-455 uppercase"
										>Activity</span
									>
									{#if monthStats[mDate]}
										<div class="mt-1.5 flex w-full items-center justify-end pr-[2px] text-right">
											<span
												class="currency tabular-nums {monthStats[mDate].activity < 0
													? 'zero'
													: ''} text-sm font-bold text-[color:var(--labelHeading)]"
											>
												<bdi>{monthStats[mDate].activity < 0 ? '-' : ''}$</bdi>{formatCurrency(
													Math.abs(monthStats[mDate].activity)
												)}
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
										class="mb-1 block pr-3 text-right text-xs font-medium tracking-wider text-slate-455 uppercase"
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
												{val < 0 ? '-' : ''}${formatCurrency(Math.abs(val))}
											</div>
										</div>
									{/if}
								</th>

								{@const isInspectorVisible = inspectorMonth === mDate}
								<th
									class="ynab-inspector-cell sticky border-slate-800 text-left {solidBg} relative align-middle select-text {isInspectorVisible
										? 'z-20 overflow-visible border-r-4 border-r-slate-800'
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
									<aside
										class="budget-inspector absolute top-full left-0 z-20 flex flex-col space-y-4 overflow-y-auto border-r-4 border-b border-slate-800 p-4.5 font-sans text-xs leading-normal font-normal text-slate-350 !normal-case shadow-2xl select-text"
										style="width: {maxInspectorWidth}px; max-width: {maxInspectorWidth}px; height: {tableWrapperHeight -
											tableHeaderHeight}px; max-height: {tableWrapperHeight -
											tableHeaderHeight}px; opacity: {activeInspectorWidth /
											maxInspectorWidth}; pointer-events: {selectedCategoryIds.size > 0 ||
										selectedGroupId
											? 'auto'
											: 'none'}; clip-path: inset(0px {Math.max(
											0,
											maxInspectorWidth - activeInspectorWidth
										)}px 0px 0px); will-change: opacity, clip-path; background-color: var(--backgroundGroupedPrimary, var(--bg-inspector, #f6f7f8));"
									>
										{#if inspectorGroupId}
											<!-- State C: Group Inspector -->
											{@const groupCats = categories.filter(
												(c) => c.group_id === inspectorGroupId && !c.hidden && !c.deleted
											)}
											{@const groupSettings = getGroupCompanionSettings(groupCats)}
											{@const currentGroup = groups.find((g) => g.group_id === inspectorGroupId)}
											<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3">
												<div class="flex items-center justify-between">
													<div class="text-[10px] font-bold text-indigo-400">
														Category Group Inspector
													</div>
													<button
														type="button"
														onclick={(e) => {
															e.stopPropagation();
															handleCancelSelection();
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
														onclick={(e) => {
															if (
																currentGroup &&
																currentGroup.group_id !== 'hidden_group_virtual'
															) {
																e.stopPropagation();
																openEditCategoryModal(
																	currentGroup.group_id,
																	currentGroup.name,
																	e.currentTarget,
																	true,
																	!!currentGroup.hidden
																);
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
																	openEditCategoryModal(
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
												class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"
											>
												<button
													type="button"
													onclick={() => (isTargetSectionOpen = !isTargetSectionOpen)}
													class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"
												>
													<div
														class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"
													>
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
															<div
																class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
															>
																<div class="space-y-1">
																	<h5 class="text-xs font-bold text-slate-350">No Group Target</h5>
																	<p class="text-[11px] leading-normal font-medium text-slate-500">
																		Set a target to manage this entire group's funding goals
																		together.
																	</p>
																</div>
																<button
																	type="button"
																	onclick={() => (editingGroupTarget = true)}
																	class="bg-indigo-550/10 cursor-pointer rounded-lg border border-indigo-500/35 px-3 py-1.5 text-[10.5px] font-bold text-indigo-400 transition hover:bg-indigo-500/20"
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
																		class="mb-1 block text-[10px] font-bold text-slate-400"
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
																		<label
																			for="groupTargetAmount"
																			class="mb-1 block text-[10px] font-bold text-slate-400"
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
																					await saveGroupSettings(inspectorGroupId!, {
																						targetType:
																							groupTargetTypeInput === 'none'
																								? null
																								: (groupTargetTypeInput as any),
																						targetAmount:
																							groupTargetTypeInput === 'none'
																								? null
																								: parseFloat(groupTargetAmountInput) || 0
																					});
																					await new Promise((resolve) => setTimeout(resolve, 150));
																					editingGroupTarget = false;
																					isSavingTarget = false;
																				}
																			}}
																			class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 disabled:opacity-60"
																			placeholder="0.00"
																		/>
																	</div>
																{/if}

																<div class="flex items-center space-x-2 pt-2">
																	<button
																		type="button"
																		onclick={async () => {
																			isSavingTarget = true;
																			await saveGroupSettings(inspectorGroupId!, {
																				targetType:
																					groupTargetTypeInput === 'none'
																						? null
																						: (groupTargetTypeInput as any),
																				targetAmount:
																					groupTargetTypeInput === 'none'
																						? null
																						: parseFloat(groupTargetAmountInput) || 0
																			});
																			await new Promise((resolve) => setTimeout(resolve, 150));
																			editingGroupTarget = false;
																			isSavingTarget = false;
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
																	<span class="text-xs font-semibold text-slate-400"
																		>{groupSettings.groupTargetType}</span
																	>
																	<span class="font-mono text-xs font-bold text-indigo-400"
																		>${formatCurrency(groupSettings.groupTargetAmount || 0)}</span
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
												class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"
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
													<div
														transition:slide={{ duration: 150 }}
														class="flex flex-col space-y-3.5 pt-0.5"
													>
														<!-- Group 1: Underfunded -->
														{#if !isCalculatingTotals && autoAssignOptionTotals.underfunded > 0}
															<div class="flex flex-col">
																<button
																	type="button"
																	onclick={() => runGroupAutoAssign('underfunded')}
																	disabled={isAssigningInProgress}
																	class="from-indigo-550 hover:to-violet-550 flex w-full cursor-pointer items-center justify-between rounded-xl border border-indigo-500/35 bg-gradient-to-r to-violet-600 px-3.5 py-2.5 text-[11px] font-black tracking-wider text-slate-100 uppercase shadow-md shadow-indigo-950/35 transition duration-150 hover:scale-[1.01] hover:from-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>Underfunded</span>
																	<span
																		class="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-100"
																		>${formatCurrency(autoAssignOptionTotals.underfunded)}</span
																	>
																</button>
															</div>
														{/if}

														<!-- Group 2: History Logic -->
														<div class="flex flex-col space-y-1.5">
															{#each [{ id: 'assigned_last', label: 'Assigned Last Month' }, { id: 'spent_last', label: 'Spent Last Month' }, { id: 'avg_assigned', label: 'Average Assigned' }, { id: 'avg_spent', label: 'Average Spent' }] as opt (opt.id)}
																<button
																	type="button"
																	onclick={() => runGroupAutoAssign(opt.id)}
																	disabled={isAssigningInProgress}
																	class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>{opt.label}</span>
																	<span class="font-mono text-slate-200"
																		>{isCalculatingTotals
																			? '...'
																			: `${formatCurrency(autoAssignOptionTotals[opt.id] || 0)}`}</span
																	>
																</button>
															{/each}
														</div>

														<!-- Group 3: Resets -->
														<div class="flex flex-col space-y-1.5">
															{#if !isCalculatingTotals && autoAssignOptionTotals.reduce_overfunding > 0}
																<button
																	type="button"
																	onclick={() => runGroupAutoAssign('reduce_overfunding')}
																	disabled={isAssigningInProgress}
																	class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>Reduce Overfunding</span>
																	<span
																		class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300"
																		>{isCalculatingTotals
																			? '...'
																			: `-$${formatCurrency(autoAssignOptionTotals.reduce_overfunding || 0)}`}</span
																	>
																</button>
															{/if}
															<button
																type="button"
																onclick={() => runGroupAutoAssign('reset_available')}
																disabled={isAssigningInProgress}
																class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
															>
																<span>Reset Available Amount</span>
																<span class="font-mono text-slate-200"
																	>{isCalculatingTotals
																		? '...'
																		: `${formatCurrency(autoAssignOptionTotals.reset_available || 0)}`}</span
																>
															</button>
															<button
																type="button"
																onclick={() => runGroupAutoAssign('reset_assigned')}
																disabled={isAssigningInProgress}
																class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
															>
																<span>Reset Assigned Amount</span>
																<span class="font-mono text-slate-200">$0.00</span>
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
														onkeydown={handleGroupNoteKeyDown}
														placeholder="Add a group note... (Press Enter to save, Shift+Enter for new line)"
														rows="6"
														class="w-full resize-none rounded-lg border border-slate-850 bg-slate-950/70 px-3 py-2 font-sans text-xs leading-relaxed font-medium text-slate-200 placeholder-slate-600 transition outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/10"
													></textarea>
												</div>

												<div
													class="flex items-center justify-end px-0.5 pt-1 text-[10px] font-semibold text-slate-500"
												>
													<button
														type="button"
														onclick={() =>
															saveGroupSettings(inspectorGroupId!, { note: groupNoteText })}
														class="cursor-pointer rounded border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-1 font-bold text-indigo-400 transition select-none hover:bg-indigo-500/25 hover:text-indigo-300 active:scale-95"
													>
														Save Note
													</button>
												</div>
											</InspectorCard>
										{:else if inspectorCategoryIds.size === 1}
											<!-- State A: Single Selection -->
											{@const status = selectedTargetStatus}
											{#if status}
												<div class="budget-breakdown">
													<div class="budget-inspector-category-header">
														<div
															class="budget-inspector-category flex w-full items-center justify-between"
														>
															<div
																class="inspector-category-name user-data group mr-1.5 flex min-w-0 flex-1 cursor-pointer items-center space-x-1.5"
																onclick={(e) => {
																	e.stopPropagation();
																	openEditCategoryModal(
																		status.category.category_id,
																		status.category.name,
																		e.currentTarget,
																		false,
																		!!status.category.hidden
																	);
																}}
															>
																<div class="user-entered-text min-w-0 flex-1">
																	<h1
																		class="pr-1 text-sm leading-snug font-bold break-words whitespace-normal text-[var(--labelHeading,#0f172a)]"
																	>
																		{status.category.name}
																	</h1>
																</div>
																<button
																	class="inspector-category-edit inline-flex shrink-0 cursor-pointer items-center justify-center p-0.5 text-[var(--labelSecondary,#a0a0a0)] transition hover:text-[var(--labelPrimary,#222222)]"
																	aria-label="Edit category: {status.category.name}"
																	type="button"
																	onclick={(e) => {
																		e.stopPropagation();
																		openEditCategoryModal(
																			status.category.category_id,
																			status.category.name,
																			e.currentTarget,
																			false,
																			!!status.category.hidden
																		);
																	}}
																>
																	<svg class="ynab-new-icon fill-secondary" width="16" height="16">
																		<use href="#icon_sprite_pencil"></use>
																	</svg>
																</button>
															</div>

															<button
																type="button"
																onclick={(e) => {
																	e.stopPropagation();
																	handleCancelSelection();
																}}
																class="shrink-0 cursor-pointer rounded-lg border border-[var(--ynab-separator-standard,#e2e8f0)] p-1 text-[var(--labelSecondary,#a0a0a0)] transition hover:bg-[var(--backgroundSecondary,#f1f5f9)]"
																title="Collapse Inspector"
															>
																<X class="h-3.5 w-3.5" />
															</button>
														</div>
													</div>

													<!-- Available Balance Section -->
													<section class="card budget-breakdown-available-balance">
														<button
															class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none"
															type="button"
															onclick={() =>
																(isAvailableBalanceSectionOpen = !isAvailableBalanceSectionOpen)}
															aria-expanded={isAvailableBalanceSectionOpen}
														>
															<h2 class="flex w-full items-center justify-between">
																<span class="flex items-center">
																	Available Balance
																	<svg
																		class="ynab-new-icon card-chevron ml-1 transition-transform {isAvailableBalanceSectionOpen
																			? 'rotate-0'
																			: '-rotate-90'}"
																		width="12"
																		height="12"
																	>
																		<use href="#icon_sprite_chevron_down"></use>
																	</svg>
																</span>
																<!-- svelte-ignore a11y_click_events_have_key_events -->
																<div
																	class="ynab-new-budget-available-number js-budget-available-number user-data flex cursor-pointer items-center gap-1 {getAvailablePillClass(
																		status.balance,
																		status,
																		!!status.goal_snoozed_at
																	)}"
																	role="button"
																	tabindex="0"
																	title="Click to move money"
																	onclick={(e) => {
																		e.stopPropagation();
																		openMoveMoneyModal(
																			status.category.category_id,
																			status.category.name,
																			inspectorMonth || currentMonthStr,
																			status.balance,
																			e.currentTarget
																		);
																	}}
																>
																	{#if status.goal_type && (status.goal_type as string) !== 'NONE'}
																		{@const totalGoal = status.goal_target ?? 0}
																		{@const activity = status.activity ?? 0}
																		{@const numerator =
																			status.goal_type === 'MF'
																				? status.assigned
																				: status.goal_type === 'NEED'
																					? Math.max(0, status.balance - activity)
																					: status.balance}
																		{@const progressPercent =
																			totalGoal > 0 ? (numerator / totalGoal) * 100 : 0}
																		{@const isCompleted = progressPercent >= 99.99}
																		{@const isSnoozed = !!status.goal_snoozed_at}
																		{#if isCompleted}
																			<!-- Completed Checkmark SVG -->
																			<svg
																				width="13"
																				height="13"
																				viewBox="-1 -1 2 2"
																				class="icon-circle-progress complete fill-current"
																				xmlns="http://www.w3.org/2000/svg"
																			>
																				<defs>
																					<clipPath
																						id="clip-inspect-{status.category
																							.category_id}-{inspectorMonth}"
																					>
																						<path
																							class="checkmark"
																							transform="scale(.015) rotate(90) translate(-35, -28)"
																							d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"
																						></path>
																					</clipPath>
																				</defs>
																				<circle
																					r=".9"
																					cx="0"
																					cy="0"
																					stroke-width=".2"
																					fill="none"
																					class="outer"
																				></circle>
																				<circle
																					r=".65"
																					cx="0"
																					cy="0"
																					class="inner"
																					clip-path="url(#clip-inspect-{status.category
																						.category_id}-{inspectorMonth})"
																				></circle>
																			</svg>
																		{:else if isSnoozed}
																			<!-- Snoozed (Zz) SVG -->
																			<svg
																				width="13"
																				height="13"
																				class="icon-snooze fill-current"
																				viewBox="0 0 48 47"
																			>
																				<path
																					d="M22.5 14h-20c-1.5 0-2 1.5-2 2.5S1 19 2.5 19h14L.7 41l-.1.2A3 3 0 0 0 0 43v2.5c0 1 .7 1.6 2 1.5h20.5c1.5 0 2-1.5 2-2.5s-.5-2.5-2-2.5h-14s12.7-17.6 15.4-22l.1-.1c.4-.6.5-1.2.5-1.9v-2.5c0-1.1-.6-1.5-2-1.5M46 0H31c-1.1 0-1.5 1.1-1.5 1.9s.4 1.9 1.5 1.9h10.6l-12 16.7v.1c-.3.4-.5.9-.5 1.4v1.9c0 .7.6 1.2 1.5 1H46c1.2 0 1.6-1 1.6-1.8s-.4-1.9-1.6-1.9H35.4S45.1 7.9 47.1 4.5c.3-.5.5-1 .5-1.5V1.1C47.6.3 47 0 6 0"
																				></path>
																			</svg>
																		{:else if progressPercent > 0.005}
																			<!-- In-Progress Pie Progress SVG -->
																			<svg
																				width="13"
																				height="13"
																				viewBox="-1 -1 2 2"
																				class="icon-circle-progress fill-current"
																				xmlns="http://www.w3.org/2000/svg"
																			>
																				<defs>
																					<clipPath
																						id="clip-inspect-{status.category
																							.category_id}-{inspectorMonth}"
																					>
																						<path d={getProgressPiePath(progressPercent)}></path>
																					</clipPath>
																				</defs>
																				<circle
																					r=".9"
																					cx="0"
																					cy="0"
																					stroke-width=".2"
																					fill="none"
																					class="outer"
																				></circle>
																				<circle
																					r=".65"
																					cx="0"
																					cy="0"
																					class="inner"
																					clip-path="url(#clip-inspect-{status.category
																						.category_id}-{inspectorMonth})"
																				></circle>
																			</svg>
																		{/if}
																	{/if}
																	<span
																		class="user-data currency tabular-nums {status.balance > 0
																			? 'positive'
																			: status.balance < 0
																				? 'negative'
																				: 'zero'}"
																		>{status.balance < 0 ? '-' : ''}<bdi>$</bdi>{formatCurrency(
																			Math.abs(status.balance)
																		)}</span
																	>
																</div>
															</h2>
														</button>

														{#if isAvailableBalanceSectionOpen}
															<div
																transition:slide={{ duration: 150 }}
																class="card-body"
																id="controls-available-balance"
															>
																<div class="ynab-breakdown">
																	<div tabindex="0">
																		<div>Cash Left Over From Last Month</div>
																		<div
																			class="user-data"
																			title="{status.prevBalance < 0 ? '-' : ''}${formatCurrency(
																				Math.abs(status.prevBalance)
																			)}"
																		>
																			<span class="user-data currency positive tabular-nums"
																				>{status.prevBalance < 0 ? '-' : ''}<bdi>$</bdi
																				>{formatCurrency(Math.abs(status.prevBalance))}</span
																			>
																		</div>
																	</div>

																	<div tabindex="0">
																		<div>Assigned This Month</div>
																		<div
																			class="user-data"
																			title="{status.assigned < 0 ? '-' : ''}${formatCurrency(
																				Math.abs(status.assigned)
																			)}"
																		>
																			<span class="user-data currency positive tabular-nums"
																				>{status.assigned > 0
																					? '+'
																					: status.assigned < 0
																						? '-'
																						: ''}<bdi>$</bdi>{formatCurrency(
																					Math.abs(status.assigned)
																				)}</span
																			>
																		</div>
																	</div>

																	<div tabindex="0">
																		<div>Cash Spending</div>
																		<div title="${formatCurrency(cashSpending)}">
																			<span
																				class="user-data currency tabular-nums {cashSpending < 0
																					? 'negative'
																					: 'zero'}"
																				>{cashSpending < 0 ? '−' : ''}<bdi>$</bdi>{formatCurrency(
																					Math.abs(cashSpending)
																				)}</span
																			>
																		</div>
																	</div>

																	<div tabindex="0">
																		<div>Credit Spending</div>
																		<div title="${formatCurrency(creditSpending)}">
																			<span
																				class="user-data currency tabular-nums {creditSpending < 0
																					? 'negative'
																					: 'zero'}"
																				>{creditSpending < 0 ? '−' : ''}<bdi>$</bdi>{formatCurrency(
																					Math.abs(creditSpending)
																				)}</span
																			>
																		</div>
																	</div>
																</div>

																{#if upcomingCount > 0}
																	<div
																		class="loan-account-inspector-record-payment-message inspector-message positive mt-2"
																		tabindex="0"
																	>
																		<div class="inspector-message-row">
																			<a
																				href="#"
																				onclick={(e) => {
																					e.preventDefault();
																					openTransactionModal(
																						status.category.category_id,
																						status.category.name,
																						inspectorMonth || '',
																						status.activity,
																						false,
																						e.currentTarget,
																						true
																					);
																				}}
																				class="inspector-message-label future-transactions-link"
																				title="Click here to show the full list of upcoming transactions for the month."
																			>
																				{upcomingCount} Upcoming Transaction{upcomingCount > 1
																					? 's'
																					: ''}
																			</a>
																			<div
																				class="inspector-message-currency"
																				title="-${formatCurrency(Math.abs(upcomingTotal))}"
																			>
																				<span class="user-data currency negative tabular-nums"
																					>−<bdi>$</bdi>{formatCurrency(
																						Math.abs(upcomingTotal)
																					)}</span
																				>
																			</div>
																		</div>
																		{#if !settingsService.enableScheduledInActivity}
																			<div
																				class="inspector-message-row mt-1 border-t border-[var(--ynab-separator-standard,#e2e8f0)]/30 pt-1"
																			>
																				<div
																					class="inspector-message-label"
																					title="This is how much you can safely spend without touching money set aside for upcoming transactions."
																				>
																					Available After Upcoming
																				</div>
																				<div
																					class="inspector-message-currency"
																					title="{status.balance + upcomingTotal < 0
																						? '-'
																						: ''}${formatCurrency(
																						Math.abs(status.balance + upcomingTotal)
																					)}"
																				>
																					<span
																						class="user-data currency tabular-nums {status.balance +
																							upcomingTotal >
																						0
																							? 'positive'
																							: status.balance + upcomingTotal < 0
																								? 'negative'
																								: 'zero'}"
																						>{status.balance + upcomingTotal < 0 ? '−' : ''}<bdi
																							>$</bdi
																						>{formatCurrency(status.balance + upcomingTotal)}</span
																					>
																				</div>
																			</div>
																		{/if}
																	</div>
																{/if}
															</div>
														{/if}
													</section>

													<!-- Target Card -->
													<section class="card target-inspector-card">
														<div class="ynab-new-inspector-goals">
															<button
																class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none"
																type="button"
																onclick={() => (isTargetSectionOpen = !isTargetSectionOpen)}
																aria-expanded={isTargetSectionOpen}
															>
																<h2 class="flex w-full items-center justify-between">
																	<span class="flex items-center">
																		{#if status.hasTarget && status.appliesThisMonth}
																			<svg
																				width="16"
																				height="16"
																				viewBox="-1 -1 2 2"
																				class="icon-circle-progress complete mr-1.5 inline-block fill-current align-middle {status.isMet ||
																				status.isOnTrack
																					? 'positive'
																					: 'warning'}"
																				xmlns="http://www.w3.org/2000/svg"
																			>
																				<circle
																					r=".9"
																					cx="0"
																					cy="0"
																					stroke-width=".2"
																					fill="none"
																					class="outer"
																				></circle>
																				<circle r=".65" cx="0" cy="0" class="inner"></circle>
																			</svg>
																		{:else}
																			<!-- Fallback target icon -->
																			<Target
																				class="mr-1.5 inline-block h-4 w-4 align-middle text-[var(--labelSecondary,#a0a0a0)]"
																			/>
																		{/if}
																		<span class="align-middle">Target</span>
																		<svg
																			class="ynab-new-icon card-chevron ml-1 transition-transform {isTargetSectionOpen
																				? 'rotate-0'
																				: '-rotate-90'}"
																			width="12"
																			height="12"
																		>
																			<use href="#icon_sprite_chevron_down"></use>
																		</svg>
																	</span>
																</h2>
															</button>

															{#if isTargetSectionOpen}
																<div
																	transition:slide={{ duration: 150 }}
																	class="card-body"
																	id="controls-target"
																>
																	<div class="target-inspector">
																		{#if isTargetEditMode}
																			<!-- EDIT TARGET FORM MODE -->
																			<div class="ynab-new-inspector-goals-edit-goal">
																				<div class="budget-inspector-goals-edit-section">
																					<div class="goal-body">
																						<dl>
																							<dd>
																								<!-- Segmented Control Bar -->
																								<div
																									class="segmented-control textOnlyOption frequency-group"
																									role="tablist"
																									tabindex="0"
																								>
																									<button
																										class="segmented-control-button frequency-group-button {targetFrequency ===
																										'weekly'
																											? 'selected'
																											: ''}"
																										aria-selected={targetFrequency === 'weekly'}
																										role="tab"
																										id="frequency_weekly"
																										type="button"
																										onclick={() => setTargetFrequency('weekly')}
																									>
																										Weekly
																									</button>
																									<button
																										class="segmented-control-button frequency-group-button {targetFrequency ===
																										'monthly'
																											? 'selected'
																											: ''}"
																										aria-selected={targetFrequency === 'monthly'}
																										role="tab"
																										id="frequency_monthly"
																										type="button"
																										onclick={() => setTargetFrequency('monthly')}
																									>
																										Monthly
																									</button>
																									<button
																										class="segmented-control-button frequency-group-button {targetFrequency ===
																										'yearly'
																											? 'selected'
																											: ''}"
																										aria-selected={targetFrequency === 'yearly'}
																										role="tab"
																										id="frequency_yearly"
																										type="button"
																										onclick={() => setTargetFrequency('yearly')}
																									>
																										Yearly
																									</button>
																									<button
																										class="segmented-control-button frequency-group-button {targetFrequency ===
																										'custom'
																											? 'selected'
																											: ''}"
																										aria-selected={targetFrequency === 'custom'}
																										role="tab"
																										id="frequency_custom"
																										type="button"
																										onclick={() => setTargetFrequency('custom')}
																									>
																										Custom
																									</button>
																								</div>

																								<!-- AMOUNT INPUT DL -->
																								<dl>
																									<dt>
																										{targetFrequency === 'custom'
																											? 'Amount'
																											: 'I need'}
																									</dt>
																									<dd class="user-data">
																										<div
																											class="ynab-new-currency-input mod-left-aligned text-input"
																										>
																											<div class="input-wrapper">
																												<span
																													class="currency-symbol mr-1 font-medium text-[var(--labelSecondary,#94a3b8)] select-none"
																													>$</span
																												>
																												<input
																													class="ember-text-field ember-view"
																													title="Target Amount"
																													aria-label="Target Amount"
																													type="text"
																													inputmode="decimal"
																													placeholder="0.00"
																													bind:value={targetFormAmount}
																													oninput={handleTargetAmountInput}
																													onblur={handleTargetAmountBlur}
																													onkeydown={handleTargetAmountKeyDown}
																												/>
																											</div>
																										</div>
																									</dd>
																								</dl>

																								{#if targetFrequency === 'weekly'}
																									<!-- WEEKLY: DAY OF WEEK -->
																									<dl>
																										<dt>Every</dt>
																										<dd
																											class="ynab-new-inspector-goals-day-of-week goal-options-select user-data"
																										>
																											<div class="x-select-container">
																												<select
																													class="js-x-select"
																													aria-label="Select Day of Week"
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
																											<div
																												class="type-dropdown target-behavior-dropdown"
																											>
																												<div
																													class="ynab-new-dropdown js-ynab-new-dropdown"
																												>
																													<select
																														class="js-x-select w-full"
																														aria-label="Target Behavior"
																														bind:value={targetFormBehavior}
																													>
																														<option value="refill"
																															>Refill up to ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}/week</option
																														>
																														<option value="set_aside"
																															>Set aside another ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}/week</option
																														>
																													</select>
																												</div>
																											</div>
																										</dd>
																									</dl>
																								{:else if targetFrequency === 'monthly'}
																									<!-- MONTHLY: DAY OF MONTH -->
																									<dl>
																										<dt>By</dt>
																										<dd
																											class="ynab-new-inspector-goals-day-of-month goal-options-select user-data"
																										>
																											<div class="x-select-container">
																												<select
																													class="js-x-select"
																													aria-label="Select Day of Month"
																													bind:value={targetFormDayOfMonth}
																												>
																													<option value={null}
																														>Last Day of Month</option
																													>
																													{#each Array.from({ length: 31 }, (_, i) => 31 - i) as d (d)}
																														<option value={d}
																															>{d}{d === 1
																																? 'st'
																																: d === 2
																																	? 'nd'
																																	: d === 3
																																		? 'rd'
																																		: 'th'}</option
																														>
																													{/each}
																												</select>
																											</div>
																										</dd>
																									</dl>
																									<!-- MONTHLY: BEHAVIOR DROPDOWN -->
																									<dl>
																										<dt>Next month I want to</dt>
																										<dd>
																											<div
																												class="type-dropdown target-behavior-dropdown"
																											>
																												<div
																													class="ynab-new-dropdown js-ynab-new-dropdown"
																												>
																													<select
																														class="js-x-select w-full"
																														aria-label="Target Behavior"
																														bind:value={targetFormBehavior}
																													>
																														<option value="refill"
																															>Refill up to ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="set_aside"
																															>Set aside another ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="balance"
																															>Have a balance of ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																													</select>
																												</div>
																											</div>
																										</dd>
																									</dl>
																								{:else if targetFrequency === 'yearly'}
																									<!-- YEARLY: DATE PICKER -->
																									<dl>
																										<dt aria-label="By">By</dt>
																										<dd
																											class="ynab-new-inspector-goals-calendar-select"
																										>
																											<div class="date-picker">
																												<div class="date-picker-input">
																													<input
																														class="ember-text-field ember-view date-picker-input-field user-data"
																														aria-haspopup="true"
																														aria-expanded="false"
																														title="Date"
																														placeholder="YYYY-MM-DD"
																														type="date"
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
																											<div
																												class="type-dropdown target-behavior-dropdown"
																											>
																												<div
																													class="ynab-new-dropdown js-ynab-new-dropdown"
																												>
																													<select
																														class="js-x-select w-full"
																														aria-label="Target Behavior"
																														bind:value={targetFormBehavior}
																													>
																														<option value="refill"
																															>Refill up to ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="set_aside"
																															>Set aside another ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="balance"
																															>Have a balance of ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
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
																											<div
																												class="type-dropdown target-behavior-dropdown"
																											>
																												<div
																													class="ynab-new-dropdown js-ynab-new-dropdown"
																												>
																													<select
																														class="js-x-select w-full"
																														aria-label="Target Behavior"
																														bind:value={targetFormBehavior}
																													>
																														<option value="refill"
																															>Fill up to ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="set_aside"
																															>Set aside another ${formatCurrency(
																																parseTargetAmount(targetFormAmount)
																															)}</option
																														>
																														<option value="balance"
																															>Have a balance of ${formatCurrency(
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
																										<dd
																											class="ynab-new-inspector-goals-calendar-select"
																										>
																											<div class="date-picker">
																												<div class="date-picker-input">
																													<input
																														class="ember-text-field ember-view date-picker-input-field user-data"
																														aria-haspopup="true"
																														aria-expanded="false"
																														title="Date"
																														placeholder="YYYY-MM-DD"
																														type="date"
																														bind:value={targetFormDate}
																													/>
																												</div>
																											</div>
																										</dd>
																									</dl>
																									<!-- CUSTOM: REPEAT TOGGLE -->
																									<div class="frequency-repeat mb-2">
																										<button
																											class="ynab-switch {targetFormRepeat
																												? 'on'
																												: 'off'} cursor-pointer"
																											role="checkbox"
																											aria-checked={targetFormRepeat}
																											type="button"
																											onclick={() =>
																												(targetFormRepeat = !targetFormRepeat)}
																										>
																											<svg
																												class="switch-toggle"
																												xmlns="http://www.w3.org/2000/svg"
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
																						{#if targetOriginalCreationMonth && inspectorMonth && targetOriginalCreationMonth > inspectorMonth.slice(0, 7)}
																							<div
																								class="target-start-month-toggle mt-3 border-t border-[var(--ynab-separator-standard,rgba(255,255,255,0.08))] pt-2.5"
																							>
																								<button
																									class="ynab-switch {targetFormCreationMonth ===
																									inspectorMonth?.slice(0, 7)
																										? 'on'
																										: 'off'} cursor-pointer text-left"
																									role="checkbox"
																									aria-checked={targetFormCreationMonth ===
																										inspectorMonth?.slice(0, 7)}
																									type="button"
																									onclick={() => {
																										if (
																											targetFormCreationMonth ===
																											inspectorMonth?.slice(0, 7)
																										) {
																											targetFormCreationMonth =
																												targetOriginalCreationMonth;
																										} else if (inspectorMonth) {
																											targetFormCreationMonth =
																												inspectorMonth.slice(0, 7);
																										}
																									}}
																								>
																									<svg
																										class="switch-toggle"
																										xmlns="http://www.w3.org/2000/svg"
																										><rect></rect><circle></circle></svg
																									>
																									<span class="text-[11.5px] leading-snug">
																										Start target in <strong
																											>{formatMonthHeader(inspectorMonth)}</strong
																										>
																										<span
																											class="block text-[10px] text-[var(--labelSecondary,#94a3b8)]"
																										>
																											{targetFormCreationMonth ===
																											inspectorMonth.slice(0, 7)
																												? `Will activate immediately in ${formatMonthHeader(inspectorMonth)}`
																												: `Currently scheduled for ${formatMonthHeader(targetOriginalCreationMonth)}`}
																										</span>
																									</span>
																								</button>
																							</div>
																						{/if}
																					</div>

																					<!-- GOAL ACTIONS FOOTER -->
																					<div class="goal-actions">
																						<div class="actions flex items-center justify-between">
																							<div class="actions-left">
																								{#if status.hasTarget}
																									<button
																										class="ghost-button destructive type-body-large flex cursor-pointer items-center"
																										type="button"
																										onclick={deleteTarget}
																									>
																										<svg
																											class="ynab-new-icon mr-1"
																											width="16"
																											height="16"
																										>
																											<use href="#icon_sprite_trash_can"></use>
																										</svg>
																										Delete
																									</button>
																								{/if}
																							</div>
																							<div
																								class="actions-right flex items-center space-x-2"
																							>
																								<button
																									class="ghost-button primary type-body-large cursor-pointer"
																									type="button"
																									onclick={() => (isTargetEditMode = false)}
																								>
																									Cancel
																								</button>
																								<button
																									class="ynab-button primary cursor-pointer"
																									type="button"
																									onclick={saveTarget}
																								>
																									Save Target
																								</button>
																							</div>
																						</div>
																					</div>
																				</div>
																			</div>
																		{:else}
																			<!-- DISPLAY TARGET MODE -->
																			{#if !status.hasTarget}
																				<!-- NO TARGET SETUP -->
																				<div
																					class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
																				>
																					<div class="space-y-1">
																						<h5
																							class="text-xs font-bold text-[var(--labelPrimary,#1e293b)]"
																						>
																							No Target Setup
																						</h5>
																						<p
																							class="text-[11px] leading-normal font-medium text-[var(--labelSecondary,#64748b)]"
																						>
																							Set a target to keep your budget on track.
																						</p>
																					</div>
																					<button
																						type="button"
																						onclick={() => openEditTargetMode(status)}
																						class="ynab-button secondary cursor-pointer !px-3 !py-1.5 !text-[11px] !font-bold"
																					>
																						+ Set a Target
																					</button>
																				</div>
																			{:else if !status.appliesThisMonth}
																				<!-- FUTURE TARGET SETUP (CHOICE B) -->
																				<div
																					class="flex flex-col items-center justify-center space-y-2.5 px-2 py-3 text-center"
																				>
																					<div
																						class="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--fillSecondary,rgba(255,255,255,0.06))] text-[var(--labelSecondary,#94a3b8)]"
																					>
																						<Calendar class="h-4.5 w-4.5" />
																					</div>
																					<div class="space-y-1">
																						<h5
																							class="text-xs font-bold text-[var(--labelPrimary,#1e293b)]"
																						>
																							Target Starts in {status.goal_creation_month
																								? formatMonthHeader(status.goal_creation_month)
																								: 'Future Month'}
																						</h5>
																						<p
																							class="mx-auto max-w-[240px] text-[11px] leading-normal font-medium text-[var(--labelSecondary,#64748b)]"
																						>
																							A target begins in {status.goal_creation_month
																								? formatMonthHeader(status.goal_creation_month)
																								: 'a future month'}. None is active for {inspectorMonth
																								? formatMonthHeader(inspectorMonth)
																								: 'this month'}.
																						</p>
																					</div>
																					<div class="mt-1 flex items-center justify-center gap-2">
																						{#if status.goal_creation_month}
																							<button
																								type="button"
																								onclick={() => {
																									if (
																										isTransitioningView ||
																										!status.goal_creation_month
																									)
																										return;
																									const rawCreation = status.goal_creation_month;
																									const matchMonth = allMonths.find((m) =>
																										m.startsWith(rawCreation.slice(0, 7))
																									);
																									if (matchMonth) {
																										anchorMonthStr = matchMonth;
																										selectedMonth = matchMonth;
																										inspectorMonth = matchMonth;
																										scrollToMonth(matchMonth, 'smooth');
																									}
																								}}
																								class="ynab-button secondary inline-flex cursor-pointer items-center gap-1 !px-2.5 !py-1 !text-[11px] !font-bold"
																							>
																								<span
																									>Go to {formatMonthHeader(
																										status.goal_creation_month
																									)}</span
																								>
																								<ArrowRight class="h-3 w-3" />
																							</button>
																						{/if}
																						<button
																							type="button"
																							onclick={() => openEditTargetMode(status)}
																							class="ghost-button primary cursor-pointer !px-2.5 !py-1 !text-[11px] !font-bold"
																						>
																							Edit Target
																						</button>
																					</div>
																				</div>
																			{:else}
																				{@const texts = getTargetInspectorTexts(status)}
																				<!-- ACTIVE NATIVE TARGET STATE -->
																				<div class="target-inspector-header">
																					<div class="header-bottom">
																						<h2 class="target-behavior">
																							{texts.behavior}
																						</h2>
																						<div class="target-by-date">
																							{texts.byDate}
																						</div>
																					</div>
																				</div>

																				<hr />

																				<div class="donut-container">
																					<div class="donut-wrapper">
																						{#if status.isMet}
																							<!-- Full green ring + checkmark: balance/amount fully achieved -->
																							<svg
																								class="ynab-new-icon progress-complete-icon"
																								width="16"
																								height="16"
																							>
																								<use href="#icon_sprite_check_circle_fill"></use>
																							</svg>
																							<div
																								class="donut"
																								style="clip: rect(auto, auto, auto, auto);"
																							>
																								<div
																									class="left half-circle positive"
																									style="transform: rotate(360deg);"
																								></div>
																								<div
																									class="right half-circle positive"
																									style="transform: rotate(180deg);"
																								></div>
																							</div>
																						{:else if status.isOnTrack}
																							<!-- Partial green ring: on track (monthly met, full goal not yet reached) -->
																							<span class="label">
																								<span class="percent">{status.percent}</span><span
																									>%</span
																								>
																							</span>
																							<div
																								class="donut"
																								style={status.percent > 50
																									? 'clip: rect(auto, auto, auto, auto);'
																									: 'clip: rect(0px, 1em, 1em, 0.5em);'}
																							>
																								<div
																									class="left half-circle positive"
																									style="transform: rotate({Math.round(
																										status.percent * 3.6
																									)}deg);"
																								></div>
																								<div
																									class="right half-circle positive"
																									style="transform: rotate({status.percent > 50
																										? 180
																										: 0}deg);"
																								></div>
																							</div>
																						{:else}
																							<!-- Partial yellow ring: underfunded -->
																							<span class="label">
																								<span class="percent">{status.percent}</span><span
																									>%</span
																								>
																							</span>
																							<div
																								class="donut"
																								style={status.percent > 50
																									? 'clip: rect(auto, auto, auto, auto);'
																									: 'clip: rect(0px, 1em, 1em, 0.5em);'}
																							>
																								<div
																									class="left half-circle warning"
																									style="transform: rotate({Math.round(
																										status.percent * 3.6
																									)}deg);"
																								></div>
																								<div
																									class="right half-circle warning"
																									style="transform: rotate({status.percent > 50
																										? 180
																										: 0}deg);"
																								></div>
																							</div>
																						{/if}
																						<div class="shadow"></div>
																					</div>
																				</div>

																				<div
																					class="impact-message {status.isMet || status.isOnTrack
																						? 'positive'
																						: 'warning'}"
																				>
																					<div class="impact-message-content">
																						{#if status.isMet}
																							You've met your target!
																						{:else if status.isOnTrack}
																							You're on track to meet your target!
																						{:else}
																							You need ${formatCurrency(status.monthlyNeedsMore)} more
																							this month.
																						{/if}
																					</div>
																				</div>

																				<div class="target-breakdown">
																					<div class="target-breakdown-item">
																						<div class="target-breakdown-item-label">
																							{#if status.isBalanceGoal}
																								Balance Needed{status.goal_target_month
																									? ` by ${formatMonthHeader(status.goal_target_month)}`
																									: ''}
																							{:else}
																								Amount to Assign This Month
																							{/if}
																						</div>
																						<div class="target-breakdown-item-value">
																							<span
																								class="user-data currency tabular-nums {status.isMet ||
																								status.isOnTrack
																									? 'positive'
																									: 'warning'}"
																								><bdi>$</bdi>{formatCurrency(
																									status.isBalanceGoal
																										? (status.goal_target ?? 0)
																										: status.required
																								)}</span
																							>
																						</div>
																					</div>
																					<div class="target-breakdown-item">
																						<div class="target-breakdown-item-label">
																							{status.isBalanceGoal
																								? 'Current Balance'
																								: 'Assigned So Far'}
																						</div>
																						<div class="target-breakdown-item-value">
																							<span class="user-data currency positive tabular-nums"
																								><bdi>$</bdi>{formatCurrency(
																									status.isBalanceGoal
																										? status.balance
																										: status.assigned
																								)}</span
																							>
																						</div>
																					</div>
																					<hr />
																					<div class="target-breakdown-item font-bold">
																						<div class="target-breakdown-item-label">To Go</div>
																						<div class="target-breakdown-item-value">
																							<span
																								class="user-data currency tabular-nums {status.isMet
																									? 'zero'
																									: status.isOnTrack
																										? ''
																										: 'warning'}"
																								><bdi>$</bdi>{formatCurrency(
																									status.needsMore
																								)}</span
																							>
																						</div>
																					</div>
																				</div>

																				<button
																					class="ynab-button secondary w-full cursor-pointer"
																					type="button"
																					onclick={() => openEditTargetMode(status)}
																				>
																					Edit Target
																				</button>

																				{#if inspectorMonth && inspectorMonth.slice(0, 7) === currentMonthStr.slice(0, 7)}
																					<div class="goal-snooze">
																						<button
																							class="ynab-switch {status.goal_snoozed_at
																								? 'on'
																								: 'off'} cursor-pointer"
																							role="checkbox"
																							aria-checked={!!status.goal_snoozed_at}
																							type="button"
																							onclick={toggleSnooze}
																						>
																							<svg
																								class="switch-toggle"
																								xmlns="http://www.w3.org/2000/svg"
																								><rect></rect><circle></circle></svg
																							>
																							Snooze target for this month
																						</button>
																						<span
																							class="info-icon-tooltip"
																							title="Snoozing a target ignores its funding requirement in the budget cell alerts for this month."
																						>
																							<a href="#" onclick={(e) => e.preventDefault()}>
																								<svg class="ynab-new-icon" width="16" height="16">
																									<use href="#icon_sprite_question_mark_circle"
																									></use>
																								</svg>
																							</a>
																						</span>
																					</div>
																				{/if}
																			{/if}
																		{/if}
																	</div>
																</div>
															{/if}
														</div>
													</section>

													<!-- Auto-Assign Section -->
													<section class="card budget-breakdown-auto-assign">
														<button
															class="card-roll-up w-full cursor-pointer text-left outline-none focus:outline-none"
															type="button"
															onclick={() => (isAutoAssignSectionOpen = !isAutoAssignSectionOpen)}
															aria-expanded={isAutoAssignSectionOpen}
														>
															<h2 class="flex w-full items-center justify-between">
																<span class="flex items-center">
																	<svg
																		class="ynab-new-icon mr-1.5 align-middle"
																		width="16"
																		height="16"
																	>
																		<use href="#icon_sprite_lightning"></use>
																	</svg>
																	<span class="align-middle">Auto-Assign</span>
																	<svg
																		class="ynab-new-icon card-chevron ml-1 transition-transform {isAutoAssignSectionOpen
																			? 'rotate-0'
																			: '-rotate-90'}"
																		width="12"
																		height="12"
																	>
																		<use href="#icon_sprite_chevron_down"></use>
																	</svg>
																</span>
															</h2>
														</button>

														{#if isAutoAssignSectionOpen}
															<div
																transition:slide={{ duration: 150 }}
																class="card-body"
																id="controls-auto-assign"
															>
																<div class="inspector-quick-budget">
																	{#if !isCalculatingTotals && autoAssignOptionTotals.underfunded > 0}
																		<div class="mb-3.5">
																			<button
																				class="budget-inspector-button underfunded"
																				type="button"
																				onclick={() => runAutoAssign('underfunded')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Underfunded</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.underfunded || 0
																						)}"
																						><span class="user-data currency warning tabular-nums"
																							><bdi>$</bdi>{formatCurrency(
																								autoAssignOptionTotals.underfunded
																							)}</span
																						></strong
																					>
																				</div>
																			</button>
																		</div>
																	{/if}

																	<div class="option-groups">
																		<div>
																			<button
																				class="budget-inspector-button assigned-last month"
																				type="button"
																				onclick={() => runAutoAssign('assigned_last')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Assigned Last Month</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.assigned_last || 0
																						)}"
																						><span class="user-data currency positive tabular-nums"
																							><bdi>$</bdi>{isCalculatingTotals
																								? '...'
																								: formatCurrency(
																										autoAssignOptionTotals.assigned_last || 0
																									)}</span
																						></strong
																					>
																				</div>
																			</button>
																			<button
																				class="budget-inspector-button spent-last month"
																				type="button"
																				onclick={() => runAutoAssign('spent_last')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Spent Last Month</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.spent_last || 0
																						)}"
																						><span class="user-data currency positive tabular-nums"
																							><bdi>$</bdi>{isCalculatingTotals
																								? '...'
																								: formatCurrency(
																										autoAssignOptionTotals.spent_last || 0
																									)}</span
																						></strong
																					>
																				</div>
																			</button>
																			<button
																				class="budget-inspector-button average-assigned"
																				title="Feeling average? Fund all of your categories with your historical average assigned."
																				type="button"
																				onclick={() => runAutoAssign('avg_assigned')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Average Assigned</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.avg_assigned || 0
																						)}"
																						><span class="user-data currency positive tabular-nums"
																							><bdi>$</bdi>{isCalculatingTotals
																								? '...'
																								: formatCurrency(
																										autoAssignOptionTotals.avg_assigned || 0
																									)}</span
																						></strong
																					>
																				</div>
																			</button>
																			<button
																				class="budget-inspector-button average-spent"
																				title="Assign your historical average spent. Though you're above average in my book."
																				type="button"
																				onclick={() => runAutoAssign('avg_spent')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Average Spent</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.avg_spent || 0
																						)}"
																						><span class="user-data currency positive tabular-nums"
																							><bdi>$</bdi>{isCalculatingTotals
																								? '...'
																								: formatCurrency(
																										autoAssignOptionTotals.avg_spent || 0
																									)}</span
																						></strong
																					>
																				</div>
																			</button>
																		</div>
																		<div>
																			<button
																				class="budget-inspector-button set-available-amount-to-zero"
																				title="Want to start from zero?"
																				type="button"
																				onclick={() => runAutoAssign('reset_available')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Reset Available Amount</div>
																				<div>
																					<strong
																						class="user-data"
																						title="${formatCurrency(
																							autoAssignOptionTotals.reset_available || 0
																						)}"
																						><span class="user-data currency zero tabular-nums"
																							><bdi>$</bdi>{isCalculatingTotals
																								? '...'
																								: formatCurrency(
																										autoAssignOptionTotals.reset_available || 0
																									)}</span
																						></strong
																					>
																				</div>
																			</button>
																			<button
																				class="budget-inspector-button reset-assigned-amount"
																				title="Reset all assigned amounts for this month, in case you want a do-over."
																				type="button"
																				onclick={() => runAutoAssign('reset_assigned')}
																				disabled={isAssigningInProgress}
																			>
																				<div>Reset Assigned Amount</div>
																				<div>
																					<strong class="user-data" title="$0.00"
																						><span class="user-data currency zero tabular-nums"
																							><bdi>$</bdi>0.00</span
																						></strong
																					>
																				</div>
																			</button>
																			{#if !isCalculatingTotals && autoAssignOptionTotals.reduce_overfunding > 0}
																				<button
																					class="budget-inspector-button reduce-overfunding"
																					title="Reduce overassigned categories."
																					type="button"
																					onclick={() => runAutoAssign('reduce_overfunding')}
																					disabled={isAssigningInProgress}
																				>
																					<div>Reduce Overfunding</div>
																					<div>
																						<strong
																							class="user-data"
																							title="-${formatCurrency(
																								autoAssignOptionTotals.reduce_overfunding || 0
																							)}"
																							><span
																								class="user-data currency negative tabular-nums"
																								>−<bdi>$</bdi>{formatCurrency(
																									autoAssignOptionTotals.reduce_overfunding || 0
																								)}</span
																							></strong
																						>
																					</div>
																				</button>
																			{/if}
																		</div>
																	</div>
																</div>
															</div>
														{/if}
													</section>

													<!-- Category Notes Section -->
													<section class="card">
														<div
															class="inspector-notes {isEditingNote ? 'is-editing' : ''}"
															onmousedown={(e) => e.stopPropagation()}
															onmouseup={(e) => e.stopPropagation()}
															onclick={(e) => e.stopPropagation()}
															onmouseenter={() => (isMouseOverNotesCard = true)}
															onmouseleave={() => (isMouseOverNotesCard = false)}
														>
															<h2>Notes</h2>
															<p class="inspector-category-note user-data">
																<textarea
																	bind:value={editingNoteValue}
																	use:autoResize={{
																		value: editingNoteValue,
																		isEditing: isEditingNote
																	}}
																	readonly={!isEditingNote}
																	class={isEditingNote ? 'is-editing' : ''}
																	onmousedown={(e) => {
																		if (!isEditingNote) {
																			editingNoteValue = parseCategoryNote(
																				status.category.note
																			).userNote;
																			isEditingNote = true;
																		} else {
																			e.stopPropagation();
																		}
																	}}
																	onmouseup={(e) => {
																		if (isEditingNote) e.stopPropagation();
																	}}
																	onclick={(e) => {
																		if (isEditingNote) e.stopPropagation();
																	}}
																	onkeydown={(e) => {
																		if (e.key === 'Enter' && !e.shiftKey) {
																			e.preventDefault();
																			saveCategoryNote();
																			isEditingNote = false;
																		} else if (e.key === 'Escape') {
																			isEditingNote = false;
																		}
																	}}
																	placeholder="Click to enter a note..."
																></textarea>
															</p>
														</div>
													</section>
												</div>
											{/if}
										{:else}
											<!-- State B: Bulk Selection (Multiple Categories Selected) -->
											<div class="flex flex-col space-y-1 border-b border-slate-800/80 pb-3">
												<div class="flex items-center justify-between">
													<div class="text-[10px] font-bold text-indigo-400">Bulk Inspector</div>
													<button
														type="button"
														onclick={(e) => {
															e.stopPropagation();
															handleCancelSelection();
														}}
														class="cursor-pointer rounded-lg border border-slate-850 p-1 text-slate-400 transition hover:bg-slate-850 hover:text-slate-200"
														title="Collapse Inspector"
													>
														<X class="h-3.5 w-3.5" />
													</button>
												</div>
												<h4 class="text-sm font-black text-slate-100">
													{inspectorCategoryIds.size} Categories Selected
												</h4>
											</div>

											<div
												class="bg-indigo-550/[0.02] flex flex-col space-y-3 rounded-xl border border-indigo-950/20 p-3.5 font-sans"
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
													<div
														transition:slide={{ duration: 150 }}
														class="flex flex-col space-y-3.5 pt-0.5"
													>
														<!-- Group 1: Underfunded -->
														{#if !isCalculatingTotals && autoAssignOptionTotals.underfunded > 0}
															<div class="flex flex-col">
																<button
																	type="button"
																	onclick={() => runAutoAssign('underfunded')}
																	disabled={isAssigningInProgress}
																	class="from-indigo-550 hover:to-violet-550 flex w-full cursor-pointer items-center justify-between rounded-xl border border-indigo-500/35 bg-gradient-to-r to-violet-600 px-3.5 py-2.5 text-[11px] font-black tracking-wider text-slate-100 uppercase shadow-md shadow-indigo-950/35 transition duration-150 hover:scale-[1.01] hover:from-indigo-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>Underfunded</span>
																	<span
																		class="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-100"
																		>${formatCurrency(autoAssignOptionTotals.underfunded)}</span
																	>
																</button>
															</div>
														{/if}

														<!-- Group 2: History Logic -->
														<div class="flex flex-col space-y-1.5">
															{#each [{ id: 'assigned_last', label: 'Assigned Last Month' }, { id: 'spent_last', label: 'Spent Last Month' }, { id: 'avg_assigned', label: 'Average Assigned' }, { id: 'avg_spent', label: 'Average Spent' }] as opt (opt.id)}
																<button
																	type="button"
																	onclick={() => runAutoAssign(opt.id as any)}
																	disabled={isAssigningInProgress}
																	class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>{opt.label}</span>
																	<span class="font-mono text-slate-200"
																		>{isCalculatingTotals
																			? '...'
																			: `$${formatCurrency(autoAssignOptionTotals[opt.id] || 0)}`}</span
																	>
																</button>
															{/each}
														</div>

														<!-- Group 3: Resets -->
														<div class="flex flex-col space-y-1.5">
															{#if !isCalculatingTotals && autoAssignOptionTotals.reduce_overfunding > 0}
																<button
																	type="button"
																	onclick={() => runAutoAssign('reduce_overfunding')}
																	disabled={isAssigningInProgress}
																	class="flex w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-[11px] font-extrabold tracking-wider text-emerald-400 uppercase shadow-sm transition duration-150 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-300 hover:shadow-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-50"
																>
																	<span>Reduce Overfunding</span>
																	<span
																		class="rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300"
																		>{isCalculatingTotals
																			? '...'
																			: `-$${formatCurrency(autoAssignOptionTotals.reduce_overfunding || 0)}`}</span
																	>
																</button>
															{/if}
															<button
																type="button"
																onclick={() => runAutoAssign('reset_available')}
																disabled={isAssigningInProgress}
																class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
															>
																<span>Reset Available Amount</span>
																<span class="font-mono text-slate-200"
																	>{isCalculatingTotals
																		? '...'
																		: `$${formatCurrency(autoAssignOptionTotals.reset_available || 0)}`}</span
																>
															</button>
															<button
																type="button"
																onclick={() => runAutoAssign('reset_assigned')}
																disabled={isAssigningInProgress}
																class="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-left text-[11px] font-bold text-slate-400 transition duration-150 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350 disabled:cursor-not-allowed disabled:opacity-50"
															>
																<span>Reset Assigned Amount</span>
																<span class="font-mono text-slate-200">$0.00</span>
															</button>
														</div>

														<button
															onclick={handleCancelSelection}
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
												<div
													class="font-sans text-[9.5px] font-bold tracking-wider text-indigo-400 uppercase"
												>
													Bulk Operation Guide
												</div>
												<p
													class="font-sans text-[11px] leading-relaxed font-medium text-slate-400/90"
												>
													Applying auto-assign will recalculate targets or averages for all {inspectorCategoryIds.size}
													selected categories in {formatMonthHeader(inspectorMonth || '')} at once.
												</p>
												<div class="h-[1px] bg-slate-850"></div>
												<p class="text-[10px] leading-normal font-medium text-slate-500">
													• <strong>Underfunded</strong> refuels active targets to match goals.<br
													/>
													• <strong>Assigned Last</strong> replicates the exact values from last
													month.<br />
													• <strong>Spent Last</strong> offsets average spending to mirror last month's
													actual activity.
												</p>
											</div>
										{/if}
									</aside>
								</th>
							{/each}
						</tr>
					</thead>
					<!-- Table Body -->
					<tbody class="divide-y divide-slate-900/40">
						{#if showUncategorizedRow}
							<tr class="group is-sub-category transition-colors duration-150">
								<!-- Sticky Category Title Column -->
								<td
									class="sticky-border-r-b sticky left-0 z-[30] cursor-pointer bg-ynab-sticky-cat px-4 py-1.5 pl-8 text-sm font-normal text-[color:var(--labelPrimary)] transition-colors duration-150 group-hover:bg-ynab-sticky-cat-hover"
									title="Uncategorized Transactions"
								>
									<div class="flex w-full min-w-0 items-center overflow-hidden">
										<div class="budget-table-cell-name w-full min-w-0">
											<div
												class="budget-table-cell-button budget-table-cell-edit-category user-data min-w-0 flex-1"
											>
												<div class="budget-table-cell-edit-category-label">
													<button title="Uncategorized Transactions" class="truncate"
														>Uncategorized Transactions</button
													>
												</div>
											</div>
										</div>
									</div>
								</td>

								<!-- In-Grid Month Cells -->
								{#each visibleMonths as mStr, mIdx (mStr)}
									{@const stats = uncategorizedMonthStats[mStr] || { activity: 0, balance: 0 }}
									{@const isCurrent = mStr === currentMonthStr}
									{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
									{@const bgClass = isCurrent
										? 'bg-indigo-500/[0.02]'
										: isOdd
											? 'bg-ynab-cell-odd'
											: 'bg-transparent'}
									{@const hoverClass = 'group-hover:bg-ynab-row-hover'}

									<!-- Column 1: Assigned (Static non-editable `-` label) -->
									<td
										class="border-standard-b relative px-1.5 py-1.5 align-middle transition-colors duration-150 {bgClass} {hoverClass} text-center font-medium text-slate-500 select-none"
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
														<bdi>{stats.activity < 0 ? '-' : ''}$</bdi>{formatCurrency(
															Math.abs(stats.activity)
														)}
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
														><bdi>$</bdi>0.00</span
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
												{stats.balance < 0 ? '-' : ''}${formatCurrency(Math.abs(stats.balance))}
											</div>
										</div>
									</td>

									{@const isInspectorVisible = inspectorMonth === mStr}
									<td
										class="overflow-hidden bg-slate-950/15 align-middle {bgClass} {hoverClass} border-slate-800 {isInspectorVisible
											? 'border-r-4 border-r-slate-800'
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
										{#if isHiddenGroupLoading}
											<RefreshCw
												class="mr-1 h-3.5 w-3.5 animate-spin text-[color:var(--labelPrimary)]"
											/>
										{:else}
											<button
												type="button"
												class="flex h-3.5 w-3.5 items-center justify-center rounded transition-colors hover:bg-slate-700/50 focus:outline-none"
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
														class="ynab-new-icon fill-current text-[var(--actionPrimary,#3b82f6)] hover:text-[var(--actionPrimaryActive,#2563eb)]"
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

								{#each visibleMonths as mStr, mIdx (mStr)}
									{@const isCurrent = mStr === currentMonthStr}
									{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
									{@const bgClass = isCurrent
										? 'bg-ynab-group-current'
										: isOdd
											? 'bg-ynab-group-odd'
											: 'bg-ynab-group-even'}
									{@const hoverClass = 'group-hover:bg-ynab-sticky-group-cat-hover'}

									{@const groupTotals = (() => {
										let budgeted = 0;
										let activity = 0;
										let balance = 0;
										let hasSchedActivity = false;
										let hasSchedAvailable = false;
										group.summaryRows.forEach((r) => {
											const b = r.budgets[mStr];
											if (b) {
												budgeted += b.budgeted;
												activity += b.activity;
												balance += b.balance;

												if (settingsService.enableScheduledInActivity) {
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
										});
										return { budgeted, activity, balance, hasSchedActivity, hasSchedAvailable };
									})()}

									<!-- Group Assigned Sum -->
									<td
										class="border-standard-b px-1.5 py-1.5 align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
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
												<!-- Locked mode: Active Group Budgeting -->
												<button
													type="button"
													onclick={(e) => {
														e.stopPropagation();
														handleUnlockGroup(group.group.group_id, mStr, group.group.name);
													}}
													class="flex-shrink-0 cursor-pointer rounded p-1 text-amber-400 transition-colors hover:bg-slate-800/60 hover:text-amber-300"
													title="Deactivate group budget (unlink category edits)"
												>
													<Link class="h-3.5 w-3.5" />
												</button>
												<div class="min-w-0 flex-1 pr-1 pl-1.5">
													<div class="ynab-new-currency-input is-editing w-full">
														<div class="input-wrapper">
															<input
																type="text"
																value={getGroupBudgetAmount(group.group.group_id, mStr) === null
																	? ''
																	: formatCurrency(
																			getGroupBudgetAmount(group.group.group_id, mStr)
																		)}
																onblur={(e) =>
																	handleGroupBudgetBlur(
																		e,
																		group.group.group_id,
																		mStr,
																		getGroupBudgetAmount(group.group.group_id, mStr) || 0,
																		group.group.name
																	)}
																onkeydown={(e) =>
																	handleGroupBudgetKeyDown(
																		e,
																		group.group.group_id,
																		mStr,
																		getGroupBudgetAmount(group.group.group_id, mStr) || 0,
																		group.group.name
																	)}
																onclick={(e) => {
																	e.stopPropagation();
																	handleSelectGroupInspector(group.group.group_id, mStr);
																}}
																onfocus={(e) => {
																	handleSelectGroupInspector(group.group.group_id, mStr);
																	e.currentTarget.select();
																}}
																class="ember-text-field ember-view is-editing w-full"
																style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important;"
															/>
														</div>
													</div>
												</div>
											{:else}
												<!-- Unlocked mode: Regular display with a lock toggle -->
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
													class="flex-shrink-0 cursor-pointer rounded p-1 text-slate-500 transition-colors hover:bg-slate-800/40 hover:text-indigo-400"
													title="Activate group-level budgeting (link category edits)"
												>
													<Unlink class="h-3.5 w-3.5" />
												</button>
												<div class="flex-grow text-right">
													<span
														style="text-align: right !important; padding-right: 8px !important; padding-left: 8px !important;"
														class="ynab-multimonth-display-val user-data currency font-bold text-[color:var(--labelHeading)] tabular-nums select-all"
													>
														{groupTotals.budgeted < 0 ? '-' : ''}<bdi>$</bdi>{formatCurrency(
															Math.abs(groupTotals.budgeted)
														)}
													</span>
												</div>
											{/if}
										</div>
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
														><bdi>{groupTotals.activity < 0 ? '-' : ''}$</bdi>{formatCurrency(
															Math.abs(groupTotals.activity)
														)}</span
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
														><bdi>$</bdi>0.00</span
													>
												</div>
											</div>
										{/if}
									</td>

									<!-- Group Available Sum -->
									<td
										class="border-standard-b border-standard-r relative px-1.5 py-1.5 text-right align-middle {bgClass} {hoverClass} cursor-pointer transition-colors duration-150"
										onclick={(e) => {
											e.stopPropagation();
											handleSelectGroupInspector(group.group.group_id, mStr);
										}}
										title={groupTotals.hasSchedAvailable
											? 'Includes scheduled transactions (planning)'
											: ''}
									>
										{#if groupTotals.hasSchedAvailable}
											<span class="scheduled-indicator-dot"></span>
										{/if}
										<div class="flex w-full items-center justify-end pr-1 text-right">
											<div
												class="ynab-new-budget-available-number user-data max-w-fit tabular-nums transition duration-150 select-none {groupTotals.balance >
												0
													? 'positive'
													: groupTotals.balance < 0
														? 'negative'
														: 'zero'} font-bold"
											>
												{groupTotals.balance < 0 ? '-' : ''}${formatCurrency(
													Math.abs(groupTotals.balance)
												)}
											</div>
										</div>
									</td>

									{@const isInspectorVisible = inspectorMonth === mStr}
									<td
										class="overflow-hidden bg-slate-950/15 align-middle {bgClass} {hoverClass} border-slate-800 {isInspectorVisible
											? 'border-r-4 border-r-slate-800'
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
									<tr class="border-b border-slate-900/30 bg-slate-900/10">
										<td
											colspan={1 + visibleMonths.length * 4}
											class="px-5 py-6 text-center font-medium text-slate-400"
										>
											<div class="flex items-center justify-center space-x-3 select-none">
												<div
													class="h-4.5 w-4.5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent"
												></div>
												<span class="text-[13px] font-bold tracking-wide text-indigo-400"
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
													? 'bg-ynab-sticky-cat-selected font-bold text-indigo-400 group-hover:bg-ynab-sticky-cat-selected-hover'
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
											{#each visibleMonths as mStr, mIdx (mStr)}
												{@const budget = row.budgets[mStr] || {
													budgeted: 0,
													activity: 0,
													balance: 0
												}}
												{@const qStatus = getCellQueueStatus(row.category.category_id, mStr)}
												{@const isCurrent = mStr === currentMonthStr}
												{@const isOdd = parseInt(mStr.split('-')[1]) % 2 === 1}
												{@const bgClass = isCurrent
													? 'bg-indigo-500/[0.02]'
													: isOdd
														? 'bg-ynab-cell-odd'
														: 'bg-transparent'}
												{@const hoverClass = 'group-hover:bg-ynab-row-hover'}
												{@const tStatus = getCellTargetStatus(row.category, mStr)}
												<!-- Column 1: Assigned (Editable Input) -->
												<BudgetCell
													categoryId={row.category.category_id}
													month={mStr}
													budgeted={budget.budgeted}
													{qStatus}
													disabled={isGroupBudgeted(row.category.group_id, mStr)}
													{bgClass}
													{hoverClass}
													{selectedMonth}
													{selectedCategoryIds}
													isCurrentlyChecked={selectedMonth === mStr &&
														selectedCategoryIds.has(row.category.category_id)}
													bind:activeEditingCell
													bind:currentExpression
													bind:isMathModeActive
													bind:liveCalculationResult
													bind:liveCalculationError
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
															isSnoozed={!!budget?.goal_snoozed_at}
															width={$animatedMonthWidth}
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
														? 'bg-indigo-550/[0.04]'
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
																	class="user-data currency tabular-nums {budget.activity === 0
																		? 'zero'
																		: budget.activity < 0
																			? 'zero'
																			: ''} font-medium"
																>
																	<bdi>{budget.activity < 0 ? '-' : ''}$</bdi>{formatCurrency(
																		Math.abs(budget.activity)
																	)}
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
																	><bdi>$</bdi>0.00</span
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
														? 'bg-indigo-550/[0.04]'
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
																!!budget?.goal_snoozed_at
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
															{#if tStatus !== null}
																{@const totalGoal = row.category.goal_target ?? 0}
																{@const numerator =
																	tStatus.goal_type === 'MF'
																		? budget.budgeted
																		: tStatus.goal_type === 'NEED'
																			? Math.max(0, budget.balance - budget.activity)
																			: budget.balance}
																{@const progressPercent =
																	totalGoal > 0 ? (numerator / totalGoal) * 100 : 0}
																{@const isCompleted = progressPercent >= 99.99}
																{@const isSnoozed = !!budget?.goal_snoozed_at}
																{#if isCompleted}
																	<!-- Completed Checkmark SVG -->
																	<svg
																		width="12"
																		height="12"
																		viewBox="-1 -1 2 2"
																		class="icon-circle-progress complete"
																		xmlns="http://www.w3.org/2000/svg"
																	>
																		<defs>
																			<clipPath id="clip-{row.category.category_id}-{mStr}">
																				<path
																					class="checkmark"
																					transform="scale(.015) rotate(90) translate(-35, -28)"
																					d="M62.7217 10.8417L30.1078 58.1502C29.4223 59.1438 28.4948 59.977 27.3909 60.5596C26.2858 61.1429 25.0439 61.454 23.773 61.454C22.5022 61.454 21.2603 61.1429 20.1551 60.5596C19.0513 59.977 18.1247 59.1451 17.4392 58.1515L1.27863 34.7095C0.350892 33.4061 -0.0848857 31.8439 0.0136661 30.2872C0.113302 28.7133 0.756408 27.1933 1.8757 26.0008L1.91649 25.9574L1.95863 25.9151C2.66751 25.2047 3.53559 24.6456 4.50937 24.2916C5.484 23.9373 6.53103 23.8009 7.57331 23.8971C8.61533 23.9933 9.61275 24.3184 10.4957 24.838C11.3768 25.3567 12.1179 26.0535 12.6786 26.8673L23.7732 42.9608L51.3201 3.00222C51.8809 2.18833 52.6235 1.48932 53.5048 0.970699C54.3877 0.451064 55.3851 0.126086 56.4272 0.0299405C57.4695 -0.0662309 58.5165 0.0703119 59.4911 0.424682C60.4648 0.778745 61.3328 1.33782 62.0417 2.04835L62.0837 2.09048L62.1244 2.13382C63.2435 3.32618 63.8866 4.84599 63.9863 6.41967C64.0849 7.97627 63.6493 9.53835 62.7217 10.8417Z"
																				></path>
																			</clipPath>
																		</defs>
																		<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
																		></circle>
																		<circle
																			r=".65"
																			cx="0"
																			cy="0"
																			class="inner"
																			clip-path="url(#clip-{row.category.category_id}-{mStr})"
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
																		<defs>
																			<clipPath id="clip-{row.category.category_id}-{mStr}">
																				<path d={getProgressPiePath(progressPercent)}></path>
																			</clipPath>
																		</defs>
																		<circle r=".9" cx="0" cy="0" stroke-width=".2" class="outer"
																		></circle>
																		<circle
																			r=".65"
																			cx="0"
																			cy="0"
																			class="inner"
																			clip-path="url(#clip-{row.category.category_id}-{mStr})"
																		></circle>
																	</svg>
																{/if}
															{/if}
															<span
																>{budget.balance < 0 ? '-' : ''}${formatCurrency(
																	Math.abs(budget.balance)
																)}</span
															>
														</button>
													</div>
												</td>

												{@const isInspectorVisible = inspectorMonth === mStr}
												<td
													class="overflow-hidden border-slate-800 bg-slate-950/15 align-middle {isInspectorVisible
														? 'border-r-4 border-r-slate-800'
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
			class="group/resize absolute top-0 bottom-0 z-40 flex w-2.5 cursor-col-resize items-center justify-center transition-all duration-150 select-none hover:bg-indigo-500/10 active:bg-indigo-500/30"
			style="left: {categoryColumnWidth - 5}px;"
			onmousedown={handleCategoryResizeStart}
			ontouchstart={handleCategoryResizeTouchStart}
			ondblclick={() => (categoryColumnWidth = 260)}
			title="Double-click to reset to default (260px)"
		>
			<div
				class="h-full w-[1px] bg-slate-800/80 transition-colors group-hover/resize:bg-indigo-400/80 group-active/resize:bg-indigo-300"
			></div>
		</div>
	</div>
</div>

{#if isInitialLoading}
	<div
		transition:fade={{ duration: 300 }}
		class="fixed inset-0 z-[9999] flex flex-col items-center justify-center transition-colors duration-300 select-none
			{targetThemeColor === 'light' ? 'bg-[#f4f5f7]' : 'bg-[#0c0d14]'}"
	>
		{#if budgetRepository.isEmberSyncMode && emberSyncStatus === 'error'}
			<!-- Friendly error state when the YNAB Ember store can't be reached -->
			<div
				class="relative flex max-w-md flex-col items-center gap-6 rounded-3xl border p-8 text-center backdrop-blur-xl transition-colors duration-300
				{targetThemeColor === 'light'
					? 'border-slate-200/80 bg-white shadow-lg'
					: 'border-rose-500/20 bg-[#111827] shadow-2xl'}"
			>
				<div
					class="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10"
				>
					<AlertTriangle class="h-8 w-8 text-rose-400" />
				</div>
				<div class="space-y-2">
					<h1
						class="font-sans text-lg font-extrabold tracking-tight transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-900' : 'text-white'}"
					>
						Budget Data Unavailable
					</h1>
					<p
						class="font-sans text-sm leading-relaxed transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-600' : 'text-slate-400'}"
					>
						{emberSyncError || emberSync.errorMessage}
					</p>
				</div>
				<button
					onclick={() => {
						emberSync.requestBudget();
						isInitialLoading = true;
					}}
					class="cursor-pointer rounded-xl bg-cyan-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-cyan-500"
				>
					Try Again
				</button>
			</div>
		{:else}
			<!-- Mockup-accurate circular loading overlay (light/dark themed) -->
			<div
				class="relative flex h-80 w-80 flex-col items-center justify-center rounded-full p-6 text-center transition-all duration-300
				{targetThemeColor === 'light'
					? 'bg-white shadow-[0_20px_50px_-15px_rgba(49,89,123,0.16),0_0_1px_rgba(49,89,123,0.2)]'
					: 'bg-[#1e293b] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.6),0_0_2px_rgba(64,181,196,0.3)]'}"
			>
				<!-- Spinner ring container -->
				<div class="relative mb-3 flex h-36 w-36 items-center justify-center">
					<!-- Outer Segmented / Dashed Track -->
					<svg class="absolute inset-0 h-full w-full" viewBox="0 0 100 100">
						<circle
							cx="50"
							cy="50"
							r="44"
							stroke={targetThemeColor === 'light' ? '#9ee4ea' : '#2dd4bf'}
							stroke-width="2.2"
							stroke-dasharray="6 6"
							fill="none"
							class="transition-all duration-300"
							opacity={targetThemeColor === 'light' ? '0.85' : '0.4'}
						/>
					</svg>

					<!-- Spinning Accent Arc -->
					<svg
						class="absolute inset-0 h-full w-full animate-[spin_1.3s_cubic-bezier(0.4,0,0.2,1)_infinite]"
						viewBox="0 0 100 100"
					>
						<path
							d="M 50 6 A 44 44 0 0 1 94 50"
							stroke={targetThemeColor === 'light' ? '#36a3b2' : '#40b5c4'}
							stroke-width="3.2"
							stroke-linecap="round"
							fill="none"
						/>
					</svg>

					<!-- Central Full-Color Advanced Plan Logo Mark -->
					<div class="relative z-10 transition-transform duration-300 hover:scale-105">
						<AdvancedPlanMark height={44} variant="full-color" />
					</div>
				</div>

				<div class="space-y-1 px-4 text-center">
					<h1
						class="font-sans text-base font-bold tracking-tight transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-800' : 'text-slate-100'}"
					>
						Initializing Advanced Plan...
					</h1>
					<p
						class="font-sans text-xs font-medium transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-500' : 'text-slate-400'}"
					>
						{#if budgetRepository.isEmberSyncMode}
							{#if emberSyncStatus === 'loading'}
								Connecting to YNAB and preparing active budget...
							{:else}
								Synchronizing budget history and transaction calculations...
							{/if}
						{:else}
							Reading local Dexie IndexedDB cache...
						{/if}
					</p>
				</div>
			</div>
		{/if}
	</div>
{/if}

{#if showTxModal}
	<!-- Fullscreen overlay to capture click-outside events -->
	<div
		class="modal-overlay active ynab-u modal-popup modal-budget-activity"
		role="presentation"
		onclick={() => (showTxModal = false)}
	>
		<!-- YNAB Native-style Activity Modal Dialog Box -->
		<div
			class="modal"
			role="dialog"
			aria-modal="true"
			tabindex="-1"
			style="top: {position.top}px; left: {position.left}px; width: 520px;"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
			onwheel={handleModalTableWheel}
			bind:clientHeight={modalHeight}
		>
			<div class="modal-content">
				<div class="activity-header">Activity</div>
				<div class="activity-subheader">
					{selectedCategoryName} &bull; {formatMonthHeader(selectedTxMonth)}
				</div>

				{#if isLoadingTransactions}
					<div
						class="flex animate-pulse flex-col items-center justify-center py-12 text-center select-none"
					>
						<RefreshCw class="mb-3 h-8 w-8 animate-spin text-[color:var(--labelSecondary)]" />
						<p class="text-xs font-semibold text-[color:var(--labelSecondary)]">
							Loading transactions...
						</p>
					</div>
				{:else if modalTransactions.length === 0}
					<div class="flex flex-col items-center justify-center py-8 text-center select-none">
						<CheckCircle class="mb-2 h-10 w-10 opacity-30" />
						<p class="text-sm font-semibold text-[color:var(--labelSecondary)]">
							No Activity This Month
						</p>
					</div>
				{:else}
					<div class="ynab-table-wrapper">
						<table class="ynab-table ynab-table-5-col">
							<colgroup>
								<col style="width: 20%;" />
								<col style="width: 20%;" />
								<col style="width: 20%;" />
								<col style="width: 20%;" />
								<col style="width: 20%;" />
							</colgroup>
							<thead class="ynab-table-head">
								<tr class="ynab-table-row">
									<th class="ynab-table-col user-data">Account</th>
									<th class="ynab-table-col user-data is-sorting">Date</th>
									<th class="ynab-table-col user-data">Payee</th>
									<th class="ynab-table-col user-data">Memo</th>
									<th class="ynab-table-col user-data amount-column">Amount</th>
								</tr>
							</thead>
							<tbody class="ynab-table-body">
								{#each modalTransactions as tx (tx.id || `${tx.accountName}_${tx.date}_${tx.amount}`)}
									<tr
										class="budget-activity ynab-table-row {tx.id
											? 'cursor-pointer'
											: ''} {tx.isScheduled ? 'italic opacity-60' : ''}"
										onclick={() => onTransactionClick(tx)}
										title={tx.id ? 'Click to view in YNAB register' : ''}
									>
										<td class="ynab-table-col user-data account-column" title={tx.accountName}
											>{tx.accountName}</td
										>
										<td class="ynab-table-col user-data date-column"
											>{formatDateDisplay(tx.date)}</td
										>
										<td class="ynab-table-col user-data" title={cleanPayeeName(tx.payee)}
											>{cleanPayeeName(tx.payee)}</td
										>
										<td class="ynab-table-col user-data" title={tx.memo}>{tx.memo}</td>
										<td
											class="ynab-table-col user-data amount-column {tx.amount < 0
												? 'negative'
												: tx.amount > 0
													? 'positive'
													: ''}"
											title="{tx.amount < 0 ? '-' : ''}${formatCurrency(Math.abs(tx.amount))}"
										>
											{tx.amount < 0 ? '-' : ''}<bdi>$</bdi>{formatCurrency(Math.abs(tx.amount))}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}

				<div class="modal-actions">
					<button onclick={() => (showTxModal = false)} class="ynab-button primary" type="button">
						Close
					</button>
				</div>
			</div>

			<!-- Tooltip Arrow -->
			{#if position.arrowPosition === 'top'}
				<svg
					class="modal-arrow arrow-top"
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					style="left: {position.arrowLeft}px; height: 0.9375rem; width: 1.875rem; bottom: calc(100% - 1px); top: auto;"
				>
					<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
				</svg>
			{:else}
				<svg
					class="modal-arrow arrow-bottom"
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					style="left: {position.arrowLeft}px; height: 0.9375rem; width: 1.875rem; top: calc(100% - 1px); bottom: auto;"
				>
					<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" transform="rotate(180 50 50)"></path>
				</svg>
			{/if}
		</div>
	</div>
{/if}

{#if isChangingTheme}
	<div
		class="pointer-events-auto fixed inset-0 z-[9999] flex flex-col items-center justify-center"
		style="background-color: {targetThemeColor === 'dark' ? '#080b12' : '#ffffff'};"
		transition:fade={{ duration: 150 }}
	>
		<!-- Beautiful glowing spinner -->
		<div class="relative mb-4 h-14 w-14">
			<div
				class="absolute inset-0 rounded-full border-4"
				style="border-color: {targetThemeColor === 'dark'
					? 'rgba(255, 255, 255, 0.08)'
					: 'rgba(0, 0, 0, 0.08)'};"
			></div>
			<div class="absolute inset-0 animate-spin rounded-full border-4 border-t-indigo-500"></div>
		</div>
		<div
			class="animate-pulse font-sans text-xs font-bold tracking-wider uppercase select-none"
			style="color: {targetThemeColor === 'dark' ? '#e2e8f0' : '#1e293b'};"
		>
			Applying Theme
		</div>
	</div>
{/if}

{#if showSettingsModal}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div class="settings-modal-overlay" onclick={() => (showSettingsModal = false)}>
		<div
			class="settings-modal-card flex w-full max-w-[420px] flex-col gap-5 rounded-2xl p-6"
			onclick={(e) => e.stopPropagation()}
		>
			<!-- Header -->
			<div class="flex items-center justify-between border-b border-slate-800/40 pb-3">
				<span
					class="flex items-center gap-2 font-sans text-sm font-extrabold tracking-wider text-indigo-400 uppercase"
				>
					<Settings class="h-5 w-5" />
					<span>Advanced Plan Settings</span>
				</span>
				<button
					type="button"
					onclick={() => (showSettingsModal = false)}
					class="cursor-pointer rounded-lg border border-slate-800 p-1 text-slate-400 transition hover:bg-slate-800/40 hover:text-slate-200"
					style="min-width: unset; padding: 4px;"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<!-- Ready to Assign Settings -->
			<div class="flex flex-col gap-2">
				<span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase"
					>Ready to Assign Display</span
				>
				<div class="flex flex-col gap-2 select-none">
					<label
						class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
					>
						<input
							type="radio"
							name="rtaDisplay"
							value="both"
							checked={settingsService.rtaDisplay === 'both'}
							onchange={() => settingsService.saveSetting('rtaDisplay', 'both')}
							class="cursor-pointer accent-indigo-500"
						/>
						<div class="flex flex-col">
							<span class="text-xs font-bold">Display Both</span>
							<span class="text-[11px] text-slate-400">Ready to Assign & Rollover RTA cards</span>
						</div>
					</label>
					<label
						class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
					>
						<input
							type="radio"
							name="rtaDisplay"
							value="rta-only"
							checked={settingsService.rtaDisplay === 'rta-only'}
							onchange={() => settingsService.saveSetting('rtaDisplay', 'rta-only')}
							class="cursor-pointer accent-indigo-500"
						/>
						<div class="flex flex-col">
							<span class="text-xs font-bold">Display Only Ready to Assign</span>
							<span class="text-[11px] text-slate-400"
								>Hides Rollover RTA card and popup details</span
							>
						</div>
					</label>
					<label
						class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
					>
						<input
							type="radio"
							name="rtaDisplay"
							value="rollover-only"
							checked={settingsService.rtaDisplay === 'rollover-only'}
							onchange={() => settingsService.saveSetting('rtaDisplay', 'rollover-only')}
							class="cursor-pointer accent-indigo-500"
						/>
						<div class="flex flex-col">
							<span class="text-xs font-bold">Display Only Rollover RTA</span>
							<span class="text-[11px] text-slate-400"
								>Hides Ready to Assign card and popup details</span
							>
						</div>
					</label>
				</div>
			</div>

			<!-- Scheduled Transactions Settings -->
			<div class="flex flex-col gap-2">
				<span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase"
					>Activity List Options</span
				>
				<div
					class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"
				>
					<div class="flex flex-col gap-0.5">
						<span class="text-xs font-bold">Scheduled Transactions</span>
						<span class="text-[11px] text-slate-400"
							>Include scheduled transactions in Activity</span
						>
					</div>
					<label class="toggle-switch">
						<input
							type="checkbox"
							checked={settingsService.enableScheduledInActivity}
							onchange={(e) =>
								settingsService.saveSetting('enableScheduledInActivity', e.currentTarget.checked)}
						/>
						<span class="toggle-slider"></span>
					</label>
				</div>

				<div
					class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"
				>
					<div class="flex flex-col gap-0.5">
						<span class="text-xs font-bold">Projection Horizon</span>
						<span class="text-[11px] text-slate-400"
							>How far to project future scheduled occurrences</span
						>
					</div>
					<select
						value={settingsService.scheduledProjectionMonths}
						onchange={async (e) => {
							await settingsService.saveSetting(
								'scheduledProjectionMonths',
								Number(e.currentTarget.value)
							);
							budgetRepository.refreshAllFromDB();
						}}
						class="rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
					>
						<option value={1}>1 Month (Current Only)</option>
						<option value={2}>2 Months</option>
						<option value={3}>3 Months (Recommended)</option>
						<option value={6}>6 Months</option>
						<option value={12}>12 Months (1 Year)</option>
						<option value={0}>Max Available</option>
					</select>
				</div>
			</div>

			<!-- Help Section -->
			<div class="flex items-center justify-between pt-2 select-none">
				<a
					href="https://github.com/josh-gits-it/Multi-Month-for-YNAB"
					target="_blank"
					rel="noreferrer"
					class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
				>
					<HelpCircle class="h-3.5 w-3.5" />
					<span>Help & Documentation</span>
				</a>
				<span class="text-[11px] font-medium text-slate-500">
					v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}
				</span>
			</div>
		</div>
	</div>
{/if}

{#if showRecentMovesModal}
	<RecentMovesModal
		{sessionStartTime}
		onClose={() => (showRecentMovesModal = false)}
		onSelectCategory={(categoryId, monthStr) => {
			selectedCategoryIds = new Set([categoryId]);
			selectedMonth = monthStr;

			// 1. Expand the parent category group if it is collapsed
			const cat = categories.find((c) => c.category_id === categoryId);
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
			let attempts = 0;
			const scrollInterval = setInterval(() => {
				const el = document.querySelector(`[data-category-id="${categoryId}"]`);
				const rowEl = el?.closest('tr');
				if (rowEl && tableScrollContainer) {
					clearInterval(scrollInterval);

					const container = tableScrollContainer;
					const containerRect = container.getBoundingClientRect();
					const rowRect = rowEl.getBoundingClientRect();

					// Calculate target vertical position to center the row in the scroll viewport
					const relativeOffset = rowRect.top - containerRect.top;
					const targetScrollTop =
						container.scrollTop + relativeOffset - container.clientHeight / 2 + rowRect.height / 2;

					container.scrollTo({
						top: targetScrollTop,
						behavior: 'smooth'
					});
				}
				attempts++;
				if (attempts > 15) {
					clearInterval(scrollInterval);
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

<style>
	/* Force category name inside the inspector header to wrap onto multiple lines and not hide overflow */
	:global(.budget-inspector-category-header .inspector-category-name),
	:global(.budget-inspector-category-header .user-entered-text),
	:global(.budget-inspector-category-header .user-entered-text h1) {
		white-space: normal !important;
		word-break: break-word !important;
		overflow: visible !important;
		text-overflow: clip !important;
		max-width: none !important;
	}

	:global(button.budget-table-cell-add-category),
	:global(button.budget-table-cell-add-category:hover),
	:global(button.budget-table-cell-add-category:focus),
	:global(button.budget-table-cell-add-category:active) {
		background: transparent !important;
		background-color: transparent !important;
		border: none !important;
		border-radius: 0 !important;
		box-shadow: none !important;
		outline: none !important;
		padding: 0 !important;
	}
</style>
