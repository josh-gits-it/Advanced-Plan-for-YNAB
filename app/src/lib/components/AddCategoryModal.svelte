<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import { createLogger } from '$lib/services/logger';
	import { syncManager } from '$lib/services/syncQueue.svelte';
	import type { Category } from '$lib/db';

	const log = createLogger('AddCategoryModal');

	interface Props {
		groupId: string;
		groupName: string;
		targetRect: DOMRect | null;
		onClose: () => void;
		onCreated?: (newCategory: Category) => void;
	}

	let { groupId, groupName: _groupName, targetRect, onClose, onCreated }: Props = $props();

	let nameInput = $state('New Category');
	let isSubmitting = $state(false);
	let modalHeight = $state(0);
	let inputRef = $state<HTMLInputElement | null>(null);

	let isValid = $derived(nameInput.trim().length > 0);

	// Dynamic Modal & Arrow Positioning targeting the plus button
	let position = $derived.by(() => {
		if (!targetRect) {
			return {
				top: 0,
				left: 0,
				arrowLeft: 20,
				arrowPosition: 'top' as const
			};
		}

		// Width ~14.5rem (~232px) matching native YNAB modal-add-sub-category
		const modalW = 240;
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

		// Clamp left within [minLeft, maxLeft]
		left = Math.max(minLeft, Math.min(maxLeft, left));

		// Position the pointing arrow relative to the modal container
		const arrowLeft = Math.max(16, Math.min(modalW - 46, buttonCenterX - left - 15));

		const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
		const estimatedHeight = modalHeight > 0 ? modalHeight : 120;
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
		if (!isValid || isSubmitting) return;
		const trimmed = nameInput.trim();
		if (!trimmed) return;

		isSubmitting = true;
		onClose();

		syncManager
			.createCategory(groupId, trimmed)
			.then((createdCat) => {
				onCreated?.(createdCat);
			})
			.catch((err) => {
				log.error('category.create_failed', err);
			})
			.finally(() => {
				isSubmitting = false;
			});
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		} else if (e.key === 'Enter') {
			e.preventDefault();
			handleSave();
		}
	}

	onMount(() => {
		nameInput = 'New Category';
		tick().then(() => {
			if (inputRef) {
				inputRef.focus();
				inputRef.select();
			}
		});
	});
</script>

<div
	class="modal-overlay active ynab-u modal-popup modal-add-sub-category"
	role="presentation"
	onclick={onClose}
	style="pointer-events: auto;"
>
	<div
		use:dialogFocusTrap={{ trapTab: true, restoreFocus: true, autoFocus: false }}
		class="modal"
		role="dialog"
		aria-modal="true"
		aria-label="Add category"
		tabindex="-1"
		style="top: {position.top}px; left: {position.left}px;"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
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
							aria-label="Category name"
							placeholder="New Category"
							class="modal-budget-edit-category-name user-data js-focus-on-start"
							onkeydown={handleKeyDown}
							autocomplete="off"
						/>
					</div>
				</div>
			</div>
		</form>

		<div class="modal-actions">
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
	.modal-add-sub-category .modal {
		width: 15rem;
		min-width: 14rem;
	}

	.modal-add-sub-category .modal-budget-edit-category-name {
		width: 100%;
		box-sizing: border-box;
	}

	.modal-add-sub-category .modal-actions {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		margin-top: 0.75rem;
	}

	.modal-add-sub-category .modal-actions-right {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
</style>
