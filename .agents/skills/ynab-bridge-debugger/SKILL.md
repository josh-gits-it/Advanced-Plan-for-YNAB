---
name: ynab-bridge-debugger
description: >-
  Use this skill when investigating, debugging, or extending the data synchronization bridge
  between YNAB's Ember store service, page_script.ts, content.ts, and the Dexie IndexedDB.
---

# YNAB Context Bridge & Data Sync Debugger

This skill provides step-by-step instructions for troubleshooting and modifying the data pipeline that extracts budget and transaction data from YNAB and synchronizes changes back.

## 1. Architecture Overview

```
[ YNAB App (Ember Store & EntityManager) ]
          │  window.require('ynab-app/services/ynab-store-service') / getEmberOwner()
          ▼
[ app/src/extension/page_script.ts + bridge/* ] (Compiled to extension/page_script.js — Main World)
          │  window.postMessage({ namespace: 'YNAB_EXT_DELTA_SYNC', type, payload }, window.location.origin)
          ▼
[ app/src/extension/content.ts ] (Compiled to extension/content.js — Isolated Content Script)
          │
          ▼
[ emberSync.svelte.ts ──► Dexie (db.ts) ──► budgetRepository.svelte.ts & syncQueue.svelte.ts ]
```

## 2. Key Inspection Points

### A. Ember EntityManager & SOC Access (`app/src/extension/page_script.ts`)
* Owner & store lookup helpers live in [emberOwnerAndStore.ts](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/extension/bridge/emberOwnerAndStore.ts) (`page_script.js` is the **only** bundle permitted to invoke `window.require('ynab-app/services/ynab-store-service')`).
* `scrapeServerObjectCollections(em)` merges historical `serverObjectCollection.collectionById.dictionaryObj` records with live mutated entities from `collectionByEntityId.dictionaryObj` so periodic watchdogs never overwrite local edits with stale server snapshots.
* `handleApplyNativeBatchWrite` executes writes inside `em.performAsSingleChangeSet(...)`, resolves unloaded historical/future MCBs via `resolveMcbForWrite` (hydrating from SOC or materializing future months), and immediately dispatches a `BUDGET_DATA_RESPONSE` (`syncType: 'delta'`, `source: 'native_write_ack'`) so authoritative `mcb`, `mcbc`, and `monthlyBudgetCalculations` reach Dexie in `<10ms`.

### B. IPC Message Format
All messages between `page_script.ts` and `content.ts` / `emberSync.svelte.ts` MUST adhere to:
```typescript
interface BridgeMessage {
	namespace: 'YNAB_EXT_DELTA_SYNC';
	type:
		| 'PAGE_SCRIPT_READY'
		| 'FETCH_BUDGET'
		| 'BUDGET_DATA_RESPONSE'
		| 'BUDGET_DATA_ERROR'
		| 'APPLY_NATIVE_BATCH_WRITE'
		| 'APPLY_NATIVE_BATCH_WRITE_SUCCESS'
		| 'APPLY_NATIVE_BATCH_WRITE_ERROR'
		| 'GET_RECENT_MOVES'
		| 'GET_RECENT_MOVES_RESPONSE'
		| 'UNDO_REDO_STATE';
	payload?: Record<string, unknown>;
}
```

### C. Validation Checklist
1. **Source & Origin Check:** Always validate `event.source === window` and `event.data?.namespace === 'YNAB_EXT_DELTA_SYNC'` in every `window.addEventListener('message', ...)` listener, and target `window.location.origin` in `bridgePostMessage`.
2. **Amount Scaling & Rounding:** YNAB internally uses integer milliunits (`150000` = `$150.00`). Convert cleanly (`amount / 1000` on ingest, `Math.round(amount * 1000)` on write) and use `roundToCent` / `ceilToCentFromDivision` in [targetAndAutoAssignEngine.ts](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/lib/services/targetAndAutoAssignEngine.ts) for target math.
3. **Optimistic Queue Protection:** Verify `emberSync.ingestCatalogData` preserves active `sync_queue` mutations (`pending`, or `syncing` when `source !== 'native_write_ack'`) and propagates unresolved budget diffs across rollover balances and `monthly_metadata`.
4. **Dexie Schema Parity:** If new fields are extracted from YNAB calculations, update the TypeScript interface and Dexie schema in [db.ts](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/lib/db.ts).
