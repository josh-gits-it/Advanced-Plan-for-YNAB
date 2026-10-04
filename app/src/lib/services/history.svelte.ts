import { syncManager } from './syncQueue.svelte';

export interface HistorySubUpdate {
	category_id: string;
	month: string; // 'note' for settings note updates, or 'YYYY-MM-DD' for budget updates
	oldBudgeted?: number;
	newBudgeted?: number;
	oldNote?: string | null;
	newNote?: string | null;
	categoryName: string;
}

export interface HistoryAction {
	description: string;
	updates: HistorySubUpdate[];
}

class HistoryManager {
	_canUndo = $state(false);
	_canRedo = $state(false);

	get canUndo() {
		return this._canUndo;
	}

	get canRedo() {
		return this._canRedo;
	}

	get isApplying() {
		return false;
	}

	setUndoRedoState(canUndo: boolean, canRedo: boolean) {
		this._canUndo = canUndo;
		this._canRedo = canRedo;
	}

	pushAction(action: HistoryAction) {
		// No-op: Undo/Redo is tracked natively by YNAB when we execute native writes
	}

	async undo() {
		if (!this.canUndo) return;
		window.postMessage(
			{ namespace: 'YNAB_EXT_DELTA_SYNC', type: 'TRIGGER_NATIVE_UNDO' },
			window.location.origin
		);
	}

	async redo() {
		if (!this.canRedo) return;
		window.postMessage(
			{ namespace: 'YNAB_EXT_DELTA_SYNC', type: 'TRIGGER_NATIVE_REDO' },
			window.location.origin
		);
	}

	clear() {
		// No-op: Native YNAB clears its stack when switching budgets automatically
	}
}

export const historyManager = new HistoryManager();
