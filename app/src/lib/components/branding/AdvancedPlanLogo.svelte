<script lang="ts">
	import AdvancedPlanMark from './AdvancedPlanMark.svelte';

	interface Props {
		layout?: 'horizontal' | 'stacked';
		markHeight?: number;
		theme?: 'light' | 'dark' | 'auto';
		class?: string;
	}

	let {
		layout = 'horizontal',
		markHeight = layout === 'horizontal' ? 36 : 48,
		theme = 'auto',
		class: className = ''
	}: Props = $props();
</script>

<div
	class="inline-flex select-none {layout === 'horizontal'
		? 'flex-row items-center gap-3.5'
		: 'flex-col items-center gap-2.5'} {className}"
>
	<AdvancedPlanMark height={markHeight} variant="full-color" />

	<div class="flex flex-col {layout === 'stacked' ? 'items-center text-center' : ''}">
		<div
			class="flex items-baseline font-sans text-2xl font-extrabold tracking-tight"
			style="line-height: 1.05; letter-spacing: -0.03em;"
		>
			<span
				class={theme === 'dark'
					? 'text-slate-100'
					: theme === 'light'
						? 'text-[#31597b]'
						: 'text-[#31597b] dark:text-slate-100'}
			>
				Advanced
			</span>
			<span class="ml-1.5 text-[#40b5c4]">Plan</span>
		</div>
		<div
			class="font-sans text-[10px] font-bold tracking-[0.18em] uppercase {theme === 'dark'
				? 'text-slate-400'
				: theme === 'light'
					? 'text-slate-400'
					: 'text-slate-400 dark:text-slate-400'}"
			style="margin-top: 2px;"
		>
			FOR YNAB
		</div>
	</div>
</div>
