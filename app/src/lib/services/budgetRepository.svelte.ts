import {
	db,
	type Category,
	type CategoryGroup,
	type MonthlyBudget,
	type MonthlyMetadata,
	type SyncQueueItem
} from '../db';
import { liveQuery } from 'dexie';
import { browser } from '$app/environment';
import { emberSync } from './emberSync.svelte';
import { settingsService } from './settingsService.svelte';

export function setEmberSyncMode(enabled: boolean) {
	budgetRepository.isEmberSyncMode = enabled;
	if (enabled && browser) {
		(window as any).isEmberSyncMode = true;
		// initialize() registers the YNAB_EXT_MESSAGE listener.
		// FETCH_BUDGET is sent only after page_script.js signals PAGE_SCRIPT_READY,
		// ensuring the XHR interceptor is installed before we request data.
		emberSync.initialize();
	}
}

function getTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

// Helper to adjust month strings without relying on UI modules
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

// Helper to generate a continuous list of calendar month strings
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

function getNextOccurrence(dateStr: string, frequency: string, startDateStr?: string): string {
	if (!dateStr || !frequency) return '';
	const date = new Date(dateStr + 'T00:00:00');

	switch (frequency) {
		case 'Daily':
			date.setDate(date.getDate() + 1);
			break;
		case 'Weekly':
			date.setDate(date.getDate() + 7);
			break;
		case 'EveryOtherWeek':
			date.setDate(date.getDate() + 14);
			break;
		case 'TwiceAMonth': {
			const startDay = startDateStr ? parseInt(startDateStr.split('-')[2]) : date.getDate();
			const baseAnchor = startDay > 15 ? startDay - 15 : startDay;
			const currentDay = date.getDate();

			if (currentDay <= baseAnchor) {
				const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
				date.setDate(Math.min(baseAnchor + 15, lastDay));
			} else {
				date.setMonth(date.getMonth() + 1);
				date.setDate(baseAnchor);
			}
			break;
		}
		case 'EveryFourWeeks':
			date.setDate(date.getDate() + 28);
			break;
		case 'Monthly':
			date.setMonth(date.getMonth() + 1);
			break;
		case 'EveryOtherMonth':
			date.setMonth(date.getMonth() + 2);
			break;
		case 'EveryThreeMonths':
			date.setMonth(date.getMonth() + 3);
			break;
		case 'EveryFourMonths':
			date.setMonth(date.getMonth() + 4);
			break;
		case 'SemiAnnually':
			date.setMonth(date.getMonth() + 6);
			break;
		case 'Yearly':
			date.setFullYear(date.getFullYear() + 1);
			break;
		case 'EveryOtherYear':
			date.setFullYear(date.getFullYear() + 2);
			break;
		default:
			return '';
	}

	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

class BudgetRepository {
	isEmberSyncMode = $state(
		typeof window !== 'undefined' &&
			(window.location.hostname.includes('ynab.com') || (window as any).isEmberSyncMode)
	);
	_categories = $state<Category[]>([]);
	_groups = $state<CategoryGroup[]>([]);
	_monthlyBudgets = $state<MonthlyBudget[]>([]);
	_monthlyMetadataList = $state<MonthlyMetadata[]>([]);
	_syncQueue = $state<SyncQueueItem[]>([]);
	_allMonths = $state<string[]>([]);
	_monthlyBudgetedTotals = $state<Record<string, number>>({});
	_monthlyOverspendingTotals = $state<Record<string, number>>({});
	_scheduledTransactions = $state<any[]>([]);
	_uncategorizedTransactions = $state<any[]>([]);
	_loading = $state(true);
	_dbVersion = $state(0);
	_activityHasTransactions = $state(new Set<string>());
	private _hasHydratedHistoryForBudget: string | null = null;

	public clearInMemoryState() {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._hydrationTimer) {
			clearTimeout(this._hydrationTimer);
			this._hydrationTimer = null;
		}
		this._isHydratingHistory = false;
		this._hasHydratedHistoryForBudget = null;
		this._pendingRefreshAgain = false;
		this._categories = [];
		this._groups = [];
		this._monthlyBudgets = [];
		this._monthlyBudgetedTotals = {};
		this._monthlyOverspendingTotals = {};
		this._monthlyMetadataList = [];
		this._scheduledTransactions = [];
		this._uncategorizedTransactions = [];
		this._activityHasTransactions = new Set<string>();
		this._loading = true;
	}

	// Array to track subscription hooks for clean disposal
	_subs: Array<{ unsubscribe: () => void }> = [];
	private _refreshTimeout: any = null;
	private _hydrationTimer: any = null;
	private _isRefreshing = false;
	private _pendingRefreshAgain = false;

	constructor() {
		console.warn(`[${getTimestamp()}] [Advanced Plan] BudgetRepository constructor entered!`);
		if (browser) {
			if (import.meta.env.DEV) {
				(window as any).db = db;
			}
			this.initialize();

			// Listen for explicit DB mutation events from emberSync.
			// Debounced by 60ms to aggregate multiple rapid writes into a single refresh
			window.addEventListener('ynab-db-mutated', () => {
				const d = new Date();
				const time =
					d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
				console.warn(
					`[${time}] [Advanced Plan] ynab-db-mutated event received in Svelte budgetRepository!`
				);
				this._dbVersion++;
				this.scheduleRefresh(60);
			});
		}
	}

	public scheduleRefresh(delayMs = 60) {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
		}
		this._refreshTimeout = setTimeout(() => {
			this._refreshTimeout = null;
			this.refreshAllFromDB();
		}, delayMs);
	}

	private async initialize() {
		if (emberSync.initPromise) {
			await emberSync.initPromise;
		}
		this.refreshAllFromDB();
	}

	/**
	 * Manually re-query all IndexedDB tables and update reactive state.
	 * Called when we receive a 'ynab-db-mutated' event or directly after
	 * ingestCatalogData commits its Dexie transaction.
	 */
	async refreshAllFromDB() {
		if (this._refreshTimeout) {
			clearTimeout(this._refreshTimeout);
			this._refreshTimeout = null;
		}
		if (this._isRefreshing) {
			this._pendingRefreshAgain = true;
			return;
		}
		this._isRefreshing = true;
		try {
			const today = new Date();
			const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
			// Phase 1 fast-path: query the active 24-month window for instant first paint
			const activeCutoff = adjustMonthStr(currentMonthStr, -24);
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';

			if (!activeBudgetId) {
				console.warn(
					`[${getTimestamp()}] [Advanced Plan DB Refresh] No activeBudgetId available; skipping query.`
				);
				return;
			}

			// Batch parallel reads for fast active-window tables, scoped strictly to activeBudgetId
			const [
				rawCats,
				rawGroups,
				rawBudgets,
				rawMetadata,
				rawQueue,
				schedTxs,
				schedSubtxs,
				activeWindowTxs,
				uncatSubtxs
			] = await Promise.all([
				db.categories.where('budget_id').equals(activeBudgetId).toArray(),
				db.category_groups.where('budget_id').equals(activeBudgetId).toArray(),
				db.monthly_budgets
					.where('[budget_id+month]')
					.between([activeBudgetId, activeCutoff], [activeBudgetId, '9999-12-31'])
					.toArray(),
				db.monthly_metadata.where('budget_id').equals(activeBudgetId).toArray(),
				db.sync_queue
					.filter((item) => !item.budget_id || item.budget_id === activeBudgetId)
					.toArray(),
				db.scheduled_transactions.where('budget_id').equals(activeBudgetId).toArray(),
				db.scheduled_subtransactions.where('budget_id').equals(activeBudgetId).toArray(),
				db.transactions
					.where('[budget_id+date]')
					.between([activeBudgetId, activeCutoff], [activeBudgetId, '9999-12-31'])
					.toArray(),
				db.subtransactions
					.where('budget_id')
					.equals(activeBudgetId)
					.filter((st) => !st.deleted && !st.category_id)
					.toArray()
			]);

			let cats = rawCats;
			let groups = rawGroups;
			let allBudgets = rawBudgets;
			let metadataList = rawMetadata;
			let queue = rawQueue;

			// 1. Sort Categories and Groups
			cats.sort((a, b) => {
				const sa = a.sort_order ?? 0;
				const sb = b.sort_order ?? 0;
				if (sa !== sb) return sa - sb;
				return a.name.localeCompare(b.name);
			});

			groups.sort((a, b) => {
				const sa = a.sort_order ?? 0;
				const sb = b.sort_order ?? 0;
				if (sa !== sb) return sa - sb;
				return a.name.localeCompare(b.name);
			});

			const d = new Date();
			const time =
				d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
			console.warn(
				`[${time}] [Advanced Plan DB Refresh] Loaded ${allBudgets.length} active budgets (gte ${activeCutoff}).`
			);
			const budgetedTotals: Record<string, number> = {};
			const overspendingTotals: Record<string, number> = {};

			for (const b of allBudgets) {
				budgetedTotals[b.month] = (budgetedTotals[b.month] || 0) + b.budgeted;
				if (b.balance < 0) {
					overspendingTotals[b.month] = (overspendingTotals[b.month] || 0) + Math.abs(b.balance);
				}
			}

			// 1.5 Extract uncategorized candidates and map categories with transactions in active window
			const hasTxsKeys = new Set<string>();
			const uncatCandidates: any[] = [];
			for (const t of activeWindowTxs) {
				if (t.deleted || t.is_pending) continue;
				if (!t.category_id && !t.transfer_account_id) {
					uncatCandidates.push(t);
				}
				if (t.category_id && t.date) {
					const month = t.date.slice(0, 7) + '-01';
					hasTxsKeys.add(`${t.category_id}_${month}`);
				}
			}

			// 2. Resolve Uncategorized Transactions using targeted indexed reads
			let computedUncategorizedTransactions: any[] = [];
			if (uncatCandidates.length > 0 || uncatSubtxs.length > 0) {
				const parentIds = [...new Set(uncatSubtxs.map((st) => st.transaction_id))];
				const matchedIds = uncatCandidates
					.map((t) => t.matched_transaction_id)
					.filter((id): id is string => Boolean(id));
				const idsToFetch = [...new Set([...parentIds, ...matchedIds])];

				const fetchedTxsRaw =
					idsToFetch.length > 0 ? await db.transactions.bulkGet(idsToFetch) : [];
				const txsMap = new Map<string, any>(
					fetchedTxsRaw.filter(Boolean).map((t: any) => [t.id, t])
				);

				const splitParentIds = new Set<string>(parentIds);

				const validUncatTxs = uncatCandidates.filter((t) => {
					if (
						splitParentIds.has(t.id) ||
						(t.id.includes('_') && splitParentIds.has(t.id.split('_')[0]))
					) {
						return false;
					}
					const meta = t.account_id ? emberSync.accountMeta[t.account_id] : null;
					if (meta && !meta.onBudget) return false;
					if (t.matched_transaction_id) {
						const matched = txsMap.get(t.matched_transaction_id);
						if (matched && (matched.category_id || matched.transfer_account_id)) {
							return false;
						}
					}
					return true;
				});

				const validUncatSubtxs = uncatSubtxs
					.map((st) => {
						const parent = txsMap.get(st.transaction_id);
						return {
							id: st.id,
							date: parent ? parent.date : '',
							amount: st.amount,
							payee: parent ? parent.payee || 'Split Transaction' : 'Split Transaction',
							memo: st.memo || (parent ? parent.memo : '') || '',
							parentDeleted: parent ? parent.deleted : true,
							parentPending: parent ? parent.is_pending : false,
							accountId: parent ? parent.account_id : null
						};
					})
					.filter((st) => {
						if (st.date === '' || st.parentDeleted || st.parentPending) return false;
						const meta = st.accountId ? emberSync.accountMeta[st.accountId] : null;
						if (meta && !meta.onBudget) return false;
						return true;
					});

				computedUncategorizedTransactions = [
					...validUncatTxs.map((t) => ({
						id: t.id,
						date: t.date,
						amount: t.amount,
						payee: t.payee || 'Transaction',
						memo: t.memo || ''
					})),
					...validUncatSubtxs
				];

				for (const u of computedUncategorizedTransactions) {
					if (!u.date) continue;
					const month = u.date.slice(0, 7) + '-01';
					if (u.amount < 0) {
						overspendingTotals[month] = (overspendingTotals[month] || 0) + Math.abs(u.amount);
					}
				}
			}

			// Extract unique months from all available datasets to cover full budget history
			const uniqueMonthSet = new Set<string>();
			for (let i = 0; i < metadataList.length; i++) {
				uniqueMonthSet.add(metadataList[i].month);
			}
			for (let i = 0; i < allBudgets.length; i++) {
				uniqueMonthSet.add(allBudgets[i].month);
			}
			const keys = Array.from(uniqueMonthSet).sort();

			let computedAllMonths: string[] = [];
			if (keys.length === 0) {
				const startMonth = adjustMonthStr(currentMonthStr, -12);
				const endMonth = adjustMonthStr(currentMonthStr, 12);
				computedAllMonths = generateContinuousMonths(startMonth, endMonth);
			} else {
				const startMonth = keys[0];
				const maxKnownMonth =
					keys[keys.length - 1] > currentMonthStr ? keys[keys.length - 1] : currentMonthStr;
				const endMonth = adjustMonthStr(maxKnownMonth, 6);
				computedAllMonths = generateContinuousMonths(startMonth, endMonth);
			}

			// 6. Scheduled Transactions mapping using in-memory schedTxs
			const schedParentMap = new Map(schedTxs.map((p) => [p.id, p]));

			const projMonths = settingsService.scheduledProjectionMonths;
			let horizonMonthStr = '';
			if (projMonths === 0) {
				horizonMonthStr =
					computedAllMonths.length > 0 ? computedAllMonths[computedAllMonths.length - 1] : '';
			} else {
				const todayDate = new Date();
				todayDate.setMonth(todayDate.getMonth() + projMonths - 1);
				const y = todayDate.getFullYear();
				const m = String(todayDate.getMonth() + 1).padStart(2, '0');
				const lastDay = new Date(y, todayDate.getMonth() + 1, 0).getDate();
				horizonMonthStr = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
			}
			if (!horizonMonthStr) {
				const fallbackDate = new Date();
				fallbackDate.setMonth(fallbackDate.getMonth() + 2);
				const y = fallbackDate.getFullYear();
				const m = String(fallbackDate.getMonth() + 1).padStart(2, '0');
				const lastDay = new Date(y, fallbackDate.getMonth() + 1, 0).getDate();
				horizonMonthStr = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
			}

			const mappedSchedTxs = [];
			for (const t of schedTxs) {
				if (t.deleted) continue;
				let curDate = t.date;
				if (!curDate) continue;

				let safetyCounter = 0;
				while (curDate && curDate <= horizonMonthStr && safetyCounter < 100) {
					mappedSchedTxs.push({
						...t,
						date: curDate,
						occurrence_id: `${t.id}_${curDate}`
					});

					if (!t.frequency || t.frequency === 'Once' || t.frequency === 'Never') {
						break;
					}

					const next = getNextOccurrence(curDate, t.frequency, t.date);
					if (!next || next === curDate) {
						break;
					}
					curDate = next;
					safetyCounter++;
				}
			}

			const mappedSchedSubTxs = [];
			const orphanedSchedSubtxIds: string[] = [];
			for (const st of schedSubtxs) {
				if (st.deleted) {
					orphanedSchedSubtxIds.push(st.id);
					continue;
				}
				const parent = schedParentMap.get(st.transaction_id);
				if (!parent || parent.deleted) {
					orphanedSchedSubtxIds.push(st.id);
					continue;
				}

				let curDate = parent.date;
				if (!curDate) continue;

				let safetyCounter = 0;
				while (curDate && curDate <= horizonMonthStr && safetyCounter < 100) {
					mappedSchedSubTxs.push({
						id: st.id,
						occurrence_id: `${st.id}_${curDate}`,
						transaction_id: st.transaction_id,
						category_id: st.category_id,
						date: curDate,
						amount: st.amount,
						payee: parent.payee,
						memo: st.memo || parent.memo || '',
						account_id: parent.account_id,
						isSubtransaction: true
					});

					if (!parent.frequency || parent.frequency === 'Once' || parent.frequency === 'Never') {
						break;
					}

					const next = getNextOccurrence(curDate, parent.frequency, parent.date);
					if (!next || next === curDate) {
						break;
					}
					curDate = next;
					safetyCounter++;
				}
			}

			if (orphanedSchedSubtxIds.length > 0) {
				db.scheduled_subtransactions.bulkDelete(orphanedSchedSubtxIds).catch((err) => {
					console.warn(
						`[${getTimestamp()}] [Advanced Plan] Failed to prune orphaned scheduled subtransactions:`,
						err
					);
				});
			}

			// Prune any transactions in db.transactions that have been converted to scheduled transactions
			const schedTxIdSet = new Set(schedTxs.filter((p) => !p.deleted).map((p) => p.id));
			const staleConvertedTxIds = activeWindowTxs
				.filter((t) => schedTxIdSet.has(t.id))
				.map((t) => t.id);
			if (staleConvertedTxIds.length > 0) {
				db.transactions.bulkDelete(staleConvertedTxIds).catch((err) => {
					console.warn(
						`[${getTimestamp()}] [Advanced Plan] Failed to prune converted transactions:`,
						err
					);
				});
				db.subtransactions
					.where('transaction_id')
					.anyOf(staleConvertedTxIds)
					.delete()
					.catch((err) => {
						console.warn(
							`[${getTimestamp()}] [Advanced Plan] Failed to prune converted transaction subtransactions:`,
							err
						);
					});
			}

			const computedScheduledTransactions = [...mappedSchedTxs, ...mappedSchedSubTxs];

			// Retain existing historical budgets older than activeCutoff so we don't discard and re-fetch them every cycle
			const existingHistorical = this._monthlyBudgets.filter((b) => b.month < activeCutoff);
			const combinedBudgets =
				existingHistorical.length > 0 ? [...existingHistorical, ...allBudgets] : allBudgets;

			// Synchronously assign all reactive properties at once to prevent Svelte UI tearing
			this._categories = cats;
			this._groups = groups;
			this._monthlyBudgets = combinedBudgets;
			this._monthlyBudgetedTotals = budgetedTotals;
			this._monthlyOverspendingTotals = overspendingTotals;
			this._allMonths = computedAllMonths;
			this._monthlyMetadataList = metadataList;
			this._syncQueue = queue;
			this._scheduledTransactions = computedScheduledTransactions;
			this._uncategorizedTransactions = computedUncategorizedTransactions;
			this._activityHasTransactions = hasTxsKeys;
			this._loading = false;

			// Phase 2: Asynchronously hydrate remaining historical monthly budgets in background
			// Defer to allow the active 24-month window to render immediately and settle.
			// Only run if not already hydrated for this budget session.
			if (this._hasHydratedHistoryForBudget !== activeBudgetId) {
				if (this._hydrationTimer) clearTimeout(this._hydrationTimer);
				this._hydrationTimer = setTimeout(() => {
					this.hydrateHistoricalBudgetsInBackground(activeCutoff);
				}, 2000);
			}
		} catch (err) {
			console.error(`[${getTimestamp()}] [Advanced Plan] refreshAllFromDB error:`, err);
		} finally {
			this._isRefreshing = false;
			if (this._pendingRefreshAgain) {
				this._pendingRefreshAgain = false;
				this.scheduleRefresh(30);
			}
		}
	}

	// Reactive Getters
	get categories() {
		return this._categories;
	}
	get groups() {
		return this._groups;
	}
	get monthlyBudgets() {
		return this._monthlyBudgets;
	}
	get monthlyMetadataList() {
		return this._monthlyMetadataList;
	}
	get syncQueue() {
		return this._syncQueue;
	}
	get allMonths() {
		return this._allMonths;
	}
	get monthlyBudgetedTotals() {
		return this._monthlyBudgetedTotals;
	}
	get monthlyOverspendingTotals() {
		return this._monthlyOverspendingTotals;
	}
	get scheduledTransactions() {
		return this._scheduledTransactions;
	}
	get uncategorizedTransactions() {
		return this._uncategorizedTransactions;
	}
	get isLoading() {
		return this._loading;
	}
	get dbVersion() {
		return this._dbVersion;
	}
	get activityHasTransactions() {
		return this._activityHasTransactions;
	}

	optimisticUpdate(categoryId: string, month: string, newBudgeted: number) {
		const targetBudgetIdx = this._monthlyBudgets.findIndex(
			(b) => b.category_id === categoryId && b.month === month
		);
		const oldBudgeted = targetBudgetIdx !== -1 ? this._monthlyBudgets[targetBudgetIdx].budgeted : 0;
		const diff = newBudgeted - oldBudgeted;
		if (Math.abs(diff) < 0.001) return;

		// 1. Update target budget in memory
		if (targetBudgetIdx !== -1) {
			const target = this._monthlyBudgets[targetBudgetIdx];
			target.budgeted = newBudgeted;
			if (target.goal_under_funded !== undefined && target.goal_under_funded !== null) {
				const monthlyRequirement =
					target.goal_target !== undefined && target.goal_target !== null && target.goal_target > 0
						? target.goal_target
						: null;
				if (monthlyRequirement !== null) {
					target.goal_under_funded = Math.max(
						0,
						parseFloat((monthlyRequirement - newBudgeted).toFixed(2))
					);
				} else if (diff > 0) {
					target.goal_under_funded = Math.max(
						0,
						parseFloat((target.goal_under_funded - diff).toFixed(2))
					);
				}
			}
		} else {
			this._monthlyBudgets.push({
				category_id: categoryId,
				month,
				budgeted: newBudgeted,
				activity: 0,
				balance: 0,
				goal_under_funded: 0
			});
		}

		// 2. Propagate balance delta to future months in memory
		const editMonthIdx = this._allMonths.indexOf(month);
		if (editMonthIdx !== -1) {
			for (let i = editMonthIdx; i < this._allMonths.length; i++) {
				const m = this._allMonths[i];
				const b = this._monthlyBudgets.find((x) => x.category_id === categoryId && x.month === m);
				if (b) {
					b.balance += diff;
				}
			}
		}

		// 3. Update monthly metadata and budgeted totals in memory
		const metaIdx = this._monthlyMetadataList.findIndex((x) => x.month === month);
		if (metaIdx !== -1) {
			const meta = this._monthlyMetadataList[metaIdx];
			meta.budgeted = (meta.budgeted || 0) + diff;
			meta.to_be_budgeted = (meta.to_be_budgeted || 0) - diff;
			if (meta.available_to_budget !== undefined) {
				meta.available_to_budget = (meta.available_to_budget || 0) - diff;
			}
		}

		if (this._monthlyBudgetedTotals[month] !== undefined) {
			this._monthlyBudgetedTotals[month] += diff;
		} else {
			this._monthlyBudgetedTotals[month] = diff;
		}

		// Reassign references to trigger Svelte 5 runes and derived maps
		this._monthlyBudgets = [...this._monthlyBudgets];
		this._monthlyMetadataList = [...this._monthlyMetadataList];
		this._monthlyBudgetedTotals = { ...this._monthlyBudgetedTotals };
	}

	optimisticSnoozeUpdate(categoryId: string, month: string, isSnoozed: boolean) {
		const targetBudgetIdx = this._monthlyBudgets.findIndex(
			(b) => b.category_id === categoryId && b.month === month
		);
		const snoozeVal = isSnoozed ? new Date().toISOString() : null;
		if (targetBudgetIdx !== -1) {
			this._monthlyBudgets[targetBudgetIdx].goal_snoozed_at = snoozeVal;
		} else {
			this._monthlyBudgets.push({
				category_id: categoryId,
				month,
				budgeted: 0,
				activity: 0,
				balance: 0,
				goal_snoozed_at: snoozeVal
			});
		}
		// Re-assign array reference for Svelte reactivity
		this._monthlyBudgets = [...this._monthlyBudgets];
	}

	optimisticRenameCategory(categoryId: string, newName: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				name: newName
			};
			this._categories = [...this._categories];
		}
	}

	optimisticHideCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				hidden: true
			};
			this._categories = [...this._categories];
		}
	}

	optimisticUnhideCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				hidden: false
			};
			this._categories = [...this._categories];
		}
	}

	optimisticRenameCategoryGroup(groupId: string, newName: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				name: newName
			};
			this._groups = [...this._groups];
		}
	}

	optimisticHideCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				hidden: true
			};
			this._groups = [...this._groups];
		}
	}

	optimisticAddCategory(category: Category) {
		const exists = this._categories.some((c) => c.category_id === category.category_id);
		if (!exists) {
			this._categories = [...this._categories, category];
		}
	}

	reconcileCreatedCategoryId(tempCategoryId: string, realCategoryId?: string | null) {
		if (!tempCategoryId || tempCategoryId === realCategoryId) return;
		if (realCategoryId) {
			const realAlreadyInMemory = this._categories.some((c) => c.category_id === realCategoryId);
			if (realAlreadyInMemory) {
				this._categories = this._categories.filter((c) => c.category_id !== tempCategoryId);
				this._monthlyBudgets = this._monthlyBudgets.filter((b) => b.category_id !== tempCategoryId);
			} else {
				this._categories = this._categories.map((c) =>
					c.category_id === tempCategoryId ? { ...c, category_id: realCategoryId } : c
				);
				this._monthlyBudgets = this._monthlyBudgets.map((b) =>
					b.category_id === tempCategoryId ? { ...b, category_id: realCategoryId } : b
				);
			}
		} else {
			this._categories = this._categories.filter((c) => c.category_id !== tempCategoryId);
			this._monthlyBudgets = this._monthlyBudgets.filter((b) => b.category_id !== tempCategoryId);
		}
	}

	optimisticUnhideCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				hidden: false
			};
			this._groups = [...this._groups];
		}
	}

	optimisticDeleteCategory(categoryId: string) {
		const catIdx = this._categories.findIndex((c) => c.category_id === categoryId);
		if (catIdx !== -1) {
			this._categories[catIdx] = {
				...this._categories[catIdx],
				deleted: true
			};
			this._categories = [...this._categories];
		}
	}

	optimisticDeleteCategoryGroup(groupId: string) {
		const gIdx = this._groups.findIndex((g) => g.group_id === groupId);
		if (gIdx !== -1) {
			this._groups[gIdx] = {
				...this._groups[gIdx],
				deleted: true
			};
			this._groups = [...this._groups];
		}
		let catChanged = false;
		for (let i = 0; i < this._categories.length; i++) {
			if (this._categories[i].group_id === groupId && !this._categories[i].deleted) {
				this._categories[i] = {
					...this._categories[i],
					deleted: true
				};
				catChanged = true;
			}
		}
		if (catChanged) {
			this._categories = [...this._categories];
		}
	}

	// Async checker method to check local db population
	async getCategoryCount(): Promise<number> {
		return db.categories.count();
	}

	private _isHydratingHistory = false;

	private async hydrateHistoricalBudgetsInBackground(cutoffMonth: string) {
		if (this._isHydratingHistory) return;
		this._isHydratingHistory = true;
		try {
			const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';

			if (!activeBudgetId) {
				this._isHydratingHistory = false;
				return;
			}

			const historicalBudgets = await db.monthly_budgets
				.where('[budget_id+month]')
				.between([activeBudgetId, ''], [activeBudgetId, cutoffMonth], true, false)
				.toArray();

			this._hasHydratedHistoryForBudget = activeBudgetId;

			if (historicalBudgets.length === 0) {
				this._isHydratingHistory = false;
				return;
			}

			// Merge historical budgets with current in-memory budgets (avoiding duplicates)
			const existingKeySet = new Set(
				this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`)
			);
			const missingHistorical = historicalBudgets.filter(
				(b) => !existingKeySet.has(`${b.category_id}_${b.month}`)
			);

			if (missingHistorical.length > 0) {
				const newBudgetedTotals = { ...this._monthlyBudgetedTotals };
				const newOverspendingTotals = { ...this._monthlyOverspendingTotals };

				for (const b of missingHistorical) {
					newBudgetedTotals[b.month] = (newBudgetedTotals[b.month] || 0) + b.budgeted;
					if (b.balance < 0) {
						newOverspendingTotals[b.month] =
							(newOverspendingTotals[b.month] || 0) + Math.abs(b.balance);
					}
				}

				this._monthlyBudgets = [...this._monthlyBudgets, ...missingHistorical];
				this._monthlyBudgetedTotals = newBudgetedTotals;
				this._monthlyOverspendingTotals = newOverspendingTotals;

				const d = new Date();
				const time =
					d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
				console.warn(
					`[${time}] [Advanced Plan DB Refresh] Background hydration complete: +${missingHistorical.length} historical budgets merged.`
				);
			}
		} catch (err) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan] hydrateHistoricalBudgetsInBackground error:`,
				err
			);
		} finally {
			this._isHydratingHistory = false;
		}
	}

	/**
	 * On-demand fallback: ensures a specific month's budget data is in memory
	 * if the user navigates directly to a historical month before background hydration finishes.
	 */
	async ensureMonthLoaded(month: string) {
		const isLoaded = this._monthlyBudgets.some((b) => b.month === month);
		if (isLoaded) return;

		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl() || '';

		if (!activeBudgetId) return;

		try {
			const monthBudgets = await db.monthly_budgets
				.where('[budget_id+month]')
				.equals([activeBudgetId, month])
				.toArray();
			if (monthBudgets.length > 0) {
				const existingKeySet = new Set(
					this._monthlyBudgets.map((b) => `${b.category_id}_${b.month}`)
				);
				const missing = monthBudgets.filter(
					(b) => !existingKeySet.has(`${b.category_id}_${b.month}`)
				);
				if (missing.length > 0) {
					this._monthlyBudgets = [...this._monthlyBudgets, ...missing];
				}
			}
		} catch (err) {
			console.error(`[${getTimestamp()}] [Advanced Plan] ensureMonthLoaded(${month}) error:`, err);
		}
	}

	// Disposal hook
	destroy() {
		this._subs.forEach((s) => s.unsubscribe());
		this._subs = [];
	}
}

export const budgetRepository = new BudgetRepository();
