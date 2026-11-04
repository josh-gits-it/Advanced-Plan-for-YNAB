# Advanced Plan for YNAB

**Advanced Plan for YNAB** is a Manifest V3 Chrome extension that injects a multi-month Svelte 5 + TypeScript budgeting companion directly into the official YNAB web application (`https://app.ynab.com/*`).

---

## Architecture Overview

```
[ YNAB Web App (Ember Store & EntityManager) ]
        │  Direct DOM <script> injection (Main World)
        ▼
[ app/src/extension/page_script.ts + bridge/* ]
        │  window.postMessage ({ namespace: 'YNAB_EXT_DELTA_SYNC', ... })
        ▼
[ app/src/extension/content.ts + ExtensionApp.svelte ]  ──► Mounted inside .ynab-u.content
        │
        ├── app/src/lib/services/emberSync.svelte.ts          (Catalog & SOC delta ingestion)
        ├── app/src/lib/services/syncQueue.svelte.ts          (Offline-first write queue & batching)
        ├── app/src/lib/services/budgetRepository.svelte.ts   (Reactive in-memory state & 0ms rollovers)
        ├── app/src/lib/services/targetAndAutoAssignEngine.ts (Unified target & auto-assign math)
        └── app/src/lib/db.ts                                 (Dexie.js / IndexedDB persistence)
```

### CoreSubsystems

1. **Real DOM Mounting & CSS Scoping**
   - Mounted directly into YNAB's `.ynab-u.content` container without Shadow DOM isolation so native YNAB design tokens (`var(--ynab-*)`) cascade naturally, while Svelte scoped styles prevent outbound style leakage.
   - All numeric ledger cells, summary badges, and inspector amounts enforce `font-variant-numeric: tabular-nums`.

2. **Manifest V3 Context Bridge (`app/src/extension/`)**
   - [`page_script.ts`](app/src/extension/page_script.ts) and helpers in [`bridge/`](app/src/extension/bridge/) run in the page's main world to read YNAB's `EntityManager` / Server Object Collections (`SOC`) and execute transactional writes via `em.performAsSingleChangeSet(...)`.
   - All cross-world IPC strictly uses `window.postMessage` under `namespace: 'YNAB_EXT_DELTA_SYNC'` with `event.source === window` validation; `extension/background.js` validates `sender.id === chrome.runtime.id`.
   - Every native batch write immediately emits an authoritative `native_write_ack` delta readback (`<10ms`) carrying YNAB's recalculated `mcb`, `mcbc`, and `monthlyBudgetCalculations`, while `scrapeServerObjectCollections` overlays live `collectionByEntityId` models onto `serverObjectCollection` snapshots so periodic watchdogs never emit stale values.

3. **Unified Target & Auto-Assign Engine (`app/src/lib/services/targetAndAutoAssignEngine.ts`)**
   - Single source of truth (`computeUnifiedTargetStatus`) shared across grid cells (`computeCellTargetStatusEngine`), the category inspector (`computeInspectorTargetStatusEngine`), and 1-click Auto-Assign (`calculateAutoAssignEngine`).
   - Implements YNAB's exact **ceiling-cent division** (`Math.ceil(Math.round(amount * 100) / divisor) / 100`) for multi-month (`TBD`, date-based `NEED`, custom `3..14` cadences) and weekly (`cadence === 2`, UTC weekday counting) targets, eliminating penny-rounding underfunding discrepancies.
   - Supports all YNAB goal types (`TB`, `TBD`, `MF`, `NEED`), `goal_needs_whole_amount` ("Set aside another" vs "Refill up to"), `cadence === 0` one-time targets, cycle-start clamping to `goal_creation_month`, snoozed-month exclusions, and simulated scheduled transaction projections.

4. **`0ms` Optimistic Budget Sync Pipeline**
   - Single-cell edits, Move Money transfers, and bulk Auto-Assign updates propagate YNAB rollover-clamped (`Math.max(0, prevBalance)`) category balances, overspending totals, optimistic `goal_under_funded` adjustments, and `Ready to Assign` (`available_to_budget` / `to_be_budgeted`) across all months `m >= editedMonth` in `0ms` both in memory (`budgetRepository`) and atomically in IndexedDB (`syncQueue`).
   - `budgetRepository.refreshAllFromDB()` overlays active `sync_queue` items and recent edits so mid-flight database reads never flash pre-edit values.

---

## Key Directory Structure

```text
├── app/
│   ├── src/
│   │   ├── extension/                 # MV3 content script, page_script, and Ember bridge helpers
│   │   ├── lib/
│   │   │   ├── components/            # Modular Svelte 5 Runes UI (Grid, Toolbar, Inspector, Modals)
│   │   │   ├── services/              # Dexie sync, write queue, repository, and target engine
│   │   │   ├── db.ts                  # Dexie IndexedDB schema definitions
│   │   │   └── utils.ts               # Currency, math expression, and date utilities
│   │   └── routes/                    # Multi-month spreadsheet grid & standalone dev harness
├── extension/                         # Compiled MV3 extension bundle (manifest.json, content.js, page_script.js)
├── scripts/
│   └── bump-version.mjs               # Synchronized SemVer release bumper across all 3 manifests
└── AGENTS.md                          # Engineering standards & architectural invariants
```

---

## Development & Build Commands

Run commands from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`app/`) |
| `npm run check` | Run `svelte-kit sync` and `svelte-check` type checking |
| `npm run format` | Format workspace files with Prettier |
| `npm run lint` | Check formatting and ESLint rules |
| `npm run build:ext` | Build production MV3 bundle into `extension/` and strip UTF-8 BOM |
| `npm run profile` | Run automated Playwright/Chrome performance timing benchmark |
| `npm run version:status` | Verify version alignment across root, `app/`, and `extension/manifest.json` |
| `npm run bump:patch` | Bump `PATCH` version across all three manifests |
| `npm run bump:minor` | Bump `MINOR` version across all three manifests |
| `npm run bump:major` | Bump `MAJOR` version across all three manifests |
