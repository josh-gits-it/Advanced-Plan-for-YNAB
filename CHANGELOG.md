# Changelog

All notable changes to **Advanced Plan for YNAB** are documented in this file.

The format follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html), kept strictly synchronized across `package.json`, `app/package.json`, and `extension/manifest.json`.

---

## [1.3.1] - 2026-12-26

### Fixed
- **SOC Live-Entity Scraping & Dexie Pre-Read Performance**: Filtered live Ember `collectionByEntityId` records via `shouldIncludeSocItem` (with YNAB `DateWithoutTime` normalization) before calling `.toServerObject()`, computed live-aware transaction/subtransaction counts, enabled async yielded transaction scraping above 1,500 records (including watermarked budgets and `fetch_budget_soc_ready`), and replaced wide `[minDate..maxDate]` Dexie range scans on transaction chunks with batched primary-key `bulkGet` lookups (`page_script.ts`, `emberSync.svelte.ts`).
- **IndexedDB Cold-Boot Contention & Backfill Chunk Coalescing**: Deferred cold-boot `refreshAllFromDB()` while on native YNAB views until companion view activation (`bridgeBus` `ACTIVATED`), split first-paint budget grid reads from deferred 24-month transaction/subtransaction hydration, maintained incremental active-window transaction caches (`_activeWindowTxsById` / `_activeWindowSubtxsById`), coalesced intermediate `isBackfillChunk` notifications into a single final refresh, and enabled delta patching for small (`<= 50` row) `soc_reconcile` and `undo` writes (`budgetRepository.svelte.ts`, `emberSync.svelte.ts`).
- **Fresh Start Watermark Isolation, Auth Headers & Bridge Payload Validation**: Cleared sibling `BackfillWatermark` and knowledge keys from `chrome.storage.local` (not just `localStorage`), awaited sibling eviction across all non-delta ingests including `bootstrap` with `scheduled_transactions`/`scheduled_subtransactions` cleanup, unified `hasValidAuthHeaders()` in `handleFetchBudget`, normalized `URL` instances in `XMLHttpRequest.prototype.open`, and added strict runtime type/length validation on `APPLY_NATIVE_BATCH_WRITE_ERROR` and string mutator payloads (`emberSync.svelte.ts`, `page_script.ts`).
- **Group Remaining RTA Auto-Assign Math**: Added `computeGroupBudgetedRemainingRta` so group-budgeted categories with `currentlyAssigned <= 0` and negative RTA return `$0` instead of adding money and worsening negative RTA (`targetAndAutoAssignEngine.ts`, `+page.svelte`).
- **Lifecycle Teardown, Modal Observer Scoping & Edit Account Double-Persist**: Wired `stopReconcileDomSync`, `reconcileStore.destroy`, `telemetryService.destroy`, and boot `MutationObserver` cleanup into `cleanupExtensionLifecycle()`, short-circuited `modalObserver` on mutations inside `#ynab-advanced-plan-container`, deduplicated Edit Account `chrome.storage.sync` persistence, and disabled default-account checkboxes when `budgetId` is empty (`content.ts`, `telemetry.ts`, `reconcileDom.svelte.ts`, `reconcileStore.svelte.ts`, `SettingsModal.svelte`).
- **Accessibility, Portaled HUD Tokens & Shadow Token Parity**: Applied `use:dialogFocusTrap` to `SettingsModal`, `ActivityModal`, `ReadyToAssignBanner`, and the Auto-Assign / Month Note popovers, mirrored `--ynab-color-*` tokens onto `[data-ap-reconcile-hud="true"]` with native background fallback, scoped `role="status" aria-live="polite"` to the non-interactive HUD status text inside `role="region"`, and migrated remaining hardcoded `rgba(...)` shadow rules in `layout.css` to `--ynab-shadow-color` / `color-mix` (`SettingsModal.svelte`, `ActivityModal.svelte`, `ReadyToAssignBanner.svelte`, `ReconcileOverlayHost.svelte`, `+page.svelte`, `layout.css`).
- **Weekly Telemetry Report Delta Filter**: Fixed `scripts/weekly-telemetry-report.mjs` to filter `bridge.xhr_catalog_ms` percentiles using `spec.deltaOnly` instead of dead `spec.filter`.

---

## [1.3.0] - 2026-12-22

### Added
- **Per-Account Bulk Reconcile Defaults**: Added per-budget `reconcileExcludedAccountIds` persistence (`chrome.storage.sync` with `localStorage` fallback, live `onChanged` sync, and entity-ID/prototype-key sanitization) so accounts you reconcile manually (e.g., Cash) can be excluded from default batch selection while remaining visible in the sidebar and selectable on demand (`settingsService.svelte.ts`, `reconcileStore.svelte.ts`).
- **Three Places to Manage Default Accounts**: Added inline default toggles with persistent **Manual** pills and a **Defaults** quick-select link in the Bulk Reconcile checklist popover (`ReconcileOverlayHost.svelte`), a **Default Batch Accounts** list in **Advanced Plan Settings** (`SettingsModal.svelte`), and an **Include in Bulk Reconcile** toggle switch injected into YNAB's native **Edit Account** modal that respects **Save**/**Cancel** (`reconcileDom.svelte.ts`).
- **Remaining Ready to Assign & Rollover RTA Auto-Assign Buttons**: Added `computeRemainingRtaUpdates` (`targetAndAutoAssignEngine.ts`) and **Ready to Assign** / **Rollover RTA** Auto-Assign buttons across `CategoryInspectorPanel.svelte`, `GroupInspectorPanel.svelte`, and `BulkSelectionInspector.svelte`. Visibility automatically follows your `Ready to Assign Display` setting (`both` / `rta-only` / `rollover-only`), positive amounts assign (splitting evenly across group/bulk selections), and negative amounts deduct sequentially while clamping each category at `0` (`+page.svelte`).

### Fixed
- **Single-Click Walkthrough Controls (`Skip`, `Prev`, `Reconcile`, `X`)**: Portaled the active walkthrough HUD to `document.body` so YNAB's `.modal-overlay` stacking context cannot intercept clicks, bound direct button click listeners (`use:directClick`) so Svelte 5 event delegation is never blocked by propagation guards, froze HUD bounds during active pointer presses, and dismissed the native reconcile modal immediately on `Skip`/`Prev` (`ReconcileOverlayHost.svelte`, `reconcileStore.svelte.ts`).
- **Fresh-Login `Reconcile All` Button Hydration**: Added throttled, capped retry hydration (`shouldRetryEmptySummary` / `requestSummaryIfEmpty`, up to 10 retries per route) when initial `GET_RECONCILE_SUMMARY` runs before YNAB's Ember `budgetViewModel` finishes loading, reset retry state on `BUDGET_SWITCH_STARTING`, and added an `isMissingAllAccountsButton()` self-heal guard (`reconcileStore.svelte.ts`, `reconcileDom.svelte.ts`).
- **Edit Account Modal Injection Isolation**: Replaced rigid class/heading checks with DOM-agnostic dialog detection and scoped high-specificity pill toggle styles (using root-defined YNAB tokens) so YNAB's modal stylesheet cannot distort the toggle (`reconcileDom.svelte.ts`).

### Changed
- **Top-Right Two-Row Walkthrough HUD**: Unified the walkthrough toolbar into a balanced two-row card pinned in the top-right reconcile corner across every phase — flush underneath YNAB's native reconcile popover (matching exact subpixel `left`/`width`), right-aligned below the **Reconcile** header button when the popup is hidden, and parked top-right during start/navigation/completion with zero bottom-screen flash — featuring full-width **Prev** / **Reconcile** / **Skip** pill buttons (`ReconcileOverlayHost.svelte`).

---

## [1.2.1] - 2026-12-20

### Fixed
- **Security & Bridge Hardening**: Restricted bridge auth-header capture to same-origin `/api/` requests (`isSameOriginApiUrl`), stripped `x-castle-*` headers, unified `hasValidAuthHeaders`, removed raw category name interpolation from `create_category` errors (`page_script.ts`), exported `scrubBridgeText` with double-quoted string redaction (`bridgeLogger.ts`), and validated `createdCategories`/`failedItems` and `accountId`/`budgetId` at bridge boundaries (`emberSync.svelte.ts`, `reconcileStore.svelte.ts`).
- **Sync, Data Integrity & Lifecycle Cleanup**: Purged/zeroed deleted categories from `monthly_budgets` and `tombstonedCatIdsByBudget`, added `0ms` `native_write_ack` RTA/MCBC readback on category/group deletions, captured pre-write `previousBudgetedValues` for `autoTombstoneMoneyMovements`, attached `tryHookUndoRedo()` during Ember bootstrap readiness (`budgetRepository.svelte.ts`, `page_script.ts`), hardened Fresh Start sibling collision detection via `bulkGet` with deterministic watermark eviction, guarded `bulkDelete` on transaction/scheduled tables by `budget_id`, added per-budget `queueEpoch` + row-existence undo/redo race guards (`emberSync.svelte.ts`, `syncQueue.svelte.ts`), and cleaned up `navPollInterval` and event listeners on extension context invalidation and `BudgetRepository.destroy()` (`content.ts`).
- **Target Math, Inspector Breakdowns & Filters**: Reconciled inspector balance/rollover breakdowns, suppressed overlapping Auto-Assign group targets, and fixed uncategorized filter handling (`CategoryInspectorPanel.svelte`, `GroupInspectorPanel.svelte`, `MoveMoneyModal.svelte`, `targetAndAutoAssignEngine.ts`, `+page.svelte`).
- **UI/UX, Accessibility & Token Parity**: Added reusable `dialogFocusTrap` action for modal focus trapping and focus restoration (`dialogFocusTrap.ts`, `AddCategoryModal.svelte`, `EditCategoryModal.svelte`, `MoveMoneyModal.svelte`, `RecentMovesModal.svelte`), added roving tablists, ARIA states, `tabular-nums`, and native YNAB design token parity across toolbar, cell, inspector, and reconcile overlay components (`BudgetCell.svelte`, `BudgetHeaderToolbar.svelte`, `CategoryInspectorPanel.svelte`, `ReconcileOverlayHost.svelte`, `+page.svelte`, `layout.css`).

### Changed
- **Sync & Refresh Performance**: Scoped `budgetRepository.refreshAllFromDB()` subtransaction reads to split-candidate `transaction_id`s, tracked `txLockWaitMs` separately from `idbReadMs`, extended `applyCommittedDelta` for `txsDeleted`/`subTxsPut`, batched `syncQueue` `monthly_budgets` reads via `[budget_id+month]` with in-memory queue collapsing and indexed `budget_id` scans (`syncQueue.svelte.ts`, `emberSync.svelte.ts`), chunked cold-start transaction scrapes (`1,500` records/tick), tagged non-backfill SOC reconciles (`perf.soc_reconcile_ms`), deferred `>64KB` XHR `JSON.parse` (`page_script.ts`), and printed `effectiveStat` in `scripts/weekly-telemetry-report.mjs`.
- **Code Quality & Maintainability**: Added bounded memoization with mutation isolation to `parseCategoryNote`, removed currency cache overwrite (`utils.ts`), fixed inline calculator race (`BudgetCell.svelte`, `+page.svelte`), and extracted DEV-only simulated transaction mocks into `app/src/lib/dev/simulatedTransactions.ts`.

---

## [1.2.0] - 2026-12-14

### Added
- **Capped Monthly & Weekly Custom Targets**: Added note-backed `CAPPED_MF` custom targets (`$X/month` or `$X/week` up to a `$Y` balance cap) with native YNAB target clearing to avoid false mobile underfunded alerts, start-of-month rollover capping (mid-month spending keeps the current month green and resumes the following month), custom-month snoozing, Auto-Assign (`Underfunded` / `Reduce Overfunding`), atomic single-ChangeSet saves/deletes (`syncQueue.updateTargetAndNote`), automatic native-target-wins note cleanup, and proportional progress bar segments (`GoalProgressBar.svelte`, `goalProgressBar.ts`, `CategoryInspectorPanel.svelte`, `targetAndAutoAssignEngine.ts`, `utils.ts`).
- **Privacy Policy (`PRIVACY.md`)**: Added standalone privacy policy documenting local-only data handling, retention, deletion controls, and an explicit third-party non-sharing guarantee.
- **YNAB Disclaimers & Policy Links**: Added YNAB non-affiliation and trademark disclaimers across `README.md`, `extension/manifest.json`, `extension/popup.html`, and `SettingsModal.svelte`, along with direct links to `PRIVACY.md` in Settings and the extension popup.

### Fixed
- **IndexedDB Subtransactions Stall & Scoped Settings Refresh**: Switched `budgetRepository.refreshAllFromDB()` to read `db.subtransactions` concurrently via `where('budget_id').equals(activeBudgetId)` inside the primary `Promise.all` (eliminating the dependent `anyOf` stall) and added scoped `refreshAllFromDB({ scheduled: true })` so `SettingsModal.svelte` horizon changes skip full budget/transaction reloads.
- **SOC Backfill Watermark, Chunk Sequencing, Undo/Redo & Reconcile Streaming**: Relaxed SOC backfill watermark verification to tolerate delta growth (`>= serverKnowledge`), sequenced yielded cold-start transaction scrapes via `hasTrailingBackfillBatch`/`onDrained` so historical MCB chunks keep `syncType: 'backfill'` and never race `backfillWatermarkMeta` persistence, scoped XHR delta `monthlyBudgets` reads, trimmed `syncQueue` write lock duration (`updateQueueLength()` outside `'rw'` tx), added scoped Undo/Redo transaction/subtransaction/scheduled diffs (`buildScopedEmberAckPayload`), and streamed `reconcileSummary` candidates without allocating a 20k-entry `Map`.
- **Fresh Start Collision Guard, Tombstone Persistence & Telemetry Target**: Added a non-breaking `1.x` Fresh Start sibling-budget collision guard with full `skipWatermark` rehydration on `mcbc`-only deltas (`emberSync.svelte.ts`), persisted `tombstonedCatIdsByBudget` across reloads for clean `checkBudgetInvariants` reconciliation, and scoped the weekly telemetry report's `bridge.xhr_catalog_ms` budget target to delta syncs (`scripts/weekly-telemetry-report.mjs`).
- **Security & Bridge Hardening**: Added dedicated `warn`/`error` telemetry rate-limit buckets (`25` bridge / `60` content per 10s) with a 256-entry FIFO dedupe cap (`telemetry.ts`), escaped hyphen runs (`---`) and anchored `END_MARKER` to whole lines in `Group Note` parsing (`utils.ts`), and enabled continuous auth-header token rotation plus `x-csrf*` header capture across XHR/fetch (`page_script.ts`).
- **UI/UX, Theme Tokens & Accessibility**: Added initial dialog focus, guarded focus restore, and immediate `Escape` handling (`ActivityModal.svelte`, `SettingsModal.svelte`, `ReadyToAssignBanner.svelte`), fixed non-modal `BudgetHeaderToolbar.svelte` popover ARIA, mirrored canonical `--ynab-*` tokens onto `#ynab-ap-reconcile-overlay` while removing remaining hardcoded `white`/HEX fallbacks (`layout.css`, `ReconcileOverlayHost.svelte`, inspector/overlay components), matched snoozed target ring `positive` parity and replaced dead `#` anchor links with semantic `<button>` / accessible tooltip markup (`CategoryInspectorPanel.svelte`), removed the incomplete Group Target `TBD` option while normalizing legacy `TBD` to `TB` (`GroupInspectorPanel.svelte`), and initialized `pickerYear` dynamically (`+page.svelte`).

### Changed & Removed
- **Least-Privilege Permissions**: Removed unused `https://api.ynab.com/*` host permission from `extension/manifest.json`.
- **Branding Cleanup**: Removed unused top-level `branding/` mockup directory.

---

## [1.1.0] - 2026-12-07

### Added
- **Account Reconciliation & Bulk Reconcile Walkthrough**:
  - Added green (`Bank matches`) and amber (`Review / Unlinked`) **Sidebar Reconcile Indicators** for accounts with cleared, unreconciled transactions (`reconcileDom.svelte.ts`, `reconcileSummary.ts`).
  - Added an **All Accounts** sidebar count badge and header **Reconcile All** button opening a grouped **Bulk Reconcile** checklist popover (`All`, `None`, `Bank Matched`, inline **Tracking** toggle) and a guided sequential walkthrough HUD (`ReconcileOverlayHost.svelte`, `reconcileStore.svelte.ts`) that steps through YNAB's native Reconcile dialog per account.
  - Added **Account Reconciliation** toggles in Settings (**Sidebar Reconcile Indicators**, **Bulk Reconcile Walkthrough**, **Include Tracking Accounts**).
- **Non-Blocking Extension Update Refresh Banner**: Guarded `chrome.storage.local` access and bridge message handling on `Extension context invalidated` / missing `chrome.runtime.id` so Chrome extension updates no longer mis-trigger the *"Budget Data Unavailable"* overlay, and instead display a dismissible YNAB-styled **Refresh Now** banner at the top of Advanced Plan.
- **Opt-In Local Diagnostics & Telemetry**: Added sanitized local-only telemetry buffering, structured `logger.ts`/`bridgeLogger.ts` adapters, `ynabContractValidator.ts` (YNAB schema v46 including `be_onboarding_events`, `be_onboarding_targets`, `be_expected_income`, and `be_monthly_account_calculations`) & `ynabInvariantMonitor.ts` runtime checks, `background.js`/`popup.html` controls, Settings actions (**Verbose Debug Logging**, **Developer Diagnostics (Local Only)**, **Flush Now**, **Export JSON**, **Clear**), deeper XHR/fetch catalog timing & parse metrics (`bridge.xhr_catalog_ms`, `bridge.xhr_parse_ms`), Ember/SOC scrape & IPC timing (`bridge.soc_scrape_ms`, `bridge.ember_scrape_ms`), native changeset write, delta-patch, & Undo/Redo timings (`bridge.native_write_ms`, `perf.delta_patch_ms`, `bridge.undo_redo_ms`), sub-phase breakdown timings (`queueWaitMs`, `preTxMs`, `txWaitMs`, `txMs`, `idbMs`), sync race-shield counters (`sync.shield_*`), local collector scripts (`scripts/telemetry-collector.mjs` preserving opaque/UUID `sessionId` & `id`), and expanded weekly digest breakdowns (`scripts/weekly-telemetry-report.mjs` with `--version <semver|latest>`, **Health by Extension Version**, and sub-phase percentile tables).

### Fixed
- **Default YNAB Template Category Groups Dropped**: Replaced the broad `group.internal_name` skip in `emberSync.svelte.ts` with an explicit system-group blocklist (`MasterCategory/__Internal__`, `MasterCategory/__Hidden__`, `MasterCategory/__DebtPayment__`) so modern YNAB default template groups (`__Bills__`, `__Needs__`, `__Wants__`) ingest properly, while excluding system/hidden category IDs from `invariant.orphan_category_budgets` without dropping their `monthly_budgets` rows.
- **Credit Card Spending Missing from Category Activity**: Computed `activity = roundToCent((cash_outflows ?? 0) + (credit_outflows ?? 0))` in `emberSync.svelte.ts` when live YNAB `mcbc` records omit an `activity` field, ensuring credit card spending displays accurately in the Activity column.
- **Category Creation Bridge Fallback (`create_category`)**: Added `categoriesViewModel.getSubCategoryForCreation` + `subCategoriesCollection.addItem` creation path in `page_script.ts` (and matching capability probe in `ynabContractValidator.ts`) for YNAB builds that removed `budgetService.createCategory`.
- **Undo/Redo Navigation Bounce & Nav Reset**: Suppressed YNAB's `transitionMapManager.transitionTo` route transitions when Undo/Redo runs while Advanced Plan is active (with `routeDidChange` / `invoke` native-hide defense-in-depth and `0ms` scoped Undo/Redo Ember readback), preventing Undo/Redo from resetting the sidebar nav or bouncing back to the native YNAB UI.
- **Telemetry Burst Starvation & Long-Task Flooding**: Exempted `warn` and `error` events from the 10-second burst cap and rate-limited `perf.long_task_ms` to at most 5 events per 10 seconds in `telemetry.ts`; fixed `bucketCount` single-value range labels when `lower === upper`.
- **Minus Key Calculator Trigger**: Fixed `handleCellKeyDown` in `+page.svelte` so pressing `-` when an existing assignment value is highlighted triggers inline calculator mode rather than replacing the value.
- **Target Snooze Crash**: Replaced blind `toggleGoalSnooze()` / raw `goal_snoozed_at` ISO string writes in `page_script.ts` with live runtime timestamp probing, `setGoalSnoozedAt` / `set('goalSnoozedAt', ...)` application, and `toServerObject()` validation + rollback.
- **RTA Bouncing & Double-Write Sync Races**: Serialized concurrent `ingestCatalogData` calls (FIFO queue), rejected stale out-of-order `deviceKnowledge` deltas, kept `recentlyEditedBudgets` shields alive across `native_write_ack`, prevented older completed batches from overwriting newer edit shields (`recordRecentEditIfNotStale`), protected `monthly_metadata` RTA during partial non-ack deltas, and propagated cash-overspending (`over_spent`) deltas to subsequent months' RTA in `budgetRepository` and `syncQueue`.
- **Rollover RTA Bounce on Edits & Undo/Redo**: Advanced `deviceKnowledge` immediately on `APPLY_NATIVE_BATCH_WRITE_SUCCESS`, omitted stale Ember calculation snapshots (`mcbcs` / `monthlyBudgetCalculations`) from `native_write_ack` and scoped `undo`/`redo` payloads while propagating category balance, overspending, and Rollover RTA updates locally across `m >= editedMonth`, preserved optimistic financial metadata during in-flight edits, and hardened `CONFIRM_LOCAL_SYNC` echo matching so authoritative XHR calculation deltas are never dropped.
- **Synthetic Horizon Creep & Legacy Ghost Future Rows**: Stopped `refreshAllFromDB` from re-cloning or extending synthetic future rollover rows when budgets are unchanged, and added automatic self-healing detection and Dexie cleanup for legacy zeroed ghost future rows (`isGhostSyntheticBudgetRow`) beyond `maxMetaMonth`.
- **Cold-Load Orphan Warnings & `be_transaction_images` Contract**: Persisted excluded system/hidden category IDs per budget across reloads and skipped premature cold-load `invariant.orphan_category_budgets` warnings until system exclusions hydrate; added `be_transaction_images` to `KNOWN_BE_COLLECTIONS` in `ynabContractValidator.ts`.
- **Overlay & Banner Button Contrast**: Added unlayered scoped button padding, border-radius, and accent/text rules to `.ap-overlay-retry-btn` (`BudgetStatusOverlays.svelte`) and `.ap-ext-update-refresh-btn` / `.ap-ext-update-dismiss-btn` (`+page.svelte`) to prevent YNAB's global `button` reset from stripping styles.
- **Security, Multi-Budget Isolation & Svelte 5 Refactors**: Escaped dynamic `CSS.escape` selectors, locked `activeBudgetId` across switches, deduplicated `bridgeBus` subscriptions, clamped negative future assignments in RTA math, and migrated tween animations cleanly to Svelte 5 `Tween`.
- **Tombstoned/Excluded Category Orphans & `budgetedTotals` Parity**: Tracked `cat.is_tombstone` unconditionally across full and delta syncs, filtered and purged excluded/tombstoned category rows from `db.monthly_budgets`, flagged chunked SOC Phase 1 payloads with `isCategorySnapshot: true` so orphan pruning executes on large budgets, and reconciled untracked non-internal category budgeted totals against `monthly_metadata.budgeted` (`emberSync.svelte.ts`, `budgetRepository.svelte.ts`, `ynabInvariantMonitor.ts`, `page_script.ts`).
- **Snooze Rollover Zeroing & Historical Edit Reverts**: Seeded missing snoozed month rows from the latest prior materialized `[category_id+month]` rollover balance across multi-month gaps (`syncQueue.svelte.ts`, `budgetRepository.svelte.ts`), and updated `_historicalBudgetsCache` and historical totals on optimistic edits/snoozes so edits to months older than `activeCutoff` no longer revert on refresh.
- **Fresh Start Scoping, Startup Bridge Race & Rapid Native Undos**: Added `budget_id` guards to all 10 direct `.get(...)` mutations in `syncQueue.svelte.ts`, gated `startSyncWorker()` native batch dispatch behind a `PING_BRIDGE` → `PAGE_SCRIPT_READY` readiness handshake with bounded soft boot retries on `EntityManager not found`, and accumulated rapid consecutive native undo movement IDs and step deltas in a 30s-TTL `Set` (`page_script.ts`) so coalesced XHRs cleanly tombstone Recent Moves.
- **Bulk Reconcile Walkthrough, Accessibility & Theme Parity**: Fixed clicking **Prev** onto an already-reconciled account to enter paused review mode without auto-advancing or re-opening native Reconcile (`reconcileStore.svelte.ts`), fixed `Escape` handling and initial dialog focus inside `.ap-rec-popover` (`ReconcileOverlayHost.svelte`), and replaced remaining hardcoded `#ffffff` / `rgba(...)` literals in Reconcile styles with YNAB CSS tokens and `color-mix(...)`.
- **RTA Scheduled Inflow Drill-Down & Group Auto-Assign Math**: Propagated `upcoming_instances` onto split scheduled inflows (`budgetRepository.svelte.ts`) and shared `isEligibleScheduledInflow()` between RTA totals and the inflow drill-down modal (`+page.svelte`); capped group `reduce_overfunding` by positive available balances, removed unreachable branches in `runGroupAutoAssign`, and removed unguarded `150ms` sleeps in `GroupInspectorPanel.svelte`.
- **Bridge UUID Validation, Redacted Verbose Logs & Local Collector Hardening**: Enforced `STRICT_UUID_RE` across `INITIAL_USER_DATA` / `BUDGET_DATA_RESPONSE` budget ID entrypoints (`emberSync.svelte.ts`, `+page.svelte`), redacted raw movement/member console dumps in `getRecentMoves` (`page_script.ts`), and hardened `scripts/telemetry-collector.mjs` with `Host` validation, `chrome-extension://` `Origin` checks, `application/json` `Content-Type` enforcement, and removal of local path/`pid` from `/health`.

### Changed
- **Large-Budget Load & Sync Performance Overhaul**:
  - Eliminated initial load hydration storms in `page_script.ts` via mutually-exclusive backfill payload caching, active-window (`±12` months) prioritized SOC dispatch with async 3,000-row chunking, watchdog cancellation once backfill SOC completes, deduplicated `FETCH_BUDGET` triggers, `0ms` scoped Undo/Redo readback, and strict `CONFIRM_LOCAL_SYNC` XHR echo suppression (`0` IDB reads/writes).
  - Upgraded Dexie schema (`db.ts`) to `version(8)` with relaxed durability (`chromeTransactionDurability: 'relaxed'`) and pruned redundant single-column indexes across `monthly_budgets`, `monthly_metadata`, `transactions`, `subtransactions`, and scheduled tables, migrating all callers (`syncQueue.svelte.ts`, `emberSync.svelte.ts`, `budgetRepository.svelte.ts`) to compound ranges and `bulkGet`.
  - Added sub-millisecond in-memory `applyCommittedDelta` patching for clean deltas (`budgetRepository.svelte.ts`), gated `refreshAllFromDB()` reads in a single `'r'` transaction, cached historical budgets and totals `< activeCutoff`, batched `emberSync` pre-tx `'r'` and `'rw'` reads/writes with `Promise.all`, skipped unchanged group/category writes, normalized `mcbc` `0`/`null` values, and scoped `persistBudgetUpdatesToDexie` rollover reads & `maxMaterialized` caps.
  - Converted `budgetRepository` reactive collections to Svelte 5 `$state.raw` with O(1) lookup maps (`_budgetIdxByKey`, `_metaIdxByMonth`) and clone-on-write optimistic updates for fast delta patching without deep proxy overhead.
  - Added warm-reload backfill watermark verification (`BackfillWatermark`) to skip unchanged historical SOC chunks, bounded `ember_soc_reconcile` transaction scans via `[budget_id+date]` ranges with batched `bulkGet` subtransaction lookups, and removed `sync_queue` `'rw'` lock contention on non-undo ingests with pre-transaction no-op short-circuiting.
  - Memoized `cellTargetStatusMap` while skipping collapsed category groups, narrowed the `loadedMonths` window (`Math.min(11, viewMonthsCount + 4)`), replaced per-cell `width` prop fanout on `GoalProgressBar` with `--ap-month-width`, shortened scroll/inspector animations (`220–300ms`), and deduplicated sidebar deactivation listeners with a `WeakSet`.
  - Exposed incremental `monthlyBudgetsByKey`, `categoryBudgetRevs`, and `fullRefreshRev` views on `budgetRepository` paired with an O(1) `OverlayBudgetMap` and per-category memoization in `cellTargetStatusMap` (`+page.svelte`), eliminating per-edit 20k-entry `Map` rebuilds and untouched-category 180-month target scans.
  - Filtered historical MCBs *before* SOC serialization when `wmSkipHistMcbs` is active, skipped redundant regex key rewriting on `toServerObject()` outputs while preserving date normalization (`emberOwnerAndStore.ts`), paced historical SOC chunks (`120ms`), routed `triggerBackfill()` through `dispatchSocPayload`, scoped `db.subtransactions` queries to active/uncategorized parent `transaction_id`s, and batched `reconcileDom.svelte.ts` layout reads/writes with O(1) target-drift gating (`hasReconcileDomTargetsChanged()`).
  - Hoisted completed-checkmark SVG `<clipPath id="ap-goal-check-clip">` once inside `.ynab-advanced-plan-root`, replaced per-cell in-progress `<clipPath>` nodes with direct pie-sector `<path>` elements, pruned unused UI/store props, and lazy-imported dev-only mock generators behind `import.meta.env.DEV` so they tree-shake out of `extension/content.js`.

---

## [1.0.6] - 2026-11-26

### Fixed & Changed
- **Round 3 Hardening & UI Polish**: Hardened multi-budget isolation, undo/redo queue tombstones, auth header capture races, currency/locale formatting, modal accessibility/Escape handling, and inline category delete confirmation.
- **Design System & Extension Poll Hygiene**: Completed full migration to native YNAB CSS variables (`var(--ynab-*)`), added brand mark/icon assets, guarded hidden-tab `invoke()` polling, and stripped debug `console` logs from production builds.
- **Unit Test Suite**: Added comprehensive Vitest coverage for rounding, target cadence math, auto-assign distributions, and utility helpers.

---

## [1.0.5] - 2026-11-14

### Fixed
- **Target Ceiling & Cycle Reset**: Preserved overall target ceilings during target edits and added support for resetting a category target's cycle start month.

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
