<script lang="ts">
	import '../routes/layout.css';
	import Page from '../routes/+page.svelte';
	import { setEmberSyncMode } from '$lib/services/budgetRepository.svelte';
	import { onMount } from 'svelte';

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
	<Page />
</div>
