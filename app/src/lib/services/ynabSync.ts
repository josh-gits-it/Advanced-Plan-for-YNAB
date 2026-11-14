import {
	db,
	type CategoryGroup,
	type Category,
	type MonthlyBudget,
	type MonthlyMetadata
} from '../db';

export interface YnabCategory {
	id: string;
	category_group_id: string;
	name: string;
	hidden: boolean;
	deleted: boolean;
	budgeted: number; // milliunits
	activity: number; // milliunits
	balance: number; // milliunits
	goal_type?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	goal_target?: number | null; // milliunits
	goal_creation_month?: string | null; // Format: YYYY-MM-DD
	goal_target_month?: string | null; // Format: YYYY-MM-DD
	goal_target_date?: string | null;
	goal_needs_whole_amount?: boolean | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_snoozed_at?: string | null;
	note?: string | null;
}

export interface YnabCategoryGroup {
	id: string;
	name: string;
	hidden: boolean;
	deleted: boolean;
	categories: YnabCategory[];
}

export interface YnabMonthCategory {
	id: string;
	category_group_id: string;
	name: string;
	budgeted: number; // milliunits
	activity: number; // milliunits
	balance: number; // milliunits
	goal_snoozed_at?: string | null;
}

export interface YnabMonth {
	month: string; // YYYY-MM-DD
	income: number;
	budgeted: number;
	activity: number;
	to_be_budgeted: number;
	categories: YnabMonthCategory[];
}

export interface YnabBudgetDetail {
	id: string;
	name: string;
	category_groups: YnabCategoryGroup[];
	categories?: YnabCategory[];
	months: YnabMonth[];
}

export interface YnabBudgetResponse {
	data: {
		budget?: YnabBudgetDetail;
		plan?: YnabBudgetDetail;
		server_knowledge: number;
	};
}

/**
 * Ingests a YNAB GET /plans/{plan_id} payload into IndexedDB (Dexie).
 * Flattens the hierarchical groups and months arrays.
 */
export async function ingestYnabBudget(
	payload: YnabBudgetResponse | null | undefined
): Promise<void> {
	const planData = payload?.data?.plan || payload?.data?.budget;
	if (!payload || !payload.data || !planData) {
		throw new Error('Invalid YNAB plan details payload');
	}
	const { id: budgetId, category_groups, months } = planData;
	const currentBudgetId = budgetId || 'mock_budget';
	const categoryGroups = category_groups || [];
	const apiMonths = months || [];

	await db.transaction(
		'rw',
		[db.category_groups, db.categories, db.monthly_budgets, db.monthly_metadata],
		async () => {
			// 1. Process category groups
			const groupsToPut: CategoryGroup[] = [];
			const categoriesToPut: Category[] = [];

			let groupIdx = 0;
			for (const group of categoryGroups) {
				if (!group || !group.id) {
					continue;
				}

				const groupName = group.name || '';
				// Skip special YNAB system groups (like internal Master Group containing Ready to Assign)
				if (groupName.startsWith('Internal')) {
					continue;
				}

				groupsToPut.push({
					group_id: group.id,
					budget_id: currentBudgetId,
					name: groupName || 'Unnamed Group',
					hidden: !!group.hidden,
					deleted: !!group.deleted,
					sort_order: groupIdx++
				});
			}

			const flatCategories = planData.categories;
			let catIdx = 0;

			if (flatCategories && Array.isArray(flatCategories) && flatCategories.length > 0) {
				for (const category of flatCategories) {
					if (!category || !category.id) {
						continue;
					}

					// Only import categories that belong to non-internal groups we are importing
					const groupExists = groupsToPut.some((g) => g.group_id === category.category_group_id);
					if (!groupExists) {
						continue;
					}

					categoriesToPut.push({
						category_id: category.id,
						budget_id: currentBudgetId,
						name: category.name || 'Unnamed Category',
						group_id: category.category_group_id,
						hidden: !!category.hidden,
						deleted: !!category.deleted,
						goal_type: category.goal_type || null,
						goal_target: category.goal_target ? category.goal_target / 1000 : null, // Convert from milliunits to float dollars
						goal_creation_month: category.goal_creation_month || null,
						goal_target_month: category.goal_target_month || category.goal_target_date || null,
						goal_needs_whole_amount: category.goal_needs_whole_amount || false,
						goal_cadence: category.goal_cadence !== undefined ? category.goal_cadence : null,
						goal_cadence_frequency:
							category.goal_cadence_frequency !== undefined
								? category.goal_cadence_frequency
								: null,
						goal_snoozed_at: category.goal_snoozed_at || null,
						note: category.note || null,
						sort_order: catIdx++
					});
				}
			} else {
				// Fallback: extract from nested groups (used by mock generator and some older APIs)
				for (const group of categoryGroups) {
					if (!group || !group.id) {
						continue;
					}

					const groupExists = groupsToPut.some((g) => g.group_id === group.id);
					if (!groupExists) {
						continue;
					}

					if (group.categories && Array.isArray(group.categories)) {
						for (const category of group.categories) {
							if (!category || !category.id) {
								continue;
							}

							categoriesToPut.push({
								category_id: category.id,
								budget_id: currentBudgetId,
								name: category.name || 'Unnamed Category',
								group_id: group.id,
								hidden: !!category.hidden,
								deleted: !!category.deleted,
								goal_type: category.goal_type || null,
								goal_target: category.goal_target ? category.goal_target / 1000 : null, // Convert from milliunits to float dollars
								goal_creation_month: category.goal_creation_month || null,
								goal_target_month: category.goal_target_month || category.goal_target_date || null,
								goal_needs_whole_amount: category.goal_needs_whole_amount || false,
								goal_cadence: category.goal_cadence !== undefined ? category.goal_cadence : null,
								goal_cadence_frequency:
									category.goal_cadence_frequency !== undefined
										? category.goal_cadence_frequency
										: null,
								goal_snoozed_at: category.goal_snoozed_at || null,
								note: category.note || null,
								sort_order: catIdx++
							});
						}
					}
				}
			}

			await db.category_groups.bulkPut(groupsToPut);
			await db.categories.bulkPut(categoriesToPut);

			// 4. Process monthly budgets
			const budgetsToPut: MonthlyBudget[] = [];

			for (const month of apiMonths) {
				if (!month || !month.month) {
					continue;
				}
				const monthDateStr = month.month; // e.g. "2026-01-01"

				if (month.categories && Array.isArray(month.categories)) {
					for (const mCat of month.categories) {
						if (!mCat || !mCat.id) {
							continue;
						}

						// Convert milliunits to dollars (divide by 1000)
						const budgeted = (mCat.budgeted || 0) / 1000;
						const activity = (mCat.activity || 0) / 1000;
						const balance = (mCat.balance || 0) / 1000;

						budgetsToPut.push({
							category_id: mCat.id,
							budget_id: currentBudgetId,
							month: monthDateStr,
							budgeted,
							activity,
							balance,
							goal_snoozed_at: mCat.goal_snoozed_at || null
						});
					}
				}
			}

			await db.monthly_budgets.bulkPut(budgetsToPut);

			// 5. Process monthly metadata
			const metadataToPut: MonthlyMetadata[] = [];
			for (const month of apiMonths) {
				if (!month || !month.month) {
					continue;
				}
				metadataToPut.push({
					id: `${currentBudgetId}_${month.month}`,
					budget_id: currentBudgetId,
					month: month.month,
					income: (month.income || 0) / 1000,
					to_be_budgeted: (month.to_be_budgeted || 0) / 1000
				});
			}
			await db.monthly_metadata.bulkPut(metadataToPut);
		}
	);
}

/**
 * Programmatically generates a highly realistic, mathematically consistent YNAB JSON structure.
 * Balance tracking: Month N Balance = Month (N-1) Balance + Budgeted + Activity
 */
export function generateMockYnabResponse(): YnabBudgetResponse {
	const months: string[] = [];
	const startYear = 2011;
	for (let y = 0; y < 20; y++) {
		const year = startYear + y;
		for (let m = 1; m <= 12; m++) {
			const monthStr = `${year}-${String(m).padStart(2, '0')}-01`;
			months.push(monthStr);
		}
	}

	const categoryGroups = [
		{
			id: 'g1',
			name: 'Immediate Obligations',
			hidden: false,
			deleted: false,
			categories: [
				{
					id: 'c1',
					name: 'Rent/Mortgage',
					baseBudget: 1400,
					baseActivity: -1400,
					goal_type: 'NEED',
					goal_target: 1400,
					goal_creation_month: '2026-01-01'
				},
				{
					id: 'c2',
					name: 'Electric Bill',
					baseBudget: 120,
					baseActivity: -110,
					goal_type: 'MF',
					goal_target: 120,
					goal_creation_month: '2026-01-01'
				},
				{
					id: 'c3',
					name: 'Water & Gas',
					baseBudget: 75,
					baseActivity: -68,
					goal_type: 'MF',
					goal_target: 75,
					goal_creation_month: '2026-01-01'
				},
				{
					id: 'c4',
					name: 'Internet & Phone',
					baseBudget: 95,
					baseActivity: -95,
					goal_type: 'NEED',
					goal_target: 95,
					goal_creation_month: '2026-01-01',
					goal_needs_whole_amount: true
				}
			]
		},
		{
			id: 'g2',
			name: 'True Expenses',
			hidden: false,
			deleted: false,
			categories: [
				{
					id: 'c5',
					name: 'Groceries',
					baseBudget: 500,
					baseActivity: -460,
					goal_type: 'NEED',
					goal_target: 500,
					goal_creation_month: '2026-01-01'
				},
				{
					id: 'c6',
					name: 'Auto Insurance',
					baseBudget: 110,
					baseActivity: 0,
					goal_type: 'TB',
					goal_target: 660,
					goal_creation_month: '2026-01-01'
				}, // accumulates for big payment
				{
					id: 'c7',
					name: 'Medical/Health',
					baseBudget: 60,
					baseActivity: -20,
					goal_type: 'MF',
					goal_target: 60,
					goal_creation_month: '2026-01-01'
				}
			]
		},
		{
			id: 'g3',
			name: 'Quality of Life',
			hidden: false,
			deleted: false,
			categories: [
				{
					id: 'c8',
					name: 'Dining Out',
					baseBudget: 180,
					baseActivity: -195,
					goal_type: 'NEED',
					goal_target: 180,
					goal_creation_month: '2026-01-01'
				}, // sometimes overspends
				{
					id: 'c9',
					name: 'Coffee Shops',
					baseBudget: 45,
					baseActivity: -42,
					goal_type: 'NEED',
					goal_target: 45,
					goal_creation_month: '2026-01-01',
					goal_snoozed_at: '2026-06-22T00:00:00Z'
				},
				{
					id: 'c10',
					name: 'Gym Membership',
					baseBudget: 55,
					baseActivity: -55,
					goal_type: 'NEED',
					goal_target: 55,
					goal_creation_month: '2026-01-01'
				}
			]
		},
		{
			id: 'g4',
			name: 'Savings & Goals',
			hidden: false,
			deleted: false,
			categories: [
				{
					id: 'c11',
					name: 'Emergency Fund',
					baseBudget: 250,
					baseActivity: 0,
					goal_type: 'TB',
					goal_target: 5000,
					goal_creation_month: '2026-01-01'
				},
				{
					id: 'c12',
					name: 'Vacation 2026',
					baseBudget: 150,
					baseActivity: 0,
					goal_type: 'TBD',
					goal_target: 1800,
					goal_creation_month: '2026-01-01',
					goal_target_month: '2026-12-01'
				}
			]
		}
	];

	// Keep track of accumulated balances for each category
	const categoryBalances: Record<string, number> = {};

	const apiMonths: YnabMonth[] = months.map((mStr, mIdx) => {
		const monthCategories: YnabMonthCategory[] = [];

		let totalBudgetedMilliunits = 0;
		let totalActivityMilliunits = 0;

		for (const group of categoryGroups) {
			for (const cat of group.categories) {
				const prevBalance = Math.max(0, categoryBalances[cat.id] || 0);

				// Introduce slight variations per month to make the data look extremely alive and organic
				let budgeted = cat.baseBudget;
				let activity = cat.baseActivity;

				const monthOfYear = mIdx % 12; // 0 = Jan, 11 = Dec
				if (monthOfYear === 2) {
					// Month 3 variation (e.g. higher electric bill in spring, minor groceries bump)
					if (cat.id === 'c2') {
						budgeted = 140;
						activity = -135;
					}
					if (cat.id === 'c5') {
						activity = -510;
					} // Groceries overspend!
				} else if (monthOfYear === 4) {
					// Month 5 variation (e.g. gym promo, vacation savings bump)
					if (cat.id === 'c12') {
						budgeted = 300;
					}
					if (cat.id === 'c8') {
						activity = -220;
					} // Dining out spree
				} else if (monthOfYear === 11) {
					// Month 12: Pay the Auto Insurance bill ($660 paid after accumulating 6 months)
					if (cat.id === 'c6') {
						activity = -660;
					}
				}

				if (cat.id === 'c9' && mStr.startsWith('2026-06')) {
					budgeted = 0;
					activity = 0;
				}

				const balance = prevBalance + budgeted + activity;
				categoryBalances[cat.id] = balance;

				totalBudgetedMilliunits += budgeted * 1000;
				totalActivityMilliunits += activity * 1000;

				monthCategories.push({
					id: cat.id,
					category_group_id: group.id,
					name: cat.name,
					budgeted: budgeted * 1000,
					activity: activity * 1000,
					balance: balance * 1000,
					goal_snoozed_at:
						cat.id === 'c9' && mStr.startsWith('2026-06') ? '2026-06-05T04:10:58.339Z' : null
				});
			}
		}

		return {
			month: mStr,
			income: 4000 * 1000,
			budgeted: totalBudgetedMilliunits,
			activity: totalActivityMilliunits,
			to_be_budgeted: 450 * 1000,
			categories: monthCategories
		};
	});

	// Build the static category list that matches the structure of YnabCategory
	const apiCategoryGroups: YnabCategoryGroup[] = categoryGroups.map((group) => {
		return {
			id: group.id,
			name: group.name,
			hidden: group.hidden,
			deleted: group.deleted,
			categories: group.categories.map((cat) => {
				const anyCat = cat as {
					id: string;
					name: string;
					baseBudget: number;
					baseActivity: number;
					goal_type?: string | null;
					goal_target?: number | null;
					goal_creation_month?: string | null;
					goal_target_month?: string | null;
					goal_needs_whole_amount?: boolean | null;
				};
				const finalBalance = categoryBalances[anyCat.id] || 0;
				return {
					id: anyCat.id,
					category_group_id: group.id,
					name: anyCat.name,
					hidden: false,
					deleted: false,
					budgeted: anyCat.baseBudget * 1000,
					activity: anyCat.baseActivity * 1000,
					balance: finalBalance * 1000,
					goal_type: (anyCat.goal_type as 'TB' | 'TBD' | 'MF' | 'NEED' | null) || null,
					goal_target: anyCat.goal_target ? anyCat.goal_target * 1000 : null, // Store as milliunits in API mock
					goal_creation_month: anyCat.goal_creation_month || null,
					goal_target_month: anyCat.goal_target_month || null,
					goal_needs_whole_amount: anyCat.goal_needs_whole_amount || false
				};
			})
		};
	});

	return {
		data: {
			budget: {
				id: 'mock-ynab-budget-id',
				name: 'Personal Budget (Mock)',
				category_groups: apiCategoryGroups,
				months: apiMonths
			},
			server_knowledge: 0
		}
	};
}
