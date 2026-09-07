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
				.navlink-advanced-plan.active a,
				.navlink-advanced-plan.is-active a {
					color: var(--ynab-color-primary, #00a2db);
				}
				.navlink-advanced-plan a svg {
					transition: color 0.15s ease-in-out;
				}
				/* Ensure our container fills the content area properly */
				#ynab-advanced-plan-container {
					background-color: var(--backgroundPrimary, #fff);
					font-family: 'Figtree', system-ui, sans-serif;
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
		background-color: var(--backgroundPrimary, #fff);
		color: var(--labelPrimary, #191818);
		font-family: 'Figtree', system-ui, sans-serif;
		font-size: 14px;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		position: relative;
	"
>
	<Page />
</div>
