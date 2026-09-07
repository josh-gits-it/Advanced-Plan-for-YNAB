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
	const sw = $derived(variant === 'full-color' ? 4.2 : 8.5);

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
		viewBox="0 0 170 114"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		class={className}
		aria-hidden="true"
	>
		<!-- Top bar -->
		<rect
			x="41"
			y="12"
			width="73"
			height="22"
			rx="11"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>

		<!-- Middle bar left and right -->
		<path
			d="M 13 50 H 106 C 108 50 108 52 107 54 L 98 68 C 97 70 95 72 92 72 H 13 C 7 72 2 67 2 61 C 2 55 7 50 13 50 Z"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		<line x1="73.5" y1="50" x2="73.5" y2="72" {stroke} stroke-width={sw} />

		<!-- Bottom bar -->
		<path d="M 32 88 H 82" {stroke} stroke-width={sw} stroke-linecap="round" />
		<path d="M 116 88 H 135" {stroke} stroke-width={sw} stroke-linecap="round" />
		<path d="M 21 99 C 21 92.9 25.9 88 32 88" {stroke} stroke-width={sw} />
		<path
			d="M 21 99 C 21 105.1 25.9 110 32 110 H 135 C 141.1 110 146 105.1 146 99 C 146 92.9 141.1 88 135 88"
			{stroke}
			stroke-width={sw}
		/>

		<!-- Arrow -->
		<path
			d="M 82 110
			   C 94 110 108 68 122 27
			   L 110 28
			   L 167 3
			   L 162 61
			   L 150 42
			   C 136 66 124 96 115 110"
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
			stroke-linecap="round"
		/>
	</svg>
{/if}
