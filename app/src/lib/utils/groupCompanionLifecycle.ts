import type { Category } from '$lib/db';
import {
	formatCategoryNote,
	getGroupBudgetEvents,
	getGroupCompanionSettings,
	parseCategoryNote,
	snapshotCategoryTarget,
	stripGroupCompanionSettings,
	type CompanionSettings,
	type GroupBudgetEvent,
	type GroupCompanionSettings
} from '$lib/utils';

function roundToCent(val: number): number {
	return Math.round((val + Number.EPSILON) * 100) / 100;
}

export interface CategoryTargetMutationPayload {
	goalType: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	goalTarget: number | null;
	goalTargetMonth?: string | null;
	goalNeedsWholeAmount?: boolean | null;
	goalCadence?: number | null;
	goalCadenceFrequency?: number | null;
	goalDay?: number | null;
	goalCreatedOn?: string | null;
}

export interface CategoryReconcileMutation {
	categoryId: string;
	categoryName: string;
	note?: { value: string | null };
	target?: CategoryTargetMutationPayload;
}

const CLEAR_NATIVE_TARGET: CategoryTargetMutationPayload = {
	goalType: null,
	goalTarget: null,
	goalTargetMonth: null,
	goalNeedsWholeAmount: null,
	goalCadence: null,
	goalCadenceFrequency: null,
	goalDay: null,
	goalCreatedOn: null
};

function applyGroupSettingsToCompanion(
	settings: CompanionSettings,
	groupSettings: GroupCompanionSettings,
	groupEvents: GroupBudgetEvent[]
): void {
	if (groupSettings.groupNote) {
		settings.groupNote = groupSettings.groupNote;
	}
	if (groupEvents.length > 0) {
		settings.events = groupEvents.map((e) => ({ ...e }));
	}
	if (groupSettings.groupTargetType) {
		settings.groupTargetType = groupSettings.groupTargetType;
		if (groupSettings.groupTargetAmount !== null) {
			settings.groupTargetAmount = groupSettings.groupTargetAmount;
		}
		if (groupSettings.groupTargetMonth) {
			settings.groupTargetMonth = groupSettings.groupTargetMonth;
		}
		if (groupSettings.groupTargetNeedsWholeAmount !== null) {
			settings.groupTargetNeedsWholeAmount = groupSettings.groupTargetNeedsWholeAmount;
		}
		if (groupSettings.groupTargetCadence !== undefined) {
			settings.groupTargetCadence = groupSettings.groupTargetCadence;
		}
		if (groupSettings.groupTargetCadenceFrequency !== undefined) {
			settings.groupTargetCadenceFrequency = groupSettings.groupTargetCadenceFrequency;
		}
		if (groupSettings.groupTargetDay !== undefined) {
			settings.groupTargetDay = groupSettings.groupTargetDay;
		}
		if (groupSettings.groupTargetCreatedOn) {
			settings.groupTargetCreatedOn = groupSettings.groupTargetCreatedOn;
		}
		if (groupSettings.groupTargetCap !== undefined) {
			settings.groupTargetCap = groupSettings.groupTargetCap;
		}
		if (groupSettings.groupTargetSnoozedMonths?.length) {
			settings.groupTargetSnoozedMonths = [...groupSettings.groupTargetSnoozedMonths];
		}
	}
}

function restoreSavedTargetIfPresent(
	cat: Category,
	settings: CompanionSettings
): CategoryTargetMutationPayload | undefined {
	const saved = settings.savedTargetBeforeGroup ?? null;
	if (!saved) return undefined;

	delete settings.savedTargetBeforeGroup;
	if (saved.kind === 'native') {
		delete settings.customTarget;
		return {
			goalType: saved.goalType,
			goalTarget: saved.goalTarget,
			goalTargetMonth: saved.goalTargetMonth ?? null,
			goalNeedsWholeAmount: !!saved.goalNeedsWholeAmount,
			goalCadence: saved.goalCadence ?? null,
			goalCadenceFrequency: saved.goalCadenceFrequency ?? null,
			goalDay: saved.goalDay ?? null,
			goalCreatedOn: saved.goalCreatedOn ?? null
		};
	}

	settings.customTarget = {
		...saved.customTarget,
		...(saved.customTarget.snoozedMonths
			? { snoozedMonths: [...saved.customTarget.snoozedMonths] }
			: {})
	};
	if (cat.goal_type) {
		return { ...CLEAR_NATIVE_TARGET };
	}
	return undefined;
}

/**
 * Computes the inherited companion note string for a brand-new category added to a group.
 * Returns null if the destination group has no group note, events, or group target.
 */
export function buildInheritedGroupNoteForNewCategory(
	destGroupActiveSiblings: Array<{ note?: string | null; hidden?: boolean; deleted?: boolean }>
): string | null {
	const activeSiblings = destGroupActiveSiblings.filter((c) => !c.hidden && !c.deleted);
	if (activeSiblings.length === 0) return null;

	const groupSettings = getGroupCompanionSettings(activeSiblings);
	const groupEvents = getGroupBudgetEvents(activeSiblings);
	if (!groupSettings.groupNote && !groupSettings.groupTargetType && groupEvents.length === 0) {
		return null;
	}

	const settings: CompanionSettings = { events: [] };
	applyGroupSettingsToCompanion(settings, groupSettings, groupEvents);
	return formatCategoryNote('', settings).trim() || null;
}

/**
 * Reconciles a category joining an active group (via create, move-in, or unhide).
 * - Optionally strips stale companion settings from its prior group.
 * - Inherits the destination group's authoritative note, events, and target.
 * - Enforces Option B mutual exclusivity (snapshots & clears live target when joining a
 *   group-targeted group, or restores `savedTargetBeforeGroup` when joining an untargeted group).
 * Returns null if no note or target change is needed (idempotent).
 */
export function buildCategoryJoinGroupMutation(
	cat: Category,
	destGroupActiveSiblings: Category[],
	options: { stripPreviousGroup?: boolean } = {}
): CategoryReconcileMutation | null {
	const otherSiblings = destGroupActiveSiblings.filter(
		(c) => c.category_id !== cat.category_id && !c.hidden && !c.deleted
	);
	const parsed = parseCategoryNote(cat.note);
	const oldNote = cat.note ?? null;

	if (options.stripPreviousGroup) {
		stripGroupCompanionSettings(parsed.settings);
	}

	const destSettings =
		otherSiblings.length > 0
			? getGroupCompanionSettings(otherSiblings)
			: {
					groupNote: '',
					groupTargetType: null,
					groupTargetAmount: null,
					groupTargetMonth: null,
					groupTargetNeedsWholeAmount: null
				};
	const destEvents = otherSiblings.length > 0 ? getGroupBudgetEvents(otherSiblings) : [];

	if (otherSiblings.length > 0) {
		stripGroupCompanionSettings(parsed.settings);
		applyGroupSettingsToCompanion(parsed.settings, destSettings, destEvents);
	}

	let targetUpdate: CategoryTargetMutationPayload | undefined;
	if (destSettings.groupTargetType) {
		if (!parsed.settings.savedTargetBeforeGroup) {
			const snap = snapshotCategoryTarget(cat);
			if (snap) {
				parsed.settings.savedTargetBeforeGroup = snap;
			}
		}
		if (parsed.settings.customTarget) {
			delete parsed.settings.customTarget;
		}
		if (cat.goal_type) {
			targetUpdate = { ...CLEAR_NATIVE_TARGET };
		}
	} else {
		targetUpdate = restoreSavedTargetIfPresent(cat, parsed.settings);
	}

	const nextNote = formatCategoryNote(parsed.userNote, parsed.settings).trim() || null;
	const noteChanged = nextNote !== oldNote;
	if (!noteChanged && !targetUpdate) {
		return null;
	}

	return {
		categoryId: cat.category_id,
		categoryName: cat.name,
		...(noteChanged ? { note: { value: nextNote } } : {}),
		...(targetUpdate ? { target: targetUpdate } : {})
	};
}

/**
 * Reconciles a single category leaving its group via hide while active siblings still remain.
 * Strips group metadata so later unhiding cannot resurrect stale group settings, and restores
 * `savedTargetBeforeGroup` immediately so the hidden category's own target stays accurate.
 * Does nothing when no other active siblings remain (preserving whole-group hide/unhide!).
 */
export function buildCategoryLeaveGroupMutation(
	cat: Category,
	oldGroupRemainingActiveSiblings: Category[]
): CategoryReconcileMutation | null {
	const remaining = oldGroupRemainingActiveSiblings.filter(
		(c) => c.category_id !== cat.category_id && !c.hidden && !c.deleted
	);
	if (remaining.length === 0) {
		return null;
	}

	const parsed = parseCategoryNote(cat.note);
	const oldNote = cat.note ?? null;
	stripGroupCompanionSettings(parsed.settings);
	const targetUpdate = restoreSavedTargetIfPresent(cat, parsed.settings);
	const nextNote = formatCategoryNote(parsed.userNote, parsed.settings).trim() || null;
	const noteChanged = nextNote !== oldNote;

	if (!noteChanged && !targetUpdate) {
		return null;
	}

	return {
		categoryId: cat.category_id,
		categoryName: cat.name,
		...(noteChanged ? { note: { value: nextNote } } : {}),
		...(targetUpdate ? { target: targetUpdate } : {})
	};
}

/**
 * Syncs explicit current/future `active` group budget event amounts across a group's active
 * categories so the group header's Assigned input matches the true sum of remaining categories
 * after a category is added/moved/hidden/unhidden/deleted (never moves money or touches RTA).
 */
export function buildGroupActiveEventAmountSyncMutations(
	activeGroupCats: Category[],
	currentMonthPrefix: string,
	getBudgeted: (categoryId: string, monthDbStr: string) => number
): CategoryReconcileMutation[] {
	const active = activeGroupCats.filter((c) => !c.hidden && !c.deleted);
	if (active.length === 0) return [];

	const authoritativeEvents = getGroupBudgetEvents(active);
	if (authoritativeEvents.length === 0) return [];

	const updatedAmountsByMonth = new Map<string, number>();
	for (const ev of authoritativeEvents) {
		if (ev.type !== 'active' || ev.amount === undefined || ev.month < currentMonthPrefix) {
			continue;
		}
		const monthDbStr = `${ev.month}-01`;
		const actualSum = roundToCent(
			active.reduce((sum, c) => sum + (getBudgeted(c.category_id, monthDbStr) || 0), 0)
		);
		if (Math.abs(actualSum - ev.amount) > 0.005) {
			updatedAmountsByMonth.set(ev.month, actualSum);
		}
	}

	if (updatedAmountsByMonth.size === 0) return [];

	const mutations: CategoryReconcileMutation[] = [];
	for (const cat of active) {
		const parsed = parseCategoryNote(cat.note);
		const oldNote = cat.note ?? null;
		let changed = false;

		for (const ev of parsed.settings.events) {
			if (ev.type === 'active' && updatedAmountsByMonth.has(ev.month)) {
				const nextAmt = updatedAmountsByMonth.get(ev.month)!;
				if (ev.amount === undefined || Math.abs(ev.amount - nextAmt) > 0.005) {
					ev.amount = nextAmt;
					changed = true;
				}
			}
		}

		if (!changed) continue;
		const nextNote = formatCategoryNote(parsed.userNote, parsed.settings).trim() || null;
		if (nextNote !== oldNote) {
			mutations.push({
				categoryId: cat.category_id,
				categoryName: cat.name,
				note: { value: nextNote }
			});
		}
	}

	return mutations;
}

export interface GroupCategoryTransitionBatch {
	createdIds: string[];
	moved: Array<{ categoryId: string; oldGroupId: string; newGroupId: string }>;
	hidden: Array<{ categoryId: string; groupId: string }>;
	unhidden: Array<{ categoryId: string; groupId: string }>;
	deleted: Array<{ categoryId: string; groupId: string }>;
}

/**
 * Computes deduplicated companion note/target reconciliation mutations for a batch of
 * structural category transitions originating from native YNAB delta syncs.
 */
export function buildGroupTransitionReconcileMutations(
	transitions: GroupCategoryTransitionBatch,
	allCategories: Category[],
	currentMonthPrefix: string,
	getBudgeted: (categoryId: string, monthDbStr: string) => number
): CategoryReconcileMutation[] {
	const catById = new Map<string, Category>();
	const activeByGroup = new Map<string, Category[]>();
	for (const cat of allCategories) {
		catById.set(cat.category_id, cat);
		if (!cat.hidden && !cat.deleted && cat.group_id) {
			let list = activeByGroup.get(cat.group_id);
			if (!list) {
				list = [];
				activeByGroup.set(cat.group_id, list);
			}
			list.push(cat);
		}
	}

	const resultById = new Map<string, CategoryReconcileMutation>();
	const groupsNeedingAmountSync = new Set<string>();

	const recordMutation = (mut: CategoryReconcileMutation | null) => {
		if (!mut) return;
		const existing = resultById.get(mut.categoryId);
		if (!existing) {
			resultById.set(mut.categoryId, mut);
		} else {
			resultById.set(mut.categoryId, {
				...existing,
				...(mut.note ? { note: mut.note } : {}),
				...(mut.target ? { target: mut.target } : {})
			});
		}
	};

	const createdIdSet = new Set(transitions.createdIds);
	const movedIdSet = new Set(transitions.moved.map((m) => m.categoryId));
	const unhiddenIdSet = new Set(transitions.unhidden.map((u) => u.categoryId));
	const joiningIdSet = new Set<string>([...createdIdSet, ...movedIdSet, ...unhiddenIdSet]);

	// For destination groups, exclude ALL categories joining in this same batch when voting
	// so newly created/moved-in categories never dilute or hijack existing group settings.
	const getStableSiblings = (groupId: string): Category[] => {
		const active = activeByGroup.get(groupId) ?? [];
		const stable = active.filter((c) => !joiningIdSet.has(c.category_id));
		return stable.length > 0 ? stable : active;
	};

	for (const catId of transitions.createdIds) {
		const cat = catById.get(catId);
		if (!cat || cat.hidden || cat.deleted) continue;
		recordMutation(buildCategoryJoinGroupMutation(cat, getStableSiblings(cat.group_id)));
	}

	for (const move of transitions.moved) {
		groupsNeedingAmountSync.add(move.oldGroupId);
		const cat = catById.get(move.categoryId);
		if (!cat || cat.deleted) continue;
		if (!cat.hidden) {
			groupsNeedingAmountSync.add(move.newGroupId);
			recordMutation(
				buildCategoryJoinGroupMutation(cat, getStableSiblings(move.newGroupId), {
					stripPreviousGroup: true
				})
			);
		}
	}

	for (const hiddenItem of transitions.hidden) {
		groupsNeedingAmountSync.add(hiddenItem.groupId);
		const cat = catById.get(hiddenItem.categoryId);
		if (!cat || cat.deleted) continue;
		recordMutation(
			buildCategoryLeaveGroupMutation(cat, activeByGroup.get(hiddenItem.groupId) ?? [])
		);
	}

	for (const unhiddenItem of transitions.unhidden) {
		groupsNeedingAmountSync.add(unhiddenItem.groupId);
		const cat = catById.get(unhiddenItem.categoryId);
		if (!cat || cat.deleted || cat.hidden) continue;
		recordMutation(
			buildCategoryJoinGroupMutation(cat, getStableSiblings(unhiddenItem.groupId), {
				stripPreviousGroup: true
			})
		);
	}

	for (const delItem of transitions.deleted) {
		groupsNeedingAmountSync.add(delItem.groupId);
	}

	// Apply any pending note updates virtually before syncing explicit active event amounts
	for (const groupId of groupsNeedingAmountSync) {
		const active = (activeByGroup.get(groupId) ?? []).map((c) => {
			const pending = resultById.get(c.category_id);
			return pending?.note ? { ...c, note: pending.note.value } : c;
		});
		const syncMuts = buildGroupActiveEventAmountSyncMutations(
			active,
			currentMonthPrefix,
			getBudgeted
		);
		for (const mut of syncMuts) {
			recordMutation(mut);
		}
	}

	return Array.from(resultById.values());
}
