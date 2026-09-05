---
name: extension-build-verify
description: >-
  Use this skill when compiling, checking types, linting, or verifying the integrity of the
  Chrome Manifest V3 extension bundle.
---

# Extension Build & Verification Runbook

This skill outlines the exact procedure to validate code, build the Chrome extension artifacts, and verify bundle integrity.

## 1. Step-by-Step Verification Procedure

Execute the following commands sequentially:

### Step 1: Type Checking
Validate Svelte templates and TypeScript definitions:
```powershell
npm run check --prefix app
```
* **Success Criteria:** 0 errors reported by `svelte-check`.

### Step 2: Code Formatting & Linting
Validate Prettier and ESLint rules:
```powershell
npm run lint --prefix app
```
* If formatting issues exist, auto-fix with:
```powershell
npm run format --prefix app
```

### Step 3: Compile Extension Bundle
Build the bundle and run UTF-8 BOM removal:
```powershell
npm run build:ext --prefix app
```
* **Artifacts Produced:**
  - `extension/content.js`
  - `extension/content.css`
  - `extension/page_script.js`

## 2. Manifest V3 Integrity Checks

Verify that [manifest.json](file:///d:/Projects/Advanced%20Plan%20for%20YNAB/extension/manifest.json) includes:
1. `content_scripts` matching `"https://app.ynab.com/*"` with `"run_at": "document_start"`.
2. `web_accessible_resources` containing `"page_script.js"` and `"*.css"`.
3. Valid permissions (e.g. `"storage"`).
