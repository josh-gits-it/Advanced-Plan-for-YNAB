/**
 * Prevents modal/popover wheel events from scrolling or horizontally shifting
 * the background multi-month budget table, while preserving normal vertical
 * scrolling inside `.ynab-table-wrapper` containers.
 */
export function handleModalTableWheel(e: WheelEvent): void {
	// Stop event from bubbling up to tableScrollContainer's onwheel listener
	e.stopPropagation();

	// If horizontal wheel/trackpad swipe is dominant, prevent default to avoid shifting month columns
	if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
		e.preventDefault();
		return;
	}

	const target = e.target as HTMLElement | null;
	const scrollContainer = target?.closest('.ynab-table-wrapper') as HTMLElement | null;

	if (!scrollContainer) {
		// Cursor is over a non-scrollable part of the popup (header, breakdown panel, buttons, empty area)
		e.preventDefault();
		return;
	}

	const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
	const isScrollable = scrollHeight > clientHeight;

	if (!isScrollable) {
		// Content fits completely without scrollbar; prevent wheel from scrolling background budget table
		e.preventDefault();
		return;
	}

	const isScrollingDown = e.deltaY > 0;
	const isScrollingUp = e.deltaY < 0;
	const isAtTop = scrollTop <= 0.5;
	const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;

	if ((isScrollingDown && isAtBottom) || (isScrollingUp && isAtTop)) {
		// Prevent overscroll chaining to background budget table
		e.preventDefault();
	}
}
