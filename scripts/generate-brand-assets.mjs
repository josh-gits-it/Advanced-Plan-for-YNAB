#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../app/node_modules/playwright/index.mjs';
import {
	renderBadgeIconSvgMarkup,
	renderBrandMarkSvgMarkup
} from '../app/src/lib/branding/brandMark.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const iconsDir = path.join(rootDir, 'extension', 'icons');
const faviconPath = path.join(rootDir, 'app', 'src', 'lib', 'assets', 'favicon.svg');
const popupHtmlPath = path.join(rootDir, 'extension', 'popup.html');

const ICON_SIZES = [16, 32, 48, 128];

async function launchBrowser() {
	const systemBrowsers = [
		'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
	];
	for (const executablePath of systemBrowsers) {
		if (fs.existsSync(executablePath)) {
			return chromium.launch({ headless: true, executablePath });
		}
	}
	return chromium.launch({ headless: true });
}

async function generatePngIcons() {
	fs.mkdirSync(iconsDir, { recursive: true });
	const browser = await launchBrowser();

	try {
		for (const size of ICON_SIZES) {
			const page = await browser.newPage({
				viewport: { width: size, height: size },
				deviceScaleFactor: 1
			});
			const svgMarkup = renderBadgeIconSvgMarkup(size).replace(
				/(width|height)="128"/g,
				`$1="${size}"`
			);
			await page.setContent(
				`<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;">${svgMarkup}</body></html>`,
				{ waitUntil: 'load' }
			);
			const outPath = path.join(iconsDir, `icon${size}.png`);
			await page.screenshot({
				path: outPath,
				omitBackground: true,
				clip: { x: 0, y: 0, width: size, height: size }
			});
			await page.close();
			console.log(`Generated ${path.relative(rootDir, outPath)} (${size}x${size})`);
		}
	} finally {
		await browser.close();
	}
}

function generateFavicon() {
	const svgMarkup = renderBadgeIconSvgMarkup('favicon') + '\n';
	fs.mkdirSync(path.dirname(faviconPath), { recursive: true });
	fs.writeFileSync(faviconPath, svgMarkup, 'utf-8');
	console.log(`Generated ${path.relative(rootDir, faviconPath)}`);
}

function syncPopupHtml() {
	if (!fs.existsSync(popupHtmlPath)) return;
	const raw = fs.readFileSync(popupHtmlPath, 'utf-8');
	const startMarker = '<!-- BRAND_MARK_SVG:START -->';
	const endMarker = '<!-- BRAND_MARK_SVG:END -->';
	const startIdx = raw.indexOf(startMarker);
	const endIdx = raw.indexOf(endMarker);
	if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
		throw new Error(`Missing BRAND_MARK_SVG markers in ${popupHtmlPath}`);
	}

	const svgMarkup = renderBrandMarkSvgMarkup({
		variant: 'full-color',
		width: 44,
		height: 27,
		idPrefix: 'ap-popup'
	});
	const indentedSvg = svgMarkup
		.split('\n')
		.map((line) => `    ${line}`)
		.join('\n');

	const before = raw.slice(0, startIdx + startMarker.length);
	const after = raw.slice(endIdx);
	const updated = `${before}\n${indentedSvg}\n    ${after}`;
	fs.writeFileSync(popupHtmlPath, updated, 'utf-8');
	console.log(`Synced ${path.relative(rootDir, popupHtmlPath)}`);
}

async function main() {
	await generatePngIcons();
	generateFavicon();
	syncPopupHtml();
}

main().catch((err) => {
	console.error('Failed to generate brand assets:', err);
	process.exit(1);
});
