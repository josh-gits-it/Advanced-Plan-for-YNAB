---
name: feature-architect
description: >-
  Use this skill when scoping, researching, designing, or planning new features,
  data models, or major UI additions for the Advanced Plan for YNAB extension.
---

# Feature Architect & Planning Runbook

This skill provides a structured framework for researching existing codebase capabilities, evaluating edge cases, and drafting comprehensive implementation plans for new features.

## 1. Discovery & Research Phase

Before writing any code or proposing schema changes:
1. **Data Model Inspection:** Check [app/src/lib/db.ts](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/app/src/lib/db.ts) to see if existing Dexie tables (`categories`, `monthly_budgets`, `transactions`, `scheduled_transactions`, `monthly_metadata`) satisfy the feature requirements.
2. **YNAB Store Mapping:** Verify whether the required data is available in YNAB's native Ember store (`ynab-app/services/ynab-store-service`) and how it flows through `page_script.js`.
3. **Reactivity & State Flow:** Determine if state should live in Dexie (persistent across sessions), Svelte 5 runes (`$state` / `$derived` in a service store), or local component props.

## 2. Feature Design & Edge-Case Checklist

When designing a feature, explicitly evaluate:
- [ ] **Theme Parity:** Will this look native in both YNAB Dark and Light modes?
- [ ] **Tabular Numerals:** Are all money amounts formatted with `font-variant-numeric: tabular-nums`?
- [ ] **Offline & Stale Data:** How should the UI behave before the initial YNAB sync completes or if YNAB is slow to respond?
- [ ] **Undo / Redo Safety:** Does this action modify YNAB native budget assignments, and can it be reverted?
- [ ] **Multi-Month Navigation:** Does the feature react smoothly when the user changes months in YNAB?

## 3. Plan Generation Format

When constructing an `implementation_plan.md`:
1. **User Story & Objective:** Concise summary of what is being built.
2. **Architecture & Data Flow:** Diagram or step-by-step description of data movement (YNAB Ember Store -> `page_script.js` -> `content.js` -> Dexie -> Svelte UI).
3. **File-by-File Changes:** Specific files to modify or create with clear rationales.
4. **Verification Plan:** Concrete automated and manual verification steps.
