import { createLogger } from '$lib/services/logger';
import {
	formatAccountTooltip,
	isAccountEligibleForReconcile,
	reconcileStore,
	type AccountReconcileItem
} from '$lib/services/reconcileStore.svelte';
import { settingsService } from '$lib/services/settingsService.svelte';

const log = createLogger('reconcileDom');
const STYLE_ID = 'ynab-ap-reconcile-native-styles';
const EDIT_ACCOUNT_SECTION_ATTR = 'data-ap-edit-account-reconcile';
const ACCOUNT_HREF_RE =
	/\/accounts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;
const ALL_ACCOUNTS_PATH_RE =
	/^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/accounts\/?$/i;

function ensureNativeReconcileStyles(): void {
	if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
	const style = document.createElement('style');
	style.id = STYLE_ID;
	style.textContent = `
		.nav-account-icons-left:has(> [data-ap-reconcile-dot="true"]) {
			position: relative;
			min-height: 16px;
		}

		.ap-reconcile-dot {
			position: absolute;
			top: 50%;
			left: 50%;
			transform: translate(-50%, -50%);
			display: block;
			width: 8px;
			height: 8px;
			border-radius: 9999px;
			box-shadow: 0 0 0 1px color-mix(in srgb, var(--sidebarBackground) 65%, transparent);
			pointer-events: none;
			transition: opacity 0.15s ease, background-color 0.15s ease;
		}

		.nav-account-row:hover .nav-account-icons-left > [data-ap-reconcile-dot="true"] {
			opacity: 0;
		}

		.ap-reconcile-dot[data-status="matched"] {
			background-color: var(--statusPositive, var(--ynab-color-positive));
		}

		.ap-reconcile-dot[data-status="attention"] {
			background-color: var(--statusWarning, var(--ynab-color-warning));
		}

		.sidebar .navlink-accounts a .ap-all-accounts-reconcile-badge {
			margin-left: auto;
			margin-right: 8px;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 5px;
			width: auto;
			min-width: 0;
			height: 20px;
			padding: 0 7px;
			box-sizing: border-box;
			border-radius: 9999px;
			border: 1px solid color-mix(in srgb, var(--sidebarLabelPrimary, currentColor) 16%, transparent);
			background: var(
				--sidebarButtonSecondaryBackground,
				color-mix(in srgb, var(--sidebarLabelPrimary, currentColor) 12%, transparent)
			);
			color: var(--sidebarLabelPrimary, var(--buttonPrimaryLabel, currentColor));
			font-family: Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif;
			font-size: 11px;
			font-weight: 700;
			line-height: 1;
			font-variant-numeric: tabular-nums;
			cursor: pointer;
			flex: 0 0 auto;
			transition: background-color 0.15s ease, border-color 0.15s ease;
		}

		.sidebar .navlink-accounts a .ap-all-accounts-reconcile-badge:hover {
			background: var(
				--sidebarButtonTertiaryBackground,
				color-mix(in srgb, var(--sidebarLabelPrimary, currentColor) 24%, transparent)
			);
			border-color: color-mix(in srgb, var(--sidebarLabelPrimary, currentColor) 30%, transparent);
		}

		.sidebar .navlink-accounts a .ap-all-accounts-reconcile-badge:focus-visible {
			outline: 2px solid var(--sidebarLabelPrimary, var(--buttonPrimaryLabel, currentColor));
			outline-offset: 1px;
		}

		.ap-all-accounts-badge-dot {
			width: 6px;
			height: 6px;
			border-radius: 9999px;
			flex-shrink: 0;
		}

		.ap-all-accounts-badge-dot[data-status="matched"] {
			background-color: var(--statusPositive, var(--ynab-color-positive));
		}

		.ap-all-accounts-badge-dot[data-status="attention"] {
			background-color: var(--statusWarning, var(--ynab-color-warning));
		}

		.ap-bulk-reconcile-btn {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		.ap-bulk-reconcile-btn-count {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-width: 18px;
			height: 18px;
			padding: 0 5px;
			border-radius: 9999px;
			background: color-mix(
				in srgb,
				var(--buttonPrimaryLabel, var(--sidebarLabelPrimary, currentColor)) 22%,
				transparent
			);
			font-size: 11px;
			font-weight: 700;
			line-height: 1;
			font-variant-numeric: tabular-nums;
		}

		html.ap-bulk-reconcile-active .modal-overlay.active.modal-account-reconcile:not(:has(button, input)) {
			opacity: 0 !important;
			pointer-events: none !important;
			transition: none !important;
		}

		[data-ap-edit-account-reconcile="true"] {
			margin: 14px 0 14px !important;
			padding: 14px 20px 0 !important;
			border-top: 1px solid var(--separatorStandard, var(--ynab-border-default)) !important;
			font-family: Figtree, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif !important;
			box-sizing: border-box !important;
		}

		.modal-content [data-ap-edit-account-reconcile="true"],
		.modal-body [data-ap-edit-account-reconcile="true"],
		form [data-ap-edit-account-reconcile="true"] {
			padding-left: 0 !important;
			padding-right: 0 !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-row {
			display: flex !important;
			flex-direction: row !important;
			align-items: center !important;
			justify-content: space-between !important;
			gap: 16px !important;
			margin: 0 !important;
			padding: 0 !important;
			width: 100% !important;
			cursor: pointer !important;
			user-select: none !important;
			font-weight: normal !important;
			text-align: left !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-text {
			display: flex !important;
			flex-direction: column !important;
			gap: 2px !important;
			min-width: 0 !important;
			flex: 1 1 auto !important;
			text-align: left !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-label {
			font-size: 13.5px !important;
			font-weight: 700 !important;
			line-height: 1.3 !important;
			color: var(--labelPrimary, var(--ynab-color-text-primary)) !important;
			margin: 0 !important;
			padding: 0 !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-help {
			font-size: 12px !important;
			font-weight: 400 !important;
			line-height: 1.35 !important;
			color: var(--labelSecondary, var(--ynab-color-text-secondary)) !important;
			margin: 0 !important;
			padding: 0 !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-switch {
			position: relative !important;
			display: inline-block !important;
			width: 38px !important;
			height: 20px !important;
			min-width: 38px !important;
			margin: 0 !important;
			padding: 0 !important;
			flex: 0 0 38px !important;
			cursor: pointer !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-checkbox {
			position: absolute !important;
			opacity: 0 !important;
			width: 0 !important;
			height: 0 !important;
			min-width: 0 !important;
			min-height: 0 !important;
			margin: 0 !important;
			padding: 0 !important;
			border: 0 !important;
			pointer-events: none !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-slider {
			position: absolute !important;
			inset: 0 !important;
			cursor: pointer !important;
			background-color: var(--separatorStrong, var(--ynab-border-default)) !important;
			border-radius: 20px !important;
			transition: background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-slider::before {
			position: absolute !important;
			content: '' !important;
			width: 14px !important;
			height: 14px !important;
			left: 3px !important;
			bottom: 3px !important;
			background-color: var(--sidebarLabelPrimary, var(--backgroundPrimary)) !important;
			border-radius: 50% !important;
			box-shadow: 0 1px 3px color-mix(in srgb, var(--labelPrimary, var(--ynab-color-text-primary)) 25%, transparent) !important;
			transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-checkbox:checked + .ap-edit-account-reconcile-slider {
			background-color: var(--actionPrimary, var(--ynab-color-accent)) !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-checkbox:checked + .ap-edit-account-reconcile-slider::before {
			transform: translateX(18px) !important;
		}

		[data-ap-edit-account-reconcile="true"] .ap-edit-account-reconcile-checkbox:focus-visible + .ap-edit-account-reconcile-slider {
			outline: 2px solid var(--actionPrimary, var(--ynab-color-accent)) !important;
			outline-offset: 2px !important;
		}
	`;
	document.head.appendChild(style);
}

function isAllAccountsRoute(): boolean {
	if (typeof window === 'undefined') return false;
	return (
		ALL_ACCOUNTS_PATH_RE.test(window.location.pathname) &&
		!window.location.hash.includes('advanced')
	);
}

function isEditAccountControl(el: Element): boolean {
	if (el.tagName === 'BUTTON') return true;
	const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || '';
	if (/\bedit\b|edit-account|account-edit/i.test(cls)) return true;
	return el.querySelector('button') !== null;
}

function hasVisibleNativeLeftIcon(leftSlot: HTMLElement): boolean {
	for (const child of Array.from(leftSlot.children)) {
		if (child.getAttribute('data-ap-reconcile-dot') === 'true') continue;
		if (isEditAccountControl(child)) continue;
		const style = window.getComputedStyle(child);
		if (
			style.display === 'none' ||
			style.visibility === 'hidden' ||
			parseFloat(style.opacity || '1') <= 0.01
		) {
			continue;
		}
		const rect = child.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			return true;
		}
	}
	return false;
}

type SidebarDotPlan =
	| { kind: 'remove'; dot: HTMLElement }
	| {
			kind: 'upsert';
			leftSlot: HTMLElement;
			existingDot: HTMLElement | null;
			status: 'matched' | 'attention';
			tooltip: string;
	  };

function syncSidebarAccountDots(): void {
	const rows = document.querySelectorAll<HTMLElement>('.nav-account-row');
	const showIndicator = settingsService.showReconcileIndicator;
	const includeTracking = settingsService.reconcileIncludeTracking;
	const accountsById = reconcileStore.accountsById;

	// Pass 1: Read all DOM/computed-style/layout state before any DOM mutation
	const plans: SidebarDotPlan[] = [];
	for (const row of Array.from(rows)) {
		const existingDot = row.querySelector<HTMLElement>('[data-ap-reconcile-dot="true"]');
		const leftSlot = row.querySelector<HTMLElement>('.nav-account-icons-left');
		if (!leftSlot) {
			if (existingDot) {
				plans.push({ kind: 'remove', dot: existingDot });
			}
			continue;
		}

		const href =
			row.getAttribute('href') ||
			row.querySelector('a')?.getAttribute('href') ||
			row.closest('a')?.getAttribute('href') ||
			'';
		const match = href.match(ACCOUNT_HREF_RE);
		const accountId = (match ? match[1] : '') || row.getAttribute('data-account-id') || '';
		const acc = accountId ? accountsById[accountId] : undefined;

		const shouldShow =
			showIndicator &&
			Boolean(acc) &&
			acc !== undefined &&
			isAccountEligibleForReconcile(acc, includeTracking) &&
			!hasVisibleNativeLeftIcon(leftSlot);

		if (!shouldShow || !acc) {
			if (existingDot) {
				plans.push({ kind: 'remove', dot: existingDot });
			}
			continue;
		}

		plans.push({
			kind: 'upsert',
			leftSlot,
			existingDot,
			status: acc.bankBalanceMatchesCleared ? 'matched' : 'attention',
			tooltip: formatAccountTooltip(acc)
		});
	}

	// Pass 2: Apply all DOM mutations together without triggering forced synchronous reflow
	for (const plan of plans) {
		if (plan.kind === 'remove') {
			plan.dot.remove();
			continue;
		}
		const dot = plan.existingDot ?? document.createElement('span');
		if (!plan.existingDot) {
			dot.className = 'ap-reconcile-dot';
			dot.setAttribute('data-ap-reconcile-dot', 'true');
			dot.setAttribute('role', 'img');
		}
		if (dot.parentElement !== plan.leftSlot) {
			plan.leftSlot.appendChild(dot);
		}
		if (dot.getAttribute('data-status') !== plan.status) {
			dot.setAttribute('data-status', plan.status);
		}
		if (dot.getAttribute('title') !== plan.tooltip) {
			dot.setAttribute('title', plan.tooltip);
			dot.setAttribute('aria-label', plan.tooltip);
		}
	}
}

function syncAllAccountsSidebarBadge(): void {
	const accountsLink = document.querySelector<HTMLAnchorElement>('li.navlink-accounts > a');
	if (!accountsLink) return;

	const existingBadge = accountsLink.querySelector<HTMLElement>('[data-ap-reconcile-badge="true"]');
	const eligible = reconcileStore.eligibleAccounts;
	const count = eligible.length;

	if (!settingsService.enableBulkReconcile || count === 0) {
		if (existingBadge) {
			existingBadge.remove();
		}
		return;
	}

	const allMatched = eligible.every((acc) => acc.bankBalanceMatchesCleared);
	const status = allMatched ? 'matched' : 'attention';
	const tooltip =
		count === 1
			? '1 account has cleared, unreconciled transactions — click to reconcile'
			: `${count} accounts have cleared, unreconciled transactions — click to bulk reconcile`;

	const badge = existingBadge ?? document.createElement('span');
	if (!existingBadge) {
		badge.setAttribute('role', 'button');
		badge.setAttribute('tabindex', '0');
		badge.className = 'ap-all-accounts-reconcile-badge';
		badge.setAttribute('data-ap-reconcile-badge', 'true');

		const dotSpan = document.createElement('span');
		dotSpan.className = 'ap-all-accounts-badge-dot';
		const countSpan = document.createElement('span');
		countSpan.className = 'ap-all-accounts-badge-count';
		badge.append(dotSpan, countSpan);

		badge.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			reconcileStore.openAllAccountsAndChecklist();
		});
		badge.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				e.stopPropagation();
				reconcileStore.openAllAccountsAndChecklist();
			}
		});

		accountsLink.appendChild(badge);
	}

	const dotEl = badge.querySelector<HTMLElement>('.ap-all-accounts-badge-dot');
	const countEl = badge.querySelector<HTMLElement>('.ap-all-accounts-badge-count');
	if (dotEl && dotEl.getAttribute('data-status') !== status) {
		dotEl.setAttribute('data-status', status);
	}
	const countStr = String(count);
	if (countEl && countEl.textContent !== countStr) {
		countEl.textContent = countStr;
	}
	if (badge.getAttribute('title') !== tooltip) {
		badge.setAttribute('title', tooltip);
		badge.setAttribute('aria-label', tooltip);
	}
}

function syncAllAccountsHeaderButton(): void {
	const actionsEl = document.querySelector<HTMLElement>('.accounts-header-actions');
	const existingGlobal = document.querySelectorAll<HTMLButtonElement>(
		'[data-ap-bulk-reconcile-btn="true"]'
	);
	const count = reconcileStore.eligibleCount;

	const canRender =
		isAllAccountsRoute() &&
		settingsService.enableBulkReconcile &&
		(reconcileStore.walkthroughStatus === 'idle' ||
			reconcileStore.walkthroughStatus === 'completed') &&
		count > 0 &&
		Boolean(actionsEl) &&
		!actionsEl?.querySelector('.accounts-header-reconcile');

	if (!canRender || !actionsEl) {
		existingGlobal.forEach((el) => el.remove());
		return;
	}

	let btn = actionsEl.querySelector<HTMLButtonElement>('[data-ap-bulk-reconcile-btn="true"]');
	if (!btn) {
		existingGlobal.forEach((el) => el.remove());
		btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'ynab-button primary ap-bulk-reconcile-btn';
		btn.setAttribute('data-ap-bulk-reconcile-btn', 'true');

		const labelSpan = document.createElement('span');
		labelSpan.textContent = 'Reconcile All';
		const countSpan = document.createElement('span');
		countSpan.className = 'ap-bulk-reconcile-btn-count';
		btn.append(labelSpan, countSpan);

		btn.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			reconcileStore.toggleChecklist(btn!.getBoundingClientRect());
		});

		actionsEl.appendChild(btn);
	}

	const countSpan = btn.querySelector<HTMLElement>('.ap-bulk-reconcile-btn-count');
	const countStr = String(count);
	if (countSpan && countSpan.textContent !== countStr) {
		countSpan.textContent = countStr;
	}
	const ariaLabel = `Reconcile all (${count} accounts ready)`;
	if (btn.getAttribute('aria-label') !== ariaLabel) {
		btn.setAttribute('aria-label', ariaLabel);
	}

	if (reconcileStore.consumePendingOpenChecklist()) {
		reconcileStore.openChecklist(btn.getBoundingClientRect());
	}
}

export interface ResolveEditAccountIdInput {
	accountList: AccountReconcileItem[];
	clickedAccountId: string | null;
	clickedAt: number;
	nicknameValue: string;
	pathname: string;
	now?: number;
}

export function resolveEditAccountId(input: ResolveEditAccountIdInput): string | null {
	const now = input.now ?? Date.now();
	const activeById = new Map<string, AccountReconcileItem>();
	for (const acc of input.accountList) {
		if (!acc.closed && !acc.isLoan) {
			activeById.set(acc.accountId, acc);
		}
	}

	const trimmedName = input.nicknameValue.trim();

	if (input.clickedAccountId && activeById.has(input.clickedAccountId)) {
		const clickedAcc = activeById.get(input.clickedAccountId)!;
		if (now - input.clickedAt <= 5000 || (trimmedName && clickedAcc.name.trim() === trimmedName)) {
			return clickedAcc.accountId;
		}
	}

	if (trimmedName) {
		const lowerName = trimmedName.toLowerCase();
		const exactMatches = Array.from(activeById.values()).filter(
			(acc) => acc.name.trim() === trimmedName
		);
		if (exactMatches.length === 1) {
			return exactMatches[0].accountId;
		}
		if (exactMatches.length === 0) {
			const ciMatches = Array.from(activeById.values()).filter(
				(acc) => acc.name.trim().toLowerCase() === lowerName
			);
			if (ciMatches.length === 1) {
				return ciMatches[0].accountId;
			}
		}
	}

	const urlMatch = input.pathname.match(ACCOUNT_HREF_RE);
	if (urlMatch && activeById.has(urlMatch[1])) {
		const urlAcc = activeById.get(urlMatch[1])!;
		if (!trimmedName || urlAcc.name.trim() === trimmedName) {
			return urlAcc.accountId;
		}
	}

	return null;
}

let lastEditedAccountId: string | null = null;
let lastEditedAccountAt = 0;
let activeEditModalEl: HTMLElement | null = null;
let activeEditModalAccountId: string | null = null;
let detachEditModalListeners: (() => void) | null = null;

function clearEditModalState(): void {
	detachEditModalListeners?.();
	detachEditModalListeners = null;
	activeEditModalEl = null;
	activeEditModalAccountId = null;
}

interface EditAccountModalMatch {
	modal: HTMLElement;
	nicknameInput: HTMLInputElement | null;
	actionsEl: HTMLElement;
	saveBtn: HTMLButtonElement;
}

function isElementVisible(el: HTMLElement): boolean {
	if (el.offsetParent !== null) return true;
	const style = window.getComputedStyle(el);
	if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
		return false;
	}
	const rect = el.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
}

function findButtonByText(root: ParentNode, targetText: string): HTMLButtonElement | null {
	const buttons = root.querySelectorAll<HTMLButtonElement>('button');
	for (const btn of Array.from(buttons)) {
		const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
		if (txt === targetText) {
			return btn;
		}
	}
	return null;
}

function findActionsContainer(
	modal: HTMLElement,
	saveBtn: HTMLButtonElement,
	cancelBtn: HTMLButtonElement | null
): HTMLElement | null {
	const knownFooter = saveBtn.closest<HTMLElement>(
		'.modal-actions, .modal-footer, .modal-fresh-footer, footer'
	);
	if (knownFooter && modal.contains(knownFooter)) {
		return knownFooter;
	}

	// Walk up from Save until we have the row containing both Cancel and Save (and not the form fields)
	let current: HTMLElement | null = saveBtn.parentElement;
	let best: HTMLElement | null = saveBtn.parentElement;
	while (current && current !== modal) {
		const txt = (current.textContent || '').toLowerCase();
		if (txt.includes('account nickname') || txt.includes('account information')) {
			break;
		}
		if (!cancelBtn || current.contains(cancelBtn)) {
			best = current;
			// Stop at the direct wrapper that contains the footer buttons (e.g. Close Account + Cancel + Save)
			if (
				current.parentElement &&
				(current.parentElement.textContent || '').toLowerCase().includes('account nickname')
			) {
				break;
			}
		}
		current = current.parentElement;
	}
	return best;
}

function findNicknameInput(modal: HTMLElement): HTMLInputElement | null {
	const labels = modal.querySelectorAll<HTMLElement>('label, h3, h4, span, div');
	for (const label of Array.from(labels)) {
		if (label.children.length > 0) continue;
		const txt = (label.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
		if (txt !== 'account nickname') continue;

		if (label instanceof HTMLLabelElement && label.htmlFor) {
			const byId = document.getElementById(label.htmlFor);
			if (byId instanceof HTMLInputElement) return byId;
		}
		const inside = label.querySelector<HTMLInputElement>('input');
		if (inside) return inside;
		const parentInput = label.parentElement?.querySelector<HTMLInputElement>(
			'input[type="text"], input:not([type])'
		);
		if (parentInput) return parentInput;
		const nextSiblingInput = label.nextElementSibling?.matches('input')
			? (label.nextElementSibling as HTMLInputElement)
			: label.nextElementSibling?.querySelector<HTMLInputElement>('input');
		if (nextSiblingInput) return nextSiblingInput;
	}
	return modal.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
}

function findEditAccountModal(): EditAccountModalMatch | null {
	const candidates = document.querySelectorAll<HTMLElement>(
		'.modal-overlay, [role="dialog"], .modal-popup, .modal-container .modal, .modal'
	);
	const seen = new Set<HTMLElement>();

	for (const candidate of Array.from(candidates)) {
		if (candidate.classList.contains('modal-account-reconcile')) continue;
		if (
			candidate.closest('#ynab-advanced-plan-container') ||
			candidate.closest('#ynab-ap-reconcile-overlay') ||
			candidate.closest('.modal-account-reconcile')
		) {
			continue;
		}

		// Prefer the inner dialog box if this candidate is an outer overlay
		const modal = candidate.matches('.modal-overlay')
			? (candidate.querySelector<HTMLElement>('[role="dialog"], .modal-popup, .modal') ?? candidate)
			: candidate;

		if (seen.has(modal)) continue;
		seen.add(modal);

		if (!isElementVisible(modal)) continue;

		const fullText = (modal.textContent || '').replace(/\s+/g, ' ').toLowerCase();
		if (!fullText.includes('edit account')) continue;
		if (!fullText.includes('account nickname') && !fullText.includes('account information')) {
			continue;
		}

		const saveBtn = findButtonByText(modal, 'save');
		const cancelBtn = findButtonByText(modal, 'cancel');
		if (!saveBtn || !cancelBtn) continue;

		const actionsEl = findActionsContainer(modal, saveBtn, cancelBtn);
		if (!actionsEl || !actionsEl.parentElement) continue;

		const nicknameInput = findNicknameInput(modal);
		return { modal, nicknameInput, actionsEl, saveBtn };
	}

	return null;
}

function syncEditAccountModal(): void {
	const found = findEditAccountModal();
	if (!found || !settingsService.enableBulkReconcile) {
		if (activeEditModalEl) {
			activeEditModalEl.querySelector(`[${EDIT_ACCOUNT_SECTION_ATTR}="true"]`)?.remove();
		}
		clearEditModalState();
		return;
	}

	const { modal, nicknameInput, actionsEl } = found;
	const accountId = resolveEditAccountId({
		accountList: reconcileStore.accountList,
		clickedAccountId: lastEditedAccountId,
		clickedAt: lastEditedAccountAt,
		nicknameValue: nicknameInput?.value ?? '',
		pathname: window.location.pathname
	});

	if (!accountId) {
		log.debug('edit_account_modal.account_unresolved', {
			nickname: nicknameInput?.value ?? '',
			accountCount: reconcileStore.accountList.length,
			clickedAccountId: lastEditedAccountId
		});
		modal.querySelector(`[${EDIT_ACCOUNT_SECTION_ATTR}="true"]`)?.remove();
		clearEditModalState();
		return;
	}

	// Keep existing injected checkbox and draft state intact if already mounted for this account
	if (
		activeEditModalEl === modal &&
		activeEditModalAccountId === accountId &&
		modal.querySelector(`[${EDIT_ACCOUNT_SECTION_ATTR}="true"]`)
	) {
		return;
	}

	modal.querySelector(`[${EDIT_ACCOUNT_SECTION_ATTR}="true"]`)?.remove();
	clearEditModalState();

	if (!actionsEl.parentElement) return;

	const section = document.createElement('div');
	section.className = 'ap-edit-account-reconcile';
	section.setAttribute(EDIT_ACCOUNT_SECTION_ATTR, 'true');

	const label = document.createElement('label');
	label.className = 'ap-edit-account-reconcile-row';

	const textWrap = document.createElement('span');
	textWrap.className = 'ap-edit-account-reconcile-text';

	const titleSpan = document.createElement('span');
	titleSpan.className = 'ap-edit-account-reconcile-label';
	titleSpan.textContent = 'Include in Bulk Reconcile';

	const helpSpan = document.createElement('span');
	helpSpan.className = 'ap-edit-account-reconcile-help';
	helpSpan.textContent = 'Turn off for accounts you reconcile manually';

	const switchWrap = document.createElement('span');
	switchWrap.className = 'ap-edit-account-reconcile-switch';

	const checkbox = document.createElement('input');
	checkbox.type = 'checkbox';
	checkbox.className = 'ap-edit-account-reconcile-checkbox';
	checkbox.setAttribute('data-ap-edit-account-reconcile-toggle', 'true');
	checkbox.setAttribute('aria-label', 'Include in Bulk Reconcile');
	checkbox.checked = !reconcileStore.isAccountExcludedByDefault(accountId);

	const slider = document.createElement('span');
	slider.className = 'ap-edit-account-reconcile-slider';
	slider.setAttribute('aria-hidden', 'true');

	switchWrap.append(checkbox, slider);
	textWrap.append(titleSpan, helpSpan);
	label.append(textWrap, switchWrap);
	section.appendChild(label);

	actionsEl.parentElement.insertBefore(section, actionsEl);
	log.debug('edit_account_modal.injected', { accountId });

	let lastPersistedExcluded: boolean | null = null;
	let lastPersistedAt = 0;
	const persistChoice = (trigger: string) => {
		const excluded = !checkbox.checked;
		const now = Date.now();
		if (lastPersistedExcluded === excluded && now - lastPersistedAt < 250) {
			return;
		}
		lastPersistedExcluded = excluded;
		lastPersistedAt = now;
		log.debug('edit_account_modal.persist', { accountId, excluded, trigger });
		void reconcileStore.setAccountExcludedByDefault(accountId, excluded);
	};

	const onModalClick = (e: MouseEvent) => {
		const target =
			e.target instanceof Element
				? e.target
				: e.target instanceof Node
					? e.target.parentElement
					: null;
		const btn = target?.closest<HTMLElement>('button, [role="button"]');
		if (!btn || !modal.contains(btn)) return;
		if (btn instanceof HTMLButtonElement && btn.disabled) return;
		const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
		if (
			txt === 'save' ||
			txt === 'saving...' ||
			(btn instanceof HTMLButtonElement && btn.type === 'submit' && txt !== 'cancel')
		) {
			persistChoice('click');
		}
	};

	const outerForm = modal.closest<HTMLFormElement>('form');
	const onModalSubmit = (e: Event) => {
		const target = e.target;
		if (target instanceof Node && !modal.contains(target) && target !== outerForm) return;
		persistChoice('submit');
	};

	const onModalKeyDown = (e: KeyboardEvent) => {
		if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) {
			return;
		}
		const target = e.target instanceof Element ? e.target : null;
		if (!target) return;
		if (target.matches('textarea, [data-ap-edit-account-reconcile-toggle]')) return;
		const btn = target.closest('button, [role="button"]');
		if (btn) {
			const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
			if (
				txt !== 'save' &&
				txt !== 'saving...' &&
				!(btn instanceof HTMLButtonElement && btn.type === 'submit' && txt !== 'cancel')
			) {
				return;
			}
		}
		persistChoice('enter');
	};

	// Delegate on modal (not the initial saveBtn instance) so Ember re-renders replacing the button,
	// aria-disabled styling on Save, and Enter-key submits without a <form> all persist reliably.
	modal.addEventListener('click', onModalClick, true);
	modal.addEventListener('submit', onModalSubmit, true);
	modal.addEventListener('keydown', onModalKeyDown, true);
	if (outerForm && outerForm !== modal) {
		outerForm.addEventListener('submit', onModalSubmit, true);
	}

	activeEditModalEl = modal;
	activeEditModalAccountId = accountId;
	detachEditModalListeners = () => {
		modal.removeEventListener('click', onModalClick, true);
		modal.removeEventListener('submit', onModalSubmit, true);
		modal.removeEventListener('keydown', onModalKeyDown, true);
		if (outerForm && outerForm !== modal) {
			outerForm.removeEventListener('submit', onModalSubmit, true);
		}
	};
}

const BUDGET_ROUTE_PATH_RE =
	/^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/|$)/i;

function isBudgetRoute(): boolean {
	if (typeof window === 'undefined') return false;
	return BUDGET_ROUTE_PATH_RE.test(window.location.pathname);
}

function isMissingAllAccountsButton(): boolean {
	if (!isAllAccountsRoute() || !settingsService.enableBulkReconcile) return false;
	if (
		reconcileStore.walkthroughStatus !== 'idle' &&
		reconcileStore.walkthroughStatus !== 'completed'
	) {
		return false;
	}
	if (reconcileStore.eligibleCount <= 0) return false;
	const actionsEl = document.querySelector<HTMLElement>('.accounts-header-actions');
	if (!actionsEl || actionsEl.querySelector('.accounts-header-reconcile')) return false;
	return !actionsEl.querySelector('[data-ap-bulk-reconcile-btn="true"]');
}

export function syncReconcileDom(): void {
	if (typeof document === 'undefined') return;
	const isWalkthroughActive =
		reconcileStore.walkthroughStatus === 'navigating' ||
		reconcileStore.walkthroughStatus === 'awaiting_reconcile' ||
		reconcileStore.walkthroughStatus === 'paused';
	document.documentElement.classList.toggle('ap-bulk-reconcile-active', isWalkthroughActive);
	ensureNativeReconcileStyles();
	attachDomObservers();
	if (reconcileStore.accountList.length === 0 && isBudgetRoute()) {
		reconcileStore.requestSummaryIfEmpty(window.location.pathname);
	}
	syncSidebarAccountDots();
	syncAllAccountsSidebarBadge();
	syncAllAccountsHeaderButton();
	syncEditAccountModal();
}

const EXTENSION_RECONCILE_SELECTOR =
	'[data-ap-reconcile-dot], [data-ap-reconcile-badge], [data-ap-bulk-reconcile-btn], [data-ap-edit-account-reconcile]';

function isExtensionManagedReconcileNode(node: Node | null): boolean {
	const el = node instanceof Element ? node : (node?.parentElement ?? null);
	if (!el) return false;
	return (
		el.matches(EXTENSION_RECONCILE_SELECTOR) || el.closest(EXTENSION_RECONCILE_SELECTOR) !== null
	);
}

function hasNonExtensionMutation(mutations: MutationRecord[]): boolean {
	for (const mutation of mutations) {
		if (isExtensionManagedReconcileNode(mutation.target)) {
			continue;
		}
		if (mutation.type === 'childList') {
			const changedNodes = [
				...Array.from(mutation.addedNodes),
				...Array.from(mutation.removedNodes)
			];
			if (
				changedNodes.length > 0 &&
				changedNodes.every((n) => isExtensionManagedReconcileNode(n))
			) {
				continue;
			}
		}
		return true;
	}
	return false;
}

let started = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let observedSidebar: Element | null = null;
let observedHeader: Element | null = null;
let sidebarObserver: MutationObserver | null = null;
let headerObserver: MutationObserver | null = null;
let modalObserver: MutationObserver | null = null;
let editClickListenerAttached = false;

const MODAL_CANDIDATE_SELECTOR = '.modal-overlay, [role="dialog"], .modal-popup, .modal';

function nodeInvolvesModalOverlay(node: Node): boolean {
	if (!(node instanceof Element)) return false;
	return (
		node.matches(MODAL_CANDIDATE_SELECTOR) || node.querySelector(MODAL_CANDIDATE_SELECTOR) !== null
	);
}

function handleDocumentClickForEditAccount(e: MouseEvent): void {
	const target =
		e.target instanceof Element
			? e.target
			: e.target instanceof Node
				? e.target.parentElement
				: null;
	if (!target) return;

	const row = target.closest<HTMLElement>('.nav-account-row');
	if (row) {
		const href =
			row.getAttribute('href') ||
			row.querySelector('a')?.getAttribute('href') ||
			row.closest('a')?.getAttribute('href') ||
			'';
		const match = href.match(ACCOUNT_HREF_RE);
		const accountId = (match ? match[1] : '') || row.getAttribute('data-account-id') || '';
		if (accountId) {
			lastEditedAccountId = accountId;
			lastEditedAccountAt = Date.now();
			scheduleDomSync();
		}
		return;
	}

	if (target.closest('.accounts-header')) {
		const match = window.location.pathname.match(ACCOUNT_HREF_RE);
		if (match) {
			lastEditedAccountId = match[1];
			lastEditedAccountAt = Date.now();
			scheduleDomSync();
		}
	}
}

function scheduleDomSync(): void {
	if (syncTimer) return;
	syncTimer = setTimeout(() => {
		syncTimer = null;
		attachDomObservers();
		syncReconcileDom();
	}, 60);
}

export function hasReconcileDomTargetsChanged(): boolean {
	if (typeof document === 'undefined') return false;
	return (
		document.querySelector('.sidebar') !== observedSidebar ||
		document.querySelector('.accounts-header') !== observedHeader ||
		(isBudgetRoute() && reconcileStore.shouldRetryEmptySummary(window.location.pathname)) ||
		isMissingAllAccountsButton()
	);
}

function attachDomObservers(): void {
	const sidebar = document.querySelector('.sidebar');
	if (sidebar !== observedSidebar) {
		sidebarObserver?.disconnect();
		observedSidebar = sidebar;
		if (sidebar) {
			sidebarObserver = new MutationObserver((mutations) => {
				if (hasNonExtensionMutation(mutations)) {
					scheduleDomSync();
				}
			});
			sidebarObserver.observe(sidebar, { childList: true, subtree: true });
		}
	}

	const header = document.querySelector('.accounts-header');
	if (header !== observedHeader) {
		headerObserver?.disconnect();
		observedHeader = header;
		if (header) {
			headerObserver = new MutationObserver((mutations) => {
				if (hasNonExtensionMutation(mutations)) {
					scheduleDomSync();
				}
			});
			headerObserver.observe(header, { childList: true, subtree: true });
		}
	}
	if (!modalObserver && document.body) {
		modalObserver = new MutationObserver((mutations) => {
			const apContainer = document.getElementById('ynab-advanced-plan-container');
			for (const mutation of mutations) {
				if (apContainer && apContainer.contains(mutation.target)) continue;
				if (isExtensionManagedReconcileNode(mutation.target)) continue;
				if (mutation.type === 'attributes') {
					if (
						mutation.target instanceof Element &&
						mutation.target.matches(MODAL_CANDIDATE_SELECTOR)
					) {
						scheduleDomSync();
						return;
					}
					continue;
				}
				if (mutation.type === 'childList') {
					const changedNodes = [
						...Array.from(mutation.addedNodes),
						...Array.from(mutation.removedNodes)
					];
					if (
						changedNodes.some(
							(n) =>
								(!apContainer || !apContainer.contains(n)) &&
								!isExtensionManagedReconcileNode(n) &&
								nodeInvolvesModalOverlay(n)
						)
					) {
						scheduleDomSync();
						return;
					}
				}
			}
		});
		modalObserver.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['class']
		});
	}

	if (!editClickListenerAttached) {
		editClickListenerAttached = true;
		document.addEventListener('click', handleDocumentClickForEditAccount, true);
	}
}

export function startReconcileDomSync(): () => void {
	if (started) return () => {};
	started = true;

	ensureNativeReconcileStyles();
	attachDomObservers();
	syncReconcileDom();

	const stopEffects = $effect.root(() => {
		$effect(() => {
			void reconcileStore.accountList;
			void reconcileStore.eligibleCount;
			void reconcileStore.walkthroughStatus;
			void settingsService.showReconcileIndicator;
			void settingsService.enableBulkReconcile;
			void settingsService.reconcileIncludeTracking;
			void settingsService.reconcileExcludedAccountIds;
			syncReconcileDom();
		});
	});

	return () => {
		started = false;
		stopEffects();
		document.documentElement.classList.remove('ap-bulk-reconcile-active');
		sidebarObserver?.disconnect();
		headerObserver?.disconnect();
		modalObserver?.disconnect();
		if (editClickListenerAttached) {
			editClickListenerAttached = false;
			document.removeEventListener('click', handleDocumentClickForEditAccount, true);
		}
		clearEditModalState();
		observedSidebar = null;
		observedHeader = null;
		modalObserver = null;
		if (syncTimer) {
			clearTimeout(syncTimer);
			syncTimer = null;
		}
	};
}
