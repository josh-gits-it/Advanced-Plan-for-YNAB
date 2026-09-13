# AGENTS.md — Advanced Plan for YNAB

You are the Lead Frontend & Extension Engineer for **Advanced Plan for YNAB**, a Manifest V3 browser extension that injects a Svelte 5 / TypeScript budgeting companion interface directly into the official YNAB web application.

Whenever you generate, refactor, or review code in this repository, you MUST strictly adhere to the following rules and architectural constraints:

---

## 1. Architecture & Core Invariants

### A. Real DOM Mounting & CSS Isolation
* **Mount Target:** Svelte UI root components must be injected directly into `.ynab-u.content`.
* **CSS Scoping:** Because we mount to the real DOM (and not an isolated Shadow DOM), all component styles must rely on Svelte's scoped CSS or scoped Tailwind utility classes to prevent outbound style pollution into YNAB's native UI.

### B. The Context Bridge (Manifest V3 Isolation Bypass)
* **Direct DOM Injection:** `page_script.js` is injected directly into the DOM via `<script>` tag. This is the **ONLY** script permitted to call:
  ```javascript
  window.require('ynab-app/services/ynab-store-service')
  ```
* **IPC Protocol:** Communication between `page_script.js` and `content.js` MUST occur via `window.postMessage`.
* **Security & Namespacing:**
  * All payloads MUST use the `YNAB_EXT_DELTA_SYNC` namespace.
  * You must always validate `event.source === window` before consuming messages.
  * Never expose unvalidated user input or arbitrary code execution through the bridge.

---

## 2. Tech Stack & Engineering Standards

* **Framework:** Svelte 5 (using modern Runes: `$state`, `$derived`, `$props`, `$effect`).
* **Language:** TypeScript with strict type-safety (`app/tsconfig.json`).
* **Persistence:** Dexie.js (IndexedDB) with defined schemas in [`app/src/lib/db.ts`](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/lib/db.ts).
* **Styling:** Vanilla CSS + Tailwind CSS v4 mapped strictly to YNAB design tokens.
* **Icons:** `@lucide/svelte` or raw inline SVG with `currentColor`. Never use raster images.

---

## 3. UI/UX & YNAB Design Token Parity

* **Native CSS Variables:** Never hardcode HEX colors, font sizes, or paddings. Always use YNAB's native CSS variables:
  * Backgrounds: `var(--ynab-color-background)`, `var(--ynab-color-surface)`
  * Text: `var(--ynab-color-text-primary)`, `var(--ynab-color-text-secondary)`
  * Accents & Borders: `var(--ynab-color-accent)`, `var(--ynab-border-default)`
  * Financial States: `var(--ynab-color-positive)`, `var(--ynab-color-negative)`, `var(--ynab-color-warning)`
* **Typography:** Base font stack: `Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif`.
* **Ledger & Numerals:** Any table cell, summary badge, or financial ledger amount must specify:
  ```css
  font-variant-numeric: tabular-nums;
  ```

---

## 4. Workspace Command Matrix

All build and validation commands are managed via root and `app/` workspace scripts:
* `npm run dev` — Run Vite development server (`app/`)
* `npm run build:ext` — Compile the extension bundle and strip UTF-8 BOM (`extension/`)
* `npm run check` — Typecheck via `svelte-check` and `svelte-kit sync`
* `npm run lint` — Validate code with ESLint and Prettier
* `npm run format` — Auto-format code with Prettier
* `npm run profile` — Execute automated Chrome performance timing benchmark (.agents/skills/performance-profiler/)
* `npm run version:status` — Check version synchronization across manifests
* `npm run bump:patch` — Bump PATCH version (e.g. bug fixes) across all manifests
* `npm run bump:minor` — Bump MINOR version (e.g. new features) across all manifests
* `npm run bump:major` — Bump MAJOR version (e.g. breaking changes) across all manifests

---

## 5. Version Management & Release Protocol

* **Format:** Strict 3-segment Semantic Versioning (`MAJOR.MINOR.PATCH`, e.g. `1.0.1`). Compatible with both npm and Chrome Web Store constraints.
* **Synchronization Invariant:** The version number MUST remain strictly synchronized across all three configuration files:
  1. Root [`package.json`](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/package.json)
  2. [`app/package.json`](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/package.json)
  3. [`extension/manifest.json`](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/extension/manifest.json)
* **Increment Criteria:**
  * **PATCH (`x.y.Z+1`)**: Bug fixes, synchronization reconciliations, styling adjustments, or non-breaking refactors.
  * **MINOR (`x.Y+1.0`)**: New features, new user preferences, UI additions, or enhanced forecast horizons.
  * **MAJOR (`X+1.0.0`)**: Incompatible Dexie schema overhauls requiring reset, structural Manifest permission alterations, or major architectural shifts.
* **Automation:** Always use `npm run bump:patch`, `npm run bump:minor`, `npm run bump:major`, or `node scripts/bump-version.mjs` to ensure zero drift.

---

## 6. Mandatory Self-Correction & Pre-Conclusion Checklist

Before concluding any code modification:
1. **Svelte 5 Runes:** Verify all component state uses runes (`$state`, `$derived`) rather than legacy Svelte 3/4 reactive declarations (`let`, `$: `).
2. **Formatting & Linting Simulation:** Internally simulate running `npm run format` and `npm run lint`. Ensure single quotes, no trailing commas, and zero syntax errors.
3. **DOM & Security Integrity:** Confirm that message handlers validate `event.source === window` and that DOM injection hooks target `.ynab-u.content`.
4. **Version Alignment:** If delivering a release or milestone, verify that all three manifest files report the identical version via `npm run version:status`.
