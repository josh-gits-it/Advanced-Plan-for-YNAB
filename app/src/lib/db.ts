import Dexie, { type Table } from 'dexie';
import { createLogger } from '$lib/services/logger';

const log = createLogger('db');

export interface CategoryGroup {
	group_id: string;
	budget_id?: string;
	name: string;
	hidden: boolean;
	deleted: boolean;
	sort_order?: number;
}

export interface Category {
	category_id: string;
	budget_id?: string;
	name: string;
	group_id: string;
	category_group_id?: string;
	master_category_id?: string;
	type?: string;
	hidden: boolean;
	deleted: boolean;
	sort_order?: number;
	goal_type?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	goal_target?: number | null; // Stored in standard float dollars (e.g. 150.00)
	goal_creation_month?: string | null; // Format: YYYY-MM-DD
	goal_created_on?: string | null; // Format: YYYY-MM-DD
	goal_target_month?: string | null; // Format: YYYY-MM-DD
	goal_needs_whole_amount?: boolean | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_day?: number | null;
	goal_snoozed_at?: string | null;
	note?: string | null;
}

export interface MonthlyBudget {
	category_id: string;
	budget_id?: string;
	month: string; // Format: YYYY-MM-DD
	budgeted: number; // Stored as currency float (e.g. 150.50) for direct grid binding
	activity: number; // Stored as currency float
	balance: number; // Stored as currency float

	// Native YNAB calculated fields from be_monthly_subcategory_budget_calculations
	goal_under_funded?: number | null;
	goal_overall_left?: number | null;
	goal_percentage_complete?: number | null;
	goal_target?: number | null;
	goal_overall_funded?: number | null;
	goal_snoozed_at?: string | null;

	// Cash/Credit spending details for YNAB-native Available Balance breakdown
	cash_outflows?: number | null;
	credit_outflows?: number | null;
}

export interface Transaction {
	id: string;
	budget_id?: string;
	category_id: string; // From entities_subcategory_id
	date: string; // From date (YYYY-MM-DD)
	amount: number; // Stored as currency float (divided by 1000)
	payee: string; // From payee_name, imported_payee, or transfer
	payee_id?: string | null;
	memo: string; // From memo
	transfer_account_id?: string | null;
	deleted: boolean; // From is_tombstone
	account_id?: string | null; // From entities_account_id
	accountId?: string | null;
	accountName?: string | null;
	account_name?: string | null;
	is_pending?: boolean;
	matched_transaction_id?: string | null;
	source?: string | null;
	ynab_id?: string | null;
	frequency?: string | null;
	upcoming_instances?: string[];
}

export interface Subtransaction {
	id: string;
	budget_id?: string;
	transaction_id: string; // From entities_transaction_id
	category_id: string; // From entities_subcategory_id
	amount: number; // Stored as currency float (divided by 1000)
	memo: string; // From memo
	deleted: boolean; // From is_tombstone
}

export interface MonthlyMetadata {
	id?: string; // Primary key: `${budget_id}_${month}`
	budget_id?: string;
	month: string; // Format: YYYY-MM-DD
	income: number; // Inflow this month (float dollars)
	to_be_budgeted: number; // YNAB RTA this month (float dollars)

	immediate_income?: number;
	budgeted?: number;
	cash_outflows?: number;
	balance?: number;
	over_spent?: number;
	available_to_budget?: number;
	note?: string | null;
}

export interface SyncQueueItem {
	id?: number;
	budget_id?: string;
	category_id: string;
	month: string; // Format: YYYY-MM-DD for budgets, "target" for target config updates
	budgeted?: number; // Optional for target config updates
	movement_amount?: number; // The delta between old and new budgeted value
	status: 'pending' | 'syncing' | 'failed';
	timestamp: number;
	errorMessage?: string;
	operation_type?: string;

	// Goal / target config updates (optional)
	goal_type?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	goal_target?: number | null; // Stored in standard float dollars (e.g. 150.00)
	goal_created_on?: string | null; // Format: YYYY-MM-DD
	goal_target_month?: string | null; // Format: YYYY-MM-DD
	goal_needs_whole_amount?: boolean | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_day?: number | null;
	goal_snoozed_at?: string | null;
	note?: string | null;
	category_name?: string | null;
	category_group_id?: string | null;
	is_hidden?: boolean;
}

export function isBudgetAssignmentItem(item: SyncQueueItem): boolean {
	if (!item) return false;
	return item.operation_type
		? item.operation_type === 'budget'
		: /^\d{4}-\d{2}-\d{2}$/.test(item.month);
}

export interface CustomSortOrder {
	budget_id: string;
	item_id: string; // group_id or category_id
	sort_order: number;
}

export class AdvancedPlanDB extends Dexie {
	category_groups!: Table<CategoryGroup>;
	categories!: Table<Category>;
	monthly_budgets!: Table<MonthlyBudget>;
	monthly_metadata!: Table<MonthlyMetadata>;
	sync_queue!: Table<SyncQueueItem>;
	custom_sort_orders!: Table<CustomSortOrder>;
	transactions!: Table<Transaction>;
	subtransactions!: Table<Subtransaction>;
	scheduled_transactions!: Table<Transaction>;
	scheduled_subtransactions!: Table<Subtransaction>;

	constructor() {
		super('AdvancedPlanDB', { chromeTransactionDurability: 'relaxed' });
		// Upgrade schema version to 4 to register transactions and subtransactions tables
		this.version(4).stores({
			category_groups: 'group_id',
			categories: 'category_id, group_id',
			monthly_budgets: '[category_id+month], category_id, month',
			sync_queue: '++id, status, [category_id+month]',
			monthly_metadata: 'month',
			custom_sort_orders: '[budget_id+item_id], budget_id',
			transactions: 'id, category_id, date',
			subtransactions: 'id, transaction_id, category_id'
		});
		// Upgrade schema version to 5 to register scheduled transactions and subtransactions tables
		this.version(5).stores({
			category_groups: 'group_id',
			categories: 'category_id, group_id',
			monthly_budgets: '[category_id+month], category_id, month',
			sync_queue: '++id, status, [category_id+month]',
			monthly_metadata: 'month',
			custom_sort_orders: '[budget_id+item_id], budget_id',
			transactions: 'id, category_id, date',
			subtransactions: 'id, transaction_id, category_id',
			scheduled_transactions: 'id, category_id, date',
			scheduled_subtransactions: 'id, transaction_id, category_id'
		});
		// Version 6: Safely drops the legacy monthly_metadata store (keyed by 'month') so v7 can recreate it with 'id'
		this.version(6).stores({
			monthly_metadata: null
		});
		// Version 7: Registers multi-budget partitioning and compound indexes across all stores
		this.version(7)
			.stores({
				category_groups: 'group_id, budget_id',
				categories: 'category_id, group_id, budget_id',
				monthly_budgets: '[category_id+month], budget_id, [budget_id+month], category_id, month',
				sync_queue: '++id, status, [category_id+month], budget_id',
				monthly_metadata: 'id, budget_id, month, [budget_id+month]',
				custom_sort_orders: '[budget_id+item_id], budget_id',
				transactions: 'id, category_id, date, budget_id, [budget_id+date]',
				subtransactions: 'id, transaction_id, category_id, budget_id',
				scheduled_transactions: 'id, category_id, date, budget_id, [budget_id+date]',
				scheduled_subtransactions: 'id, transaction_id, category_id, budget_id'
			})
			.upgrade(async (tx) => {
				const fallbackBudgetId =
					(typeof localStorage !== 'undefined' &&
						(localStorage.getItem('ynab_active_budget_id') ||
							localStorage.getItem('ynab_budget_id'))) ||
					'';
				if (fallbackBudgetId) {
					await Promise.all([
						tx
							.table('category_groups')
							.toCollection()
							.modify((g: CategoryGroup) => {
								if (!g.budget_id) g.budget_id = fallbackBudgetId;
							}),
						tx
							.table('categories')
							.toCollection()
							.modify((c: Category) => {
								if (!c.budget_id) c.budget_id = fallbackBudgetId;
							}),
						tx
							.table('monthly_budgets')
							.toCollection()
							.modify((b: MonthlyBudget) => {
								if (!b.budget_id) b.budget_id = fallbackBudgetId;
							}),
						tx
							.table('transactions')
							.toCollection()
							.modify((t: Transaction) => {
								if (!t.budget_id) t.budget_id = fallbackBudgetId;
							}),
						tx
							.table('subtransactions')
							.toCollection()
							.modify((st: Subtransaction) => {
								if (!st.budget_id) st.budget_id = fallbackBudgetId;
							}),
						tx
							.table('scheduled_transactions')
							.toCollection()
							.modify((st: Transaction) => {
								if (!st.budget_id) st.budget_id = fallbackBudgetId;
							}),
						tx
							.table('scheduled_subtransactions')
							.toCollection()
							.modify((sst: Subtransaction) => {
								if (!sst.budget_id) sst.budget_id = fallbackBudgetId;
							}),
						tx
							.table('sync_queue')
							.toCollection()
							.modify((sq: SyncQueueItem) => {
								if (!sq.budget_id) sq.budget_id = fallbackBudgetId;
							})
					]);
				}
			});
		// Version 8: Prune redundant single-column indexes that duplicate compound prefixes or are unused
		this.version(8).stores({
			category_groups: 'group_id, budget_id',
			categories: 'category_id, group_id, budget_id',
			monthly_budgets: '[category_id+month], [budget_id+month]',
			sync_queue: '++id, status, [category_id+month], budget_id',
			monthly_metadata: 'id, [budget_id+month]',
			custom_sort_orders: '[budget_id+item_id], budget_id',
			transactions: 'id, date, [budget_id+date]',
			subtransactions: 'id, transaction_id, budget_id',
			scheduled_transactions: 'id, budget_id, date',
			scheduled_subtransactions: 'id, transaction_id, budget_id'
		});
	}
}

export const db = new AdvancedPlanDB();

// One-time cleanup of legacy orphaned database to save disk space without running on every boot
if (typeof localStorage !== 'undefined' && !localStorage.getItem('ynab_cleaned_companion_db')) {
	Dexie.delete('YNABCompanionDB').finally(() => {
		try {
			localStorage.setItem('ynab_cleaned_companion_db', 'true');
		} catch {
			// Ignore storage errors
		}
	});
}

export async function wipeDatabase() {
	log.warn('db.wipe_started');
	await db.transaction(
		'rw',
		[
			db.category_groups,
			db.categories,
			db.monthly_budgets,
			db.monthly_metadata,
			db.sync_queue,
			db.custom_sort_orders,
			db.transactions,
			db.subtransactions,
			db.scheduled_transactions,
			db.scheduled_subtransactions
		],
		async () => {
			await db.category_groups.clear();
			await db.categories.clear();
			await db.monthly_budgets.clear();
			await db.monthly_metadata.clear();
			await db.sync_queue.clear();
			await db.custom_sort_orders.clear();
			await db.transactions.clear();
			await db.subtransactions.clear();
			await db.scheduled_transactions.clear();
			await db.scheduled_subtransactions.clear();
		}
	);
	log.debug('db.wipe_complete');
}
