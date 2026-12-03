import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthlyBudget, MonthlyMetadata, SyncQueueItem } from '../db';

const mockState = vi.hoisted(() => ({
	monthlyBudgets: new Map<string, MonthlyBudget>(),
	monthlyMetadata: new Map<string, MonthlyMetadata>(),
	syncQueue: [] as SyncQueueItem[],
	events: [] as Array<{ scopes?: Record<string, boolean>; immediate?: boolean }>
}));

vi.mock('../db', () => {
	const makeTable = (name: string) => ({ name });
	return {
		db: {
			transaction: async (_mode: string, _tables: unknown[], cb: () => Promise<void>) => cb(),
			category_groups: {
				...makeTable('category_groups'),
				where: vi.fn(() => ({ equals: vi.fn(() => ({ toArray: vi.fn(async () => []) })) })),
				bulkGet: vi.fn(async () => []),
				bulkPut: vi.fn(async () => {}),
				bulkDelete: vi.fn(async () => {})
			},
			categories: {
				...makeTable('categories'),
				where: vi.fn(() => ({
					equals: vi.fn(() => ({ toArray: vi.fn(async () => []), count: vi.fn(async () => 0) }))
				})),
				bulkGet: vi.fn(async () => []),
				bulkPut: vi.fn(async () => {}),
				bulkDelete: vi.fn(async () => {})
			},
			monthly_budgets: {
				...makeTable('monthly_budgets'),
				where: vi.fn(() => ({
					equals: vi.fn(() => ({
						toArray: vi.fn(async () => Array.from(mockState.monthlyBudgets.values()))
					}))
				})),
				bulkGet: vi.fn(async (keys: Array<[string, string]>) =>
					keys.map(([catId, month]) => mockState.monthlyBudgets.get(`${catId}_${month}`))
				),
				bulkPut: vi.fn(async (rows: MonthlyBudget[]) => {
					for (const r of rows) {
						mockState.monthlyBudgets.set(`${r.category_id}_${r.month}`, { ...r });
					}
				})
			},
			monthly_metadata: {
				...makeTable('monthly_metadata'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.monthlyMetadata.values()).filter((m) => m.budget_id === budgetId)
						)
					}))
				})),
				bulkPut: vi.fn(async (rows: MonthlyMetadata[]) => {
					for (const r of rows) {
						mockState.monthlyMetadata.set(r.month, { ...r });
					}
				})
			},
			sync_queue: {
				...makeTable('sync_queue'),
				toArray: vi.fn(async () => [...mockState.syncQueue]),
				bulkDelete: vi.fn(async () => {})
			},
			transactions: { ...makeTable('transactions') },
			subtransactions: { ...makeTable('subtransactions') },
			scheduled_transactions: { ...makeTable('scheduled_transactions') },
			scheduled_subtransactions: { ...makeTable('scheduled_subtransactions') }
		},
		isBudgetAssignmentItem: (item: SyncQueueItem) =>
			!item.operation_type || item.operation_type === 'budget'
	};
});

vi.mock('./bridgeBus', () => ({
	subscribeBridgeMessage: vi.fn(() => () => {})
}));

vi.mock('./history.svelte', () => ({
	historyManager: { setUndoRedoState: vi.fn() }
}));

vi.mock('./budgetRepository.svelte', () => ({
	budgetRepository: {
		categories: [],
		allMonths: ['2026-11-01', '2026-12-01'],
		clearInMemoryState: vi.fn(),
		refreshAllFromDB: vi.fn(async () => {})
	},
	getNextOccurrence: vi.fn()
}));

const { EmberSyncManager } = await import('./emberSync.svelte');

describe('EmberSyncManager race, shield, and stale delta protections', () => {
	let mgr: InstanceType<typeof EmberSyncManager>;
	const originalChrome = (globalThis as { chrome?: unknown }).chrome;

	beforeEach(() => {
		mockState.monthlyBudgets.clear();
		mockState.monthlyMetadata.clear();
		mockState.syncQueue = [];
		mockState.events = [];
		mgr = new EmberSyncManager();
		(mgr as unknown as { _activeBudgetId: string })._activeBudgetId = 'budget-1';
		(mgr as unknown as { hasIngestedRealData: boolean }).hasIngestedRealData = true;
		(mgr as unknown as { isInitialBackfillComplete: boolean }).isInitialBackfillComplete = true;
	});

	afterEach(() => {
		if (originalChrome === undefined) {
			delete (globalThis as { chrome?: unknown }).chrome;
		} else {
			(globalThis as { chrome?: unknown }).chrome = originalChrome;
		}
	});

	it('recordRecentEditIfNotStale prevents older completed batch from overwriting a newer edit', () => {
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, 'budget-1', 2000);
		const updatedOld = mgr.recordRecentEditIfNotStale('cat-1', '2026-12-01', 100, 1000, 'budget-1');
		expect(updatedOld).toBe(false);
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', 'budget-1')).toBe(50);

		const updatedNew = mgr.recordRecentEditIfNotStale('cat-1', '2026-12-01', 75, 2500, 'budget-1');
		expect(updatedNew).toBe(true);
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', 'budget-1')).toBe(75);
	});

	it('keeps recentEdit shield alive across native_write_ack so delayed XHR delta cannot revert value', async () => {
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: 'budget-1',
			month: '2026-12-01',
			budgeted: 50,
			activity: 0,
			balance: 50
		});
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, 'budget-1', 2000);

		// 1. Immediate native_write_ack arrives matching 50
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'native_write_ack',
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 50000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 50000, goal_under_funded: 0 }]
		});

		// Shield must still be active
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', 'budget-1')).toBe(50);

		// 2. Delayed XHR delta arrives with old budgeted = 100
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'xhr_intercept',
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 100000 }]
		});

		const row = mockState.monthlyBudgets.get('cat-1_2026-12-01')!;
		expect(row.budgeted).toBe(50);
		expect(row.balance).toBe(50);
	});

	it('rejects out-of-order delta payloads with lower deviceKnowledge', async () => {
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 15,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 50000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 50000 }]
		});

		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 12,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 200000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 200000 }]
		});

		const row = mockState.monthlyBudgets.get('cat-1_2026-12-01')!;
		expect(row.budgeted).toBe(50);
		expect(row.balance).toBe(50);
	});

	it('preserves monthly_metadata RTA when partial non-ack delta omits unconfirmed recent edit mcb', async () => {
		mockState.monthlyMetadata.set('2026-12-01', {
			id: 'budget-1_2026-12-01',
			budget_id: 'budget-1',
			month: '2026-12-01',
			income: 1000,
			budgeted: 50,
			to_be_budgeted: 950,
			available_to_budget: 950,
			over_spent: 0
		});
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, 'budget-1', 2000);

		// Partial non-ack delta contains monthlyBudgetCalculations with stale RTA=900, without mcb for cat-1
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'xhr_intercept',
			mcbs: [],
			mcbcs: [],
			monthlyBudgets: [{ id: 'mb/2026-12/budget-1', income: 1000000, to_be_budgeted: 900000 }],
			monthlyBudgetCalculations: [
				{ id: 'mbc/2026-12/budget-1', budgeted: 100000, available_to_budget: 900000 }
			]
		});

		const decMeta = mockState.monthlyMetadata.get('2026-12-01')!;
		expect(decMeta.available_to_budget).toBe(950);
		expect(decMeta.budgeted).toBe(50);
	});

	it('serializes concurrent ingestCatalogData calls in FIFO order', async () => {
		const ingest = (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData.bind(mgr);

		// Fire two concurrent ingests without awaiting the first before starting the second
		const p1 = ingest({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'native_write_ack',
			deviceKnowledge: 20,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 100000 }]
		});
		const p2 = ingest({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'native_write_ack',
			deviceKnowledge: 21,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 60000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 60000 }]
		});

		await Promise.all([p1, p2]);
		expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.budgeted).toBe(60);
	});

	it('does not set error status when chrome.storage throws Extension context invalidated during BUDGET_DATA_RESPONSE', async () => {
		(globalThis as { chrome?: unknown }).chrome = {
			runtime: { id: 'ext-id-123' },
			storage: {
				local: {
					get: vi.fn(async () => ({})),
					set: vi.fn(() => {
						throw new Error('Extension context invalidated.');
					})
				}
			}
		};

		const localMgr = new EmberSyncManager();
		(localMgr as unknown as { _activeBudgetId: string })._activeBudgetId = 'budget-1';
		(localMgr as unknown as { hasIngestedRealData: boolean }).hasIngestedRealData = true;
		(localMgr as unknown as { isInitialBackfillComplete: boolean }).isInitialBackfillComplete =
			true;
		(localMgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();

		await (
			localMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
		).handleExtensionMessage({
			type: 'BUDGET_DATA_RESPONSE',
			payload: {
				budgetVersionId: 'budget-1',
				syncType: 'delta',
				source: 'native_write_ack',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 50000 }],
				mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 50000 }]
			}
		});

		expect(localMgr.status).toBe('ready');
		expect(localMgr.extensionUpdateRequired).toBe(true);
		expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.budgeted).toBe(50);
	});

	it('checkExtensionContext flags extensionUpdateRequired when chrome.runtime.id disappears after startup', () => {
		const fakeChrome = {
			runtime: { id: 'ext-id-123' as string | undefined },
			storage: {
				local: {
					get: vi.fn(async () => ({})),
					set: vi.fn()
				}
			}
		};
		(globalThis as { chrome?: unknown }).chrome = fakeChrome;

		const localMgr = new EmberSyncManager();
		expect(localMgr.checkExtensionContext()).toBe(false);
		expect(localMgr.extensionUpdateRequired).toBe(false);

		fakeChrome.runtime.id = undefined;
		expect(localMgr.checkExtensionContext()).toBe(true);
		expect(localMgr.extensionUpdateRequired).toBe(true);
	});
});
