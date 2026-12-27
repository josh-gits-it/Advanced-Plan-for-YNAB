import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	Category,
	CategoryGroup,
	MonthlyBudget,
	MonthlyMetadata,
	Subtransaction,
	SyncQueueItem,
	Transaction
} from '../db';

const mockState = vi.hoisted(() => ({
	categoryGroups: new Map<string, CategoryGroup>(),
	categories: new Map<string, Category>(),
	monthlyBudgets: new Map<string, MonthlyBudget>(),
	monthlyMetadata: new Map<string, MonthlyMetadata>(),
	transactions: new Map<string, Transaction>(),
	subtransactions: new Map<string, Subtransaction>(),
	scheduledTransactions: new Map<string, Transaction>(),
	scheduledSubtransactions: new Map<string, Subtransaction>(),
	syncQueue: [] as SyncQueueItem[],
	repoSyncQueue: [] as SyncQueueItem[],
	allMonths: ['2026-11-01', '2026-12-01'] as string[],
	txLog: [] as Array<{ mode: string; tables: string[] }>,
	txBetweenCalls: [] as Array<{ lower: [string, string]; upper: [string, string] }>,
	events: [] as Array<{
		scopes?: Record<string, boolean>;
		immediate?: boolean;
		delta?: unknown;
	}>
}));

vi.mock('../db', () => {
	const makeTable = (name: string) => ({ name });
	const filterMonthlyBudgetsByCat = (catId: string, lowerMonth: string, upperMonth: string) => {
		let predicate: ((b: MonthlyBudget) => boolean) | null = null;
		const matching = () =>
			Array.from(mockState.monthlyBudgets.values()).filter(
				(b) =>
					b.category_id === catId &&
					b.month >= lowerMonth &&
					b.month <= upperMonth &&
					(!predicate || predicate(b))
			);
		const api = {
			filter: (fn: (b: MonthlyBudget) => boolean) => {
				predicate = fn;
				return api;
			},
			toArray: vi.fn(async () => matching()),
			delete: vi.fn(async () => {
				const rows = matching();
				for (const r of rows) {
					mockState.monthlyBudgets.delete(`${r.category_id}_${r.month}`);
				}
				return rows.length;
			})
		};
		return api;
	};
	return {
		db: {
			transaction: async (
				mode: string,
				tables: Array<{ name?: string }>,
				cb: () => Promise<void>
			) => {
				mockState.txLog.push({
					mode,
					tables: Array.isArray(tables) ? tables.map((t) => t?.name || '') : []
				});
				return cb();
			},
			category_groups: {
				...makeTable('category_groups'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.categoryGroups.values()).filter(
								(g) => !g.budget_id || g.budget_id === budgetId
							)
						),
						delete: vi.fn(async () => 0)
					}))
				})),
				bulkGet: vi.fn(async (ids: string[]) => ids.map((id) => mockState.categoryGroups.get(id))),
				bulkPut: vi.fn(async (rows: CategoryGroup[]) => {
					for (const r of rows) {
						mockState.categoryGroups.set(r.group_id, { ...r });
					}
				}),
				bulkDelete: vi.fn(async (ids: string[]) => {
					for (const id of ids) mockState.categoryGroups.delete(id);
				})
			},
			categories: {
				...makeTable('categories'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.categories.values()).filter(
								(c) => !c.budget_id || c.budget_id === budgetId
							)
						),
						count: vi.fn(async () => mockState.categories.size),
						delete: vi.fn(async () => 0)
					}))
				})),
				bulkGet: vi.fn(async (ids: string[]) => ids.map((id) => mockState.categories.get(id))),
				bulkPut: vi.fn(async (rows: Category[]) => {
					for (const r of rows) {
						mockState.categories.set(r.category_id, { ...r });
					}
				}),
				bulkDelete: vi.fn(async (ids: string[]) => {
					for (const id of ids) mockState.categories.delete(id);
				})
			},
			monthly_budgets: {
				...makeTable('monthly_budgets'),
				where: vi.fn((idx: string) => ({
					equals: vi.fn(() => ({
						toArray: vi.fn(async () => Array.from(mockState.monthlyBudgets.values()))
					})),
					between: vi.fn((lower: [string, string], upper: [string, string]) => {
						if (idx === '[category_id+month]') {
							return filterMonthlyBudgetsByCat(lower[0], lower[1], upper[1]);
						}
						return {
							toArray: vi.fn(async () =>
								Array.from(mockState.monthlyBudgets.values()).filter(
									(b) => b.budget_id === lower[0] && b.month >= lower[1] && b.month <= upper[1]
								)
							),
							count: vi.fn(
								async () =>
									Array.from(mockState.monthlyBudgets.values()).filter(
										(b) => b.budget_id === lower[0] && b.month >= lower[1] && b.month <= upper[1]
									).length
							),
							delete: vi.fn(async () => 0)
						};
					})
				})),
				bulkGet: vi.fn(async (keys: Array<[string, string]>) =>
					keys.map(([catId, month]) => mockState.monthlyBudgets.get(`${catId}_${month}`))
				),
				bulkPut: vi.fn(async (rows: MonthlyBudget[]) => {
					for (const r of rows) {
						mockState.monthlyBudgets.set(`${r.category_id}_${r.month}`, { ...r });
					}
				}),
				bulkDelete: vi.fn(async (keys: Array<[string, string]>) => {
					for (const [catId, month] of keys) {
						mockState.monthlyBudgets.delete(`${catId}_${month}`);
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
					})),
					between: vi.fn((lower: [string, string], upper: [string, string]) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.monthlyMetadata.values()).filter(
								(m) => m.budget_id === lower[0] && m.month >= lower[1] && m.month <= upper[1]
							)
						),
						delete: vi.fn(async () => 0)
					}))
				})),
				bulkGet: vi.fn(async (keys: string[]) =>
					keys.map(
						(k) =>
							mockState.monthlyMetadata.get(k) ??
							mockState.monthlyMetadata.get(k.includes('_') ? k.slice(k.lastIndexOf('_') + 1) : k)
					)
				),
				bulkPut: vi.fn(async (rows: MonthlyMetadata[]) => {
					for (const r of rows) {
						mockState.monthlyMetadata.set(r.month, { ...r });
					}
				})
			},
			sync_queue: {
				...makeTable('sync_queue'),
				where: vi.fn((index: string) => ({
					equals: vi.fn((val: string) => ({
						toArray: vi.fn(async () =>
							index === 'budget_id'
								? mockState.syncQueue.filter((i) => !i.budget_id || i.budget_id === val)
								: [...mockState.syncQueue]
						)
					}))
				})),
				toArray: vi.fn(async () => [...mockState.syncQueue]),
				bulkDelete: vi.fn(async () => {})
			},
			transactions: {
				...makeTable('transactions'),
				where: vi.fn(() => ({
					between: vi.fn((lower: [string, string], upper: [string, string]) => {
						mockState.txBetweenCalls.push({ lower, upper });
						const matching = () =>
							Array.from(mockState.transactions.values()).filter(
								(t) =>
									(!t.budget_id || t.budget_id === lower[0]) &&
									(t.date || '') >= lower[1] &&
									(t.date || '') <= upper[1]
							);
						return {
							toArray: vi.fn(async () => matching()),
							count: vi.fn(async () => matching().length)
						};
					})
				})),
				bulkGet: vi.fn(async (ids: string[]) => ids.map((id) => mockState.transactions.get(id))),
				bulkPut: vi.fn(async (rows: Transaction[]) => {
					for (const r of rows) mockState.transactions.set(r.id, { ...r });
				}),
				bulkDelete: vi.fn(async (ids: string[]) => {
					for (const id of ids) mockState.transactions.delete(id);
				})
			},
			subtransactions: {
				...makeTable('subtransactions'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.subtransactions.values()).filter(
								(st) => !st.budget_id || st.budget_id === budgetId
							)
						)
					})),
					anyOf: vi.fn(() => ({
						filter: vi.fn(() => ({ delete: vi.fn(async () => 0) })),
						delete: vi.fn(async () => 0)
					}))
				})),
				bulkGet: vi.fn(async (ids: string[]) => ids.map((id) => mockState.subtransactions.get(id))),
				bulkPut: vi.fn(async (rows: Subtransaction[]) => {
					for (const r of rows) mockState.subtransactions.set(r.id, { ...r });
				}),
				bulkDelete: vi.fn(async (ids: string[]) => {
					for (const id of ids) mockState.subtransactions.delete(id);
				})
			},
			scheduled_transactions: {
				...makeTable('scheduled_transactions'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.scheduledTransactions.values()).filter(
								(st) => !st.budget_id || st.budget_id === budgetId
							)
						),
						delete: vi.fn(async () => {
							let deleted = 0;
							for (const [id, row] of Array.from(mockState.scheduledTransactions.entries())) {
								if (row.budget_id === budgetId) {
									mockState.scheduledTransactions.delete(id);
									deleted++;
								}
							}
							return deleted;
						})
					}))
				})),
				bulkGet: vi.fn(async (ids: string[]) =>
					ids.map((id) => mockState.scheduledTransactions.get(id))
				)
			},
			scheduled_subtransactions: {
				...makeTable('scheduled_subtransactions'),
				where: vi.fn(() => ({
					equals: vi.fn((budgetId: string) => ({
						toArray: vi.fn(async () =>
							Array.from(mockState.scheduledSubtransactions.values()).filter(
								(sst) => !sst.budget_id || sst.budget_id === budgetId
							)
						),
						delete: vi.fn(async () => {
							let deleted = 0;
							for (const [id, row] of Array.from(mockState.scheduledSubtransactions.entries())) {
								if (row.budget_id === budgetId) {
									mockState.scheduledSubtransactions.delete(id);
									deleted++;
								}
							}
							return deleted;
						})
					}))
				})),
				bulkGet: vi.fn(async (ids: string[]) =>
					ids.map((id) => mockState.scheduledSubtransactions.get(id))
				)
			}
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
		get allMonths() {
			return mockState.allMonths;
		},
		get syncQueue() {
			return mockState.repoSyncQueue;
		},
		clearInMemoryState: vi.fn(),
		refreshAllFromDB: vi.fn(async () => {})
	},
	getNextOccurrence: vi.fn()
}));

const { EmberSyncManager } = await import('./emberSync.svelte');
const { telemetryService } = await import('./telemetry');

describe('EmberSyncManager race, shield, and stale delta protections', () => {
	let mgr: InstanceType<typeof EmberSyncManager>;
	const originalChrome = (globalThis as { chrome?: unknown }).chrome;

	beforeEach(() => {
		mockState.categoryGroups.clear();
		mockState.categories.clear();
		mockState.monthlyBudgets.clear();
		mockState.monthlyMetadata.clear();
		mockState.transactions.clear();
		mockState.subtransactions.clear();
		mockState.scheduledTransactions.clear();
		mockState.scheduledSubtransactions.clear();
		mockState.syncQueue = [];
		mockState.repoSyncQueue = [];
		mockState.allMonths = ['2026-11-01', '2026-12-01'];
		mockState.txLog = [];
		mockState.txBetweenCalls = [];
		mockState.events = [];
		mgr = new EmberSyncManager();
		(mgr as unknown as { _activeBudgetId: string })._activeBudgetId =
			'11111111-1111-4111-8111-111111111111';
		(mgr as unknown as { hasIngestedRealData: boolean }).hasIngestedRealData = true;
		(mgr as unknown as { isInitialBackfillComplete: boolean }).isInitialBackfillComplete = true;
	});

	afterEach(() => {
		telemetryService.resetForTests();
		telemetryService.setEnabled(false);
		if (originalChrome === undefined) {
			delete (globalThis as { chrome?: unknown }).chrome;
		} else {
			(globalThis as { chrome?: unknown }).chrome = originalChrome;
		}
	});

	it('recordRecentEditIfNotStale prevents older completed batch from overwriting a newer edit', () => {
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, '11111111-1111-4111-8111-111111111111', 2000);
		const updatedOld = mgr.recordRecentEditIfNotStale(
			'cat-1',
			'2026-12-01',
			100,
			1000,
			'11111111-1111-4111-8111-111111111111'
		);
		expect(updatedOld).toBe(false);
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')).toBe(
			50
		);

		const updatedNew = mgr.recordRecentEditIfNotStale(
			'cat-1',
			'2026-12-01',
			75,
			2500,
			'11111111-1111-4111-8111-111111111111'
		);
		expect(updatedNew).toBe(true);
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')).toBe(
			75
		);
	});

	it('keeps recentEdit shield alive across native_write_ack so delayed XHR delta cannot revert value', async () => {
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 50,
			activity: 0,
			balance: 50
		});
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, '11111111-1111-4111-8111-111111111111', 2000);

		// 1. Immediate native_write_ack arrives matching 50
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'native_write_ack',
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 50000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 50000, goal_under_funded: 0 }]
		});

		// Shield must still be active
		expect(mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')).toBe(
			50
		);

		// 2. Delayed XHR delta arrives with old budgeted = 100
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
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
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 15,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 50000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 50000 }]
		});

		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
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
			id: '11111111-1111-4111-8111-111111111111_2026-12-01',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			income: 1000,
			budgeted: 50,
			to_be_budgeted: 950,
			available_to_budget: 950,
			over_spent: 0
		});
		mgr.recordRecentEdit('cat-1', '2026-12-01', 50, '11111111-1111-4111-8111-111111111111', 2000);

		// Partial non-ack delta contains monthlyBudgetCalculations with stale RTA=900, without mcb for cat-1
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			mcbs: [],
			mcbcs: [],
			monthlyBudgets: [
				{
					id: 'mb/2026-12/11111111-1111-4111-8111-111111111111',
					income: 1000000,
					to_be_budgeted: 900000
				}
			],
			monthlyBudgetCalculations: [
				{
					id: 'mbc/2026-12/11111111-1111-4111-8111-111111111111',
					budgeted: 100000,
					available_to_budget: 900000
				}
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
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'native_write_ack',
			deviceKnowledge: 20,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 100000 }]
		});
		const p2 = ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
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
		(localMgr as unknown as { _activeBudgetId: string })._activeBudgetId =
			'11111111-1111-4111-8111-111111111111';
		(localMgr as unknown as { hasIngestedRealData: boolean }).hasIngestedRealData = true;
		(localMgr as unknown as { isInitialBackfillComplete: boolean }).isInitialBackfillComplete =
			true;
		(localMgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();

		await (
			localMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
		).handleExtensionMessage({
			type: 'BUDGET_DATA_RESPONSE',
			payload: {
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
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

	it('ingests default template category groups with internal_name (__Bills__, __Needs__, __Wants__) while skipping system groups', async () => {
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			masterCategories: [
				{ id: 'g-int', name: 'Internal', internal_name: 'MasterCategory/__Internal__' },
				{ id: 'g-hid', name: 'Hidden', internal_name: 'MasterCategory/__Hidden__' },
				{ id: 'g-debt', name: 'CC Payments', internal_name: 'MasterCategory/__DebtPayment__' },
				{ id: 'g-bills', name: 'Bills', internal_name: 'MasterCategory/__Bills__' },
				{ id: 'g-needs', name: 'Needs', internal_name: 'MasterCategory/__Needs__' },
				{ id: 'g-wants', name: 'Wants', internal_name: 'MasterCategory/__Wants__' }
			],
			subcategories: [
				{
					id: 'c-inc',
					name: 'Immediate',
					entities_master_category_id: 'g-int',
					internal_name: 'Category/__ImmediateIncome__'
				},
				{ id: 'c-rent', name: 'Rent', entities_master_category_id: 'g-bills' },
				{ id: 'c-groc', name: 'Groceries', entities_master_category_id: 'g-needs' },
				{ id: 'c-fun', name: 'Dining out', entities_master_category_id: 'g-wants' }
			]
		});

		expect(Array.from(mockState.categoryGroups.keys()).sort()).toEqual([
			'g-bills',
			'g-needs',
			'g-wants'
		]);
		expect(Array.from(mockState.categories.keys()).sort()).toEqual(['c-fun', 'c-groc', 'c-rent']);
	});

	it('combines cash_outflows and credit_outflows into activity when mcbc omits explicit activity field', async () => {
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'native_write_ack',
			mcbs: [
				{ id: 'mcb/2026-12/cat-cc', budgeted: 650000 },
				{ id: 'mcb/2026-12/cat-mix', budgeted: 300000 }
			],
			mcbcs: [
				{ id: 'mcbc/2026-12/cat-cc', cash_outflows: 0, credit_outflows: -311200, balance: 338800 },
				{
					id: 'mcbc/2026-12/cat-mix',
					cash_outflows: -50000,
					credit_outflows: -100000,
					balance: 150000
				}
			]
		});

		const ccRow = mockState.monthlyBudgets.get('cat-cc_2026-12-01')!;
		expect(ccRow.activity).toBe(-311.2);
		expect(ccRow.cash_outflows).toBe(0);
		expect(ccRow.credit_outflows).toBe(-311.2);

		const mixRow = mockState.monthlyBudgets.get('cat-mix_2026-12-01')!;
		expect(mixRow.activity).toBe(-150);
		expect(mixRow.cash_outflows).toBe(-50);
		expect(mixRow.credit_outflows).toBe(-100);
	});

	it('emits sync shield telemetry events for stale dk, recent edits, and partial-delta RTA preservation', async () => {
		telemetryService.resetForTests();

		// Pre-seed recent edit and existing monthly metadata
		mgr.recordRecentEdit('cat-1', '2026-12-01', 250, '11111111-1111-4111-8111-111111111111', 5000);
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 250,
			activity: 0,
			balance: 250,
			goal_under_funded: null,
			goal_overall_left: null,
			goal_percentage_complete: null,
			goal_target: null,
			goal_overall_funded: null,
			goal_snoozed_at: null
		});
		mockState.monthlyMetadata.set('2026-12-01', {
			month: '2026-12-01',
			budget_id: '11111111-1111-4111-8111-111111111111',
			income: 5000,
			to_be_budgeted: 1200,
			available_to_budget: 1200,
			note: null
		});
		(
			mgr as unknown as { maxDeviceKnowledgeByBudget: Map<string, number> }
		).maxDeviceKnowledgeByBudget.set('11111111-1111-4111-8111-111111111111', 100);

		const ingest = (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData.bind(mgr);

		// 1. Stale deviceKnowledge delta -> sync.shield_stale_dk
		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 90,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }]
		});

		// 2. Newer XHR delta with stale mcb + partial metadata for another category -> recent_edit + rta_preserved
		mgr.recordRecentEdit(
			'cat-other',
			'2026-11-01',
			75,
			'11111111-1111-4111-8111-111111111111',
			6000
		);
		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 101,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
			monthlyBudgetCalculations: [{ id: 'mbc/2026-12', available_to_budget: 500000 }]
		});

		const eventNames = telemetryService.getRecentEvents().map((e) => e.name);
		expect(eventNames).toContain('sync.shield_stale_dk');
		expect(eventNames).toContain('sync.shield_recent_edit');
		expect(eventNames).toContain('sync.shield_rta_preserved');
	});

	it('CONFIRM_LOCAL_SYNC updates maxDeviceKnowledgeByBudget and clears non-pending recent edits with zero DB writes', async () => {
		const { db } = await import('../db');
		vi.mocked(db.monthly_budgets.bulkPut).mockClear();
		vi.mocked(db.monthly_metadata.bulkPut).mockClear();

		(mgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();
		mgr.recordRecentEdit('cat-1', '2026-12-01', 100, '11111111-1111-4111-8111-111111111111', 1000);
		mgr.recordRecentEdit(
			'cat-pending',
			'2026-12-01',
			200,
			'11111111-1111-4111-8111-111111111111',
			1000
		);
		mockState.repoSyncQueue = [
			{
				budget_id: '11111111-1111-4111-8111-111111111111',
				category_id: 'cat-pending',
				month: '2026-12-01',
				budgeted: 200,
				operation_type: 'budget',
				status: 'pending',
				timestamp: 1000
			}
		];

		await (
			mgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
		).handleExtensionMessage({
			type: 'CONFIRM_LOCAL_SYNC',
			payload: {
				budgetId: '11111111-1111-4111-8111-111111111111',
				deviceKnowledge: 42,
				keys: ['mcb/2026-12/cat-1', 'mcb/2026-12/cat-pending']
			}
		});

		expect(
			mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')
		).toBeNull();
		expect(
			mgr.getRecentEdit('cat-pending', '2026-12-01', '11111111-1111-4111-8111-111111111111')
		).toBe(200);
		expect(
			(
				mgr as unknown as { maxDeviceKnowledgeByBudget: Map<string, number> }
			).maxDeviceKnowledgeByBudget.get('11111111-1111-4111-8111-111111111111')
		).toBe(42);
		expect(db.monthly_budgets.bulkPut).not.toHaveBeenCalled();
		expect(db.monthly_metadata.bulkPut).not.toHaveBeenCalled();
	});

	it('skips unchanged category/group bulkPut writes and prunes monthly_budgets on delta category tombstones', async () => {
		const { db } = await import('../db');
		const ingest = (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData.bind(mgr);

		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			masterCategories: [{ id: 'g1', name: 'Bills', sortable_index: 1 }],
			subcategories: [
				{ id: 'c1', name: 'Rent', entities_master_category_id: 'g1', sortable_index: 1 }
			],
			mcbs: [{ id: 'mcb/2026-12/c1', budgeted: 100000 }],
			mcbcs: [{ id: 'mcbc/2026-12/c1', balance: 100000, cash_outflows: 0, credit_outflows: 0 }]
		});

		vi.mocked(db.category_groups.bulkPut).mockClear();
		vi.mocked(db.categories.bulkPut).mockClear();
		vi.mocked(db.monthly_budgets.bulkPut).mockClear();

		// Repeat identical categories/groups + mcbc flipping 0 -> null
		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'ember_soc',
			masterCategories: [{ id: 'g1', name: 'Bills', sortable_index: 1 }],
			subcategories: [
				{ id: 'c1', name: 'Rent', entities_master_category_id: 'g1', sortable_index: 1 }
			],
			mcbs: [{ id: 'mcb/2026-12/c1', budgeted: 100000 }],
			mcbcs: [
				{ id: 'mcbc/2026-12/c1', balance: 100000, cash_outflows: null, credit_outflows: null }
			]
		});

		expect(db.category_groups.bulkPut).not.toHaveBeenCalled();
		expect(db.categories.bulkPut).not.toHaveBeenCalled();
		expect(db.monthly_budgets.bulkPut).not.toHaveBeenCalled();

		// Tombstone category in delta should remove both category and its monthly_budgets rows
		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			subcategories: [{ id: 'c1', is_tombstone: true }]
		});

		expect(mockState.categories.has('c1')).toBe(false);
		expect(mockState.monthlyBudgets.has('c1_2026-12-01')).toBe(false);
	});

	it('tracks excluded system/hidden category IDs and emits detail.delta on clean small deltas', async () => {
		const dispatched: Array<{
			detail?: { delta?: { budgetId?: string; budgetsPut?: Array<{ budgeted?: number }> } };
		}> = [];
		const origWindow = (globalThis as { window?: unknown }).window;
		const origCustomEvent = (globalThis as { CustomEvent?: unknown }).CustomEvent;
		class FakeCustomEvent {
			type: string;
			detail: unknown;
			constructor(type: string, init?: { detail?: unknown }) {
				this.type = type;
				this.detail = init?.detail;
			}
		}
		(globalThis as { CustomEvent?: unknown }).CustomEvent = FakeCustomEvent;
		(globalThis as { window?: unknown }).window = {
			dispatchEvent: (e: {
				detail?: { delta?: { budgetId?: string; budgetsPut?: Array<{ budgeted?: number }> } };
			}) => {
				dispatched.push(e);
				return true;
			}
		};

		try {
			const ingest = (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData.bind(mgr);

			await ingest({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'delta',
				source: 'xhr_intercept',
				masterCategories: [
					{ id: 'g-hid', name: 'Hidden Categories', internal_name: 'MasterCategory/__Hidden__' },
					{ id: 'g-bills', name: 'Bills' }
				],
				subcategories: [
					{
						id: 'c-inc',
						name: 'Inflow',
						entities_master_category_id: 'g-hid',
						internal_name: 'Category/__ImmediateIncome__'
					},
					{ id: 'c-hid', name: 'Old Hidden Cat', entities_master_category_id: 'g-hid' },
					{ id: 'c-rent', name: 'Rent', entities_master_category_id: 'g-bills' }
				]
			});

			const excluded = mgr.getExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111');
			expect(excluded.has('c-inc')).toBe(true);
			expect(excluded.has('c-hid')).toBe(true);
			expect(excluded.has('c-rent')).toBe(false);

			dispatched.length = 0;
			await ingest({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'delta',
				source: 'native_write_ack',
				mcbs: [{ id: 'mcb/2026-12/c-rent', budgeted: 250000 }],
				mcbcs: [
					{ id: 'mcbc/2026-12/c-rent', balance: 250000, cash_outflows: 0, credit_outflows: 0 }
				]
			});

			expect(dispatched).toHaveLength(1);
			expect(dispatched[0].detail?.delta?.budgetId).toBe('11111111-1111-4111-8111-111111111111');
			expect(dispatched[0].detail?.delta?.budgetsPut).toHaveLength(1);
			expect(dispatched[0].detail?.delta?.budgetsPut?.[0].budgeted).toBe(250);
		} finally {
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
			if (origCustomEvent === undefined) {
				delete (globalThis as { CustomEvent?: unknown }).CustomEvent;
			} else {
				(globalThis as { CustomEvent?: unknown }).CustomEvent = origCustomEvent;
			}
		}
	});

	it('APPLY_NATIVE_BATCH_WRITE_SUCCESS bumps maxDeviceKnowledgeByBudget so older XHR delta is dropped', async () => {
		(mgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 100,
			activity: 0,
			balance: 100
		});

		const ackSpy = vi.fn();
		mgr.onBatchAcknowledged = ackSpy;

		await (
			mgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
		).handleExtensionMessage({
			type: 'APPLY_NATIVE_BATCH_WRITE_SUCCESS',
			payload: {
				batchId: 'batch-1',
				budgetId: '11111111-1111-4111-8111-111111111111',
				deviceKnowledge: 55
			}
		});

		expect(ackSpy).toHaveBeenCalledWith('batch-1', true, undefined, undefined, undefined);

		// Delayed XHR with older deviceKnowledge (50 < 55) must be skipped
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 50,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 25000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 25000 }]
		});

		expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.budgeted).toBe(100);
		expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.balance).toBe(100);
	});

	it('preserves optimistic balance, goal_under_funded, and monthly_metadata across stale native_write_ack', async () => {
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 150,
			activity: 0,
			balance: 150,
			goal_under_funded: 50
		});
		mockState.monthlyMetadata.set('2026-12-01', {
			id: '11111111-1111-4111-8111-111111111111_2026-12-01',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			income: 1000,
			budgeted: 150,
			to_be_budgeted: 850,
			available_to_budget: 850,
			over_spent: 0
		});
		mockState.monthlyMetadata.set('2027-01-01', {
			id: '11111111-1111-4111-8111-111111111111_2027-01-01',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2027-01-01',
			income: 0,
			budgeted: 0,
			to_be_budgeted: 850,
			available_to_budget: 850,
			over_spent: 0
		});
		mgr.recordRecentEdit('cat-1', '2026-12-01', 150, '11111111-1111-4111-8111-111111111111', 2000);

		// Stale 0ms native_write_ack carries new budgeted (150) but pre-edit balance (100), goal_under_funded (100), and pre-edit RTA (900)
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'native_write_ack',
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 150000 }],
			mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 100000, goal_under_funded: 100000 }],
			monthlyBudgetCalculations: [
				{
					id: 'mbc/2026-12/11111111-1111-4111-8111-111111111111',
					budgeted: 100000,
					available_to_budget: 900000
				},
				{
					id: 'mbc/2027-01/11111111-1111-4111-8111-111111111111',
					budgeted: 0,
					available_to_budget: 900000
				}
			]
		});

		const decBudget = mockState.monthlyBudgets.get('cat-1_2026-12-01')!;
		expect(decBudget.balance).toBe(150);
		expect(decBudget.goal_under_funded).toBe(50);
		expect(mockState.monthlyMetadata.get('2026-12-01')?.available_to_budget).toBe(850);
		expect(mockState.monthlyMetadata.get('2026-12-01')?.budgeted).toBe(150);
		expect(mockState.monthlyMetadata.get('2027-01-01')?.available_to_budget).toBe(850);
	});

	it('scoped undo locally propagates rollover balances, cash overspending, and monthly_metadata in one atomic delta while pruning ghost rows', async () => {
		const origWindow = (globalThis as { window?: unknown }).window;
		const origCustomEvent = (globalThis as { CustomEvent?: unknown }).CustomEvent;
		const dispatched: Array<{
			detail?: { delta?: { budgetsPut: MonthlyBudget[]; metadataPut: MonthlyMetadata[] } };
		}> = [];
		class FakeCustomEvent {
			type: string;
			detail: unknown;
			constructor(type: string, init?: { detail?: unknown }) {
				this.type = type;
				this.detail = init?.detail;
			}
		}
		(globalThis as { CustomEvent?: unknown }).CustomEvent = FakeCustomEvent;
		(globalThis as { window?: unknown }).window = {
			dispatchEvent: (e: {
				detail?: { delta?: { budgetsPut: MonthlyBudget[]; metadataPut: MonthlyMetadata[] } };
			}) => {
				dispatched.push(e);
				return true;
			}
		};

		try {
			mockState.allMonths = ['2026-11-01', '2026-12-01', '2027-01-01'];
			// Pre-undo state: user budgeted $100 in Dec covering -$40 cash overspending (bal = +60, Jan rollover = +60)
			mockState.monthlyBudgets.set('cat-1_2026-12-01', {
				category_id: 'cat-1',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2026-12-01',
				budgeted: 100,
				activity: -40,
				balance: 60,
				cash_outflows: -40,
				credit_outflows: 0
			});
			mockState.monthlyBudgets.set('cat-1_2027-01-01', {
				category_id: 'cat-1',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2027-01-01',
				budgeted: 0,
				activity: 0,
				balance: 60,
				cash_outflows: 0,
				credit_outflows: 0
			});
			// Legacy ghost synthetic row far beyond maxMetaMonth (2027-01-01)
			mockState.monthlyBudgets.set('cat-1_2035-06-01', {
				category_id: 'cat-1',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2035-06-01',
				budgeted: 0,
				activity: 0,
				balance: 60
			});
			mockState.monthlyMetadata.set('2026-12-01', {
				id: '11111111-1111-4111-8111-111111111111_2026-12-01',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2026-12-01',
				income: 1000,
				budgeted: 100,
				to_be_budgeted: 900,
				available_to_budget: 900,
				over_spent: 0
			});
			mockState.monthlyMetadata.set('2027-01-01', {
				id: '11111111-1111-4111-8111-111111111111_2027-01-01',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2027-01-01',
				income: 0,
				budgeted: 0,
				to_be_budgeted: 900,
				available_to_budget: 900,
				over_spent: 0
			});

			// Undo reverts Dec budgeted $100 -> $0 (no mcbcs / no mbcals at 0ms)
			await (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'delta',
				source: 'undo',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 0 }],
				mcbcs: [],
				monthlyBudgets: [{ id: 'mb/2026-12/11111111-1111-4111-8111-111111111111', note: null }],
				monthlyBudgetCalculations: []
			});

			// Dec balance drops to -40 (cash overspent -$40); Jan rollover clamps to 0
			expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.budgeted).toBe(0);
			expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.balance).toBe(-40);
			expect(mockState.monthlyBudgets.get('cat-1_2027-01-01')?.balance).toBe(0);
			// Ghost row pruned
			expect(mockState.monthlyBudgets.has('cat-1_2035-06-01')).toBe(false);
			// Dec RTA +100 -> 1000, over_spent -> -40; Jan RTA +100 - 40 (new cash overspending) -> 960
			expect(mockState.monthlyMetadata.get('2026-12-01')?.budgeted).toBe(0);
			expect(mockState.monthlyMetadata.get('2026-12-01')?.available_to_budget).toBe(1000);
			expect(mockState.monthlyMetadata.get('2026-12-01')?.over_spent).toBe(-40);
			expect(mockState.monthlyMetadata.get('2027-01-01')?.available_to_budget).toBe(960);
			// Single atomic delta patch with both budgetsPut and metadataPut
			expect(dispatched).toHaveLength(1);
			expect(dispatched[0].detail?.delta?.budgetsPut).toHaveLength(2);
			expect(dispatched[0].detail?.delta?.metadataPut).toHaveLength(2);
			// Shield recorded for undone value (0) to block late edit XHRs
			expect(mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')).toBe(
				0
			);

			// Late stale edit XHR (budgeted=100, without deviceKnowledge) cannot revert the undo!
			await (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'delta',
				source: 'xhr_intercept',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
				mcbcs: [
					{ id: 'mcbc/2026-12/cat-1', balance: 60000, cash_outflows: -40000, credit_outflows: 0 }
				]
			});
			expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.budgeted).toBe(0);
			expect(mockState.monthlyBudgets.get('cat-1_2026-12-01')?.balance).toBe(-40);

			// Authoritative undo XHR matches budgeted=0, clears recentEdit, and writes 0 metadata rows
			dispatched.length = 0;
			await (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'delta',
				source: 'xhr_intercept',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 0 }],
				mcbcs: [
					{ id: 'mcbc/2026-12/cat-1', balance: -40000, cash_outflows: -40000, credit_outflows: 0 },
					{ id: 'mcbc/2027-01/cat-1', balance: 0, cash_outflows: 0, credit_outflows: 0 }
				],
				monthlyBudgetCalculations: [
					{
						id: 'mbc/2026-12/11111111-1111-4111-8111-111111111111',
						budgeted: 0,
						available_to_budget: 1000000,
						over_spent: -40000
					},
					{
						id: 'mbc/2027-01/11111111-1111-4111-8111-111111111111',
						budgeted: 0,
						available_to_budget: 960000,
						over_spent: 0
					}
				]
			});
			expect(
				mgr.getRecentEdit('cat-1', '2026-12-01', '11111111-1111-4111-8111-111111111111')
			).toBeNull();
			expect(dispatched).toHaveLength(0);
		} finally {
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
			if (origCustomEvent === undefined) {
				delete (globalThis as { CustomEvent?: unknown }).CustomEvent;
			} else {
				(globalThis as { CustomEvent?: unknown }).CustomEvent = origCustomEvent;
			}
		}
	});

	it('scoped undo handles multi-cell Move Money, month note revert, and target goal_* clearing', async () => {
		mockState.allMonths = ['2026-12-01', '2027-01-01'];
		mockState.categories.set('cat-a', {
			category_id: 'cat-a',
			budget_id: '11111111-1111-4111-8111-111111111111',
			name: 'Cat A',
			group_id: 'g1',
			hidden: false,
			deleted: false,
			goal_type: 'MF',
			goal_target: 200
		});
		mockState.monthlyBudgets.set('cat-a_2026-12-01', {
			category_id: 'cat-a',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 50,
			activity: 0,
			balance: 50,
			goal_under_funded: 150
		});
		mockState.monthlyBudgets.set('cat-b_2026-12-01', {
			category_id: 'cat-b',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			budgeted: 150,
			activity: 0,
			balance: 150
		});
		mockState.monthlyMetadata.set('2026-12-01', {
			id: '11111111-1111-4111-8111-111111111111_2026-12-01',
			budget_id: '11111111-1111-4111-8111-111111111111',
			month: '2026-12-01',
			income: 1000,
			budgeted: 200,
			to_be_budgeted: 800,
			available_to_budget: 800,
			note: 'new note'
		});

		// Undo Move Money ($50 from cat-b back to cat-a) -> net RTA delta 0
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'undo',
			mcbs: [
				{ id: 'mcb/2026-12/cat-a', budgeted: 100000 },
				{ id: 'mcb/2026-12/cat-b', budgeted: 100000 }
			],
			mcbcs: [],
			monthlyBudgets: [{ id: 'mb/2026-12/11111111-1111-4111-8111-111111111111', note: 'old note' }],
			monthlyBudgetCalculations: []
		});

		expect(mockState.monthlyBudgets.get('cat-a_2026-12-01')?.balance).toBe(100);
		expect(mockState.monthlyBudgets.get('cat-b_2026-12-01')?.balance).toBe(100);
		expect(mockState.monthlyMetadata.get('2026-12-01')?.available_to_budget).toBe(800);
		expect(mockState.monthlyMetadata.get('2026-12-01')?.budgeted).toBe(200);
		expect(mockState.monthlyMetadata.get('2026-12-01')?.note).toBe('old note');

		// Undo target change on cat-a (200 -> 300) without mcbcs clears cached goal_under_funded to null
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'undo',
			subcategories: [
				{
					id: 'cat-a',
					name: 'Cat A',
					entities_master_category_id: 'g1',
					goal_type: 'MF',
					goal_target_amount: 300000
				}
			],
			mcbs: [],
			mcbcs: []
		});

		expect(mockState.categories.get('cat-a')?.goal_target).toBe(300);
		expect(mockState.monthlyBudgets.get('cat-a_2026-12-01')?.goal_under_funded).toBeNull();
	});

	it('persists and restores excludedSystemCatIdsByBudget across sessions', async () => {
		const store: Record<string, unknown> = {};
		(globalThis as { chrome?: unknown }).chrome = {
			runtime: { id: 'ext-id-123' },
			storage: {
				local: {
					get: vi.fn(async (keys: string[]) => {
						const out: Record<string, unknown> = {};
						for (const k of keys) {
							if (k in store) out[k] = store[k];
						}
						return out;
					}),
					set: vi.fn(async (obj: Record<string, unknown>) => {
						Object.assign(store, obj);
					})
				}
			}
		};

		const mgr1 = new EmberSyncManager();
		(mgr1 as unknown as { _activeBudgetId: string })._activeBudgetId =
			'11111111-1111-4111-8111-111111111111';
		expect(mgr1.hasExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111')).toBe(false);

		await (
			mgr1 as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'bootstrap',
			source: 'xhr_intercept',
			masterCategories: [
				{ id: 'g-int', name: 'Internal', internal_name: 'MasterCategory/__Internal__' },
				{ id: 'g-bills', name: 'Bills' }
			],
			subcategories: [
				{
					id: 'c-inc',
					name: 'Immediate',
					entities_master_category_id: 'g-int',
					internal_name: 'Category/__ImmediateIncome__'
				},
				{ id: 'c-rent', name: 'Rent', entities_master_category_id: 'g-bills' }
			]
		});

		expect(mgr1.hasExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111')).toBe(true);
		expect(
			mgr1.getExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111').has('c-inc')
		).toBe(true);

		// Simulate fresh reload session
		const mgr2 = new EmberSyncManager();
		await mgr2.loadSessionState('11111111-1111-4111-8111-111111111111');
		expect(mgr2.hasExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111')).toBe(true);
		expect(
			mgr2.getExcludedSystemCategoryIds('11111111-1111-4111-8111-111111111111').has('c-inc')
		).toBe(true);
	});

	it('never write-locks db.sync_queue on non-undo deltas and skips rw tx on unchanged >50-row SOC budget chunks', async () => {
		const mcbs: Array<{ id: string; budgeted: number }> = [];
		const mcbcs: Array<{
			id: string;
			balance: number;
			cash_outflows: number;
			credit_outflows: number;
		}> = [];
		for (let i = 0; i < 60; i++) {
			const catId = `cat-${i}`;
			const month = '2026-01-01';
			mockState.monthlyBudgets.set(`${catId}_${month}`, {
				category_id: catId,
				budget_id: '11111111-1111-4111-8111-111111111111',
				month,
				budgeted: 100,
				activity: 0,
				balance: 100,
				cash_outflows: 0,
				credit_outflows: 0,
				goal_under_funded: null,
				goal_overall_left: null,
				goal_percentage_complete: null,
				goal_target: null,
				goal_overall_funded: null,
				goal_snoozed_at: null
			});
			mcbs.push({ id: `mcb/2026-01/${catId}`, budgeted: 100000 });
			mcbcs.push({
				id: `mcbc/2026-01/${catId}`,
				balance: 100000,
				cash_outflows: 0,
				credit_outflows: 0
			});
		}

		mockState.txLog = [];
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'ember_soc_reconcile',
			mcbs,
			mcbcs
		});

		// Zero 'rw' transactions opened for unchanged 60-row SOC chunk!
		expect(mockState.txLog.filter((t) => t.mode === 'rw')).toHaveLength(0);

		// Small non-undo delta that DOES write must NOT lock db.sync_queue in 'rw'
		mockState.txLog = [];
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'delta',
			source: 'xhr_intercept',
			mcbs: [{ id: 'mcb/2026-01/cat-0', budgeted: 250000 }],
			mcbcs: [{ id: 'mcbc/2026-01/cat-0', balance: 250000, cash_outflows: 0, credit_outflows: 0 }]
		});

		const rwTxs = mockState.txLog.filter((t) => t.mode === 'rw');
		expect(rwTxs).toHaveLength(1);
		expect(rwTxs[0].tables).not.toContain('sync_queue');
	});

	it('uses batched primary-key bulkGet (1000/batch) for <=3500-tx chunks without [budget_id+date] scans and handles date-moved txs & tombstones', async () => {
		const { db } = await import('../db');
		// Seed 1,205 transactions (>1000 to verify multi-batch bulkGet) + 1 date-moved tx + 1 tombstone
		const incomingTxs: Array<Record<string, unknown>> = [];
		for (let i = 0; i < 1205; i++) {
			const day = String((i % 28) + 1).padStart(2, '0');
			const date = `2025-06-${day}`;
			const id = `tx-${i}`;
			mockState.transactions.set(id, {
				id,
				budget_id: '11111111-1111-4111-8111-111111111111',
				category_id: 'cat-1',
				date,
				amount: -10,
				payee: 'Coffee',
				payee_id: null,
				memo: '',
				transfer_account_id: null,
				deleted: false,
				account_id: 'acc-1',
				is_pending: false,
				matched_transaction_id: null,
				source: null,
				ynab_id: null
			});
			incomingTxs.push({
				id,
				entities_subcategory_id: 'cat-1',
				date,
				amount: -10000,
				imported_payee: 'Coffee',
				memo: '',
				entities_account_id: 'acc-1'
			});
		}
		mockState.transactions.set('tx-moved', {
			id: 'tx-moved',
			budget_id: '11111111-1111-4111-8111-111111111111',
			category_id: 'cat-1',
			date: '2024-01-05',
			amount: -25,
			payee: 'Moved',
			payee_id: null,
			memo: '',
			transfer_account_id: null,
			deleted: false,
			account_id: 'acc-1',
			is_pending: false,
			matched_transaction_id: null,
			source: null,
			ynab_id: null
		});
		incomingTxs.push({
			id: 'tx-moved',
			entities_subcategory_id: 'cat-1',
			date: '2025-06-15',
			amount: -25000,
			imported_payee: 'Moved',
			memo: '',
			entities_account_id: 'acc-1'
		});
		mockState.transactions.set('tx-deleted', {
			id: 'tx-deleted',
			budget_id: '11111111-1111-4111-8111-111111111111',
			category_id: 'cat-1',
			date: '2023-05-01',
			amount: -5,
			payee: 'Old',
			payee_id: null,
			memo: '',
			transfer_account_id: null,
			deleted: false,
			account_id: 'acc-1',
			is_pending: false,
			matched_transaction_id: null,
			source: null,
			ynab_id: null
		});
		incomingTxs.push({ id: 'tx-deleted', is_tombstone: true });

		// Also include 505 subtransactions to verify batched bulkGet (no full table where('budget_id') scan)
		const incomingSubTxs: Array<Record<string, unknown>> = [];
		for (let i = 0; i < 505; i++) {
			const id = `sub-${i}`;
			mockState.subtransactions.set(id, {
				id,
				budget_id: '11111111-1111-4111-8111-111111111111',
				transaction_id: 'tx-0',
				category_id: 'cat-1',
				amount: -5,
				memo: '',
				deleted: false
			});
			incomingSubTxs.push({
				id,
				entities_transaction_id: 'tx-0',
				entities_subcategory_id: 'cat-1',
				amount: -5000,
				memo: ''
			});
		}

		vi.mocked(db.transactions.bulkGet).mockClear();
		vi.mocked(db.subtransactions.where).mockClear();
		vi.mocked(db.subtransactions.bulkGet).mockClear();
		mockState.txBetweenCalls = [];

		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'soc_reconcile',
			source: 'ember_soc_reconcile',
			transactions: incomingTxs,
			subtransactions: incomingSubTxs
		});

		// Batched primary-key bulkGet (1000 + 207) used instead of any [budget_id+date] range scan
		expect(mockState.txBetweenCalls).toEqual([]);
		expect(db.transactions.bulkGet).toHaveBeenCalledTimes(2);
		expect(vi.mocked(db.transactions.bulkGet).mock.calls[0]?.[0]).toHaveLength(1000);
		expect(vi.mocked(db.transactions.bulkGet).mock.calls[1]?.[0]).toHaveLength(207);
		// Date-moved transaction updated to new date & tombstone deleted
		expect(mockState.transactions.get('tx-moved')?.date).toBe('2025-06-15');
		expect(mockState.transactions.has('tx-deleted')).toBe(false);
		// Subtransactions used batched bulkGet, not full table scan
		expect(db.subtransactions.bulkGet).toHaveBeenCalled();
	});

	it('persists backfill watermark, verifies Dexie counts before sending in FETCH_BUDGET, and invalidates on wiped DB', async () => {
		const store: Record<string, unknown> = {};
		const posted: unknown[] = [];
		const origWindow = (globalThis as { window?: unknown }).window;
		(globalThis as { chrome?: unknown }).chrome = {
			runtime: { id: 'ext-id-123' },
			storage: {
				local: {
					get: vi.fn(async (keys: string[]) => {
						const out: Record<string, unknown> = {};
						for (const k of keys) {
							if (k in store) out[k] = store[k];
						}
						return out;
					}),
					set: vi.fn(async (obj: Record<string, unknown>) => {
						Object.assign(store, obj);
					})
				}
			}
		};
		(globalThis as { window?: unknown }).window = {
			location: {
				origin: 'https://app.ynab.com',
				pathname: '/11111111-1111-4111-8111-111111111111/budget'
			},
			postMessage: (msg: unknown) => posted.push(msg),
			dispatchEvent: () => true
		};

		try {
			mockState.monthlyBudgets.set('cat-1_2026-12-01', {
				category_id: 'cat-1',
				budget_id: '11111111-1111-4111-8111-111111111111',
				month: '2026-12-01',
				budgeted: 100,
				activity: 0,
				balance: 100
			});
			mockState.transactions.set('tx-1', {
				id: 'tx-1',
				budget_id: '11111111-1111-4111-8111-111111111111',
				category_id: 'cat-1',
				date: '2026-12-01',
				amount: -10,
				payee: 'Cafe',
				payee_id: null,
				memo: '',
				transfer_account_id: null,
				deleted: false,
				account_id: 'acc-1',
				is_pending: false,
				matched_transaction_id: null,
				source: null,
				ynab_id: null
			});

			const wmMgr = new EmberSyncManager();
			(wmMgr as unknown as { _activeBudgetId: string })._activeBudgetId =
				'11111111-1111-4111-8111-111111111111';

			await (
				wmMgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData({
				budgetVersionId: '11111111-1111-4111-8111-111111111111',
				syncType: 'backfill',
				source: 'ember_soc_reconcile',
				serverKnowledge: 999,
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }],
				backfillWatermarkMeta: {
					serverKnowledge: 999,
					txCount: 2,
					subTxCount: 0,
					mcbCount: 1
				}
			});

			const savedWm = wmMgr.getBackfillWatermark('11111111-1111-4111-8111-111111111111');
			expect(savedWm).toEqual({
				budgetId: '11111111-1111-4111-8111-111111111111',
				serverKnowledge: 999,
				txCount: 2,
				subTxCount: 0,
				mcbCount: 1,
				localTxCount: 1,
				localMcbCount: 1
			});

			// Fresh session loads watermark and attaches it to FETCH_BUDGET when Dexie counts match
			const wmMgr2 = new EmberSyncManager();
			await wmMgr2.loadSessionState('11111111-1111-4111-8111-111111111111');
			posted.length = 0;
			wmMgr2.requestBudget('11111111-1111-4111-8111-111111111111');
			await new Promise((r) => setTimeout(r, 10));
			expect(posted).toHaveLength(1);
			expect(
				(posted[0] as { payload?: { backfillWatermark?: unknown } }).payload?.backfillWatermark
			).toEqual(savedWm);

			// If IndexedDB was wiped, requestBudget verifies count === 0 and sends backfillWatermark: null
			mockState.monthlyBudgets.clear();
			mockState.transactions.clear();
			posted.length = 0;
			wmMgr2.requestBudget('11111111-1111-4111-8111-111111111111');
			await new Promise((r) => setTimeout(r, 10));
			expect(posted).toHaveLength(1);
			expect(
				(posted[0] as { payload?: { backfillWatermark?: unknown } }).payload?.backfillWatermark
			).toBeNull();
			expect(wmMgr2.getBackfillWatermark('11111111-1111-4111-8111-111111111111')).toBeNull();
		} finally {
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
		}
	});

	it('filters tombstoned/excluded MCBs on full snapshots, records untracked budgeted entries, and prunes orphans on chunked SOC isCategorySnapshot', async () => {
		const bId = '11111111-1111-4111-8111-111111111111';
		// Seed a stale orphan category, a stale hidden-category MCB, and a deleted-category MCB
		mockState.categories.set('c-stale-orphan', {
			category_id: 'c-stale-orphan',
			budget_id: bId,
			group_id: 'g-bills',
			name: 'Stale Orphan',
			hidden: false,
			deleted: false
		});
		mockState.monthlyBudgets.set('c-stale-orphan_2026-11-01', {
			category_id: 'c-stale-orphan',
			budget_id: bId,
			month: '2026-11-01',
			budgeted: 30,
			activity: 0,
			balance: 30
		});
		mockState.monthlyBudgets.set('c-hidden_2026-11-01', {
			category_id: 'c-hidden',
			budget_id: bId,
			month: '2026-11-01',
			budgeted: 40,
			activity: 0,
			balance: 40
		});
		mockState.monthlyBudgets.set('c-deleted_2026-10-01', {
			category_id: 'c-deleted',
			budget_id: bId,
			month: '2026-10-01',
			budgeted: 75,
			activity: -75,
			balance: 0
		});

		(mgr as unknown as { pendingOrphanPruneBudgetId: string | null }).pendingOrphanPruneBudgetId =
			bId;

		// Chunked SOC Phase 1 sends syncType: 'delta' with isCategorySnapshot: true
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: bId,
			syncType: 'delta',
			source: 'ember_soc_reconcile',
			isCategorySnapshot: true,
			masterCategories: [
				{ id: 'g-int', name: 'Internal', internal_name: 'MasterCategory/__Internal__' },
				{ id: 'g-hid', name: 'Hidden', internal_name: 'MasterCategory/__Hidden__' },
				{ id: 'g-debt', name: 'CC Payments', internal_name: 'MasterCategory/__DebtPayment__' },
				{ id: 'g-bills', name: 'Bills' }
			],
			subcategories: [
				{
					id: 'c-inc',
					name: 'Immediate Income',
					entities_master_category_id: 'g-int',
					internal_name: 'Category/__ImmediateIncome__'
				},
				{ id: 'c-hidden', name: 'Old Sub', entities_master_category_id: 'g-hid' },
				{ id: 'c-cc', name: 'Visa Payment', entities_master_category_id: 'g-debt' },
				{ id: 'c-deleted', name: 'Deleted Cat', is_tombstone: true },
				{ id: 'c-rent', name: 'Rent', entities_master_category_id: 'g-bills' }
			],
			mcbs: [
				{ id: 'mcb/2026-11/c-rent', budgeted: 1200000 },
				{ id: 'mcb/2026-11/c-cc', budgeted: 150000 },
				{ id: 'mcb/2026-11/c-hidden', budgeted: 40000 },
				{ id: 'mcb/2026-11/c-inc', budgeted: 999000 }
			],
			mcbcs: [
				{ id: 'mcbc/2026-11/c-rent', balance: 1200000 },
				{ id: 'mcbc/2026-11/c-cc', balance: 150000 },
				{ id: 'mcbc/2026-11/c-deleted', balance: 0 }
			]
		});

		// Orphan prune ran and cleared pendingOrphanPruneBudgetId despite syncType === 'delta'
		expect(
			(mgr as unknown as { pendingOrphanPruneBudgetId: string | null }).pendingOrphanPruneBudgetId
		).toBeNull();
		expect(mockState.categories.has('c-stale-orphan')).toBe(false);
		expect(mockState.monthlyBudgets.has('c-stale-orphan_2026-11-01')).toBe(false);

		// Excluded & tombstoned categories were purged/filtered out of db.monthly_budgets
		expect(mockState.monthlyBudgets.has('c-hidden_2026-11-01')).toBe(false);
		expect(mockState.monthlyBudgets.has('c-cc_2026-11-01')).toBe(false);
		expect(mockState.monthlyBudgets.has('c-deleted_2026-10-01')).toBe(false);
		expect(mockState.monthlyBudgets.has('c-inc_2026-11-01')).toBe(false);
		expect(mockState.monthlyBudgets.get('c-rent_2026-11-01')?.budgeted).toBe(1200);

		// Non-internal untracked budgeted amounts (CC + hidden + deleted historical) are preserved, while c-inc is ignored
		const untrackedTotals = mgr.getExcludedBudgetedTotals(bId);
		expect(untrackedTotals['2026-11-01']).toBe(190); // 150 (c-cc) + 40 (c-hidden)
		expect(untrackedTotals['2026-10-01']).toBe(75); // preserved from c-deleted before purge
	});

	it('enforces STRICT_UUID_RE on INITIAL_USER_DATA and BUDGET_DATA_RESPONSE and resolves waitForBridgeReady + retryable batch acks', async () => {
		const posted: unknown[] = [];
		const origWindow = (globalThis as { window?: unknown }).window;
		(globalThis as { window?: unknown }).window = {
			location: { origin: 'https://app.ynab.com', pathname: '/budget' },
			postMessage: (msg: unknown) => posted.push(msg),
			dispatchEvent: () => true
		};

		try {
			const localMgr = new EmberSyncManager();
			expect(localMgr.activeBudgetId).toBe('');
			expect(localMgr.isBridgeReady).toBe(false);

			const handleMsg = (
				localMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
			).handleExtensionMessage.bind(localMgr);

			// Malformed INITIAL_USER_DATA budget ID must be rejected
			await handleMsg({
				type: 'INITIAL_USER_DATA',
				payload: { budget_version: { id: '../evil-key', budget_id: 'not-a-uuid' } }
			});
			expect(localMgr.activeBudgetId).toBe('');
			expect(localMgr.isBridgeReady).toBe(true); // message from bridge still marks bridge ready

			// Malformed BUDGET_DATA_RESPONSE budgetVersionId must be rejected without DB writes
			await handleMsg({
				type: 'BUDGET_DATA_RESPONSE',
				payload: {
					budgetVersionId: 'not-a-valid-uuid',
					syncType: 'delta',
					mcbs: [{ id: 'mcb/2026-12/cat-x', budgeted: 50000 }]
				}
			});
			expect(mockState.monthlyBudgets.has('cat-x_2026-12-01')).toBe(false);

			// waitForBridgeReady sends PING_BRIDGE and resolves true when PAGE_SCRIPT_READY arrives
			const freshMgr = new EmberSyncManager();
			posted.length = 0;
			const waitPromise = freshMgr.waitForBridgeReady(2000);
			expect(posted).toEqual([{ namespace: 'YNAB_EXT_DELTA_SYNC', type: 'PING_BRIDGE' }]);

			await (
				freshMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
			).handleExtensionMessage({ type: 'PAGE_SCRIPT_READY' });
			await expect(waitPromise).resolves.toBe(true);

			// APPLY_NATIVE_BATCH_WRITE_ERROR forwards retryable flag
			const ackSpy = vi.fn();
			freshMgr.onBatchAcknowledged = ackSpy;
			await (
				freshMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
			).handleExtensionMessage({
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId: 'b-1', error: 'EntityManager not found', retryable: true }
			});
			expect(ackSpy).toHaveBeenCalledWith(
				'b-1',
				false,
				'EntityManager not found',
				undefined,
				undefined,
				true
			);
		} finally {
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
		}
	});

	it('guards Fresh Start sibling-budget collisions on mcbc-only deltas, persists tombstonedCatIds, and tolerates delta tx growth in backfill watermarks', async () => {
		const budgetA = '11111111-1111-4111-8111-111111111111';
		const budgetB = '22222222-2222-4222-8222-222222222222';
		const posted: Array<{ type?: string; payload?: Record<string, unknown> }> = [];
		const storageMap = new Map<string, string>();
		const origWindow = (globalThis as { window?: unknown }).window;
		const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;

		(globalThis as { window?: unknown }).window = {
			location: { origin: 'https://app.ynab.com', pathname: `/${budgetB}/budget` },
			postMessage: (msg: { type?: string; payload?: Record<string, unknown> }) => posted.push(msg),
			dispatchEvent: () => true
		};
		(globalThis as { localStorage?: unknown }).localStorage = {
			getItem: (k: string) => storageMap.get(k) ?? null,
			setItem: (k: string, v: string) => {
				storageMap.set(k, v);
			},
			removeItem: (k: string) => {
				storageMap.delete(k);
			}
		};

		try {
			// Seed Budget A with a $500 budgeted row for shared category UUID 'cat-shared'
			mockState.monthlyBudgets.set('cat-shared_2026-12-01', {
				category_id: 'cat-shared',
				month: '2026-12-01',
				budget_id: budgetA,
				budgeted: 500,
				activity: 0,
				balance: 500
			});

			const mgr = new EmberSyncManager();
			const ingest = (
				mgr as unknown as { ingestCatalogDataImpl: (p: unknown) => Promise<void> }
			).ingestCatalogDataImpl.bind(mgr);

			// 1. Partial mcbc-only calculation delta arrives for Fresh Start Budget B:
			// must NOT overwrite Budget A's row with budgeted=0, and must request full skipWatermark hydration.
			await ingest({
				budgetVersionId: budgetB,
				syncType: 'delta',
				source: 'xhr_intercept',
				mcbs: [],
				mcbcs: [
					{
						id: 'mcbc/2026-12/cat-shared',
						cash_outflows: -25000,
						balance: 475000
					}
				]
			});

			expect(mockState.monthlyBudgets.get('cat-shared_2026-12-01')?.budgeted).toBe(500);
			expect(mockState.monthlyBudgets.get('cat-shared_2026-12-01')?.budget_id).toBe(budgetA);
			expect(
				posted.some((m) => m.type === 'FETCH_BUDGET' && m.payload?.backfillWatermark === null)
			).toBe(true);

			// 2. Intermediate isBackfillChunk does NOT prematurely mark isInitialBackfillComplete,
			// while final backfill chunk completes hydration and persists tombstoned category IDs.
			await ingest({
				budgetVersionId: budgetB,
				syncType: 'backfill',
				isBackfillChunk: true,
				source: 'ember_soc_reconcile',
				masterCategories: [{ id: 'grp-1', name: 'Bills' }],
				subcategories: [
					{ id: 'cat-shared', entities_master_category_id: 'grp-1', name: 'Rent' },
					{
						id: 'cat-tomb-1',
						entities_master_category_id: 'grp-1',
						name: 'Old Deleted',
						is_tombstone: true
					}
				],
				mcbs: [{ id: 'mcb/2026-12/cat-shared', budgeted: 350000 }]
			});
			expect(mgr.isInitialBackfillComplete).toBe(false);
			expect(mockState.monthlyBudgets.get('cat-shared_2026-12-01')?.budgeted).toBe(350);
			expect(mockState.monthlyBudgets.get('cat-shared_2026-12-01')?.budget_id).toBe(budgetB);
			expect(mgr.getTombstonedCategoryIds(budgetB).has('cat-tomb-1')).toBe(true);

			mockState.transactions.set('tx-b1', {
				id: 'tx-b1',
				budget_id: budgetB,
				date: '2026-12-01',
				amount: -25,
				payee: 'Cafe',
				category_id: 'cat-shared',
				memo: '',
				deleted: false
			});

			await ingest({
				budgetVersionId: budgetB,
				syncType: 'backfill',
				isBackfillChunk: false,
				source: 'ember_soc_reconcile',
				serverKnowledge: 1200,
				backfillWatermarkMeta: {
					serverKnowledge: 1200,
					txCount: 1,
					subTxCount: 0,
					mcbCount: 1
				},
				transactions: [
					{
						id: 'tx-b1',
						date: '2026-12-01',
						amount: -25000,
						entities_subcategory_id: 'cat-shared'
					}
				]
			});
			expect(mgr.isInitialBackfillComplete).toBe(true);

			// 3. Reloading a fresh EmberSyncManager restores persisted tombstonedCatIds AND
			// preserves verified backfillWatermark even after a new XHR transaction increases localTxCount!
			mockState.transactions.set('tx-b2-new-delta', {
				id: 'tx-b2-new-delta',
				budget_id: budgetB,
				date: '2026-12-05',
				amount: -10,
				payee: 'Bakery',
				category_id: 'cat-shared',
				memo: '',
				deleted: false
			});

			const reloadedMgr = new EmberSyncManager();
			await reloadedMgr.loadSessionState(budgetB);
			expect(reloadedMgr.getTombstonedCategoryIds(budgetB).has('cat-tomb-1')).toBe(true);

			posted.length = 0;
			reloadedMgr.requestBudget(budgetB);
			await new Promise((r) => setTimeout(r, 20));
			const fetchMsg = posted.find((m) => m.type === 'FETCH_BUDGET');
			expect(fetchMsg).toBeDefined();
			expect(
				(fetchMsg?.payload?.backfillWatermark as { serverKnowledge?: number } | null)
					?.serverKnowledge
			).toBe(1200);
		} finally {
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
			if (origLocalStorage === undefined) {
				delete (globalThis as { localStorage?: unknown }).localStorage;
			} else {
				(globalThis as { localStorage?: unknown }).localStorage = origLocalStorage;
			}
		}
	});

	it('sanitizes createdCategories and failedItems in APPLY_NATIVE_BATCH_WRITE_SUCCESS before resolving ack callback', async () => {
		const { sanitizeCreatedCategoriesPayload } = await import('./emberSync.svelte');
		expect(
			sanitizeCreatedCategoriesPayload([
				{ tempCategoryId: 'temp_cat_123', realCategoryId: '11111111-2222-3333-4444-555555555555' },
				{ tempCategoryId: 'bad/id', realCategoryId: '11111111-2222-3333-4444-555555555555' },
				{ tempCategoryId: 'temp_cat_456', realCategoryId: 42 },
				{ tempCategoryId: 'temp_cat_789', realCategoryId: 'valid_real_id' }
			])
		).toEqual([
			{ tempCategoryId: 'temp_cat_123', realCategoryId: '11111111-2222-3333-4444-555555555555' },
			{ tempCategoryId: 'temp_cat_789', realCategoryId: 'valid_real_id' }
		]);

		const ackSpy = vi.fn();
		mgr.onBatchAcknowledged = ackSpy;
		(mgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();
		await (
			mgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
		).handleExtensionMessage({
			type: 'APPLY_NATIVE_BATCH_WRITE_SUCCESS',
			payload: {
				batchId: 'batch-sec-1',
				budgetId: '11111111-1111-4111-8111-111111111111',
				deviceKnowledge: 55,
				createdCategories: [
					{ tempCategoryId: 'temp_cat_1', realCategoryId: 'cat-real-1' },
					{ tempCategoryId: '../bad', realCategoryId: 'cat-real-2' }
				],
				failedItems: [
					{ index: 0, error: 'ok' },
					{ index: -1, error: 'bad index' },
					{ index: '1', error: 'non-number' }
				]
			}
		});

		expect(ackSpy).toHaveBeenCalledWith(
			'batch-sec-1',
			true,
			undefined,
			[{ tempCategoryId: 'temp_cat_1', realCategoryId: 'cat-real-1' }],
			[{ index: 0, error: 'ok' }]
		);
	});

	it('tracks Category/__Split__ ID and logs perf.soc_reconcile_ms instead of perf.delta_sync_ms for soc_reconcile', async () => {
		telemetryService.resetForTests();
		const ingest = (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData.bind(mgr);

		await ingest({
			budgetVersionId: '11111111-1111-4111-8111-111111111111',
			syncType: 'soc_reconcile',
			source: 'ember_soc_reconcile',
			masterCategories: [{ id: 'g-bills', name: 'Bills', sortable_index: 1 }],
			subcategories: [
				{ id: 'c-split-id', name: 'Split', internal_name: 'Category/__Split__' },
				{ id: 'c-rent', name: 'Rent', entities_master_category_id: 'g-bills', sortable_index: 1 }
			],
			mcbs: [{ id: 'mcb/2026-12/c-rent', budgeted: 100000 }],
			mcbcs: [{ id: 'mcbc/2026-12/c-rent', balance: 100000 }]
		});

		expect(mgr.getSplitCategoryId('11111111-1111-4111-8111-111111111111')).toBe('c-split-id');
		const metricNames = telemetryService
			.getRecentEvents()
			.filter((e) => e.kind === 'metric')
			.map((e) => e.name);
		expect(metricNames).toContain('perf.soc_reconcile_ms');
		expect(metricNames).not.toContain('perf.delta_sync_ms');
	});

	it('detects Fresh Start sibling collisions on ember_soc_reconcile, evicts sibling watermark, and fires onQueueClearedByUndo on undo', async () => {
		const budgetA = '11111111-1111-4111-8111-111111111111';
		const budgetB = '22222222-2222-4222-8222-222222222222';
		const storageMap = new Map<string, string>();
		storageMap.set(`ynab_backfill_watermark_${budgetA}`, JSON.stringify({ serverKnowledge: 900 }));
		const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
		(globalThis as { localStorage?: unknown }).localStorage = {
			getItem: (k: string) => storageMap.get(k) ?? null,
			setItem: (k: string, v: string) => {
				storageMap.set(k, v);
			},
			removeItem: (k: string) => {
				storageMap.delete(k);
			}
		};

		try {
			// Seed sibling budget A rows sharing category_id 'cat-shared' and group 'grp-shared'
			mockState.categoryGroups.set('grp-shared', {
				group_id: 'grp-shared',
				budget_id: budgetA,
				name: 'Bills',
				hidden: false,
				deleted: false
			});
			mockState.categories.set('cat-shared', {
				category_id: 'cat-shared',
				budget_id: budgetA,
				group_id: 'grp-shared',
				name: 'Rent',
				hidden: false,
				deleted: false
			});
			mockState.monthlyBudgets.set('cat-shared_2026-12-01', {
				category_id: 'cat-shared',
				budget_id: budgetA,
				month: '2026-12-01',
				budgeted: 500,
				activity: 0,
				balance: 500
			});
			(
				mgr as unknown as { backfillWatermarkByBudget: Map<string, unknown> }
			).backfillWatermarkByBudget.set(budgetA, {
				budgetId: budgetA,
				serverKnowledge: 900,
				txCount: 10,
				subTxCount: 0,
				mcbCount: 1,
				localTxCount: 10,
				localMcbCount: 1
			});

			const ingest = (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData.bind(mgr);

			await ingest({
				budgetVersionId: budgetB,
				syncType: 'soc_reconcile',
				source: 'ember_soc_reconcile',
				masterCategories: [{ id: 'grp-shared', name: 'Bills', sortable_index: 1 }],
				subcategories: [
					{ id: 'cat-shared', name: 'Rent', entities_master_category_id: 'grp-shared' }
				],
				mcbs: [{ id: 'mcb/2026-12/cat-shared', budgeted: 750000 }],
				mcbcs: [{ id: 'mcbc/2026-12/cat-shared', balance: 750000 }]
			});

			expect(storageMap.has(`ynab_backfill_watermark_${budgetA}`)).toBe(false);
			expect(mgr.getBackfillWatermark(budgetA)).toBeNull();

			// Verify undo fires onQueueClearedByUndo synchronously
			const undoSpy = vi.fn();
			mgr.onQueueClearedByUndo = undoSpy;
			mockState.syncQueue = [
				{
					id: 99,
					budget_id: budgetB,
					category_id: 'cat-shared',
					month: '2026-12-01',
					operation_type: 'budget',
					budgeted: 800,
					status: 'syncing',
					timestamp: Date.now()
				}
			];
			await ingest({
				budgetVersionId: budgetB,
				syncType: 'delta',
				source: 'undo',
				mcbs: [{ id: 'mcb/2026-12/cat-shared', budgeted: 750000 }]
			});
			expect(undoSpy).toHaveBeenCalledWith(budgetB);
		} finally {
			if (origLocalStorage === undefined) {
				delete (globalThis as { localStorage?: unknown }).localStorage;
			} else {
				(globalThis as { localStorage?: unknown }).localStorage = origLocalStorage;
			}
		}
	});

	it('coalesces intermediate isBackfillChunk ynab-db-mutated dispatches and emits delta patch for <=50-row soc_reconcile & undo writes', async () => {
		const bId = '11111111-1111-4111-8111-111111111111';
		const dispatched: Array<{
			scopes?: Record<string, boolean>;
			immediate?: boolean;
			delta?: { budgetId: string; budgetsPut: MonthlyBudget[]; txsPut?: Transaction[] };
			txPatch?: { budgetId: string; txsPut: Transaction[] };
		}> = [];
		const origWindow = (globalThis as { window?: unknown }).window;
		const origCustomEvent = (globalThis as { CustomEvent?: unknown }).CustomEvent;
		if (typeof origCustomEvent === 'undefined') {
			(globalThis as { CustomEvent?: unknown }).CustomEvent = class MockCustomEvent {
				type: string;
				detail: unknown;
				constructor(type: string, init?: { detail?: unknown }) {
					this.type = type;
					this.detail = init?.detail;
				}
			};
		}
		(globalThis as { window?: unknown }).window = {
			location: { origin: 'https://app.ynab.com', pathname: `/${bId}/budget` },
			postMessage: () => {},
			dispatchEvent: (ev: { type?: string; detail?: (typeof dispatched)[number] }) => {
				if (ev?.type === 'ynab-db-mutated' && ev.detail) {
					dispatched.push(ev.detail);
				}
				return true;
			}
		};

		try {
			const ingest = (
				mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData.bind(mgr);

			// Chunk 1 (isBackfillChunk: true): modifies budgets -> suppressed
			await ingest({
				budgetVersionId: bId,
				syncType: 'backfill',
				isBackfillChunk: true,
				source: 'ember_soc_reconcile',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 250000 }],
				mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 250000 }]
			});
			expect(dispatched).toHaveLength(0);

			// Chunk 2 (isBackfillChunk: true): modifies transactions -> suppressed
			await ingest({
				budgetVersionId: bId,
				syncType: 'backfill',
				isBackfillChunk: true,
				source: 'ember_soc_reconcile',
				transactions: [
					{
						id: 'tx-chunk-2',
						date: '2026-12-03',
						amount: -15000,
						entities_subcategory_id: 'cat-1'
					}
				]
			});
			expect(dispatched).toHaveLength(0);

			// Chunk 3 (final empty slice carrying watermark): flushes merged scopes once + saves watermark
			await ingest({
				budgetVersionId: bId,
				syncType: 'backfill',
				isBackfillChunk: false,
				source: 'ember_soc_reconcile',
				serverKnowledge: 777,
				backfillWatermarkMeta: {
					serverKnowledge: 777,
					txCount: 1,
					subTxCount: 0,
					mcbCount: 1
				},
				transactions: [],
				subtransactions: []
			});
			expect(dispatched).toHaveLength(1);
			expect(dispatched[0]?.scopes).toMatchObject({
				budgets: true,
				transactions: true
			});
			expect(mgr.getBackfillWatermark(bId)?.serverKnowledge).toBe(777);

			// Small (<= 50-row) soc_reconcile emits zero-IDB delta patch + txPatch
			dispatched.length = 0;
			await ingest({
				budgetVersionId: bId,
				syncType: 'soc_reconcile',
				source: 'ember_soc_reconcile',
				mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 300000 }],
				mcbcs: [{ id: 'mcbc/2026-12/cat-1', balance: 285000 }],
				transactions: [
					{
						id: 'tx-small-soc',
						date: '2026-12-04',
						amount: -20000,
						entities_subcategory_id: 'cat-1'
					}
				]
			});
			expect(dispatched).toHaveLength(1);
			expect(dispatched[0]?.delta?.budgetId).toBe(bId);
			expect(dispatched[0]?.delta?.budgetsPut).toHaveLength(1);
			expect(dispatched[0]?.delta?.txsPut).toHaveLength(1);
			expect(dispatched[0]?.txPatch?.txsPut).toHaveLength(1);
		} finally {
			if (origCustomEvent === undefined) {
				delete (globalThis as { CustomEvent?: unknown }).CustomEvent;
			}
			if (origWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = origWindow;
			}
		}
	});

	it('evicts sibling chrome.storage.local watermarks + scheduled tables on Fresh Start bootstrap and validates APPLY_NATIVE_BATCH_WRITE_ERROR payloads', async () => {
		const budgetA = '11111111-1111-4111-8111-111111111111';
		const budgetB = '22222222-2222-4222-8222-222222222222';
		const chromeStore: Record<string, unknown> = {
			[`ynab_backfill_watermark_${budgetA}`]: { serverKnowledge: 900 },
			[`ynab_knowledge_${budgetA}`]: 900,
			[`ynab_device_knowledge_${budgetA}`]: 42
		};
		const removeSpy = vi.fn(async (keys: string | string[]) => {
			const list = Array.isArray(keys) ? keys : [keys];
			for (const k of list) delete chromeStore[k];
		});
		(globalThis as { chrome?: unknown }).chrome = {
			runtime: { id: 'ext-id-123' },
			storage: {
				local: {
					get: vi.fn(async () => ({ ...chromeStore })),
					set: vi.fn(async (obj: Record<string, unknown>) => {
						Object.assign(chromeStore, obj);
					}),
					remove: removeSpy
				}
			}
		};

		const localMap = new Map<string, string>([
			[`ynab_backfill_watermark_${budgetA}`, '{"serverKnowledge":900}'],
			[`ynab_knowledge_${budgetA}`, '900'],
			[`ynab_device_knowledge_${budgetA}`, '42']
		]);
		const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
		(globalThis as { localStorage?: unknown }).localStorage = {
			getItem: (k: string) => localMap.get(k) ?? null,
			setItem: (k: string, v: string) => {
				localMap.set(k, v);
			},
			removeItem: (k: string) => {
				localMap.delete(k);
			}
		};

		try {
			// Seed sibling Budget A rows including scheduled_transactions and scheduled_subtransactions
			mockState.categoryGroups.set('grp-shared', {
				group_id: 'grp-shared',
				budget_id: budgetA,
				name: 'Bills',
				hidden: false,
				deleted: false
			});
			mockState.categories.set('cat-shared', {
				category_id: 'cat-shared',
				budget_id: budgetA,
				group_id: 'grp-shared',
				name: 'Rent',
				hidden: false,
				deleted: false
			});
			mockState.scheduledTransactions.set('sched-a1', {
				id: 'sched-a1',
				budget_id: budgetA,
				category_id: 'cat-shared',
				date: '2026-12-28',
				amount: -1200,
				payee: 'Landlord',
				memo: '',
				deleted: false
			});
			mockState.scheduledSubtransactions.set('sched-sub-a1', {
				id: 'sched-sub-a1',
				budget_id: budgetA,
				transaction_id: 'sched-a1',
				category_id: 'cat-shared',
				amount: -1200,
				memo: '',
				deleted: false
			});

			const freshStartMgr = new EmberSyncManager();
			(freshStartMgr as unknown as { _activeBudgetId: string })._activeBudgetId = budgetB;

			await (
				freshStartMgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
			).ingestCatalogData({
				budgetVersionId: budgetB,
				syncType: 'bootstrap',
				source: 'xhr_intercept',
				masterCategories: [{ id: 'grp-shared', name: 'Bills', sortable_index: 1 }],
				subcategories: [
					{ id: 'cat-shared', name: 'Rent', entities_master_category_id: 'grp-shared' }
				],
				mcbs: [{ id: 'mcb/2026-12/cat-shared', budgeted: 800000 }]
			});

			expect(removeSpy).toHaveBeenCalledWith([
				`ynab_backfill_watermark_${budgetA}`,
				`ynab_knowledge_${budgetA}`,
				`ynab_device_knowledge_${budgetA}`
			]);
			expect(chromeStore[`ynab_backfill_watermark_${budgetA}`]).toBeUndefined();
			expect(chromeStore[`ynab_knowledge_${budgetA}`]).toBeUndefined();
			expect(chromeStore[`ynab_device_knowledge_${budgetA}`]).toBeUndefined();
			expect(localMap.has(`ynab_backfill_watermark_${budgetA}`)).toBe(false);
			expect(localMap.has(`ynab_knowledge_${budgetA}`)).toBe(false);
			expect(localMap.has(`ynab_device_knowledge_${budgetA}`)).toBe(false);
			expect(mockState.scheduledTransactions.has('sched-a1')).toBe(false);
			expect(mockState.scheduledSubtransactions.has('sched-sub-a1')).toBe(false);

			// C-05: APPLY_NATIVE_BATCH_WRITE_ERROR rejects invalid batchId & caps error string at 500 chars
			const ackSpy = vi.fn();
			freshStartMgr.onBatchAcknowledged = ackSpy;
			(freshStartMgr as unknown as { initPromise: Promise<void> }).initPromise = Promise.resolve();
			const handleMsg = (
				freshStartMgr as unknown as { handleExtensionMessage: (d: unknown) => Promise<void> }
			).handleExtensionMessage.bind(freshStartMgr);

			await handleMsg({
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId: '   ', error: 'ignored' }
			});
			await handleMsg({
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId: 42, error: 'ignored' }
			});
			expect(ackSpy).not.toHaveBeenCalled();

			const longError = 'E'.repeat(650);
			await handleMsg({
				type: 'APPLY_NATIVE_BATCH_WRITE_ERROR',
				payload: { batchId: ' batch-err-1 ', error: longError, retryable: false }
			});
			expect(ackSpy).toHaveBeenCalledTimes(1);
			expect(ackSpy).toHaveBeenCalledWith(
				'batch-err-1',
				false,
				'E'.repeat(500),
				undefined,
				undefined,
				false
			);
		} finally {
			if (origLocalStorage === undefined) {
				delete (globalThis as { localStorage?: unknown }).localStorage;
			} else {
				(globalThis as { localStorage?: unknown }).localStorage = origLocalStorage;
			}
		}
	});
});

interface PostedBridgeMessage {
	namespace?: string;
	type?: string;
	payload?: Record<string, unknown>;
}

describe('page_script bridge security, auth header normalization, and SOC live-entity filtering', () => {
	const PAGE_BUDGET_ID = '11111111-1111-4111-8111-111111111111';
	const origWindow = (globalThis as { window?: unknown }).window;
	const origDocument = (globalThis as { document?: unknown }).document;
	const origFetch = (globalThis as { fetch?: unknown }).fetch;
	const origXHR = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;

	const postedMessages: PostedBridgeMessage[] = [];
	const messageListeners: Array<
		(event: { source: unknown; origin: string; data: unknown }) => void
	> = [];
	const fetchCalls: Array<{ input: unknown; init?: RequestInit }> = [];
	const xhrOpenCalls: Array<{ method: string; url: unknown }> = [];

	let mockEmberOwner: { lookup: (name: string) => unknown } | null = null;
	let mockWindowRef: Record<string, unknown>;

	function dispatchToPageScript(type: string, payload?: unknown) {
		for (const listener of messageListeners) {
			listener({
				source: mockWindowRef,
				origin: 'https://app.ynab.com',
				data: {
					namespace: 'YNAB_EXT_DELTA_SYNC',
					type,
					payload
				}
			});
		}
	}

	beforeAll(async () => {
		vi.useFakeTimers();

		class BaseMockXHR {
			readyState = 4;
			status = 200;
			responseText = '{}';
			responseType = '';
			open(method: string, url: unknown) {
				xhrOpenCalls.push({ method, url });
			}
			setRequestHeader(_name: string, _value: string) {}
			addEventListener(_event: string, _cb: () => void) {}
			send(_body?: unknown) {}
		}

		const mockFetch = vi.fn(async (input: unknown, init?: RequestInit) => {
			fetchCalls.push({ input, init });
			return {
				ok: true,
				status: 200,
				clone: () => ({
					text: async () => '{"data":{}}'
				}),
				json: async () => ({ data: {} })
			} as unknown as Response;
		});

		mockWindowRef = {
			location: {
				origin: 'https://app.ynab.com',
				href: `https://app.ynab.com/${PAGE_BUDGET_ID}/budget`,
				pathname: `/${PAGE_BUDGET_ID}/budget`,
				hash: ''
			},
			XMLHttpRequest: BaseMockXHR,
			fetch: mockFetch,
			postMessage: (msg: PostedBridgeMessage) => {
				postedMessages.push(msg);
			},
			addEventListener: (
				event: string,
				cb: (ev: { source: unknown; origin: string; data: unknown }) => void
			) => {
				if (event === 'message') {
					messageListeners.push(cb);
				}
			},
			removeEventListener: () => {},
			YNAB: {
				NAMESPACES: [
					{
						__container__: {
							lookup: (serviceName: string) => mockEmberOwner?.lookup(serviceName) ?? null
						}
					}
				]
			}
		};

		(globalThis as { window?: unknown }).window = mockWindowRef;
		(globalThis as { document?: unknown }).document = {
			getElementById: () => null,
			querySelector: () => null,
			querySelectorAll: () => [],
			activeElement: null
		};
		(globalThis as { fetch?: unknown }).fetch = mockFetch;
		(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = BaseMockXHR;

		await import('../../extension/page_script');
		vi.clearAllTimers();
	});

	beforeEach(() => {
		postedMessages.length = 0;
		fetchCalls.length = 0;
		xhrOpenCalls.length = 0;
		mockEmberOwner = null;
		(mockWindowRef.location as { href: string; pathname: string }).href =
			`https://app.ynab.com/${PAGE_BUDGET_ID}/budget`;
		(mockWindowRef.location as { href: string; pathname: string }).pathname =
			`/${PAGE_BUDGET_ID}/budget`;
	});

	afterAll(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
		if (origWindow === undefined) {
			delete (globalThis as { window?: unknown }).window;
		} else {
			(globalThis as { window?: unknown }).window = origWindow;
		}
		if (origDocument === undefined) {
			delete (globalThis as { document?: unknown }).document;
		} else {
			(globalThis as { document?: unknown }).document = origDocument;
		}
		if (origFetch === undefined) {
			delete (globalThis as { fetch?: unknown }).fetch;
		} else {
			(globalThis as { fetch?: unknown }).fetch = origFetch;
		}
		if (origXHR === undefined) {
			delete (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;
		} else {
			(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = origXHR;
		}
	});

	it('C-04: normalizes URL instances in XMLHttpRequest.open and triggers backfill with Authorization-only headers', () => {
		const PatchedXHR = mockWindowRef.XMLHttpRequest as new () => {
			open: (method: string, url: string | URL) => void;
			setRequestHeader: (name: string, value: string) => void;
			send: (body?: string) => void;
		};

		const xhr = new PatchedXHR();
		const urlObj = new URL('https://app.ynab.com/api/v1/users');
		expect(() => xhr.open('GET', urlObj)).not.toThrow();
		xhr.setRequestHeader('Authorization', 'Bearer oauth-jwt-token');
		xhr.send();

		dispatchToPageScript('FETCH_BUDGET', {
			budgetId: PAGE_BUDGET_ID,
			backfillWatermark: null
		});

		expect(fetchCalls.length).toBeGreaterThanOrEqual(1);
		const backfillCall = fetchCalls.find((c) =>
			String(c.input).includes('/api/v1/catalog?operation_name=syncBudgetData')
		);
		expect(backfillCall).toBeDefined();
		const sentHeaders = backfillCall?.init?.headers as Headers;
		expect(sentHeaders.get('authorization')).toBe('Bearer oauth-jwt-token');
	});

	it('C-01 + F1: yields >1500 live-entity tx scrape asynchronously on fetch_budget_soc_ready and filters DateWithoutTime live models BEFORE .toServerObject()', () => {
		const SOC_BUDGET_ID = '22222222-2222-4222-8222-222222222222';
		(mockWindowRef.location as { href: string; pathname: string }).href =
			`https://app.ynab.com/${SOC_BUDGET_ID}/budget`;
		(mockWindowRef.location as { href: string; pathname: string }).pathname =
			`/${SOC_BUDGET_ID}/budget`;
		const now = new Date();
		const recentYear = now.getFullYear();
		const recentMonth = String(now.getMonth() + 1).padStart(2, '0');
		const recentIso = `${recentYear}-${recentMonth}-10T00:00:00.000Z`;

		const liveTxs: Record<string, unknown> = {};
		const oldSerializeSpy = vi.fn(() => ({
			id: 'tx-old',
			date: '2018-04-10',
			amount: -10000
		}));

		for (let i = 0; i < 1550; i++) {
			const id = `tx-hist-${i}`;
			liveTxs[id] = {
				entityId: id,
				date: { toISOString: () => '2018-04-10T00:00:00.000Z' },
				isTombstone: false,
				serverKnowledge: 80,
				toServerObject: oldSerializeSpy
			};
		}

		const editedHistSerializeSpy = vi.fn(() => ({
			id: 'tx-hist-edited',
			date: '2019-02-01',
			amount: -25000,
			server_knowledge: 140
		}));
		liveTxs['tx-hist-edited'] = {
			entityId: 'tx-hist-edited',
			date: { toISOString: () => '2019-02-01T00:00:00.000Z' },
			isTombstone: false,
			serverKnowledge: 140,
			toServerObject: editedHistSerializeSpy
		};

		const recentSerializeSpy = vi.fn((id: string) => ({
			id,
			date: `${recentYear}-${recentMonth}-10`,
			amount: -50000
		}));
		for (let i = 0; i < 3; i++) {
			const id = `tx-recent-${i}`;
			liveTxs[id] = {
				entityId: id,
				date: { toISOString: () => recentIso },
				isTombstone: false,
				serverKnowledge: 130,
				toServerObject: () => recentSerializeSpy(id)
			};
		}

		const ignoredSubSerializeSpy = vi.fn(() => ({
			id: 'sub-old',
			entities_transaction_id: 'tx-hist-0',
			amount: -5000
		}));
		const keptSubSerializeSpy = vi.fn(() => ({
			id: 'sub-recent',
			entities_transaction_id: 'tx-recent-0',
			amount: -20000
		}));
		const liveSubTxs: Record<string, unknown> = {
			'sub-old': {
				entityId: 'sub-old',
				entitiesTransactionId: 'tx-hist-0',
				isTombstone: false,
				serverKnowledge: 80,
				toServerObject: ignoredSubSerializeSpy
			},
			'sub-recent': {
				entityId: 'sub-recent',
				entitiesTransactionId: 'tx-recent-0',
				isTombstone: false,
				serverKnowledge: 130,
				toServerObject: keptSubSerializeSpy
			}
		};

		const mcbSocDict: Record<string, unknown> = {
			[`mcb/${recentYear}-${recentMonth}/cat-1`]: {
				id: `mcb/${recentYear}-${recentMonth}/cat-1`,
				budgeted: 100000
			},
			'mcb/2018-04/cat-1': {
				id: 'mcb/2018-04/cat-1',
				budgeted: 50000
			}
		};

		const collectionsMap: Record<string, unknown> = {
			monthlySubCategoryBudgetsCollection: {
				serverObjectCollection: { collectionById: { dictionaryObj: mcbSocDict } },
				collectionByEntityId: { dictionaryObj: {} }
			},
			masterCategoriesCollection: {
				serverObjectCollection: {
					collectionById: { dictionaryObj: { 'grp-1': { id: 'grp-1', name: 'Bills' } } }
				},
				collectionByEntityId: { dictionaryObj: {} }
			},
			subCategoriesCollection: {
				serverObjectCollection: {
					collectionById: {
						dictionaryObj: {
							'cat-1': { id: 'cat-1', name: 'Rent', entities_master_category_id: 'grp-1' }
						}
					}
				},
				collectionByEntityId: { dictionaryObj: {} }
			},
			transactionsCollection: {
				serverObjectCollection: { collectionById: { dictionaryObj: {} } },
				collectionByEntityId: { dictionaryObj: liveTxs }
			},
			subTransactionsCollection: {
				serverObjectCollection: { collectionById: { dictionaryObj: {} } },
				collectionByEntityId: { dictionaryObj: liveSubTxs }
			}
		};

		const mockEm = {
			budgetSourceCollections: { map: collectionsMap },
			budgetCalcCollections: { map: {} },
			_sharedLibInstance: {
				store: {
					_budgetKnowledge: {
						_deviceKnowledgeOfServer: 150,
						_currentDeviceKnowledge: 12
					}
				}
			}
		};

		mockEmberOwner = {
			lookup: (name: string) =>
				name === 'service:budget'
					? {
							budgetViewModel: {
								budgetVersionId: SOC_BUDGET_ID,
								getEntityManager: () => mockEm
							}
						}
					: null
		};

		dispatchToPageScript('FETCH_BUDGET', {
			budgetId: SOC_BUDGET_ID,
			backfillWatermark: {
				budgetId: SOC_BUDGET_ID,
				serverKnowledge: 100,
				txCount: 1550,
				subTxCount: 2,
				mcbCount: 2,
				localTxCount: 1550,
				localMcbCount: 2
			}
		});

		const phase1Responses = postedMessages.filter((m) => m.type === 'BUDGET_DATA_RESPONSE');
		expect(phase1Responses).toHaveLength(1);
		expect(phase1Responses[0]?.payload?.transactions).toEqual([]);
		expect(oldSerializeSpy).not.toHaveBeenCalled();

		vi.runAllTimers();

		expect(oldSerializeSpy).not.toHaveBeenCalled();
		expect(ignoredSubSerializeSpy).not.toHaveBeenCalled();
		expect(editedHistSerializeSpy).toHaveBeenCalledTimes(1);
		expect(recentSerializeSpy).toHaveBeenCalledTimes(3);
		expect(keptSubSerializeSpy).toHaveBeenCalledTimes(1);

		const allResponses = postedMessages.filter((m) => m.type === 'BUDGET_DATA_RESPONSE');
		const allSentTxIds = allResponses.flatMap((r) =>
			((r.payload?.transactions as Array<{ id: string }>) || []).map((t) => t.id)
		);
		expect(allSentTxIds.sort()).toEqual([
			'tx-hist-edited',
			'tx-recent-0',
			'tx-recent-1',
			'tx-recent-2'
		]);

		const allSentSubIds = allResponses.flatMap((r) =>
			((r.payload?.subtransactions as Array<{ id: string }>) || []).map((s) => s.id)
		);
		expect(allSentSubIds).toEqual(['sub-recent']);

		const finalResponse = allResponses[allResponses.length - 1];
		expect(finalResponse?.payload?.isBackfillChunk).toBeUndefined();
		expect(
			(finalResponse?.payload?.backfillWatermarkMeta as { txCount?: number } | undefined)?.txCount
		).toBe(1554);
	});

	it('C-05: enforces string type and max length bounds on note, month_note, create_category, rename_category, and rename_master_category', () => {
		const mockCat = { entityId: 'cat-1', name: 'Groceries', note: null as string | null };
		const mockGroup = { entityId: 'grp-1', name: 'Everyday' };
		const mockMb = { entityId: `mb/2026-12/${PAGE_BUDGET_ID}`, note: null as string | null };

		const mockEm = {
			budgetSourceCollections: { map: {} },
			budgetCalcCollections: { map: {} },
			performAsSingleChangeSet: (fn: () => void) => fn(),
			getSubCategoryById: (id: string) => (id === 'cat-1' ? mockCat : null),
			getMasterCategoryById: (id: string) => (id === 'grp-1' ? mockGroup : null),
			getMonthlyBudgetById: (id: string) => (id === mockMb.entityId ? mockMb : null),
			_sharedLibInstance: {
				store: {
					_budgetKnowledge: {
						_deviceKnowledgeOfServer: 200,
						_currentDeviceKnowledge: 15
					}
				}
			}
		};

		mockEmberOwner = {
			lookup: (name: string) =>
				name === 'service:budget'
					? {
							createCategory: (_grp: unknown, createdName: string) => ({
								entityId: 'cat-created-1',
								name: createdName
							}),
							budgetViewModel: {
								budgetVersionId: PAGE_BUDGET_ID,
								getEntityManager: () => mockEm
							}
						}
					: null
		};

		dispatchToPageScript('APPLY_NATIVE_BATCH_WRITE', {
			batchId: 'batch-validate-1',
			items: [
				{ type: 'note', categoryId: 'cat-1', note: { evil: true } },
				{ type: 'note', categoryId: 'cat-1', note: 'x'.repeat(50_001) },
				{ type: 'month_note', month: '2026-12-01', note: 'y'.repeat(50_001) },
				{ type: 'create_category', groupId: 'grp-1', name: '   ' },
				{ type: 'create_category', groupId: 'grp-1', name: 'n'.repeat(501) },
				{ type: 'rename_category', categoryId: 'cat-1', name: 12345 },
				{ type: 'rename_category', categoryId: 'cat-1', name: 'r'.repeat(501) },
				{ type: 'rename_master_category', categoryId: 'grp-1', name: '' },
				{ type: 'rename_master_category', categoryId: 'grp-1', name: 'g'.repeat(501) },
				{ type: 'note', categoryId: 'cat-1', note: 'Valid note' },
				{ type: 'rename_category', categoryId: 'cat-1', name: 'Fresh Groceries' },
				{ type: 'rename_master_category', categoryId: 'grp-1', name: 'Core Expenses' }
			]
		});

		const ackMsg = postedMessages.find((m) => m.type === 'APPLY_NATIVE_BATCH_WRITE_SUCCESS');
		expect(ackMsg).toBeDefined();
		const failedItems =
			(ackMsg?.payload?.failedItems as Array<{ index: number; error: string }>) || [];
		expect(failedItems.map((f) => f.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
		expect(mockCat.note).toBe('Valid note');
		expect(mockCat.name).toBe('Fresh Groceries');
		expect(mockGroup.name).toBe('Core Expenses');
	});
});
