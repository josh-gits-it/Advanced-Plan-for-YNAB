<script lang="ts">
	import { fade } from 'svelte/transition';
	import { AlertTriangle } from '@lucide/svelte';
	import AdvancedPlanMark from '$lib/components/branding/AdvancedPlanMark.svelte';

	interface Props {
		isInitialLoading: boolean;
		isEmberSyncMode: boolean;
		syncStatus: string;
		errorMessage?: string | null;
		targetThemeColor: 'light' | 'dark';
		isChangingTheme?: boolean;
		isSwitchingBudget?: boolean;
		switchingBudgetName?: string;
		onRetry: () => void;
	}

	let {
		isInitialLoading,
		isEmberSyncMode,
		syncStatus,
		errorMessage = '',
		targetThemeColor,
		isChangingTheme = false,
		isSwitchingBudget = false,
		switchingBudgetName = '',
		onRetry
	}: Props = $props();
</script>

{#if isInitialLoading || (isEmberSyncMode && syncStatus === 'error')}
	<div
		transition:fade={{ duration: 300 }}
		class="absolute inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--ynab-color-background)] transition-colors duration-300 select-none"
	>
		{#if isEmberSyncMode && syncStatus === 'error'}
			<!-- Friendly error state when the YNAB Ember store can't be reached -->
			<div
				class="relative flex max-w-md flex-col items-center gap-6 rounded-3xl border border-[color-mix(in_srgb,var(--ynab-color-negative)_30%,var(--ynab-border-default))] bg-[var(--ynab-color-surface)] p-8 text-center backdrop-blur-xl transition-colors duration-300
				{targetThemeColor === 'light' ? 'shadow-lg' : 'shadow-2xl'}"
			>
				<div
					class="flex h-16 w-16 items-center justify-center rounded-2xl border border-[color-mix(in_srgb,var(--ynab-color-negative)_25%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-negative)_10%,transparent)]"
				>
					<AlertTriangle class="h-8 w-8 text-[var(--ynab-color-negative)]" />
				</div>
				<div class="space-y-2">
					<h1
						class="font-sans text-lg font-extrabold tracking-tight text-[var(--ynab-color-text-primary)] transition-colors duration-300"
					>
						Budget Data Unavailable
					</h1>
					<p
						class="font-sans text-sm leading-relaxed text-[var(--ynab-color-text-secondary)] transition-colors duration-300"
					>
						{errorMessage}
					</p>
				</div>
				<button
					type="button"
					onclick={onRetry}
					class="cursor-pointer rounded-xl bg-[var(--ynab-color-accent)] px-5 py-2.5 text-sm font-bold text-white transition hover:opacity-90"
				>
					Try Again
				</button>
			</div>
		{:else}
			<!-- Mockup-accurate circular loading overlay (light/dark themed) -->
			<div
				class="relative flex h-80 w-80 flex-col items-center justify-center rounded-full border border-[var(--ynab-border-default)] bg-[var(--ynab-color-surface)] p-6 text-center transition-all duration-300
				{targetThemeColor === 'light' ? 'shadow-xl' : 'shadow-2xl'}"
			>
				<!-- Spinner ring container -->
				<div class="relative mb-3 flex h-36 w-36 items-center justify-center">
					<!-- Outer Segmented / Dashed Track -->
					<svg class="absolute inset-0 h-full w-full" viewBox="0 0 100 100">
						<circle
							cx="50"
							cy="50"
							r="44"
							stroke="var(--ynab-color-accent)"
							stroke-width="2.2"
							stroke-dasharray="6 6"
							fill="none"
							class="transition-all duration-300"
							opacity={targetThemeColor === 'light' ? '0.45' : '0.35'}
						/>
					</svg>

					<!-- Spinning Accent Arc -->
					<svg
						class="absolute inset-0 h-full w-full animate-[spin_1.3s_cubic-bezier(0.4,0,0.2,1)_infinite]"
						viewBox="0 0 100 100"
					>
						<path
							d="M 50 6 A 44 44 0 0 1 94 50"
							stroke="var(--ynab-color-accent)"
							stroke-width="3.2"
							stroke-linecap="round"
							fill="none"
						/>
					</svg>

					<!-- Central Full-Color Advanced Plan Logo Mark -->
					<div class="relative z-10 transition-transform duration-300 hover:scale-105">
						<AdvancedPlanMark height={44} variant="full-color" />
					</div>
				</div>

				<div class="space-y-1 px-4 text-center">
					<h1
						class="font-sans text-base font-bold tracking-tight text-[var(--ynab-color-text-primary)] transition-colors duration-300"
					>
						{#if isSwitchingBudget && switchingBudgetName}
							Switching to {switchingBudgetName}...
						{:else}
							Initializing Advanced Plan...
						{/if}
					</h1>
					<p
						class="font-sans text-xs font-medium text-[var(--ynab-color-text-secondary)] transition-colors duration-300"
					>
						{#if isEmberSyncMode}
							{#if syncStatus === 'loading'}
								Connecting to YNAB and preparing active budget...
							{:else}
								Synchronizing budget history and transaction calculations...
							{/if}
						{:else}
							Reading local Dexie IndexedDB cache...
						{/if}
					</p>
				</div>
			</div>
		{/if}
	</div>
{/if}

{#if isChangingTheme}
	<div
		class="pointer-events-auto absolute inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--ynab-color-background)]"
		transition:fade={{ duration: 150 }}
	>
		<div class="relative mb-4 h-14 w-14">
			<div class="absolute inset-0 rounded-full border-4 border-[var(--ynab-border-default)]"></div>
			<div
				class="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-[var(--ynab-color-accent)]"
			></div>
		</div>
		<div
			class="animate-pulse font-sans text-xs font-bold tracking-wider text-[var(--ynab-color-text-primary)] uppercase select-none"
		>
			Applying Theme
		</div>
	</div>
{/if}
