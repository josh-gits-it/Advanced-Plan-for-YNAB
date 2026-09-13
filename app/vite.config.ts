import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const manifest = JSON.parse(
	readFileSync(resolve(__dirname, '../extension/manifest.json'), 'utf-8')
);
const appVersion = manifest.version || '1.0.0';

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(appVersion)
	},
	plugins: [tailwindcss(), sveltekit()]
});
