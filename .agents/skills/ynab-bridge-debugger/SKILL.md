---
name: ynab-bridge-debugger
description: >-
  Use this skill when investigating, debugging, or extending the data synchronization bridge
  between YNAB's Ember store service, page_script.js, content.js, and the Dexie IndexedDB.
---

# YNAB Context Bridge & Data Sync Debugger

This skill provides step-by-step instructions for troubleshooting and modifying the data pipeline that extracts budget and transaction data from YNAB and synchronizes changes back.

## 1. Architecture Overview

```
[ YNAB App (Ember Store) ]
          │  window.require('ynab-app/services/ynab-store-service')
          ▼
[ extension/page_script.js ] (Injected into Main Page Context)
          │  window.postMessage({ type: 'YNAB_EXT_DELTA_SYNC', ... }, '*')
          ▼
[ extension/content.js ] (Isolated Content Script Context)
          │  CustomEvent / direct import
          ▼
[ app/src/lib/services/sync.ts & Dexie (AdvancedPlanDB) ]
```

## 2. Key Inspection Points

### A. Ember Store Access in `page_script.js`
* Ensure the store service is obtained via:
  ```javascript
  const ynabStore = window.require('ynab-app/services/ynab-store-service').default;
  ```
* When listening for budget updates or extracting entities:
  - Categories & Groups: `ynabStore.getEntityManager().getAllSubcategories()`, `getAllCategoryGroups()`
  - Calculations: `ynabStore.getEntityManager().getMonthlySubcategoryBudgetCalculationsByMonth(month)`
  - Transactions: `ynabStore.getEntityManager().getAllTransactions()`

### B. IPC Message Format
All messages between `page_script.js` and `content.js` must adhere to:
```typescript
interface BridgeMessage {
  type: 'YNAB_EXT_DELTA_SYNC';
  action: 'INITIAL_PAYLOAD' | 'BUDGET_CHANGE' | 'APPLY_ASSIGNMENT' | 'TARGET_UPDATE';
  payload: Record<string, unknown>;
}
```

### C. Validation Checklist
1. **Source Check:** Ensure `event.source === window` in all `window.addEventListener('message', ...)` listeners.
2. **Amount Scaling:** Remember YNAB internally uses milliunits (integer `150000` = `$150.00`). Ensure conversion to standard floating point numbers is applied consistently before storing in Dexie.
3. **Dexie Schema Parity:** If new fields are extracted from YNAB calculations, update the TypeScript interface and Dexie schema in [db.ts](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/lib/db.ts).
