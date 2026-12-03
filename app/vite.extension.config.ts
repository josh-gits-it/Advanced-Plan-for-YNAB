import { defineConfig, type PluginOption } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import strip from '@rollup/plugin-strip';

import { resolve } from 'path';
import { readFileSync } from 'fs';

const manifest = JSON.parse(
	readFileSync(resolve(__dirname, '../extension/manifest.json'), 'utf-8')
);
const appVersion = manifest.version || '1.0.0';

const ALLOWED_EXTENSION_JS_ENTRIES = new Set(['content.js', 'page_script.js']);
const TOP_LEVEL_IMPORT_RE = /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"]/m;

function mv3SingleFileGuardPlugin(): PluginOption {
	return {
		name: 'mv3-single-file-guard',
		apply: 'build',
		generateBundle(_options, bundle) {
			for (const [fileName, output] of Object.entries(bundle)) {
				if (output.type !== 'chunk') continue;
				if (!ALLOWED_EXTENSION_JS_ENTRIES.has(fileName)) {
					this.error(
						`[mv3-single-file-guard] Unexpected shared/extra JS chunk "${fileName}" emitted. ` +
							'MV3 classic content.js and web_accessible page_script.js must not share imported modules.'
					);
				}
				if (output.imports.length > 0 || output.dynamicImports.length > 0) {
					this.error(
						`[mv3-single-file-guard] Entry "${fileName}" contains external chunk imports ` +
							`(${[...output.imports, ...output.dynamicImports].join(', ')}), which breaks MV3 script execution.`
					);
				}
				if (TOP_LEVEL_IMPORT_RE.test(output.code)) {
					this.error(
						`[mv3-single-file-guard] Entry "${fileName}" contains a top-level ES import statement, ` +
							'which breaks MV3 classic content script loading.'
					);
				}
			}
		}
	};
}

export default defineConfig(({ mode }) => {
	const isProd = mode !== 'development';
	const plugins: PluginOption[] = [
		tailwindcss(),
		svelte({
			compilerOptions: {
				runes: true
			}
		}),
		mv3SingleFileGuardPlugin()
	];

	if (isProd) {
		plugins.push({
			...strip({
				include: ['**/*.ts', '**/*.js', '**/*.svelte'],
				exclude: ['**/logger.ts', '**/bridgeLogger.ts'],
				functions: ['console.log', 'console.debug', 'console.info']
			}),
			apply: 'build',
			enforce: 'post'
		} as PluginOption);
	}

	return {
		define: {
			__APP_VERSION__: JSON.stringify(appVersion)
		},
		esbuild: {
			charset: 'ascii'
		},
		plugins,
		resolve: {
			alias: {
				$lib: resolve(__dirname, 'src/lib'),
				'$app/environment': resolve(__dirname, 'src/extension/app-env-stub.ts')
			}
		},
		build: {
			outDir: '../extension',
			emptyOutDir: false, // Don't delete manifest.json and background.js
			minify: false,
			rollupOptions: {
				input: {
					content: resolve(__dirname, 'src/extension/content.ts'),
					page_script: resolve(__dirname, 'src/extension/page_script.ts')
				},
				output: {
					entryFileNames: '[name].js',
					assetFileNames: '[name].[ext]',
					format: 'es',
					banner: (chunk) => {
						if (chunk.name === 'content') {
							return `// Singleton guard - aborts immediately before module execution on duplicate injection\nif (window.__ynab_ap_content_loaded__) { throw new Error('[Advanced Plan] Duplicate content script instance — aborting safely.'); }\nwindow.__ynab_ap_content_loaded__ = true;\n`;
						}
						return '';
					}
				}
			}
		}
	};
});
