---
name: code-reviewer
description: >-
  Use this skill when reviewing code diffs, verifying PRs, refactoring, or auditing
  code quality, security, and Svelte 5 / TypeScript best practices.
---

# Code Reviewer & Quality Auditor Runbook

This skill outlines the strict pre-merge review checklist to ensure changes meet the architectural and quality invariants of the project.

## 1. Quality & Code Standards Checklist

### A. Svelte 5 & TypeScript
- [ ] **Runes Only:** Zero instances of legacy Svelte 3/4 reactivity (`let` for reactive props, `$: ` reactive declarations).
- [ ] **Type Safety:** No unvetted `any` casts. TypeScript types strictly defined for props, store payloads, and database entities.
- [ ] **Cleanup:** All event listeners or DOM intervals in `$effect` return cleanup functions.

### B. Security & Extension Boundaries
- [ ] **IPC Validation:** Every message handler validates `event.source === window` and checks `event.data?.type === 'YNAB_EXT_DELTA_SYNC'`.
- [ ] **Store Boundary:** `window.require('ynab-app/services/ynab-store-service')` is ONLY invoked within `page_script.js`.
- [ ] **Input Sanitization:** User inputs in UI are safely typed and sanitized before saving to Dexie or passing to YNAB bridge.

### C. UI/UX & CSS Isolation
- [ ] **Design Tokens:** Zero hardcoded colors/radii. Uses `var(--ynab-color-*)` variables.
- [ ] **Tabular Numerals:** All financial values specify `font-variant-numeric: tabular-nums;`.
- [ ] **No Outbound CSS Leakage:** Component styles are properly scoped to prevent overriding native YNAB styles (e.g. navigation header, sidebar, native modals).

### D. Automated Quality Gate
Execute the build & verification sequence:
```powershell
npm run lint --prefix app
npm run check --prefix app
npm run build:ext --prefix app
```
Ensure zero lint warnings, zero type errors, and clean bundle generation.
