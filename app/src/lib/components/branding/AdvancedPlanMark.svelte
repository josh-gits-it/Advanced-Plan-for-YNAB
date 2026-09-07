<script lang="ts">
	interface Props {
		variant?: 'full-color' | 'monochrome';
		width?: number | string;
		height?: number | string;
		class?: string;
		strokeColor?: string;
	}

	let {
		variant = 'full-color',
		width,
		height = 32,
		class: className = '',
		strokeColor
	}: Props = $props();

	// Calculate default width based on 1.65 aspect ratio if not explicitly specified
	const calculatedWidth = $derived(
		width ?? (typeof height === 'number' ? Math.round(height * 1.65) : undefined)
	);

	const stroke = $derived(strokeColor ?? (variant === 'full-color' ? '#31597b' : 'currentColor'));
	const sw = $derived(variant === 'full-color' ? 4.2 : 5.0);

	const topFill = $derived(variant === 'full-color' ? '#9cd1b3' : 'none');
	const midFill = $derived(variant === 'full-color' ? '#84c6d3' : 'none');
	const botFill = $derived(variant === 'full-color' ? '#4890bd' : 'none');
	const arrowFill = $derived(variant === 'full-color' ? '#40b5c4' : 'none');
</script>

{#if variant === 'full-color'}
	<svg
		width={calculatedWidth}
		{height}
		viewBox="0 0 165 100"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		class={className}
		aria-hidden="true"
	>
		<!-- Top bar (green) - rounded capsule -->
		<rect
			x="49"
			y="16"
			width="56"
			height="16"
			rx="8"
			fill={topFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Middle bar left segment (cyan) -->
		<path
			d="M 18 44 H 74 V 60 H 18 C 13.6 60 10 56.4 10 52 C 10 47.6 13.6 44 18 44 Z"
			fill={midFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		<!-- Middle bar right segment (cyan) - rounded right -->
		<path
			d="M 74 44 H 96 C 100.4 44 104 47.6 104 52 C 104 56.4 100.4 60 96 60 H 74 V 44 Z"
			fill={midFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Bottom bar left segment (blue) - sweeps smoothly toward arrow -->
		<path
			d="M 34 72 H 72 C 70 77 66 83 58 88 H 34 C 29.6 88 26 84.4 26 80 C 26 75.6 29.6 72 34 72 Z"
			fill={botFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		<!-- Bottom bar right segment (blue) - pill -->
		<rect
			x="114"
			y="72"
			width="28"
			height="16"
			rx="8"
			fill={botFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Dynamic Ascending Arrow -->
		<path
			d="M 58 88
			   C 78 88 98 68 111 43
			   L 101 48
			   L 146 16
			   L 138 62
			   L 126 53
			   C 116 71 99 88 81 88
			   Z"
			fill={arrowFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
			stroke-linecap="round"
		/>
	</svg>
{:else}
	<!-- Monochrome variant: High negative space and slender stroke matching official sidebar design -->
	<svg
		width={calculatedWidth}
		{height}
		viewBox="0 0 174 116"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		class={className}
		aria-hidden="true"
	>
		<!-- Top bar -->
		<rect
			x="38"
			y="12"
			width="78"
			height="16"
			rx="8"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Middle bar -->
		<path
			d="M 16 52 H 98 C 101 52 102 54 101 56 L 93 64 C 92 66 90 68 87 68 H 16 C 11 68 8 64 8 60 C 8 56 11 52 16 52 Z"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		<line x1="56" y1="52" x2="56" y2="68" {stroke} stroke-width={sw} />

		<!-- Bottom bar: left segment -->
		<path
			d="M 36 92 H 72 C 75 92 77 94 78 97 L 79 103 C 79 106 76 108 72 108 H 36 C 31 108 28 104 28 100 C 28 96 31 92 36 92 Z"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Bottom bar: right segment -->
		<rect
			x="130"
			y="92"
			width="32"
			height="16"
			rx="8"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Arrow -->
		<path
			d="M 92 108
			   C 102 108 114 68 126 26
			   L 115 28
			   L 168 6
			   L 160 58
			   L 148 42
			   C 136 64 125 96 118 108
			   Z"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
			stroke-linecap="round"
		/>
	</svg>
{/if}
