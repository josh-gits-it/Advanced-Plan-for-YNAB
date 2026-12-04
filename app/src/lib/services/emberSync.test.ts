import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category, CategoryGroup, MonthlyBudget, MonthlyMetadata, SyncQueueItem } from '../db';

const mockState = vi.hoisted(() => ({
	categoryGroups: new Map<string, CategoryGroup>(),
	categories: new Map<string, Category>(),
	monthlyBudgets: new Map<string, MonthlyBudget>(),
	monthlyMetadata: new Map<string, MonthlyMetadata>(),
	syncQueue: [] as SyncQueueItem[],
	repoSyncQueue: [] as SyncQueueItem[],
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
			transaction: async (_mode: string, _tables: unknown[], cb: () => Promise<void>) => cb(),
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
				toArray: vi.fn(async () => [...mockState.syncQueue]),
				bulkDelete: vi.fn(async () => {})
			},
			transactions: { ...makeTable('transactions'), bulkGet: vi.fn(async () => []) },
			subtransactions: { ...makeTable('subtransactions'), bulkGet: vi.fn(async () => []) },
			scheduled_transactions: {
				...makeTable('scheduled_transactions'),
				bulkGet: vi.fn(async () => [])
			},
			scheduled_subtransactions: {
				...makeTable('scheduled_subtransactions'),
				bulkGet: vi.fn(async () => [])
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
		allMonths: ['2026-11-01', '2026-12-01'],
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
		mockState.syncQueue = [];
		mockState.repoSyncQueue = [];
		mockState.events = [];
		mgr = new EmberSyncManager();
		(mgr as unknown as { _activeBudgetId: string })._activeBudgetId = 'budget-1';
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

	it('ingests default template category groups with internal_name (__Bills__, __Needs__, __Wants__) while skipping system groups', async () => {
		await (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData({
			budgetVersionId: 'budget-1',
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
			budgetVersionId: 'budget-1',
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
		mgr.recordRecentEdit('cat-1', '2026-12-01', 250, 'budget-1', 5000);
		mockState.monthlyBudgets.set('cat-1_2026-12-01', {
			category_id: 'cat-1',
			budget_id: 'budget-1',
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
			budget_id: 'budget-1',
			income: 5000,
			to_be_budgeted: 1200,
			available_to_budget: 1200,
			note: null
		});
		(
			mgr as unknown as { maxDeviceKnowledgeByBudget: Map<string, number> }
		).maxDeviceKnowledgeByBudget.set('budget-1', 100);

		const ingest = (
			mgr as unknown as { ingestCatalogData: (p: unknown) => Promise<void> }
		).ingestCatalogData.bind(mgr);

		// 1. Stale deviceKnowledge delta -> sync.shield_stale_dk
		await ingest({
			budgetVersionId: 'budget-1',
			syncType: 'delta',
			source: 'xhr_intercept',
			deviceKnowledge: 90,
			mcbs: [{ id: 'mcb/2026-12/cat-1', budgeted: 100000 }]
		});

		// 2. Newer XHR delta with stale mcb + partial metadata for another category -> recent_edit + rta_preserved
		mgr.recordRecentEdit('cat-other', '2026-11-01', 75, 'budget-1', 6000);
		await ingest({
			budgetVersionId: 'budget-1',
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
		mgr.recordRecentEdit('cat-1', '2026-12-01', 100, 'budget-1', 1000);
		mgr.recordRecentEdit('cat-pending', '2026-12-01', 200, 'budget-1', 1000);
		mockState.repoSyncQueue = [
			{
				budget_id: 'budget-1',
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
				budgetId: 'budget-1',
				deviceKnowledge: 42,
				keys: ['mcb/2026-12/cat-1', 'mcb/2026-12/cat-pending']
			}
		});

		expect(mgr.getRecentEdit('cat-1', '2026-12-01', 'budget-1')).toBeNull();
		expect(mgr.getRecentEdit('cat-pending', '2026-12-01', 'budget-1')).toBe(200);
		expect(
			(
				mgr as unknown as { maxDeviceKnowledgeByBudget: Map<string, number> }
			).maxDeviceKnowledgeByBudget.get('budget-1')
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
			budgetVersionId: 'budget-1',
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
			budgetVersionId: 'budget-1',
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
			budgetVersionId: 'budget-1',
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
				budgetVersionId: 'budget-1',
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

			const excluded = mgr.getExcludedSystemCategoryIds('budget-1');
			expect(excluded.has('c-inc')).toBe(true);
			expect(excluded.has('c-hid')).toBe(true);
			expect(excluded.has('c-rent')).toBe(false);

			dispatched.length = 0;
			await ingest({
				budgetVersionId: 'budget-1',
				syncType: 'delta',
				source: 'native_write_ack',
				mcbs: [{ id: 'mcb/2026-12/c-rent', budgeted: 250000 }],
				mcbcs: [
					{ id: 'mcbc/2026-12/c-rent', balance: 250000, cash_outflows: 0, credit_outflows: 0 }
				]
			});

			expect(dispatched).toHaveLength(1);
			expect(dispatched[0].detail?.delta?.budgetId).toBe('budget-1');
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
});
