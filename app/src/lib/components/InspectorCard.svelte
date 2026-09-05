<script lang="ts">
	import { ChevronDown, ChevronUp } from '@lucide/svelte';

	interface Props {
		title: string;
		collapsible?: boolean;
		collapsed?: boolean;
		onToggle?: () => void;
		icon?: import('svelte').Snippet;
		headerRight?: import('svelte').Snippet;
		children?: import('svelte').Snippet;
	}

	let {
		title,
		collapsible = false,
		collapsed = false,
		onToggle,
		icon,
		headerRight,
		children
	}: Props = $props();
</script>

<div
	class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-separator-standard,#e2e8f0)] bg-[var(--backgroundPrimary,#ffffff)] p-3.5 font-sans text-[var(--labelPrimary,#1e293b)] shadow-sm"
>
	{#if collapsible}
		<button
			type="button"
			onclick={onToggle}
			class="flex w-full cursor-pointer items-center justify-between px-0.5 text-left transition duration-150 outline-none focus:outline-none"
		>
			<div
				class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"
			>
				{#if icon}
					{@render icon()}
				{/if}
				<span>{title}</span>
			</div>
			<div class="flex items-center space-x-2">
				{#if headerRight}
					{@render headerRight()}
				{/if}
				{#if collapsed}
					<ChevronDown class="h-3.5 w-3.5 text-slate-500" />
				{:else}
					<ChevronUp class="h-3.5 w-3.5 text-slate-500" />
				{/if}
			</div>
		</button>
	{:else}
		<div class="flex items-center justify-between px-0.5">
			<div
				class="flex items-center space-x-1.5 text-xs font-bold text-[var(--labelHeading,#0f172a)]"
			>
				{#if icon}
					{@render icon()}
				{/if}
				<span>{title}</span>
			</div>
			{#if headerRight}
				{@render headerRight()}
			{/if}
		</div>
	{/if}

	{#if !collapsible || !collapsed}
		<div class="flex flex-col space-y-3">
			{@render children?.()}
		</div>
	{/if}
</div>
