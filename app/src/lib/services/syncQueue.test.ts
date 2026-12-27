import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category, MonthlyBudget, MonthlyMetadata, SyncQueueItem } from '../db';
import { roundToCent } from './targetAndAutoAssignEngine';

const mockState = vi.hoisted(() => ({
	activeBudgetId: 'budget-a',
	isBridgeReady: true,
	waitForBridgeReadyResult: true,
	allMonths: [] as string[],
	categories: new Map<string, Category>(),
	categoryGroups: new Map<
		string,
		{ group_id: string; budget_id?: string; name: string; hidden: boolean; deleted: boolean }
	>(),
	monthlyBudgets: [] as MonthlyBudget[],
	monthlyMetadata: [] as MonthlyMetadata[],
	syncQueue: [] as SyncQueueItem[],
	bulkPutCalls: [] as MonthlyBudget[][],
	bulkDeleteCalls: [] as [string, string][][],
	metaBulkPutCalls: [] as MonthlyMetadata[][],
	recentEditCalls: [] as Array<{ categoryId: string; month: string; budgeted: number; ts?: number }>
}));

vi.mock('../db', () => ({
	db: {
		transaction: async (_mode: string, _tables: unknown[], cb: () => Promise<void>) => cb(),
		category_groups: {
			get: vi.fn(async (id: string) => mockState.categoryGroups.get(id)),
			put: vi.fn(
				async (grp: {
					group_id: string;
					budget_id?: string;
					name: string;
					hidden: boolean;
					deleted: boolean;
				}) => {
					mockState.categoryGroups.set(grp.group_id, { ...grp });
				}
			)
		},
		categories: {
			get: vi.fn(async (id: string) => mockState.categories.get(id)),
			put: vi.fn(async (cat: Category) => {
				mockState.categories.set(cat.category_id, { ...cat });
			}),
			bulkPut: vi.fn(async (cats: Category[]) => {
				for (const c of cats) {
					mockState.categories.set(c.category_id, { ...c });
				}
			}),
			where: vi.fn(() => ({
				equals: vi.fn((groupId: string) => ({
					toArray: vi.fn(async () =>
						Array.from(mockState.categories.values()).filter((c) => c.group_id === groupId)
					)
				}))
			}))
		},
		monthly_budgets: {
			get: vi.fn(async (key: [string, string]) =>
				mockState.monthlyBudgets.find((b) => b.category_id === key[0] && b.month === key[1])
			),
			put: vi.fn(async (row: MonthlyBudget) => {
				const idx = mockState.monthlyBudgets.findIndex(
					(b) => b.category_id === row.category_id && b.month === row.month
				);
				if (idx >= 0) mockState.monthlyBudgets[idx] = { ...row };
				else mockState.monthlyBudgets.push({ ...row });
			}),
			where: vi.fn((index: string) => ({
				equals: vi.fn((val: string) => ({
					toArray: vi.fn(async () =>
						index === 'category_id'
							? mockState.monthlyBudgets.filter((b) => b.category_id === val)
							: []
					)
				})),
				between: vi.fn(
					(lower: unknown[], upper: unknown[], includeLower = true, includeUpper = true) => {
						const getMatches = () => {
							if (index === '[category_id+month]') {
								const catId = String(lower[0] ?? '');
								const minM = String(lower[1] ?? '');
								const maxM = String(upper[1] ?? '~');
								return mockState.monthlyBudgets.filter(
									(b) =>
										b.category_id === catId &&
										(includeLower ? b.month >= minM : b.month > minM) &&
										(includeUpper ? b.month <= maxM : b.month < maxM)
								);
							}
							if (index === '[budget_id+month]') {
								const bId = String(lower[0] ?? '');
								const minM = String(lower[1] ?? '');
								const maxM = String(upper[1] ?? '~');
								return mockState.monthlyBudgets.filter(
									(b) => b.budget_id === bId && b.month >= minM && b.month <= maxM
								);
							}
							return [];
						};
						return {
							toArray: vi.fn(async () => getMatches()),
							filter: vi.fn((pred: (b: MonthlyBudget) => boolean) => ({
								toArray: vi.fn(async () => getMatches().filter(pred)),
								last: vi.fn(async () => {
									const filtered = getMatches()
										.filter(pred)
										.sort((a, b) => a.month.localeCompare(b.month));
									return filtered[filtered.length - 1];
								})
							}))
						};
					}
				)
			})),
			bulkPut: vi.fn(async (rows: MonthlyBudget[]) => {
				mockState.bulkPutCalls.push(rows.map((r) => ({ ...r })));
			}),
			bulkDelete: vi.fn(async (keys: [string, string][]) => {
				mockState.bulkDeleteCalls.push(keys.map((k) => [k[0], k[1]]));
			})
		},
		monthly_metadata: {
			get: vi.fn(async (id: string) => mockState.monthlyMetadata.find((m) => m.id === id)),
			where: vi.fn((index: string) => ({
				equals: vi.fn((val: string) => ({
					toArray: vi.fn(async () =>
						index === 'budget_id'
							? mockState.monthlyMetadata.filter((m) => m.budget_id === val)
							: []
					)
				})),
				between: vi.fn((lower: unknown[], upper: unknown[]) => ({
					toArray: vi.fn(async () => {
						if (index === '[budget_id+month]') {
							const bId = String(lower[0] ?? '');
							const minM = String(lower[1] ?? '');
							const maxM = String(upper[1] ?? '~');
							return mockState.monthlyMetadata.filter(
								(m) => m.budget_id === bId && m.month >= minM && m.month <= maxM
							);
						}
						return [];
					})
				}))
			})),
			filter: vi.fn((pred: (m: MonthlyMetadata) => boolean) => ({
				toArray: vi.fn(async () => mockState.monthlyMetadata.filter(pred)),
				first: vi.fn(async () => mockState.monthlyMetadata.find(pred))
			})),
			toArray: vi.fn(async () => [...mockState.monthlyMetadata]),
			bulkPut: vi.fn(async (rows: MonthlyMetadata[]) => {
				mockState.metaBulkPutCalls.push(rows.map((r) => ({ ...r })));
				for (const row of rows) {
					const idx = mockState.monthlyMetadata.findIndex((m) => m.id === row.id);
					if (idx >= 0) mockState.monthlyMetadata[idx] = { ...row };
					else mockState.monthlyMetadata.push({ ...row });
				}
			})
		},
		sync_queue: {
			where: vi.fn((index: string) => ({
				equals: vi.fn((val: unknown) => ({
					toArray: vi.fn(async () => {
						if (index === '[category_id+month]' && Array.isArray(val)) {
							return mockState.syncQueue.filter(
								(i) => i.category_id === val[0] && i.month === val[1]
							);
						}
						if (index === 'status') {
							return mockState.syncQueue.filter((i) => i.status === val);
						}
						if (index === 'budget_id') {
							return mockState.syncQueue.filter((i) => i.budget_id === val);
						}
						return [...mockState.syncQueue];
					})
				})),
				anyOf: vi.fn((...vals: unknown[]) => ({
					toArray: vi.fn(async () => {
						if (index === 'status') {
							return mockState.syncQueue.filter((i) => vals.includes(i.status));
						}
						return [...mockState.syncQueue];
					})
				})),
				between: vi.fn((lower: unknown[], upper: unknown[]) => ({
					toArray: vi.fn(async () => {
						if (index === '[category_id+month]') {
							const catId = String(lower[0] ?? '');
							const minM = String(lower[1] ?? '');
							const maxM = String(upper[1] ?? '~');
							return mockState.syncQueue.filter(
								(i) => i.category_id === catId && i.month >= minM && i.month <= maxM
							);
						}
						return [];
					})
				}))
			})),
			filter: vi.fn((pred: (item: SyncQueueItem) => boolean) => ({
				toArray: vi.fn(async () => mockState.syncQueue.filter(pred))
			})),
			toArray: vi.fn(async () => [...mockState.syncQueue]),
			add: vi.fn(async (item: SyncQueueItem) => {
				mockState.syncQueue.push({ ...item, id: mockState.syncQueue.length + 1 });
			}),
			put: vi.fn(async (item: SyncQueueItem) => {
				const idx = mockState.syncQueue.findIndex((i) => i.id === item.id);
				if (idx >= 0) mockState.syncQueue[idx] = { ...item };
				else mockState.syncQueue.push({ ...item });
			}),
			bulkPut: vi.fn(async (items: SyncQueueItem[]) => {
				for (const item of items) {
					if (item.id !== undefined) {
						const idx = mockState.syncQueue.findIndex((i) => i.id === item.id);
						if (idx >= 0) {
							mockState.syncQueue[idx] = { ...item };
							continue;
						}
					}
					const nextId =
						mockState.syncQueue.reduce((max, row) => Math.max(max, row.id ?? 0), 0) + 1;
					mockState.syncQueue.push({ ...item, id: item.id ?? nextId });
				}
			}),
			bulkDelete: vi.fn(async (ids: number[]) => {
				const idSet = new Set(ids);
				mockState.syncQueue = mockState.syncQueue.filter(
					(i) => i.id === undefined || !idSet.has(i.id)
				);
			})
		}
	},
	isBudgetAssignmentItem: (item: SyncQueueItem) =>
		!item.operation_type || item.operation_type === 'budget'
}));

vi.mock('./budgetRepository.svelte', () => ({
	budgetRepository: {
		get allMonths() {
			return mockState.allMonths;
		},
		isEmberSyncMode: true,
		categories: [] as Category[],
		optimisticUpdate: vi.fn(),
		optimisticBulkUpdate: vi.fn(),
		optimisticUpdateTarget: vi.fn(),
		optimisticSnoozeUpdate: vi.fn(),
		optimisticUpdateCategoryNote: vi.fn(),
		optimisticRenameCategory: vi.fn(),
		optimisticHideCategory: vi.fn(),
		optimisticUnhideCategory: vi.fn(),
		optimisticDeleteCategory: vi.fn(),
		optimisticRenameCategoryGroup: vi.fn(),
		optimisticHideCategoryGroup: vi.fn(),
		optimisticUnhideCategoryGroup: vi.fn(),
		optimisticDeleteCategoryGroup: vi.fn(),
		setSyncQueue: vi.fn()
	},
	adjustOptimisticGoalUnderFunded: vi.fn(),
	computeCashOverspending: (balance: number, creditOutflows: number | null | undefined) => {
		if (balance >= -0.005) return 0;
		const creditAbs = Math.abs(creditOutflows ?? 0);
		return Math.max(0, roundToCent(Math.abs(balance) - creditAbs));
	}
}));

vi.mock('./emberSync.svelte', () => ({
	emberSync: {
		get activeBudgetId() {
			return mockState.activeBudgetId;
		},
		get isBridgeReady() {
			return mockState.isBridgeReady;
		},
		waitForBridgeReady: vi.fn(async () => mockState.waitForBridgeReadyResult),
		applyNativeBatchWrite: vi.fn(async () => {}),
		extractBudgetIdFromUrl: () => mockState.activeBudgetId,
		recordRecentEdit: vi.fn((categoryId: string, month: string, budgeted: number) => {
			mockState.recentEditCalls.push({ categoryId, month, budgeted });
		}),
		recordRecentEditIfNotStale: vi.fn(
			(categoryId: string, month: string, budgeted: number, ts: number) => {
				mockState.recentEditCalls.push({ categoryId, month, budgeted, ts });
				return true;
			}
		)
	}
}));

vi.mock('./ynabSync', () => ({
	ingestYnabBudget: vi.fn()
}));

const { syncManager } = await import('./syncQueue.svelte');

beforeEach(() => {
	mockState.activeBudgetId = 'budget-a';
	mockState.isBridgeReady = true;
	mockState.waitForBridgeReadyResult = true;
	mockState.allMonths = [];
	mockState.categories.clear();
	mockState.categoryGroups.clear();
	mockState.monthlyBudgets = [];
	mockState.monthlyMetadata = [];
	mockState.syncQueue = [];
	mockState.bulkPutCalls = [];
	mockState.bulkDeleteCalls = [];
	mockState.metaBulkPutCalls = [];
	mockState.recentEditCalls = [];
	// Keep worker offline during unit tests so updateTarget does not spin background worker loop
	syncManager._isOnline = false;
});

function sumCents(values: number[]): number {
	return values.reduce((acc, v) => acc + Math.round(v * 100), 0);
}

describe('syncManager.calculateRatioDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateRatioDistribution(100, [])).toEqual([]);
	});

	it('conserves exact cents across repeating-decimal splits', () => {
		const evenThirds = syncManager.calculateRatioDistribution(100, [10, 10, 10]);
		expect(evenThirds).toHaveLength(3);
		expect(sumCents(evenThirds)).toBe(10000);
		expect(evenThirds).toEqual([33.34, 33.33, 33.33]);

		const weighted = syncManager.calculateRatioDistribution(100, [10, 20, 30]);
		expect(sumCents(weighted)).toBe(10000);
		expect(weighted).toEqual([16.67, 33.33, 50]);

		const oneCent = syncManager.calculateRatioDistribution(0.01, [1, 2, 3]);
		expect(sumCents(oneCent)).toBe(1);
	});

	it('falls back to even distribution with exact cent conservation when all spendings are 0', () => {
		const result = syncManager.calculateRatioDistribution(100, [0, 0, 0]);
		expect(result).toEqual([33.34, 33.33, 33.33]);
		expect(sumCents(result)).toBe(10000);
	});

	it('handles single category and zero total', () => {
		expect(syncManager.calculateRatioDistribution(123.45, [50])).toEqual([123.45]);
		expect(syncManager.calculateRatioDistribution(0, [10, 20, 30])).toEqual([0, 0, 0]);
	});
});

describe('syncManager.calculateDrawdownDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateDrawdownDistribution([], [], 50)).toEqual([]);
	});

	it('draws down proportionally from positive balances and conserves exact cents', () => {
		const result = syncManager.calculateDrawdownDistribution([100, 100, 100], [100, 100, 100], 100);
		expect(sumCents(result)).toBe(20000);
		expect(result.every((v) => v >= 0)).toBe(true);
	});

	it('skips overspent (negative balance) categories when positive balances exist', () => {
		// Category 0 is overspent (-50), Categories 1 & 2 hold positive balances (50, 150)
		const result = syncManager.calculateDrawdownDistribution([100, 100, 200], [-50, 50, 150], 40);
		expect(result[0]).toBe(100);
		expect(result[1]).toBe(90);
		expect(result[2]).toBe(170);
		expect(sumCents(result)).toBe(36000);
	});

	it('falls back to oldAssignments when all balances are non-positive', () => {
		const result = syncManager.calculateDrawdownDistribution([100, 200], [-10, 0], 30);
		expect(result).toEqual([90, 180]);
		expect(sumCents(result)).toBe(27000);
	});

	it('handles zero reduction, single category, and zeroed inputs', () => {
		expect(syncManager.calculateDrawdownDistribution([75.25], [75.25], 25.25)).toEqual([50]);
		expect(syncManager.calculateDrawdownDistribution([40, 60], [40, 60], 0)).toEqual([40, 60]);
		expect(syncManager.calculateDrawdownDistribution([0, 0], [0, 0], 10)).toEqual([0, 0]);
	});
});

describe('syncManager.calculateEqualDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateEqualDistribution(100, [])).toEqual([]);
	});

	it('splits equally with exact cent conservation when unconstrained', () => {
		const result = syncManager.calculateEqualDistribution(100, [10, 10, 10]);
		expect(result).toEqual([33.34, 33.33, 33.33]);
		expect(sumCents(result)).toBe(10000);
	});

	it('respects high-spending floor constraints and distributes remainder equally', () => {
		const singleConstrained = syncManager.calculateEqualDistribution(100, [70, 10, 10]);
		expect(singleConstrained).toEqual([70, 15, 15]);
		expect(sumCents(singleConstrained)).toBe(10000);

		const multiConstrained = syncManager.calculateEqualDistribution(100, [50, 35, 5]);
		expect(multiConstrained).toEqual([50, 35, 15]);
		expect(sumCents(multiConstrained)).toBe(10000);

		const fractionalRemainder = syncManager.calculateEqualDistribution(100, [50, 5, 5, 5]);
		expect(fractionalRemainder[0]).toBe(50);
		expect(sumCents(fractionalRemainder)).toBe(10000);
		expect(fractionalRemainder.every((v, i) => v >= [50, 5, 5, 5][i])).toBe(true);
	});

	it('handles shortage (totalSpending > totalAmount) without producing negative assignments', () => {
		const uniformShortage = syncManager.calculateEqualDistribution(90, [40, 40, 40]);
		expect(uniformShortage).toEqual([30, 30, 30]);
		expect(sumCents(uniformShortage)).toBe(9000);

		const clamped = syncManager.calculateEqualDistribution(50, [100, 10]);
		expect(clamped[0]).toBe(70);
		expect(clamped[1]).toBe(0);
		expect(clamped.every((v) => v >= 0)).toBe(true);
	});

	it('handles single category and zero total', () => {
		expect(syncManager.calculateEqualDistribution(85.5, [20])).toEqual([85.5]);
		expect(syncManager.calculateEqualDistribution(0, [0, 0])).toEqual([0, 0]);
		expect(
			roundToCent(
				syncManager.calculateEqualDistribution(0.01, [0, 0, 0]).reduce((a, b) => a + b, 0)
			)
		).toBe(0.01);
	});
});

describe('syncManager multi-budget scoping', () => {
	it('getAverageSpending excludes monthly_budgets belonging to other budgets', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.monthlyBudgets = [
			{
				category_id: 'cat-shared',
				budget_id: 'budget-a',
				month: '2026-04-01',
				budgeted: 100,
				activity: -100,
				balance: 0
			},
			{
				category_id: 'cat-shared',
				budget_id: 'budget-a',
				month: '2026-05-01',
				budgeted: 200,
				activity: -200,
				balance: 0
			},
			{
				// Legacy row with no budget_id should still be included
				category_id: 'cat-shared',
				month: '2026-03-01',
				budgeted: 150,
				activity: -150,
				balance: 0
			},
			{
				// Different budget sharing the same category UUID (e.g. YNAB Fresh Start)
				category_id: 'cat-shared',
				budget_id: 'budget-b',
				month: '2026-04-01',
				budgeted: 9999,
				activity: -9999,
				balance: 0
			}
		];

		const avg = await syncManager.getAverageSpending('cat-shared', '2026-06-01');
		// Average of 100, 200, 150 = 150 (budget-b's -9999 must be ignored)
		expect(avg).toBe(150);
	});

	it('updateTarget clears cached goal_* fields only for active budget and legacy rows', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.categories.set('cat-shared', {
			category_id: 'cat-shared',
			budget_id: 'budget-a',
			name: 'Groceries',
			group_id: 'grp-1',
			hidden: false,
			deleted: false,
			goal_type: 'MF',
			goal_target: 300
		});

		const activeRow: MonthlyBudget = {
			category_id: 'cat-shared',
			budget_id: 'budget-a',
			month: '2026-06-01',
			budgeted: 300,
			activity: 0,
			balance: 300,
			goal_target: 300,
			goal_under_funded: 0,
			goal_percentage_complete: 100,
			goal_overall_left: 0,
			goal_overall_funded: 300
		};
		const legacyRow: MonthlyBudget = {
			category_id: 'cat-shared',
			month: '2026-05-01',
			budgeted: 300,
			activity: 0,
			balance: 300,
			goal_target: 300,
			goal_under_funded: 0,
			goal_percentage_complete: 100,
			goal_overall_left: 0,
			goal_overall_funded: 300
		};
		const otherBudgetRow: MonthlyBudget = {
			category_id: 'cat-shared',
			budget_id: 'budget-b',
			month: '2026-06-01',
			budgeted: 500,
			activity: 0,
			balance: 500,
			goal_target: 500,
			goal_under_funded: 50,
			goal_percentage_complete: 90,
			goal_overall_left: 50,
			goal_overall_funded: 450
		};
		mockState.monthlyBudgets = [activeRow, legacyRow, otherBudgetRow];

		await syncManager.updateTarget('cat-shared', 'MF', 450, null, null, 1, 1, null, 'Groceries');

		expect(mockState.bulkPutCalls).toHaveLength(1);
		const updatedRows = mockState.bulkPutCalls[0];
		expect(updatedRows).toHaveLength(2);
		expect(updatedRows.map((r) => r.budget_id)).toEqual(['budget-a', undefined]);
		for (const row of updatedRows) {
			expect(row.goal_target).toBeNull();
			expect(row.goal_under_funded).toBeNull();
			expect(row.goal_percentage_complete).toBeNull();
			expect(row.goal_overall_left).toBeNull();
			expect(row.goal_overall_funded).toBeNull();
		}
		// Other budget's row must remain untouched
		expect(otherBudgetRow.goal_target).toBe(500);
		expect(otherBudgetRow.goal_under_funded).toBe(50);
		expect(otherBudgetRow.goal_overall_funded).toBe(450);
	});
});

describe('syncManager.updateBudget cash overspending metadata propagation', () => {
	it('persists over_spent and prevents future RTA inflation when reducing an assigned value into cash overspending', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.allMonths = ['2026-11-01', '2026-12-01'];
		mockState.monthlyBudgets = [
			{
				category_id: 'cat-1',
				budget_id: 'budget-a',
				month: '2026-11-01',
				budgeted: 100,
				activity: -100,
				balance: 0,
				cash_outflows: -100,
				credit_outflows: 0
			}
		];
		mockState.monthlyMetadata = [
			{
				id: 'budget-a_2026-11-01',
				budget_id: 'budget-a',
				month: '2026-11-01',
				income: 500,
				budgeted: 100,
				to_be_budgeted: 400,
				available_to_budget: 400,
				over_spent: 0
			},
			{
				id: 'budget-a_2026-12-01',
				budget_id: 'budget-a',
				month: '2026-12-01',
				income: 0,
				budgeted: 0,
				to_be_budgeted: 400,
				available_to_budget: 400,
				over_spent: 0
			}
		];

		await syncManager.updateBudget('cat-1', '2026-11-01', 0, 'Groceries');

		const novMeta = mockState.monthlyMetadata.find((m) => m.month === '2026-11-01')!;
		const decMeta = mockState.monthlyMetadata.find((m) => m.month === '2026-12-01')!;
		expect(novMeta.budgeted).toBe(0);
		expect(novMeta.available_to_budget).toBe(500);
		expect(novMeta.over_spent).toBe(-100);
		expect(decMeta.available_to_budget).toBe(400);
		expect(decMeta.to_be_budgeted).toBe(400);
	});

	it('excludes and prunes legacy ghost future rows beyond maxMetaMonth so dirtyBudgets stays bounded', async () => {
		const { adjustMonthStr } = await import('../utils');
		const startMonth = '2026-12-01';
		const realMonths: string[] = [];
		for (let i = 0; i < 6; i++) {
			realMonths.push(adjustMonthStr(startMonth, i));
		}
		const ghostMonths: string[] = [];
		for (let i = 6; i < 106; i++) {
			ghostMonths.push(adjustMonthStr(startMonth, i));
		}

		mockState.activeBudgetId = 'budget-a';
		mockState.allMonths = [...realMonths, ...ghostMonths];
		mockState.monthlyMetadata = realMonths.map((m, idx) => ({
			id: `budget-a_${m}`,
			budget_id: 'budget-a',
			month: m,
			income: idx === 0 ? 1000 : 0,
			budgeted: idx === 0 ? 100 : 0,
			to_be_budgeted: 900,
			available_to_budget: 900,
			over_spent: 0
		}));
		mockState.monthlyBudgets = [
			...realMonths.map((m, idx) => ({
				category_id: 'cat-1',
				budget_id: 'budget-a',
				month: m,
				budgeted: idx === 0 ? 100 : 0,
				activity: 0,
				balance: 100,
				cash_outflows: 0,
				credit_outflows: 0
			})),
			...ghostMonths.map((m) => ({
				category_id: 'cat-1',
				budget_id: 'budget-a',
				month: m,
				budgeted: 0,
				activity: 0,
				balance: 100,
				goal_under_funded: null
			}))
		];

		await syncManager.updateBudget('cat-1', startMonth, 150, 'Groceries');

		expect(mockState.bulkDeleteCalls).toHaveLength(1);
		expect(mockState.bulkDeleteCalls[0]).toHaveLength(100);
		expect(mockState.bulkPutCalls).toHaveLength(1);
		expect(mockState.bulkPutCalls[0]).toHaveLength(6);
		expect(mockState.bulkPutCalls[0].map((r) => r.month)).toEqual(realMonths);
	});
});

describe('syncManager Fresh Start scoping, snooze rollover seeding, and startup bridge readiness', () => {
	it('seeds snoozeTarget across multi-month unmaterialized gaps while ignoring other budgets', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.monthlyBudgets = [
			{
				category_id: 'cat-vac',
				budget_id: 'budget-a',
				month: '2026-03-01',
				budgeted: 240,
				activity: -40,
				balance: 200
			},
			{
				// Colliding Fresh Start row in a later month belonging to budget-b must be ignored
				category_id: 'cat-vac',
				budget_id: 'budget-b',
				month: '2026-05-01',
				budgeted: 999,
				activity: 0,
				balance: 999
			}
		];

		await syncManager.snoozeTarget('cat-vac', '2026-06-01', true, 'Vacation');

		const snoozedRow = mockState.monthlyBudgets.find(
			(b) => b.category_id === 'cat-vac' && b.month === '2026-06-01'
		);
		expect(snoozedRow).toBeDefined();
		expect(snoozedRow?.budget_id).toBe('budget-a');
		expect(snoozedRow?.balance).toBe(200);
		expect(snoozedRow?.goal_snoozed_at).toBeTruthy();
	});

	it('prevents Fresh Start cross-budget Dexie mutations across all 10 direct .get() operations', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.categories.set('cat-shared', {
			category_id: 'cat-shared',
			budget_id: 'budget-b',
			group_id: 'grp-shared',
			name: 'Budget B Category',
			note: 'Budget B Note',
			hidden: false,
			deleted: false
		});
		mockState.categoryGroups.set('grp-shared', {
			group_id: 'grp-shared',
			budget_id: 'budget-b',
			name: 'Budget B Group',
			hidden: false,
			deleted: false
		});
		mockState.monthlyBudgets = [
			{
				category_id: 'cat-shared',
				budget_id: 'budget-b',
				month: '2026-06-01',
				budgeted: 500,
				activity: 0,
				balance: 500,
				goal_snoozed_at: null
			}
		];

		await syncManager.snoozeTarget('cat-shared', '2026-06-01', true, 'Shared');
		await syncManager.updateNote('cat-shared', 'Hacked Note', 'Shared');
		await syncManager.renameCategory('cat-shared', 'Hacked Name');
		await syncManager.hideCategory('cat-shared');
		await syncManager.unhideCategory('cat-shared');
		await syncManager.deleteCategory('cat-shared');
		await syncManager.renameCategoryGroup('grp-shared', 'Hacked Group');
		await syncManager.hideCategoryGroup('grp-shared');
		await syncManager.unhideCategoryGroup('grp-shared');
		await syncManager.deleteCategoryGroup('grp-shared');

		// Every budget-b Dexie record must remain 100% untouched
		const catB = mockState.categories.get('cat-shared')!;
		expect(catB.budget_id).toBe('budget-b');
		expect(catB.name).toBe('Budget B Category');
		expect(catB.note).toBe('Budget B Note');
		expect(catB.hidden).toBe(false);
		expect(catB.deleted).toBe(false);

		const grpB = mockState.categoryGroups.get('grp-shared')!;
		expect(grpB.budget_id).toBe('budget-b');
		expect(grpB.name).toBe('Budget B Group');
		expect(grpB.hidden).toBe(false);
		expect(grpB.deleted).toBe(false);

		const mbB = mockState.monthlyBudgets[0];
		expect(mbB.budget_id).toBe('budget-b');
		expect(mbB.balance).toBe(500);
		expect(mbB.goal_snoozed_at).toBeNull();
	});

	it('gates startSyncWorker on waitForBridgeReady and soft-retries boot-time retryable EntityManager errors without burning retries', async () => {
		const { emberSync } = await import('./emberSync.svelte');
		vi.mocked(emberSync.applyNativeBatchWrite).mockClear();
		vi.mocked(emberSync.waitForBridgeReady).mockClear();

		mockState.syncQueue = [
			{
				id: 1,
				budget_id: 'budget-a',
				category_id: 'cat-1',
				month: '2026-06-01',
				operation_type: 'budget',
				budgeted: 100,
				status: 'pending',
				timestamp: 1000
			}
		];

		// 1. Bridge not ready yet -> pauses cleanly without marking failed or dispatching batch
		mockState.isBridgeReady = false;
		mockState.waitForBridgeReadyResult = false;
		syncManager._isOnline = true;
		syncManager.startSyncWorker();
		await new Promise((r) => setTimeout(r, 15));
		expect(emberSync.waitForBridgeReady).toHaveBeenCalled();
		expect(emberSync.applyNativeBatchWrite).not.toHaveBeenCalled();
		expect(mockState.syncQueue[0].status).toBe('pending');
		syncManager.isOnline = false;

		// 2. Bridge ready, but Ember EntityManager not booted yet (retryable: true) -> soft-retries back to 'pending' without error status
		mockState.isBridgeReady = true;
		mockState.waitForBridgeReadyResult = true;
		vi.mocked(emberSync.applyNativeBatchWrite).mockImplementationOnce(async (payload) => {
			const batchId = (payload as { batchId?: string }).batchId!;
			syncManager.acknowledgeBatch(
				batchId,
				false,
				'EntityManager not found',
				undefined,
				undefined,
				true
			);
		});

		syncManager._isOnline = true;
		syncManager.startSyncWorker();
		await new Promise((r) => setTimeout(r, 15));
		expect(emberSync.applyNativeBatchWrite).toHaveBeenCalledTimes(1);
		expect(mockState.syncQueue[0].status).toBe('pending');
		expect(syncManager._status).toBe('idle');

		syncManager.isOnline = false;
	});

	it('atomically batches target + note updates into a single Dexie tx and single native batch write', async () => {
		const { emberSync } = await import('./emberSync.svelte');
		vi.mocked(emberSync.applyNativeBatchWrite).mockClear();

		mockState.activeBudgetId = 'budget-a';
		mockState.isBridgeReady = true;
		mockState.waitForBridgeReadyResult = true;
		mockState.categories.set('cat-capped', {
			category_id: 'cat-capped',
			budget_id: 'budget-a',
			group_id: 'grp-1',
			name: 'Auto Maintenance',
			note: null,
			goal_type: 'MF',
			goal_target: 100,
			hidden: false,
			deleted: false
		});

		const dispatchedPayloads: Array<{ batchId: string; items: Array<{ type: string }> }> = [];
		vi.mocked(emberSync.applyNativeBatchWrite).mockImplementationOnce(async (payload) => {
			const typed = payload as { batchId: string; items: Array<{ type: string }> };
			dispatchedPayloads.push(typed);
			syncManager.acknowledgeBatch(typed.batchId, true);
		});

		syncManager._isOnline = true;
		await syncManager.updateTargetAndNote({
			categoryId: 'cat-capped',
			categoryName: 'Auto Maintenance',
			note: {
				value:
					'--- YNAB Advanced Plan Settings ---\nCustom Target Type: CAPPED_MF\nCustom Target Cadence: monthly\nCustom Target Amount: 100.00\nCustom Target Cap: 500.00\n-----------------------------------'
			},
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
		});
		await new Promise((r) => setTimeout(r, 20));
		syncManager.isOnline = false;

		// Both category note and cleared target persisted locally in Dexie
		const updatedCat = mockState.categories.get('cat-capped')!;
		expect(updatedCat.goal_type).toBeNull();
		expect(updatedCat.goal_target).toBeNull();
		expect(updatedCat.note).toContain('Custom Target Type: CAPPED_MF');

		// Dispatched in ONE single applyNativeBatchWrite batch (one EntityManager ChangeSet / Undo step)
		expect(dispatchedPayloads).toHaveLength(1);
		const itemTypes = dispatchedPayloads[0].items.map((i) => i.type).sort();
		expect(itemTypes).toEqual(['note', 'target']);
	});

	it('batches >8 category budget updates using a single [budget_id+month] read and single sync_queue.bulkPut', async () => {
		const { db } = await import('../db');
		mockState.activeBudgetId = 'budget-a';
		mockState.allMonths = ['2026-10-01', '2026-11-01'];
		mockState.monthlyMetadata = [
			{
				id: 'budget-a_2026-11-01',
				budget_id: 'budget-a',
				month: '2026-11-01',
				income: 5000,
				budgeted: 0,
				to_be_budgeted: 5000,
				available_to_budget: 5000
			}
		];
		mockState.syncQueue = [
			{
				id: 1,
				budget_id: 'budget-a',
				category_id: 'cat-0',
				month: '2026-11-01',
				operation_type: 'budget',
				budgeted: 10,
				movement_amount: 10,
				status: 'pending',
				timestamp: 100
			}
		];

		const updates = Array.from({ length: 10 }, (_, i) => ({
			categoryId: `cat-${i}`,
			month: '2026-11-01',
			newBudgeted: (i + 1) * 25,
			categoryName: `Category ${i}`
		}));

		vi.mocked(db.monthly_budgets.where).mockClear();
		vi.mocked(db.sync_queue.bulkPut).mockClear();
		vi.mocked(db.sync_queue.where).mockClear();

		syncManager._isOnline = false;
		await syncManager.bulkUpdateBudgets(updates);

		// Used single [budget_id+month] range query instead of 10 per-category queries
		const budgetWhereIndexes = vi.mocked(db.monthly_budgets.where).mock.calls.map((c) => c[0]);
		expect(budgetWhereIndexes).toEqual(['[budget_id+month]']);

		// Preloaded & refreshed queue via budget_id index and committed all 10 updates in 1 bulkPut
		expect(vi.mocked(db.sync_queue.bulkPut)).toHaveBeenCalledTimes(1);
		expect(mockState.syncQueue).toHaveLength(10);
		const collapsedCat0 = mockState.syncQueue.find((q) => q.category_id === 'cat-0');
		expect(collapsedCat0?.budgeted).toBe(25);
		expect(collapsedCat0?.movement_amount).toBe(35);
	});

	it('does not resurrect deleted sync_queue items or re-arm recent edits when undo bumps queueEpoch mid-flight', async () => {
		const { emberSync } = await import('./emberSync.svelte');
		mockState.activeBudgetId = 'budget-a';
		mockState.syncQueue = [
			{
				id: 501,
				budget_id: 'budget-a',
				category_id: 'cat-undo-race',
				month: '2026-12-01',
				operation_type: 'budget',
				budgeted: 300,
				movement_amount: 100,
				status: 'pending',
				timestamp: 1000
			}
		];
		mockState.recentEditCalls = [];

		vi.mocked(emberSync.applyNativeBatchWrite).mockImplementationOnce(async (payload) => {
			const typed = payload as { batchId: string };
			// Simulate native UNDO_REDO_EXECUTED clearing db.sync_queue and bumping queueEpoch while batch is in flight
			mockState.syncQueue = [];
			syncManager.bumpQueueEpoch('budget-a');
			// In-flight batch subsequently fails (previously this resurrected item 501 back into db.sync_queue!)
			syncManager.acknowledgeBatch(typed.batchId, false, 'Simulated post-undo failure');
		});

		syncManager._isOnline = true;
		syncManager.startSyncWorker();
		await new Promise((r) => setTimeout(r, 30));
		syncManager.isOnline = false;

		expect(mockState.syncQueue).toHaveLength(0);
		expect(mockState.recentEditCalls).toHaveLength(0);
	});

	it('redistributeAllActiveGroupBudgets skips inherited active months with amount=null instead of wiping to $0', async () => {
		mockState.activeBudgetId = 'budget-a';
		mockState.categoryGroups.set('grp-inherit', {
			group_id: 'grp-inherit',
			budget_id: 'budget-a',
			name: 'Utilities',
			hidden: false,
			deleted: false
		});
		const { formatCategoryNote } = await import('../utils');
		const note = formatCategoryNote('', {
			events: [{ type: 'active', month: '2026-10', amount: 500 }]
		});
		mockState.categories.set('cat-u1', {
			category_id: 'cat-u1',
			budget_id: 'budget-a',
			group_id: 'grp-inherit',
			name: 'Electric',
			hidden: false,
			deleted: false,
			note
		});
		mockState.categories.set('cat-u2', {
			category_id: 'cat-u2',
			budget_id: 'budget-a',
			group_id: 'grp-inherit',
			name: 'Water',
			hidden: false,
			deleted: false,
			note
		});
		mockState.monthlyBudgets = [
			{
				category_id: 'cat-u1',
				budget_id: 'budget-a',
				month: '2026-10-01',
				budgeted: 300,
				activity: -300,
				balance: 0
			},
			{
				category_id: 'cat-u2',
				budget_id: 'budget-a',
				month: '2026-10-01',
				budgeted: 200,
				activity: -200,
				balance: 0
			},
			{
				category_id: 'cat-u1',
				budget_id: 'budget-a',
				month: '2026-11-01',
				budgeted: 310,
				activity: 0,
				balance: 310
			},
			{
				category_id: 'cat-u2',
				budget_id: 'budget-a',
				month: '2026-11-01',
				budgeted: 210,
				activity: 0,
				balance: 210
			}
		];
		mockState.syncQueue = [];
		syncManager._isOnline = false;

		const { db } = await import('../db');
		const origCatWhere = vi.mocked(db.categories.where).getMockImplementation();
		const origGroupWhere = (db.category_groups as { where?: unknown }).where;
		vi.mocked(db.categories.where).mockImplementation(((index: unknown) => ({
			equals: vi.fn((val: string) => ({
				toArray: vi.fn(async () =>
					index === 'budget_id'
						? Array.from(mockState.categories.values()).filter((c) => c.budget_id === val)
						: Array.from(mockState.categories.values()).filter((c) => c.group_id === val)
				)
			}))
		})) as unknown as typeof db.categories.where);
		(db.category_groups as { where?: unknown }).where = vi.fn(() => ({
			equals: vi.fn((val: string) => ({
				toArray: vi.fn(async () =>
					Array.from(mockState.categoryGroups.values()).filter((g) => g.budget_id === val)
				)
			}))
		}));

		try {
			await syncManager.redistributeAllActiveGroupBudgets();
			// Inherited month 2026-11-01 (amount: null) MUST NOT be wiped to $0!
			expect(mockState.syncQueue.filter((q) => q.month === '2026-11-01')).toHaveLength(0);
		} finally {
			if (origCatWhere) vi.mocked(db.categories.where).mockImplementation(origCatWhere);
			(db.category_groups as { where?: unknown }).where = origGroupWhere;
		}
	});
});
