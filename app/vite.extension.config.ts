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

export default defineConfig(({ mode }) => {
	const isProd = mode !== 'development';
	const plugins: PluginOption[] = [
		tailwindcss(),
		svelte({
			compilerOptions: {
				runes: true
			}
		})
	];

	if (isProd) {
		plugins.push({
			...strip({
				include: ['**/*.ts', '**/*.js', '**/*.svelte'],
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
