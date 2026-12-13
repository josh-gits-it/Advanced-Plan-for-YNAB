<script lang="ts">
	import { tick, untrack } from 'svelte';
	import {
		Check,
		CheckCircle2,
		ChevronLeft,
		Play,
		RefreshCw,
		SkipForward,
		X
	} from '@lucide/svelte';
	import { createLogger } from '$lib/services/logger';
	import {
		formatRelativeReconciled,
		reconcileStore,
		type AccountReconcileItem
	} from '$lib/services/reconcileStore.svelte';
	import { settingsService } from '$lib/services/settingsService.svelte';

	const log = createLogger('reconcileOverlay');

	let selectedIds = $state<string[]>([]);
	let popoverEl = $state<HTMLDivElement | null>(null);
	let wasChecklistOpen = false;
	let prevIncludeTracking = settingsService.reconcileIncludeTracking;

	function sameStringArray(a: string[], b: string[]): boolean {
		if (a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) {
			if (a[i] !== b[i]) return false;
		}
		return true;
	}

	$effect(() => {
		const isOpen = reconcileStore.checklistOpen;
		const eligible = reconcileStore.eligibleAccounts;
		const includeTracking = settingsService.reconcileIncludeTracking;
		const currentSelected = untrack(() => selectedIds);

		let nextSelected = currentSelected;
		if (isOpen && !wasChecklistOpen) {
			nextSelected = eligible.map((a) => a.accountId);
		} else if (isOpen && includeTracking !== prevIncludeTracking) {
			const eligibleSet = new Set(eligible.map((a) => a.accountId));
			if (includeTracking) {
				const merged = new Set(currentSelected.filter((id) => eligibleSet.has(id)));
				for (const acc of eligible) {
					if (!acc.onBudget) merged.add(acc.accountId);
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

	function selectMatchedOnly() {
		selectedIds = [...matchedEligibleIds];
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
		if (!reconcileStore.checklistOpen) return;
		void tick().then(() => {
			if (reconcileStore.checklistOpen) {
				popoverEl?.focus();
			}
		});
	});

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

			<div class="ap-rec-list">
				{#if reconcileStore.eligibleAccounts.length === 0}
					<div class="ap-rec-empty">
						No eligible accounts have cleared, unreconciled transactions.
					</div>
				{:else}
					{#if reconcileStore.eligibleCashAccounts.length > 0}
						<div class="ap-rec-group-label">Cash &amp; Credit</div>
						{#each reconcileStore.eligibleCashAccounts as acc (acc.accountId)}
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
						{/each}
					{/if}

					{#if reconcileStore.eligibleTrackingAccounts.length > 0}
						<div class="ap-rec-group-label">Tracking</div>
						{#each reconcileStore.eligibleTrackingAccounts as acc (acc.accountId)}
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

	{#if reconcileStore.walkthroughStatus === 'navigating' || reconcileStore.walkthroughStatus === 'awaiting_reconcile' || reconcileStore.walkthroughStatus === 'paused'}
		<div
			data-ap-reconcile-hud="true"
			class="ap-rec-hud"
			style="pointer-events: auto; z-index: 10005;"
			role="status"
			aria-live="polite"
		>
			<div class="ap-rec-hud-body">
				<button
					type="button"
					class="ap-rec-hud-close"
					onclick={() => reconcileStore.stopWalkthrough()}
					title="Stop bulk reconcile"
					aria-label="Stop bulk reconcile"
				>
					<X size={14} />
				</button>

				<div class="ap-rec-hud-left">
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

				<span class="ap-rec-hud-divider" aria-hidden="true"></span>

				<div class="ap-rec-hud-actions">
					{#if reconcileStore.walkthroughStatus === 'paused'}
						<button
							type="button"
							class="ap-rec-hud-btn ap-rec-hud-btn-primary"
							onclick={() => reconcileStore.reopenNativeReconcile()}
						>
							<RefreshCw size={13} />
							<span>Reconcile</span>
						</button>
						<span class="ap-rec-hud-divider" aria-hidden="true"></span>
					{/if}
					<button
						type="button"
						class="ap-rec-hud-btn"
						disabled={reconcileStore.currentIndex === 0}
						onclick={() => reconcileStore.goPrevious()}
						title="Previous account"
					>
						<ChevronLeft size={14} />
						<span>Prev</span>
					</button>
					<button
						type="button"
						class="ap-rec-hud-btn"
						onclick={() => reconcileStore.skipCurrent()}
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
				class="ap-rec-hud ap-rec-hud-complete"
				style="pointer-events: auto; z-index: 10005;"
				role="status"
				aria-live="polite"
			>
				<div class="ap-rec-hud-body">
					<button
						type="button"
						class="ap-rec-hud-close"
						aria-label="Dismiss"
						title="Dismiss"
						onclick={() => reconcileStore.dismissCompletion()}
					>
						<X size={14} />
					</button>
					<div class="ap-rec-hud-left">
						<span class="ap-rec-complete-icon">
							<CheckCircle2 size={15} />
						</span>
						<span class="ap-rec-hud-name">
							0 of {reconcileStore.completionSummary.total} reconciled
						</span>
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

	.ap-rec-row {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 7px 8px;
		border-radius: 7px;
		cursor: pointer;
		transition: background-color 0.12s ease;
	}

	.ap-rec-row:hover {
		background-color: var(
			--backgroundGroupedPrimary,
			color-mix(in srgb, var(--ynab-color-accent) 8%, transparent)
		);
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

	/* Floating Stepper HUD — matches YNAB's native dark-navy bottom floating toolbar */
	.ap-rec-hud {
		position: fixed;
		bottom: 20px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 10005;
		pointer-events: auto;
		max-width: calc(100vw - 24px);
		border-radius: 12px;
		background-color: var(--sidebarBackground, var(--ynab-color-surface));
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		border: 1px solid
			color-mix(
				in srgb,
				var(--sidebarLabelPrimary, var(--ynab-color-text-primary)) 12%,
				transparent
			);
		box-shadow:
			0 10px 28px color-mix(in srgb, var(--ynab-color-background) 45%, transparent),
			0 2px 8px color-mix(in srgb, var(--ynab-color-background) 25%, transparent);
		font-family: Figtree, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
		overflow: hidden;
	}

	.ap-rec-hud-body {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 44px;
		padding: 0 10px;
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
		gap: 8px;
		min-width: 0;
	}

	.ap-rec-hud-step {
		font-size: 13px;
		font-weight: 700;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.ap-rec-hud-name {
		font-size: 13px;
		font-weight: 600;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		max-width: 200px;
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
		gap: 5px;
		height: 28px;
		padding: 0 9px;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--sidebarLabelPrimary, var(--ynab-color-text-primary));
		font-family: inherit;
		font-size: 13px;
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
