import { mount } from 'svelte';
import { createBrandMarkSvgElement } from '$lib/branding/brandMark';
import { emitBridgeMessage, type BridgeMessageDetail } from '$lib/services/bridgeBus';
import { getTimestamp } from '$lib/utils';
import ExtensionApp from './ExtensionApp.svelte';

const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';

// Selectors — mirroring Toolkit for YNAB's approach
const CONTAINER_ID = 'ynab-advanced-plan-container';
const NAV_ID = 'ynab-advanced-plan-nav';
const NAVLINK_CLASS = 'navlink-advanced-plan';
const OTHER_NAVLINK_SELECTOR = `.navlink:not(#${NAV_ID})`;
const YNAB_CONTENT_SELECTOR = '.ynab-u.content';

let hasEditsInSession = false;
let originalUrlPath = '';
let savedNativeDocumentTitle = '';
let initialUrlHadHash = window.location.hash.includes('advanced');
if (initialUrlHadHash) {
	window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

function getAdvancedPlanDocumentTitle(): string {
	const currentTitle = savedNativeDocumentTitle || document.title || '';
	const parts = currentTitle.split(' | ');
	if (parts.length >= 2) {
		return ['Advanced Plan', ...parts.slice(1)].join(' | ');
	}
	return 'Advanced Plan | YNAB';
}

function syncDocumentTitle(active: boolean) {
	if (active) {
		if (!document.title.startsWith('Advanced Plan')) {
			savedNativeDocumentTitle = document.title;
		}
		const targetTitle = getAdvancedPlanDocumentTitle();
		if (document.title !== targetTitle) {
			document.title = targetTitle;
		}
	} else if (savedNativeDocumentTitle && document.title.startsWith('Advanced Plan')) {
		document.title = savedNativeDocumentTitle;
	}
}

function updateHash(active: boolean, targetHref?: string) {
	const currentHash = window.location.hash;
	const hasHash = currentHash.includes('advanced');
	if (active) {
		const url = new URL(window.location.href);
		if (targetHref) {
			const targetUrl = new URL(targetHref, window.location.origin);
			url.pathname = targetUrl.pathname;
		}
		url.hash = 'advanced';
		if (window.location.pathname + window.location.hash !== url.pathname + url.hash) {
			window.history.replaceState(null, '', url.toString());
		}
	} else if (!active && hasHash) {
		const url = new URL(window.location.href);
		url.hash = '';
		window.history.replaceState(null, '', url.toString());
	}
}

// ─── 1. Inject the page_script.js context bridge ────────────────────────────
function injectPageScript() {
	if (document.getElementById('ynab-mm-page-script')) return;
	const script = document.createElement('script');
	script.id = 'ynab-mm-page-script';
	script.src = chrome.runtime.getURL('page_script.js');
	script.type = 'module';
	script.onload = () => script.remove();
	(document.head || document.documentElement).appendChild(script);
}

// ─── 1b. Inject Svelte component CSS into YNAB's <head> ──────────────────────
// Since we mount directly into the real DOM (no Shadow DOM), the compiled
// content.css must be injected into <head> so YNAB's page sees it.
function injectExtensionCSS() {
	if (document.getElementById('ynab-mm-styles')) return;
	const link = document.createElement('link');
	link.id = 'ynab-mm-styles';
	link.rel = 'stylesheet';
	link.href = chrome.runtime.getURL('content.css');
	document.head.appendChild(link);
}

// ─── 2. Inject our nav <li> into .nav-main ──────────────────────────────────
function injectNavLink() {
	if (document.getElementById(NAV_ID)) return;

	const budgetLink = document.querySelector('.navlink-budget');
	if (!budgetLink) return;

	// Build navlink <li> from scratch (exactly how the Toolkit does it)
	const li = document.createElement('li');
	li.id = NAV_ID;
	li.className = `navlink ${NAVLINK_CLASS}`;

	const a = document.createElement('a');
	// Use the canonical solid monochrome Advanced Plan mark matching YNAB's filled sidebar icons
	const svg = createBrandMarkSvgElement({
		variant: 'monochrome-solid',
		width: 24,
		height: 16,
		className: 'ynab-new-icon',
		idPrefix: 'ynab-ap-sidebar'
	});

	const labelDiv = document.createElement('div');
	labelDiv.className = 'navlink-label';
	labelDiv.textContent = 'Advanced Plan';

	a.append(svg, labelDiv);

	li.appendChild(a);
	// A real href makes the link keyboard-focusable and exposes link semantics to assistive tech.
	// Enter on a focused link fires 'click', so keyboard activation needs no extra handler.
	a.href = '#advanced';
	a.setAttribute('aria-label', 'Advanced Plan');
	a.addEventListener('click', (e) => {
		e.preventDefault(); // Hash/URL state is managed by activateMultiMonth() -> updateHash()
		activateMultiMonth();
	});

	// Insert immediately after .navlink-budget (before Reflect/Reports)
	if (budgetLink.nextSibling) {
		budgetLink.parentNode?.insertBefore(li, budgetLink.nextSibling);
	} else {
		budgetLink.parentNode?.appendChild(li);
	}

	console.log(`[${getTimestamp()}] [Advanced Plan] Nav link injected.`);
}

// ─── 3. Inject our app container inside .ynab-u.content ─────────────────────
// Mirrors exactly how Toolkit appends its React container to .ynab-u.content
function injectContentContainer() {
	if (document.getElementById(CONTAINER_ID)) return;

	const contentArea = document.querySelector<HTMLElement>(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;

	// Force the parent to relative so our absolute container fits it exactly
	if (getComputedStyle(contentArea).position === 'static') {
		contentArea.style.position = 'relative';
	}

	const div = document.createElement('div');
	div.id = CONTAINER_ID;
	div.style.cssText =
		'visibility:hidden;position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;pointer-events:none;z-index:-1000;';

	contentArea.appendChild(div);

	// Mount Svelte app directly — no Shadow DOM (same approach as Toolkit's React root)
	mount(ExtensionApp, { target: div });

	console.log(
		`[${getTimestamp()}] [Advanced Plan] Content container injected and Svelte app mounted.`
	);
}

function registerDeactivationListeners() {
	document.querySelectorAll(OTHER_NAVLINK_SELECTOR).forEach((el) => {
		el.addEventListener('click', handleNativeNavClick, { capture: true });
	});
	document.querySelectorAll('.nav-account-row').forEach((el) => {
		el.addEventListener('click', handleNativeNavClick, { capture: true });
	});
}

function removeDeactivationListeners() {
	document.querySelectorAll(OTHER_NAVLINK_SELECTOR).forEach((el) => {
		el.removeEventListener('click', handleNativeNavClick, { capture: true });
	});
	document.querySelectorAll('.nav-account-row').forEach((el) => {
		el.removeEventListener('click', handleNativeNavClick, { capture: true });
	});
}

function isToolkitNavElement(el: Element | null): boolean {
	if (!el) return false;
	return (
		el.classList.contains('tk-react-reports-link') ||
		el.classList.contains('tk-navlink-reports-link') ||
		el.id === 'tk-react-reports-link' ||
		el.id === 'tk-navlink-reports-link' ||
		!!el.querySelector('.tk-react-reports-link, .tk-navlink-reports-link, .tk-navlink')
	);
}

function getToolkitReportsContainer(): HTMLElement | null {
	return (
		document.getElementById('toolkit-reports') || document.getElementById('ynab-toolkit-reports')
	);
}

function handleNativeNavClick(e: Event) {
	removeDeactivationListeners();

	const target = e.currentTarget as HTMLElement | null;
	const isBudgetLink = target && target.classList.contains('navlink-budget');
	const isToolkitLink = isToolkitNavElement(target);

	if (isBudgetLink) {
		e.preventDefault();
		e.stopPropagation();
		deactivateMultiMonth(true, false);
	} else {
		// For account row clicks we must take full ownership of navigation.
		// Ember's internal router still thinks it is on whatever route was active
		// when the user first opened Advanced Plan, so a normal click would be a
		// silent no-op ("already there"). We therefore:
		//  1. Prevent Ember's click handler from firing at all.
		//  2. Deactivate (which clears the #advanced hash and shows native content).
		//  3. pushState the target account URL so the address bar is correct.
		//  4. Dispatch a PopStateEvent so Ember's router listener re-evaluates the
		//     URL and performs a real transition, resetting is-selected.
		const isAccountRow = target?.classList.contains('nav-account-row') ?? false;
		const rawAccountHref = isAccountRow ? (target as HTMLElement).getAttribute('href') : null;
		const accountHref =
			rawAccountHref && rawAccountHref.startsWith('/') && !rawAccountHref.startsWith('//')
				? rawAccountHref
				: null;

		if (isAccountRow && accountHref) {
			e.preventDefault();
			e.stopPropagation();
		}

		deactivateMultiMonth(false, isToolkitLink);

		if (accountHref) {
			// Push the account URL so Ember's popstate handler sees a URL it hasn't
			// visited in this session (budget URL → accounts URL = genuine change).
			window.history.pushState(null, '', accountHref);
			window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
		}
	}
}

// ─── 4. Activate our view (hide YNAB content, show ours) ────────────────────
function activateMultiMonth() {
	const contentArea = document.querySelector<HTMLElement>(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;

	// Hide native YNAB content (first child) and hide Toolkit container if open
	contentArea.classList.add('ynab-advanced-plan-active');
	const nativeContent = contentArea.children[0] as HTMLElement | undefined;
	if (nativeContent && nativeContent.id !== CONTAINER_ID) {
		nativeContent.style.display = 'none';
	}
	const toolkitContainer = getToolkitReportsContainer();
	if (toolkitContainer) {
		toolkitContainer.style.display = 'none';
	}

	// Show our container
	const container = document.getElementById(CONTAINER_ID);
	if (container) {
		container.style.visibility = 'visible';
		container.style.pointerEvents = 'auto';
		container.style.zIndex = '30';
	}

	// Update active nav state across all other navlinks (native + Toolkit)
	document.querySelectorAll(OTHER_NAVLINK_SELECTOR).forEach((el) => {
		el.classList.remove('active');
		el.querySelector('a')?.classList.remove('active');
	});
	const navLink = document.getElementById(NAV_ID);
	navLink?.classList.add('active');
	navLink?.querySelector('a')?.classList.add('active');
	navLink?.querySelector('a')?.setAttribute('aria-current', 'page');

	// Ember only clears is-selected on account rows during a real route transition.
	// Since we overlay Advanced Plan without a transition (just replaceState),
	// Ember never fires that logic — so strip the class manually here.
	document.querySelectorAll<HTMLElement>('.nav-account-row.is-selected').forEach((el) => {
		el.classList.remove('is-selected');
	});

	// Register deactivation handlers in capture phase to intercept before Ember's or Toolkit's click handlers
	registerDeactivationListeners();

	syncDocumentTitle(true);

	// console.log('[Advanced Plan] Activated advanced plan view.');
	window.postMessage({ namespace: NAMESPACE, type: 'ACTIVATED' }, window.location.origin);
	emitBridgeMessage({ namespace: NAMESPACE, type: 'ACTIVATED' });

	// Save original URL path (fallback to Plan link href if not already set or if reload happened on the hash)
	if (
		!window.location.hash.includes('advanced') &&
		!window.location.pathname.includes('/toolkit-reports')
	) {
		originalUrlPath = window.location.pathname + window.location.search;
	} else if (!originalUrlPath || originalUrlPath.includes('/toolkit-reports')) {
		const planLink = document.querySelector<HTMLAnchorElement>('.navlink-budget a');
		if (planLink) {
			const href = planLink.getAttribute('href');
			if (href) {
				originalUrlPath = href;
			}
		}
	}
	if (!originalUrlPath) {
		originalUrlPath = '/budget';
	}

	// Force the URL path to the budget URL immediately (only if not already on a budget route)
	let targetHref = '';
	if (!window.location.pathname.includes('/budget')) {
		const planLink = document.querySelector<HTMLAnchorElement>('.navlink-budget a');
		if (planLink) {
			const href = planLink.getAttribute('href');
			if (href) {
				targetHref = href;
			}
		}
	}
	updateHash(true, targetHref || undefined);
}

// ─── 5. Deactivate — restore native content ──────────────────────────────────
function deactivateMultiMonth(shouldTransitionToBudget = false, isTransitioningToToolkit = false) {
	const contentArea = document.querySelector<HTMLElement>(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;

	contentArea.classList.remove('ynab-advanced-plan-active');
	const nativeContent = contentArea.children[0] as HTMLElement | undefined;
	const toolkitContainer = getToolkitReportsContainer();

	if (isTransitioningToToolkit) {
		// Toolkit Reports hides children[0] and renders into #toolkit-reports without resetting display:none
		if (nativeContent && nativeContent.id !== CONTAINER_ID) {
			nativeContent.style.display = 'none';
		}
		if (toolkitContainer) {
			toolkitContainer.style.display = '';
		}
	} else {
		if (nativeContent && nativeContent.id !== CONTAINER_ID) {
			nativeContent.style.display = '';
		}
		if (toolkitContainer) {
			toolkitContainer.style.display = 'none';
		}
	}

	// Hide ours
	const container = document.getElementById(CONTAINER_ID);
	if (container) {
		container.style.visibility = 'hidden';
		container.style.pointerEvents = 'none';
		container.style.zIndex = '-1000';
	}

	// Remove active state from our nav link
	const navLink = document.getElementById(NAV_ID);
	navLink?.classList.remove('active');
	navLink?.querySelector('a')?.classList.remove('active');
	navLink?.querySelector('a')?.removeAttribute('aria-current');

	// Add active state back to native Plan link only when explicitly returning to the Budget view
	if (shouldTransitionToBudget && window.location.pathname.includes('/budget')) {
		const el = document.querySelector('.navlink-budget');
		el?.classList.add('active');
		el?.querySelector('a')?.classList.add('active');
	}

	syncDocumentTitle(false);

	// Always clear the #advanced hash immediately so the 500ms polling loop
	// cannot see hasHash=true / isActive=false and snap back to Advanced Plan.
	updateHash(false);

	if (isTransitioningToToolkit) {
		return;
	}

	// Extract target month if we need to transition to it
	let targetMonth = '';
	if (shouldTransitionToBudget) {
		// Set browser URL pathname back to originalUrlPath BEFORE triggering transition
		// This ensures Ember's router sees a different URL and executes the transition.
		if (originalUrlPath && !originalUrlPath.includes('/toolkit-reports')) {
			window.history.replaceState(null, '', originalUrlPath);
		}

		const planLink = document.querySelector<HTMLAnchorElement>('.navlink-budget a');
		if (planLink) {
			const href = planLink.getAttribute('href');
			if (href) {
				const match = href.match(/\/budget\/(\d{6})/);
				if (match) {
					targetMonth = match[1];
				}
			}
		}
	}

	window.postMessage(
		{
			namespace: NAMESPACE,
			type: 'TRIGGER_NATIVE_REFRESH',
			payload: {
				targetMonth,
				hasEdits: hasEditsInSession
			}
		},
		window.location.origin
	);

	hasEditsInSession = false;
}

// ─── 6. Main injection loop (polling, handles SPA route changes) ─────────────
// Mirrors Toolkit's _waitForUserSettings poll approach
function invoke() {
	injectNavLink();
	injectContentContainer();

	// Dynamically update the active budget ID attribute on every poll to handle SPA navigation
	try {
		const pathMatch = window.location.pathname.match(
			/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i
		);
		if (pathMatch) {
			const currentAttr = document.documentElement.getAttribute('data-ynab-active-budget-id');
			if (currentAttr !== pathMatch[1]) {
				document.documentElement.setAttribute('data-ynab-active-budget-id', pathMatch[1]);
				console.log(
					`[${getTimestamp()}] [Advanced Plan] Dynamically updated data-ynab-active-budget-id attribute:`,
					pathMatch[1]
				);

				// Only post BUDGET_SWITCH_STARTING if switching FROM an existing budget!
				// On initial boot, currentAttr is null, so posting switch wipes the bootstrap cache!
				if (currentAttr) {
					const switchMessage = {
						namespace: NAMESPACE,
						type: 'BUDGET_SWITCH_STARTING',
						originator: 'content',
						payload: { budgetId: pathMatch[1] }
					};
					window.postMessage(switchMessage, window.location.origin);
					emitBridgeMessage(switchMessage);
				}
			}
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan] Failed to parse budget ID from URL in invoke:`,
			e
		);
	}

	const toolkitNavLink = document.querySelector<HTMLElement>(
		'.tk-react-reports-link, .tk-navlink-reports-link'
	);
	if (toolkitNavLink && !toolkitNavLink.hasAttribute('data-ap-tk-bound')) {
		toolkitNavLink.setAttribute('data-ap-tk-bound', 'true');
		toolkitNavLink.addEventListener(
			'click',
			() => {
				const tkContainer = getToolkitReportsContainer();
				if (tkContainer) {
					tkContainer.style.display = '';
				}
			},
			{ capture: true }
		);
	}

	const hasHash = window.location.hash.includes('advanced') || initialUrlHadHash;
	const navLink = document.getElementById(NAV_ID);
	const isActive = navLink?.classList.contains('active');

	// Keep deactivation listeners attached to any late-mounted navlinks (e.g., Toolkit Reports) and keep document.title synced while active
	if (isActive) {
		registerDeactivationListeners();
		syncDocumentTitle(true);

		// If another extension (like Toolkit Reports) took active state without triggering our capture listener, yield cleanly
		const toolkitLinkActive = toolkitNavLink?.classList.contains('active');
		if (toolkitLinkActive) {
			deactivateMultiMonth(false, true);
			return;
		}
	} else if (toolkitNavLink?.classList.contains('active')) {
		const tkContainer = getToolkitReportsContainer();
		if (tkContainer && tkContainer.style.display === 'none') {
			tkContainer.style.display = '';
		}
	}

	if (hasHash && navLink && !isActive) {
		initialUrlHadHash = false;
		const container = document.getElementById(CONTAINER_ID);
		if (container) {
			activateMultiMonth();
		}
	} else if (!hasHash && isActive) {
		if (window.location.pathname.includes('/budget')) {
			updateHash(true);
		} else {
			deactivateMultiMonth(false);
		}
	}
}

// ─── 7. Initialize ───────────────────────────────────────────────────────────
console.log(`[${getTimestamp()}] [Advanced Plan] Extension Content Script Loaded.`);

function initExtension(): boolean {
	// Check for YNAB's ember app root or the nav element we need
	const isReady = !!(
		document.querySelector('.ember-application') || document.querySelector('.nav-main')
	);
	if (isReady) {
		console.log(`[${getTimestamp()}] [Advanced Plan] YNAB app found, initializing UI...`);

		// Extract budget ID from URL pathname before page_script loads and before we rewrite the pathname
		try {
			const pathMatch = window.location.pathname.match(
				/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i
			);
			if (pathMatch) {
				document.documentElement.setAttribute('data-ynab-active-budget-id', pathMatch[1]);
				console.log(
					`[${getTimestamp()}] [Advanced Plan] Set data-ynab-active-budget-id attribute:`,
					pathMatch[1]
				);
			}
		} catch (e) {
			console.warn(`[${getTimestamp()}] [Advanced Plan] Failed to parse budget ID from URL:`, e);
		}

		injectPageScript();
		injectExtensionCSS();
		invoke();
		// Keep polling every 500ms to handle SPA route changes that re-render the nav (skip while tab is hidden)
		setInterval(() => {
			if (document.hidden) return;
			invoke();
		}, 500);

		window.addEventListener('popstate', invoke);
		window.addEventListener('hashchange', invoke);
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden) {
				invoke();
			}
		});
		return true;
	}
	return false;
}

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
	chrome.storage.local.get({ enabled: true }, (result) => {
		if (!result.enabled) {
			// Extension is disabled via popup menu. Do not inject or initialize.
			return;
		}
		runInit();
	});
} else {
	runInit();
}

const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let bridgeListenerAttached = false;

function handleBridgeWindowMessage(event: MessageEvent) {
	// Strict validation: source must be this window and origin must match
	if (event.source !== window || event.origin !== window.location.origin) {
		return;
	}
	if (!event.data || typeof event.data !== 'object' || event.data.namespace !== NAMESPACE) {
		return;
	}
	// Never self-reflect messages originated by content.ts (already emitted directly to bridgeBus)
	if ((event.data as { originator?: unknown }).originator === 'content') {
		return;
	}
	const { type, payload } = event.data as { type?: unknown; payload?: unknown };
	if (typeof type !== 'string' || !ALLOWED_BRIDGE_MESSAGE_TYPES.has(type)) {
		return;
	}
	if (type === 'BUDGET_SWITCH_STARTING') {
		const budgetId =
			payload && typeof payload === 'object'
				? (payload as { budgetId?: unknown }).budgetId
				: undefined;
		if (typeof budgetId !== 'string' || !STRICT_UUID_RE.test(budgetId)) {
			return;
		}
		// Sync the DOM attribute immediately so the 500ms invoke() poll does not redundantly re-post
		if (document.documentElement.getAttribute('data-ynab-active-budget-id') !== budgetId) {
			document.documentElement.setAttribute('data-ynab-active-budget-id', budgetId);
		}
	}
	if (type === 'APPLY_NATIVE_BATCH_WRITE_SUCCESS' || type === 'SYNC_DELTA_SUCCESS') {
		hasEditsInSession = true;
	}
	emitBridgeMessage(event.data as BridgeMessageDetail);
}

function attachBridgeListeners() {
	if (bridgeListenerAttached) return;
	bridgeListenerAttached = true;

	if (import.meta.env.DEV) {
		window.addEventListener('ynab-db-mutated', () => {
			console.warn(
				`[${getTimestamp()}] [Advanced Plan content.ts] Debug ynab-db-mutated event received!`
			);
		});
	}

	window.addEventListener('message', handleBridgeWindowMessage);
}

function runInit() {
	attachBridgeListeners();
	if (!initExtension()) {
		const observer = new MutationObserver((_mutations, obs) => {
			if (initExtension()) {
				obs.disconnect();
			}
		});
		observer.observe(document.documentElement, { childList: true, subtree: true });
	}
}

// ─── 8. Secure postMessage bridge (page_script.js → content script) ──────────
// Inbound message types from page_script.ts (ACTIVATED is outbound-only and emitted directly
// to bridgeBus; BUDGET_SWITCH_STARTING is bidirectional and guarded against self-reflection
// via originator: 'content' plus strict UUID validation).
const ALLOWED_BRIDGE_MESSAGE_TYPES = new Set([
	'PAGE_SCRIPT_READY',
	'BUDGET_SWITCH_STARTING',
	'BUDGET_DATA_RESPONSE',
	'BUDGET_DATA_ERROR',
	'GET_RECENT_MOVES_RESPONSE',
	'UNDO_REDO_STATE',
	'APPLY_NATIVE_BATCH_WRITE_SUCCESS',
	'APPLY_NATIVE_BATCH_WRITE_ERROR',
	'SYNC_DELTA_SUCCESS',
	'TRIGGER_NATIVE_REFRESH_RESULT',
	'INITIAL_USER_DATA'
]);
