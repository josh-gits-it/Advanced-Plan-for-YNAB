---
name: deep-troubleshooter
description: >-
  Use this skill when diagnosing bugs, failed state updates, YNAB store bridge desyncs,
  Dexie transaction errors, or UI reactivity anomalies.
---

# Deep Troubleshooter & Root-Cause Diagnosis Runbook

This skill provides a systematic diagnosis protocol to identify and resolve bugs across the multi-tier extension architecture.

## 1. Diagnostic Decision Tree

Follow this order of investigation to isolate the root cause:

```
                  [ Bug Reported ]
                         │
        Is the data missing or wrong in the UI?
             ├── YES ──► Check Step 1: Dexie DB State
             └── NO  ──► Check Step 4: Component Reactivity
                         │
        Is the data missing from Dexie?
             ├── YES ──► Check Step 2: Context Bridge & postMessage
             └── NO  ──► Check Step 3: Svelte 5 Stores & Runes
                         │
        Is the data missing from postMessage?
             └── YES ──► Check Step 0: YNAB Ember Store in page_script.js
```

---

## 2. Systematic Investigation Steps

### Step 0: YNAB Ember Store Extraction (`page_script.js`)
* In the browser devtools console on `app.ynab.com`:
  ```javascript
  const store = window.require('ynab-app/services/ynab-store-service').default;
  console.log('Categories:', store.getEntityManager().getAllSubcategories());
  ```
* Check if YNAB changed internal property names or milliunit conventions (`amount / 1000`).

### Step 1: Context Bridge & IPC Verification
* In console, listen for bridge messages:
  ```javascript
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'YNAB_EXT_DELTA_SYNC') console.log('Bridge Msg:', e.data);
  });
  ```
* Verify `event.source === window` is passing and payloads are not blocked by CSP.

### Step 2: Dexie Database State Inspection
* Inspect Dexie IndexedDB via DevTools `Application -> IndexedDB -> AdvancedPlanDB`.
* Verify table compound indexes (e.g. `[category_id+month]`) match query keys.

### Step 3: Svelte 5 Reactivity Audit
* Ensure `$state` and `$derived` are used rather than Svelte 3/4 `let` and `$:`.
* If a derived value isn't updating, check if the underlying property access is properly tracked in a rune closure.

### Step 4: DOM Injection & Lifecycle
* Verify container `#advanced-plan-root` exists inside `.ynab-u.content`.
* Check for race conditions during YNAB client-side route transitions (`/budget/202608` -> `/accounts/...`).
