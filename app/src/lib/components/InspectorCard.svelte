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
	class="flex flex-col space-y-3 rounded-xl border border-[var(--ynab-border-default,var(--ynab-separator-standard))] bg-[var(--ynab-color-background,var(--backgroundPrimary))] p-3.5 font-sans text-[var(--ynab-color-text-primary,var(--labelPrimary))] shadow-sm"
>
	{#if collapsible}
		<button
			type="button"
			onclick={onToggle}
			aria-expanded={!collapsed}
			class="flex w-full cursor-pointer items-center justify-between rounded px-0.5 text-left transition duration-150 focus-visible:outline-2 focus-visible:outline-[var(--ynab-color-accent)]"
		>
			<div
				class="flex items-center space-x-1.5 text-xs font-bold text-[var(--ynab-color-text-primary,var(--labelHeading))]"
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
					<ChevronDown
						class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary,var(--labelSecondary))]"
					/>
				{:else}
					<ChevronUp
						class="h-3.5 w-3.5 text-[var(--ynab-color-text-secondary,var(--labelSecondary))]"
					/>
				{/if}
			</div>
		</button>
	{:else}
		<div class="flex items-center justify-between px-0.5">
			<div
				class="flex items-center space-x-1.5 text-xs font-bold text-[var(--ynab-color-text-primary,var(--labelHeading))]"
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
