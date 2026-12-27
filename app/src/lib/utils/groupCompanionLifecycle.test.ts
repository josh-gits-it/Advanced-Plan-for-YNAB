import { describe, expect, it } from 'vitest';
import type { Category } from '$lib/db';
import {
	formatCategoryNote,
	getGroupBudgetEvents,
	getGroupCompanionSettings,
	parseCategoryNote
} from '$lib/utils';
import {
	buildCategoryJoinGroupMutation,
	buildCategoryLeaveGroupMutation,
	buildGroupActiveEventAmountSyncMutations,
	buildGroupTransitionReconcileMutations,
	buildInheritedGroupNoteForNewCategory
} from './groupCompanionLifecycle';

function makeCat(id: string, groupId: string, overrides: Partial<Category> = {}): Category {
	return {
		category_id: id,
		name: id,
		group_id: groupId,
		hidden: false,
		deleted: false,
		...overrides
	};
}

const GROUP_A_NOTE = formatCategoryNote('', {
	events: [{ type: 'active', month: '2026-12', amount: 500 }],
	groupNote: 'Shared Bills',
	groupTargetType: 'MF',
	groupTargetAmount: 600,
	groupTargetCreatedOn: '2026-01-01'
});

const GROUP_B_NOTE = formatCategoryNote('', {
	events: [{ type: 'active', month: '2026-12', amount: 400 }],
	groupNote: 'Fun Money',
	groupTargetType: 'CAPPED_MF',
	groupTargetAmount: 200,
	groupTargetCap: 600,
	groupTargetCadence: 1,
	groupTargetCreatedOn: '2026-06-01'
});

describe('getGroupCompanionSettings & getGroupBudgetEvents voting', () => {
	it('prevents frankentargets by choosing an entire group target tuple atomically', () => {
		const cats = [
			makeCat('c1', 'g1', { note: GROUP_B_NOTE }),
			makeCat('c2', 'g1', { note: GROUP_B_NOTE }),
			makeCat('c3', 'g1', {
				note: formatCategoryNote('', {
					events: [],
					groupTargetType: 'TBD',
					groupTargetAmount: 999,
					groupTargetMonth: '2027-08-01',
					groupTargetDay: 15
				})
			})
		];

		const settings = getGroupCompanionSettings(cats);
		expect(settings.groupTargetType).toBe('CAPPED_MF');
		expect(settings.groupTargetAmount).toBe(200);
		expect(settings.groupTargetCap).toBe(600);
		// Must NOT leak groupTargetMonth or groupTargetDay from the minority outlier
		expect(settings.groupTargetMonth).toBeNull();
		expect(settings.groupTargetDay).toBeUndefined();
	});

	it('prevents a single moved-in outlier from hijacking a plain group', () => {
		const cats = [
			makeCat('p1', 'plain', { note: null }),
			makeCat('p2', 'plain', { note: 'just a user note' }),
			makeCat('p3', 'plain', { note: null }),
			makeCat('outlier', 'plain', { note: GROUP_A_NOTE })
		];

		const settings = getGroupCompanionSettings(cats);
		expect(settings.groupTargetType).toBeNull();
		expect(settings.groupNote).toBe('');
		expect(getGroupBudgetEvents(cats)).toEqual([]);
	});

	it('preserves active group settings on a 1-vs-1 tie with a newly added blank category', () => {
		const cats = [makeCat('a1', 'g1', { note: GROUP_A_NOTE }), makeCat('a2', 'g1', { note: null })];

		const settings = getGroupCompanionSettings(cats);
		expect(settings.groupTargetType).toBe('MF');
		expect(settings.groupTargetAmount).toBe(600);
		expect(settings.groupNote).toBe('Shared Bills');
		expect(getGroupBudgetEvents(cats)).toEqual([{ type: 'active', month: '2026-12', amount: 500 }]);
	});
});

describe('groupCompanionLifecycle helpers', () => {
	it('inherits group note, events, and target for a newly created category', () => {
		const note = buildInheritedGroupNoteForNewCategory([
			makeCat('a1', 'gA', { note: GROUP_A_NOTE }),
			makeCat('a2', 'gA', { note: GROUP_A_NOTE })
		]);
		expect(note).not.toBeNull();
		const parsed = parseCategoryNote(note);
		expect(parsed.settings.groupNote).toBe('Shared Bills');
		expect(parsed.settings.events).toEqual([{ type: 'active', month: '2026-12', amount: 500 }]);
		expect(parsed.settings.groupTargetType).toBe('MF');
		expect(parsed.settings.groupTargetAmount).toBe(600);
	});

	it('strips old group metadata and restores saved native target when moving to a plain group', () => {
		const movedNote = formatCategoryNote('Personal note', {
			events: [{ type: 'active', month: '2026-12', amount: 500 }],
			groupNote: 'Shared Bills',
			groupTargetType: 'MF',
			groupTargetAmount: 600,
			savedTargetBeforeGroup: {
				kind: 'native',
				goalType: 'MF',
				goalTarget: 120,
				goalNeedsWholeAmount: false
			}
		});
		const movedCat = makeCat('a1', 'plain', { note: movedNote, goal_type: null });
		const plainSiblings = [makeCat('p1', 'plain'), makeCat('p2', 'plain')];

		const mut = buildCategoryJoinGroupMutation(movedCat, plainSiblings, {
			stripPreviousGroup: true
		});
		expect(mut).not.toBeNull();
		const parsed = parseCategoryNote(mut?.note?.value);
		expect(parsed.userNote).toBe('Personal note');
		expect(parsed.settings.events).toEqual([]);
		expect(parsed.settings.groupNote).toBeUndefined();
		expect(parsed.settings.groupTargetType).toBeUndefined();
		expect(parsed.settings.savedTargetBeforeGroup).toBeUndefined();
		expect(mut?.target).toEqual({
			goalType: 'MF',
			goalTarget: 120,
			goalTargetMonth: null,
			goalNeedsWholeAmount: false,
			goalCadence: null,
			goalCadenceFrequency: null,
			goalDay: null,
			goalCreatedOn: null
		});
	});

	it('snapshots and clears a live native target when moved into a group-targeted group', () => {
		const incoming = makeCat('cNew', 'gB', {
			note: 'Keep this',
			goal_type: 'NEED',
			goal_target: 75,
			goal_cadence: 1,
			goal_cadence_frequency: 1,
			goal_needs_whole_amount: true
		});
		const destSiblings = [makeCat('b1', 'gB', { note: GROUP_B_NOTE })];

		const mut = buildCategoryJoinGroupMutation(incoming, destSiblings, {
			stripPreviousGroup: true
		});
		expect(mut).not.toBeNull();
		expect(mut?.target?.goalType).toBeNull();
		const parsed = parseCategoryNote(mut?.note?.value);
		expect(parsed.userNote).toBe('Keep this');
		expect(parsed.settings.groupTargetType).toBe('CAPPED_MF');
		expect(parsed.settings.groupTargetCap).toBe(600);
		expect(parsed.settings.savedTargetBeforeGroup).toEqual({
			kind: 'native',
			goalType: 'NEED',
			goalTarget: 75,
			goalTargetMonth: null,
			goalNeedsWholeAmount: true,
			goalCadence: 1,
			goalCadenceFrequency: 1,
			goalDay: null,
			goalCreatedOn: null
		});
	});

	it('strips settings and restores saved target when hiding one category, but preserves settings when hiding the last active category', () => {
		const catNote = formatCategoryNote('', {
			events: [{ type: 'active', month: '2026-12', amount: 500 }],
			groupNote: 'Shared Bills',
			groupTargetType: 'MF',
			groupTargetAmount: 600,
			savedTargetBeforeGroup: {
				kind: 'custom',
				customTarget: { type: 'CAPPED_MF', cadence: 'monthly', amount: 50, cap: 200 }
			}
		});
		const catA = makeCat('a1', 'gA', { note: catNote });
		const catB = makeCat('a2', 'gA', { note: GROUP_A_NOTE });

		// Last active category (whole-group hide): no strip
		expect(buildCategoryLeaveGroupMutation(catA, [])).toBeNull();

		// Single category hide while sibling remains: strip + restore custom target
		const mut = buildCategoryLeaveGroupMutation(catA, [catB]);
		expect(mut).not.toBeNull();
		const parsed = parseCategoryNote(mut?.note?.value);
		expect(parsed.settings.events).toEqual([]);
		expect(parsed.settings.groupTargetType).toBeUndefined();
		expect(parsed.settings.savedTargetBeforeGroup).toBeUndefined();
		expect(parsed.settings.customTarget).toEqual({
			type: 'CAPPED_MF',
			cadence: 'monthly',
			amount: 50,
			cap: 200
		});
	});

	it('syncs explicit active event amounts on both old and new groups during a move and is idempotent', () => {
		const catA = makeCat('a1', 'gB', { note: GROUP_A_NOTE }); // moved from gA -> gB
		const catB = makeCat('a2', 'gA', { note: GROUP_A_NOTE }); // remains in gA
		const catC = makeCat('b1', 'gB', { note: GROUP_B_NOTE }); // already in gB

		const budgeted: Record<string, number> = {
			'a1_2026-12-01': 200,
			'a2_2026-12-01': 300,
			'b1_2026-12-01': 400
		};
		const getBudgeted = (id: string, m: string) => budgeted[`${id}_${m}`] ?? 0;

		const muts = buildGroupTransitionReconcileMutations(
			{
				createdIds: [],
				moved: [{ categoryId: 'a1', oldGroupId: 'gA', newGroupId: 'gB' }],
				hidden: [],
				unhidden: [],
				deleted: []
			},
			[catA, catB, catC],
			'2026-12',
			getBudgeted
		);

		const byId = new Map(muts.map((m) => [m.categoryId, m]));
		// Old group gA drops 500 -> 300
		expect(parseCategoryNote(byId.get('a2')?.note?.value).settings.events).toEqual([
			{ type: 'active', month: '2026-12', amount: 300 }
		]);
		// Moved catA inherits gB target/note and synced total 400 + 200 = 600
		const parsedA = parseCategoryNote(byId.get('a1')?.note?.value);
		expect(parsedA.settings.groupTargetType).toBe('CAPPED_MF');
		expect(parsedA.settings.groupNote).toBe('Fun Money');
		expect(parsedA.settings.events).toEqual([{ type: 'active', month: '2026-12', amount: 600 }]);
		// Existing gB catC updates 400 -> 600
		expect(parseCategoryNote(byId.get('b1')?.note?.value).settings.events).toEqual([
			{ type: 'active', month: '2026-12', amount: 600 }
		]);

		// Idempotency: re-running event sync after applying mutations produces []
		const updatedGAcats = [makeCat('a2', 'gA', { note: byId.get('a2')?.note?.value })];
		const updatedGBcats = [
			makeCat('a1', 'gB', { note: byId.get('a1')?.note?.value }),
			makeCat('b1', 'gB', { note: byId.get('b1')?.note?.value })
		];
		expect(buildGroupActiveEventAmountSyncMutations(updatedGAcats, '2026-12', getBudgeted)).toEqual(
			[]
		);
		expect(buildGroupActiveEventAmountSyncMutations(updatedGBcats, '2026-12', getBudgeted)).toEqual(
			[]
		);
	});

	it('strips prior group metadata and restores saved target when moved into an empty group', () => {
		const movedNote = formatCategoryNote('User text', {
			events: [{ type: 'active', month: '2026-12', amount: 500 }],
			groupNote: 'Old Group',
			groupTargetType: 'MF',
			groupTargetAmount: 500,
			savedTargetBeforeGroup: {
				kind: 'native',
				goalType: 'TB',
				goalTarget: 250,
				goalNeedsWholeAmount: false
			}
		});
		const cat = makeCat('a1', 'emptyGroup', { note: movedNote, goal_type: null });

		const mut = buildCategoryJoinGroupMutation(cat, [], { stripPreviousGroup: true });
		expect(mut).not.toBeNull();
		const parsed = parseCategoryNote(mut?.note?.value);
		expect(parsed.userNote).toBe('User text');
		expect(parsed.settings.events).toEqual([]);
		expect(parsed.settings.groupNote).toBeUndefined();
		expect(parsed.settings.groupTargetType).toBeUndefined();
		expect(parsed.settings.savedTargetBeforeGroup).toBeUndefined();
		expect(mut?.target?.goalType).toBe('TB');
		expect(mut?.target?.goalTarget).toBe(250);
	});
});
