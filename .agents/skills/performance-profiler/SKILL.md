---
name: performance-profiler
description: >-
  Use this skill when analyzing, measuring, and optimizing runtime performance, memory usage,
  Dexie database query bottlenecks, bridge IPC latency, or DOM rendering lag in Chrome.
---

# Performance Profiler & Chrome Timing Runbook

This skill provides an end-to-end framework combining **direct Chrome measurement via Playwright** with **automated diagnostic analysis and targeted code refactoring**.

---

## 1. Automated Chrome Profiling Workflow

To capture live browser timings, Long Tasks (>50ms blocks), and injection latency:

### Step 1: Run the Measurement Script
Execute the bundled profiling script from the workspace root:
```powershell
npm run profile
```
*(Or directly: `node .agents/skills/performance-profiler/scripts/measure-timings.mjs`)*

### Step 2: Key Metrics Captured
* **DOM & Mount Latency:** Confirms presence of `#advanced-plan-root` and calculates total injection overhead.
* **Long Tasks (PerformanceObserver):** Flags any JavaScript thread block exceeding 50ms that could freeze YNAB UI interactions.
* **Context Bridge Messages:** Captures `window.postMessage` frequency and timestamp delays.
* **Trace Artifacts:** Output is automatically saved to `.agents/skills/performance-profiler/results/latest-profile.json`.

---

## 2. Action Protocol: What to Do With Findings

When the profiling run finishes, the agent MUST execute the following 4-step remediation loop:

### Step 1: Evaluate Against Performance Thresholds
Compare metrics in `latest-profile.json` against budget targets:
* **Long Tasks (>50ms):** Budget = 0 critical tasks during steady-state. Any block >100ms is a P0 UI freeze.
* **Mount / Injection Time:** Target = `< 150ms` from `domContentLoaded`.
* **Bridge IPC Messages:** Target = `< 3` messages during initial sync; zero redundant broadcasts.

### Step 2: Root-Cause Diagnosis
Map offending metrics back to specific source code:
* **Long Task during mount?** -> Inspect large JSON parsing or full-table IndexedDB queries in `sync.ts` / `db.ts`.
* **UI frame drops during budget assignment?** -> Inspect unkeyed `{#each}` loops or oversized `$derived` runes in Svelte components.
* **Excessive bridge messages?** -> Check debouncing logic in `page_script.js`.

### Step 3: Present Structured Findings
Synthesize findings for the user using this format:
| Metric | Measured | Target | Root Cause | Proposed Code Fix |
| :--- | :--- | :--- | :--- | :--- |
| **Long Task** | `124ms` | `< 50ms` | Full table scan in `loadCategories()` | Add compound index `[category_id+month]` |

### Step 4: Implement & Verify Optimization
1. Propose and apply the targeted code refactor.
2. Re-run `npm run profile`.
3. Compare before-and-after timing deltas to verify measurable improvement.

---

## 3. Optimization Playbook by Bottleneck Area

### A. Dexie IndexedDB Optimizations
1. **Avoid Full Table Scans:** Use compound index queries (`db.monthly_budgets.where('[category_id+month]').equals([id, month])`) instead of reading whole tables into memory.
2. **Batch Writes:** Always wrap multiple record insertions in a transaction:
   ```typescript
   await db.transaction('rw', [db.monthly_budgets, db.categories], async () => {
     await db.monthly_budgets.bulkPut(budgetRecords);
   });
   ```
3. **Selective Hydration:** Only subscribe to the active month's calculations; unsubscribe from previous months on route transitions.

### B. Bridge Serialization & Debouncing
1. **Delta Throttling:** When rapid budget assignment changes occur, debounce `window.postMessage` events in `page_script.js` by 50–100ms.
2. **Payload Slicing:** Avoid sending full category tree duplicates when only a single assignment value changed.

### C. Svelte 5 Fine-Grained Reactivity
1. **Keyed `#each` Loops:** Always key list items by unique IDs (e.g. `{#each categories as category (category.category_id)}`) to avoid thrashing the DOM.
2. **Granular `$derived` Stores:** Derive small, focused reactive values rather than computing massive monolithic objects in a single rune.
3. **Observer Teardown:** Ensure any `ResizeObserver`, `MutationObserver`, or interval created in `$effect` properly returns an unbind/teardown function.
