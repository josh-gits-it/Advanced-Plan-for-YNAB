import {
	formatAccountTooltip,
	isAccountEligibleForReconcile,
	reconcileStore
} from '$lib/services/reconcileStore.svelte';
import { settingsService } from '$lib/services/settingsService.svelte';

const STYLE_ID = 'ynab-ap-reconcile-native-styles';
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
			box-shadow: 0 0 0 1px color-mix(in srgb, var(--sidebarBackground, #1c1f58) 65%, transparent);
			pointer-events: none;
			transition: opacity 0.15s ease, background-color 0.15s ease;
		}

		.nav-account-row:hover .nav-account-icons-left > [data-ap-reconcile-dot="true"] {
			opacity: 0;
		}

		.ap-reconcile-dot[data-status="matched"] {
			background-color: var(--statusPositive, #77ba21);
		}

		.ap-reconcile-dot[data-status="attention"] {
			background-color: var(--statusWarning, #f6c91d);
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
			border: 1px solid rgba(255, 255, 255, 0.16);
			background: var(--sidebarButtonSecondaryBackground, rgba(255, 255, 255, 0.12));
			color: var(--sidebarLabelPrimary, #ffffff);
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
			background: var(--sidebarButtonTertiaryBackground, rgba(255, 255, 255, 0.24));
			border-color: rgba(255, 255, 255, 0.3);
		}

		.sidebar .navlink-accounts a .ap-all-accounts-reconcile-badge:focus-visible {
			outline: 2px solid var(--sidebarLabelPrimary, #ffffff);
			outline-offset: 1px;
		}

		.ap-all-accounts-badge-dot {
			width: 6px;
			height: 6px;
			border-radius: 9999px;
			flex-shrink: 0;
		}

		.ap-all-accounts-badge-dot[data-status="matched"] {
			background-color: var(--statusPositive, #77ba21);
		}

		.ap-all-accounts-badge-dot[data-status="attention"] {
			background-color: var(--statusWarning, #f6c91d);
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
			background: rgba(255, 255, 255, 0.22);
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

function syncSidebarAccountDots(): void {
	const rows = document.querySelectorAll<HTMLElement>('.nav-account-row');
	const showIndicator = settingsService.showReconcileIndicator;
	const includeTracking = settingsService.reconcileIncludeTracking;
	const accountsById = reconcileStore.accountsById;

	for (const row of Array.from(rows)) {
		const existingDot = row.querySelector<HTMLElement>('[data-ap-reconcile-dot="true"]');
		const leftSlot = row.querySelector<HTMLElement>('.nav-account-icons-left');
		if (!leftSlot) {
			if (existingDot) {
				existingDot.remove();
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
				existingDot.remove();
			}
			continue;
		}

		const status = acc.bankBalanceMatchesCleared ? 'matched' : 'attention';
		const tooltip = formatAccountTooltip(acc);
		const dot = existingDot ?? document.createElement('span');

		if (!existingDot) {
			dot.className = 'ap-reconcile-dot';
			dot.setAttribute('data-ap-reconcile-dot', 'true');
			dot.setAttribute('role', 'img');
		}
		if (dot.parentElement !== leftSlot) {
			leftSlot.appendChild(dot);
		}
		if (dot.getAttribute('data-status') !== status) {
			dot.setAttribute('data-status', status);
		}
		if (dot.getAttribute('title') !== tooltip) {
			dot.setAttribute('title', tooltip);
			dot.setAttribute('aria-label', tooltip);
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

export function syncReconcileDom(): void {
	if (typeof document === 'undefined') return;
	const isWalkthroughActive =
		reconcileStore.walkthroughStatus === 'navigating' ||
		reconcileStore.walkthroughStatus === 'awaiting_reconcile' ||
		reconcileStore.walkthroughStatus === 'paused';
	document.documentElement.classList.toggle('ap-bulk-reconcile-active', isWalkthroughActive);
	ensureNativeReconcileStyles();
	syncSidebarAccountDots();
	syncAllAccountsSidebarBadge();
	syncAllAccountsHeaderButton();
}

let started = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let observedSidebar: Element | null = null;
let observedHeader: Element | null = null;
let sidebarObserver: MutationObserver | null = null;
let headerObserver: MutationObserver | null = null;

function scheduleDomSync(): void {
	if (syncTimer) return;
	syncTimer = setTimeout(() => {
		syncTimer = null;
		attachDomObservers();
		syncReconcileDom();
	}, 60);
}

function attachDomObservers(): void {
	const sidebar = document.querySelector('.sidebar');
	if (sidebar && sidebar !== observedSidebar) {
		sidebarObserver?.disconnect();
		observedSidebar = sidebar;
		sidebarObserver = new MutationObserver(() => scheduleDomSync());
		sidebarObserver.observe(sidebar, { childList: true, subtree: true });
	}

	const header = document.querySelector('.accounts-header');
	if (header !== observedHeader) {
		headerObserver?.disconnect();
		observedHeader = header;
		if (header) {
			headerObserver = new MutationObserver(() => scheduleDomSync());
			headerObserver.observe(header, { childList: true, subtree: true });
		}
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
			syncReconcileDom();
		});
	});

	return () => {
		started = false;
		stopEffects();
		document.documentElement.classList.remove('ap-bulk-reconcile-active');
		sidebarObserver?.disconnect();
		headerObserver?.disconnect();
		observedSidebar = null;
		observedHeader = null;
		if (syncTimer) {
			clearTimeout(syncTimer);
			syncTimer = null;
		}
	};
}
