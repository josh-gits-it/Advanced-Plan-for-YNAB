<script lang="ts">
	import { untrack } from 'svelte';
	import { dialogFocusTrap } from '$lib/actions/dialogFocusTrap';
	import {
		Check,
		CheckCircle2,
		ChevronLeft,
		EyeOff,
		Play,
		RefreshCw,
		SkipForward,
		X
	} from '@lucide/svelte';
	import { createLogger } from '$lib/services/logger';
	import {
		formatRelativeReconciled,
		reconcileStore,
		type AccountReconcileItem,
		type AnchorRect
	} from '$lib/services/reconcileStore.svelte';
	import { settingsService } from '$lib/services/settingsService.svelte';

	const log = createLogger('reconcileOverlay');

	type HudAnchor = { mode: 'modal' | 'button'; rect: AnchorRect };

	let selectedIds = $state<string[]>([]);
	let popoverEl = $state<HTMLDivElement | null>(null);
	let hudEl = $state<HTMLDivElement | null>(null);
	let hudAnchor = $state<HudAnchor | null>(null);
	let hudHeight = $state<number>(76);
	let viewportSize = $state<{ width: number; height: number }>({
		width: typeof window !== 'undefined' ? window.innerWidth : 1280,
		height: typeof window !== 'undefined' ? window.innerHeight : 800
	});
	let pointerDownInsideHud = false;
	let wasChecklistOpen = false;
	let prevIncludeTracking = settingsService.reconcileIncludeTracking;

	function sameStringArray(a: string[], b: string[]): boolean {
		if (a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) {
			if (a[i] !== b[i]) return false;
		}
		return true;
	}

	function sameAnchorRect(a: AnchorRect | null, b: AnchorRect | null): boolean {
		if (a === b) return true;
		if (!a || !b) return false;
		return (
			Math.abs(a.top - b.top) < 0.5 &&
			Math.abs(a.left - b.left) < 0.5 &&
			Math.abs(a.width - b.width) < 0.5 &&
			Math.abs(a.height - b.height) < 0.5
		);
	}

	function directClick(node: HTMLButtonElement, handler: () => void) {
		let currentHandler = handler;
		const onClick = (e: MouseEvent) => {
			e.stopPropagation();
			if (node.disabled) return;
			pointerDownInsideHud = false;
			currentHandler();
		};
		node.addEventListener('click', onClick);
		return {
			update(nextHandler: () => void) {
				currentHandler = nextHandler;
			},
			destroy() {
				node.removeEventListener('click', onClick);
			}
		};
	}

	function portalToBody(node: HTMLElement) {
		const onPointerDown = (e: PointerEvent) => {
			pointerDownInsideHud = true;
			e.preventDefault();
			e.stopPropagation();
		};
		const onMouseDown = (e: MouseEvent) => {
			pointerDownInsideHud = true;
			e.preventDefault();
			e.stopPropagation();
		};
		const onPointerUp = (e: PointerEvent) => {
			pointerDownInsideHud = false;
			e.stopPropagation();
		};
		const onMouseUp = (e: MouseEvent) => {
			pointerDownInsideHud = false;
			e.stopPropagation();
		};
		const onClick = (e: MouseEvent) => {
			pointerDownInsideHud = false;
			e.stopPropagation();
		};

		node.addEventListener('pointerdown', onPointerDown);
		node.addEventListener('mousedown', onMouseDown);
		node.addEventListener('pointerup', onPointerUp);
		node.addEventListener('mouseup', onMouseUp);
		node.addEventListener('click', onClick);

		if (typeof document !== 'undefined' && document.body) {
			document.body.appendChild(node);
		}
		return {
			destroy() {
				node.removeEventListener('pointerdown', onPointerDown);
				node.removeEventListener('mousedown', onMouseDown);
				node.removeEventListener('pointerup', onPointerUp);
				node.removeEventListener('mouseup', onMouseUp);
				node.removeEventListener('click', onClick);
				node.remove();
			}
		};
	}

	function findReconcileHeaderButton(): HTMLElement | null {
		if (typeof document === 'undefined') return null;
		const btn = document.querySelector<HTMLElement>('button.accounts-header-reconcile');
		if (!btn) return null;
		const rect = btn.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return null;
		return btn;
	}

	function sameHudAnchor(a: HudAnchor | null, b: HudAnchor | null): boolean {
		if (a === b) return true;
		if (!a || !b) return false;
		return a.mode === b.mode && sameAnchorRect(a.rect, b.rect);
	}

	function toRectObj(el: HTMLElement): AnchorRect {
		const r = el.getBoundingClientRect();
		return {
			top: r.top,
			left: r.left,
			right: r.right,
			bottom: r.bottom,
			width: r.width,
			height: r.height
		};
	}

	function findActiveReconcileModal(): HTMLElement | null {
		if (typeof document === 'undefined') return null;
		const overlay = document.querySelector<HTMLElement>(
			'.modal-overlay.active.modal-account-reconcile'
		);
		if (!overlay) return null;
		// Ignore YNAB's auto-hidden completion celebration dialog
		if (
			!overlay.querySelector('button, input') &&
			(overlay.textContent || '').toLowerCase().includes('account reconciled')
		) {
			return null;
		}
		const modal = overlay.querySelector<HTMLElement>('.modal') ?? overlay;
		const rect = modal.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return null;
		return modal;
	}

	$effect(() => {
		const isOpen = reconcileStore.checklistOpen;
		const eligible = reconcileStore.eligibleAccounts;
		const excludedSet = reconcileStore.excludedDefaultIdSet;
		const includeTracking = settingsService.reconcileIncludeTracking;
		const currentSelected = untrack(() => selectedIds);

		let nextSelected = currentSelected;
		if (isOpen && !wasChecklistOpen) {
			nextSelected = eligible.filter((a) => !excludedSet.has(a.accountId)).map((a) => a.accountId);
		} else if (isOpen && includeTracking !== prevIncludeTracking) {
			const eligibleSet = new Set(eligible.map((a) => a.accountId));
			if (includeTracking) {
				const merged = new Set(currentSelected.filter((id) => eligibleSet.has(id)));
				for (const acc of eligible) {
					if (!acc.onBudget && !excludedSet.has(acc.accountId)) {
						merged.add(acc.accountId);
					}
				}
				nextSelected = eligible.map((a) => a.accountId).filter((id) => merged.has(id));
			} else {
				nextSelected = currentSelected.filter((id) => eligibleSet.has(id));
			}
		} else if (isOpen) {
			const eligibleSet = new Set(eligible.map((a) => a.accountId));
			nextSelected = currentSelected.filter((id) => eligibleSet.has(id));
		}

		wasChecklistOpen = isOpen;
		prevIncludeTracking = includeTracking;

		if (!sameStringArray(currentSelected, nextSelected)) {
			selectedIds = nextSelected;
		}
	});

	const isWalkthroughHudVisible = $derived(
		reconcileStore.walkthroughStatus === 'navigating' ||
			reconcileStore.walkthroughStatus === 'awaiting_reconcile' ||
			reconcileStore.walkthroughStatus === 'paused'
	);

	// Track the native YNAB reconcile modal (or fall back to the Reconcile header button)
	// while the walkthrough HUD is active so the bar stays anchored in the same corner.
	$effect(() => {
		if (
			!isWalkthroughHudVisible ||
			typeof window === 'undefined' ||
			typeof document === 'undefined'
		) {
			hudAnchor = null;
			pointerDownInsideHud = false;
			return;
		}

		let observedTarget: HTMLElement | null = null;
		let targetResizeObserver: ResizeObserver | null = null;
		let hudResizeObserver: ResizeObserver | null = null;
		let bodyObserver: MutationObserver | null = null;
		let rafId: number | null = null;
		let lastTopAnchor: HudAnchor | null = null;

		const measure = () => {
			rafId = null;
			viewportSize = { width: window.innerWidth, height: window.innerHeight };

			if (hudEl) {
				const h = Math.ceil(hudEl.getBoundingClientRect().height);
				if (h > 0 && Math.abs(h - hudHeight) >= 1) {
					hudHeight = h;
				}
			}

			// Do not jump the HUD position mid-click if YNAB closes the modal during pointerdown
			if (pointerDownInsideHud) {
				return;
			}

			const modal = findActiveReconcileModal();
			const reconcileBtn = modal ? null : findReconcileHeaderButton();
			const target = modal ?? reconcileBtn;

			if (target !== observedTarget) {
				targetResizeObserver?.disconnect();
				observedTarget = target;
				if (target && typeof ResizeObserver !== 'undefined') {
					targetResizeObserver = new ResizeObserver(scheduleMeasure);
					targetResizeObserver.observe(target);
				}
			}

			let nextAnchor: HudAnchor | null = null;
			if (modal) {
				nextAnchor = { mode: 'modal', rect: toRectObj(modal) };
				lastTopAnchor = nextAnchor;
			} else if (reconcileBtn) {
				nextAnchor = { mode: 'button', rect: toRectObj(reconcileBtn) };
				lastTopAnchor = nextAnchor;
			} else if (reconcileStore.walkthroughStatus === 'navigating' && lastTopAnchor) {
				// Keep the toolbar parked at its last top-right spot during brief route transitions
				nextAnchor = lastTopAnchor;
			}

			if (!sameHudAnchor(hudAnchor, nextAnchor)) {
				hudAnchor = nextAnchor;
			}
		};

		const scheduleMeasure = () => {
			if (rafId !== null) return;
			rafId = window.requestAnimationFrame(measure);
		};

		const handlePointerEnd = () => {
			if (!pointerDownInsideHud) return;
			pointerDownInsideHud = false;
			scheduleMeasure();
		};

		measure();

		if (typeof MutationObserver !== 'undefined') {
			bodyObserver = new MutationObserver(scheduleMeasure);
			bodyObserver.observe(document.body, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ['class', 'style']
			});
		}

		if (hudEl && typeof ResizeObserver !== 'undefined') {
			hudResizeObserver = new ResizeObserver(scheduleMeasure);
			hudResizeObserver.observe(hudEl);
		}

		window.addEventListener('resize', scheduleMeasure, { passive: true });
		window.addEventListener('scroll', scheduleMeasure, true);
		window.addEventListener('pointerup', handlePointerEnd, true);
		window.addEventListener('pointercancel', handlePointerEnd, true);

		return () => {
			if (rafId !== null) window.cancelAnimationFrame(rafId);
			targetResizeObserver?.disconnect();
			hudResizeObserver?.disconnect();
			bodyObserver?.disconnect();
			window.removeEventListener('resize', scheduleMeasure);
			window.removeEventListener('scroll', scheduleMeasure, true);
			window.removeEventListener('pointerup', handlePointerEnd, true);
			window.removeEventListener('pointercancel', handlePointerEnd, true);
			pointerDownInsideHud = false;
		};
	});

	const isHudAttached = $derived(hudAnchor !== null);

	const hudStyle = $derived.by(() => {
		const anchor = hudAnchor;
		const zRule = 'pointer-events: auto; z-index: 2147483000;';
		if (!anchor) {
			return `top: 64px; right: 20px; left: auto; bottom: auto; width: 264px; transform: none; ${zRule}`;
		}
		const rect = anchor.rect;
		const vw = viewportSize.width;
		const vh = viewportSize.height;
		const gap = anchor.mode === 'modal' ? 6 : 8;

		// Match the native reconcile popover's exact subpixel edges and width when open
		// without clamping it leftward off its own right edge near the viewport border.
		let desiredWidth: number;
		let left: number;
		if (anchor.mode === 'modal') {
			desiredWidth = rect.width;
			left = rect.left;
		} else {
			const edgeMargin = 8;
			desiredWidth = Math.min(264, vw - edgeMargin * 2);
			left = Math.max(
				edgeMargin,
				Math.min(rect.right - desiredWidth, vw - desiredWidth - edgeMargin)
			);
		}

		const estimatedHeight = Math.max(hudHeight, 74);
		let top = rect.bottom + gap;
		// Flip above the anchor if it would clip below the viewport
		const vMargin = 8;
		if (top + estimatedHeight > vh - vMargin && rect.top - gap - estimatedHeight >= vMargin) {
			top = rect.top - gap - estimatedHeight;
		} else {
			top = Math.max(vMargin, Math.min(top, vh - estimatedHeight - vMargin));
		}

		return `top: ${top.toFixed(2)}px; left: ${left.toFixed(2)}px; width: ${desiredWidth.toFixed(2)}px; bottom: auto; transform: none; ${zRule}`;
	});

	const selectedSet = $derived(new Set(selectedIds));

	const selectedOrderedIds = $derived(
		reconcileStore.eligibleAccounts
			.filter((acc) => selectedSet.has(acc.accountId))
			.map((acc) => acc.accountId)
	);

	const matchedEligibleIds = $derived(
		reconcileStore.eligibleAccounts
			.filter((acc) => acc.bankBalanceMatchesCleared)
			.map((acc) => acc.accountId)
	);

	const popoverStyle = $derived.by(() => {
		const rect = reconcileStore.checklistAnchorRect;
		const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
		const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
		const width = Math.min(352, vw - 24);
		if (!rect) {
			return `top: 64px; right: 20px; width: ${width}px; pointer-events: auto; z-index: 10005;`;
		}
		const maxTop = Math.max(12, vh - 480);
		const top = Math.max(12, Math.min(Math.round(rect.bottom + 8), maxTop));
		const left = Math.max(12, Math.min(Math.round(rect.right - width), vw - width - 12));
		return `top: ${top}px; left: ${left}px; width: ${width}px; pointer-events: auto; z-index: 10005;`;
	});

	const progressPct = $derived.by(() => {
		const total = reconcileStore.queue.length;
		if (total === 0) return 0;
		return Math.round(((reconcileStore.currentIndex + 1) / total) * 100);
	});

	function toggleAccount(accountId: string) {
		if (selectedSet.has(accountId)) {
			selectedIds = selectedIds.filter((id) => id !== accountId);
		} else {
			selectedIds = [...selectedIds, accountId];
		}
	}

	function selectAll() {
		selectedIds = reconcileStore.eligibleAccounts.map((a) => a.accountId);
	}

	function selectNone() {
		selectedIds = [];
	}

	function selectDefaults() {
		selectedIds = [...reconcileStore.defaultSelectedAccountIds];
	}

	function selectMatchedOnly() {
		selectedIds = [...matchedEligibleIds];
	}

	async function toggleAccountDefault(acc: AccountReconcileItem) {
		const nextExcluded = !reconcileStore.isAccountExcludedByDefault(acc.accountId);
		await reconcileStore.setAccountExcludedByDefault(acc.accountId, nextExcluded);
		if (nextExcluded) {
			selectedIds = selectedIds.filter((id) => id !== acc.accountId);
		} else if (!selectedSet.has(acc.accountId)) {
			selectedIds = [...selectedIds, acc.accountId];
		}
	}

	function handleStart() {
		if (selectedOrderedIds.length === 0) return;
		reconcileStore.startWalkthrough(selectedOrderedIds);
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (reconcileStore.checklistOpen) {
			e.preventDefault();
			e.stopPropagation();
			reconcileStore.closeChecklist();
		} else if (reconcileStore.walkthroughStatus === 'completed') {
			e.preventDefault();
			e.stopPropagation();
			reconcileStore.dismissCompletion();
		}
	}

	function completionHeading(reconciled: number, total: number): string {
		if (reconciled === 1 && total === 1) return 'Account reconciled';
		if (reconciled === total) return `All ${reconciled} accounts reconciled`;
		return `${reconciled} of ${total} accounts reconciled`;
	}

	function isInsideChecklistOrTrigger(e: PointerEvent): boolean {
		const keepSelector =
			'[data-ap-reconcile-popover="true"], [data-ap-bulk-reconcile-btn="true"], [data-ap-reconcile-badge="true"]';

		if (typeof e.composedPath === 'function') {
			for (const node of e.composedPath()) {
				if (node instanceof Element && node.matches(keepSelector)) {
					return true;
				}
			}
		}

		const targetEl =
			e.target instanceof Element
				? e.target
				: e.target instanceof Node
					? e.target.parentElement
					: null;
		if (targetEl && targetEl.closest(keepSelector)) {
			return true;
		}

		if (popoverEl && e.target instanceof Node && popoverEl.contains(e.target)) {
			return true;
		}

		if (popoverEl && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
			const rect = popoverEl.getBoundingClientRect();
			if (
				rect.width > 0 &&
				rect.height > 0 &&
				e.clientX >= rect.left &&
				e.clientX <= rect.right &&
				e.clientY >= rect.top &&
				e.clientY <= rect.bottom
			) {
				return true;
			}
		}

		return false;
	}

	$effect(() => {
		if (!reconcileStore.checklistOpen || typeof window === 'undefined') return;

		let listenerAttached = false;
		const handleOutsidePointerDown = (e: PointerEvent) => {
			if (!reconcileStore.checklistOpen) return;
			if (isInsideChecklistOrTrigger(e)) return;
			reconcileStore.closeChecklist();
		};

		const rafId = window.requestAnimationFrame(() => {
			if (!reconcileStore.checklistOpen) return;
			window.addEventListener('pointerdown', handleOutsidePointerDown, false);
			listenerAttached = true;
		});

		return () => {
			window.cancelAnimationFrame(rafId);
			if (listenerAttached) {
				window.removeEventListener('pointerdown', handleOutsidePointerDown, false);
			}
		};
	});

	$effect(() => {
		if (reconcileStore.walkthroughStatus !== 'completed' || typeof window === 'undefined') return;

		let listenerAttached = false;
		const handleCompletionPointerDown = () => {
			if (reconcileStore.walkthroughStatus === 'completed') {
				reconcileStore.dismissCompletion();
			}
		};

		const rafId = window.requestAnimationFrame(() => {
			if (reconcileStore.walkthroughStatus !== 'completed') return;
			window.addEventListener('pointerdown', handleCompletionPointerDown, false);
			listenerAttached = true;
		});

		return () => {
			window.cancelAnimationFrame(rafId);
			if (listenerAttached) {
				window.removeEventListener('pointerdown', handleCompletionPointerDown, false);
			}
		};
	});

	function accountSubline(acc: AccountReconcileItem): string {
		const txPart =
			acc.clearedUnreconciledCount === 1 ? '1 cleared' : `${acc.clearedUnreconciledCount} cleared`;
		const bankPart = acc.bankBalanceMatchesCleared
			? 'Bank matches'
			: acc.isLinked
				? acc.isDirectImportError
					? 'Link needs attention'
					: 'Check bank balance'
				: 'Unlinked';
		return `${txPart} · ${bankPart} · ${formatRelativeReconciled(acc.lastReconciledAt)}`;
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<svelte:boundary
	onerror={(err) => {
		log.error('reconcile_overlay.render_error', err);
		reconcileStore.closeChecklist();
	}}
>
	{#if reconcileStore.checklistOpen}
		<div
			bind:this={popoverEl}
			use:dialogFocusTrap={{ trapTab: false, restoreFocus: true, autoFocus: true }}
			data-ap-reconcile-popover="true"
			class="ap-rec-popover"
			style={popoverStyle}
			role="dialog"
			aria-modal="false"
			aria-labelledby="ap-rec-popover-title"
			tabindex="-1"
			onpointerdown={(e) => e.stopPropagation()}
			onmousedown={(e) => e.stopPropagation()}
			onkeydown={(e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					reconcileStore.closeChecklist();
					return;
				}
				e.stopPropagation();
			}}
		>
			<div class="ap-rec-header">
				<div class="ap-rec-header-text">
					<h2 id="ap-rec-popover-title" class="ap-rec-title">Bulk Reconcile</h2>
					<p class="ap-rec-subtitle">
						{reconcileStore.eligibleCount}
						{reconcileStore.eligibleCount === 1 ? 'account' : 'accounts'} with cleared transactions
					</p>
				</div>
				<button
					type="button"
					class="ap-rec-icon-btn"
					aria-label="Close bulk reconcile checklist"
					onclick={() => reconcileStore.closeChecklist()}
				>
					<X size={15} />
				</button>
			</div>

			<div class="ap-rec-toolbar">
				<div class="ap-rec-toolbar-actions">
					<button type="button" class="ap-rec-link-btn" onclick={selectAll}>All</button>
					<span class="ap-rec-sep">·</span>
					<button type="button" class="ap-rec-link-btn" onclick={selectNone}>None</button>
					{#if reconcileStore.hasExcludedDefaultsInEligible}
						<span class="ap-rec-sep">·</span>
						<button
							type="button"
							class="ap-rec-link-btn"
							onclick={selectDefaults}
							title="Reset selection to your saved default accounts"
						>
							Defaults
						</button>
					{/if}
					{#if matchedEligibleIds.length > 0 && matchedEligibleIds.length < reconcileStore.eligibleCount}
						<span class="ap-rec-sep">·</span>
						<button type="button" class="ap-rec-link-btn" onclick={selectMatchedOnly}>
							Bank Matched ({matchedEligibleIds.length})
						</button>
					{/if}
				</div>
				<label class="ap-rec-tracking-toggle">
					<input
						type="checkbox"
						checked={settingsService.reconcileIncludeTracking}
						onchange={(e) =>
							settingsService.saveSetting('reconcileIncludeTracking', e.currentTarget.checked)}
					/>
					<span>Tracking</span>
				</label>
			</div>

			{#snippet accountRow(acc: AccountReconcileItem)}
				{@const excludedByDefault = reconcileStore.isAccountExcludedByDefault(acc.accountId)}
				<div class="ap-rec-row-wrap" data-excluded-default={excludedByDefault ? 'true' : 'false'}>
					<label class="ap-rec-row">
						<span class="ap-rec-checkbox-wrap">
							<input
								type="checkbox"
								checked={selectedSet.has(acc.accountId)}
								onchange={() => toggleAccount(acc.accountId)}
							/>
							<span class="ap-rec-checkbox-box" aria-hidden="true">
								{#if selectedSet.has(acc.accountId)}
									<Check size={11} strokeWidth={3} />
								{/if}
							</span>
						</span>
						<span
							class="ap-rec-dot"
							data-status={acc.bankBalanceMatchesCleared ? 'matched' : 'attention'}
							aria-hidden="true"
						></span>
						<span class="ap-rec-row-info">
							<span class="ap-rec-row-name">{acc.name}</span>
							<span class="ap-rec-row-meta">{accountSubline(acc)}</span>
						</span>
					</label>
					<button
						type="button"
						class="ap-rec-default-btn"
						class:is-manual={excludedByDefault}
						aria-pressed={excludedByDefault}
						aria-label={excludedByDefault
							? `Include ${acc.name} by default in bulk reconcile`
							: `Skip ${acc.name} by default in bulk reconcile`}
						title={excludedByDefault
							? 'Excluded from default batch reconcile — click to include by default'
							: 'Always skip in default batch reconcile'}
						onclick={() => toggleAccountDefault(acc)}
					>
						{#if excludedByDefault}
							<span>Manual</span>
						{:else}
							<EyeOff size={12} />
						{/if}
					</button>
				</div>
			{/snippet}

			<div class="ap-rec-list">
				{#if reconcileStore.eligibleAccounts.length === 0}
					<div class="ap-rec-empty">
						No eligible accounts have cleared, unreconciled transactions.
					</div>
				{:else}
					{#if reconcileStore.eligibleCashAccounts.length > 0}
						<div class="ap-rec-group-label">Cash &amp; Credit</div>
						{#each reconcileStore.eligibleCashAccounts as acc (acc.accountId)}
							{@render accountRow(acc)}
						{/each}
					{/if}

					{#if reconcileStore.eligibleTrackingAccounts.length > 0}
						<div class="ap-rec-group-label">Tracking</div>
						{#each reconcileStore.eligibleTrackingAccounts as acc (acc.accountId)}
							{@render accountRow(acc)}
						{/each}
					{/if}
				{/if}
			</div>

			<div class="ap-rec-footer">
				<div class="ap-rec-legend">
					<span class="ap-rec-legend-item">
						<span class="ap-rec-dot" data-status="matched"></span>
						<span>Bank matches</span>
					</span>
					<span class="ap-rec-legend-item">
						<span class="ap-rec-dot" data-status="attention"></span>
						<span>Review / Unlinked</span>
					</span>
				</div>
				<button
					type="button"
					class="ap-rec-primary-btn"
					disabled={selectedOrderedIds.length === 0}
					onclick={handleStart}
				>
					<Play size={13} />
					<span>Start Walkthrough ({selectedOrderedIds.length})</span>
				</button>
			</div>
		</div>
	{/if}

	{#if isWalkthroughHudVisible}
		<div
			bind:this={hudEl}
			use:portalToBody
			data-ap-reconcile-hud="true"
			data-attached={isHudAttached ? 'true' : 'false'}
			class="ap-rec-hud is-attached"
			class:is-paused={reconcileStore.walkthroughStatus === 'paused'}
			style={hudStyle}
			role="region"
			aria-label="Bulk reconcile progress"
		>
			<div class="ap-rec-hud-body">
				<div class="ap-rec-hud-left">
					<div class="ap-rec-hud-status" role="status" aria-live="polite">
						<span class="ap-rec-hud-step">
							{reconcileStore.currentIndex + 1} of {reconcileStore.queue.length}
						</span>
						{#if reconcileStore.currentAccount}
							<span
								class="ap-rec-dot"
								data-status={reconcileStore.currentAccount.bankBalanceMatchesCleared
									? 'matched'
									: 'attention'}
								aria-hidden="true"
							></span>
							<span class="ap-rec-hud-name" title={reconcileStore.currentAccount.name}>
								{reconcileStore.currentAccount.name}
							</span>
							{#if reconcileStore.walkthroughStatus === 'navigating'}
								<span class="ap-rec-hud-pill">Opening…</span>
							{:else if reconcileStore.walkthroughStatus === 'paused'}
								<span
									class="ap-rec-hud-pill ap-rec-hud-pill-paused"
									title={reconcileStore.pauseReason || 'Paused'}
								>
									Paused
								</span>
							{/if}
						{/if}
					</div>
					<button
						type="button"
						class="ap-rec-hud-close ap-rec-hud-close-end"
						use:directClick={() => reconcileStore.stopWalkthrough()}
						title="Stop bulk reconcile"
						aria-label="Stop bulk reconcile"
					>
						<X size={14} />
					</button>
				</div>

				<span class="ap-rec-hud-divider" aria-hidden="true"></span>

				<div class="ap-rec-hud-actions">
					<button
						type="button"
						class="ap-rec-hud-btn"
						disabled={reconcileStore.currentIndex === 0}
						use:directClick={() => reconcileStore.goPrevious()}
						title="Previous account"
					>
						<ChevronLeft size={14} />
						<span>Prev</span>
					</button>
					{#if reconcileStore.walkthroughStatus === 'paused'}
						<button
							type="button"
							class="ap-rec-hud-btn ap-rec-hud-btn-primary"
							use:directClick={() => reconcileStore.reopenNativeReconcile()}
						>
							<RefreshCw size={12} />
							<span>Reconcile</span>
						</button>
					{/if}
					<button
						type="button"
						class="ap-rec-hud-btn"
						use:directClick={() => reconcileStore.skipCurrent()}
						title="Skip to next account"
					>
						<span>Skip</span>
						<SkipForward size={13} />
					</button>
				</div>
			</div>
			<div class="ap-rec-hud-progress-track" aria-hidden="true">
				<div class="ap-rec-hud-progress-fill" style="width: {progressPct}%"></div>
			</div>
		</div>
	{:else if reconcileStore.walkthroughStatus === 'completed' && reconcileStore.completionSummary}
		{#if reconcileStore.completionSummary.reconciled > 0}
			<div
				data-ap-reconcile-celebration="true"
				class="ap-rec-celebrate"
				style="pointer-events: auto; z-index: 10005;"
				role="status"
				aria-live="polite"
			>
				<button
					type="button"
					class="ap-rec-celebrate-close"
					aria-label="Dismiss"
					onclick={() => reconcileStore.dismissCompletion()}
				>
					<X size={14} />
				</button>
				<svg
					class="ap-rec-celebrate-art"
					viewBox="0 0 96 88"
					width="84"
					height="77"
					fill="none"
					aria-hidden="true"
				>
					<!-- Sparkles -->
					<g
						stroke="var(--statusPositive, var(--ynab-color-positive))"
						stroke-width="2"
						stroke-linecap="round"
					>
						<line x1="20" y1="14" x2="20" y2="22" />
						<line x1="16" y1="18" x2="24" y2="18" />
						<line x1="17" y1="15" x2="23" y2="21" />
						<line x1="23" y1="15" x2="17" y2="21" />
						<line x1="75" y1="22" x2="75" y2="28" />
						<line x1="72" y1="25" x2="78" y2="25" />
						<line x1="15" y1="36" x2="15" y2="42" />
						<line x1="12" y1="39" x2="18" y2="39" />
					</g>
					<!-- Padlock shackle -->
					<path
						d="M35 37V25a13 13 0 0 1 26 0v12"
						stroke="var(--actionPrimary, var(--ynab-color-accent))"
						stroke-width="4.5"
						stroke-linecap="round"
					/>
					<!-- Padlock body -->
					<rect
						x="27"
						y="36"
						width="42"
						height="38"
						rx="7"
						fill="var(--actionPrimary, var(--ynab-color-accent))"
					/>
					<!-- Checkmark badge -->
					<circle
						cx="48"
						cy="55"
						r="12"
						fill="var(--statusPositive, var(--ynab-color-positive))"
						stroke="var(--backgroundPrimary, var(--ynab-color-background))"
						stroke-width="2"
					/>
					<path
						d="M42.5 55.2l3.7 3.8 7.3-7.5"
						stroke="var(--backgroundPrimary, var(--ynab-color-background))"
						stroke-width="2.6"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
				<div class="ap-rec-celebrate-title">
					{completionHeading(
						reconcileStore.completionSummary.reconciled,
						reconcileStore.completionSummary.total
					)}
				</div>
				<div class="ap-rec-celebrate-sub">Time for the reconciliation dance!</div>
			</div>
		{:else}
			<div
				data-ap-reconcile-hud="true"
				class="ap-rec-hud is-attached ap-rec-hud-complete"
				style="pointer-events: auto; z-index: 10005;"
				role="region"
				aria-label="Bulk reconcile summary"
			>
				<div class="ap-rec-hud-body">
					<div class="ap-rec-hud-left">
						<div class="ap-rec-hud-status" role="status" aria-live="polite">
							<span class="ap-rec-complete-icon">
								<CheckCircle2 size={15} />
							</span>
							<span class="ap-rec-hud-name">
								0 of {reconcileStore.completionSummary.total} reconciled
							</span>
						</div>
						<button
							type="button"
							class="ap-rec-hud-close ap-rec-hud-close-end"
							aria-label="Dismiss"
							title="Dismiss"
							onclick={() => reconcileStore.dismissCompletion()}
						>
							<X size={14} />
						</button>
					</div>
					<span class="ap-rec-hud-divider" aria-hidden="true"></span>
					<div class="ap-rec-hud-actions">
						<button
							type="button"
							class="ap-rec-hud-btn"
							onclick={() => {
								reconcileStore.navigateToAllAccountsPage();
								reconcileStore.dismissCompletion();
							}}
						>
							All Accounts
						</button>
					</div>
				</div>
			</div>
		{/if}
	{/if}
</svelte:boundary>

<style>
	.ap-rec-popover {
		position: fixed;
		z-index: 10005;
		pointer-events: auto;
		font-family: Figtree, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
		max-height: min(460px, calc(100vh - 24px));
		display: flex;
		flex-direction: column;
		border-radius: 10px;
		background-color: var(--backgroundPrimary, var(--ynab-color-background));
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		border: 1px solid var(--separatorStrong, var(--ynab-border-default));
		box-shadow:
			0 14px 36px color-mix(in srgb, var(--ynab-color-text-primary) 22%, transparent),
			0 2px 8px color-mix(in srgb, var(--ynab-color-text-primary) 10%, transparent);
		overflow: hidden;
	}

	.ap-rec-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 14px 10px;
		border-bottom: 1px solid var(--separatorStandard, var(--ynab-border-default));
		background-color: var(--backgroundSecondary, var(--ynab-color-surface));
	}

	.ap-rec-header-text {
		min-width: 0;
	}

	.ap-rec-title {
		margin: 0;
		font-size: 14px;
		font-weight: 700;
		line-height: 1.25;
		color: var(--labelPrimary, var(--ynab-color-text-primary));
	}

	.ap-rec-subtitle {
		margin: 2px 0 0;
		font-size: 11px;
		font-weight: 500;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		font-variant-numeric: tabular-nums;
	}

	.ap-rec-icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border-radius: 6px;
		border: 1px solid var(--separatorStandard, var(--ynab-border-default));
		background: transparent;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		cursor: pointer;
		flex-shrink: 0;
	}

	.ap-rec-icon-btn:hover {
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		background-color: var(
			--backgroundGroupedPrimary,
			color-mix(in srgb, var(--ynab-color-text-primary) 6%, transparent)
		);
	}

	.ap-rec-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 14px;
		border-bottom: 1px solid var(--separatorStandard, var(--ynab-border-default));
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.ap-rec-toolbar-actions {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.ap-rec-link-btn {
		background: none;
		border: none;
		padding: 0;
		font-size: 11px;
		font-weight: 600;
		color: var(--actionPrimary, var(--ynab-color-accent));
		cursor: pointer;
		font-variant-numeric: tabular-nums;
	}

	.ap-rec-link-btn:hover {
		text-decoration: underline;
	}

	.ap-rec-sep {
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}

	.ap-rec-tracking-toggle {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		font-weight: 600;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		cursor: pointer;
		user-select: none;
	}

	.ap-rec-tracking-toggle input {
		margin: 0;
		accent-color: var(--actionPrimary, var(--ynab-color-accent));
		cursor: pointer;
	}

	.ap-rec-list {
		overflow-y: auto;
		padding: 6px 8px 8px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-height: 280px;
	}

	.ap-rec-empty {
		padding: 20px 10px;
		text-align: center;
		font-size: 12px;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}

	.ap-rec-group-label {
		padding: 6px 6px 3px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}

	.ap-rec-row-wrap {
		display: flex;
		align-items: center;
		gap: 4px;
		padding-right: 4px;
		border-radius: 7px;
		transition: background-color 0.12s ease;
	}

	.ap-rec-row-wrap:hover,
	.ap-rec-row-wrap:focus-within {
		background-color: var(
			--backgroundGroupedPrimary,
			color-mix(in srgb, var(--ynab-color-accent) 8%, transparent)
		);
	}

	.ap-rec-row {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 7px 6px 7px 8px;
		border-radius: 7px;
		cursor: pointer;
		flex: 1;
		min-width: 0;
	}

	.ap-rec-row-wrap[data-excluded-default='true'] .ap-rec-row-name {
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}

	.ap-rec-default-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 22px;
		min-width: 22px;
		padding: 0 5px;
		border-radius: 9999px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		font-family: inherit;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.02em;
		cursor: pointer;
		flex-shrink: 0;
		opacity: 0;
		transition:
			opacity 0.12s ease,
			background-color 0.12s ease,
			color 0.12s ease,
			border-color 0.12s ease;
	}

	.ap-rec-row-wrap:hover .ap-rec-default-btn,
	.ap-rec-row-wrap:focus-within .ap-rec-default-btn,
	.ap-rec-default-btn.is-manual {
		opacity: 1;
	}

	.ap-rec-default-btn:hover {
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		background-color: var(
			--backgroundSecondary,
			color-mix(in srgb, var(--ynab-color-text-primary) 8%, transparent)
		);
		border-color: var(--separatorStandard, var(--ynab-border-default));
	}

	.ap-rec-default-btn.is-manual {
		background-color: color-mix(
			in srgb,
			var(--statusWarning, var(--ynab-color-warning)) 14%,
			transparent
		);
		border-color: color-mix(
			in srgb,
			var(--statusWarning, var(--ynab-color-warning)) 32%,
			transparent
		);
		color: var(--statusWarning, var(--ynab-color-warning));
		padding: 0 7px;
	}

	.ap-rec-default-btn:focus-visible {
		outline: 2px solid var(--actionPrimary, var(--ynab-color-accent));
		outline-offset: 1px;
		opacity: 1;
	}

	.ap-rec-checkbox-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 15px;
		height: 15px;
		flex-shrink: 0;
	}

	.ap-rec-checkbox-wrap input {
		position: absolute;
		opacity: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		cursor: pointer;
	}

	.ap-rec-checkbox-box {
		width: 15px;
		height: 15px;
		border-radius: 4px;
		border: 1.5px solid var(--separatorStrong, var(--ynab-border-default));
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--buttonPrimaryLabel, var(--sidebarLabelPrimary, var(--ynab-color-surface)));
		transition:
			background-color 0.12s ease,
			border-color 0.12s ease;
	}

	.ap-rec-checkbox-wrap input:checked + .ap-rec-checkbox-box {
		background-color: var(--actionPrimary, var(--ynab-color-accent));
		border-color: var(--actionPrimary, var(--ynab-color-accent));
	}

	.ap-rec-dot {
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		flex-shrink: 0;
	}

	.ap-rec-dot[data-status='matched'] {
		background-color: var(--statusPositive, var(--ynab-color-positive));
	}

	.ap-rec-dot[data-status='attention'] {
		background-color: var(--statusWarning, var(--ynab-color-warning));
	}

	.ap-rec-row-info {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}

	.ap-rec-row-name {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ap-rec-row-meta {
		font-size: 11px;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ap-rec-footer {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 14px 12px;
		border-top: 1px solid var(--separatorStandard, var(--ynab-border-default));
		background-color: var(--backgroundSecondary, var(--ynab-color-surface));
	}

	.ap-rec-legend {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 10.5px;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}

	.ap-rec-legend-item {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.ap-rec-primary-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 100%;
		height: 34px;
		border: none;
		border-radius: 6px;
		background-color: var(--actionPrimary, var(--ynab-color-accent));
		color: var(--buttonPrimaryLabel, var(--sidebarLabelPrimary, var(--ynab-color-surface)));
		font-family: inherit;
		font-size: 13px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.ap-rec-primary-btn:hover:not(:disabled) {
		background-color: var(
			--actionPrimaryActive,
			color-mix(in srgb, var(--ynab-color-accent) 88%, var(--ynab-color-text-primary))
		);
	}

	.ap-rec-primary-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	/* Stepper HUD — pinned to the top-right reconcile corner across all phases:
	   below the native reconcile modal when open, below the Reconcile header button
	   when hidden, and parked top-right during start/navigation/completion */
	.ap-rec-hud {
		position: fixed;
		top: 64px;
		right: 20px;
		width: 264px;
		z-index: 2147483000;
		pointer-events: auto;
		max-width: calc(100vw - 24px);
		border-radius: 10px;
		background-color: var(--sidebarBackground, var(--ynab-color-surface));
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		border: 1px solid
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 14%,
				transparent
			);
		box-shadow:
			0 10px 28px
				color-mix(in srgb, var(--backgroundPrimary, var(--ynab-color-background)) 45%, transparent),
			0 2px 8px
				color-mix(in srgb, var(--backgroundPrimary, var(--ynab-color-background)) 25%, transparent);
		font-family: Figtree, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
		overflow: hidden;
		box-sizing: border-box;
	}

	.ap-rec-hud.is-attached {
		border-radius: 10px;
		max-width: none;
	}

	.ap-rec-hud-body {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 6px 10px;
		box-sizing: border-box;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-body {
		flex-direction: column;
		align-items: stretch;
		gap: 0;
		min-height: 0;
		padding: 0;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-left {
		width: 100%;
		padding: 8px 8px 7px 10px;
		gap: 6px;
		box-sizing: border-box;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-name {
		flex: 1 1 auto;
		max-width: none;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-close-end {
		margin-left: auto;
		width: 22px;
		height: 22px;
	}

	.ap-rec-hud.is-attached > .ap-rec-hud-body > .ap-rec-hud-divider {
		width: 100%;
		height: 1px;
		background-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 12%,
			transparent
		);
	}

	.ap-rec-hud.is-attached .ap-rec-hud-actions {
		width: 100%;
		justify-content: stretch;
		flex-wrap: nowrap;
		gap: 6px;
		padding: 7px 8px 8px;
		box-sizing: border-box;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-btn {
		flex: 1 1 0;
		min-width: 0;
		justify-content: center;
		height: 30px;
		padding: 0 8px;
		font-size: 12px;
		font-weight: 700;
		gap: 4px;
		border-radius: 6px;
		border: 1px solid
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 16%,
				transparent
			);
		background-color: var(
			--sidebarButtonSecondaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 10%,
				transparent
			)
		);
		transition:
			background-color 0.12s ease,
			border-color 0.12s ease,
			opacity 0.12s ease;
	}

	.ap-rec-hud.is-attached .ap-rec-hud-btn:hover:not(:disabled) {
		background-color: var(
			--sidebarButtonTertiaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 18%,
				transparent
			)
		);
		border-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 28%,
			transparent
		);
	}

	.ap-rec-hud.is-attached .ap-rec-hud-btn:disabled {
		opacity: 0.38;
		background-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 4%,
			transparent
		);
		border-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 10%,
			transparent
		);
	}

	.ap-rec-hud.is-attached .ap-rec-hud-btn-primary {
		background-color: var(--actionPrimary, var(--ynab-color-accent));
		border-color: transparent;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
	}

	.ap-rec-hud.is-attached .ap-rec-hud-btn-primary:hover:not(:disabled) {
		background-color: color-mix(
			in srgb,
			var(--actionPrimary, var(--ynab-color-accent)) 88%,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary))
		);
		border-color: transparent;
	}

	.ap-rec-hud-close:focus-visible,
	.ap-rec-hud-btn:focus-visible {
		outline: 2px solid var(--actionPrimary, var(--ynab-color-accent));
		outline-offset: 1px;
	}

	.ap-rec-hud-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(
			--sidebarLabelSecondary,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 80%,
				transparent
			)
		);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			background-color 0.12s ease,
			color 0.12s ease;
	}

	.ap-rec-hud-close:hover {
		background-color: var(
			--sidebarButtonSecondaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 14%,
				transparent
			)
		);
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
	}

	.ap-rec-hud-left {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		flex: 1;
	}

	.ap-rec-hud-status {
		display: flex;
		align-items: center;
		gap: inherit;
		min-width: 0;
		flex: 1 1 auto;
	}

	.ap-rec-hud-step {
		font-size: 12px;
		font-weight: 700;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.ap-rec-hud-name {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		max-width: 200px;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ap-rec-hud-pill {
		padding: 2px 7px;
		border-radius: 9999px;
		background-color: var(
			--sidebarButtonSecondaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 14%,
				transparent
			)
		);
		color: var(
			--sidebarLabelSecondary,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 85%,
				transparent
			)
		);
		font-size: 11px;
		font-weight: 600;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.ap-rec-hud-pill-paused {
		background-color: color-mix(
			in srgb,
			var(--statusWarning, var(--ynab-color-warning)) 18%,
			transparent
		);
		color: var(--statusWarning, var(--ynab-color-warning));
	}

	.ap-rec-hud-divider {
		width: 1px;
		height: 18px;
		background-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 20%,
			transparent
		);
		flex-shrink: 0;
	}

	.ap-rec-hud-actions {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
	}

	.ap-rec-hud-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 28px;
		padding: 0 7px;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		font-family: inherit;
		font-size: 12.5px;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
		transition: background-color 0.12s ease;
	}

	.ap-rec-hud-btn:hover:not(:disabled) {
		background-color: var(
			--sidebarButtonSecondaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 14%,
				transparent
			)
		);
	}

	.ap-rec-hud-btn:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.ap-rec-hud-btn-primary {
		background-color: var(--actionPrimary, var(--ynab-color-accent));
		color: var(--buttonPrimaryLabel, var(--sidebarLabelPrimary, var(--ynab-color-surface)));
	}

	.ap-rec-hud-btn-primary:hover:not(:disabled) {
		background-color: var(
			--sidebarButtonTertiaryBackground,
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 22%,
				transparent
			)
		);
	}

	.ap-rec-hud-progress-track {
		width: 100%;
		height: 2px;
		background-color: color-mix(
			in srgb,
			var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 8%,
			transparent
		);
	}

	.ap-rec-hud-progress-fill {
		height: 100%;
		background-color: var(--actionPrimary, var(--ynab-color-accent));
		transition: width 0.25s ease;
	}

	.ap-rec-complete-icon {
		display: inline-flex;
		color: var(--statusPositive, var(--ynab-color-positive));
		flex-shrink: 0;
	}

	.ap-rec-celebrate {
		position: fixed;
		top: 64px;
		right: 20px;
		z-index: 10005;
		pointer-events: auto;
		width: 276px;
		padding: 20px 18px 18px;
		border-radius: 10px;
		background-color: var(--backgroundPrimary, var(--ynab-color-background));
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		border: 1px solid var(--separatorStrong, var(--ynab-border-default));
		box-shadow:
			0 14px 36px color-mix(in srgb, var(--ynab-color-text-primary) 22%, transparent),
			0 2px 8px color-mix(in srgb, var(--ynab-color-text-primary) 10%, transparent);
		font-family: Figtree, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	.ap-rec-celebrate-close {
		position: absolute;
		top: 8px;
		right: 8px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border-radius: 6px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
		cursor: pointer;
	}

	.ap-rec-celebrate-close:hover {
		color: var(--labelPrimary, var(--ynab-color-text-primary));
		background-color: var(
			--backgroundGroupedPrimary,
			color-mix(in srgb, var(--ynab-color-text-primary) 6%, transparent)
		);
	}

	.ap-rec-celebrate-art {
		margin-bottom: 10px;
	}

	.ap-rec-celebrate-title {
		font-size: 16px;
		font-weight: 700;
		line-height: 1.25;
		color: var(--labelPrimary, var(--ynab-color-text-primary));
	}

	.ap-rec-celebrate-sub {
		margin-top: 3px;
		font-size: 13px;
		font-weight: 500;
		line-height: 1.35;
		color: var(--labelSecondary, var(--ynab-color-text-secondary));
	}
</style>
