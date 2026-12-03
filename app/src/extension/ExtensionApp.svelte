<script lang="ts">
	import '../routes/layout.css';
	import Page from '../routes/+page.svelte';
	import { setEmberSyncMode } from '$lib/services/budgetRepository.svelte';
	import { createLogger } from '$lib/services/logger';
	import { onMount } from 'svelte';

	const log = createLogger('app');

	// Enable Ember Sync Mode when running inside the extension
	setEmberSyncMode(true);

	// Inject the navlink CSS into YNAB's <head> so YNAB's own stylesheet
	// applies active/hover states to our injected <li> automatically.
	onMount(() => {
		const STYLE_ID = 'ynab-advanced-plan-navlink-styles';
		if (!document.getElementById(STYLE_ID)) {
			const style = document.createElement('style');
			style.id = STYLE_ID;
			style.textContent = `
				/* Multi-Month navlink — inherits all .navlink layout rules from YNAB CSS */
				.navlink-advanced-plan a {
					cursor: pointer;
				}

				.navlink-advanced-plan .ynab-new-icon {
					width: 23px;
					height: 16px;
					flex-shrink: 0;
					overflow: visible;
				}

				/* Ensure our container fills the content area properly */
				#ynab-advanced-plan-container {
					background-color: var(--ynab-color-background, var(--backgroundPrimary));
					font-family: Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif;
					overflow: hidden;
				}
			`;
			document.head.appendChild(style);
		}
	});
</script>

<!--
	The Svelte app is mounted directly inside .ynab-u.content (no Shadow DOM).
	We inherit YNAB's CSS variables and font (Figtree) automatically.
	The extension-root wrapper uses YNAB's own design tokens.
-->
<div
	class="ynab-advanced-plan-root"
	style="
		width: 100%;
		height: 100%;
		background-color: var(--ynab-color-background, var(--backgroundPrimary));
		color: var(--ynab-color-text-primary, var(--labelPrimary));
		font-family: Figtree, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		position: relative;
	"
>
	<svelte:boundary onerror={(err) => log.error('ui.boundary_crash', err)}>
		<Page />
		{#snippet failed(_error, reset)}
			<div
				class="flex h-full w-full items-center justify-center p-6"
				style="background-color: var(--ynab-color-background, var(--backgroundPrimary)); color: var(--ynab-color-text-primary, var(--labelPrimary));"
			>
				<div
					class="flex max-w-md flex-col gap-3 rounded-xl border p-5"
					style="background-color: var(--ynab-color-surface); border-color: var(--ynab-border-default);"
				>
					<h2 class="text-sm font-bold">Advanced Plan encountered an unexpected error</h2>
					<p class="text-xs" style="color: var(--ynab-color-text-secondary);">
						The error was recorded in your local diagnostics log. YNAB data remains safe.
					</p>
					<div>
						<button
							type="button"
							onclick={reset}
							class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
							style="background-color: var(--ynab-color-accent);"
						>
							Retry
						</button>
					</div>
				</div>
			</div>
		{/snippet}
	</svelte:boundary>
</div>
