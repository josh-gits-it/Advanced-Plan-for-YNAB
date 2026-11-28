<script lang="ts">
	import {
		BRAND_ASPECT_RATIO,
		BRAND_COLORS,
		BRAND_GEOMETRY,
		BRAND_VIEWBOX,
		BRAND_VIEWBOX_HEIGHT,
		BRAND_VIEWBOX_WIDTH,
		type BrandMarkVariant
	} from '$lib/branding/brandMark';

	interface Props {
		variant?: BrandMarkVariant;
		width?: number | string;
		height?: number | string;
		class?: string;
		strokeColor?: string;
		strokeWidth?: number;
	}

	let {
		variant = 'full-color',
		width,
		height = 32,
		class: className = '',
		strokeColor,
		strokeWidth
	}: Props = $props();

	const uid = $props.id();
	const upperMaskId = $derived(`ap-upper-${uid}`);
	const lowerMaskId = $derived(`ap-lower-${uid}`);

	const calculatedWidth = $derived(
		width ?? (typeof height === 'number' ? Math.round(height * BRAND_ASPECT_RATIO) : undefined)
	);

	const isSolidMono = $derived(variant === 'monochrome-solid');

	const stroke = $derived(
		strokeColor ?? (variant === 'full-color' ? BRAND_COLORS.stroke : 'currentColor')
	);
	const sw = $derived(strokeWidth ?? (variant === 'full-color' ? 5.2 : isSolidMono ? 3.5 : 7.2));
	const upperMaskSw = $derived(isSolidMono ? 22 : BRAND_GEOMETRY.upperMaskStrokeWidth);
	const lowerMaskSw = $derived(isSolidMono ? 22 : BRAND_GEOMETRY.lowerMaskStrokeWidth);

	const monoFill = $derived(isSolidMono ? stroke : 'none');
	const topFill = $derived(variant === 'full-color' ? BRAND_COLORS.topBar : monoFill);
	const midFill = $derived(variant === 'full-color' ? BRAND_COLORS.midBar : monoFill);
	const botFill = $derived(variant === 'full-color' ? BRAND_COLORS.botBar : monoFill);
	const arrowFill = $derived(variant === 'full-color' ? BRAND_COLORS.arrow : monoFill);
</script>

<svg
	width={calculatedWidth}
	{height}
	viewBox={BRAND_VIEWBOX}
	fill="none"
	xmlns="http://www.w3.org/2000/svg"
	class={className}
	aria-hidden="true"
>
	<defs>
		<mask
			id={upperMaskId}
			maskUnits="userSpaceOnUse"
			x="0"
			y="0"
			width={BRAND_VIEWBOX_WIDTH}
			height={BRAND_VIEWBOX_HEIGHT}
		>
			<rect x="0" y="0" width={BRAND_VIEWBOX_WIDTH} height={BRAND_VIEWBOX_HEIGHT} fill="white" />
			<path
				d={BRAND_GEOMETRY.arrowPath}
				fill="black"
				stroke="black"
				stroke-width={upperMaskSw}
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
			{#if isSolidMono}
				<line
					x1={BRAND_GEOMETRY.midDivider.x1}
					y1={BRAND_GEOMETRY.midDivider.y1 - 5}
					x2={BRAND_GEOMETRY.midDivider.x2}
					y2={BRAND_GEOMETRY.midDivider.y2 + 5}
					stroke="black"
					stroke-width="8.5"
					stroke-linecap="butt"
				/>
			{/if}
		</mask>
		<mask
			id={lowerMaskId}
			maskUnits="userSpaceOnUse"
			x="0"
			y="0"
			width={BRAND_VIEWBOX_WIDTH}
			height={BRAND_VIEWBOX_HEIGHT}
		>
			<rect x="0" y="0" width={BRAND_VIEWBOX_WIDTH} height={BRAND_VIEWBOX_HEIGHT} fill="white" />
			{#if !isSolidMono}
				<path d={BRAND_GEOMETRY.arrowPath} fill="black" />
			{/if}
			<path
				d={isSolidMono
					? BRAND_GEOMETRY.arrowRightSolidKnockoutPath
					: BRAND_GEOMETRY.arrowRightKnockoutPath}
				fill="none"
				stroke="black"
				stroke-width={lowerMaskSw}
				stroke-linejoin="round"
				stroke-linecap={isSolidMono ? 'butt' : 'round'}
			/>
		</mask>
	</defs>

	<g mask={`url(#${upperMaskId})`}>
		<rect
			x={BRAND_GEOMETRY.topBar.x}
			y={BRAND_GEOMETRY.topBar.y}
			width={BRAND_GEOMETRY.topBar.width}
			height={BRAND_GEOMETRY.topBar.height}
			rx={BRAND_GEOMETRY.topBar.rx}
			fill={topFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		<rect
			x={BRAND_GEOMETRY.midBar.x}
			y={BRAND_GEOMETRY.midBar.y}
			width={BRAND_GEOMETRY.midBar.width}
			height={BRAND_GEOMETRY.midBar.height}
			rx={BRAND_GEOMETRY.midBar.rx}
			fill={midFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
		{#if !isSolidMono}
			<line
				x1={BRAND_GEOMETRY.midDivider.x1}
				y1={BRAND_GEOMETRY.midDivider.y1}
				x2={BRAND_GEOMETRY.midDivider.x2}
				y2={BRAND_GEOMETRY.midDivider.y2}
				{stroke}
				stroke-width={sw}
				stroke-linecap="butt"
			/>
		{/if}
	</g>

	<g mask={`url(#${lowerMaskId})`}>
		<rect
			x={BRAND_GEOMETRY.botBar.x}
			y={BRAND_GEOMETRY.botBar.y}
			width={BRAND_GEOMETRY.botBar.width}
			height={BRAND_GEOMETRY.botBar.height}
			rx={BRAND_GEOMETRY.botBar.rx}
			fill={botFill}
			{stroke}
			stroke-width={sw}
			stroke-linejoin="round"
		/>
	</g>

	<path
		d={BRAND_GEOMETRY.arrowPath}
		fill={arrowFill}
		{stroke}
		stroke-width={sw}
		stroke-linejoin="round"
		stroke-linecap="round"
	/>
</svg>
