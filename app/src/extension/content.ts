// ─── Singleton guard ─────────────────────────────────────────────────────────
// Chrome can re-run a content script on SPA navigation events that match the
// manifest `matches` pattern. Throwing here on a duplicate prevents any further
// module-level code from executing — no BudgetRepository, no Svelte mount,
// no event listeners — eliminating the "two parallel instances" behaviour seen
// in Chrome DevTools where every log entry appeared twice simultaneously.
const _CONTENT_GUARD = '__ynab_ap_content_loaded__';
if ((window as any)[_CONTENT_GUARD]) {
	throw new Error('[Advanced Plan] Duplicate content script instance — aborting safely.');
}
(window as any)[_CONTENT_GUARD] = true;

import { mount } from 'svelte';
import ExtensionApp from './ExtensionApp.svelte';

const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';

// Selectors — mirroring Toolkit for YNAB's approach
const CONTAINER_ID = 'ynab-advanced-plan-container';
const NAV_ID = 'ynab-advanced-plan-nav';
const NAVLINK_CLASS = 'navlink-advanced-plan';
const NATIVE_NAVLINK_CLASSES = ['navlink-budget', 'navlink-reports', 'navlink-accounts'];
const YNAB_CONTENT_SELECTOR = '.ynab-u.content';

let hasEditsInSession = false;
let fallbackReloadTimeout: any = null;
let originalUrlPath = '';
let initialUrlHadHash = window.location.hash.includes('advanced');
if (initialUrlHadHash) {
	window.history.replaceState(null, '', window.location.pathname + window.location.search);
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
injectPageScript();

// ─── 1b. Inject Svelte component CSS into YNAB's <head> ──────────────────────
// Since we mount directly into the real DOM (no Shadow DOM), the compiled
// content.css must be injected into <head> so YNAB's page sees it.
function injectExtensionCSS() {
	if (document.getElementById('ynab-mm-styles')) return;
	const link = document.createElement('link');
	link.id = 'ynab-mm-styles';
	link.rel = 'stylesheet';
	link.href = chrome.runtime.getURL('content.css') + '?v=' + Date.now();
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
	// Use the Advanced Plan logo SVG icon matching the sidebar reference
	a.innerHTML = `
		<svg class="ynab-new-icon" width="24" height="20" viewBox="0 0 170 114" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
			<rect x="41" y="12" width="73" height="22" rx="11" stroke="currentColor" stroke-width="8.5" stroke-linejoin="round" />
			<path d="M 13 50 H 106 C 108 50 108 52 107 54 L 98 68 C 97 70 95 72 92 72 H 13 C 7 72 2 67 2 61 C 2 55 7 50 13 50 Z" stroke="currentColor" stroke-width="8.5" stroke-linejoin="round" />
			<line x1="73.5" y1="50" x2="73.5" y2="72" stroke="currentColor" stroke-width="8.5" />
			<path d="M 32 88 H 82" stroke="currentColor" stroke-width="8.5" stroke-linecap="round" />
			<path d="M 116 88 H 135" stroke="currentColor" stroke-width="8.5" stroke-linecap="round" />
			<path d="M 21 99 C 21 92.9 25.9 88 32 88" stroke="currentColor" stroke-width="8.5" />
			<path d="M 21 99 C 21 105.1 25.9 110 32 110 H 135 C 141.1 110 146 105.1 146 99 C 146 92.9 141.1 88 135 88" stroke="currentColor" stroke-width="8.5" />
			<path d="M 82 110 C 94 110 108 68 122 27 L 110 28 L 167 3 L 162 61 L 150 42 C 136 66 124 96 115 110" stroke="currentColor" stroke-width="8.5" stroke-linejoin="round" stroke-linecap="round" />
		</svg>
		<div class="navlink-label">Advanced Plan</div>
	`;

	li.appendChild(a);
	li.addEventListener('click', activateMultiMonth);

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

function handleNativeNavClick(e: Event) {
	// Clean up listeners
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		const el = document.querySelector(`.${cls}`);
		el?.removeEventListener('click', handleNativeNavClick, { capture: true });
	});
	document.querySelectorAll('.nav-account-row').forEach((el) => {
		el.removeEventListener('click', handleNativeNavClick, { capture: true });
	});

	const target = e.currentTarget as HTMLElement | null;
	const isBudgetLink = target && target.classList.contains('navlink-budget');

	if (isBudgetLink) {
		e.preventDefault();
		e.stopPropagation();
		deactivateMultiMonth(true);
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
		const accountHref = isAccountRow ? (target as HTMLElement).getAttribute('href') : null;

		if (isAccountRow && accountHref) {
			e.preventDefault();
			e.stopPropagation();
		}

		deactivateMultiMonth(false);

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

	// Hide native content (first child) — exactly as Toolkit does
	const nativeContent = contentArea.children[0] as HTMLElement | undefined;
	if (nativeContent && nativeContent.id !== CONTAINER_ID) {
		nativeContent.style.display = 'none';
	}

	// Show our container
	const container = document.getElementById(CONTAINER_ID);
	if (container) {
		container.style.visibility = 'visible';
		container.style.pointerEvents = 'auto';
		container.style.zIndex = '30';
	}

	// Update active nav state
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		const el = document.querySelector(`.${cls}`);
		el?.classList.remove('active');
		el?.querySelector('a')?.classList.remove('active');
	});
	const navLink = document.getElementById(NAV_ID);
	navLink?.classList.add('active');
	navLink?.querySelector('a')?.classList.add('active');

	// Ember only clears is-selected on account rows during a real route transition.
	// Since we overlay Advanced Plan without a transition (just replaceState),
	// Ember never fires that logic — so strip the class manually here.
	document.querySelectorAll<HTMLElement>('.nav-account-row.is-selected').forEach((el) => {
		el.classList.remove('is-selected');
	});

	// Register deactivation handlers in capture phase to intercept before Ember's router click handlers
	NATIVE_NAVLINK_CLASSES.forEach((cls) => {
		const el = document.querySelector(`.${cls}`);
		if (el) {
			el.addEventListener('click', handleNativeNavClick, { capture: true });
		}
	});
	// Also handle account rows in the sidebar
	document.querySelectorAll('.nav-account-row').forEach((el) => {
		el.addEventListener('click', handleNativeNavClick, { capture: true });
	});

	// console.log('[Advanced Plan] Activated advanced plan view.');
	window.postMessage({ namespace: NAMESPACE, type: 'ACTIVATED' }, '*');

	// Save original URL path (fallback to Plan link href if not already set or if reload happened on the hash)
	if (!window.location.hash.includes('advanced')) {
		originalUrlPath = window.location.pathname + window.location.search;
	} else if (!originalUrlPath) {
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
function deactivateMultiMonth(shouldTransitionToBudget = false) {
	const contentArea = document.querySelector<HTMLElement>(YNAB_CONTENT_SELECTOR);
	if (!contentArea) return;

	// Restore native content visibility
	const nativeContent = contentArea.children[0] as HTMLElement | undefined;
	if (nativeContent && nativeContent.id !== CONTAINER_ID) {
		nativeContent.style.display = '';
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

	// Add active state back to native Plan link if budget pathname matches
	if (window.location.pathname.includes('/budget')) {
		const el = document.querySelector('.navlink-budget');
		el?.classList.add('active');
		el?.querySelector('a')?.classList.add('active');
	}

	// Always clear the #advanced hash immediately so the 500ms polling loop
	// cannot see hasHash=true / isActive=false and snap back to Advanced Plan.
	updateHash(false);

	// Extract target month if we need to transition to it
	let targetMonth = '';
	if (shouldTransitionToBudget) {
		// Set browser URL pathname back to originalUrlPath BEFORE triggering transition
		// This ensures Ember's router sees a different URL and executes the transition.
		if (originalUrlPath) {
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
		'*'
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
					window.postMessage(
						{
							namespace: NAMESPACE,
							type: 'BUDGET_SWITCH_STARTING',
							payload: { budgetId: pathMatch[1] }
						},
						'*'
					);
				}
			}
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan] Failed to parse budget ID from URL in invoke:`,
			e
		);
	}

	const hasHash = window.location.hash.includes('advanced') || initialUrlHadHash;
	const navLink = document.getElementById(NAV_ID);
	const isActive = navLink?.classList.contains('active');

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

function getTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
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

		injectExtensionCSS();
		invoke();
		// Keep polling every 500ms to handle SPA route changes that re-render the nav
		setInterval(invoke, 500);

		try {
			const origPushState = history.pushState;
			history.pushState = function (...args) {
				const ret = origPushState.apply(this, args);
				invoke();
				return ret;
			};
			const origReplaceState = history.replaceState;
			history.replaceState = function (...args) {
				const ret = origReplaceState.apply(this, args);
				invoke();
				return ret;
			};
		} catch {}

		window.addEventListener('popstate', invoke);
		window.addEventListener('hashchange', invoke);
		return true;
	}
	return false;
}

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
	chrome.storage.local.get({ enabled: true }, (result) => {
		if (!result.enabled) {
			// console.log('[Advanced Plan] Extension is disabled via popup menu. Injection cancelled.');
			return;
		}
		runInit();
	});
} else {
	runInit();
}

function runInit() {
	if (!initExtension()) {
		// console.log('[Advanced Plan] Waiting for YNAB to load...');
		const observer = new MutationObserver((_mutations, obs) => {
			if (initExtension()) {
				obs.disconnect();
			}
		});
		observer.observe(document.documentElement, { childList: true, subtree: true });
	}
}

// ─── 8. Secure postMessage bridge (page_script.js → content script) ──────────
window.addEventListener('ynab-db-mutated', () => {
	console.warn(
		`[${getTimestamp()}] [Advanced Plan content.ts] Debug ynab-db-mutated event received!`
	);
});

window.addEventListener('message', (event) => {
	if (!event.data || event.data.namespace !== NAMESPACE) {
		return;
	}
	const { type, success } = event.data;
	if (type === 'SYNC_DELTA_SUCCESS') {
		hasEditsInSession = true;
	} else if (type === 'TRIGGER_NATIVE_REFRESH_RESULT') {
		if (fallbackReloadTimeout) {
			clearTimeout(fallbackReloadTimeout);
			fallbackReloadTimeout = null;
		}
		if (success) {
			// console.log('[Advanced Plan] YNAB app successfully performed native soft sync/refresh.');
		} else {
			// console.log('[Advanced Plan] YNAB app failed to perform soft sync/refresh. Page reload is disabled (on hold).');
			// window.location.reload();
		}
	}
	const customEvent = new CustomEvent('YNAB_EXT_MESSAGE', { detail: event.data });
	window.dispatchEvent(customEvent);
});
