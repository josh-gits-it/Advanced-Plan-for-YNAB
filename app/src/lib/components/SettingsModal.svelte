<script lang="ts">
	import { settingsService } from '$lib/services/settingsService.svelte';
	import { budgetRepository } from '$lib/services/budgetRepository.svelte';
	import { Settings, X, HelpCircle } from '@lucide/svelte';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div class="settings-modal-overlay" onclick={onClose}>
	<div
		class="settings-modal-card flex w-full max-w-[420px] flex-col gap-5 rounded-2xl p-6"
		onclick={(e) => e.stopPropagation()}
	>
		<!-- Header -->
		<div
			class="flex items-center justify-between border-b border-[var(--ynab-border-default)] pb-3"
		>
			<span
				class="flex items-center gap-2 font-sans text-sm font-extrabold tracking-wider text-[var(--ynab-color-accent)] uppercase"
			>
				<Settings class="h-5 w-5" />
				<span>Advanced Plan Settings</span>
			</span>
			<button
				type="button"
				onclick={onClose}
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
					<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Scheduled Transactions</span
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>Include scheduled transactions in Activity</span
					>
				</div>
				<label class="toggle-switch">
					<input
						type="checkbox"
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
					<span class="text-xs font-bold text-[var(--ynab-color-text-primary)]"
						>Projection Horizon</span
					>
					<span class="text-[11px] text-[var(--ynab-color-text-secondary)]"
						>How far to project future scheduled occurrences</span
					>
				</div>
				<select
					value={settingsService.scheduledProjectionMonths}
					onchange={async (e) => {
						await settingsService.saveSetting(
							'scheduledProjectionMonths',
							Number(e.currentTarget.value)
						);
						budgetRepository.refreshAllFromDB();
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

		<!-- Help Section -->
		<div class="flex items-center justify-between pt-2 select-none">
			<a
				href="https://github.com/josh-gits-it/Advanced-Plan-for-YNAB#user-guide--documentation"
				target="_blank"
				rel="noreferrer"
				class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--ynab-color-accent)] transition hover:opacity-80"
			>
				<HelpCircle class="h-3.5 w-3.5" />
				<span>Help & Documentation</span>
			</a>
			<span class="text-[11px] font-medium text-[var(--ynab-color-text-secondary)] tabular-nums">
				v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}
			</span>
		</div>
	</div>
</div>

<style>
	.settings-modal-card {
		--ynab-border-default: var(--separatorStandard, var(--border-card));
		--ynab-color-background: var(--backgroundPrimary, var(--ynab-bg-primary));
		--ynab-color-surface: var(--backgroundSecondary, var(--ynab-bg-secondary));
		--ynab-color-text-primary: var(--labelPrimary, var(--ynab-label-primary));
		--ynab-color-text-secondary: var(--labelSecondary);
		--ynab-color-accent: var(--actionPrimary, var(--color-indigo-400));
	}
</style>
