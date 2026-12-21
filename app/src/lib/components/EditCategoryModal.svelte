<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { createLogger } from '$lib/services/logger';
	import { syncManager } from '$lib/services/syncQueue.svelte';

	const log = createLogger('EditCategoryModal');

	interface Props {
		categoryId: string;
		categoryName: string;
		targetRect: DOMRect | null;
		isGroup?: boolean;
		isHidden?: boolean;
		onClose: () => void;
		onRenamed?: (categoryId: string, newName: string) => void;
		onHidden?: (categoryId: string) => void;
		onUnhidden?: (categoryId: string) => void;
		onDeleted?: (categoryId: string) => void;
	}

	let {
		categoryId,
		categoryName,
		targetRect,
		isGroup = false,
		isHidden = false,
		onClose,
		onRenamed,
		onHidden,
		onUnhidden,
		onDeleted
	}: Props = $props();

	let nameInput = $state(untrack(() => categoryName));
	let isSubmitting = $state(false);
	let isConfirmingDelete = $state(false);
	let modalHeight = $state(0);
	let inputRef = $state<HTMLInputElement | null>(null);
	let cancelDeleteBtnRef = $state<HTMLButtonElement | null>(null);

	let isValid = $derived(nameInput.trim().length > 0);

	// Dynamic Modal & Arrow Positioning
	let position = $derived.by(() => {
		if (!targetRect) {
			return {
				top: 0,
				left: 0,
				arrowLeft: 20,
				arrowPosition: 'top' as const
			};
		}

		const modalW = 380;
		const spacing = 8;
		const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
		const buttonCenterX = targetRect.left + targetRect.width / 2;

		// Calculate boundary limits respecting YNAB left sidebar
		let minLeft = 12;
		if (typeof document !== 'undefined') {
			const sidebarEl = document.querySelector('.ynab-u.sidebar, .sidebar, .nav-main');
			if (sidebarEl) {
				const sidebarRect = sidebarEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, sidebarRect.right + 8);
			}
			const contentEl = document.querySelector('.ynab-advanced-plan-root, .ynab-u.content');
			if (contentEl) {
				const contentRect = contentEl.getBoundingClientRect();
				minLeft = Math.max(minLeft, contentRect.left + 8);
			}
		}

		const maxLeft = Math.max(minLeft, viewportWidth - modalW - 12);

		// Default center alignment over button
		let left = buttonCenterX - modalW / 2;

		// Clamp left within [minLeft, maxLeft] so it never slides under the sidebar or off-screen
		left = Math.max(minLeft, Math.min(maxLeft, left));

		// Position the pointing arrow relative to the modal container
		const arrowLeft = Math.max(16, Math.min(modalW - 46, buttonCenterX - left - 15));

		const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
		const estimatedHeight = modalHeight > 0 ? modalHeight : 140;
		const spaceBelow = viewportHeight - targetRect.bottom;
		const placeBelow = spaceBelow > estimatedHeight + spacing || spaceBelow > targetRect.top;

		let top: number;
		let arrowPosition: 'top' | 'bottom';

		if (placeBelow) {
			top = targetRect.bottom + spacing;
			arrowPosition = 'top';
		} else {
			top = targetRect.top - estimatedHeight - spacing;
			arrowPosition = 'bottom';
		}

		return { top, left, arrowLeft, arrowPosition };
	});

	function handleSave() {
		if (!isValid || isSubmitting || isConfirmingDelete) return;
		const trimmed = nameInput.trim();
		if (!trimmed) return;

		isSubmitting = true;
		onClose();

		if (trimmed !== categoryName) {
			const promise = isGroup
				? syncManager.renameCategoryGroup(categoryId, trimmed)
				: syncManager.renameCategory(categoryId, trimmed);
			promise
				.then(() => onRenamed?.(categoryId, trimmed))
				.catch((err) => log.error('category.rename_failed', err, { isGroup }))
				.finally(() => (isSubmitting = false));
		} else {
			isSubmitting = false;
		}
	}

	function handleHide() {
		if (isSubmitting) return;
		isSubmitting = true;
		onClose();

		const promise = isGroup
			? syncManager.hideCategoryGroup(categoryId)
			: syncManager.hideCategory(categoryId);
		promise
			.then(() => onHidden?.(categoryId))
			.catch((err) => log.error('category.hide_failed', err, { isGroup }))
			.finally(() => (isSubmitting = false));
	}

	function handleUnhide() {
		if (isSubmitting) return;
		isSubmitting = true;
		onClose();

		const promise = isGroup
			? syncManager.unhideCategoryGroup(categoryId)
			: syncManager.unhideCategory(categoryId);
		promise
			.then(() => onUnhidden?.(categoryId))
			.catch((err) => log.error('category.unhide_failed', err, { isGroup }))
			.finally(() => (isSubmitting = false));
	}

	function requestDelete() {
		if (isSubmitting) return;
		isConfirmingDelete = true;
		tick().then(() => cancelDeleteBtnRef?.focus());
	}

	function cancelDelete() {
		if (isSubmitting) return;
		isConfirmingDelete = false;
		tick().then(() => inputRef?.focus());
	}

	function handleDelete() {
		if (isSubmitting) return;
		isSubmitting = true;
		onClose();

		const promise = isGroup
			? syncManager.deleteCategoryGroup(categoryId)
			: syncManager.deleteCategory(categoryId);
		promise
			.then(() => onDeleted?.(categoryId))
			.catch((err) => log.error('category.delete_failed', err, { isGroup }))
			.finally(() => (isSubmitting = false));
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			if (isConfirmingDelete) {
				isConfirmingDelete = false;
			} else {
				onClose();
			}
		} else if (e.key === 'Enter') {
			e.preventDefault();
			handleSave();
		}
	}

	onMount(() => {
		tick().then(() => {
			if (inputRef) {
				inputRef.focus();
				inputRef.select();
			}
		});
	});
</script>

<div
	class="modal-overlay active ynab-u modal-popup modal-budget-edit-category"
	role="presentation"
	onclick={onClose}
	style="pointer-events: auto;"
>
	<div
		use:dialogFocusTrap={{ trapTab: true, restoreFocus: true, autoFocus: false }}
		class="modal"
		role="dialog"
		aria-modal="true"
		aria-label={isGroup ? `Edit category group ${categoryName}` : `Edit category ${categoryName}`}
		tabindex="-1"
		style="top: {position.top}px; left: {position.left}px;"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				if (isConfirmingDelete) {
					cancelDelete();
				} else {
					onClose();
				}
			} else {
				e.stopPropagation();
			}
		}}
		bind:clientHeight={modalHeight}
	>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				handleSave();
			}}
			class="modal-content"
		>
			<div class="fieldset">
				<div class="field-with-error">
					<div>
						<input
							bind:this={inputRef}
							bind:value={nameInput}
							aria-label={isGroup ? 'Category group name' : 'Category name'}
							placeholder={isGroup ? 'Enter category group name' : 'Enter category name'}
							class="modal-budget-edit-category-name user-data js-focus-on-start"
							onkeydown={handleKeyDown}
							autocomplete="off"
						/>
					</div>
				</div>
			</div>
		</form>

		{#if isConfirmingDelete}
			<div class="delete-confirm-banner" role="alert">
				<p class="delete-confirm-title">
					Delete {isGroup ? 'category group' : 'category'} "{categoryName}"?
				</p>
				<p class="delete-confirm-message">
					{#if isGroup}
						Deleting this group will also permanently delete all child categories inside it.
					{:else}
						This will permanently delete this category.
					{/if}
				</p>
			</div>

			<div class="modal-actions modal-actions-confirm">
				<button
					bind:this={cancelDeleteBtnRef}
					class="ynab-button secondary button-cancel"
					type="button"
					onclick={cancelDelete}
					disabled={isSubmitting}
				>
					Cancel
				</button>
				<button
					class="ynab-button destructive button-delete"
					type="button"
					onclick={handleDelete}
					disabled={isSubmitting}
				>
					Confirm Delete
				</button>
			</div>
		{:else}
			<div class="modal-actions">
				<div class="modal-actions-left">
					{#if isHidden}
						<button
							class="ynab-button secondary button-unhide"
							type="button"
							onclick={handleUnhide}
							disabled={isSubmitting}
						>
							Unhide
						</button>
					{:else}
						<button
							class="ynab-button secondary button-hide"
							type="button"
							onclick={handleHide}
							disabled={isSubmitting}
						>
							Hide
						</button>
					{/if}
					<button
						class="ynab-button destructive button-delete"
						type="button"
						onclick={requestDelete}
						disabled={isSubmitting}
					>
						Delete
					</button>
				</div>
				<div class="modal-actions-right">
					<button
						class="ynab-button secondary button-cancel"
						type="button"
						onclick={onClose}
						disabled={isSubmitting}
					>
						Cancel
					</button>
					<button
						class="ynab-button primary"
						type="button"
						disabled={!isValid || isSubmitting}
						onclick={handleSave}
					>
						OK
					</button>
				</div>
			</div>
		{/if}

		<svg
			class="modal-arrow"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			style="left: {position.arrowLeft}px; {position.arrowPosition === 'top'
				? 'bottom: 100%; height: 0.9375rem; width: 1.875rem;'
				: 'top: 100%; height: 0.9375rem; width: 1.875rem;'}"
		>
			{#if position.arrowPosition === 'top'}
				<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
			{:else}
				<path d="M 0 0 L 50 100 L 100 0 L 0 0 Z"></path>
			{/if}
		</svg>
	</div>
</div>

<style>
	/* Scoped enhancements ensuring native parity */
	.modal-budget-edit-category .modal-budget-edit-category-name {
		width: 100%;
		box-sizing: border-box;
	}

	.modal-budget-edit-category .modal-actions {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-top: 0.75rem;
	}

	.modal-budget-edit-category .modal-actions-left,
	.modal-budget-edit-category .modal-actions-right {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.modal-budget-edit-category .delete-confirm-banner {
		margin-top: 0.75rem;
		padding: 0.625rem 0.75rem;
		border-radius: 0.375rem;
		background-color: color-mix(in srgb, var(--ynab-color-negative) 10%, var(--ynab-color-surface));
		border: 1px solid var(--ynab-color-negative);
		color: var(--ynab-color-text-primary);
	}

	.modal-budget-edit-category .delete-confirm-title {
		margin: 0 0 0.25rem;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--ynab-color-negative);
	}

	.modal-budget-edit-category .delete-confirm-message {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--ynab-color-text-secondary);
	}

	.modal-budget-edit-category .modal-actions-confirm {
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
