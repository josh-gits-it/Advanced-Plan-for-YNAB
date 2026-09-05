import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

import { resolve } from 'path';

export default defineConfig({
	esbuild: {
		charset: 'ascii'
	},
	plugins: [
		tailwindcss(),
		svelte({
			compilerOptions: {
				runes: true
			}
		})
	],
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
				format: 'es'
			}
		}
	}
});
