import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBridgeDebugLogging } from '../../extension/bridge/bridgeLogger';
import type { EmberOwner } from '../../extension/bridge/emberOwnerAndStore';
import {
	EXPECTED_SCHEMA_VERSION_MAX,
	probeEmberCapabilities,
	resetContractValidatorForTests,
	validateCatalogSchema,
	validateSchemaVersion
} from '../../extension/bridge/ynabContractValidator';
import type { Category, MonthlyBudget, MonthlyMetadata } from '../db';
import { setDebugLogging } from './logger';
import { telemetryService } from './telemetry';
import {
	checkBudgetInvariants,
	emitUndoRtaCheckTelemetry,
	resetInvariantMonitorForTests
} from './ynabInvariantMonitor';

function getPostedTelemetry(postMessageSpy: ReturnType<typeof vi.fn>) {
	return postMessageSpy.mock.calls
		.map((call) => call[0] as { type?: string; payload?: Record<string, unknown> })
		.filter((msg) => msg?.type === 'TELEMETRY_EVENT')
		.map((msg) => msg.payload!);
}

describe('YNAB schema contract validator', () => {
	let postMessageSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		resetContractValidatorForTests();
		setBridgeDebugLogging(false);
		postMessageSpy = vi.fn();
		vi.stubGlobal('window', {
			location: { origin: 'https://app.ynab.com' },
			postMessage: postMessageSpy
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('alerts once when YNAB bumps schema_version beyond expected max', () => {
		validateSchemaVersion(EXPECTED_SCHEMA_VERSION_MAX);
		expect(getPostedTelemetry(postMessageSpy)).toHaveLength(0);

		const bumped = EXPECTED_SCHEMA_VERSION_MAX + 1;
		validateSchemaVersion(bumped);
		validateSchemaVersion(bumped);
		const events = getPostedTelemetry(postMessageSpy);
		expect(events).toHaveLength(1);
		expect(events[0].name).toBe('schema.version_bumped');
		expect(events[0].meta).toEqual({ version: bumped, expectedMax: EXPECTED_SCHEMA_VERSION_MAX });
	});

	it('passes cleanly on valid YNAB entities and tombstoned rows', () => {
		validateCatalogSchema(
			{
				be_master_categories: [{ id: 'g1', name: 'Bills', is_hidden: false, sortable_index: 1 }],
				be_subcategories: [
					{
						id: 'c1',
						name: 'Rent',
						entities_master_category_id: 'g1',
						is_hidden: false,
						goal_type: 'MF',
						goal_target_amount: 1500000
					},
					{ id: 'c_internal', name: 'Inflow', internal_name: 'Category/__ImmediateIncome__' },
					{ id: 'c_tombstone', is_tombstone: true }
				],
				be_monthly_subcategory_budgets: [{ id: 'mcb/2026-11/c1', budgeted: 1500000 }],
				be_monthly_subcategory_budget_calculations: [
					{ id: 'mcbc/2026-11/c1', balance: 500000, cash_outflows: -1000000, credit_outflows: 0 }
				],
				be_monthly_budgets: [{ id: 'mb/2026-11', income: 5000000, to_be_budgeted: 1200000 }],
				be_transactions: [{ id: 'tx1', date: '2026-11-15', amount: -25000 }],
				be_scheduled_transactions: [
					{ id: 'stx1', date: '2026-12-01', amount: -1500000, frequency: 'Monthly' }
				],
				be_onboarding_events: [{ id: 'oe1' }],
				be_onboarding_targets: [{ id: 'ot1' }],
				be_expected_income: [{ id: 'ei1' }],
				be_monthly_account_calculations: [{ id: 'mac1' }],
				be_transaction_images: [{ id: 'ti1' }]
			},
			'xhr_intercept'
		);
		expect(getPostedTelemetry(postMessageSpy)).toHaveLength(0);
	});

	it('detects missing fields, type mismatches, format drift, unknown enums, and unknown collections', () => {
		validateCatalogSchema(
			{
				be_future_entity: [{ id: 'x' }],
				be_subcategories: [
					{
						id: 'c1',
						name: 'Rent',
						entities_master_category_id: 'g1',
						goal_type: 'CUSTOM_NEW_GOAL'
					}
				],
				be_monthly_subcategory_budgets: [{ id: 'mcb_no_slash', budgeted: '150.00' }],
				be_transactions: [{ id: 'tx1', date: '11/15/2026', amount: -5000 }],
				be_scheduled_transactions: [{ id: 'st1', amount: -1000, frequency: 'BiWeekly' }]
			},
			'backfill'
		);

		const events = getPostedTelemetry(postMessageSpy);
		const names = events.map((e) => e.name);
		expect(names).toContain('schema.unknown_collection');
		expect(names).toContain('schema.unknown_enum');
		expect(names).toContain('schema.type_mismatch');
		expect(names).toContain('schema.format_mismatch');
		expect(names).toContain('schema.missing_field');

		const enumEvents = events.filter((e) => e.name === 'schema.unknown_enum');
		expect(enumEvents).toHaveLength(2);
	});
});

describe('Ember capability probe', () => {
	let postMessageSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		resetContractValidatorForTests();
		setBridgeDebugLogging(false);
		postMessageSpy = vi.fn();
		vi.stubGlobal('window', {
			location: { origin: 'https://app.ynab.com' },
			postMessage: postMessageSpy
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function createMockOwner(overrides?: {
		dropJumpToTransaction?: boolean;
		useCreateCategoryFallback?: boolean;
	}): EmberOwner {
		const em = {
			getAllMasterCategories: () => [],
			getAllSubCategories: () => [],
			getSubCategoryById: () => null,
			getMasterCategoryById: () => null,
			budgetSourceCollections: {
				map: overrides?.useCreateCategoryFallback
					? { subCategoriesCollection: { addItem: () => {} } }
					: {}
			},
			_sharedLibInstance: {
				getUndoRedoManager: () => ({}),
				transitionMapManager: { transitionTo: async () => {} }
			}
		};
		const bvm = {
			getEntityManager: () => em,
			moveMoneyBetweenMonthlySubCategoryBudgets: () => {},
			...(overrides?.useCreateCategoryFallback
				? { categoriesViewModel: { getSubCategoryForCreation: () => ({}) } }
				: {})
		};
		const budgetSvc: Record<string, unknown> = {
			budgetViewModel: bvm,
			deleteCategory: () => {}
		};
		if (!overrides?.useCreateCategoryFallback) {
			budgetSvc.createCategory = () => {};
		}
		const services: Record<string, unknown> = {
			'service:budget': budgetSvc,
			'service:router': {
				transitionTo: () => {},
				on: () => {}
			},
			'service:accounts': overrides?.dropJumpToTransaction ? {} : { jumpToTransaction: () => {} },
			'service:ynab-store': { peekAll: () => [], peekRecord: () => null }
		};
		return {
			lookup(key: string) {
				return services[key] ?? null;
			}
		};
	}

	it('waits until budgetViewModel and EntityManager are booted before probing', () => {
		const unbootedOwner: EmberOwner = { lookup: () => null };
		probeEmberCapabilities(unbootedOwner);
		expect(getPostedTelemetry(postMessageSpy)).toHaveLength(0);

		const bootedOwner = createMockOwner({ dropJumpToTransaction: true });
		probeEmberCapabilities(bootedOwner);
		const events = getPostedTelemetry(postMessageSpy);
		expect(events).toHaveLength(1);
		expect(events[0].name).toBe('bridge.capability_missing');
		expect(events[0].meta).toEqual({ capability: 'accounts.jumpToTransaction' });
	});

	it('emits zero warnings when all expected Ember capabilities exist', () => {
		probeEmberCapabilities(createMockOwner());
		expect(getPostedTelemetry(postMessageSpy)).toHaveLength(0);
	});

	it('passes budget.createCategory capability probe via categoriesViewModel.getSubCategoryForCreation fallback', () => {
		probeEmberCapabilities(createMockOwner({ useCreateCategoryFallback: true }));
		expect(getPostedTelemetry(postMessageSpy)).toHaveLength(0);
	});
});

describe('YNAB budget math invariant monitor', () => {
	beforeEach(() => {
		telemetryService.resetForTests();
		resetInvariantMonitorForTests();
		setDebugLogging(false);
	});

	it('emits zero warnings for a reconciled budget', () => {
		const categories: Category[] = [
			{ category_id: 'c1', name: 'Groceries', group_id: 'g1', hidden: false, deleted: false }
		];
		const budgets: MonthlyBudget[] = [
			{
				category_id: 'c1',
				month: '2026-11-01',
				budgeted: 500,
				activity: -200,
				balance: 300,
				cash_outflows: -200,
				credit_outflows: 0
			}
		];
		const metadataList: MonthlyMetadata[] = [
			{
				month: '2026-11-01',
				income: 3000,
				to_be_budgeted: 2500,
				budgeted: 500
			}
		];

		checkBudgetInvariants({
			budgetId: 'b1',
			currentMonthStr: '2026-11-01',
			activeCutoff: '2024-11-01',
			categories,
			budgets,
			metadataList,
			budgetedTotals: { '2026-11-01': 500 }
		});
		expect(telemetryService.getRecentEvents()).toHaveLength(0);
	});

	it('detects non-finite numbers, budgeted sum drift, orphan budgets, and missing native calcs', () => {
		const categories: Category[] = [
			{ category_id: 'c1', name: 'A', group_id: 'g1', hidden: false, deleted: false },
			{ category_id: 'c2', name: 'B', group_id: 'g1', hidden: false, deleted: false },
			{ category_id: 'c3', name: 'C', group_id: 'g1', hidden: false, deleted: false }
		];
		const budgets: MonthlyBudget[] = [
			{ category_id: 'c1', month: '2026-11-01', budgeted: 100, activity: -10, balance: 90 },
			{ category_id: 'c2', month: '2026-11-01', budgeted: 200, activity: -20, balance: 180 },
			{ category_id: 'c3', month: '2026-11-01', budgeted: Number.NaN, activity: -30, balance: 0 },
			{ category_id: 'c_orphan', month: '2026-11-01', budgeted: 50, activity: 0, balance: 50 }
		];
		const metadataList: MonthlyMetadata[] = [
			{
				month: '2026-11-01',
				income: 2000,
				to_be_budgeted: 1500,
				budgeted: 425
			}
		];

		checkBudgetInvariants({
			budgetId: 'b1',
			currentMonthStr: '2026-11-01',
			activeCutoff: '2024-11-01',
			categories,
			budgets,
			metadataList,
			budgetedTotals: { '2026-11-01': 350 }
		});

		const events = telemetryService.getRecentEvents();
		const names = events.map((e) => e.name);
		expect(names).toContain('invariant.non_finite_value');
		expect(names).toContain('invariant.budgeted_sum_mismatch');
		expect(names).toContain('invariant.orphan_category_budgets');
		expect(names).toContain('invariant.missing_native_calcs');

		const sumEvent = events.find((e) => e.name === 'invariant.budgeted_sum_mismatch');
		expect(sumEvent?.meta).toEqual({ monthOffset: 0, deltaBucket: '$50+' });
	});

	it('excludes ignoredCategoryIds from orphan_category_budgets without hiding real orphans', () => {
		const categories: Category[] = [
			{ category_id: 'c1', name: 'Groceries', group_id: 'g1', hidden: false, deleted: false }
		];
		const budgets: MonthlyBudget[] = [
			{
				category_id: 'c1',
				month: '2026-11-01',
				budgeted: 100,
				activity: 0,
				balance: 100,
				cash_outflows: 0,
				credit_outflows: 0
			},
			{
				category_id: 'c_hidden_system',
				month: '2026-11-01',
				budgeted: 50,
				activity: 0,
				balance: 50,
				cash_outflows: 0,
				credit_outflows: 0
			}
		];
		const metadataList: MonthlyMetadata[] = [
			{ month: '2026-11-01', income: 1000, to_be_budgeted: 850, budgeted: 150 }
		];

		checkBudgetInvariants({
			budgetId: 'b1',
			currentMonthStr: '2026-11-01',
			activeCutoff: '2024-11-01',
			categories,
			budgets,
			metadataList,
			budgetedTotals: { '2026-11-01': 150 },
			ignoredCategoryIds: new Set(['c_hidden_system'])
		});

		expect(telemetryService.getRecentEvents()).toHaveLength(0);
	});

	it('skips only orphan_category_budgets when skipOrphanCheck is true while preserving other checks', () => {
		const categories: Category[] = [
			{ category_id: 'c1', name: 'Groceries', group_id: 'g1', hidden: false, deleted: false }
		];
		const budgets: MonthlyBudget[] = [
			{
				category_id: 'c1',
				month: '2026-11-01',
				budgeted: 100,
				activity: 0,
				balance: 100,
				cash_outflows: 0,
				credit_outflows: 0
			},
			{
				category_id: 'c_unloaded_system',
				month: '2026-11-01',
				budgeted: 50,
				activity: 0,
				balance: 50,
				cash_outflows: 0,
				credit_outflows: 0
			}
		];
		const metadataList: MonthlyMetadata[] = [
			{ month: '2026-11-01', income: 1000, to_be_budgeted: 800, budgeted: 250 }
		];

		checkBudgetInvariants({
			budgetId: 'b1',
			currentMonthStr: '2026-11-01',
			activeCutoff: '2024-11-01',
			categories,
			budgets,
			metadataList,
			budgetedTotals: { '2026-11-01': 150 },
			skipOrphanCheck: true
		});

		const names = telemetryService.getRecentEvents().map((e) => e.name);
		expect(names).not.toContain('invariant.orphan_category_budgets');
		expect(names).toContain('invariant.budgeted_sum_mismatch');
	});

	it('emits privacy-safe sync.undo_rta_check without raw dollar amounts or exact dates', () => {
		emitUndoRtaCheckTelemetry({
			phase: 'refresh',
			currentMonthStr: '2026-12-01',
			metadataList: [
				{
					month: '2026-11-01',
					income: 5000,
					to_be_budgeted: 5000,
					available_to_budget: 0,
					budgeted: 1000,
					over_spent: 0
				},
				{
					month: '2026-12-01',
					income: 0,
					to_be_budgeted: -5000,
					available_to_budget: -5000,
					budgeted: 5000,
					over_spent: 0
				}
			],
			budgetedTotals: { '2026-11-01': 1000, '2026-12-01': 2500 },
			overspendingTotals: {},
			recentEdits: 2,
			queuedItems: 0,
			needMeta: true
		});

		const event = telemetryService.getRecentEvents().find((e) => e.name === 'sync.undo_rta_check');
		expect(event).toBeDefined();
		expect(event?.meta).toEqual({
			phase: 'refresh',
			recentEdits: 2,
			queuedItems: 0,
			needMeta: true,
			prevHasMeta: true,
			prevAtbState: 'zero',
			prevOverZero: true,
			currBudgetedState: 'pos',
			currSumDiff: '$50+',
			currSumSign: '+',
			prevSumDiff: '0',
			rolloverSign: '-'
		});
	});
});
