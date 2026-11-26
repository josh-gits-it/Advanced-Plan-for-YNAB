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
}

export const historyManager = new HistoryManager();
