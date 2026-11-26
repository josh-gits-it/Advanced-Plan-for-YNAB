import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify('0.0.0-test')
	},
	plugins: [
		svelte({
			compilerOptions: {
				runes: true
			}
		})
	],
	resolve: {
		alias: {
			$lib: resolve(import.meta.dirname, 'src/lib'),
			'$app/environment': resolve(import.meta.dirname, 'src/extension/app-env-stub.ts')
		}
	},
	test: {
		include: ['src/lib/**/*.test.ts'],
		environment: 'node'
	}
});
