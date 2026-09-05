<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
<div
	id="ynab-advanced-plan-container"
	style="width: 100%; height: 100%; position: absolute; inset: 0; overflow: hidden;"
>
	{@render children()}
</div>
