import { browser } from '$app/environment';
import { SvelteMap } from 'svelte/reactivity';
import {
	db,
	type MonthlyBudget,
	type MonthlyMetadata,
	type Category,
	type SyncQueueItem,
	isBudgetAssignmentItem
} from '../db';
export { isBudgetAssignmentItem };
import {
	generateUUID,
	getGroupBudgetEvents,
	getGroupBudgetStatus,
	getPreviousMonthStr,
	getTrailing12Months
} from '../utils';
import {
	buildCategoryJoinGroupMutation,
	buildCategoryLeaveGroupMutation,
	buildGroupActiveEventAmountSyncMutations,
	buildInheritedGroupNoteForNewCategory,
	type CategoryReconcileMutation
} from '../utils/groupCompanionLifecycle';
import { budgetRepository } from './budgetRepository.svelte';
import { isGhostSyntheticBudgetRow, propagateBudgetEditsToRows } from '../utils/budgetHorizon';
import { emberSync } from './emberSync.svelte';
import { createLogger } from './logger';
import type { ingestYnabBudget as IngestYnabBudgetFn } from './ynabSync';
import { roundToCent } from './targetAndAutoAssignEngine';

const log = createLogger('syncQueue');

export interface SyncLog {
	id: number;
	time: string;
	msg: string;
	type: 'info' | 'success' | 'warn' | 'error';
}

/**
 * SyncManager coordinates offline-first operations.
 * Written using Svelte 5 Runes for reactive global state management.
 */
class SyncManager {
	// Svelte 5 Runes for state management
	_isOnline = $state(true);
	_status = $state<'idle' | 'syncing' | 'offline' | 'error'>('idle');
	_queueLength = $state(0);
	_throttleSeconds = $state(3); // 3 seconds by default for visual demo; can be set to 18 seconds
	_processingId = $state<number | undefined>(undefined);
	_logs = $state<SyncLog[]>([]);
	_isWorkerRunning = false;

	_isInitialSyncComplete = $state(false);

	// Track the exact timestamp of the last successful API request to enforce strict rate-limiting
	_lastRequestTimestamp = 0;
	_lastDeltaSyncTimestamp = 0;

	private static readonly MAX_AUTO_RETRIES = 3;
	private static readonly MAX_SOFT_BOOT_RETRIES = 6;
	private failedRetryCounts = new Map<number, number>();
	private queueEpochByBudget = new Map<string, number>();

	public getQueueEpoch(budgetId?: string): number {
		const key = budgetId || emberSync.activeBudgetId || '__global__';
		return this.queueEpochByBudget.get(key) ?? 0;
	}

	public bumpQueueEpoch(budgetId?: string): number {
		const key = budgetId || emberSync.activeBudgetId || '__global__';
		const next = (this.queueEpochByBudget.get(key) ?? 0) + 1;
		this.queueEpochByBudget.set(key, next);
		return next;
	}
	private softBootRetries = 0;
	private deferredWorkerTimer: ReturnType<typeof setTimeout> | null = null;

	private scheduleDeferredWorkerRetry(delayMs: number) {
		if (this.deferredWorkerTimer) {
			clearTimeout(this.deferredWorkerTimer);
		}
		this.deferredWorkerTimer = setTimeout(() => {
			this.deferredWorkerTimer = null;
			if (this._isOnline && !this._isWorkerRunning) {
				this.startSyncWorker();
			}
		}, delayMs);
	}

	private isEligibleForSync(item: SyncQueueItem): boolean {
		if (item.status === 'pending') return true;
		if (item.status !== 'failed') return false;
		return (
			item.id === undefined ||
			(this.failedRetryCounts.get(item.id) ?? 0) < SyncManager.MAX_AUTO_RETRIES
		);
	}

	private recordRetryFailure(items: SyncQueueItem[]): number {
		let exhaustedCount = 0;
		for (const item of items) {
			if (item.id === undefined) continue;
			const nextCount = (this.failedRetryCounts.get(item.id) ?? 0) + 1;
			this.failedRetryCounts.set(item.id, nextCount);
			if (nextCount >= SyncManager.MAX_AUTO_RETRIES) {
				exhaustedCount++;
			}
		}
		return exhaustedCount;
	}

	private inFlightBatchResolvers = new SvelteMap<
		string,
		(result: {
			success: boolean;
			error?: string;
			createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>;
			failedItems?: Array<{ index: number; error: string }>;
			retryable?: boolean;
		}) => void
	>();

	acknowledgeBatch(
		batchId: string,
		success: boolean,
		error?: string,
		createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>,
		failedItems?: Array<{ index: number; error: string }>,
		retryable?: boolean
	) {
		const resolver = this.inFlightBatchResolvers.get(batchId);
		if (resolver) {
			resolver({ success, error, createdCategories, failedItems, retryable });
			this.inFlightBatchResolvers.delete(batchId);
		}
	}

	constructor() {
		if (browser) {
			emberSync.onBatchAcknowledged = (
				batchId: string,
				success: boolean,
				error?: string,
				createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>,
				failedItems?: Array<{ index: number; error: string }>,
				retryable?: boolean
			) => {
				this.acknowledgeBatch(batchId, success, error, createdCategories, failedItems, retryable);
			};

			emberSync.onBridgeReady = () => {
				if (this._queueLength > 0 && this._isOnline && !this._isWorkerRunning) {
					if (this.deferredWorkerTimer) {
						clearTimeout(this.deferredWorkerTimer);
						this.deferredWorkerTimer = null;
					}
					this.startSyncWorker();
				}
			};

			emberSync.onBudgetSwitched = () => {
				void this.updateQueueLength();
			};

			emberSync.onQueueChanged = () => {
				void this.updateQueueLength();
			};

			emberSync.onQueueClearedByUndo = (budgetId: string) => {
				this.bumpQueueEpoch(budgetId);
			};

			emberSync.onGroupCompanionReconcile = async (mutations: CategoryReconcileMutation[]) => {
				if (mutations.length > 0) {
					await this.bulkUpdateTargetsAndNotes(mutations);
				}
			};

			// Automatically tag newly created queue items with the active budget ID
			db.sync_queue.hook('creating', (_primKey, obj) => {
				if (!obj.budget_id && emberSync.activeBudgetId) {
					obj.budget_id = emberSync.activeBudgetId;
				}
			});

			// Reset any items that were left in 'syncing' state (due to reload/restart) and resume
			this.resetInterruptedSyncs()
				.then(() => this.updateQueueLength())
				.then(() => {
					if (this._queueLength > 0 && this._isOnline) {
						this.addLog(
							`Found ${this._queueLength} pending items in queue on startup. Resuming sync...`,
							'info'
						);
						this.startSyncWorker();
					}
					// Set initial sync complete so local Dexie renders instantly (offline-first)
					this._isInitialSyncComplete = true;
				});

			this.addLog('Dashboard Sync Manager initialized. Offline-first active.', 'success');
		}
	}

	// Getters and Setters
	get isInitialSyncComplete() {
		return this._isInitialSyncComplete;
	}

	get isOnline() {
		return this._isOnline;
	}

	set isOnline(value: boolean) {
		this._isOnline = value;
		if (value) {
			this.addLog('Connection state changed: ONLINE. Resuming background synchronization.', 'info');
			this._status = 'idle';
			this.startSyncWorker();
		} else {
			if (this.deferredWorkerTimer) {
				clearTimeout(this.deferredWorkerTimer);
				this.deferredWorkerTimer = null;
			}
			this.addLog('Connection state changed: OFFLINE. Local edits will queue.', 'warn');
			this._status = 'offline';
		}
	}

	get status() {
		return this._status;
	}

	get queueLength() {
		return this._queueLength;
	}

	get throttleSeconds() {
		return this._throttleSeconds;
	}

	set throttleSeconds(value: number) {
		this._throttleSeconds = value;
		this.addLog(`Sync throttle rate set to ${value} seconds.`, 'info');
	}

	get processingId() {
		return this._processingId;
	}

	get logs() {
		return this._logs;
	}

	/**
	 * Adds a log entry to the rolling activity console.
	 */
	addLog(msg: string, type: 'info' | 'success' | 'warn' | 'error' = 'info') {
		const d = new Date();
		const time =
			d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
		this._logs = [{ id: Math.random(), time, msg, type }, ...this._logs.slice(0, 49)];
		log.debug('queue.log', { type, msg });
	}

	/**
	 * Clears the sync console logs.
	 */
	clearLogs() {
		this._logs = [];
	}

	/**
	 * Collapses an incoming mutation into an existing pending/failed sync_queue item
	 * scoped to the active budget_id, or inserts a new pending item when none is editable
	 * (e.g. when an earlier mutation is currently 'syncing'). Prevents rapid-edit duplicate
	 * queue entries caused by `.first()` returning the in-flight 'syncing' row.
	 */
	private async upsertPendingQueueItem(
		categoryId: string,
		monthKey: string,
		budgetId: string | undefined,
		applyUpdate: (existing: SyncQueueItem, duplicates: SyncQueueItem[]) => void,
		createItem: () => Omit<SyncQueueItem, 'id'>
	): Promise<{ collapsed: boolean; hasActiveSync: boolean }> {
		const candidateItems = await db.sync_queue
			.where('[category_id+month]')
			.equals([categoryId, monthKey])
			.toArray();
		const scopedItems = budgetId
			? candidateItems.filter((i) => !i.budget_id || i.budget_id === budgetId)
			: candidateItems;
		const editableItems = scopedItems.filter(
			(i) => i.status === 'pending' || i.status === 'failed'
		);

		if (editableItems.length > 0) {
			const [primary, ...duplicates] = editableItems;
			const dupIds = duplicates.map((d) => d.id).filter((id): id is number => id !== undefined);
			if (dupIds.length > 0) {
				await db.sync_queue.bulkDelete(dupIds);
				for (const id of dupIds) {
					this.failedRetryCounts.delete(id);
				}
			}
			applyUpdate(primary, duplicates);
			if (budgetId && !primary.budget_id) {
				primary.budget_id = budgetId;
			}
			primary.timestamp = Date.now();
			primary.status = 'pending';
			primary.errorMessage = undefined;
			if (primary.id !== undefined) {
				this.failedRetryCounts.delete(primary.id);
			}
			await db.sync_queue.put(primary);
			return { collapsed: true, hasActiveSync: false };
		}

		const hasActiveSync = scopedItems.some((i) => i.status === 'syncing');
		const newItem = createItem();
		if (budgetId && !newItem.budget_id) {
			newItem.budget_id = budgetId;
		}
		await db.sync_queue.add(newItem);
		return { collapsed: false, hasActiveSync };
	}

	/**
	 * Persists one or more budget assignment updates to IndexedDB, propagating rollover-clamped
	 * balances across future months, updating monthly_metadata (budgeted + RTA), and collapsing
	 * or enqueueing sync_queue mutations inside a single atomic transaction.
	 */
	private async persistBudgetUpdatesToDexie(
		updates: { categoryId: string; month: string; newBudgeted: number; categoryName: string }[],
		currentBudgetId: string,
		logIndividual: boolean
	): Promise<void> {
		const persistStart = performance.now();
		const sortedUpdates = [...updates].sort((a, b) => a.month.localeCompare(b.month));
		const uniqueCategoryIds = [...new Set(sortedUpdates.map((u) => u.categoryId))];
		const minEditMonth = sortedUpdates[0].month;
		const prevOfMin = getPreviousMonthStr(minEditMonth);

		let txWaitMs = 0;
		let dirtyBudgetsCount = 0;
		let dirtyMetasCount = 0;
		const uniqueCategorySet = new Set(uniqueCategoryIds);
		const useBudgetRangeRead = Boolean(currentBudgetId && uniqueCategoryIds.length > 8);

		await db.transaction(
			'rw',
			[db.monthly_budgets, db.monthly_metadata, db.sync_queue],
			async () => {
				txWaitMs = Math.round((performance.now() - persistStart) * 10) / 10;

				const [existingMetaList, categoryBudgetRowsOrFlat, existingQueueRows] = await Promise.all([
					currentBudgetId
						? db.monthly_metadata
								.where('[budget_id+month]')
								.between([currentBudgetId, minEditMonth], [currentBudgetId, '9999-12-31'])
								.toArray()
						: db.monthly_metadata.filter((m) => m.month >= minEditMonth).toArray(),
					useBudgetRangeRead
						? db.monthly_budgets
								.where('[budget_id+month]')
								.between([currentBudgetId, prevOfMin], [currentBudgetId, '9999-12-31'])
								.toArray()
						: Promise.all(
								uniqueCategoryIds.map((catId) =>
									db.monthly_budgets
										.where('[category_id+month]')
										.between([catId, prevOfMin], [catId, '9999-12-31'])
										.toArray()
								)
							),
					currentBudgetId && typeof db.sync_queue.where === 'function'
						? db.sync_queue.where('budget_id').equals(currentBudgetId).toArray()
						: db.sync_queue.toArray()
				]);

				const metaByMonth = new Map<string, MonthlyMetadata>();
				let maxMetaMonth = '';
				for (const meta of existingMetaList) {
					metaByMonth.set(meta.month, meta);
					if (meta.month > maxMetaMonth) maxMetaMonth = meta.month;
				}

				const editedKeys = new Set<string>(sortedUpdates.map((u) => `${u.categoryId}_${u.month}`));
				const ghostKeysToDelete: [string, string][] = [];

				// Preload scoped monthly_budgets rows for the affected categories so rollover propagation
				// across future months is exact and requires only a single bulkPut at the end.
				const catBudgetsByCategory = new Map<string, Map<string, MonthlyBudget>>();
				const maxMaterializedByCategory = new Map<string, string>();
				if (useBudgetRangeRead) {
					for (const catId of uniqueCategoryIds) {
						catBudgetsByCategory.set(catId, new Map<string, MonthlyBudget>());
						maxMaterializedByCategory.set(catId, '');
					}
					for (const r of categoryBudgetRowsOrFlat as MonthlyBudget[]) {
						if (!uniqueCategorySet.has(r.category_id)) continue;
						if (!currentBudgetId || !r.budget_id || r.budget_id === currentBudgetId) {
							if (
								maxMetaMonth &&
								!editedKeys.has(`${r.category_id}_${r.month}`) &&
								isGhostSyntheticBudgetRow(r, maxMetaMonth)
							) {
								ghostKeysToDelete.push([r.category_id, r.month]);
								continue;
							}
							const byMonth = catBudgetsByCategory.get(r.category_id)!;
							byMonth.set(r.month, r);
							const prevMax = maxMaterializedByCategory.get(r.category_id) || '';
							if (r.month > prevMax) maxMaterializedByCategory.set(r.category_id, r.month);
						}
					}
				} else {
					const categoryBudgetRows = categoryBudgetRowsOrFlat as MonthlyBudget[][];
					for (let idx = 0; idx < uniqueCategoryIds.length; idx++) {
						const catId = uniqueCategoryIds[idx];
						const rows = categoryBudgetRows[idx];
						const byMonth = new Map<string, MonthlyBudget>();
						let maxMat = '';
						for (const r of rows) {
							if (!currentBudgetId || !r.budget_id || r.budget_id === currentBudgetId) {
								if (
									maxMetaMonth &&
									!editedKeys.has(`${r.category_id}_${r.month}`) &&
									isGhostSyntheticBudgetRow(r, maxMetaMonth)
								) {
									ghostKeysToDelete.push([r.category_id, r.month]);
									continue;
								}
								byMonth.set(r.month, r);
								if (r.month > maxMat) maxMat = r.month;
							}
						}
						catBudgetsByCategory.set(catId, byMonth);
						maxMaterializedByCategory.set(catId, maxMat);
					}
				}

				const allMonthsInRepo = budgetRepository.allMonths;
				const { dirtyBudgets, dirtyMetaMonths, appliedUpdates } = propagateBudgetEditsToRows({
					updates: sortedUpdates,
					budgetId: currentBudgetId,
					catBudgetsByCategory,
					metaByMonth,
					allMonthsSorted: allMonthsInRepo,
					maxMaterializedByCategory,
					alwaysMarkEditedCellDirty: true
				});

				// Collapse/enqueue all sync_queue updates in memory against the preloaded budget queue,
				// then commit in a single bulkPut (+ bulkDelete if duplicate editable rows existed).
				const queueByCell = new Map<string, SyncQueueItem[]>();
				for (const qi of existingQueueRows) {
					if (currentBudgetId && qi.budget_id && qi.budget_id !== currentBudgetId) continue;
					const key = `${qi.category_id}_${qi.month}`;
					let bucket = queueByCell.get(key);
					if (!bucket) {
						bucket = [];
						queueByCell.set(key, bucket);
					}
					bucket.push(qi);
				}

				const queueIdsToDelete: number[] = [];
				const dirtyQueueItems = new Set<SyncQueueItem>();
				const nowTs = Date.now();

				for (let idx = 0; idx < sortedUpdates.length; idx++) {
					const u = sortedUpdates[idx];
					const applied = appliedUpdates[idx];
					const parsedBudgeted = applied.parsedBudgeted;
					const movementAmount = applied.movementAmount;
					const cellKey = `${u.categoryId}_${u.month}`;
					const scopedItems = queueByCell.get(cellKey) ?? [];
					const editableItems = scopedItems.filter(
						(i) => i.status === 'pending' || i.status === 'failed'
					);

					let prevVal = 0;
					let collapsed = false;
					let hasActiveSync = false;

					if (editableItems.length > 0) {
						const [primary, ...duplicates] = editableItems;
						const dupIds = duplicates
							.map((d) => d.id)
							.filter((id): id is number => id !== undefined);
						for (const id of dupIds) {
							queueIdsToDelete.push(id);
							this.failedRetryCounts.delete(id);
						}
						if (duplicates.length > 0) {
							const dupSet = new Set(duplicates);
							queueByCell.set(
								cellKey,
								scopedItems.filter((item) => !dupSet.has(item))
							);
						}
						prevVal = primary.budgeted ?? 0;
						const dupMovement = duplicates.reduce((sum, d) => sum + (d.movement_amount ?? 0), 0);
						const prevMovement = primary.movement_amount ?? 0;
						primary.movement_amount = roundToCent(prevMovement + dupMovement + movementAmount);
						primary.budgeted = parsedBudgeted;
						primary.operation_type = 'budget';
						if (currentBudgetId && !primary.budget_id) {
							primary.budget_id = currentBudgetId;
						}
						primary.timestamp = nowTs;
						primary.status = 'pending';
						primary.errorMessage = undefined;
						if (primary.id !== undefined) {
							this.failedRetryCounts.delete(primary.id);
						}
						dirtyQueueItems.add(primary);
						collapsed = true;
					} else {
						hasActiveSync = scopedItems.some((i) => i.status === 'syncing');
						const newItem: SyncQueueItem = {
							category_id: u.categoryId,
							month: u.month,
							operation_type: 'budget',
							budgeted: parsedBudgeted,
							movement_amount: movementAmount,
							status: 'pending',
							timestamp: nowTs,
							budget_id: currentBudgetId || undefined
						};
						scopedItems.push(newItem);
						queueByCell.set(cellKey, scopedItems);
						dirtyQueueItems.add(newItem);
					}

					if (logIndividual) {
						if (collapsed) {
							this.addLog(
								`Collapsed mutation in queue for ${u.categoryName} (${u.month}): $${prevVal.toFixed(2)} → $${parsedBudgeted.toFixed(2)}`,
								'info'
							);
						} else {
							this.addLog(
								hasActiveSync
									? `Queued mutation for "${u.categoryName}" (${u.month}): $${parsedBudgeted.toFixed(2)} (Cell was active in sync)`
									: `Queued mutation for "${u.categoryName}" (${u.month}): $${parsedBudgeted.toFixed(2)}`,
								'info'
							);
						}
					}
				}

				dirtyBudgetsCount = dirtyBudgets.size;
				dirtyMetasCount = dirtyMetaMonths.size;
				const metasToPut: MonthlyMetadata[] = [];
				for (const m of dirtyMetaMonths) {
					const meta = metaByMonth.get(m);
					if (meta) metasToPut.push(meta);
				}

				const writeOps: Array<Promise<unknown>> = [];
				if (queueIdsToDelete.length > 0) {
					writeOps.push(db.sync_queue.bulkDelete(queueIdsToDelete));
				}
				if (dirtyQueueItems.size > 0) {
					const queueList = Array.from(dirtyQueueItems);
					if (typeof db.sync_queue.bulkPut === 'function') {
						writeOps.push(db.sync_queue.bulkPut(queueList));
					} else {
						writeOps.push(
							Promise.all(
								queueList.map((item) =>
									item.id !== undefined ? db.sync_queue.put(item) : db.sync_queue.add(item)
								)
							)
						);
					}
				}
				if (ghostKeysToDelete.length > 0 && typeof db.monthly_budgets.bulkDelete === 'function') {
					writeOps.push(db.monthly_budgets.bulkDelete(ghostKeysToDelete));
				}
				if (dirtyBudgets.size > 0) {
					writeOps.push(db.monthly_budgets.bulkPut(Array.from(dirtyBudgets.values())));
				}
				if (metasToPut.length > 0) {
					writeOps.push(db.monthly_metadata.bulkPut(metasToPut));
				}
				if (writeOps.length > 0) {
					await Promise.all(writeOps);
				}
			}
		);
		await this.updateQueueLength();

		const persistMs = performance.now() - persistStart;
		if (updates.length > 1 || persistMs >= 30) {
			log.metric('perf.persist_budget_ms', persistMs, {
				updateCount: updates.length,
				txWaitMs,
				dirtyBudgets: dirtyBudgetsCount,
				dirtyMetas: dirtyMetasCount
			});
		}
	}

	/**
	 * Instantly updates the local IndexedDB database, propagates the balance changes
	 * forward through future months, and queues the change in the sync queue.
	 */
	async updateBudget(
		categoryId: string,
		month: string,
		newBudgeted: number,
		categoryName: string
	): Promise<void> {
		const parsedBudgeted = roundToCent(isNaN(newBudgeted) ? 0 : newBudgeted);

		this.addLog(
			`Local write: Updating "${categoryName}" for ${month} to $${parsedBudgeted.toFixed(2)}`,
			'info'
		);

		// 1. Optimistic update in memory (Tier 1)
		budgetRepository.optimisticUpdate(categoryId, month, parsedBudgeted);
		const currentBudgetId = emberSync.activeBudgetId || '';
		emberSync.recordRecentEdit(categoryId, month, parsedBudgeted, currentBudgetId);

		// 2. Persist atomically to IndexedDB + sync_queue (updates queueLength + budgetRepository.syncQueue)
		await this.persistBudgetUpdatesToDexie(
			[{ categoryId, month, newBudgeted: parsedBudgeted, categoryName }],
			currentBudgetId,
			true
		);

		// Trigger background sync
		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	async bulkUpdateBudgets(
		updates: { categoryId: string; month: string; newBudgeted: number; categoryName: string }[],
		startWorker: boolean = true
	): Promise<void> {
		if (updates.length === 0) return;

		this.addLog(
			`Local write: Performing bulk update of ${updates.length} category budgets`,
			'info'
		);

		// 1. Single-pass optimistic batch update in memory (Tier 1)
		const currentBudgetId = emberSync.activeBudgetId || '';
		const normalizedUpdates = updates.map((u) => ({
			...u,
			newBudgeted: roundToCent(isNaN(u.newBudgeted) ? 0 : u.newBudgeted)
		}));
		budgetRepository.optimisticBulkUpdate(normalizedUpdates);
		for (const u of normalizedUpdates) {
			emberSync.recordRecentEdit(u.categoryId, u.month, u.newBudgeted, currentBudgetId);
		}

		// 2. Perform all database writes inside a single transaction (updates queueLength)
		await this.persistBudgetUpdatesToDexie(normalizedUpdates, currentBudgetId, false);

		// Trigger background sync
		if (startWorker && this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Queues category note updates and budget assignment updates together before starting the
	 * sync worker so they commit as a single YNAB EntityManager ChangeSet (and single Undo step).
	 */
	async bulkUpdateNotesAndBudgets(
		noteUpdates: Array<{ categoryId: string; note: string | null; categoryName: string }>,
		budgetUpdates: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}>
	): Promise<void> {
		if (noteUpdates.length === 0 && budgetUpdates.length === 0) return;

		if (noteUpdates.length > 0) {
			await this.bulkUpdateNotes(noteUpdates, false);
		}
		if (budgetUpdates.length > 0) {
			await this.bulkUpdateBudgets(budgetUpdates, false);
		}

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly queues a target config mutation in the sync queue.
	 * Collapses/overwrites existing pending target configurations for the category.
	 */
	async updateTarget(
		categoryId: string,
		goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null,
		goalTarget: number | null,
		goalTargetMonth: string | null = null,
		goalNeedsWholeAmount: boolean | null = null,
		goalCadence: number | null = null,
		goalCadenceFrequency: number | null = null,
		goalDay: number | null = null,
		categoryName?: string,
		goalCreatedOn?: string | null
	): Promise<void> {
		await this.updateTargetAndNote({
			categoryId,
			categoryName,
			target: {
				goalType,
				goalTarget,
				goalTargetMonth,
				goalNeedsWholeAmount,
				goalCadence,
				goalCadenceFrequency,
				goalDay,
				goalCreatedOn
			}
		});
	}

	/**
	 * Atomically updates a category's native target and/or note within a single Dexie transaction
	 * and sync worker batch so switching between native and note-backed targets commits as a single
	 * YNAB EntityManager ChangeSet (and single Undo step).
	 */
	async updateTargetAndNote(
		params: {
			categoryId: string;
			categoryName?: string;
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
			note?: {
				value: string | null;
			};
		},
		startWorker: boolean = true
	): Promise<void> {
		const { categoryId, categoryName, target, note } = params;
		if (!target && !note) return;

		const label = categoryName || categoryId;
		if (target && note) {
			this.addLog(
				`Local write: Queueing atomic target + note update for "${label}" to YNAB`,
				'info'
			);
		} else if (target) {
			this.addLog(`Local write: Queueing target update for "${label}" to YNAB`, 'info');
		} else {
			this.addLog(`Local write: Queueing category note update for "${label}" to YNAB`, 'info');
		}

		const currentBudgetId = emberSync.activeBudgetId || undefined;
		const roundedGoalTarget =
			target && target.goalTarget !== null && !isNaN(target.goalTarget)
				? roundToCent(target.goalTarget)
				: null;

		// 1. Instant 0ms optimistic updates in memory
		if (target) {
			budgetRepository.optimisticUpdateTarget(
				categoryId,
				target.goalType,
				roundedGoalTarget,
				target.goalTargetMonth ?? null,
				target.goalNeedsWholeAmount ?? null,
				target.goalCadence ?? null,
				target.goalCadenceFrequency ?? null,
				target.goalDay ?? null,
				categoryName,
				target.goalCreatedOn
			);
		}
		if (note) {
			budgetRepository.optimisticUpdateCategoryNote(categoryId, note.value);
		}

		const txTables = target
			? [db.sync_queue, db.categories, db.monthly_budgets]
			: [db.sync_queue, db.categories];

		await db.transaction('rw', txTables, async () => {
			// 2. Update local category model in Dexie (scoped to active budget)
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				if (target) {
					category.goal_type = target.goalType;
					category.goal_target = roundedGoalTarget;
					category.goal_target_month = target.goalTargetMonth ?? null;
					category.goal_needs_whole_amount = target.goalNeedsWholeAmount ?? null;
					category.goal_cadence = target.goalCadence ?? null;
					category.goal_cadence_frequency = target.goalCadenceFrequency ?? null;
					category.goal_day = target.goalDay ?? null;
					if (target.goalCreatedOn !== undefined) {
						category.goal_created_on = target.goalCreatedOn;
						category.goal_creation_month = target.goalCreatedOn;
					}
					if (categoryName) category.name = categoryName;
				}
				if (note) {
					category.note = note.value;
				}
				await db.categories.put(category);
			}

			// 2b. Clear cached native goal calculation fields on monthly_budgets of this category
			// strictly scoped to the active budget so Fresh Start / shared category IDs cannot cross-mutate
			if (target) {
				const existingBudgets = await db.monthly_budgets
					.where('[category_id+month]')
					.between([categoryId, ''], [categoryId, '~'])
					.toArray();
				const budgetsToUpdate: MonthlyBudget[] = [];
				for (const mb of existingBudgets) {
					if (currentBudgetId && mb.budget_id && mb.budget_id !== currentBudgetId) {
						continue;
					}
					if (
						mb.goal_target !== null ||
						mb.goal_under_funded !== null ||
						mb.goal_percentage_complete !== null ||
						mb.goal_overall_left !== null ||
						mb.goal_overall_funded !== null
					) {
						mb.goal_target = null;
						mb.goal_under_funded = null;
						mb.goal_percentage_complete = null;
						mb.goal_overall_left = null;
						mb.goal_overall_funded = null;
						budgetsToUpdate.push(mb);
					}
				}
				if (budgetsToUpdate.length > 0) {
					await db.monthly_budgets.bulkPut(budgetsToUpdate);
				}
			}

			const nowTs = Date.now();

			// 3. Enqueue/collapse target and/or note items inside the SAME transaction so
			// startSyncWorker picks both up in one APPLY_NATIVE_BATCH_WRITE ChangeSet.
			if (target) {
				const { collapsed, hasActiveSync } = await this.upsertPendingQueueItem(
					categoryId,
					'target',
					currentBudgetId,
					(existingItem) => {
						existingItem.goal_type = target.goalType;
						existingItem.goal_target = roundedGoalTarget;
						existingItem.goal_target_month = target.goalTargetMonth ?? null;
						existingItem.goal_needs_whole_amount = target.goalNeedsWholeAmount ?? null;
						existingItem.goal_cadence = target.goalCadence ?? null;
						existingItem.goal_cadence_frequency = target.goalCadenceFrequency ?? null;
						existingItem.goal_day = target.goalDay ?? null;
						if (target.goalCreatedOn !== undefined) {
							existingItem.goal_created_on = target.goalCreatedOn;
						}
						existingItem.operation_type = 'target';
					},
					() => ({
						budget_id: currentBudgetId,
						category_id: categoryId,
						month: 'target',
						operation_type: 'target',
						goal_type: target.goalType,
						goal_target: roundedGoalTarget,
						goal_created_on: target.goalCreatedOn,
						goal_target_month: target.goalTargetMonth ?? null,
						goal_needs_whole_amount: target.goalNeedsWholeAmount ?? null,
						goal_cadence: target.goalCadence ?? null,
						goal_cadence_frequency: target.goalCadenceFrequency ?? null,
						goal_day: target.goalDay ?? null,
						status: 'pending',
						timestamp: nowTs
					})
				);

				if (collapsed) {
					this.addLog(`Collapsed target mutation in queue for "${label}"`, 'info');
				} else {
					this.addLog(
						hasActiveSync
							? `Queued target mutation for "${label}" (Target was active in sync)`
							: `Queued target mutation for "${label}"`,
						'info'
					);
				}
			}

			if (note) {
				const { collapsed, hasActiveSync } = await this.upsertPendingQueueItem(
					categoryId,
					'note',
					currentBudgetId,
					(existingItem) => {
						existingItem.note = note.value;
						existingItem.operation_type = 'note';
					},
					() => ({
						budget_id: currentBudgetId,
						category_id: categoryId,
						month: 'note',
						operation_type: 'note',
						note: note.value,
						status: 'pending',
						timestamp: nowTs
					})
				);

				if (collapsed) {
					this.addLog(`Collapsed note mutation in queue for "${label}"`, 'info');
				} else {
					this.addLog(
						hasActiveSync
							? `Queued note mutation for "${label}" (Note was active in sync)`
							: `Queued note mutation for "${label}"`,
						'info'
					);
				}
			}
		});

		await this.updateQueueLength();

		// Trigger background sync once for the combined atomic batch
		if (startWorker && this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Queues multiple category target and/or note updates before starting the sync worker so
	 * group target enable/delete/override operations commit as one single YNAB ChangeSet
	 * (and one single Undo step).
	 */
	async bulkUpdateTargetsAndNotes(
		items: Array<{
			categoryId: string;
			categoryName?: string;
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
			note?: {
				value: string | null;
			};
		}>,
		startWorker: boolean = true
	): Promise<void> {
		const validItems = items.filter((i) => i.target || i.note);
		if (validItems.length === 0) return;

		for (const item of validItems) {
			await this.updateTargetAndNote(item, false);
		}

		if (startWorker && this._isOnline) {
			this.startSyncWorker();
		}
	}

	private getCurrentMonthPrefix(): string {
		const today = new Date();
		return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
	}

	private createBudgetedLookup(): (categoryId: string, monthDbStr: string) => number {
		const map = new Map<string, number>();
		const budgets = budgetRepository.monthlyBudgets ?? [];
		for (let i = 0; i < budgets.length; i++) {
			const b = budgets[i];
			map.set(`${b.category_id}_${b.month}`, b.budgeted || 0);
		}
		return (categoryId: string, monthDbStr: string) => map.get(`${categoryId}_${monthDbStr}`) ?? 0;
	}

	private async readScopedGroupCategories(
		groupId: string,
		currentBudgetId?: string
	): Promise<Category[]> {
		if (!groupId || typeof db.categories.where !== 'function') return [];
		const rows = await db.categories.where('group_id').equals(groupId).toArray();
		return rows.filter((c) => !currentBudgetId || !c.budget_id || c.budget_id === currentBudgetId);
	}

	private mergeReconcileMutations(
		...lists: Array<CategoryReconcileMutation | CategoryReconcileMutation[] | null | undefined>
	): CategoryReconcileMutation[] {
		const byId = new Map<string, CategoryReconcileMutation>();
		for (const entry of lists) {
			if (!entry) continue;
			const items = Array.isArray(entry) ? entry : [entry];
			for (const mut of items) {
				const existing = byId.get(mut.categoryId);
				if (!existing) {
					byId.set(mut.categoryId, mut);
				} else {
					byId.set(mut.categoryId, {
						...existing,
						...(mut.note ? { note: mut.note } : {}),
						...(mut.target ? { target: mut.target } : {})
					});
				}
			}
		}
		return Array.from(byId.values());
	}

	/**
	 * Instantly snoozes or unsnoozes a target config mutation in the monthly budget record.
	 * Queues a sync queue item to update YNAB's server.
	 */
	async snoozeTarget(
		categoryId: string,
		month: string,
		isSnoozed: boolean,
		categoryName: string
	): Promise<void> {
		const snoozeVal = isSnoozed ? new Date().toISOString() : null;
		this.addLog(
			`Local write: ${isSnoozed ? 'Snoozing' : 'Unsnoozing'} target for "${categoryName}" in ${month}`,
			'info'
		);

		const apiMonth = month.length === 7 ? `${month}-01` : month;
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// Optimistically update in-memory budgetRepository for instant UI reactivity
		budgetRepository.optimisticSnoozeUpdate(categoryId, apiMonth, isSnoozed);

		await db.transaction('rw', [db.sync_queue, db.monthly_budgets], async () => {
			// 1. Update local monthly budget record optimistically (scoped to active budget)
			const budget = await db.monthly_budgets.get([categoryId, apiMonth]);
			if (budget) {
				if (!currentBudgetId || !budget.budget_id || budget.budget_id === currentBudgetId) {
					budget.goal_snoozed_at = snoozeVal;
					if (!budget.budget_id && currentBudgetId) budget.budget_id = currentBudgetId;
					await db.monthly_budgets.put(budget);
				}
			} else {
				const rangeQuery = db.monthly_budgets
					.where('[category_id+month]')
					.between([categoryId, ''], [categoryId, apiMonth], true, false);
				let prevRow: MonthlyBudget | undefined;
				if (typeof rangeQuery.filter === 'function') {
					prevRow = await rangeQuery
						.filter((r) => !currentBudgetId || !r.budget_id || r.budget_id === currentBudgetId)
						.last();
				} else {
					const priorRows = await rangeQuery.toArray();
					const scopedPrior = priorRows.filter(
						(r) => !currentBudgetId || !r.budget_id || r.budget_id === currentBudgetId
					);
					prevRow = scopedPrior[scopedPrior.length - 1];
				}
				const seededBalance = Math.max(0, roundToCent(prevRow?.balance ?? 0));
				await db.monthly_budgets.put({
					category_id: categoryId,
					budget_id: currentBudgetId,
					month: apiMonth,
					budgeted: 0,
					activity: 0,
					balance: seededBalance,
					goal_snoozed_at: snoozeVal
				});
			}

			// 2. Add or collapse snooze sync queue item for this cell to trigger sync
			const queueMonthKey = `${apiMonth}_snooze`;
			await this.upsertPendingQueueItem(
				categoryId,
				queueMonthKey,
				currentBudgetId,
				(existingItem) => {
					existingItem.goal_snoozed_at = snoozeVal;
					existingItem.operation_type = 'snooze';
				},
				() => ({
					budget_id: currentBudgetId,
					category_id: categoryId,
					month: queueMonthKey,
					operation_type: 'snooze',
					goal_snoozed_at: snoozeVal,
					status: 'pending',
					timestamp: Date.now()
				})
			);
		});

		await this.updateQueueLength();

		// Trigger background sync
		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly queues a category note mutation in the sync queue.
	 * Collapses/overwrites existing pending note configurations for the category.
	 */
	async updateNote(categoryId: string, note: string | null, categoryName: string): Promise<void> {
		this.addLog(`Local write: Queueing category note update for "${categoryName}" to YNAB`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Instant 0ms optimistic update in memory
		budgetRepository.optimisticUpdateCategoryNote(categoryId, note);

		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			// 2. Update local category note in Dexie (scoped to active budget)
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				category.note = note;
				await db.categories.put(category);
			}

			// 3. Check for existing pending note in sync queue
			const { collapsed, hasActiveSync } = await this.upsertPendingQueueItem(
				categoryId,
				'note',
				currentBudgetId,
				(existingItem) => {
					existingItem.note = note;
					existingItem.operation_type = 'note';
				},
				() => ({
					budget_id: currentBudgetId,
					category_id: categoryId,
					month: 'note',
					operation_type: 'note',
					note,
					status: 'pending',
					timestamp: Date.now()
				})
			);

			if (collapsed) {
				this.addLog(`Collapsed note mutation in queue for "${categoryName}"`, 'info');
			} else {
				this.addLog(
					hasActiveSync
						? `Queued note mutation for "${categoryName}" (Note was active in sync)`
						: `Queued note mutation for "${categoryName}"`,
					'info'
				);
			}
		});

		await this.updateQueueLength();

		// Trigger background sync
		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Batches multiple category note mutations into a single atomic Dexie transaction
	 * and sync queue pass to avoid N+1 transactions during group operations.
	 */
	async bulkUpdateNotes(
		updates: Array<{ categoryId: string; note: string | null; categoryName: string }>,
		startWorker: boolean = true
	): Promise<void> {
		if (updates.length === 0) return;

		this.addLog(`Local write: Queueing ${updates.length} category note updates to YNAB`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory updates
		for (const u of updates) {
			budgetRepository.optimisticUpdateCategoryNote(u.categoryId, u.note);
		}

		// 2. Persist all category notes and sync_queue items inside a single atomic transaction
		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			const existingCats = await db.categories.bulkGet(updates.map((u) => u.categoryId));
			const catsToPut: Category[] = [];
			for (let i = 0; i < updates.length; i++) {
				const cat = existingCats[i];
				if (cat && (!currentBudgetId || !cat.budget_id || cat.budget_id === currentBudgetId)) {
					cat.note = updates[i].note;
					catsToPut.push(cat);
				}
			}
			if (catsToPut.length > 0) {
				await db.categories.bulkPut(catsToPut);
			}

			for (const u of updates) {
				await this.upsertPendingQueueItem(
					u.categoryId,
					'note',
					currentBudgetId,
					(existingItem) => {
						existingItem.note = u.note;
						existingItem.operation_type = 'note';
					},
					() => ({
						budget_id: currentBudgetId,
						category_id: u.categoryId,
						month: 'note',
						operation_type: 'note',
						note: u.note,
						status: 'pending',
						timestamp: Date.now()
					})
				);
			}
		});

		await this.updateQueueLength();

		if (startWorker && this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly queues a month note mutation in the sync queue.
	 * Collapses/overwrites existing pending month notes for the month.
	 */
	async updateMonthNote(month: string, note: string | null): Promise<void> {
		this.addLog(`Local write: Queueing month note update for ${month} to YNAB`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || '';
		const recordId = currentBudgetId ? `${currentBudgetId}_${month}` : month;

		// 1. Instant 0ms optimistic update in memory
		budgetRepository.optimisticUpdateMonthNote(month, note);

		await db.transaction('rw', [db.sync_queue, db.monthly_metadata], async () => {
			// 2. Update local monthly metadata note in Dexie (strictly scoped when active budget is known)
			let metadata = await db.monthly_metadata.get(recordId);
			if (!metadata && !currentBudgetId) {
				metadata = await db.monthly_metadata.filter((m) => m.month === month).first();
			}
			if (!metadata) {
				metadata = {
					id: recordId,
					budget_id: currentBudgetId,
					month,
					income: 0,
					to_be_budgeted: 0,
					note: null
				};
			}
			metadata.id = recordId;
			if (currentBudgetId) metadata.budget_id = currentBudgetId;
			metadata.note = note;
			await db.monthly_metadata.put(metadata);

			// 3. Check for existing pending month note in sync queue (scoped by budget_id)
			const { collapsed, hasActiveSync } = await this.upsertPendingQueueItem(
				month,
				'month_note',
				currentBudgetId || undefined,
				(existingItem) => {
					existingItem.note = note;
					existingItem.operation_type = 'month_note';
				},
				() => ({
					budget_id: currentBudgetId,
					category_id: month,
					month: 'month_note',
					operation_type: 'month_note',
					note,
					status: 'pending',
					timestamp: Date.now()
				})
			);

			if (collapsed) {
				this.addLog(`Collapsed month note mutation in queue for ${month}`, 'info');
			} else {
				this.addLog(
					hasActiveSync
						? `Queued month note mutation for ${month} (Note was active in sync)`
						: `Queued month note mutation for ${month}`,
					'info'
				);
			}
		});

		await this.updateQueueLength();

		// Trigger background sync
		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly renames a category in memory and IndexedDB, then queues a sync mutation.
	 */
	async renameCategory(categoryId: string, newName: string): Promise<void> {
		const trimmedName = newName.trim();
		if (!trimmedName) return;

		this.addLog(`Local write: Renaming category ${categoryId} to "${trimmedName}"`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory update for zero-latency UI update
		budgetRepository.optimisticRenameCategory(categoryId, trimmedName);

		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			// 2. Update local category model (scoped to active budget)
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				category.name = trimmedName;
				await db.categories.put(category);
			}

			// 3. Queue rename mutation in sync_queue (budget-scoped pending collapse)
			await this.upsertPendingQueueItem(
				categoryId,
				'rename_category',
				currentBudgetId,
				(existingItem) => {
					existingItem.category_name = trimmedName;
					existingItem.operation_type = 'rename_category';
				},
				() => ({
					budget_id: currentBudgetId,
					category_id: categoryId,
					month: 'rename_category',
					operation_type: 'rename_category',
					category_name: trimmedName,
					status: 'pending',
					timestamp: Date.now()
				})
			);
		});

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	private async enqueueVisibilityMutation(
		entityId: string,
		queueKey: string,
		opposingQueueKey: string,
		isHidden: boolean,
		budgetId?: string
	): Promise<void> {
		const [sameItemsRaw, opposingItemsRaw] = await Promise.all([
			db.sync_queue.where('[category_id+month]').equals([entityId, queueKey]).toArray(),
			db.sync_queue.where('[category_id+month]').equals([entityId, opposingQueueKey]).toArray()
		]);
		const inBudget = (item: SyncQueueItem) =>
			!budgetId || !item.budget_id || item.budget_id === budgetId;

		const opposingToDelete = opposingItemsRaw
			.filter(
				(i) =>
					inBudget(i) && (i.status === 'pending' || i.status === 'failed') && i.id !== undefined
			)
			.map((i) => i.id!);
		if (opposingToDelete.length > 0) {
			await db.sync_queue.bulkDelete(opposingToDelete);
			for (const id of opposingToDelete) {
				this.failedRetryCounts.delete(id);
			}
		}

		const sameEditable = sameItemsRaw.filter(
			(i) => inBudget(i) && (i.status === 'pending' || i.status === 'failed')
		);
		if (sameEditable.length > 0) {
			const [primary, ...duplicates] = sameEditable;
			const dupIds = duplicates.map((d) => d.id).filter((id): id is number => id !== undefined);
			if (dupIds.length > 0) {
				await db.sync_queue.bulkDelete(dupIds);
				for (const id of dupIds) {
					this.failedRetryCounts.delete(id);
				}
			}
			primary.is_hidden = isHidden;
			primary.operation_type = queueKey;
			if (budgetId && !primary.budget_id) primary.budget_id = budgetId;
			primary.timestamp = Date.now();
			primary.status = 'pending';
			primary.errorMessage = undefined;
			await db.sync_queue.put(primary);
		} else {
			await db.sync_queue.add({
				...(budgetId ? { budget_id: budgetId } : {}),
				category_id: entityId,
				month: queueKey,
				operation_type: queueKey,
				is_hidden: isHidden,
				status: 'pending',
				timestamp: Date.now()
			});
		}
	}

	/**
	 * Instantly marks a category as hidden in memory and IndexedDB, then queues a sync mutation.
	 */
	async hideCategory(categoryId: string): Promise<void> {
		this.addLog(`Local write: Hiding category ${categoryId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;
		let reconcileMutations: CategoryReconcileMutation[] = [];
		const preHideCat = await db.categories.get(categoryId);
		if (
			preHideCat &&
			!preHideCat.hidden &&
			!preHideCat.deleted &&
			(!currentBudgetId || !preHideCat.budget_id || preHideCat.budget_id === currentBudgetId)
		) {
			const groupCats = await this.readScopedGroupCategories(preHideCat.group_id, currentBudgetId);
			const remainingActive = groupCats.filter(
				(c) => c.category_id !== categoryId && !c.hidden && !c.deleted
			);
			const leaveMut = buildCategoryLeaveGroupMutation(preHideCat, remainingActive);
			const syncMuts =
				remainingActive.length > 0
					? buildGroupActiveEventAmountSyncMutations(
							remainingActive,
							this.getCurrentMonthPrefix(),
							this.createBudgetedLookup()
						)
					: [];
			reconcileMutations = this.mergeReconcileMutations(leaveMut, syncMuts);
		}

		// 1. Optimistic in-memory update
		budgetRepository.optimisticHideCategory(categoryId);

		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			// 2. Update local category in Dexie (scoped to active budget)
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				category.hidden = true;
				await db.categories.put(category);
			}

			// 3. Queue hide mutation in sync_queue (collapsing opposing/duplicate entries)
			await this.enqueueVisibilityMutation(
				categoryId,
				'hide_category',
				'unhide_category',
				true,
				currentBudgetId
			);
		});

		if (reconcileMutations.length > 0) {
			await this.bulkUpdateTargetsAndNotes(reconcileMutations, false);
		}

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly unhides a category in memory and IndexedDB, then queues a sync mutation.
	 */
	async unhideCategory(categoryId: string): Promise<void> {
		this.addLog(`Local write: Unhiding category ${categoryId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;
		let reconcileMutations: CategoryReconcileMutation[] = [];
		const preUnhideCat = await db.categories.get(categoryId);
		if (
			preUnhideCat &&
			preUnhideCat.hidden &&
			!preUnhideCat.deleted &&
			(!currentBudgetId || !preUnhideCat.budget_id || preUnhideCat.budget_id === currentBudgetId)
		) {
			const groupCats = await this.readScopedGroupCategories(
				preUnhideCat.group_id,
				currentBudgetId
			);
			const otherActive = groupCats.filter(
				(c) => c.category_id !== categoryId && !c.hidden && !c.deleted
			);
			const joinMut = buildCategoryJoinGroupMutation(preUnhideCat, otherActive, {
				stripPreviousGroup: true
			});
			const virtualUnhidden: Category = {
				...preUnhideCat,
				hidden: false,
				...(joinMut?.note ? { note: joinMut.note.value } : {})
			};
			const syncMuts = buildGroupActiveEventAmountSyncMutations(
				[...otherActive, virtualUnhidden],
				this.getCurrentMonthPrefix(),
				this.createBudgetedLookup()
			);
			reconcileMutations = this.mergeReconcileMutations(joinMut, syncMuts);
		}

		// 1. Optimistic in-memory update
		budgetRepository.optimisticUnhideCategory(categoryId);

		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			// 2. Update local category model in Dexie (scoped to active budget)
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				category.hidden = false;
				await db.categories.put(category);
			}

			// 3. Queue unhide mutation in sync_queue (collapsing opposing/duplicate entries)
			await this.enqueueVisibilityMutation(
				categoryId,
				'unhide_category',
				'hide_category',
				false,
				currentBudgetId
			);
		});

		if (reconcileMutations.length > 0) {
			await this.bulkUpdateTargetsAndNotes(reconcileMutations, false);
		}

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Dispatches category deletion to YNAB native budget service / sync queue.
	 */
	async deleteCategory(categoryId: string): Promise<void> {
		this.addLog(`Local write: Deleting category ${categoryId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;
		let eventSyncMutations: CategoryReconcileMutation[] = [];
		const preDeleteCat = await db.categories.get(categoryId);
		if (
			preDeleteCat &&
			!preDeleteCat.hidden &&
			!preDeleteCat.deleted &&
			(!currentBudgetId || !preDeleteCat.budget_id || preDeleteCat.budget_id === currentBudgetId)
		) {
			const groupCats = await this.readScopedGroupCategories(
				preDeleteCat.group_id,
				currentBudgetId
			);
			const remainingActive = groupCats.filter(
				(c) => c.category_id !== categoryId && !c.hidden && !c.deleted
			);
			if (remainingActive.length > 0) {
				eventSyncMutations = buildGroupActiveEventAmountSyncMutations(
					remainingActive,
					this.getCurrentMonthPrefix(),
					this.createBudgetedLookup()
				);
			}
		}

		// 1. Optimistic in-memory update for instant 0ms UI reactivity
		budgetRepository.optimisticDeleteCategory(categoryId);

		await db.transaction('rw', [db.sync_queue, db.categories], async () => {
			const category = await db.categories.get(categoryId);
			if (
				category &&
				(!currentBudgetId || !category.budget_id || category.budget_id === currentBudgetId)
			) {
				category.deleted = true;
				await db.categories.put(category);
			}

			const allQueueItems =
				currentBudgetId && typeof db.sync_queue.where === 'function'
					? await db.sync_queue.where('budget_id').equals(currentBudgetId).toArray()
					: await db.sync_queue.toArray();
			const scopedCatItems = allQueueItems.filter(
				(i) =>
					i.category_id === categoryId &&
					(!currentBudgetId || !i.budget_id || i.budget_id === currentBudgetId)
			);

			const isDeleteOp = (i: SyncQueueItem) =>
				i.operation_type === 'delete_category' ||
				i.month === 'delete_category' ||
				i.month === 'delete';
			const isCreateOp = (i: SyncQueueItem) =>
				i.operation_type === 'create_category' ||
				i.month === 'create_category' ||
				i.month === 'create';

			// Prune superseded pending/failed mutations (rename, visibility, note, target, snooze, budget)
			const supersededIds = scopedCatItems
				.filter(
					(i) =>
						!isDeleteOp(i) &&
						!isCreateOp(i) &&
						(i.status === 'pending' || i.status === 'failed') &&
						i.id !== undefined
				)
				.map((i) => i.id!);

			const existingDeletes = scopedCatItems.filter(isDeleteOp);
			const hasSyncingDelete = existingDeletes.some((i) => i.status === 'syncing');
			const editableDeletes = existingDeletes.filter(
				(i) => i.status === 'pending' || i.status === 'failed'
			);

			if (hasSyncingDelete) {
				// Delete already in flight — prune superseded items and any redundant pending deletes
				const idsToRemove = [
					...supersededIds,
					...editableDeletes.map((d) => d.id).filter((id): id is number => id !== undefined)
				];
				if (idsToRemove.length > 0) {
					await db.sync_queue.bulkDelete(idsToRemove);
					for (const id of idsToRemove) this.failedRetryCounts.delete(id);
				}
			} else if (editableDeletes.length > 0) {
				const [primary, ...dupDeletes] = editableDeletes;
				const idsToRemove = [
					...supersededIds,
					...dupDeletes.map((d) => d.id).filter((id): id is number => id !== undefined)
				];
				if (idsToRemove.length > 0) {
					await db.sync_queue.bulkDelete(idsToRemove);
					for (const id of idsToRemove) this.failedRetryCounts.delete(id);
				}
				primary.operation_type = 'delete_category';
				if (currentBudgetId && !primary.budget_id) primary.budget_id = currentBudgetId;
				primary.status = 'pending';
				primary.errorMessage = undefined;
				primary.timestamp = Date.now();
				if (primary.id !== undefined) this.failedRetryCounts.delete(primary.id);
				await db.sync_queue.put(primary);
			} else {
				if (supersededIds.length > 0) {
					await db.sync_queue.bulkDelete(supersededIds);
					for (const id of supersededIds) this.failedRetryCounts.delete(id);
				}
				await db.sync_queue.add({
					budget_id: currentBudgetId,
					category_id: categoryId,
					month: 'delete_category',
					operation_type: 'delete_category',
					status: 'pending',
					timestamp: Date.now()
				});
			}
		});

		if (eventSyncMutations.length > 0) {
			await this.bulkUpdateTargetsAndNotes(eventSyncMutations, false);
		}

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly creates a new category within a group in memory and IndexedDB, then queues a sync mutation.
	 */
	async createCategory(groupId: string, name: string): Promise<Category> {
		const trimmedName = name.trim();
		if (!trimmedName) throw new Error('Category name cannot be empty');

		const categoryId =
			typeof crypto !== 'undefined' && crypto.randomUUID
				? crypto.randomUUID()
				: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

		this.addLog(
			`Local write: Creating category "${trimmedName}" in group ${groupId} (${categoryId})`,
			'info'
		);

		// 1. Calculate sort order synchronously from in-memory repository
		const existingCategories = budgetRepository.categories.filter((c) => c.group_id === groupId);
		const maxSort = existingCategories.reduce((max, c) => Math.max(max, c.sort_order ?? 0), 0);

		const currentBudgetId = emberSync.activeBudgetId || '';
		const inheritedNote = buildInheritedGroupNoteForNewCategory(existingCategories);

		const newCategory: Category = {
			category_id: categoryId,
			group_id: groupId,
			budget_id: currentBudgetId,
			name: trimmedName,
			hidden: false,
			deleted: false,
			sort_order: maxSort + 1000,
			...(inheritedNote ? { note: inheritedNote } : {})
		};

		// 2. Optimistic in-memory update (instant 0ms UI reactivity)
		budgetRepository.optimisticAddCategory(newCategory);

		// 3. Persist to IndexedDB
		await db.transaction(
			'rw',
			[db.sync_queue, db.categories, db.monthly_budgets, db.monthly_metadata],
			async () => {
				await db.categories.put(newCategory);

				// Seed monthly budget records for existing months with 0s to prevent undefined lookup issues
				let distinctMonths: string[];
				if (currentBudgetId) {
					const records = await db.monthly_metadata
						.where('[budget_id+month]')
						.between([currentBudgetId, ''], [currentBudgetId, '~'], true, true)
						.toArray();
					distinctMonths = records.map((r) => r.month);
				} else {
					const records = await db.monthly_metadata.toArray();
					distinctMonths = Array.from(new Set(records.map((r) => r.month)));
				}
				if (distinctMonths.length === 0 && budgetRepository.allMonths?.length > 0) {
					distinctMonths = [...budgetRepository.allMonths];
				}

				if (distinctMonths.length > 0) {
					const initialBudgets = distinctMonths.map((m) => ({
						category_id: categoryId,
						budget_id: currentBudgetId,
						month: m,
						budgeted: 0,
						activity: 0,
						balance: 0
					}));
					await db.monthly_budgets.bulkPut(initialBudgets);
				}

				// 4. Queue create mutation in sync_queue
				await db.sync_queue.add({
					budget_id: currentBudgetId,
					category_id: categoryId,
					category_group_id: groupId,
					category_name: trimmedName,
					...(inheritedNote ? { note: inheritedNote } : {}),
					month: 'create_category',
					operation_type: 'create_category',
					status: 'pending',
					timestamp: Date.now()
				});
			}
		);

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}

		return newCategory;
	}

	/**
	 * Instantly renames a category group in memory and IndexedDB, then queues a sync mutation.
	 */
	async renameCategoryGroup(groupId: string, newName: string): Promise<void> {
		const trimmedName = newName.trim();
		if (!trimmedName) return;

		this.addLog(`Local write: Renaming category group ${groupId} to "${trimmedName}"`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory update
		budgetRepository.optimisticRenameCategoryGroup(groupId, trimmedName);

		await db.transaction('rw', [db.sync_queue, db.category_groups], async () => {
			// 2. Update local category group model (scoped to active budget)
			const group = await db.category_groups.get(groupId);
			if (group && (!currentBudgetId || !group.budget_id || group.budget_id === currentBudgetId)) {
				group.name = trimmedName;
				await db.category_groups.put(group);
			}

			// 3. Queue rename mutation in sync_queue (budget-scoped pending collapse)
			await this.upsertPendingQueueItem(
				groupId,
				'rename_master_category',
				currentBudgetId,
				(existingItem) => {
					existingItem.category_name = trimmedName;
					existingItem.operation_type = 'rename_master_category';
				},
				() => ({
					budget_id: currentBudgetId,
					category_id: groupId,
					month: 'rename_master_category',
					operation_type: 'rename_master_category',
					category_name: trimmedName,
					status: 'pending',
					timestamp: Date.now()
				})
			);
		});

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly marks a category group as hidden in memory and IndexedDB, then queues a sync mutation.
	 */
	async hideCategoryGroup(groupId: string): Promise<void> {
		this.addLog(`Local write: Hiding category group ${groupId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory update
		budgetRepository.optimisticHideCategoryGroup(groupId);

		await db.transaction('rw', [db.sync_queue, db.category_groups], async () => {
			// 2. Update local category group in Dexie (scoped to active budget)
			const group = await db.category_groups.get(groupId);
			if (group && (!currentBudgetId || !group.budget_id || group.budget_id === currentBudgetId)) {
				group.hidden = true;
				await db.category_groups.put(group);
			}

			// 3. Queue hide mutation in sync_queue (collapsing opposing/duplicate entries)
			await this.enqueueVisibilityMutation(
				groupId,
				'hide_master_category',
				'unhide_master_category',
				true,
				currentBudgetId
			);
		});

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Instantly unhides a category group in memory and IndexedDB, then queues a sync mutation.
	 */
	async unhideCategoryGroup(groupId: string): Promise<void> {
		this.addLog(`Local write: Unhiding category group ${groupId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory update
		budgetRepository.optimisticUnhideCategoryGroup(groupId);

		await db.transaction('rw', [db.sync_queue, db.category_groups], async () => {
			// 2. Update local category group in Dexie (scoped to active budget)
			const group = await db.category_groups.get(groupId);
			if (group && (!currentBudgetId || !group.budget_id || group.budget_id === currentBudgetId)) {
				group.hidden = false;
				await db.category_groups.put(group);
			}

			// 3. Queue unhide mutation in sync_queue (collapsing opposing/duplicate entries)
			await this.enqueueVisibilityMutation(
				groupId,
				'unhide_master_category',
				'hide_master_category',
				false,
				currentBudgetId
			);
		});

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Dispatches category group deletion to YNAB native budget service / sync queue.
	 */
	async deleteCategoryGroup(groupId: string): Promise<void> {
		this.addLog(`Local write: Deleting category group ${groupId}`, 'info');
		const currentBudgetId = emberSync.activeBudgetId || undefined;

		// 1. Optimistic in-memory update for instant 0ms UI reactivity
		budgetRepository.optimisticDeleteCategoryGroup(groupId);

		await db.transaction('rw', [db.sync_queue, db.category_groups, db.categories], async () => {
			const group = await db.category_groups.get(groupId);
			if (group && (!currentBudgetId || !group.budget_id || group.budget_id === currentBudgetId)) {
				group.deleted = true;
				await db.category_groups.put(group);
			}

			// Also mark child categories in Dexie (scoped to active budget)
			const allChildCats = await db.categories.where('group_id').equals(groupId).toArray();
			const childCats = currentBudgetId
				? allChildCats.filter((c) => !c.budget_id || c.budget_id === currentBudgetId)
				: allChildCats;
			for (const c of childCats) {
				c.deleted = true;
			}
			if (childCats.length > 0) {
				await db.categories.bulkPut(childCats);
			}

			const childCatIdSet = new Set(childCats.map((c) => c.category_id));
			const allQueueItems =
				currentBudgetId && typeof db.sync_queue.where === 'function'
					? await db.sync_queue.where('budget_id').equals(currentBudgetId).toArray()
					: await db.sync_queue.toArray();
			const scopedItems = allQueueItems.filter(
				(i) => !currentBudgetId || !i.budget_id || i.budget_id === currentBudgetId
			);

			const isGroupDeleteOp = (i: SyncQueueItem) =>
				i.category_id === groupId &&
				(i.operation_type === 'delete_master_category' ||
					i.month === 'delete_master_category' ||
					i.month === 'delete_group');
			const isCreateOp = (i: SyncQueueItem) =>
				i.operation_type === 'create_category' ||
				i.month === 'create_category' ||
				i.month === 'create';

			// Prune superseded pending/failed mutations on the deleted group and its child categories
			const supersededIds = scopedItems
				.filter((i) => {
					if ((i.status !== 'pending' && i.status !== 'failed') || i.id === undefined) {
						return false;
					}
					if (i.category_id === groupId && !isGroupDeleteOp(i)) {
						return true;
					}
					if (childCatIdSet.has(i.category_id) && !isCreateOp(i)) {
						return true;
					}
					return false;
				})
				.map((i) => i.id!);

			const existingDeletes = scopedItems.filter(isGroupDeleteOp);
			const hasSyncingDelete = existingDeletes.some((i) => i.status === 'syncing');
			const editableDeletes = existingDeletes.filter(
				(i) => i.status === 'pending' || i.status === 'failed'
			);

			if (hasSyncingDelete) {
				const idsToRemove = [
					...supersededIds,
					...editableDeletes.map((d) => d.id).filter((id): id is number => id !== undefined)
				];
				if (idsToRemove.length > 0) {
					await db.sync_queue.bulkDelete(idsToRemove);
					for (const id of idsToRemove) this.failedRetryCounts.delete(id);
				}
			} else if (editableDeletes.length > 0) {
				const [primary, ...dupDeletes] = editableDeletes;
				const idsToRemove = [
					...supersededIds,
					...dupDeletes.map((d) => d.id).filter((id): id is number => id !== undefined)
				];
				if (idsToRemove.length > 0) {
					await db.sync_queue.bulkDelete(idsToRemove);
					for (const id of idsToRemove) this.failedRetryCounts.delete(id);
				}
				primary.operation_type = 'delete_master_category';
				if (currentBudgetId && !primary.budget_id) primary.budget_id = currentBudgetId;
				primary.status = 'pending';
				primary.errorMessage = undefined;
				primary.timestamp = Date.now();
				if (primary.id !== undefined) this.failedRetryCounts.delete(primary.id);
				await db.sync_queue.put(primary);
			} else {
				if (supersededIds.length > 0) {
					await db.sync_queue.bulkDelete(supersededIds);
					for (const id of supersededIds) this.failedRetryCounts.delete(id);
				}
				await db.sync_queue.add({
					budget_id: currentBudgetId,
					category_id: groupId,
					month: 'delete_master_category',
					operation_type: 'delete_master_category',
					status: 'pending',
					timestamp: Date.now()
				});
			}
		});

		await this.updateQueueLength();

		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Resets any items marked as 'syncing' back to 'pending' on startup.
	 */
	private async resetInterruptedSyncs(): Promise<void> {
		await db.transaction('rw', [db.sync_queue], async () => {
			const interrupted = await db.sync_queue.where('status').equals('syncing').toArray();
			const activeId = emberSync.activeBudgetId || undefined;
			const toPut: SyncQueueItem[] = [];
			for (const item of interrupted) {
				item.status = 'pending';
				if (activeId && !item.budget_id) {
					item.budget_id = activeId;
				}
				toPut.push(item);
			}
			// Backfill any legacy sync_queue items lacking budget_id so indexed budget_id queries find them.
			if (activeId) {
				const allRows = await db.sync_queue.toArray();
				for (const item of allRows) {
					if (!item.budget_id && !toPut.includes(item)) {
						item.budget_id = activeId;
						toPut.push(item);
					}
				}
			}
			if (toPut.length > 0) {
				if (typeof db.sync_queue.bulkPut === 'function') {
					await db.sync_queue.bulkPut(toPut);
				} else {
					for (const item of toPut) {
						await db.sync_queue.put(item);
					}
				}
			}
			if (interrupted.length > 0) {
				this.addLog(
					`Reset ${interrupted.length} interrupted sync operations back to pending.`,
					'info'
				);
			}
		});
	}

	/**
	 * Refreshes the Svelte-reactive queueLength property and budgetRepository.syncQueue from IndexedDB.
	 */
	async updateQueueLength() {
		const activeId = emberSync.activeBudgetId;
		if (activeId && typeof db.sync_queue.where === 'function') {
			const items = await db.sync_queue.where('budget_id').equals(activeId).toArray();
			this._queueLength = items.length;
			budgetRepository.setSyncQueue(items);
		} else {
			const items = await db.sync_queue.toArray();
			const scoped = activeId
				? items.filter((i) => !i.budget_id || i.budget_id === activeId)
				: items;
			this._queueLength = scoped.length;
			budgetRepository.setSyncQueue(scoped);
		}
	}

	/**
	 * Starts the background sync worker if it isn't already running.
	 */
	startSyncWorker() {
		if (this._isWorkerRunning) return;
		this._isWorkerRunning = true;
		this.runWorkerLoop().catch((err) => {
			log.error('sync.worker_error', err);
			this.addLog(`Sync worker error: ${err.message}`, 'error');
			this._status = 'error';
			this._isWorkerRunning = false;
		});
	}

	/**
	 * Persistent loop that processes queue items one-by-one with a throttled delay.
	 */
	private runWorkerLoop = async () => {
		this.addLog('Sync worker loop started.', 'info');

		while (this._isOnline) {
			const isEmberSync =
				budgetRepository.isEmberSyncMode ||
				(typeof window !== 'undefined' &&
					(window as unknown as { isEmberSyncMode?: boolean }).isEmberSyncMode === true);

			if (isEmberSync) {
				const allPending = await db.sync_queue.where('status').anyOf('pending', 'failed').toArray();

				const currentBudgetId = emberSync.activeBudgetId;
				const activeBudgetItems = currentBudgetId
					? allPending.filter((i) => !i.budget_id || i.budget_id === currentBudgetId)
					: allPending;
				const pendingItems = activeBudgetItems
					.filter((item) => this.isEligibleForSync(item))
					.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0) || (a.id || 0) - (b.id || 0));

				if (pendingItems.length === 0) {
					const hasExhaustedFailures = activeBudgetItems.some((i) => i.status === 'failed');
					this._status = hasExhaustedFailures ? 'error' : 'idle';
					this._processingId = undefined;
					this.addLog(
						hasExhaustedFailures
							? 'Sync worker paused: failed operations reached retry limit.'
							: 'Queue processed completely. Sync worker idling.',
						hasExhaustedFailures ? 'warn' : 'success'
					);
					break;
				}

				if (typeof emberSync.waitForBridgeReady === 'function' && !emberSync.isBridgeReady) {
					const bridgeReady = await emberSync.waitForBridgeReady(5000);
					if (!bridgeReady) {
						log.debug('sync.waiting_for_bridge_ready', { pendingCount: pendingItems.length });
						this._status = 'idle';
						this.scheduleDeferredWorkerRetry(1500);
						break;
					}
				}

				for (const item of pendingItems) {
					if (item.status === 'pending' && item.id !== undefined) {
						this.failedRetryCounts.delete(item.id);
					}
				}

				this._status = 'syncing';

				if (pendingItems.length === 1) {
					const cat = budgetRepository.categories?.find(
						(c) => c.category_id === pendingItems[0].category_id
					);
					const catName = cat ? cat.name : pendingItems[0].category_id;
					this.addLog(
						`Sync worker: Processing operation for "${catName}" (${pendingItems[0].month})`,
						'info'
					);
				} else {
					this.addLog(
						`Sync worker: Batch processing ${pendingItems.length} pending operations for YNAB...`,
						'info'
					);
				}

				// Snapshot queue epoch BEFORE dispatching so an in-flight batch superseded by
				// native Undo/Redo cannot resurrect deleted queue items or re-arm recent-edit shields.
				const batchBudgetKey = currentBudgetId || emberSync.activeBudgetId || '__global__';
				const batchEpoch = this.getQueueEpoch(batchBudgetKey);
				const isSupersededByUndo = () => this.getQueueEpoch(batchBudgetKey) !== batchEpoch;

				const putExistingQueueItemsOnly = async (itemsToUpdate: SyncQueueItem[]) => {
					const existingIds = new Set<number>();
					const candidateIds = itemsToUpdate
						.map((i) => i.id)
						.filter((id): id is number => id !== undefined);
					if (candidateIds.length > 0) {
						if (typeof db.sync_queue.bulkGet === 'function') {
							const rows = await db.sync_queue.bulkGet(candidateIds);
							for (const row of rows) {
								if (row && row.id !== undefined) existingIds.add(row.id);
							}
						} else if (typeof db.sync_queue.get === 'function') {
							for (const id of candidateIds) {
								const row = await db.sync_queue.get(id);
								if (row && row.id !== undefined) existingIds.add(row.id);
							}
						} else {
							const rows =
								currentBudgetId && typeof db.sync_queue.where === 'function'
									? await db.sync_queue.where('budget_id').equals(currentBudgetId).toArray()
									: await db.sync_queue.toArray();
							for (const row of rows) {
								if (row && row.id !== undefined) existingIds.add(row.id);
							}
						}
					}
					for (const item of itemsToUpdate) {
						if (item.id !== undefined && !existingIds.has(item.id)) {
							continue;
						}
						await db.sync_queue.put(item);
					}
				};

				// Update item statuses to syncing
				await db.transaction('rw', [db.sync_queue], async () => {
					for (const item of pendingItems) {
						item.status = 'syncing';
						await db.sync_queue.put(item);
					}
				});

				const batchPayloads = pendingItems.map((item) => {
					if (item.operation_type === 'target' || item.month === 'target') {
						return {
							type: 'target',
							categoryId: item.category_id,
							goalType: item.goal_type || null,
							goalTarget: item.goal_target || 0,
							goalCreatedOn: item.goal_created_on || null,
							goalTargetMonth: item.goal_target_month || null,
							goalNeedsWholeAmount: item.goal_needs_whole_amount || false,
							goalCadence: item.goal_cadence ?? null,
							goalCadenceFrequency: item.goal_cadence_frequency ?? null,
							goalDay: item.goal_day ?? null
						};
					} else if (item.operation_type === 'note' || item.month === 'note') {
						return {
							type: 'note',
							categoryId: item.category_id,
							note: item.note || null
						};
					} else if (item.operation_type === 'month_note' || item.month === 'month_note') {
						return {
							type: 'month_note',
							categoryId: item.category_id,
							month: item.category_id,
							note: item.note || null
						};
					} else if (
						item.operation_type === 'rename_category' ||
						item.month === 'rename_category' ||
						item.month === 'rename'
					) {
						return {
							type: 'rename_category',
							categoryId: item.category_id,
							name: item.category_name || ''
						};
					} else if (
						item.operation_type === 'rename_master_category' ||
						item.month === 'rename_master_category' ||
						item.month === 'rename_group'
					) {
						return {
							type: 'rename_master_category',
							categoryId: item.category_id,
							name: item.category_name || ''
						};
					} else if (
						item.operation_type === 'hide_category' ||
						item.month === 'hide_category' ||
						item.month === 'hide'
					) {
						return {
							type: 'hide_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'unhide_category' ||
						item.month === 'unhide_category' ||
						item.month === 'unhide'
					) {
						return {
							type: 'unhide_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'hide_master_category' ||
						item.month === 'hide_master_category' ||
						item.month === 'hide_group'
					) {
						return {
							type: 'hide_master_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'unhide_master_category' ||
						item.month === 'unhide_master_category' ||
						item.month === 'unhide_group'
					) {
						return {
							type: 'unhide_master_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'delete_category' ||
						item.month === 'delete_category' ||
						item.month === 'delete'
					) {
						return {
							type: 'delete_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'delete_master_category' ||
						item.month === 'delete_master_category' ||
						item.month === 'delete_group'
					) {
						return {
							type: 'delete_master_category',
							categoryId: item.category_id
						};
					} else if (
						item.operation_type === 'create_category' ||
						item.month === 'create_category' ||
						item.month === 'create'
					) {
						return {
							type: 'create_category',
							categoryId: item.category_id,
							groupId: item.category_group_id,
							name: item.category_name || 'New Category',
							...(item.note ? { note: item.note } : {})
						};
					} else if (item.operation_type === 'snooze' || item.month.endsWith('_snooze')) {
						const realMonth = item.month.replace('_snooze', '');
						return {
							type: 'snooze',
							categoryId: item.category_id,
							month: realMonth,
							isSnoozed: item.goal_snoozed_at !== null && item.goal_snoozed_at !== undefined
						};
					} else {
						return {
							type: 'budget',
							categoryId: item.category_id,
							month: item.month,
							targetBudgeted: item.budgeted || 0
						};
					}
				});

				const batchId = generateUUID();

				const ackPromise = new Promise<{
					success: boolean;
					error?: string;
					createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>;
					failedItems?: Array<{ index: number; error: string }>;
					retryable?: boolean;
				}>((resolve) => {
					this.inFlightBatchResolvers.set(batchId, resolve);
				});

				let timeoutId: ReturnType<typeof setTimeout> | null = null;
				const timeoutPromise = new Promise<{
					success: boolean;
					error?: string;
					createdCategories?: Array<{ tempCategoryId: string; realCategoryId: string | null }>;
					failedItems?: Array<{ index: number; error: string }>;
					retryable?: boolean;
				}>((resolve) => {
					timeoutId = setTimeout(() => {
						resolve({
							success: false,
							error: 'Timed out waiting for Ember bridge acknowledgement (8s)'
						});
					}, 8000);
				});

				const batchStart = performance.now();
				try {
					await emberSync.applyNativeBatchWrite({ batchId, items: batchPayloads });

					const result = await Promise.race([ackPromise, timeoutPromise]);
					const batchDurationMs = Math.round(performance.now() - batchStart);
					if (timeoutId) clearTimeout(timeoutId);
					this.inFlightBatchResolvers.delete(batchId);

					if (!this._isOnline) {
						await db.transaction('rw', [db.sync_queue], async () => {
							for (const item of pendingItems) {
								item.status = 'pending';
								await db.sync_queue.put(item);
							}
						});
						this.addLog(
							'Sync worker aborted: Disconnected during batch patch. Moved items back to queue.',
							'warn'
						);
						break;
					}

					if (isSupersededByUndo()) {
						this.addLog(
							'In-flight sync batch superseded by native undo/redo; skipping queue update and shield.',
							'info'
						);
						await this.updateQueueLength();
						this._status = 'idle';
						continue;
					}

					if (result.success) {
						this.softBootRetries = 0;
						const failedByIndex = new Map<number, string>(
							(result.failedItems ?? []).map((f) => [f.index, f.error])
						);
						const succeededItems: SyncQueueItem[] = [];
						const failedBatchItems: Array<{ item: SyncQueueItem; error: string }> = [];
						for (let idx = 0; idx < pendingItems.length; idx++) {
							const item = pendingItems[idx];
							const itemErr = failedByIndex.get(idx);
							if (itemErr !== undefined) {
								failedBatchItems.push({ item, error: itemErr });
							} else {
								succeededItems.push(item);
							}
						}
						const succeededIds = succeededItems
							.map((i) => i.id)
							.filter((id): id is number => id !== undefined);
						const succeededIdSet = new Set(succeededIds);

						if (result.createdCategories && result.createdCategories.length > 0) {
							for (const { tempCategoryId, realCategoryId } of result.createdCategories) {
								if (!tempCategoryId || !realCategoryId || tempCategoryId === realCategoryId) {
									continue;
								}
								for (const item of pendingItems) {
									if (item.category_id === tempCategoryId) {
										item.category_id = realCategoryId;
									}
								}
								await db.transaction(
									'rw',
									[db.categories, db.monthly_budgets, db.sync_queue, db.custom_sort_orders],
									async () => {
										const tempCat = await db.categories.get(tempCategoryId);
										const realCat = await db.categories.get(realCategoryId);
										if (tempCat && !realCat) {
											await db.categories.put({
												...tempCat,
												category_id: realCategoryId
											});
										}
										await db.categories.delete(tempCategoryId);

										const tempBudgets = await db.monthly_budgets
											.where('[category_id+month]')
											.between([tempCategoryId, ''], [tempCategoryId, '~'], true, true)
											.toArray();
										for (const tb of tempBudgets) {
											const existingRealBudget = await db.monthly_budgets.get([
												realCategoryId,
												tb.month
											]);
											if (!existingRealBudget) {
												await db.monthly_budgets.put({
													...tb,
													category_id: realCategoryId
												});
											}
											await db.monthly_budgets.delete([tempCategoryId, tb.month]);
										}

										const sortBudgetId = tempCat?.budget_id || currentBudgetId;
										if (sortBudgetId) {
											const tempSort = await db.custom_sort_orders.get([
												sortBudgetId,
												tempCategoryId
											]);
											if (tempSort) {
												const realSort = await db.custom_sort_orders.get([
													sortBudgetId,
													realCategoryId
												]);
												if (!realSort) {
													await db.custom_sort_orders.put({
														budget_id: sortBudgetId,
														item_id: realCategoryId,
														sort_order: tempSort.sort_order
													});
												}
												await db.custom_sort_orders.delete([sortBudgetId, tempCategoryId]);
											}
										}

										const remainingQueueItems = await db.sync_queue
											.where('[category_id+month]')
											.between([tempCategoryId, ''], [tempCategoryId, '~'], true, true)
											.toArray();
										for (const qi of remainingQueueItems) {
											if (qi.id !== undefined && !succeededIdSet.has(qi.id)) {
												qi.category_id = realCategoryId;
												await db.sync_queue.put(qi);
											}
										}
									}
								);
								budgetRepository.reconcileCreatedCategoryId(tempCategoryId, realCategoryId);
								emberSync.reconcileCreatedCategoryId(tempCategoryId, realCategoryId);
								budgetRepository.scheduleRefresh(20);
							}
						}

						// Perform post-ack sync_queue read, cleanup, failure marking, and queue length
						// refresh inside a single atomic 'rw' transaction (eliminates redundant IDB txs).
						const postAckItems = await db.transaction('rw', [db.sync_queue], async () => {
							const allQueueBefore = await db.sync_queue.toArray();
							const pendingBudgetKeys = new Set<string>();
							for (const pi of allQueueBefore) {
								if (
									pi.status === 'pending' &&
									(!currentBudgetId || !pi.budget_id || pi.budget_id === currentBudgetId) &&
									isBudgetAssignmentItem(pi) &&
									(pi.id === undefined || !succeededIdSet.has(pi.id))
								) {
									pendingBudgetKeys.add(`${pi.category_id}_${pi.month}`);
								}
							}
							for (const item of succeededItems) {
								if (
									isBudgetAssignmentItem(item) &&
									item.budgeted !== undefined &&
									item.category_id &&
									item.month &&
									!pendingBudgetKeys.has(`${item.category_id}_${item.month}`)
								) {
									emberSync.recordRecentEditIfNotStale(
										item.category_id,
										item.month,
										item.budgeted,
										item.timestamp ?? 0,
										item.budget_id ?? emberSync.activeBudgetId
									);
								}
							}

							if (succeededIds.length > 0) {
								await db.sync_queue.bulkDelete(succeededIds);
								for (const id of succeededIds) {
									this.failedRetryCounts.delete(id);
								}
							}

							if (failedBatchItems.length > 0 && !isSupersededByUndo()) {
								const failedItemsToPut: SyncQueueItem[] = [];
								for (const { item, error } of failedBatchItems) {
									item.status = 'failed';
									item.errorMessage = error;
									failedItemsToPut.push(item);
								}
								await putExistingQueueItemsOnly(failedItemsToPut);
							}

							const activeIdInTx = emberSync.activeBudgetId;
							return activeIdInTx && typeof db.sync_queue.where === 'function'
								? await db.sync_queue.where('budget_id').equals(activeIdInTx).toArray()
								: await db.sync_queue.toArray();
						});

						const activeIdAfter = emberSync.activeBudgetId;
						const activeQueueItems = activeIdAfter
							? postAckItems.filter((i) => !i.budget_id || i.budget_id === activeIdAfter)
							: postAckItems;
						this._queueLength = activeQueueItems.length;
						budgetRepository.setSyncQueue(activeQueueItems);

						if (failedBatchItems.length > 0) {
							const exhausted = this.recordRetryFailure(failedBatchItems.map((f) => f.item));
							this._lastRequestTimestamp = Date.now();
							log.metric('sync.batch_result', batchDurationMs, {
								ok: false,
								itemCount: pendingItems.length,
								failedCount: failedBatchItems.length
							});
							if (exhausted > 0) {
								log.error('sync.retry_exhausted', new Error('Partial batch retry exhausted'), {
									exhausted
								});
							} else {
								log.warn('sync.partial_batch_failed', {
									failedCount: failedBatchItems.length
								});
							}
							const errSummary = failedBatchItems.map((f) => f.error).join('; ');
							this.addLog(
								exhausted > 0
									? `Partial batch sync: ${succeededItems.length} succeeded, ${failedBatchItems.length} failed (${exhausted} reached auto-retry limit of ${SyncManager.MAX_AUTO_RETRIES}): ${errSummary}`
									: `Partial batch sync: ${succeededItems.length} succeeded, ${failedBatchItems.length} failed: ${errSummary}`,
								'error'
							);
							this._status = 'error';
							break;
						}

						this._lastRequestTimestamp = Date.now();
						log.metric('sync.batch_result', batchDurationMs, {
							ok: true,
							itemCount: pendingItems.length
						});

						if (pendingItems.length === 1) {
							const cat = budgetRepository.categories?.find(
								(c) => c.category_id === pendingItems[0].category_id
							);
							const catName = cat ? cat.name : pendingItems[0].category_id;
							this.addLog(
								`YNAB API Accepted patch! Synced "${catName}" for ${pendingItems[0].month}.`,
								'success'
							);
						} else {
							this.addLog(
								`YNAB API Accepted batch! Synced ${succeededItems.length} category operations in 1 pass.`,
								'success'
							);
						}
					} else {
						const isSoftBootRetry =
							Boolean(result.retryable) ||
							(typeof result.error === 'string' &&
								/entitymanager not found|entity_manager_not_ready/i.test(result.error));
						if (isSoftBootRetry && this.softBootRetries < SyncManager.MAX_SOFT_BOOT_RETRIES) {
							this.softBootRetries++;
							await db.transaction('rw', [db.sync_queue], async () => {
								if (isSupersededByUndo()) return;
								for (const item of pendingItems) {
									item.status = 'pending';
									item.errorMessage = undefined;
								}
								await putExistingQueueItemsOnly(pendingItems);
							});
							log.debug('sync.soft_boot_retry', {
								attempt: this.softBootRetries,
								reason: result.error || 'EntityManager not ready'
							});
							this._status = 'idle';
							this.scheduleDeferredWorkerRetry(500 * this.softBootRetries);
							break;
						}

						await db.transaction('rw', [db.sync_queue], async () => {
							if (isSupersededByUndo()) return;
							for (const item of pendingItems) {
								item.status = 'failed';
								item.errorMessage = result.error;
							}
							await putExistingQueueItemsOnly(pendingItems);
						});
						const exhausted = this.recordRetryFailure(pendingItems);
						log.metric('sync.batch_result', batchDurationMs, {
							ok: false,
							itemCount: pendingItems.length
						});
						if (exhausted > 0) {
							log.error('sync.retry_exhausted', new Error(result.error || 'Batch failed'), {
								exhausted
							});
						} else {
							log.warn('sync.batch_failed', {
								reason: result.error || 'Batch failed'
							});
						}
						this.addLog(
							exhausted > 0
								? `Sync batch patch failed (${exhausted} item(s) reached auto-retry limit of ${SyncManager.MAX_AUTO_RETRIES}): ${result.error}`
								: `Sync batch patch failed: ${result.error}`,
							'error'
						);
						this._status = 'error';
						break;
					}
				} catch (err: unknown) {
					const errMsg = err instanceof Error ? err.message : String(err);
					this.inFlightBatchResolvers.delete(batchId);
					if (isSupersededByUndo()) {
						this.addLog(
							'In-flight sync batch exception ignored after native undo/redo cleared queue.',
							'info'
						);
						await this.updateQueueLength();
						this._status = 'idle';
						continue;
					}
					await db.transaction('rw', [db.sync_queue], async () => {
						if (isSupersededByUndo()) return;
						for (const item of pendingItems) {
							item.status = 'failed';
							item.errorMessage = errMsg;
						}
						await putExistingQueueItemsOnly(pendingItems);
					});
					const exhausted = this.recordRetryFailure(pendingItems);
					log.metric('sync.batch_result', Math.round(performance.now() - batchStart), {
						ok: false,
						itemCount: pendingItems.length
					});
					log.error('sync.batch_exception', err, { exhausted });
					this.addLog(
						exhausted > 0
							? `Sync batch patch failed (${exhausted} item(s) reached auto-retry limit of ${SyncManager.MAX_AUTO_RETRIES}): ${errMsg}`
							: `Sync batch patch failed: ${errMsg}`,
						'error'
					);
					this._status = 'error';
					break;
				}
			} else {
				// Standard rate-limited loop for non-Ember sync (e.g. REST API / Mock mode)
				const allQueued = await db.sync_queue.where('status').anyOf('pending', 'failed').toArray();
				const currentBudgetId = emberSync.activeBudgetId;
				const activeBudgetItems = currentBudgetId
					? allQueued.filter((i) => !i.budget_id || i.budget_id === currentBudgetId)
					: allQueued;
				const nextItem = activeBudgetItems
					.filter((item) => this.isEligibleForSync(item))
					.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0) || (a.id || 0) - (b.id || 0))[0];

				if (!nextItem) {
					const hasExhaustedFailures = activeBudgetItems.some((i) => i.status === 'failed');
					this._status = hasExhaustedFailures ? 'error' : 'idle';
					this._processingId = undefined;
					this.addLog(
						hasExhaustedFailures
							? 'Sync worker paused: failed operations reached retry limit.'
							: 'Queue processed completely. Sync worker idling.',
						hasExhaustedFailures ? 'warn' : 'success'
					);
					break;
				}

				if (nextItem.status === 'pending' && nextItem.id !== undefined) {
					this.failedRetryCounts.delete(nextItem.id);
				}

				// --- STRICT GLOBAL PRE-REQUEST RATE LIMIT PROTECTION ---
				const timeSinceLastRequest = Date.now() - this._lastRequestTimestamp;
				const requiredDelay = this._throttleSeconds * 1000;

				if (requiredDelay > 0 && timeSinceLastRequest < requiredDelay) {
					const waitTime = requiredDelay - timeSinceLastRequest;
					this.addLog(
						`Rate-limit spacing: Pausing for ${(waitTime / 1000).toFixed(1)}s to protect API limit...`,
						'info'
					);
					await new Promise((resolve) => setTimeout(resolve, waitTime));
				}

				if (!this._isOnline) {
					break;
				}

				const category = await db.categories.get(nextItem.category_id);
				const categoryName = category ? category.name : nextItem.category_id;

				this._status = 'syncing';
				this._processingId = nextItem.id;
				nextItem.status = 'syncing';
				await db.sync_queue.put(nextItem);

				try {
					await new Promise((resolve) => setTimeout(resolve, 800));

					if (!this._isOnline) {
						nextItem.status = 'pending';
						await db.sync_queue.put(nextItem);
						this.addLog(
							`Sync worker aborted: Disconnected while patching "${categoryName}". Moved back to queue.`,
							'warn'
						);
						break;
					}

					if (nextItem.id !== undefined) {
						this.failedRetryCounts.delete(nextItem.id);
						await db.sync_queue.delete(nextItem.id);
					}

					this._lastRequestTimestamp = Date.now();
					await this.updateQueueLength();

					this.addLog(
						`API Accepted patch! Synced "${categoryName}" for ${nextItem.month}.`,
						'success'
					);
				} catch (err: unknown) {
					const errMsg = err instanceof Error ? err.message : String(err);
					nextItem.status = 'failed';
					nextItem.errorMessage = errMsg;
					await db.sync_queue.put(nextItem);
					const exhausted = this.recordRetryFailure([nextItem]);
					this.addLog(
						exhausted > 0
							? `Sync patch failed for "${categoryName}" (${errMsg}); auto-retry limit (${SyncManager.MAX_AUTO_RETRIES}) reached.`
							: `Sync patch failed for "${categoryName}": ${errMsg}`,
						'error'
					);
					this._status = 'error';
					break;
				}
			}
		}

		this._isWorkerRunning = false;
	};

	/**
	 * Wipes the database and loads the programmatic mock YNAB response.
	 */
	async resetToMockData(payload: Parameters<typeof IngestYnabBudgetFn>[0]) {
		this.addLog('Resetting IndexedDB and applying standard YNAB mock response...', 'warn');

		await db.transaction(
			'rw',
			[db.category_groups, db.categories, db.monthly_budgets, db.sync_queue, db.monthly_metadata],
			async () => {
				await db.category_groups.clear();
				await db.categories.clear();
				await db.monthly_budgets.clear();
				await db.sync_queue.clear();
				await db.monthly_metadata.clear();
			}
		);

		if (import.meta.env.DEV) {
			const { ingestYnabBudget } = await import('./ynabSync');
			await ingestYnabBudget(payload);
		}

		// Run group budget redistribution check!
		await this.redistributeAllActiveGroupBudgets();
		await this.updateQueueLength();

		this.addLog('Database re-populated successfully. Ready!', 'success');
	}

	/**
	 * Deletes a specific item from the sync queue.
	 */
	async deleteQueueItem(id: number): Promise<void> {
		this.addLog(`Queue: Removing item ID ${id} manually.`, 'warn');
		this.failedRetryCounts.delete(id);
		await db.sync_queue.delete(id);
		await this.updateQueueLength();

		// If queue is now empty, reset status to idle
		if (this._queueLength === 0 && this._status === 'error') {
			this._status = 'idle';
		}
	}

	/**
	 * Returns true if an item is an actual monthly budget assignment,
	 * rather than metadata, category structure, note, or target mutation.
	 */
	isBudgetAssignmentItem(item: SyncQueueItem): boolean {
		return isBudgetAssignmentItem(item);
	}

	/**
	 * Reverts pending budget mutations in the local DB.
	 * Only targets actual monthly budget assignments, leaving structural operations intact.
	 */
	async revertPendingMutations(): Promise<void> {
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl();
		const pendingItems = await db.sync_queue.toArray();
		const budgetItems = pendingItems.filter(
			(i) =>
				(!i.budget_id || !activeBudgetId || i.budget_id === activeBudgetId) &&
				isBudgetAssignmentItem(i)
		);
		if (budgetItems.length > 0) {
			const ids = budgetItems.map((i) => i.id).filter((id): id is number => id !== undefined);
			await db.sync_queue.bulkDelete(ids);
			await this.updateQueueLength();
		}
	}

	/**
	 * Clears all pending or failed items from the sync queue for the active budget.
	 */
	async clearQueue(): Promise<void> {
		this.addLog('Manual Action: Clearing sync queue.', 'warn');
		this.failedRetryCounts.clear();
		const activeBudgetId = emberSync.activeBudgetId;
		if (activeBudgetId) {
			const items = await db.sync_queue
				.filter((i) => !i.budget_id || i.budget_id === activeBudgetId)
				.toArray();
			const ids = items.map((i) => i.id).filter((id): id is number => id !== undefined);
			if (ids.length > 0) {
				await db.sync_queue.bulkDelete(ids);
			}
		} else {
			await db.sync_queue.clear();
		}
		await this.updateQueueLength();
		this._status = 'idle';
	}

	/**
	 * Resets all failed queue items to pending and restarts the sync worker.
	 */
	async retryQueue(): Promise<void> {
		this.addLog('Manual Action: Retrying all failed operations in sync queue.', 'info');
		this.failedRetryCounts.clear();
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl();
		await db.transaction('rw', [db.sync_queue], async () => {
			const failedItems = await db.sync_queue.where('status').equals('failed').toArray();

			for (const item of failedItems) {
				if (!item.budget_id || !activeBudgetId || item.budget_id === activeBudgetId) {
					item.status = 'pending';
					await db.sync_queue.put(item);
				}
			}
		});

		await this.updateQueueLength();
		this._status = 'idle';
		if (this._isOnline) {
			this.startSyncWorker();
		}
	}

	/**
	 * Scans all categories, groups, and months to find active group budgets,
	 * and redistributes the category budgeted assignments if they don't match the current activity.
	 */
	async redistributeAllActiveGroupBudgets(): Promise<void> {
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl();
		if (!activeBudgetId) return;

		this.addLog('Sync Manager: Verifying group-level budget distributions...', 'info');

		const [categories, groups, allBudgets] = await Promise.all([
			db.categories.where('budget_id').equals(activeBudgetId).toArray(),
			db.category_groups.where('budget_id').equals(activeBudgetId).toArray(),
			db.monthly_budgets
				.where('[budget_id+month]')
				.between([activeBudgetId, ''], [activeBudgetId, '~'], true, true)
				.toArray()
		]);

		// Find all months that have budget entries
		const months = [...new Set(allBudgets.map((b) => b.month))];
		if (months.length === 0) {
			this.addLog('Sync Manager: No monthly budgets found. Skipping verification.', 'info');
			return;
		}

		const budgetByKey = new Map<string, MonthlyBudget>(
			allBudgets.map((b) => [`${b.category_id}_${b.month}`, b])
		);
		const budgetsByCat = new Map<string, MonthlyBudget[]>();
		for (const b of allBudgets) {
			let list = budgetsByCat.get(b.category_id);
			if (!list) {
				list = [];
				budgetsByCat.set(b.category_id, list);
			}
			list.push(b);
		}

		const redistributionUpdates: Array<{
			categoryId: string;
			month: string;
			newBudgeted: number;
			categoryName: string;
		}> = [];

		for (const group of groups) {
			const groupCats = categories.filter(
				(c) => c.group_id === group.group_id && !c.hidden && !c.deleted
			);
			if (groupCats.length === 0) continue;

			const groupEvents = getGroupBudgetEvents(groupCats);
			if (groupEvents.length === 0) continue;

			for (const month of months) {
				const status = getGroupBudgetStatus({ events: groupEvents }, month);
				if (!status.active || status.amount === null) continue;

				const targetGroupBudget = status.amount;

				const currentBudgets: MonthlyBudget[] = [];

				for (const cat of groupCats) {
					let b = budgetByKey.get(`${cat.category_id}_${month}`);
					if (!b) {
						b = {
							category_id: cat.category_id,
							month,
							budgeted: 0,
							activity: 0,
							balance: 0
						};
					}
					currentBudgets.push(b);
				}

				const currentSum = currentBudgets.reduce((sum, cb) => sum + cb.budgeted, 0);
				const mismatch = Math.abs(currentSum - targetGroupBudget) > 0.01;

				if (mismatch) {
					this.addLog(
						`Redistributing mismatch in group "${group.name}" for ${month}: Budget = $${targetGroupBudget.toFixed(2)}`,
						'info'
					);

					// Compute average spendings from in-memory budget cache for ratio distribution
					const trailingSet = new Set(getTrailing12Months(month));
					const averageSpendings: number[] = [];
					for (const cat of groupCats) {
						const catBudgets = budgetsByCat.get(cat.category_id) || [];
						const matched = catBudgets.filter((b) => trailingSet.has(b.month));
						if (matched.length === 0) {
							averageSpendings.push(0);
						} else {
							const sum = matched.reduce(
								(acc, curr) =>
									acc +
									(curr && typeof curr.activity === 'number' ? Math.max(0, -curr.activity) : 0),
								0
							);
							averageSpendings.push(roundToCent(sum / matched.length));
						}
					}
					const expectedAssignments = this.calculateRatioDistribution(
						targetGroupBudget,
						averageSpendings
					);

					for (let i = 0; i < groupCats.length; i++) {
						const cat = groupCats[i];
						const newBudgeted = expectedAssignments[i];
						const oldBudgeted = currentBudgets[i].budgeted;
						if (Math.abs(newBudgeted - oldBudgeted) > 0.001) {
							redistributionUpdates.push({
								categoryId: cat.category_id,
								month,
								newBudgeted,
								categoryName: cat.name
							});
						}
					}
				}
			}
		}

		if (redistributionUpdates.length > 0) {
			await this.bulkUpdateBudgets(redistributionUpdates);
		}
		this.addLog('Sync Manager: Group-level budget verification completed.', 'success');
	}

	async getAverageSpending(categoryId: string, month: string): Promise<number> {
		const activeBudgetId = emberSync.activeBudgetId || emberSync.extractBudgetIdFromUrl?.() || '';
		const trailingMonths = getTrailing12Months(month);
		const budgets = await db.monthly_budgets
			.where('[category_id+month]')
			.between([categoryId, ''], [categoryId, '~'], true, true)
			.toArray();
		const matched = budgets.filter(
			(b) =>
				(!activeBudgetId || !b.budget_id || b.budget_id === activeBudgetId) &&
				trailingMonths.includes(b.month)
		);
		if (matched.length === 0) return 0;
		const sum = matched.reduce(
			(acc, curr) =>
				acc + (curr && typeof curr.activity === 'number' ? Math.max(0, -curr.activity) : 0),
			0
		);
		return roundToCent(sum / matched.length);
	}

	calculateRatioDistribution(totalAmount: number, averageSpendings: number[]): number[] {
		const n = averageSpendings.length;
		if (n === 0) return [];

		const totalAvgSpending = averageSpendings.reduce((sum, s) => sum + s, 0);

		if (totalAvgSpending <= 0.001) {
			// Fallback to even distribution
			const base = roundToCent(totalAmount / n);
			const assignments = new Array(n).fill(base);
			const currentSum = assignments.reduce((sum, a) => sum + a, 0);
			const diff = roundToCent(totalAmount - currentSum);
			if (Math.abs(diff) > 0.001) {
				assignments[0] = roundToCent(assignments[0] + diff);
			}
			return assignments;
		}

		// Calculate initial split by ratio
		const assignments = averageSpendings.map((avg) => {
			const ratio = avg / totalAvgSpending;
			return roundToCent(totalAmount * ratio);
		});

		// Adjust for any small rounding differences
		const currentSum = assignments.reduce((sum, a) => sum + a, 0);
		const diff = roundToCent(totalAmount - currentSum);
		if (Math.abs(diff) > 0.001) {
			let maxVal = -1;
			let maxIdx = 0;
			for (let i = 0; i < n; i++) {
				if (averageSpendings[i] > maxVal) {
					maxVal = averageSpendings[i];
					maxIdx = i;
				}
			}
			assignments[maxIdx] = roundToCent(assignments[maxIdx] + diff);
		}

		return assignments;
	}

	calculateDrawdownDistribution(
		oldAssignments: number[],
		balances: number[],
		reductionAmount: number
	): number[] {
		const n = oldAssignments.length;
		if (n === 0) return [];

		// Filter for positive balances to draw down from
		const positiveBalances = balances.map((b) => Math.max(0, b));
		const totalPositiveBalance = positiveBalances.reduce((sum, b) => sum + b, 0);

		let shares: number[];
		if (totalPositiveBalance > 0.001) {
			shares = positiveBalances.map((b) => (b / totalPositiveBalance) * reductionAmount);
		} else {
			const totalOldAssignment = oldAssignments.reduce((sum, a) => sum + a, 0);
			if (totalOldAssignment > 0.001) {
				shares = oldAssignments.map((a) => (a / totalOldAssignment) * reductionAmount);
			} else {
				shares = new Array(n).fill(reductionAmount / n);
			}
		}

		const newAssignments = oldAssignments.map((oldVal, idx) => {
			const val = oldVal - shares[idx];
			return Math.max(0, roundToCent(val));
		});

		const currentSum = newAssignments.reduce((sum, a) => sum + a, 0);
		const oldTotal = oldAssignments.reduce((sum, a) => sum + a, 0);
		const targetTotal = oldTotal - reductionAmount;
		const diff = roundToCent(targetTotal - currentSum);

		if (Math.abs(diff) > 0.001) {
			let maxVal = -1;
			let maxIdx = 0;
			for (let i = 0; i < n; i++) {
				if (newAssignments[i] > maxVal) {
					maxVal = newAssignments[i];
					maxIdx = i;
				}
			}
			newAssignments[maxIdx] = Math.max(0, roundToCent(newAssignments[maxIdx] + diff));
		}

		return newAssignments;
	}

	calculateEqualDistribution(totalAmount: number, spendings: number[]): number[] {
		const n = spendings.length;
		if (n === 0) return [];

		const totalSpending = spendings.reduce((sum, s) => sum + s, 0);

		if (totalSpending > totalAmount) {
			const shortage = totalSpending - totalAmount;
			const shareOfShortage = shortage / n;
			return spendings.map((s) => {
				const assigned = s - shareOfShortage;
				return Math.max(0, roundToCent(assigned));
			});
		}

		const assignments = new Array(n).fill(0);
		const isConstrained = new Array(n).fill(false);
		let remainingAmount = totalAmount;

		while (true) {
			let unconstrainedCount = 0;
			for (let i = 0; i < n; i++) {
				if (!isConstrained[i]) unconstrainedCount++;
			}

			if (unconstrainedCount === 0) break;

			const fairShare = remainingAmount / unconstrainedCount;

			let maxSpendingIdx = -1;
			let maxSpending = -1;
			for (let i = 0; i < n; i++) {
				if (!isConstrained[i] && spendings[i] > fairShare && spendings[i] > maxSpending) {
					maxSpending = spendings[i];
					maxSpendingIdx = i;
				}
			}

			if (maxSpendingIdx !== -1) {
				assignments[maxSpendingIdx] = spendings[maxSpendingIdx];
				isConstrained[maxSpendingIdx] = true;
				remainingAmount -= spendings[maxSpendingIdx];
			} else {
				for (let i = 0; i < n; i++) {
					if (!isConstrained[i]) {
						assignments[i] = roundToCent(fairShare);
					}
				}
				break;
			}
		}

		const currentSum = assignments.reduce((sum, a) => sum + a, 0);
		const diff = roundToCent(totalAmount - currentSum);
		if (Math.abs(diff) > 0.001) {
			for (let i = 0; i < n; i++) {
				const potential = assignments[i] + diff;
				if (potential >= spendings[i] || totalSpending > totalAmount) {
					assignments[i] = roundToCent(potential);
					break;
				}
			}
		}

		return assignments;
	}
}

export const syncManager = new SyncManager();
