import type { Action } from 'svelte/action';

export interface DialogFocusTrapOptions {
	/** Whether to trap Tab / Shift+Tab cycling within the element (true for modal dialogs). */
	trapTab?: boolean;
	/** Whether to restore focus to the trigger element when the dialog/popover unmounts. */
	restoreFocus?: boolean;
	/** Whether to focus the container (if no descendant already has focus) on mount. */
	autoFocus?: boolean;
}

const FOCUSABLE_SELECTOR = [
	'a[href]',
	'area[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])',
	'[contenteditable="true"]'
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
	const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
	return candidates.filter((el) => {
		if (el.tabIndex < 0) return false;
		if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
		if (el.getClientRects().length === 0) return false;
		const style = window.getComputedStyle(el);
		return style.visibility !== 'hidden' && style.display !== 'none';
	});
}

export const dialogFocusTrap: Action<HTMLElement, DialogFocusTrapOptions | undefined> = (
	node,
	initialOptions
) => {
	let options: Required<DialogFocusTrapOptions> = {
		trapTab: initialOptions?.trapTab ?? false,
		restoreFocus: initialOptions?.restoreFocus ?? true,
		autoFocus: initialOptions?.autoFocus ?? true
	};

	const previouslyFocused =
		typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;

	let destroyed = false;

	if (options.autoFocus && typeof document !== 'undefined') {
		queueMicrotask(() => {
			if (destroyed || !node.isConnected) return;
			const active = document.activeElement;
			if (!active || !node.contains(active)) {
				node.focus({ preventScroll: true });
			}
		});
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (!options.trapTab || e.key !== 'Tab') return;

		const focusables = getFocusableElements(node);
		if (focusables.length === 0) {
			e.preventDefault();
			node.focus({ preventScroll: true });
			return;
		}

		const first = focusables[0];
		const last = focusables[focusables.length - 1];
		const active = document.activeElement;

		if (e.shiftKey) {
			if (active === first || active === node || !node.contains(active)) {
				e.preventDefault();
				last.focus({ preventScroll: true });
			}
		} else if (active === last || !node.contains(active)) {
			e.preventDefault();
			first.focus({ preventScroll: true });
		}
	}

	node.addEventListener('keydown', handleKeyDown, true);

	return {
		update(nextOptions) {
			options = {
				trapTab: nextOptions?.trapTab ?? false,
				restoreFocus: nextOptions?.restoreFocus ?? true,
				autoFocus: nextOptions?.autoFocus ?? true
			};
		},
		destroy() {
			destroyed = true;
			node.removeEventListener('keydown', handleKeyDown, true);

			if (!options.restoreFocus || !previouslyFocused || typeof document === 'undefined') {
				return;
			}

			const activeAtDestroy = document.activeElement;
			const wasInsideOrUnfocused =
				!activeAtDestroy ||
				activeAtDestroy === document.body ||
				activeAtDestroy === document.documentElement ||
				node.contains(activeAtDestroy);

			if (!wasInsideOrUnfocused) {
				return;
			}

			queueMicrotask(() => {
				if (!previouslyFocused.isConnected) return;
				const current = document.activeElement;
				if (
					!current ||
					current === document.body ||
					current === document.documentElement ||
					node.contains(current)
				) {
					previouslyFocused.focus({ preventScroll: true });
				}
			});
		}
	};
};
