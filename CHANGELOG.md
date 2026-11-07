# Changelog

All notable changes to **Advanced Plan for YNAB** are documented in this file.

The format follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html), kept strictly synchronized across `package.json`, `app/package.json`, and `extension/manifest.json`.

---

## [1.0.4] - 2026-11-07

### Fixed
- **Sidebar Navigation Keyboard & Screen Reader Accessibility**: Added `href="#advanced"`, `aria-label="Advanced Plan"`, and dynamic `aria-current="page"` state management to the injected YNAB sidebar navigation link in `content.ts`, enabling standard `Tab` focus and `Enter` keyboard activation.
- **Recent Moves Modal `Escape` Key Handling**: Added `showRecentMovesModal` to the global `Escape` key handler in `+page.svelte` so pressing `Escape` closes the Recent Moves modal rather than clearing the underlying category selection.

### Changed
- **Documentation & Settings Modal**: Expanded `README.md` with a comprehensive User Guide & Documentation section, updated the Settings modal Help & Documentation link to jump directly to the user guide, removed the external tip link from `SettingsModal.svelte`, removed unused `fallbackReloadTimeout` state in `content.ts`, and added a pre-commit PII/secret guard (`.githooks/pre-commit`).

---

## [1.0.3] - 2026-11-04

### Fixed
- **Current-Month Target Penny-Rounding & Ceiling Division**: Replaced half-to-even division rounding (`Math.round`) with YNAB-exact ceiling-cent division (`Math.ceil(Math.round(amount * 100) / divisor) / 100`) and UTC-safe weekday counting (`countWeekdayOccurrencesInMonth`) in `targetAndAutoAssignEngine.ts`, resolving `$0.01` underfunding discrepancies on multi-month and weekly targets.
- **Unified Target Calculation Engine**: Consolidated divergent cell, inspector, and Auto-Assign target calculations into a single `computeUnifiedTargetStatus` engine supporting all YNAB cadences (`0..14`), one-time `NEED` targets (`cadence === 0`), cycle-start clamping to `goal_creation_month`, `perPeriodTarget` vs `effectiveTarget` separation, floored completion percentages (`< 100%` whenever `underfunded > 0`), snoozed-month exclusions in `'underfunded'` Auto-Assign, and `_scheduledAdjusted` simulated balance handling.
- **Optimistic `goal_under_funded` Accuracy**: Fixed optimistic target adjustments on budget edits (`adjustOptimisticGoalUnderFunded`) so monthly underfunded amounts adjust against `oldBudgeted + oldGoalUnderFunded` rather than total multi-month `goal_target`, and reset cached `0` values to `null` when unassigning funds.
- **Delta Sync Dropping Category & Target Updates**: Fixed `emberSync.ingestCatalogData` dropping `be_subcategories` updates during delta syncs when `be_master_categories` was empty by hydrating `validGroupIdSet` from `db.category_groups` and handling tombstoned groups/categories.
- **Delayed or Reverted Budget Assignment Changes**:
  - Propagated rollover-clamped (`Math.max(0, prevBalance)`) category balances, overspending totals, and `Ready to Assign` (`available_to_budget` / `to_be_budgeted`) across all months `m >= editedMonth` in `0ms` in both `budgetRepository` and `syncQueue`.
  - Added `0ms` in-memory optimistic updates for `updateTarget`, `updateNote`, and `updateMonthNote`, and cleared stale cached `mcbc` goal fields across all months when editing or clearing a category target.
  - Updated `budgetRepository.refreshAllFromDB()` to overlay active `sync_queue` mutations and recent edits so mid-flight IndexedDB reads never flash pre-edit values.
  - Protected `category_groups`, `categories`, `monthly_budgets`, and `monthly_metadata` in `emberSync` against stale XHR/SOC overwrites while writes are pending or syncing.
  - Overlayed live `collectionByEntityId` models onto `serverObjectCollection` snapshots in `page_script.ts` (`scrapeServerObjectCollections`) so periodic SOC watchdogs never emit stale pre-edit values.
  - Added resilient historical SOC hydration and future-month materialization (`resolveMcbForWrite`), per-item batch error isolation, boolean `goalNeedsWholeAmount` target writes, and `<10ms` post-write `native_write_ack` authoritative readbacks in `page_script.ts`.
- **Cell Editing & Move Money Precision**: Fixed clearing a cell (`"" -> $0.00`) on blur, `Escape` cancel handling without false blur commits, safe `activeEditingCell` blur guards, and cent-rounded Move Money transfers.
- **Target Progress Bars & Inspector Breakdown**: Aligned `GoalProgressBar.svelte` and `CategoryInspectorPanel.svelte` across all four YNAB target archetypes (`TB`/`TBD`, date-based `NEED`, refill `NEED`, set-aside `MF`/`NEED`), guarded Available-pill rings when no target applies, and fixed the snoozed `Zz` icon SVG path.
- **Extension Runtime Security**: Added `sender.id === chrome.runtime.id` validation to `extension/background.js`.

### Changed
- **UI & Bridge Modularization**: Extracted `targetAndAutoAssignEngine.ts`, `BudgetHeaderToolbar.svelte`, `BudgetStatusOverlays.svelte`, `BulkSelectionInspector.svelte`, `CategoryInspectorPanel.svelte`, `GroupInspectorPanel.svelte`, and `app/src/extension/bridge/*` helpers from `+page.svelte` and `page_script.ts`, and aligned `InspectorCard.svelte` and `SettingsModal.svelte` strictly to YNAB native CSS variables (`var(--ynab-*)`).

---

## [1.0.2] - 2026-10-17

### Fixed
- Prioritized authoritative scheduled transaction dates and live Ember properties during scheduled activity synchronization.
- Completed Phase 2 audit polish, Toolkit for YNAB coexistence, target creation month handling, and scheduled transaction sync.
- Resolved P0/P1/P2 security, Dexie v7 compound indexing, IPC origin validation, and Undo-gated money movement tombstoning issues.
