# Advanced Plan for YNAB

**Advanced Plan for YNAB** is an unofficial, community-built Manifest V3 Chrome extension that injects a multi-month budgeting companion interface directly into the official YNAB web application (`https://app.ynab.com/*`). It allows you to view, compare, and edit multiple budget months side by side with real-time rollover calculations, native YNAB target accuracy, and scheduled transaction projections. It is not affiliated with, endorsed by, or supported by YNAB.

> *Created by an old YNAB4 curmudgeon who wanted to bring back the multi-month view, true month-ahead budgeting, and including scheduled transactions right inside the budget plan.*

---

## Table of Contents

- [Key Features](#key-features)
- [Installation](#installation)
- [User Guide & Documentation](#user-guide--documentation)
  - [Opening & Navigating Advanced Plan](#opening--navigating-advanced-plan)
  - [Multi-Month Spreadsheet Grid & Inline Math](#multi-month-spreadsheet-grid--inline-math)
  - [Ready to Assign (RTA) & Rollover RTA](#ready-to-assign-rta--rollover-rta)
  - [Targets, Progress Bars & Auto-Assign](#targets-progress-bars--auto-assign)
  - [Group Budgeting & Group Targets](#group-budgeting--group-targets)
  - [Scheduled Transaction Projections](#scheduled-transaction-projections)
  - [Category, Group & Bulk Inspector](#category-group--bulk-inspector)
  - [Recent Moves & Activity Modals](#recent-moves--activity-modals)
  - [Account Reconciliation & Bulk Reconcile Walkthrough](#account-reconciliation--bulk-reconcile-walkthrough)
  - [Settings Reference](#settings-reference)
  - [Keyboard Shortcuts](#keyboard-shortcuts)
  - [Privacy & Security](#privacy--security)
- [Architecture Overview](#architecture-overview)
- [Key Directory Structure](#key-directory-structure)
- [Development & Build Commands](#development--build-commands)
- [Disclaimer & Trademarks](#disclaimer--trademarks)

---

## Key Features

- **Side-by-Side Multi-Month Planning:** View and edit multiple budget months simultaneously in a unified, high-density spreadsheet layout without constantly switching pages.
- **Instant `0ms` Rollovers:** Editing an assigned amount in any month immediately recalculates future category balances, overspending clamping, Underfunded totals, and Ready to Assign across all visible months.
- **Exact Native YNAB Target Math:** Full parity with YNAB's target types (`Set Aside Another`, `Refill Up To`, `Have a Balance of`, Weekly, Monthly, Yearly, and Custom cadences), including ceiling-cent division, snoozed targets, and 1-click Auto-Assign.
- **Capped Monthly & Weekly Custom Targets (`$X/mo` or `$X/week` up to `$Y`):** Set aside a fixed monthly or weekly amount until a category reaches your chosen balance cap, stored seamlessly in YNAB category notes with full Auto-Assign, snooze, and multi-month rollover support.
- **Group Budgeting & Group Targets:** Budget an entire category group from a single cell (hover-reveal `Layers` toggle) with automatic distribution and largest-surplus-first overspending cover, or set a collective group target (with full native & `CAPPED_MF` parity, header progress bar, and automatic `Saved Target` backup/restore of individual category targets).
- **Scheduled Transaction Projections:** Optionally include upcoming and recurring scheduled transactions in category Activity columns and future-month target calculations across a configurable projection horizon (1 to 12+ months).
- **Native YNAB Sync & Undo/Redo:** All edits write directly through YNAB's in-page `EntityManager` change sets, supporting native Undo/Redo and multi-budget switching.
- **Account Reconciliation & Bulk Reconcile Walkthrough:** Spot accounts with cleared, unreconciled transactions right from YNAB's left sidebar via green/amber status dots, click the **All Accounts** count badge or **Reconcile All** button to pick accounts, and step through YNAB's native Reconcile dialogs sequentially with a guided HUD.
- **Theme Parity & Toolkit Coexistence:** Automatically adapts to YNAB's Default, Dark, and Classic themes and coexists cleanly alongside **Toolkit for YNAB**.

---

## Installation

### Loading Unpacked in Chrome / Chromium Browsers

1. Clone or download this repository.
2. *(Optional, if building from source)* Run `npm install` and `npm run build:ext` from the repository root.
3. Open Chrome and navigate to `chrome://extensions/`.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the [`extension/`](extension/) folder inside this repository.
6. Open or refresh [app.ynab.com](https://app.ynab.com) — you will see **Advanced Plan** in the left navigation sidebar right below **Plan**.

---

## User Guide & Documentation

### Opening & Navigating Advanced Plan

- Click **Advanced Plan** in the left YNAB sidebar (or focus it with `Tab` and press `Enter`) to open the multi-month view.
- Use the **month navigation controls** and **month-count selector** in the top toolbar to adjust your starting month and how many months are displayed side by side.
- Use the **filter pills** (`All`, `Overspent`, `Underfunded`, `Overfunded`, `Money Available`, `Snoozed`) or the search box in the toolbar to filter categories across all visible months.
- Click the **extension toolbar icon** in Chrome at any time to toggle the companion view on or off.

### Multi-Month Spreadsheet Grid & Inline Math

- **Assigned Cells:** Click any `Assigned` cell to type a new amount or enter an inline math expression (`+`, `-`, `*`, `/`, and parentheses `()`, e.g. `150 + 45.50`). A live calculation HUD previews the result before you press `Enter` or `Tab`.
- **Category Groups:** Expand or collapse category groups, or view group-level `Assigned`, `Activity`, and `Available` totals for every month.
- **Available Badges:** Click a category's `Available` pill to open the **Move Money** dialog and transfer funds between categories or back to Ready to Assign.

![Multi-Month Spreadsheet View](docs/screenshots/multi-month-view.png)

### Ready to Assign (RTA) & Rollover RTA

Each month header can display two RTA perspectives (configurable in Settings):
- **Ready to Assign:** Mirrors YNAB's global Ready to Assign banner, showing the breakdown of cash left over from the prior month, inflow in the current month, assigned amounts, and cash overspending.
- **Rollover RTA:** Shows how much Ready to Assign flows sequentially from month to month as you assign funds across future months.

![Ready to Assign and Rollover RTA Breakdown](docs/screenshots/rollover-rta.png)

### Targets, Progress Bars & Auto-Assign

- **Visual Goal Progress Bars:** Each category cell displays a segmented or continuous progress bar indicating whether the category is Funded (green), Underfunded (amber), or Overspent (red/amber).
- **1-Click Auto-Assign:** Use the **Assign** dropdown in any month's header or the **Auto-Assign** section in the right-hand Inspector panel to fund categories using:
  - **Underfunded**
  - **Assigned Last Month**
  - **Spent Last Month**
  - **Average Assigned** / **Average Spent**
  - **Ready to Assign** / **Rollover RTA** (follows your **Ready to Assign Display** setting; assigns the remaining amount or deducts negative RTA clamped to `0`)
  - **Reset Assigned Amounts** / **Reset Available Amounts**
- **Capped Monthly & Weekly Targets (`$X/mo` or `$X/week` up to `$Y`):**
  - **Setup:** Open a category in the right-hand Inspector, click **+ Set a Target** (or **Edit Target**), choose **Monthly** or **Weekly**, select **Set aside $X up to a balance** (or **Set aside $X/week up to a balance**), and enter the **Up to a balance of** cap amount (`$Y`).
  - **Behavior:** Requires `$X` each month (or `$X × weekday occurrences` for weekly) until the category reaches `$Y`, automatically computes partial top-off months and `$0` once capped, and previews the ramp-up and cap across future months in the multi-month grid. Mid-month spending keeps the current month green and resumes `$X` contributions the next month. Integrates with **Auto-Assign** (**Underfunded** & **Reduce Overfunding**) and per-month target **Snooze**.
  - **YNAB Sync & Mobile Coexistence:** Saved inside YNAB's native category note (`--- YNAB Advanced Plan Settings ---` block, hidden from the Notes editor) while clearing the native YNAB target so mobile does not show false underfunded alerts once capped. If you later create a native YNAB target on desktop or mobile, the native target automatically takes precedence and clears the custom target metadata from the note.

### Group Budgeting & Group Targets

Manage a related set of categories as one combined pool right from the group header row:

- **Group Budgeting Toggle (`Layers`):** Hover or focus a group's `Assigned` cell to reveal the subtle `Layers` button and switch that group to a single editable group `Assigned` amount (amber `Layers` badge when active). Just like regular `Assigned` cells, the input stays borderless until hovered or focused.
  - Editing the group total distributes funds across active sub-categories and runs a largest-surplus-first post-pass to cover projected category deficits.
  - Click the amber `Layers` badge again to switch back to editing individual categories in that month.
- **Collective Group Targets:** Click a group header to open the **Group Inspector** and set a target for the entire group with full parity to individual targets (`Weekly`, `Monthly`, `Yearly`, `Custom`, Repeat, `CAPPED_MF` balance cap, future start month, and per-month **Snooze**).
  - Progress renders consistently across the group's `Available` pill (YNAB's native pie/check/snooze circle), the **Group Inspector**, and a `Group Status` progress bar along the bottom of the group header row (stays visible even when collapsed).
  - Month-level **Auto-Assign → Underfunded** includes group-targeted groups and commits notes and assignments together in a single undo step.
- **Overspending in Group:** On group-targeted groups, if a sub-category goes negative while siblings still have surplus funds, the **Group Inspector** displays an **Overspending in Group** banner with a one-click **Cover Overspending** button (moving money largest-surplus-first without touching Ready to Assign).
- **Mutual Exclusivity & `Saved Target` Backup/Restore:**
  - Setting a group target saves each active sub-category's existing native or `CAPPED_MF` target into a compact `Saved Target:` line in its own note and clears the live target atomically so native YNAB/mobile and Advanced Plan never conflict.
  - Deleting the group target — or intentionally saving an individual target on a category inside it — strips the group target and restores sibling backups automatically. Sub-categories inside a group-targeted group show a **Managed by Group Target** notice with a **View Group Target** button.
- **Add, Move, Hide, Unhide & Delete Sync:** Works across both Advanced Plan and native YNAB changes:
  - **Add:** New categories in a grouped or group-targeted group inherit the group's note, events, and target starting at `$0` assigned (in one undo step when created from Advanced Plan).
  - **Move (native YNAB):** Moving a category out to a plain or empty group strips old group settings and restores its `Saved Target`; moving into a group-targeted group snapshots & clears any live target; explicit current/future group `Assigned` header amounts sync to match each group's true sum without moving money or touching RTA.
  - **Hide / Unhide:** Hiding one category strips its group metadata and restores its `Saved Target` (hiding an entire group or its last active category preserves settings for unhiding); unhiding re-syncs to the group's *current* state so stale targets or disabled budgeting aren't resurrected.
  - **Delete:** Remaining active categories keep the group settings and update explicit current/future `Assigned` header amounts to match the remaining sum.

![Group Budgeting Across Multiple Months](docs/screenshots/group-budgeting.png)

![Group Target Progress Bar and Group Inspector](docs/screenshots/group-target-inspector.png)

### Scheduled Transaction Projections

When **Scheduled Transactions** are enabled in Settings:
- Upcoming and recurring scheduled transactions (`Daily`, `Weekly`, `Every Other Week`, `Twice a Month`, `Every 4 Weeks`, `Monthly`, `Yearly`, etc.) are projected across future months up to your chosen **Projection Horizon**.
- Projected outflows and inflows appear in the **Activity Modal** (marked as scheduled) and factor into future months' target funding calculations.

![Scheduled Transactions Projected in Activity](docs/screenshots/scheduled-activity.png)

### Category, Group & Bulk Inspector

Selecting one category, a category group, or multiple categories opens the right-hand **Inspector Panel** (all styled to match YNAB's native card layout):
- View a detailed breakdown of the selected month's **Available Balance** (`Cash Left Over From Last Month`, `Assigned This Month`, `Cash Spending`, `Credit Spending`, and upcoming scheduled transactions).
- Create, edit, or snooze a category target or collective **Group Target** (with a **Managed by Group Target** banner on sub-categories of a group-targeted group).
- Use the one-click **Cover Overspending** banner on group-targeted groups when a sub-category is overspent.
- Edit **Category Notes**, **Group Notes**, or **Month Notes**.
- Perform bulk **Auto-Assign** actions when multiple categories are selected (**Bulk Inspector**).

### Recent Moves & Activity Modals

- **Activity Modal:** Click any non-zero `Activity` cell to inspect all cleared, uncleared, and projected scheduled transactions for that category and month. Click any transaction row to jump directly to it in YNAB's account register.
- **Recent Moves Modal:** Click **Recent Moves** in the top toolbar to audit budget assignment changes and money movements across your session or history, filtered by `All` or category.

### Account Reconciliation & Bulk Reconcile Walkthrough

- **Sidebar Reconcile Indicators:** Each eligible account row in YNAB's left sidebar displays a status dot whenever the account has cleared, unreconciled transactions (hidden on row hover or when YNAB already displays a native left status icon):
  - **Green dot (`Bank matches`):** Your cleared balance matches the linked bank balance.
  - **Amber dot (`Review / Unlinked`):** The account is unlinked, has a direct-import attention flag, or its cleared balance differs from the linked bank balance.
- **All Accounts Badge & `Reconcile All` Button:**
  - The **All Accounts** sidebar link shows a pill badge with the number of eligible accounts (green when all match bank balances, amber when any need review). Clicking the badge (or pressing `Enter`/`Space`) navigates to **All Accounts** and opens the **Bulk Reconcile** checklist.
  - On the **All Accounts** page, the header also adds a **Reconcile All** button showing the ready-account count to toggle the same checklist popover.
- **Bulk Reconcile Checklist Popover:**
  - Lists eligible accounts grouped under **Cash & Credit** and (when enabled) **Tracking**, showing cleared transaction count, bank-match status, and time since last reconciliation.
  - Includes quick-select actions (**All**, **None**, **Defaults** when any account is excluded by default, **Bank Matched**), an inline **Tracking** toggle, per-account **Manual** / skip-by-default toggles (persisted per budget), and **Start Walkthrough (`N`)**.
- **Per-Account Default Selection:**
  - Toggle whether any active non-loan account is pre-selected in Bulk Reconcile from three places: the inline toggle / **Manual** pill in the checklist popover, the **Include in Bulk Reconcile** list in **Advanced Plan Settings**, or the **Include in Bulk Reconcile** switch inside YNAB's native **Edit Account** modal (saved when clicking **Save** or pressing `Enter`).
  - Excluded-by-default accounts (e.g., cash wallet) still show sidebar status dots and remain selectable manually for one-off walkthroughs.
- **Guided Sequential Walkthrough HUD:**
  - Automatically navigates through your selected accounts one at a time and opens YNAB's native **Reconcile** dialog for each account.
  - Anchors cleanly in the top-right corner as a two-row toolbar: flush underneath YNAB's native **Reconcile** popover when open, right-aligned underneath the **Reconcile** header button when hidden, and parked top-right during transitions and completion.
  - Supports single-click controls (**Prev**, **Skip**, **Reconcile** when paused, and **Stop**), followed by a completion summary when finished (`Escape` closes the checklist or dismisses completion).

![Sidebar Reconcile Indicators and Bulk Reconcile Checklist](docs/screenshots/bulk-reconcile.png)

### Settings Reference

Click the **gear icon** in the top toolbar to open **Advanced Plan Settings**:

| Setting | Options | Description |
| --- | --- | --- |
| **Ready to Assign Display** | `Display Both`, `Display Only Ready to Assign`, `Display Only Rollover RTA` | Choose which RTA summary cards appear at the top of each month column. |
| **Scheduled Transactions** | `On` / `Off` | Include upcoming and projected recurring scheduled transactions in category Activity. |
| **Projection Horizon** | `1 Month`, `2 Months`, `3 Months (Recommended)`, `6 Months`, `12 Months`, `Max Available` | Control how many future months recurring scheduled transactions are projected forward. |
| **Sidebar Reconcile Indicators** | `On` (default) / `Off` | Show green/amber dot for cleared, unreconciled accounts in YNAB's left sidebar. |
| **Bulk Reconcile Walkthrough** | `On` (default) / `Off` | Add the **All Accounts** count badge, **Reconcile All** button, checklist popover, and sequential walkthrough HUD. |
| **Include Tracking Accounts** | `On` / `Off` (default) | Show reconcile indicators and include tracking accounts in Bulk Reconcile. |
| **Include in Bulk Reconcile** | Per-account checkboxes | Choose which active accounts are pre-selected by default in Bulk Reconcile (persisted per budget; synced with the checklist and YNAB's **Edit Account** modal). |
| **Verbose Debug Logging** | `On` / `Off` (default) | Print detailed diagnostic logs to the browser DevTools console. |
| **Developer Diagnostics (Local Only)** | `On` / `Off` (default) | Opt-in local buffering of sanitized errors and performance metrics, with **Flush Now** (to `http://127.0.0.1:47321`), **Export JSON**, and **Clear** controls. |

### Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Enter` | Commit the current `Assigned` cell edit (evaluating any inline math expression). |
| `Tab` / `Shift + Tab` | Commit the current cell edit and move focus to the next / previous visible category in the same month. |
| `Escape` | Close the active modal/popover, or cancel the current cell edit and clear category selection. |
| `Ctrl/Cmd + Z` | Undo the last budget action. |
| `Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y` | Redo the last undone budget action. |

### Privacy & Security

- **100% Local Execution:** Advanced Plan for YNAB runs entirely inside your browser on `https://app.ynab.com/*`.
- **Zero External Servers or Cloud Telemetry:** Your budget data never leaves your device and is never sold or knowingly or unknowingly passed to any third party. Local state is cached in your browser's own `IndexedDB` (`Dexie.js`) and synchronized directly with YNAB's in-page Ember data store. Optional **Developer Diagnostics (Local Only)** are disabled by default and only flush sanitized runtime metrics/errors to your local loopback collector (`127.0.0.1`) or export to a local JSON file.
- **Full Privacy Policy & Deletion Controls:** See [`PRIVACY.md`](PRIVACY.md) for complete details on data handling, retention, and how to delete local data at any time.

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

### Core Subsystems

1. **Real DOM Mounting & CSS Scoping**
   - Mounted directly into YNAB's `.ynab-u.content` container without Shadow DOM isolation so native YNAB design tokens (`var(--ynab-*)`) cascade naturally, while Svelte scoped styles prevent outbound style leakage.
   - All numeric ledger cells, summary badges, and inspector amounts enforce `font-variant-numeric: tabular-nums`.

2. **Manifest V3 Context Bridge (`app/src/extension/`)**
   - [`page_script.ts`](app/src/extension/page_script.ts) and helpers in [`bridge/`](app/src/extension/bridge/) run in the page's main world to read YNAB's `EntityManager` / Server Object Collections (`SOC`) and execute transactional writes via `em.performAsSingleChangeSet(...)`.
   - All cross-world IPC strictly uses `window.postMessage` under `namespace: 'YNAB_EXT_DELTA_SYNC'` with `event.source === window` validation; `extension/background.js` validates `sender.id === chrome.runtime.id`.
   - Native batch writes advance `deviceKnowledge` immediately via `APPLY_NATIVE_BATCH_WRITE_SUCCESS` and omit un-recalculated `0ms` `mcbc` / `monthlyBudgetCalculations` snapshots from `native_write_ack` (preserving optimistic Rollover RTA until authoritative XHR deltas reconcile), while `scrapeServerObjectCollections` overlays live `collectionByEntityId` models onto `serverObjectCollection` snapshots so watchdogs never emit stale values.

3. **Unified Target & Auto-Assign Engine (`app/src/lib/services/targetAndAutoAssignEngine.ts`)**
   - Single source of truth (`computeUnifiedTargetStatus`) shared across grid cells (`computeCellTargetStatusEngine`), the category inspector (`computeInspectorTargetStatusEngine`), and 1-click Auto-Assign (`calculateAutoAssignEngine`).
   - Implements YNAB's exact **ceiling-cent division** (`Math.ceil(Math.round(amount * 100) / divisor) / 100`) for multi-month (`TBD`, date-based `NEED`, custom `3..14` cadences) and weekly (`cadence === 2`, UTC weekday counting) targets, eliminating penny-rounding underfunding discrepancies.
   - Supports all YNAB goal types (`TB`, `TBD`, `MF`, `NEED`), `goal_needs_whole_amount` ("Set aside another" vs "Refill up to"), `cadence === 0` one-time targets, cycle-start clamping to `goal_creation_month`, snoozed-month exclusions, and simulated scheduled transaction projections.
   - Supports note-backed `CAPPED_MF` capped monthly and weekly custom targets (`$X/mo` or `$X/week` up to `$Y`) and collective group targets (`computeGroupUnifiedTargetStatus` via shared `TargetEditorForm.svelte`), persisted atomically via `syncQueue.updateTargetAndNote`, `bulkUpdateTargetsAndNotes`, and `bulkUpdateNotesAndBudgets` in a single `EntityManager` ChangeSet with automatic backup/restore (`Saved Target:`) and lifecycle reconciliation (`app/src/lib/utils/groupCompanionLifecycle.ts`).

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
│   │   │   ├── utils.ts               # Currency, math expression, note/group voting, and date utilities
│   │   │   └── utils/                 # Horizon propagation, progress bar, and group lifecycle helpers
│   │   └── routes/                    # Multi-month spreadsheet grid & standalone dev harness
├── extension/                         # Compiled MV3 extension bundle (manifest.json, content.js, page_script.js)
├── scripts/
│   ├── bump-version.mjs               # Synchronized SemVer release bumper across all 3 manifests
│   ├── telemetry-collector.mjs        # Opt-in localhost (127.0.0.1) diagnostic event collector
│   ├── install-telemetry-autostart.mjs# Windows Startup launcher manager for the local collector
│   └── weekly-telemetry-report.mjs    # Weekly markdown diagnostic summary generator
└── AGENTS.md                          # Engineering standards & architectural invariants
```

---

## Development & Build Commands

Run commands from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`app/`) |
| `npm run test` | Run Vitest unit test suite (`app/`) |
| `npm run check` | Run `svelte-kit sync` and `svelte-check` type checking |
| `npm run format` | Format workspace files with Prettier |
| `npm run lint` | Check formatting and ESLint rules |
| `npm run build:ext` | Build production MV3 bundle into `extension/` and strip UTF-8 BOM |
| `npm run profile` | Run automated Playwright/Chrome performance timing benchmark |
| `npm run telemetry:collector` | Start the local loopback (`127.0.0.1`) telemetry collector |
| `npm run telemetry:status` | Check local telemetry collector health and startup autostart status |
| `npm run telemetry:weekly` | Generate a weekly summary from `.telemetry/events.jsonl` |
| `npm run version:status` | Verify version alignment across root, `app/`, and `extension/manifest.json` |
| `npm run bump:patch` | Bump `PATCH` version across all three manifests |
| `npm run bump:minor` | Bump `MINOR` version across all three manifests |
| `npm run bump:major` | Bump `MAJOR` version across all three manifests |

---

## Disclaimer & Trademarks

> We are not affiliated, associated, or in any way officially connected with YNAB or any of its subsidiaries or affiliates. The official YNAB website can be found at [https://www.ynab.com](https://www.ynab.com).
>
> The names YNAB and You Need A Budget, as well as related names, tradenames, marks, trademarks, emblems, and images are registered trademarks of YNAB.

YNAB does not provide support for this extension. If you encounter bugs or need help, please open an issue in [this repository](https://github.com/josh-gits-it/Advanced-Plan-for-YNAB/issues).
