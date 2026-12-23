<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { settingsService } from '$lib/services/settingsService.svelte';
	import { budgetRepository } from '$lib/services/budgetRepository.svelte';
	import { reconcileStore } from '$lib/services/reconcileStore.svelte';
	import { telemetryService, type TelemetryStatus } from '$lib/services/telemetry';
	import {
		Settings,
		X,
		HelpCircle,
		ShieldCheck,
		Activity,
		Download,
		Trash2,
		RefreshCw
	} from '@lucide/svelte';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	let telemetryStatus = $state<TelemetryStatus | null>(null);
	let busyAction = $state<'flush' | 'export' | 'clear' | null>(null);
	let actionNote = $state<string>('');
	let dialogRef = $state<HTMLDivElement | null>(null);

	onMount(() => {
		if (reconcileStore.accountList.length === 0) {
			reconcileStore.requestSummary();
		}
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		void tick().then(() => {
			dialogRef?.focus();
		});
		return () => {
			const activeEl = document.activeElement;
			if (
				previousFocus &&
				previousFocus.isConnected &&
				(!activeEl || activeEl === document.body || dialogRef?.contains(activeEl))
			) {
				previousFocus.focus();
			}
		};
	});

	async function refreshTelemetryStatus() {
		telemetryStatus = await telemetryService.getStatus();
	}

	$effect(() => {
		void refreshTelemetryStatus();
	});

	async function handleFlushNow() {
		busyAction = 'flush';
		actionNote = '';
		try {
			const res = await telemetryService.flushNow();
			telemetryStatus = res.status;
			actionNote = res.ok ? `Flushed ${res.sent} event(s)` : 'Collector offline';
		} finally {
			busyAction = null;
		}
	}

	async function handleExportJson() {
		busyAction = 'export';
		actionNote = '';
		try {
			const events = await telemetryService.exportEvents();
			const payload = JSON.stringify(
				{
					exportedAt: new Date().toISOString(),
					extVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0',
					count: events.length,
					events
				},
				null,
				2
			);
			const blob = new Blob([payload], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			const dateStr = new Date().toISOString().slice(0, 10);
			a.href = url;
			a.download = `advanced-plan-telemetry-${dateStr}.json`;
			document.body.appendChild(a);
			a.click();
			a.remove();
			URL.revokeObjectURL(url);
			actionNote = `Exported ${events.length} event(s)`;
			await refreshTelemetryStatus();
		} finally {
			busyAction = null;
		}
	}

	async function handleClearBuffer() {
		busyAction = 'clear';
		actionNote = '';
		try {
			await telemetryService.clearBuffer();
			await refreshTelemetryStatus();
			actionNote = 'Buffer cleared';
		} finally {
			busyAction = null;
		}
	}

	const statusBadge = $derived.by(() => {
		if (!settingsService.telemetryEnabled) {
			return {
				label: 'Disabled',
				color: 'var(--ynab-color-text-secondary)'
			};
		}
		if (!telemetryStatus || telemetryStatus.lastFlushStatus === 'idle') {
			return {
				label: 'Ready',
				color: 'var(--ynab-color-accent)'
			};
		}
		if (telemetryStatus.lastFlushStatus === 'ok') {
			return {
				label: 'Connected',
				color: 'var(--ynab-color-positive)'
			};
		}
		if (telemetryStatus.lastFlushStatus === 'disabled') {
			return {
				label: 'Disabled',
				color: 'var(--ynab-color-text-secondary)'
			};
		}
		return {
			label: 'Collector Offline',
			color: 'var(--ynab-color-warning)'
		};
	});
</script>

<div class="settings-modal-overlay" role="presentation" onclick={onClose}>
	<div
		bind:this={dialogRef}
		class="settings-modal-card flex max-h-[85vh] w-full max-w-[420px] flex-col gap-5 overflow-y-auto rounded-2xl p-6"
		role="dialog"
		aria-modal="true"
		aria-labelledby="settings-modal-title"
		tabindex="-1"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}
		}}
	>
		<!-- Header -->
		<div
			class="flex items-center justify-between border-b border-[var(--ynab-border-default)] pb-3"
		>
			<span
				id="settings-modal-title"
				class="flex items-center gap-2 font-sans text-sm font-extrabold tracking-wider text-[var(--ynab-color-accent)] uppercase"
			>
				<Settings class="h-5 w-5" />
				<span>Advanced Plan Settings</span>
			</span>
			<button
				type="button"
				onclick={onClose}
				aria-label="Close settings"
				class="cursor-pointer rounded-lg border border-[var(--ynab-border-default)] p-1 text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
				style="min-width: unset; padding: 4px;"
			>
				<X class="h-4 w-4" />
			</button>
		</div>

		<!-- Ready to Assign Settings -->
		<div class="flex flex-col gap-2">
			<span
				class="text-[12px] font-bold tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
				>Ready to Assign Display</span
			>
			<div class="flex flex-col gap-2 select-none">
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 transition hover:border-[var(--ynab-color-accent)]"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="both"
						checked={settingsService.rtaDisplay === 'both'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'both')}
						class="cursor-pointer accent-[var(--ynab-color-accent)]"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]">Display Both</span
						>
						<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
							>Ready to Assign & Rollover RTA cards</span
						>
					</div>
				</label>
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 transition hover:border-[var(--ynab-color-accent)]"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="rta-only"
						checked={settingsService.rtaDisplay === 'rta-only'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'rta-only')}
						class="cursor-pointer accent-[var(--ynab-color-accent)]"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
							>Display Only Ready to Assign</span
						>
						<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
							>Hides Rollover RTA card and popup details</span
						>
					</div>
				</label>
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 transition hover:border-[var(--ynab-color-accent)]"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="rollover-only"
						checked={settingsService.rtaDisplay === 'rollover-only'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'rollover-only')}
						class="cursor-pointer accent-[var(--ynab-color-accent)]"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
							>Display Only Rollover RTA</span
						>
						<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
							>Hides Ready to Assign card and popup details</span
						>
					</div>
				</label>
			</div>
		</div>

		<!-- Scheduled Transactions Settings -->
		<div class="flex flex-col gap-2">
			<span
				class="text-[12px] font-bold tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
				>Activity List Options</span
			>
			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-scheduled-in-activity"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Scheduled Transactions</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Include scheduled transactions in Activity</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-scheduled-in-activity"
						type="checkbox"
						aria-label="Include scheduled transactions in Activity"
						checked={settingsService.enableScheduledInActivity}
						onchange={(e) =>
							settingsService.saveSetting('enableScheduledInActivity', e.currentTarget.checked)}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-projection-horizon"
						class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Projection Horizon</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>How far to project future scheduled occurrences</span
					>
				</div>
				<select
					id="settings-projection-horizon"
					value={settingsService.scheduledProjectionMonths}
					onchange={async (e) => {
						await settingsService.saveSetting(
							'scheduledProjectionMonths',
							Number(e.currentTarget.value)
						);
						budgetRepository.refreshAllFromDB({ scheduled: true });
					}}
					class="rounded border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-2 py-1 text-xs text-[var(--ynab-color-text-primary)] focus:border-[var(--ynab-color-accent)] focus:outline-none"
				>
					<option value={1}>1 Month (Current Only)</option>
					<option value={2}>2 Months</option>
					<option value={3}>3 Months (Recommended)</option>
					<option value={6}>6 Months</option>
					<option value={12}>12 Months (1 Year)</option>
					<option value={0}>Max Available</option>
				</select>
			</div>
		</div>

		<!-- Account Reconciliation Settings -->
		<div class="flex flex-col gap-2">
			<span
				class="text-[12px] font-bold tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
				>Account Reconciliation</span
			>
			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-reconcile-indicator"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Sidebar Reconcile Indicators</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Show green/amber dot for cleared, unreconciled accounts</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-reconcile-indicator"
						type="checkbox"
						aria-label="Sidebar Reconcile Indicators"
						checked={settingsService.showReconcileIndicator}
						onchange={(e) =>
							settingsService.saveSetting('showReconcileIndicator', e.currentTarget.checked)}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-bulk-reconcile"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Bulk Reconcile Walkthrough</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Add All Accounts badge & sequential reconcile walkthrough</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-bulk-reconcile"
						type="checkbox"
						aria-label="Bulk Reconcile Walkthrough"
						checked={settingsService.enableBulkReconcile}
						onchange={(e) =>
							settingsService.saveSetting('enableBulkReconcile', e.currentTarget.checked)}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-reconcile-tracking"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Include Tracking Accounts</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Show indicators & include tracking accounts in bulk reconcile</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-reconcile-tracking"
						type="checkbox"
						aria-label="Include Tracking Accounts"
						checked={settingsService.reconcileIncludeTracking}
						onchange={(e) =>
							settingsService.saveSetting('reconcileIncludeTracking', e.currentTarget.checked)}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			{#if settingsService.enableBulkReconcile}
				<div
					class="flex flex-col gap-2 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
				>
					<div class="flex flex-col gap-0.5">
						<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
							>Default Batch Accounts</span
						>
						<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
							>Uncheck accounts you prefer to reconcile manually (e.g. Cash)</span
						>
					</div>
					{#if reconcileStore.configurableAccounts.length === 0}
						<span class="py-1 text-[11px] text-[var(--ynab-color-text-secondary)]"
							>No active accounts loaded for this budget yet.</span
						>
					{:else}
						<div
							class="flex max-h-40 flex-col gap-1 overflow-y-auto pr-1"
							role="group"
							aria-label="Default batch reconcile accounts"
						>
							{#each reconcileStore.configurableAccounts as acc (acc.accountId)}
								{@const included = !reconcileStore.isAccountExcludedByDefault(acc.accountId)}
								<label
									class="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-xs transition hover:bg-[var(--ynab-color-background)]"
								>
									<span class="flex min-w-0 items-center gap-2">
										<input
											type="checkbox"
											checked={included}
											onchange={(e) =>
												reconcileStore.setAccountExcludedByDefault(
													acc.accountId,
													!e.currentTarget.checked
												)}
											class="cursor-pointer accent-[var(--ynab-color-accent)]"
										/>
										<span
											class="truncate font-medium"
											class:text-[var(--ynab-color-text-primary)]={included}
											class:text-[var(--ynab-color-text-secondary)]={!included}
										>
											{acc.name}
										</span>
									</span>
									{#if !included}
										<span
											class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
											style="background-color: color-mix(in srgb, var(--ynab-color-warning) 16%, transparent); color: var(--ynab-color-warning);"
										>
											Manual
										</span>
									{:else if !acc.onBudget}
										<span
											class="shrink-0 text-[10px] font-medium text-[var(--ynab-color-text-secondary)]"
										>
											Tracking
										</span>
									{/if}
								</label>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Diagnostics & Telemetry -->
		<div class="flex flex-col gap-2">
			<div class="flex items-center justify-between">
				<span
					class="flex items-center gap-1.5 text-[12px] font-bold tracking-wider text-[var(--ynab-color-text-secondary)] uppercase"
				>
					<Activity class="h-3.5 w-3.5" />
					<span>Diagnostics & Telemetry</span>
				</span>
				<span
					class="rounded-full border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] px-2 py-0.5 text-[10px] font-bold tabular-nums"
					style="color: {statusBadge.color};"
				>
					{statusBadge.label}
				</span>
			</div>

			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-debug-logging"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Verbose Debug Logging</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Print detailed logs to browser DevTools console</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-debug-logging"
						type="checkbox"
						aria-label="Verbose Debug Logging"
						checked={settingsService.debugLogging}
						onchange={(e) => settingsService.saveSetting('debugLogging', e.currentTarget.checked)}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			<div
				class="flex items-center justify-between rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<label
						for="settings-telemetry-enabled"
						class="cursor-pointer text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Developer Diagnostics (Local Only)</label
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Opt-in: buffer sanitized errors & perf metrics for local collector / JSON export</span
					>
				</div>
				<label class="toggle-switch">
					<input
						id="settings-telemetry-enabled"
						type="checkbox"
						aria-label="Developer Diagnostics (Local Only)"
						checked={settingsService.telemetryEnabled}
						onchange={async (e) => {
							await settingsService.saveSetting('telemetryEnabled', e.currentTarget.checked);
							await refreshTelemetryStatus();
						}}
					/>
					<span class="toggle-slider"></span>
				</label>
			</div>

			<div
				class="flex flex-col gap-2 rounded-lg border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-2.5 select-none"
			>
				<div
					class="flex items-center justify-between text-[11px] text-[var(--ynab-color-text-secondary)] tabular-nums"
				>
					<span>
						Buffered: <strong class="text-[var(--ynab-color-text-primary)]"
							>{telemetryStatus?.bufferCount ?? 0}</strong
						>
						· Unsent:
						<strong class="text-[var(--ynab-color-text-primary)]"
							>{telemetryStatus?.unsentCount ?? 0}</strong
						>
					</span>
					{#if actionNote}
						<span class="font-medium text-[var(--ynab-color-accent)]">{actionNote}</span>
					{/if}
				</div>
				<div class="flex items-center gap-2">
					<button
						type="button"
						disabled={busyAction !== null}
						onclick={handleFlushNow}
						class="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-2 py-1 text-[11px] font-semibold text-[var(--ynab-color-text-primary)] transition hover:border-[var(--ynab-color-accent)] disabled:opacity-50"
					>
						<RefreshCw class="h-3 w-3" />
						<span>Flush Now</span>
					</button>
					<button
						type="button"
						disabled={busyAction !== null}
						onclick={handleExportJson}
						class="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-2 py-1 text-[11px] font-semibold text-[var(--ynab-color-text-primary)] transition hover:border-[var(--ynab-color-accent)] disabled:opacity-50"
					>
						<Download class="h-3 w-3" />
						<span>Export JSON</span>
					</button>
					<button
						type="button"
						disabled={busyAction !== null}
						onclick={handleClearBuffer}
						class="flex cursor-pointer items-center justify-center gap-1 rounded border border-[var(--ynab-border-default)] bg-[var(--ynab-color-background)] px-2 py-1 text-[11px] font-semibold text-[var(--ynab-color-text-secondary)] transition hover:border-[var(--ynab-color-negative)] hover:text-[var(--ynab-color-negative)] disabled:opacity-50"
						aria-label="Clear telemetry buffer"
					>
						<Trash2 class="h-3 w-3" />
						<span>Clear</span>
					</button>
				</div>
			</div>
		</div>

		<!-- Help & Legal Section -->
		<div
			class="flex flex-col gap-2.5 border-t border-[var(--ynab-border-default)] pt-3 select-none"
		>
			<div class="flex items-center justify-between">
				<div class="flex items-center gap-3">
					<a
						href="https://github.com/josh-gits-it/Advanced-Plan-for-YNAB#user-guide--documentation"
						target="_blank"
						rel="noopener noreferrer"
						class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--ynab-color-accent)] transition hover:opacity-80"
					>
						<HelpCircle class="h-3.5 w-3.5" />
						<span>Help & Documentation</span>
					</a>
					<a
						href="https://github.com/josh-gits-it/Advanced-Plan-for-YNAB/blob/main/PRIVACY.md"
						target="_blank"
						rel="noopener noreferrer"
						class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--ynab-color-accent)] transition hover:opacity-80"
					>
						<ShieldCheck class="h-3.5 w-3.5" />
						<span>Privacy Policy</span>
					</a>
				</div>
				<span class="text-[11px] font-medium text-[var(--ynab-color-text-secondary)] tabular-nums">
					v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}
				</span>
			</div>
			<p class="m-0 text-[10px] leading-relaxed text-[var(--ynab-color-text-secondary)]">
				Unofficial companion extension. We are not affiliated, associated, or in any way officially
				connected with YNAB (<a
					href="https://www.ynab.com"
					target="_blank"
					rel="noopener noreferrer"
					class="underline hover:text-[var(--ynab-color-text-primary)]">ynab.com</a
				>). YNAB and You Need A Budget are registered trademarks of YNAB.
			</p>
		</div>
	</div>
</div>
