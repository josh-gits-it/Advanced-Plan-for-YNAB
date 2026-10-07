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
		<div class="flex items-center justify-between border-b border-slate-800/40 pb-3">
			<span
				class="flex items-center gap-2 font-sans text-sm font-extrabold tracking-wider text-indigo-400 uppercase"
			>
				<Settings class="h-5 w-5" />
				<span>Advanced Plan Settings</span>
			</span>
			<button
				type="button"
				onclick={onClose}
				class="cursor-pointer rounded-lg border border-slate-800 p-1 text-slate-400 transition hover:bg-slate-800/40 hover:text-slate-200"
				style="min-width: unset; padding: 4px;"
			>
				<X class="h-4 w-4" />
			</button>
		</div>

		<!-- Ready to Assign Settings -->
		<div class="flex flex-col gap-2">
			<span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase"
				>Ready to Assign Display</span
			>
			<div class="flex flex-col gap-2 select-none">
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="both"
						checked={settingsService.rtaDisplay === 'both'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'both')}
						class="cursor-pointer accent-indigo-500"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold">Display Both</span>
						<span class="text-[11px] text-slate-400">Ready to Assign & Rollover RTA cards</span>
					</div>
				</label>
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="rta-only"
						checked={settingsService.rtaDisplay === 'rta-only'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'rta-only')}
						class="cursor-pointer accent-indigo-500"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold">Display Only Ready to Assign</span>
						<span class="text-[11px] text-slate-400">Hides Rollover RTA card and popup details</span
						>
					</div>
				</label>
				<label
					class="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 transition hover:bg-slate-800/20"
				>
					<input
						type="radio"
						name="rtaDisplay"
						value="rollover-only"
						checked={settingsService.rtaDisplay === 'rollover-only'}
						onchange={() => settingsService.saveSetting('rtaDisplay', 'rollover-only')}
						class="cursor-pointer accent-indigo-500"
					/>
					<div class="flex flex-col">
						<span class="text-xs font-bold">Display Only Rollover RTA</span>
						<span class="text-[11px] text-slate-400"
							>Hides Ready to Assign card and popup details</span
						>
					</div>
				</label>
			</div>
		</div>

		<!-- Scheduled Transactions Settings -->
		<div class="flex flex-col gap-2">
			<span class="text-[12px] font-bold tracking-wider text-slate-400 uppercase"
				>Activity List Options</span
			>
			<div
				class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-xs font-bold">Scheduled Transactions</span>
					<span class="text-[11px] text-slate-400">Include scheduled transactions in Activity</span>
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
				class="flex items-center justify-between rounded-lg border border-slate-800/50 bg-slate-900/10 p-2.5 select-none"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-xs font-bold">Projection Horizon</span>
					<span class="text-[11px] text-slate-400"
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
					class="rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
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
				href="https://github.com/josh-gits-it/Multi-Month-for-YNAB"
				target="_blank"
				rel="noreferrer"
				class="flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
			>
				<HelpCircle class="h-3.5 w-3.5" />
				<span>Help & Documentation</span>
			</a>
			<span class="text-[11px] font-medium text-slate-500">
				v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}
			</span>
		</div>
	</div>
</div>
