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
		class="absolute inset-0 z-[9999] flex flex-col items-center justify-center transition-colors duration-300 select-none
			{targetThemeColor === 'light' ? 'bg-[#f4f5f7]' : 'bg-[#0c0d14]'}"
	>
		{#if isEmberSyncMode && syncStatus === 'error'}
			<!-- Friendly error state when the YNAB Ember store can't be reached -->
			<div
				class="relative flex max-w-md flex-col items-center gap-6 rounded-3xl border p-8 text-center backdrop-blur-xl transition-colors duration-300
				{targetThemeColor === 'light'
					? 'border-slate-200/80 bg-white shadow-lg'
					: 'border-rose-500/20 bg-[#111827] shadow-2xl'}"
			>
				<div
					class="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10"
				>
					<AlertTriangle class="h-8 w-8 text-rose-400" />
				</div>
				<div class="space-y-2">
					<h1
						class="font-sans text-lg font-extrabold tracking-tight transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-900' : 'text-white'}"
					>
						Budget Data Unavailable
					</h1>
					<p
						class="font-sans text-sm leading-relaxed transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-600' : 'text-slate-400'}"
					>
						{errorMessage}
					</p>
				</div>
				<button
					type="button"
					onclick={onRetry}
					class="cursor-pointer rounded-xl bg-cyan-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-cyan-500"
				>
					Try Again
				</button>
			</div>
		{:else}
			<!-- Mockup-accurate circular loading overlay (light/dark themed) -->
			<div
				class="relative flex h-80 w-80 flex-col items-center justify-center rounded-full p-6 text-center transition-all duration-300
				{targetThemeColor === 'light'
					? 'bg-white shadow-[0_20px_50px_-15px_rgba(49,89,123,0.16),0_0_1px_rgba(49,89,123,0.2)]'
					: 'bg-[#1e293b] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.6),0_0_2px_rgba(64,181,196,0.3)]'}"
			>
				<!-- Spinner ring container -->
				<div class="relative mb-3 flex h-36 w-36 items-center justify-center">
					<!-- Outer Segmented / Dashed Track -->
					<svg class="absolute inset-0 h-full w-full" viewBox="0 0 100 100">
						<circle
							cx="50"
							cy="50"
							r="44"
							stroke={targetThemeColor === 'light' ? '#9ee4ea' : '#2dd4bf'}
							stroke-width="2.2"
							stroke-dasharray="6 6"
							fill="none"
							class="transition-all duration-300"
							opacity={targetThemeColor === 'light' ? '0.85' : '0.4'}
						/>
					</svg>

					<!-- Spinning Accent Arc -->
					<svg
						class="absolute inset-0 h-full w-full animate-[spin_1.3s_cubic-bezier(0.4,0,0.2,1)_infinite]"
						viewBox="0 0 100 100"
					>
						<path
							d="M 50 6 A 44 44 0 0 1 94 50"
							stroke={targetThemeColor === 'light' ? '#36a3b2' : '#40b5c4'}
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
						class="font-sans text-base font-bold tracking-tight transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-800' : 'text-slate-100'}"
					>
						{#if isSwitchingBudget && switchingBudgetName}
							Switching to {switchingBudgetName}...
						{:else}
							Initializing Advanced Plan...
						{/if}
					</h1>
					<p
						class="font-sans text-xs font-medium transition-colors duration-300
						{targetThemeColor === 'light' ? 'text-slate-500' : 'text-slate-400'}"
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
		class="pointer-events-auto absolute inset-0 z-[9999] flex flex-col items-center justify-center"
		style="background-color: var(--backgroundPrimary, {targetThemeColor === 'dark'
			? '#080b12'
			: '#ffffff'});"
		transition:fade={{ duration: 150 }}
	>
		<div class="relative mb-4 h-14 w-14">
			<div
				class="absolute inset-0 rounded-full border-4"
				style="border-color: {targetThemeColor === 'dark'
					? 'rgba(255, 255, 255, 0.08)'
					: 'rgba(0, 0, 0, 0.08)'};"
			></div>
			<div class="absolute inset-0 animate-spin rounded-full border-4 border-t-indigo-500"></div>
		</div>
		<div
			class="animate-pulse font-sans text-xs font-bold tracking-wider uppercase select-none"
			style="color: var(--labelPrimary, {targetThemeColor === 'dark' ? '#e2e8f0' : '#1e293b'});"
		>
			Applying Theme
		</div>
	</div>
{/if}
