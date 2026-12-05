// app/src/extension/bridge/ynabContractValidator.ts
// Main-world YNAB schema contract validator and Ember capability probe.
// IMPORTANT: Must ONLY import from ./bridgeLogger and ./emberOwnerAndStore (never $lib)
// to preserve MV3 single-file bundle isolation between content.js and page_script.js.

import { createBridgeLogger } from './bridgeLogger';
import { type EmberOwner, getStoreService } from './emberOwnerAndStore';

const bridgeLog = createBridgeLogger('contract');

export const EXPECTED_SCHEMA_VERSION_MAX = 46;

const MAX_RECORDS_PER_ENTITY = 5;
const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

const KNOWN_BE_COLLECTIONS = new Set<string>([
	'be_budget',
	'be_budgets',
	'be_users',
	'be_master_categories',
	'be_subcategories',
	'be_monthly_subcategory_budgets',
	'be_monthly_subcategory_budget_calculations',
	'be_monthly_budgets',
	'be_monthly_budget_calculations',
	'be_transactions',
	'be_subtransactions',
	'be_transaction_groups',
	'be_transaction_images',
	'be_scheduled_transactions',
	'be_scheduled_subtransactions',
	'be_scheduled_transaction_groups',
	'be_payees',
	'be_payee_locations',
	'be_payee_rename_conditions',
	'be_accounts',
	'be_account_calculations',
	'be_account_mappings',
	'be_money_movements',
	'be_money_movement_groups',
	'be_settings',
	'be_transaction_flags',
	'be_master_category_views',
	'be_subcategory_views',
	'be_monthly_budget_views',
	'be_debt_accounts',
	'be_loan_accounts',
	'be_reconciliations',
	'be_account_calculation_histories',
	'be_onboarding_events',
	'be_onboarding_targets',
	'be_expected_income',
	'be_monthly_account_calculations',
	'be_subtransaction_views',
	'be_transaction_views',
	'be_scheduled_transaction_views'
]);

const KNOWN_GOAL_TYPES = new Set<string>(['TB', 'TBD', 'MF', 'NEED', 'DEBT']);

const KNOWN_SCHEDULED_FREQUENCIES = new Set<string>([
	'Never',
	'Once',
	'Daily',
	'Weekly',
	'EveryOtherWeek',
	'TwiceAMonth',
	'EveryFourWeeks',
	'Monthly',
	'EveryOtherMonth',
	'EveryThreeMonths',
	'EveryFourMonths',
	'SemiAnnually',
	'Yearly',
	'EveryOtherYear'
]);

interface FieldSpec {
	name: string;
	type: 'string' | 'number' | 'boolean';
	required?: boolean;
	pattern?: RegExp;
	patternName?: string;
	requireSlash?: boolean;
}

interface EntityContract {
	fields: FieldSpec[];
	conditionalRequired?: (rec: Record<string, unknown>) => FieldSpec[];
	enumField?: {
		name: string;
		allowed: Set<string>;
	};
}

const ENTITY_CONTRACTS: Record<string, EntityContract> = {
	be_master_categories: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{ name: 'name', type: 'string', required: true },
			{ name: 'is_hidden', type: 'boolean' },
			{ name: 'sortable_index', type: 'number' }
		]
	},
	be_subcategories: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{ name: 'name', type: 'string', required: true },
			{ name: 'is_hidden', type: 'boolean' },
			{ name: 'goal_target_amount', type: 'number' },
			{ name: 'goal_cadence', type: 'number' },
			{ name: 'goal_cadence_frequency', type: 'number' },
			{ name: 'goal_day', type: 'number' },
			{ name: 'goal_needs_whole_amount', type: 'boolean' },
			{ name: 'sortable_index', type: 'number' }
		],
		conditionalRequired: (rec) =>
			!rec.internal_name
				? [{ name: 'entities_master_category_id', type: 'string', required: true }]
				: [],
		enumField: {
			name: 'goal_type',
			allowed: KNOWN_GOAL_TYPES
		}
	},
	be_monthly_subcategory_budgets: {
		fields: [
			{ name: 'id', type: 'string', required: true, requireSlash: true },
			{ name: 'budgeted', type: 'number', required: true }
		]
	},
	be_monthly_subcategory_budget_calculations: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{ name: 'balance', type: 'number', required: true },
			{ name: 'cash_outflows', type: 'number' },
			{ name: 'credit_outflows', type: 'number' },
			{ name: 'goal_under_funded', type: 'number' },
			{ name: 'goal_overall_left', type: 'number' },
			{ name: 'goal_percentage_complete', type: 'number' },
			{ name: 'goal_target', type: 'number' }
		]
	},
	be_monthly_budgets: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{ name: 'income', type: 'number' },
			{ name: 'to_be_budgeted', type: 'number' }
		]
	},
	be_monthly_budget_calculations: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{ name: 'immediate_income', type: 'number' },
			{ name: 'budgeted', type: 'number' },
			{ name: 'cash_outflows', type: 'number' },
			{ name: 'balance', type: 'number' },
			{ name: 'over_spent', type: 'number' },
			{ name: 'available_to_budget', type: 'number' }
		]
	},
	be_transactions: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{
				name: 'date',
				type: 'string',
				required: true,
				pattern: ISO_DATE_PREFIX_RE,
				patternName: 'YYYY-MM-DD'
			},
			{ name: 'amount', type: 'number', required: true },
			{ name: 'entities_subcategory_id', type: 'string' },
			{ name: 'entities_account_id', type: 'string' }
		]
	},
	be_scheduled_transactions: {
		fields: [
			{ name: 'id', type: 'string', required: true },
			{
				name: 'date',
				type: 'string',
				required: true,
				pattern: ISO_DATE_PREFIX_RE,
				patternName: 'YYYY-MM-DD'
			},
			{ name: 'amount', type: 'number', required: true }
		],
		enumField: {
			name: 'frequency',
			allowed: KNOWN_SCHEDULED_FREQUENCIES
		}
	}
};

const reportedDriftKeys = new Set<string>();
let hasProbedCapabilities = false;

export function resetContractValidatorForTests(): void {
	reportedDriftKeys.clear();
	hasProbedCapabilities = false;
}

function reportOnce(key: string, event: string, meta: Record<string, unknown>): void {
	if (reportedDriftKeys.has(key)) return;
	reportedDriftKeys.add(key);
	bridgeLog.warn(event, meta);
}

function actualTypeOf(val: unknown): string {
	if (val === null) return 'null';
	if (Array.isArray(val)) return 'array';
	return typeof val;
}

function validateField(
	entity: string,
	rec: Record<string, unknown>,
	spec: FieldSpec,
	source: string
): void {
	const val = rec[spec.name];
	if (val === undefined || val === null) {
		if (spec.required) {
			reportOnce(`missing:${entity}:${spec.name}`, 'schema.missing_field', {
				entity,
				field: spec.name,
				source
			});
		}
		return;
	}

	const actual = actualTypeOf(val);
	if (actual !== spec.type || (spec.type === 'number' && !Number.isFinite(val))) {
		reportOnce(`type:${entity}:${spec.name}:${actual}`, 'schema.type_mismatch', {
			entity,
			field: spec.name,
			expected: spec.type,
			actual: actual === 'number' ? 'non-finite' : actual,
			source
		});
		return;
	}

	if (spec.type === 'string' && typeof val === 'string') {
		if (spec.pattern && !spec.pattern.test(val)) {
			reportOnce(
				`fmt:${entity}:${spec.name}:${spec.patternName ?? 'regex'}`,
				'schema.format_mismatch',
				{
					entity,
					field: spec.name,
					pattern: spec.patternName ?? 'regex',
					source
				}
			);
		}
		if (spec.requireSlash && !val.includes('/')) {
			reportOnce(`fmt:${entity}:${spec.name}:slash`, 'schema.format_mismatch', {
				entity,
				field: spec.name,
				pattern: 'contains_slash',
				source
			});
		}
	}
}

export function validateSchemaVersion(schemaVersion: number): void {
	if (
		typeof schemaVersion === 'number' &&
		Number.isFinite(schemaVersion) &&
		schemaVersion > EXPECTED_SCHEMA_VERSION_MAX
	) {
		reportOnce(`ver:${schemaVersion}`, 'schema.version_bumped', {
			version: schemaVersion,
			expectedMax: EXPECTED_SCHEMA_VERSION_MAX
		});
	}
}

export function validateCatalogSchema(
	entities: Record<string, unknown> | null | undefined,
	source: string
): void {
	if (!entities || typeof entities !== 'object' || Array.isArray(entities)) return;

	for (const key of Object.keys(entities)) {
		if (key.startsWith('be_') && !KNOWN_BE_COLLECTIONS.has(key)) {
			reportOnce(`unknown_coll:${key}`, 'schema.unknown_collection', {
				collection: key,
				source
			});
		}
	}

	for (const [entityName, contract] of Object.entries(ENTITY_CONTRACTS)) {
		const rawList = entities[entityName];
		if (!Array.isArray(rawList) || rawList.length === 0) continue;

		let sampled = 0;
		for (let i = 0; i < rawList.length; i++) {
			const item = rawList[i];
			if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
			const rec = item as Record<string, unknown>;
			if (rec.is_tombstone === true) continue;

			if (sampled < MAX_RECORDS_PER_ENTITY) {
				sampled++;
				for (const spec of contract.fields) {
					validateField(entityName, rec, spec, source);
				}
				if (contract.conditionalRequired) {
					for (const spec of contract.conditionalRequired(rec)) {
						validateField(entityName, rec, spec, source);
					}
				}
			}

			if (contract.enumField) {
				const enumVal = rec[contract.enumField.name];
				if (enumVal !== undefined && enumVal !== null && enumVal !== '') {
					if (typeof enumVal !== 'string') {
						reportOnce(
							`type:${entityName}:${contract.enumField.name}:${actualTypeOf(enumVal)}`,
							'schema.type_mismatch',
							{
								entity: entityName,
								field: contract.enumField.name,
								expected: 'string',
								actual: actualTypeOf(enumVal),
								source
							}
						);
					} else if (!contract.enumField.allowed.has(enumVal)) {
						reportOnce(
							`enum:${entityName}:${contract.enumField.name}:${enumVal}`,
							'schema.unknown_enum',
							{
								entity: entityName,
								field: contract.enumField.name,
								value: enumVal,
								source
							}
						);
					}
				}
			}
		}
	}
}

export function probeEmberCapabilities(owner: EmberOwner | null): void {
	if (hasProbedCapabilities || !owner) return;

	const budgetSvc = owner.lookup('service:budget');
	const bvm = budgetSvc?.budgetViewModel;
	const em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager;
	if (!bvm || !em) {
		// YNAB budget view model hasn't finished booting yet; try again later
		return;
	}

	hasProbedCapabilities = true;

	const router =
		owner.lookup('service:router') ||
		owner.lookup('service:ynab-router') ||
		owner.lookup('router:main');
	const accountsSvc = owner.lookup('service:accounts');
	const store = getStoreService(owner);
	const hasUndoRedoManager = Boolean(
		em?._sharedLibInstance?.getUndoRedoManager || em?._sharedLibInstance?.undoRedoManager
	);
	const hasTransitionMapManager =
		typeof em?._sharedLibInstance?.transitionMapManager?.transitionTo === 'function';

	const checks: Array<[string, boolean]> = [
		['router.service', Boolean(router)],
		['router.transitionTo', typeof router?.transitionTo === 'function'],
		['router.on', typeof router?.on === 'function'],
		[
			'budget.createCategory',
			typeof budgetSvc?.createCategory === 'function' ||
				(typeof (budgetSvc?.categoriesViewModel || bvm?.categoriesViewModel)
					?.getSubCategoryForCreation === 'function' &&
					typeof em?.budgetSourceCollections?.map?.subCategoriesCollection?.addItem === 'function')
		],
		['budget.deleteCategory', typeof budgetSvc?.deleteCategory === 'function'],
		[
			'bvm.moveMoneyBetweenMonthlySubCategoryBudgets',
			typeof bvm?.moveMoneyBetweenMonthlySubCategoryBudgets === 'function'
		],
		['em.getAllMasterCategories', typeof em?.getAllMasterCategories === 'function'],
		['em.getAllSubCategories', typeof em?.getAllSubCategories === 'function'],
		['em.getSubCategoryById', typeof em?.getSubCategoryById === 'function'],
		['em.getMasterCategoryById', typeof em?.getMasterCategoryById === 'function'],
		['em.budgetSourceCollections', Boolean(em?.budgetSourceCollections?.map)],
		['em.undoRedoManager', hasUndoRedoManager],
		['em.transitionMapManager', hasTransitionMapManager],
		['accounts.jumpToTransaction', typeof accountsSvc?.jumpToTransaction === 'function'],
		['store.service', Boolean(store)]
	];

	let missingCount = 0;
	for (const [capability, ok] of checks) {
		if (!ok) {
			missingCount++;
			reportOnce(`cap:${capability}`, 'bridge.capability_missing', { capability });
		}
	}

	if (missingCount === 0) {
		bridgeLog.debug('capability_probe_ok', { checked: checks.length });
	}
}
