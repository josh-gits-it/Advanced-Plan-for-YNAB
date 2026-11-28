export const BRAND_VIEWBOX = '0 0 176 108';
export const BRAND_VIEWBOX_WIDTH = 176;
export const BRAND_VIEWBOX_HEIGHT = 108;
export const BRAND_ASPECT_RATIO = BRAND_VIEWBOX_WIDTH / BRAND_VIEWBOX_HEIGHT;

export const BRAND_COLORS = {
	stroke: '#335c7c',
	topBar: '#9bd1b1',
	midBar: '#8ac9d2',
	botBar: '#488fbb',
	arrow: '#45b3c0',
	ringAccent: '#48b3bd',
	wordmarkPrimaryLight: '#2c4e69',
	wordmarkPrimaryDark: '#f8fafc',
	wordmarkAccent: '#45b3c0',
	wordmarkSubtitle: '#94a3b8'
} as const;

export const BRAND_GEOMETRY = {
	topBar: { x: 44, y: 13, width: 104, height: 20.5, rx: 4.5 },
	midBar: { x: 5, y: 47, width: 124, height: 20.5, rx: 4.5 },
	midDivider: { x1: 78, y1: 47, x2: 78, y2: 67.5 },
	botBar: { x: 23, y: 81, width: 128, height: 20.5, rx: 4.5 },
	arrowPath:
		'M 64 101.5 C 78 101.5 87 95 96 82 L 131 33 L 119 24.5 L 166 5 L 158 53 L 146 44 L 114 88.5 C 107 98 99 101.5 87 101.5 Z',
	arrowRightKnockoutPath: 'M 150 40 L 114 88.5 C 107 98 99 101.5 87 101.5 L 82 108',
	arrowRightSolidKnockoutPath: 'M 150 40 L 114 88.5 C 108 96.5 103 101 98 106',
	upperMaskStrokeWidth: 17.5,
	lowerMaskStrokeWidth: 17.5
} as const;

export type BrandMarkVariant = 'full-color' | 'monochrome' | 'monochrome-solid';
export type BadgeIconTarget = 16 | 32 | 48 | 128 | 'favicon';

export interface BrandMarkOptions {
	variant?: BrandMarkVariant;
	width?: number | string;
	height?: number | string;
	className?: string;
	strokeColor?: string;
	strokeWidth?: number;
	maskStrokeWidth?: number;
	idPrefix?: string;
	ariaHidden?: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function resolveDimensions(width?: number | string, height?: number | string) {
	if (width !== undefined && height !== undefined) {
		return { width: String(width), height: String(height) };
	}
	if (height !== undefined) {
		const computedWidth =
			typeof height === 'number' ? String(Math.round(height * BRAND_ASPECT_RATIO)) : undefined;
		return { width: computedWidth, height: String(height) };
	}
	if (width !== undefined) {
		const computedHeight =
			typeof width === 'number' ? String(Math.round(width / BRAND_ASPECT_RATIO)) : undefined;
		return { width: String(width), height: computedHeight };
	}
	return { width: String(Math.round(32 * BRAND_ASPECT_RATIO)), height: '32' };
}

function resolveVisualStyle(options: BrandMarkOptions) {
	const variant: BrandMarkVariant = options.variant ?? 'full-color';
	const isSolidMono = variant === 'monochrome-solid';
	const stroke =
		options.strokeColor ?? (variant === 'full-color' ? BRAND_COLORS.stroke : 'currentColor');
	const strokeWidth =
		options.strokeWidth ?? (variant === 'full-color' ? 5.2 : isSolidMono ? 3.5 : 7.2);
	const defaultMaskStrokeWidth = isSolidMono ? 22 : BRAND_GEOMETRY.upperMaskStrokeWidth;
	const upperMaskStrokeWidth = options.maskStrokeWidth ?? defaultMaskStrokeWidth;
	const lowerMaskStrokeWidth = options.maskStrokeWidth ?? defaultMaskStrokeWidth;
	const idPrefix = options.idPrefix ?? 'ap-mark';
	const upperMaskId = `${idPrefix}-upper`;
	const lowerMaskId = `${idPrefix}-lower`;

	const fillForMono = isSolidMono ? stroke : 'none';

	return {
		variant,
		stroke,
		strokeWidth,
		upperMaskStrokeWidth,
		lowerMaskStrokeWidth,
		upperMaskId,
		lowerMaskId,
		cutoutMidDivider: isSolidMono,
		topFill: variant === 'full-color' ? BRAND_COLORS.topBar : fillForMono,
		midFill: variant === 'full-color' ? BRAND_COLORS.midBar : fillForMono,
		botFill: variant === 'full-color' ? BRAND_COLORS.botBar : fillForMono,
		arrowFill: variant === 'full-color' ? BRAND_COLORS.arrow : fillForMono
	};
}

function appendSvgChild(
	parent: SVGElement,
	tag: string,
	attrs: Record<string, string | number | undefined>
): SVGElement {
	const el = document.createElementNS(SVG_NS, tag);
	for (const [key, value] of Object.entries(attrs)) {
		if (value !== undefined) {
			el.setAttribute(key, String(value));
		}
	}
	parent.appendChild(el);
	return el;
}

export function createBrandMarkSvgElement(options: BrandMarkOptions = {}): SVGSVGElement {
	const dims = resolveDimensions(options.width, options.height);
	const style = resolveVisualStyle(options);

	const svg = document.createElementNS(SVG_NS, 'svg');
	if (dims.width) svg.setAttribute('width', dims.width);
	if (dims.height) svg.setAttribute('height', dims.height);
	svg.setAttribute('viewBox', BRAND_VIEWBOX);
	svg.setAttribute('fill', 'none');
	if (options.className) {
		svg.setAttribute('class', options.className);
	}
	if (options.ariaHidden !== false) {
		svg.setAttribute('aria-hidden', 'true');
	}

	const defs = appendSvgChild(svg, 'defs', {});

	const upperMask = appendSvgChild(defs, 'mask', {
		id: style.upperMaskId,
		maskUnits: 'userSpaceOnUse',
		x: 0,
		y: 0,
		width: BRAND_VIEWBOX_WIDTH,
		height: BRAND_VIEWBOX_HEIGHT
	});
	appendSvgChild(upperMask, 'rect', {
		x: 0,
		y: 0,
		width: BRAND_VIEWBOX_WIDTH,
		height: BRAND_VIEWBOX_HEIGHT,
		fill: 'white'
	});
	appendSvgChild(upperMask, 'path', {
		d: BRAND_GEOMETRY.arrowPath,
		fill: 'black',
		stroke: 'black',
		'stroke-width': style.upperMaskStrokeWidth,
		'stroke-linejoin': 'round',
		'stroke-linecap': 'round'
	});
	if (style.cutoutMidDivider) {
		appendSvgChild(upperMask, 'line', {
			x1: BRAND_GEOMETRY.midDivider.x1,
			y1: BRAND_GEOMETRY.midDivider.y1 - 5,
			x2: BRAND_GEOMETRY.midDivider.x2,
			y2: BRAND_GEOMETRY.midDivider.y2 + 5,
			stroke: 'black',
			'stroke-width': 8.5,
			'stroke-linecap': 'butt'
		});
	}

	const lowerMask = appendSvgChild(defs, 'mask', {
		id: style.lowerMaskId,
		maskUnits: 'userSpaceOnUse',
		x: 0,
		y: 0,
		width: BRAND_VIEWBOX_WIDTH,
		height: BRAND_VIEWBOX_HEIGHT
	});
	appendSvgChild(lowerMask, 'rect', {
		x: 0,
		y: 0,
		width: BRAND_VIEWBOX_WIDTH,
		height: BRAND_VIEWBOX_HEIGHT,
		fill: 'white'
	});
	if (!style.cutoutMidDivider) {
		appendSvgChild(lowerMask, 'path', {
			d: BRAND_GEOMETRY.arrowPath,
			fill: 'black'
		});
	}
	appendSvgChild(lowerMask, 'path', {
		d: style.cutoutMidDivider
			? BRAND_GEOMETRY.arrowRightSolidKnockoutPath
			: BRAND_GEOMETRY.arrowRightKnockoutPath,
		fill: 'none',
		stroke: 'black',
		'stroke-width': style.lowerMaskStrokeWidth,
		'stroke-linejoin': 'round',
		'stroke-linecap': style.cutoutMidDivider ? 'butt' : 'round'
	});

	const upperGroup = appendSvgChild(svg, 'g', {
		mask: `url(#${style.upperMaskId})`
	});
	appendSvgChild(upperGroup, 'rect', {
		...BRAND_GEOMETRY.topBar,
		fill: style.topFill,
		stroke: style.stroke,
		'stroke-width': style.strokeWidth,
		'stroke-linejoin': 'round'
	});
	appendSvgChild(upperGroup, 'rect', {
		...BRAND_GEOMETRY.midBar,
		fill: style.midFill,
		stroke: style.stroke,
		'stroke-width': style.strokeWidth,
		'stroke-linejoin': 'round'
	});
	if (!style.cutoutMidDivider) {
		appendSvgChild(upperGroup, 'line', {
			...BRAND_GEOMETRY.midDivider,
			stroke: style.stroke,
			'stroke-width': style.strokeWidth,
			'stroke-linecap': 'butt'
		});
	}

	const lowerGroup = appendSvgChild(svg, 'g', {
		mask: `url(#${style.lowerMaskId})`
	});
	appendSvgChild(lowerGroup, 'rect', {
		...BRAND_GEOMETRY.botBar,
		fill: style.botFill,
		stroke: style.stroke,
		'stroke-width': style.strokeWidth,
		'stroke-linejoin': 'round'
	});

	appendSvgChild(svg, 'path', {
		d: BRAND_GEOMETRY.arrowPath,
		fill: style.arrowFill,
		stroke: style.stroke,
		'stroke-width': style.strokeWidth,
		'stroke-linejoin': 'round',
		'stroke-linecap': 'round'
	});

	return svg;
}

function renderBrandMarkInnerMarkup(options: BrandMarkOptions = {}): string {
	const style = resolveVisualStyle(options);
	const {
		topBar,
		midBar,
		midDivider,
		botBar,
		arrowPath,
		arrowRightKnockoutPath,
		arrowRightSolidKnockoutPath
	} = BRAND_GEOMETRY;
	const lowerKnockoutPath = style.cutoutMidDivider
		? arrowRightSolidKnockoutPath
		: arrowRightKnockoutPath;
	const lowerKnockoutCap = style.cutoutMidDivider ? 'butt' : 'round';
	const midDividerCutout = style.cutoutMidDivider
		? `\n\t\t\t<line x1="${midDivider.x1}" y1="${midDivider.y1 - 5}" x2="${midDivider.x2}" y2="${midDivider.y2 + 5}" stroke="black" stroke-width="8.5" stroke-linecap="butt" />`
		: '';
	const midDividerForeground = style.cutoutMidDivider
		? ''
		: `\n\t\t<line x1="${midDivider.x1}" y1="${midDivider.y1}" x2="${midDivider.x2}" y2="${midDivider.y2}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linecap="butt" />`;

	return `<defs>
		<mask id="${style.upperMaskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${BRAND_VIEWBOX_WIDTH}" height="${BRAND_VIEWBOX_HEIGHT}">
			<rect x="0" y="0" width="${BRAND_VIEWBOX_WIDTH}" height="${BRAND_VIEWBOX_HEIGHT}" fill="white" />
			<path d="${arrowPath}" fill="black" stroke="black" stroke-width="${style.upperMaskStrokeWidth}" stroke-linejoin="round" stroke-linecap="round" />${midDividerCutout}
		</mask>
		<mask id="${style.lowerMaskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${BRAND_VIEWBOX_WIDTH}" height="${BRAND_VIEWBOX_HEIGHT}">
			<rect x="0" y="0" width="${BRAND_VIEWBOX_WIDTH}" height="${BRAND_VIEWBOX_HEIGHT}" fill="white" />${style.cutoutMidDivider ? '' : `\n\t\t\t<path d="${arrowPath}" fill="black" />`}
			<path d="${lowerKnockoutPath}" fill="none" stroke="black" stroke-width="${style.lowerMaskStrokeWidth}" stroke-linejoin="round" stroke-linecap="${lowerKnockoutCap}" />
		</mask>
	</defs>
	<g mask="url(#${style.upperMaskId})">
		<rect x="${topBar.x}" y="${topBar.y}" width="${topBar.width}" height="${topBar.height}" rx="${topBar.rx}" fill="${style.topFill}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" />
		<rect x="${midBar.x}" y="${midBar.y}" width="${midBar.width}" height="${midBar.height}" rx="${midBar.rx}" fill="${style.midFill}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" />${midDividerForeground}
	</g>
	<g mask="url(#${style.lowerMaskId})">
		<rect x="${botBar.x}" y="${botBar.y}" width="${botBar.width}" height="${botBar.height}" rx="${botBar.rx}" fill="${style.botFill}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" />
	</g>
	<path d="${arrowPath}" fill="${style.arrowFill}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" stroke-linecap="round" />`;
}

export function renderBrandMarkSvgMarkup(options: BrandMarkOptions = {}): string {
	const dims = resolveDimensions(options.width, options.height);
	const widthAttr = dims.width ? ` width="${dims.width}"` : '';
	const heightAttr = dims.height ? ` height="${dims.height}"` : '';
	const classAttr = options.className ? ` class="${options.className}"` : '';
	const ariaAttr = options.ariaHidden !== false ? ' aria-hidden="true"' : '';

	return `<svg xmlns="${SVG_NS}"${widthAttr}${heightAttr} viewBox="${BRAND_VIEWBOX}" fill="none"${classAttr}${ariaAttr}>
	${renderBrandMarkInnerMarkup(options)}
</svg>`;
}

export function renderBadgeIconSvgMarkup(target: BadgeIconTarget): string {
	const isSmall16 = target === 16;
	const isMedium32 = target === 32;

	const badgeMargin = isSmall16 ? 2 : isMedium32 ? 3 : 4;
	const badgeSize = 128 - badgeMargin * 2;
	const badgeStrokeWidth = isSmall16 ? 4 : isMedium32 ? 3 : 2;
	const markTargetWidth = isSmall16 ? 110 : isMedium32 ? 106 : 100;
	const markScale = markTargetWidth / BRAND_VIEWBOX_WIDTH;
	const markTargetHeight = BRAND_VIEWBOX_HEIGHT * markScale;
	const markOffsetX = (128 - markTargetWidth) / 2;
	const markOffsetY = (128 - markTargetHeight) / 2;
	const markStrokeWidth = isSmall16 ? 7.2 : isMedium32 ? 6.2 : 5.4;
	const maskStrokeWidth = isSmall16 ? 15.5 : BRAND_GEOMETRY.upperMaskStrokeWidth;

	const idPrefix = `ap-badge-${target}`;
	const bgGradId = `${idPrefix}-bg`;

	return `<svg xmlns="${SVG_NS}" width="128" height="128" viewBox="0 0 128 128" fill="none">
	<defs>
		<linearGradient id="${bgGradId}" x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
			<stop offset="0%" stop-color="#ffffff" />
			<stop offset="100%" stop-color="#eaf4f7" />
		</linearGradient>
	</defs>
	<rect x="${badgeMargin}" y="${badgeMargin}" width="${badgeSize}" height="${badgeSize}" rx="28" fill="url(#${bgGradId})" stroke="#b8ceda" stroke-width="${badgeStrokeWidth}" />
	<g transform="translate(${markOffsetX.toFixed(2)} ${markOffsetY.toFixed(2)}) scale(${markScale.toFixed(5)})">
		${renderBrandMarkInnerMarkup({
			variant: 'full-color',
			strokeWidth: markStrokeWidth,
			maskStrokeWidth,
			idPrefix
		})}
	</g>
</svg>`;
}
