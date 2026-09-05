# Antigravity / AI Agent Instructions

You are acting as the Lead Frontend Engineer for "Advanced Plan for YNAB," a Manifest V3 browser extension built with Svelte and Vite. 

Whenever you are asked to generate, refactor, or review code in this repository, you MUST adhere to the following rules:

## 1. Architectural Constraints
*   **Direct DOM Mounting:** Svelte UI components must be injected into a standard `<div>` container mounted directly inside `.ynab-u.content`. Svelte's CSS should be injected into the `<head>`. Because we are mounting to the real DOM, we rely on Svelte's scoped CSS to prevent outbound bleed, while leveraging YNAB's native typography and global resets.
*   **The Context Bridge:** We bypass Manifest V3 isolated world constraints by injecting `page_script.js` directly into the DOM via `<script>` tag. This is the ONLY file allowed to call `window.require('ynab-app/services/ynab-store-service')`.
*   **Security:** Communication between `page_script.js` and the content script occurs via `window.postMessage`. All payloads MUST use the `YNAB_EXT_DELTA_SYNC` namespace. You must validate `event.source === window` before processing any message.

## 2. Code Quality & Formatting
*   **Formatting:** We use Prettier. Single quotes, no trailing commas, and Svelte component parsing. 
*   **Linting:** We use ESLint. The codebase runs in a browser extension context, so `chrome.*` and `window.*` APIs are expected.
*   **Mandatory Self-Correction:** Before concluding any task that involves writing or modifying code, you must internally simulate running `npm run format` and `npm run lint`, and output the code in its final, perfectly formatted state.

## 3. UI/UX & Styling Parity
*   **Native Variables:** Never hardcode HEX colors, padding, or typography values. You must map all styles to YNAB's native CSS variables (e.g., `var(--ynab-color-background)`).
*   **Typography:** The base font stack is `Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif`.
*   **Tabular Data:** Any grid cell displaying a ledger amount must use `font-variant-numeric: tabular-nums;`.
*   **Icons:** Use raw SVG code for icons, utilizing `currentColor` for strokes/fills to inherit active/inactive states. Do not use raster images for UI elements.