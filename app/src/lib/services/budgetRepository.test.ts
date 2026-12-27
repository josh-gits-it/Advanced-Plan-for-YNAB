import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category, CategoryGroup, MonthlyBudget, MonthlyMetadata, SyncQueueItem } from '../db';

const mockMonthlyBudgetsToArray = vi.fn<() => Promise<MonthlyBudget[]>>(async () => []);
const mockMonthlyBudgetsBulkDelete = vi.fn<(keys: [string, string][]) => Promise<void>>(
	async () => {}
);
const mockMonthlyBudgetsEquals = vi.fn(() => ({ toArray: mockMonthlyBudgetsToArray }));
const mockMonthlyBudgetsBetween = vi.fn(() => ({ toArray: mockMonthlyBudgetsToArray }));
const mockMonthlyBudgetsWhere = vi.fn(() => ({
	equals: mockMonthlyBudgetsEquals,
	between: mockMonthlyBudgetsBetween
}));

const mockMetadataBetweenToArray = vi.fn<() => Promise<MonthlyMetadata[]>>(async () => []);
const mockSubtxEquals = vi.fn((budgetId: string) => ({
	toArray: vi.fn(async () =>
		mockRepoTables.subtxRows.filter((st) => !st.budget_id || st.budget_id === budgetId)
	)
}));
const mockSubtxAnyOf = vi.fn((ids: string[]) => ({
	toArray: vi.fn(async () =>
		mockRepoTables.subtxRows.filter((st) => ids.includes(st.transaction_id))
	)
}));
const mockSubtxWhere = vi.fn(() => ({
	equals: mockSubtxEquals,
	anyOf: mockSubtxAnyOf
}));
const mockRepoTables = vi.hoisted(() => ({
	categories: [] as Category[],
	groups: [] as CategoryGroup[],
	queue: [] as SyncQueueItem[],
	excludedIds: new Set<string>(),
	hasExcludedIds: true,
	recentEdits: [] as Array<{ categoryId: string; month: string; budgeted: number }>,
	txRows: [] as Array<{
		id: string;
		budget_id: string;
		category_id: string;
		date: string;
		amount: number;
		payee: string;
		memo: string;
		deleted: boolean;
	}>,
	subtxRows: [] as Array<{
		id: string;
		budget_id: string;
		transaction_id: string;
		category_id: string;
		amount: number;
		memo: string;
		deleted: boolean;
	}>,
	schedTxRows: [] as Array<{
		id: string;
		budget_id: string;
		category_id: string;
		date: string;
		amount: number;
		payee: string;
		memo: string;
		account_id: string;
		frequency: string;
		upcoming_instances?: string[];
		deleted: boolean;
	}>,
	schedSubtxRows: [] as Array<{
		id: string;
		budget_id: string;
		transaction_id: string;
		category_id: string;
		amount: number;
		memo: string;
		deleted: boolean;
	}>
}));

const mockEmberSync = {
	activeBudgetId: 'budget-A',
	isInitialBackfillComplete: true,
	initPromise: null as Promise<void> | null,
	extractBudgetIdFromUrl: vi.fn(() => 'budget-A'),
	getActiveRecentEdits: vi.fn(() => mockRepoTables.recentEdits),
	getExcludedSystemCategoryIds: vi.fn(() => mockRepoTables.excludedIds),
	hasExcludedSystemCategoryIds: vi.fn(() => mockRepoTables.hasExcludedIds),
	getSplitCategoryId: vi.fn<() => string | null>(() => null),
	markCategoryTombstoned: vi.fn(),
	accountMeta: {} as Record<string, { onBudget: boolean }>
};

vi.mock('$app/environment', () => ({
	browser: false
}));

vi.mock('../db', () => ({
	db: {
		transaction: async (_mode: string, _tables: unknown[], cb: () => Promise<unknown>) => cb(),
		categories: {
			where: vi.fn(() => ({
				equals: vi.fn(() => ({ toArray: vi.fn(async () => [...mockRepoTables.categories]) }))
			}))
		},
		category_groups: {
			where: vi.fn(() => ({
				equals: vi.fn(() => ({ toArray: vi.fn(async () => [...mockRepoTables.groups]) }))
			}))
		},
		monthly_budgets: {
			where: mockMonthlyBudgetsWhere,
			bulkDelete: mockMonthlyBudgetsBulkDelete
		},
		monthly_metadata: {
			where: vi.fn(() => ({
				between: vi.fn(() => ({ toArray: mockMetadataBetweenToArray }))
			}))
		},
		sync_queue: {
			where: vi.fn((index: string) => ({
				equals: vi.fn((val: string) => ({
					toArray: vi.fn(async () =>
						index === 'budget_id'
							? mockRepoTables.queue.filter((q) => !q.budget_id || q.budget_id === val)
							: [...mockRepoTables.queue]
					)
				}))
			})),
			toArray: vi.fn(async () => [...mockRepoTables.queue])
		},
		transactions: {
			where: vi.fn(() => ({
				between: vi.fn(() => ({ toArray: vi.fn(async () => [...mockRepoTables.txRows]) }))
			})),
			bulkGet: vi.fn(async () => [])
		},
		subtransactions: {
			where: mockSubtxWhere
		},
		scheduled_transactions: {
			where: vi.fn(() => ({
				equals: vi.fn(() => ({ toArray: vi.fn(async () => [...mockRepoTables.schedTxRows]) }))
			}))
		},
		scheduled_subtransactions: {
			where: vi.fn(() => ({
				equals: vi.fn(() => ({ toArray: vi.fn(async () => [...mockRepoTables.schedSubtxRows]) }))
			}))
		}
	},
	isBudgetAssignmentItem: (item: SyncQueueItem) =>
		!item.operation_type || item.operation_type === 'budget'
}));

vi.mock('./emberSync.svelte', () => ({
	emberSync: mockEmberSync
}));

vi.mock('./settingsService.svelte', () => ({
	settingsService: {
		scheduledProjectionMonths: 6
	}
}));

const {
	advanceOccurrenceToDate,
	budgetRepository,
	generateScheduledOccurrences,
	getNextOccurrence,
	synthesizeFutureRolloverBudgets
} = await import('./budgetRepository.svelte');

describe('synthesizeFutureRolloverBudgets', () => {
	const allMonths = [
		'2026-04-01',
		'2026-05-01',
		'2026-06-01',
		'2026-07-01',
		'2026-08-01',
		'2026-09-01',
		'2026-10-01',
		'2026-11-01',
		'2026-12-01'
	];

	it('carries forward positive balances and clamps negative balances to 0 across future months', () => {
		const existing: MonthlyBudget[] = [
			{
				category_id: 'cat-pos',
				budget_id: 'budget-A',
				month: '2026-06-01',
				budgeted: 100,
				activity: -40,
				balance: 60
			},
			{
				category_id: 'cat-neg',
				budget_id: 'budget-A',
				month: '2026-06-01',
				budgeted: 0,
				activity: -40,
				balance: -40
			}
		];

		const synthesized = synthesizeFutureRolloverBudgets(
			existing,
			allMonths,
			'2026-05-01',
			'budget-A',
			['cat-pos', 'cat-neg']
		);

		const posFuture = synthesized.filter((b) => b.category_id === 'cat-pos');
		expect(posFuture.map((b) => b.month)).toEqual([
			'2026-07-01',
			'2026-08-01',
			'2026-09-01',
			'2026-10-01',
			'2026-11-01',
			'2026-12-01'
		]);
		expect(posFuture.every((b) => b.balance === 60 && b.budgeted === 0 && b.activity === 0)).toBe(
			true
		);
		expect(posFuture.every((b) => b.budget_id === 'budget-A' && b._syntheticFutureRollover)).toBe(
			true
		);

		const negFuture = synthesized.filter((b) => b.category_id === 'cat-neg');
		expect(negFuture).toHaveLength(6);
		expect(negFuture.every((b) => b.balance === 0)).toBe(true);
	});

	it('seeds from pre-window balance when currentMonthStr is unmaterialized and preserves intermediate real rows', () => {
		const existing: MonthlyBudget[] = [
			{
				category_id: 'cat-1',
				budget_id: 'budget-A',
				month: '2026-04-01',
				budgeted: 80,
				activity: 0,
				balance: 80
			},
			// Gap in 2026-05-01 and 2026-06-01, then real budgeted row in 2026-07-01
			{
				category_id: 'cat-1',
				budget_id: 'budget-A',
				month: '2026-07-01',
				budgeted: 50,
				activity: 0,
				balance: 130
			}
		];

		const synthesized = synthesizeFutureRolloverBudgets(
			existing,
			allMonths,
			'2026-05-01',
			'budget-A',
			['cat-1']
		);

		const byMonth = new Map(synthesized.map((b) => [b.month, b.balance]));
		expect(byMonth.get('2026-05-01')).toBe(80);
		expect(byMonth.get('2026-06-01')).toBe(80);
		expect(byMonth.has('2026-07-01')).toBe(false); // real row preserved, not duplicated
		expect(byMonth.get('2026-08-01')).toBe(130);
		expect(byMonth.get('2026-12-01')).toBe(130);
	});

	it('skips categories excluded from activeCategoryIds (e.g. deleted categories)', () => {
		const existing: MonthlyBudget[] = [
			{
				category_id: 'cat-deleted',
				budget_id: 'budget-A',
				month: '2026-05-01',
				budgeted: 50,
				activity: 0,
				balance: 50
			}
		];

		expect(
			synthesizeFutureRolloverBudgets(existing, allMonths, '2026-05-01', 'budget-A', ['cat-active'])
		).toEqual([]);
		expect(synthesizeFutureRolloverBudgets([], allMonths, '2026-05-01', 'budget-A')).toEqual([]);
	});
});

describe('scheduled transaction advancement and occurrence synthesis', () => {
	it('advances fixed-day recurrences >500 days old in O(1) to the exact first occurrence >= targetDate', () => {
		// >1,500 days old Daily template
		expect(advanceOccurrenceToDate('2022-01-01', 'Daily', '2026-05-15')).toBe('2026-05-15');

		// Weekly: 2020-01-01 is Wednesday; first Wednesday on/after 2026-05-15 (Friday) is 2026-05-20
		expect(advanceOccurrenceToDate('2020-01-01', 'Weekly', '2026-05-15')).toBe('2026-05-20');

		// Exact multiple hits target date directly
		expect(advanceOccurrenceToDate('2020-01-01', 'Weekly', '2026-05-20')).toBe('2026-05-20');

		// EveryOtherWeek (14d) & EveryFourWeeks (28d): 2024 is a leap year (865 days from 2024-01-01 to 2026-05-15)
		// 62 * 14 = 31 * 28 = 868 days -> 2026-05-18; shifted by 14 days (2024-01-15) -> 2026-06-01
		expect(advanceOccurrenceToDate('2024-01-01', 'EveryOtherWeek', '2026-05-15')).toBe(
			'2026-05-18'
		);
		expect(advanceOccurrenceToDate('2024-01-01', 'EveryFourWeeks', '2026-05-15')).toBe(
			'2026-05-18'
		);
		expect(advanceOccurrenceToDate('2024-01-15', 'EveryFourWeeks', '2026-05-15')).toBe(
			'2026-06-01'
		);
	});

	it('generates full Daily schedules across 6-month and 12-month horizons without truncating at 100 days', () => {
		// 6 months: May 1 .. Oct 31, 2026 = 31 + 30 + 31 + 31 + 30 + 31 = 184 days
		const sixMonthDaily = generateScheduledOccurrences(
			'2022-01-01',
			'Daily',
			'2026-05-01',
			'2026-05-01',
			'2026-10-31'
		);
		expect(sixMonthDaily).toHaveLength(184);
		expect(sixMonthDaily[0]).toBe('2026-05-01');
		expect(sixMonthDaily[sixMonthDaily.length - 1]).toBe('2026-10-31');

		// 12 months: Jan 1 .. Dec 31, 2026 = 365 days
		const yearDaily = generateScheduledOccurrences(
			'2020-06-15',
			'Daily',
			'2026-01-01',
			'2026-01-01',
			'2026-12-31'
		);
		expect(yearDaily).toHaveLength(365);
		expect(yearDaily[0]).toBe('2026-01-01');
		expect(yearDaily[yearDaily.length - 1]).toBe('2026-12-31');
	});

	it('advances calendar-month recurrences across multi-year spans while clamping end-of-month anchor days', () => {
		expect(getNextOccurrence('2026-01-31', 'Monthly', '2026-01-31')).toBe('2026-02-28');
		expect(getNextOccurrence('2026-02-28', 'Monthly', '2026-01-31')).toBe('2026-03-31');

		const monthlyFrom2015 = generateScheduledOccurrences(
			'2015-01-31',
			'Monthly',
			'2026-01-15',
			'2026-01-01',
			'2026-04-30'
		);
		expect(monthlyFrom2015).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
	});

	it('handles single-instance (Once / Never) schedules without advancing past their date', () => {
		expect(
			generateScheduledOccurrences('2026-05-10', 'Once', '2026-05-15', '2026-05-01', '2026-08-31')
		).toEqual(['2026-05-10']);

		expect(
			generateScheduledOccurrences('2026-04-10', 'Never', '2026-05-15', '2026-05-01', '2026-08-31')
		).toEqual([]);
	});
});

describe('budgetRepository.optimisticSnoozeUpdate and ensureMonthLoaded', () => {
	beforeEach(() => {
		budgetRepository.clearInMemoryState();
		mockEmberSync.activeBudgetId = 'budget-A';
		mockEmberSync.extractBudgetIdFromUrl.mockReturnValue('budget-A');
		mockMonthlyBudgetsToArray.mockReset();
		mockMonthlyBudgetsEquals.mockClear();
		mockMonthlyBudgetsWhere.mockClear();
	});

	it('immutably updates existing rows and sets budget_id on newly created snooze rows', () => {
		const originalRow: MonthlyBudget = {
			category_id: 'cat-1',
			budget_id: 'budget-A',
			month: '2026-05-01',
			budgeted: 100,
			activity: 0,
			balance: 100,
			goal_snoozed_at: null
		};
		budgetRepository._monthlyBudgets = [originalRow];
		const previousArrayRef = budgetRepository.monthlyBudgets;

		budgetRepository.optimisticSnoozeUpdate('cat-1', '2026-05-01', true);

		expect(budgetRepository.monthlyBudgets).not.toBe(previousArrayRef);
		expect(originalRow.goal_snoozed_at).toBeNull();
		expect(budgetRepository.monthlyBudgets[0]).not.toBe(originalRow);
		expect(budgetRepository.monthlyBudgets[0].goal_snoozed_at).toBeTruthy();

		// Creating a new row for a category/month not yet in memory attaches activeBudgetId
		budgetRepository.optimisticSnoozeUpdate('cat-2', '2024-01-01', true);
		const created = budgetRepository.monthlyBudgets.find(
			(b) => b.category_id === 'cat-2' && b.month === '2024-01-01'
		);
		expect(created).toBeDefined();
		expect(created?.budget_id).toBe('budget-A');
		expect(created?.goal_snoozed_at).toBeTruthy();

		// Unsnoozing clears goal_snoozed_at immutably
		const beforeUnsnooze = budgetRepository.monthlyBudgets[0];
		budgetRepository.optimisticSnoozeUpdate('cat-1', '2026-05-01', false);
		expect(beforeUnsnooze.goal_snoozed_at).toBeTruthy();
		expect(budgetRepository.monthlyBudgets[0].goal_snoozed_at).toBeNull();
	});

	it('loads a historical month even when one optimistic row already exists, then caches completion', async () => {
		// Seed a single optimistic snooze row in an unloaded historical month
		budgetRepository.optimisticSnoozeUpdate('cat-1', '2023-02-01', true);

		mockMonthlyBudgetsToArray.mockResolvedValueOnce([
			{
				category_id: 'cat-1',
				budget_id: 'budget-A',
				month: '2023-02-01',
				budgeted: 200,
				activity: -50,
				balance: 150
			},
			{
				category_id: 'cat-2',
				budget_id: 'budget-A',
				month: '2023-02-01',
				budgeted: 75,
				activity: -25,
				balance: 50
			}
		]);

		await budgetRepository.ensureMonthLoaded('2023-02-01');

		expect(mockMonthlyBudgetsEquals).toHaveBeenCalledTimes(1);
		expect(mockMonthlyBudgetsEquals).toHaveBeenCalledWith(['budget-A', '2023-02-01']);
		expect(
			budgetRepository.monthlyBudgets.some(
				(b) => b.category_id === 'cat-2' && b.month === '2023-02-01'
			)
		).toBe(true);

		// Second call for the same loaded historical month should be a no-op
		await budgetRepository.ensureMonthLoaded('2023-02-01');
		expect(mockMonthlyBudgetsEquals).toHaveBeenCalledTimes(1);

		// Empty historical month is also remembered after first DB check
		mockMonthlyBudgetsToArray.mockResolvedValueOnce([]);
		await budgetRepository.ensureMonthLoaded('2022-01-01');
		await budgetRepository.ensureMonthLoaded('2022-01-01');
		expect(mockMonthlyBudgetsEquals).toHaveBeenCalledTimes(2);

		// clearInMemoryState resets loaded historical month tracking
		budgetRepository.clearInMemoryState();
		mockMonthlyBudgetsToArray.mockResolvedValueOnce([]);
		await budgetRepository.ensureMonthLoaded('2023-02-01');
		expect(mockMonthlyBudgetsEquals).toHaveBeenCalledTimes(3);
	});
});

describe('budgetRepository.optimisticUpdate overspending & immutability', () => {
	beforeEach(() => {
		budgetRepository.clearInMemoryState();
		mockEmberSync.activeBudgetId = 'budget-A';
	});

	it('updates meta.over_spent and prevents future RTA inflation on cash overspending, while credit overspending increases future RTA', () => {
		const untouchedRow: MonthlyBudget = {
			category_id: 'cat-other',
			budget_id: 'budget-A',
			month: '2026-11-01',
			budgeted: 50,
			activity: 0,
			balance: 50
		};
		const cashRowNov: MonthlyBudget = {
			category_id: 'cat-cash',
			budget_id: 'budget-A',
			month: '2026-11-01',
			budgeted: 100,
			activity: -100,
			balance: 0,
			cash_outflows: -100,
			credit_outflows: 0
		};
		const creditRowNov: MonthlyBudget = {
			category_id: 'cat-credit',
			budget_id: 'budget-A',
			month: '2026-11-01',
			budgeted: 100,
			activity: -100,
			balance: 0,
			cash_outflows: 0,
			credit_outflows: -100
		};

		budgetRepository._allMonths = ['2026-11-01', '2026-12-01'];
		budgetRepository._monthlyBudgets = [untouchedRow, cashRowNov, creditRowNov];
		budgetRepository._monthlyMetadataList = [
			{
				id: 'budget-A_2026-11-01',
				budget_id: 'budget-A',
				month: '2026-11-01',
				income: 700,
				budgeted: 250,
				to_be_budgeted: 500,
				available_to_budget: 500,
				over_spent: 0
			},
			{
				id: 'budget-A_2026-12-01',
				budget_id: 'budget-A',
				month: '2026-12-01',
				income: 0,
				budgeted: 0,
				to_be_budgeted: 500,
				available_to_budget: 500,
				over_spent: 0
			}
		];

		// Reduce cash-spent category from 100 -> 0: creates $100 cash overspending in Nov
		budgetRepository.optimisticUpdate('cat-cash', '2026-11-01', 0);

		const novMetaAfterCash = budgetRepository.monthlyMetadataList.find(
			(m) => m.month === '2026-11-01'
		)!;
		const decMetaAfterCash = budgetRepository.monthlyMetadataList.find(
			(m) => m.month === '2026-12-01'
		)!;
		expect(novMetaAfterCash.available_to_budget).toBe(600);
		expect(novMetaAfterCash.over_spent).toBe(-100);
		// Dec RTA must remain 500 because cash overspending in Nov offsets the freed $100
		expect(decMetaAfterCash.available_to_budget).toBe(500);
		expect(decMetaAfterCash.to_be_budgeted).toBe(500);
		// Untouched category row keeps exact object reference identity
		expect(budgetRepository.monthlyBudgets[0]).toBe(untouchedRow);
		expect(budgetRepository.monthlyBudgets[1]).not.toBe(cashRowNov);

		// Reduce credit-spent category from 100 -> 0: creates $100 credit overspending (CC debt, NOT cash overspending)
		budgetRepository.optimisticUpdate('cat-credit', '2026-11-01', 0);

		const novMetaAfterCredit = budgetRepository.monthlyMetadataList.find(
			(m) => m.month === '2026-11-01'
		)!;
		const decMetaAfterCredit = budgetRepository.monthlyMetadataList.find(
			(m) => m.month === '2026-12-01'
		)!;
		expect(novMetaAfterCredit.available_to_budget).toBe(700);
		expect(novMetaAfterCredit.over_spent).toBe(-100);
		// Dec RTA increases by $100 because credit overspending becomes debt, not cash overspending
		expect(decMetaAfterCredit.available_to_budget).toBe(600);
		expect(decMetaAfterCredit.to_be_budgeted).toBe(600);
	});
});

describe('budgetRepository.applyCommittedDelta and refreshAllFromDB invariants', () => {
	beforeEach(async () => {
		budgetRepository.clearInMemoryState();
		mockEmberSync.activeBudgetId = 'budget-A';
		mockEmberSync.isInitialBackfillComplete = true;
		mockEmberSync.extractBudgetIdFromUrl.mockReturnValue('budget-A');
		mockRepoTables.categories = [];
		mockRepoTables.groups = [];
		mockRepoTables.queue = [];
		mockRepoTables.excludedIds = new Set();
		mockRepoTables.recentEdits = [];
		mockMonthlyBudgetsToArray.mockReset();
		mockMetadataBetweenToArray.mockReset();
		const { telemetryService } = await import('./telemetry');
		const { resetInvariantMonitorForTests } = await import('./ynabInvariantMonitor');
		telemetryService.resetForTests();
		resetInvariantMonitorForTests();
	});

	it('refreshAllFromDB reads in one transaction and passes excludedSystemCategoryIds to checkBudgetInvariants', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Bills', hidden: false, deleted: false }
		];
		mockRepoTables.categories = [
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Rent',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.excludedIds = new Set(['c-hidden-sys']);
		mockMonthlyBudgetsToArray.mockResolvedValueOnce([
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 500,
				activity: 0,
				balance: 500,
				cash_outflows: 0,
				credit_outflows: 0
			},
			{
				category_id: 'c-hidden-sys',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 50,
				activity: 0,
				balance: 50,
				cash_outflows: 0,
				credit_outflows: 0
			}
		]);
		mockMetadataBetweenToArray.mockResolvedValueOnce([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 2000,
				to_be_budgeted: 1450,
				available_to_budget: 1450,
				budgeted: 550
			}
		]);

		await budgetRepository.refreshAllFromDB();

		const { telemetryService } = await import('./telemetry');
		const warnNames = telemetryService
			.getRecentEvents()
			.filter((e) => e.kind === 'warn')
			.map((e) => e.name);
		expect(warnNames).not.toContain('invariant.orphan_category_budgets');

		// Fast-path applyCommittedDelta succeeds when matching recentEdit shield is active
		mockRepoTables.recentEdits = [{ categoryId: 'c1', month: currMonth, budgeted: 600 }];
		const refreshSpy = vi.spyOn(budgetRepository, 'refreshAllFromDB');
		const applied = budgetRepository.applyCommittedDelta({
			budgetId: 'budget-A',
			budgetsPut: [
				{
					category_id: 'c1',
					budget_id: 'budget-A',
					month: currMonth,
					budgeted: 600,
					activity: 0,
					balance: 600,
					cash_outflows: 0,
					credit_outflows: 0
				}
			],
			metadataPut: [
				{
					id: `budget-A_${currMonth}`,
					budget_id: 'budget-A',
					month: currMonth,
					income: 2000,
					to_be_budgeted: 1350,
					available_to_budget: 1350,
					budgeted: 650
				}
			]
		});
		expect(applied).toBe(true);
		expect(refreshSpy).not.toHaveBeenCalled();
		expect(budgetRepository.monthlyBudgetedTotals[currMonth]).toBe(650);
		expect(
			budgetRepository.monthlyMetadataList.find((m) => m.month === currMonth)?.available_to_budget
		).toBe(1350);

		// Conflicting recentEdit falls back cleanly
		mockRepoTables.recentEdits = [{ categoryId: 'c1', month: currMonth, budgeted: 700 }];
		expect(
			budgetRepository.applyCommittedDelta({
				budgetId: 'budget-A',
				budgetsPut: [
					{
						category_id: 'c1',
						budget_id: 'budget-A',
						month: currMonth,
						budgeted: 650,
						activity: 0,
						balance: 650
					}
				],
				metadataPut: []
			})
		).toBe(false);

		// Uncategorized active tx candidate falls back to refreshAllFromDB
		mockRepoTables.recentEdits = [];
		expect(
			budgetRepository.applyCommittedDelta({
				budgetId: 'budget-A',
				budgetsPut: [],
				metadataPut: [],
				txsPut: [
					{
						id: 'tx-uncat',
						budget_id: 'budget-A',
						category_id: '',
						date: currMonth,
						amount: -25,
						payee: 'Cafe',
						memo: '',
						deleted: false
					}
				]
			})
		).toBe(false);

		// Non-assignment queue item falls back cleanly
		budgetRepository.setSyncQueue([
			{
				budget_id: 'budget-A',
				category_id: 'c1',
				month: 'target',
				operation_type: 'target',
				status: 'pending',
				timestamp: 1
			}
		]);
		expect(
			budgetRepository.applyCommittedDelta({
				budgetId: 'budget-A',
				budgetsPut: [],
				metadataPut: []
			})
		).toBe(false);

		// Categorized tx delta updates _activityHasTransactions and settles matching _uncategorizedTransactions
		budgetRepository.setSyncQueue([]);
		budgetRepository._uncategorizedTransactions = [
			{ id: 'tx-settled', date: currMonth, amount: -25, payee: 'Cafe', memo: '' }
		];
		expect(
			budgetRepository.applyCommittedDelta({
				budgetId: 'budget-A',
				budgetsPut: [],
				metadataPut: [],
				txsPut: [
					{
						id: 'tx-settled',
						budget_id: 'budget-A',
						category_id: 'c1',
						date: currMonth,
						amount: -25,
						payee: 'Cafe',
						memo: '',
						deleted: false
					}
				]
			})
		).toBe(true);
		expect(budgetRepository.uncategorizedTransactions).toHaveLength(0);
		expect(budgetRepository.activityHasTransactions.has(`c1_${currMonth}`)).toBe(true);

		refreshSpy.mockRestore();
	});

	it('does not creep horizon or synthetic row counts across consecutive scoped refreshes with budgetsRefresh=false', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		budgetRepository.clearInMemoryState();
		mockRepoTables.categories = [
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Groceries',
				hidden: false,
				deleted: false
			},
			{
				category_id: 'c2',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Dining',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Food', hidden: false, deleted: false }
		];
		mockRepoTables.queue = [];
		mockRepoTables.recentEdits = [];
		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 100,
				activity: 0,
				balance: 100
			},
			{
				category_id: 'c2',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 50,
				activity: 0,
				balance: 50
			}
		]);
		mockMetadataBetweenToArray.mockResolvedValue([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 1000,
				to_be_budgeted: 850,
				available_to_budget: 850,
				budgeted: 150
			}
		]);

		await budgetRepository.refreshAllFromDB();
		const initialMonthsLen = budgetRepository.allMonths.length;
		const initialBudgetsLen = budgetRepository.monthlyBudgets.length;

		// Trigger 3 consecutive scoped refreshes with budgetsRefresh=false (only metadata scope)
		for (let i = 0; i < 3; i++) {
			(
				budgetRepository as unknown as {
					_pendingRefreshScopes: { metadata?: boolean };
				}
			)._pendingRefreshScopes = { metadata: true };
			await budgetRepository.refreshAllFromDB();
		}

		expect(budgetRepository.allMonths.length).toBe(initialMonthsLen);
		expect(budgetRepository.monthlyBudgets.length).toBe(initialBudgetsLen);
	});

	it('self-heals poisoned ghost future rows from IndexedDB while preserving real and queued future edits', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		const { adjustMonthStr } = await import('../utils');
		const maxMetaMonth = adjustMonthStr(currMonth, 2);

		budgetRepository.clearInMemoryState();
		mockMonthlyBudgetsBulkDelete.mockClear();
		mockRepoTables.categories = [
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Groceries',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Food', hidden: false, deleted: false }
		];

		const queuedMonth = adjustMonthStr(maxMetaMonth, 1);
		const realFutureMonth = adjustMonthStr(maxMetaMonth, 2);
		mockRepoTables.queue = [
			{
				budget_id: 'budget-A',
				category_id: 'c1',
				month: queuedMonth,
				operation_type: 'budget',
				budgeted: 0,
				status: 'pending',
				timestamp: Date.now()
			}
		];
		mockRepoTables.recentEdits = [];

		const ghostRows: MonthlyBudget[] = [];
		for (let i = 3; i <= 102; i++) {
			ghostRows.push({
				category_id: 'c1',
				budget_id: 'budget-A',
				month: adjustMonthStr(maxMetaMonth, i),
				budgeted: 0,
				activity: 0,
				balance: 100,
				goal_under_funded: null
			});
		}

		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 100,
				activity: 0,
				balance: 100,
				cash_outflows: 0,
				credit_outflows: 0
			},
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: queuedMonth,
				budgeted: 0,
				activity: 0,
				balance: 100
			},
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: realFutureMonth,
				budgeted: 50,
				activity: 0,
				balance: 150
			},
			...ghostRows
		]);
		mockMetadataBetweenToArray.mockResolvedValue([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 1000,
				to_be_budgeted: 900,
				available_to_budget: 900,
				budgeted: 100
			},
			{
				id: `budget-A_${maxMetaMonth}`,
				budget_id: 'budget-A',
				month: maxMetaMonth,
				income: 0,
				to_be_budgeted: 900,
				available_to_budget: 900,
				budgeted: 0
			}
		]);

		await budgetRepository.refreshAllFromDB();
		// Allow async fire-and-forget ghost cleanup to flush
		await new Promise((r) => setTimeout(r, 0));

		expect(mockMonthlyBudgetsBulkDelete).toHaveBeenCalledTimes(1);
		expect(mockMonthlyBudgetsBulkDelete.mock.calls[0][0]).toHaveLength(100);
		// Real future edit and queued row must survive in memory; horizon must stop at realFutureMonth + 6
		const inMemMonths = budgetRepository.monthlyBudgets.map((b) => b.month);
		expect(inMemMonths).toContain(realFutureMonth);
		expect(inMemMonths).toContain(queuedMonth);
		expect(budgetRepository.allMonths[budgetRepository.allMonths.length - 1]).toBe(
			adjustMonthStr(realFutureMonth, 6)
		);
	});

	it('produces new immutable references on $state.raw optimistic updates and scoped category/group queue overlays', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		budgetRepository.clearInMemoryState();
		mockRepoTables.categories = [
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Groceries',
				hidden: false,
				deleted: false,
				note: null
			}
		];
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Food', hidden: false, deleted: false }
		];
		mockRepoTables.queue = [];
		mockRepoTables.recentEdits = [];
		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 100,
				activity: 0,
				balance: 100
			}
		]);
		mockMetadataBetweenToArray.mockResolvedValue([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 1000,
				to_be_budgeted: 900,
				available_to_budget: 900,
				budgeted: 100
			}
		]);

		await budgetRepository.refreshAllFromDB();

		const prevCatsRef = budgetRepository.categories;
		const prevCatObj = prevCatsRef[0];
		const prevGroupsRef = budgetRepository.groups;
		const prevBudgetsRef = budgetRepository.monthlyBudgets;

		// Scoped refresh with needCats=false & needGroups=false while queue holds category note + group rename
		mockRepoTables.queue = [
			{
				budget_id: 'budget-A',
				category_id: 'c1',
				month: 'note',
				operation_type: 'note',
				note: 'Weekly groceries',
				status: 'pending',
				timestamp: 1
			},
			{
				budget_id: 'budget-A',
				category_id: 'g1',
				month: 'rename_master_category',
				operation_type: 'rename_master_category',
				category_name: 'Household Food',
				status: 'pending',
				timestamp: 2
			}
		];
		(
			budgetRepository as unknown as {
				_pendingRefreshScopes: { metadata?: boolean };
			}
		)._pendingRefreshScopes = { metadata: true };
		await budgetRepository.refreshAllFromDB();

		expect(budgetRepository.categories).not.toBe(prevCatsRef);
		expect(budgetRepository.categories[0].note).toBe('Weekly groceries');
		expect(prevCatObj.note).toBeNull();
		expect(budgetRepository.groups).not.toBe(prevGroupsRef);
		expect(budgetRepository.groups[0].name).toBe('Household Food');

		// Optimistic budget & snooze updates produce new array references and keep O(1) index accurate
		budgetRepository.optimisticBulkUpdate([
			{ categoryId: 'c1', month: currMonth, newBudgeted: 175 }
		]);
		expect(budgetRepository.monthlyBudgets).not.toBe(prevBudgetsRef);
		expect(
			budgetRepository.monthlyBudgets.find((b) => b.category_id === 'c1' && b.month === currMonth)
				?.budgeted
		).toBe(175);

		const beforeSnoozeRef = budgetRepository.monthlyBudgets;
		budgetRepository.optimisticSnoozeUpdate('c1', currMonth, true);
		expect(budgetRepository.monthlyBudgets).not.toBe(beforeSnoozeRef);
		expect(
			budgetRepository.monthlyBudgets.find((b) => b.category_id === 'c1' && b.month === currMonth)
				?.goal_snoozed_at
		).toBeTruthy();
	});

	it('maintains O(1) monthlyBudgetsByKey, categoryBudgetRevs, and fullRefreshRev across edits, deltas, and refreshes', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		budgetRepository.clearInMemoryState();
		mockRepoTables.categories = [
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Groceries',
				hidden: false,
				deleted: false
			},
			{
				category_id: 'c2',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Dining',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Food', hidden: false, deleted: false }
		];
		mockRepoTables.queue = [];
		mockRepoTables.recentEdits = [];
		mockRepoTables.txRows = [];
		mockRepoTables.subtxRows = [];
		mockRepoTables.schedTxRows = [];
		mockRepoTables.schedSubtxRows = [];
		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'c1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 100,
				activity: 0,
				balance: 100
			},
			{
				category_id: 'c2',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 50,
				activity: 0,
				balance: 50
			}
		]);
		mockMetadataBetweenToArray.mockResolvedValue([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 1000,
				to_be_budgeted: 850,
				available_to_budget: 850,
				budgeted: 150
			}
		]);

		const revBeforeRefresh = budgetRepository.fullRefreshRev;
		await budgetRepository.refreshAllFromDB();
		expect(budgetRepository.fullRefreshRev).toBeGreaterThan(revBeforeRefresh);
		expect(budgetRepository.monthlyBudgetsByKey.get(`c1_${currMonth}`)?.budgeted).toBe(100);

		const mapView1 = budgetRepository.monthlyBudgetsByKey;
		const c2RevBefore = budgetRepository.categoryBudgetRevs.get('c2') ?? 0;

		budgetRepository.optimisticUpdate('c1', currMonth, 140);
		expect(budgetRepository.monthlyBudgetsByKey).not.toBe(mapView1);
		expect(budgetRepository.monthlyBudgetsByKey.get(`c1_${currMonth}`)?.budgeted).toBe(140);
		expect(budgetRepository.categoryBudgetRevs.get('c1')).toBe(1);
		expect(budgetRepository.categoryBudgetRevs.get('c2') ?? 0).toBe(c2RevBefore);

		const applied = budgetRepository.applyCommittedDelta({
			budgetId: 'budget-A',
			budgetsPut: [
				{
					category_id: 'c2',
					budget_id: 'budget-A',
					month: currMonth,
					budgeted: 80,
					activity: 0,
					balance: 80
				}
			],
			metadataPut: []
		});
		expect(applied).toBe(true);
		expect(budgetRepository.monthlyBudgetsByKey.get(`c2_${currMonth}`)?.budgeted).toBe(80);
		expect(budgetRepository.categoryBudgetRevs.get('c2')).toBe(c2RevBefore + 1);
	});

	it('preserves historical (< activeCutoff) edits across refreshAllFromDB, seeds multi-month snooze rollovers, and scopes subtransactions + scheduled split upcoming_instances', async () => {
		const today = new Date();
		const currMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
		const { adjustMonthStr } = await import('../utils');
		const histMonth = adjustMonthStr(currMonth, -30); // strictly < 24-month activeCutoff
		const gapStartMonth = adjustMonthStr(currMonth, -3);

		budgetRepository.clearInMemoryState();
		mockSubtxWhere.mockClear();
		mockSubtxEquals.mockClear();
		mockSubtxAnyOf.mockClear();

		mockRepoTables.categories = [
			{
				category_id: 'c-roll',
				budget_id: 'budget-A',
				group_id: 'g1',
				name: 'Vacation',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{ group_id: 'g1', budget_id: 'budget-A', name: 'Fun', hidden: false, deleted: false }
		];
		mockRepoTables.queue = [];
		mockRepoTables.recentEdits = [];
		mockRepoTables.txRows = [
			{
				id: 'tx-active-1',
				budget_id: 'budget-A',
				category_id: '',
				date: currMonth,
				amount: -40,
				payee: 'Split Store',
				memo: '',
				deleted: false
			}
		];
		mockRepoTables.subtxRows = [
			{
				id: 'sub-active-1',
				budget_id: 'budget-A',
				transaction_id: 'tx-active-1',
				category_id: 'c-roll',
				amount: -40,
				memo: 'Part',
				deleted: false
			},
			{
				id: 'sub-old-ignored',
				budget_id: 'budget-A',
				transaction_id: 'tx-2019-old',
				category_id: 'c-roll',
				amount: -999,
				memo: 'Old',
				deleted: false
			}
		];
		mockRepoTables.schedTxRows = [
			{
				id: 'sched-parent-1',
				budget_id: 'budget-A',
				category_id: '',
				date: currMonth,
				amount: 2000,
				payee: 'Payroll',
				memo: '',
				account_id: 'acc-1',
				frequency: 'Monthly',
				upcoming_instances: [`${currMonth.slice(0, 7)}-25`],
				deleted: false
			}
		];
		mockRepoTables.schedSubtxRows = [
			{
				id: 'sched-sub-1',
				budget_id: 'budget-A',
				transaction_id: 'sched-parent-1',
				category_id: 'c-inc',
				amount: 2000,
				memo: 'Net pay',
				deleted: false
			}
		];

		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'c-roll',
				budget_id: 'budget-A',
				month: gapStartMonth,
				budgeted: 200,
				activity: 0,
				balance: 200
			}
		]);
		mockMetadataBetweenToArray.mockResolvedValue([
			{
				id: `budget-A_${currMonth}`,
				budget_id: 'budget-A',
				month: currMonth,
				income: 1000,
				to_be_budgeted: 800,
				available_to_budget: 800,
				budgeted: 0
			}
		]);

		await budgetRepository.refreshAllFromDB();

		// Subtransactions queried strictly for candidate split parent IDs via transaction_id.anyOf,
		// avoiding an all-time budget_id scan and excluding historical sub-old-ignored.
		expect(mockSubtxWhere).toHaveBeenCalledWith('transaction_id');
		expect(mockSubtxAnyOf).toHaveBeenCalledWith(['tx-active-1']);
		expect(mockSubtxEquals).not.toHaveBeenCalled();
		expect(budgetRepository.activityHasTransactions.has(`c-roll_${currMonth}`)).toBe(true);
		expect(budgetRepository.uncategorizedTransactions.some((t) => t.id === 'sub-old-ignored')).toBe(
			false
		);

		// F11: split scheduled subtransactions inherit upcoming_instances from parent
		const splitSched = budgetRepository.scheduledTransactions.find((s) => s.id === 'sched-sub-1');
		expect(splitSched?.upcoming_instances).toEqual([`${currMonth.slice(0, 7)}-25`]);

		// F3: optimisticSnoozeUpdate across a multi-month gap preserves rollover ($200) instead of zeroing
		budgetRepository.clearInMemoryState();
		budgetRepository._monthlyBudgets = [
			{
				category_id: 'c-roll',
				budget_id: 'budget-A',
				month: gapStartMonth,
				budgeted: 200,
				activity: 0,
				balance: 200
			}
		];
		budgetRepository.optimisticSnoozeUpdate('c-roll', currMonth, true);
		expect(budgetRepository.monthlyBudgetsByKey.get(`c-roll_${currMonth}`)?.balance).toBe(200);

		// F4: editing a historical month (< activeCutoff) updates _historicalBudgetsCache and survives refreshAllFromDB
		await budgetRepository.refreshAllFromDB();
		(
			budgetRepository as unknown as { _historicalBudgetsCache: MonthlyBudget[] }
		)._historicalBudgetsCache = [
			{
				category_id: 'c-roll',
				budget_id: 'budget-A',
				month: histMonth,
				budgeted: 50,
				activity: -50,
				balance: 0
			}
		];
		budgetRepository._monthlyBudgets = [
			...(budgetRepository as unknown as { _historicalBudgetsCache: MonthlyBudget[] })
				._historicalBudgetsCache,
			...budgetRepository._monthlyBudgets
		];

		budgetRepository.optimisticUpdate('c-roll', histMonth, 125);
		expect(budgetRepository.monthlyBudgetsByKey.get(`c-roll_${histMonth}`)?.budgeted).toBe(125);

		mockRepoTables.recentEdits = [{ categoryId: 'c-roll', month: histMonth, budgeted: 125 }];
		await budgetRepository.refreshAllFromDB();
		expect(budgetRepository.monthlyBudgetsByKey.get(`c-roll_${histMonth}`)?.budgeted).toBe(125);
		mockRepoTables.recentEdits = [];

		// Scoped refreshAllFromDB({ scheduled: true }) skips budgets, metadata, and transactions queries
		mockMonthlyBudgetsWhere.mockClear();
		mockSubtxWhere.mockClear();
		await budgetRepository.refreshAllFromDB({ scheduled: true });
		expect(mockMonthlyBudgetsWhere).not.toHaveBeenCalled();
		expect(mockSubtxWhere).not.toHaveBeenCalled();
	});

	it('refreshAllFromDB queries subtransactions only for candidate split parents via transaction_id.anyOf', async () => {
		const now = new Date();
		const currMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

		mockEmberSync.getSplitCategoryId.mockReturnValue('cat-split-uuid');
		mockRepoTables.categories = [
			{
				category_id: 'cat-food',
				budget_id: 'budget-A',
				group_id: 'g-1',
				name: 'Food',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{
				group_id: 'g-1',
				budget_id: 'budget-A',
				name: 'Everyday',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.txRows = [
			{
				id: 'tx-regular-categorized',
				budget_id: 'budget-A',
				category_id: 'cat-food',
				date: currMonth,
				amount: -50,
				payee: 'Grocer',
				memo: '',
				deleted: false
			},
			{
				id: 'tx-split-null',
				budget_id: 'budget-A',
				category_id: '',
				date: currMonth,
				amount: -80,
				payee: 'Target',
				memo: '',
				deleted: false
			},
			{
				id: 'tx-split-uuid',
				budget_id: 'budget-A',
				category_id: 'cat-split-uuid',
				date: currMonth,
				amount: -90,
				payee: 'Costco',
				memo: '',
				deleted: false
			}
		];
		mockRepoTables.subtxRows = [
			{
				id: 'sub-1',
				budget_id: 'budget-A',
				transaction_id: 'tx-split-null',
				category_id: 'cat-food',
				amount: -80,
				memo: '',
				deleted: false
			},
			{
				id: 'sub-2',
				budget_id: 'budget-A',
				transaction_id: 'tx-split-uuid',
				category_id: 'cat-food',
				amount: -90,
				memo: '',
				deleted: false
			}
		];

		mockSubtxEquals.mockClear();
		mockSubtxAnyOf.mockClear();
		await budgetRepository.refreshAllFromDB({ transactions: true });

		// Never performs a full all-time budget_id subtransactions scan
		expect(mockSubtxEquals).not.toHaveBeenCalled();
		expect(mockSubtxAnyOf).toHaveBeenCalledTimes(1);
		const queriedIds = [...(mockSubtxAnyOf.mock.calls[0]?.[0] ?? [])].sort();
		expect(queriedIds).toEqual(['tx-split-null', 'tx-split-uuid']);
		expect(queriedIds).not.toContain('tx-regular-categorized');
		mockEmberSync.getSplitCategoryId.mockReturnValue(null);
	});

	it('optimisticDeleteCategory purges monthly_budgets totals and marks category tombstoned', () => {
		mockEmberSync.markCategoryTombstoned.mockClear();
		budgetRepository.clearInMemoryState();
		budgetRepository._categories = [
			{
				category_id: 'cat-keep',
				budget_id: 'budget-A',
				group_id: 'g-1',
				name: 'Keep',
				hidden: false,
				deleted: false
			},
			{
				category_id: 'cat-del',
				budget_id: 'budget-A',
				group_id: 'g-1',
				name: 'Delete Me',
				hidden: false,
				deleted: false
			}
		];
		const rows: MonthlyBudget[] = [
			{
				category_id: 'cat-keep',
				budget_id: 'budget-A',
				month: '2026-12-01',
				budgeted: 100,
				activity: 0,
				balance: 100
			},
			{
				category_id: 'cat-del',
				budget_id: 'budget-A',
				month: '2026-12-01',
				budgeted: 50,
				activity: -80,
				balance: -30
			}
		];
		budgetRepository._monthlyBudgets = rows;
		const internalBudgetsByKey = (
			budgetRepository as unknown as { _budgetsByKey: Map<string, MonthlyBudget> }
		)._budgetsByKey;
		for (const r of rows) {
			internalBudgetsByKey.set(`${r.category_id}_${r.month}`, r);
		}
		(
			budgetRepository as unknown as {
				_monthlyBudgetedTotals: Record<string, number>;
				_monthlyOverspendingTotals: Record<string, number>;
			}
		)._monthlyBudgetedTotals = { '2026-12-01': 150 };
		(
			budgetRepository as unknown as {
				_monthlyBudgetedTotals: Record<string, number>;
				_monthlyOverspendingTotals: Record<string, number>;
			}
		)._monthlyOverspendingTotals = { '2026-12-01': 30 };

		budgetRepository.optimisticDeleteCategory('cat-del');

		expect(mockEmberSync.markCategoryTombstoned).toHaveBeenCalledWith('cat-del', 'budget-A');
		expect(budgetRepository.monthlyBudgetsByKey.has('cat-del_2026-12-01')).toBe(false);
		expect(budgetRepository.monthlyBudgetedTotals['2026-12-01']).toBe(100);
		expect(budgetRepository.monthlyOverspendingTotals['2026-12-01']).toBe(0);
	});

	it('defers IDB reads while companion view is hidden on native YNAB views and splits first-paint grid tables from deferred 24m tx hydration on activation', async () => {
		const { db } = await import('../db');
		const now = new Date();
		const currMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
		const origDocument = (globalThis as { document?: unknown }).document;
		const containerStub = { style: { visibility: 'hidden' } };
		(globalThis as { document?: unknown }).document = {
			getElementById: (id: string) => (id === 'ynab-advanced-plan-container' ? containerStub : null)
		};

		try {
			budgetRepository.clearInMemoryState();
			budgetRepository.isEmberSyncMode = true;
			mockRepoTables.categories = [
				{
					category_id: 'cat-1',
					budget_id: 'budget-A',
					group_id: 'g-1',
					name: 'Groceries',
					hidden: false,
					deleted: false
				}
			];
			mockRepoTables.groups = [
				{
					group_id: 'g-1',
					budget_id: 'budget-A',
					name: 'Everyday',
					hidden: false,
					deleted: false
				}
			];
			mockMonthlyBudgetsToArray.mockResolvedValue([
				{
					category_id: 'cat-1',
					budget_id: 'budget-A',
					month: currMonth,
					budgeted: 400,
					activity: -50,
					balance: 350
				}
			]);
			mockMetadataBetweenToArray.mockResolvedValue([
				{
					id: `budget-A_${currMonth}`,
					budget_id: 'budget-A',
					month: currMonth,
					income: 1000,
					to_be_budgeted: 600,
					available_to_budget: 600,
					budgeted: 400
				}
			]);
			mockRepoTables.txRows = [
				{
					id: 'tx-deferred-1',
					budget_id: 'budget-A',
					category_id: 'cat-1',
					date: currMonth,
					amount: -50,
					payee: 'Market',
					memo: '',
					deleted: false
				}
			];

			mockMonthlyBudgetsWhere.mockClear();
			vi.mocked(db.transactions.where).mockClear();

			// While container is hidden on native YNAB view, ynab-db-mutated defers IDB queries
			expect(budgetRepository.isCompanionViewActive()).toBe(false);
			const handleMutated = (
				budgetRepository as unknown as { handleDbMutated: (e: unknown) => void }
			).handleDbMutated;
			handleMutated({ detail: { scopes: { budgets: true, transactions: true }, immediate: true } });
			await new Promise((r) => setTimeout(r, 25));
			expect(mockMonthlyBudgetsWhere).not.toHaveBeenCalled();
			expect(db.transactions.where).not.toHaveBeenCalled();

			// When user opens Advanced Plan (container becomes visible + activateCompanionHydration):
			// Phase 1 hydrates budget grid immediately (loading=false) BEFORE querying db.transactions
			containerStub.style.visibility = 'visible';
			expect(budgetRepository.isCompanionViewActive()).toBe(true);

			await budgetRepository.activateCompanionHydration();
			expect(budgetRepository.isLoading).toBe(false);
			expect(budgetRepository.categories).toHaveLength(1);
			expect(budgetRepository.monthlyBudgetsByKey.get(`cat-1_${currMonth}`)?.budgeted).toBe(400);
			expect(db.transactions.where).not.toHaveBeenCalled();

			// Phase 2 macrotask hydrates 24m transactions & scheduled transactions asynchronously
			await new Promise((r) => setTimeout(r, 15));
			expect(db.transactions.where).toHaveBeenCalledTimes(1);
			expect(budgetRepository.activityHasTransactions.has(`cat-1_${currMonth}`)).toBe(true);
		} finally {
			budgetRepository.isEmberSyncMode = false;
			if (origDocument === undefined) {
				delete (globalThis as { document?: unknown }).document;
			} else {
				(globalThis as { document?: unknown }).document = origDocument;
			}
		}
	});

	it('applies incremental txPatch in memory to update uncategorizedTransactions and activityHasTransactions without re-scanning db.transactions', async () => {
		const { db } = await import('../db');
		const now = new Date();
		const currMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

		budgetRepository.clearInMemoryState();
		budgetRepository.isEmberSyncMode = false;
		mockRepoTables.categories = [
			{
				category_id: 'cat-1',
				budget_id: 'budget-A',
				group_id: 'g-1',
				name: 'Dining',
				hidden: false,
				deleted: false
			}
		];
		mockRepoTables.groups = [
			{
				group_id: 'g-1',
				budget_id: 'budget-A',
				name: 'Everyday',
				hidden: false,
				deleted: false
			}
		];
		mockMonthlyBudgetsToArray.mockResolvedValue([
			{
				category_id: 'cat-1',
				budget_id: 'budget-A',
				month: currMonth,
				budgeted: 100,
				activity: -30,
				balance: 70
			}
		]);
		mockRepoTables.txRows = [
			{
				id: 'tx-cat-1',
				budget_id: 'budget-A',
				category_id: 'cat-1',
				date: currMonth,
				amount: -30,
				payee: 'Bistro',
				memo: '',
				deleted: false
			}
		];

		await budgetRepository.refreshAllFromDB();
		expect(budgetRepository.activityHasTransactions.has(`cat-1_${currMonth}`)).toBe(true);
		expect(budgetRepository.uncategorizedTransactions).toHaveLength(0);

		vi.mocked(db.transactions.where).mockClear();

		// 1. New uncategorized transaction arrives via txPatch (applyCommittedDelta returns false,
		// but memory tx cache patches in O(1) without querying db.transactions.where)
		const handleMutated = (budgetRepository as unknown as { handleDbMutated: (e: unknown) => void })
			.handleDbMutated;
		handleMutated({
			detail: {
				scopes: { transactions: true },
				immediate: true,
				txPatch: {
					budgetId: 'budget-A',
					txsPut: [
						{
							id: 'tx-new-uncat',
							budget_id: 'budget-A',
							category_id: '',
							date: currMonth,
							amount: -45,
							payee: 'Mystery Charge',
							memo: '',
							deleted: false
						}
					],
					txsDeletedIds: [],
					subTxsPut: [],
					subTxsDeletedIds: []
				}
			}
		});

		await new Promise((r) => setTimeout(r, 25));
		expect(db.transactions.where).not.toHaveBeenCalled();
		expect(budgetRepository.uncategorizedTransactions.map((u) => u.id)).toEqual(['tx-new-uncat']);

		// 2. Deleting tx-cat-1 via txPatch clears activityHasTransactions without querying db.transactions.where
		handleMutated({
			detail: {
				scopes: { transactions: true },
				immediate: true,
				txPatch: {
					budgetId: 'budget-A',
					txsPut: [],
					txsDeletedIds: ['tx-cat-1'],
					subTxsPut: [],
					subTxsDeletedIds: []
				}
			}
		});

		await new Promise((r) => setTimeout(r, 25));
		expect(db.transactions.where).not.toHaveBeenCalled();
		expect(budgetRepository.activityHasTransactions.has(`cat-1_${currMonth}`)).toBe(false);
	});
});
