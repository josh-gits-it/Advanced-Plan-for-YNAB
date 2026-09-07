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
	const sw = $derived(variant === 'full-color' ? 4.2 : 3.8);

	const topFill = $derived(variant === 'full-color' ? '#9cd1b3' : 'none');
	const midFill = $derived(variant === 'full-color' ? '#84c6d3' : 'none');
	const botFill = $derived(variant === 'full-color' ? '#4890bd' : 'none');
	const arrowFill = $derived(variant === 'full-color' ? '#40b5c4' : 'none');
</script>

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
