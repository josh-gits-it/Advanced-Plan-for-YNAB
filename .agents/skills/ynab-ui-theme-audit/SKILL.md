---
name: ynab-ui-theme-audit
description: >-
  Use this skill when styling, reviewing, or debugging UI components to ensure strict visual
  and design token parity with YNAB's native web app interface.
---

# YNAB UI & Theme Audit Runbook

This skill ensures that all Svelte components seamlessly blend into YNAB's native UI across both Light and Dark themes.

## 1. Design Token Reference

Always use YNAB's native CSS custom properties instead of hardcoded values:

| Element Type | YNAB Native CSS Variable | Usage |
| :--- | :--- | :--- |
| **App Background** | `var(--ynab-color-background)` | Main container backdrops |
| **Surface/Card** | `var(--ynab-color-surface)` | Modals, tables, popovers |
| **Primary Text** | `var(--ynab-color-text-primary)` | Category titles, amounts |
| **Muted Text** | `var(--ynab-color-text-secondary)` | Subtitles, footnotes, helper text |
| **Borders** | `var(--ynab-border-default)` | Table borders, divider lines |
| **Positive State** | `var(--ynab-color-positive)` | Funded categories, positive inflow |
| **Negative State** | `var(--ynab-color-negative)` | Overspent / underfunded red alerts |
| **Warning State** | `var(--ynab-color-warning)` | Credit card / amber warnings |
| **Accent / Button** | `var(--ynab-color-accent)` | Primary action buttons, active tabs |

## 2. Formatting Standards

### A. Tabular Numerals
Ledgers, transaction grids, and budget tables must prevent jitter on dynamic updates:
```css
.amount-cell, .budget-val {
  font-variant-numeric: tabular-nums;
  text-align: right;
}
```

### B. Typography Stack
```css
font-family: Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif;
```

### C. Icons
* Use `@lucide/svelte` components or raw SVGs.
* Set fill/stroke to `currentColor` so icons automatically transition during theme switching (Light <-> Dark mode).
