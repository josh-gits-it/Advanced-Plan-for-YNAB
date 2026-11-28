// app/src/extension/bridge/navigationAndDiagnostics.ts

import {
	type EmberOwner,
	extractBudgetVersionFromPage,
	getEmberOwner,
	getErrorMessage,
	getErrorStack,
	getStoreService,
	getTimestamp,
	safeGet
} from './emberOwnerAndStore';

// Transaction jump highlight. Applied to native YNAB register rows, where our scoped
// --ynab-color-* tokens may be undefined, so fall back to YNAB's theme-aware caution token.
const TRANSACTION_HIGHLIGHT_BG =
	'color-mix(in srgb, var(--ynab-color-warning, var(--currencyCaution)) 40%, transparent)';

export function triggerNativeSync(): boolean {
	try {
		window.dispatchEvent(new Event('focus'));
		document.dispatchEvent(new Event('visibilitychange'));
		document.body.dispatchEvent(new Event('focus'));
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to dispatch events:`, e);
	}

	try {
		const owner = getEmberOwner();
		if (owner) {
			// Look up sync service
			const syncService =
				owner.lookup('service:ynab-sync') ||
				owner.lookup('service:sync') ||
				owner.lookup('service:ynab-sync-service') ||
				owner.lookup('service:sync-service') ||
				owner.lookup('service:syncManager') ||
				owner.lookup('service:sync-manager');

			if (syncService) {
				const syncMethod =
					syncService.syncBudgetData ||
					syncService.sync ||
					syncService.triggerSync ||
					syncService.syncBudget;

				if (typeof syncMethod === 'function') {
					syncMethod.call(syncService);
					return true;
				}
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to trigger native sync:`, e);
	}
	return false;
}

const SAFE_MONTH_PARAM_RE = /^\d{4}-\d{2}(-\d{2})?$|^\d{6}$/;

export function transitionToNativeMonth(monthParam: string): boolean {
	if (!monthParam || typeof monthParam !== 'string' || !SAFE_MONTH_PARAM_RE.test(monthParam)) {
		return false;
	}
	try {
		const owner = getEmberOwner();
		if (owner) {
			const router =
				owner.lookup('service:router') ||
				owner.lookup('service:ynab-router') ||
				owner.lookup('router:main');
			if (router) {
				const budgetVersionId = extractBudgetVersionFromPage();
				const targetUrl = budgetVersionId
					? `/${budgetVersionId}/budget/${monthParam}`
					: `/budget/${monthParam}`;

				if (typeof router.transitionTo === 'function') {
					// 1. Try URL transition (standard in modern Ember)
					try {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${targetUrl})...`
						);
						router.transitionTo(targetUrl);
						return true;
					} catch (e1) {
						console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] URL transition failed:`, e1);
					}

					// 2. Try route name transition by guessing based on current route prefix
					const budgetVersion = budgetVersionId || extractBudgetVersionFromPage();
					const currentRoute = router.currentRouteName || '';
					const prefix = currentRoute.split('.')[0] || 'collab';

					const routesToTry = [
						`${prefix}.budget.index`,
						`${prefix}.budget`,
						'budget.index',
						'budget'
					];

					for (const routeName of routesToTry) {
						try {
							if (budgetVersion && routeName.startsWith(prefix)) {
								console.log(
									`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${routeName}, ${budgetVersion}, ${monthParam})...`
								);
								router.transitionTo(routeName, budgetVersion, monthParam);
								return true;
							} else {
								console.log(
									`[${getTimestamp()}] [Advanced Plan Bridge] Attempting router.transitionTo(${routeName}, ${monthParam})...`
								);
								router.transitionTo(routeName, monthParam);
								return true;
							}
						} catch (err) {
							console.warn(
								`[${getTimestamp()}] [Advanced Plan Bridge] Route transition for ${routeName} failed:`,
								err
							);
						}
					}
				} else {
					console.error(
						`[${getTimestamp()}] [Advanced Plan Bridge] router.transitionTo is not a function:`,
						typeof router.transitionTo
					);
				}
			} else {
				console.error(
					`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate router service.`
				);
			}
		} else {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate Ember owner.`);
		}
	} catch (e) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Failed to transition native month:`,
			e
		);
	}
	return false;
}

export function refreshNativeRoute(): boolean {
	try {
		const owner = getEmberOwner();
		if (owner) {
			const router = owner.lookup('service:router') || owner.lookup('service:ynab-router');
			if (router && typeof router.refresh === 'function') {
				router.refresh();
				return true;
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to refresh native route:`, e);
	}
	return false;
}

export function findElementForTransaction(
	transactionId: string,
	owner: EmberOwner
): HTMLElement | null {
	const rows = document.querySelectorAll('.ynab-grid-body-row, .ynab-grid-row, tr');
	const viewRegistry =
		owner.lookup('-view-registry:main') || owner.lookup('service:-view-registry');
	if (!viewRegistry) return null;

	for (const row of Array.from(rows)) {
		let view: any = null;
		let currentEl: HTMLElement | null = row as HTMLElement;
		while (currentEl && !view) {
			if (currentEl.id) {
				view = viewRegistry[currentEl.id];
			}
			currentEl = currentEl.parentElement;
		}

		if (view) {
			const tx = view.transaction || safeGet(view, 'transaction');
			if (tx && (tx.id === transactionId || safeGet(tx, 'id') === transactionId)) {
				return row as HTMLElement;
			}
			const rowContent = view.row || safeGet(view, 'row');
			if (rowContent) {
				const rowTx = rowContent.transaction || safeGet(rowContent, 'transaction');
				if (rowTx && (rowTx.id === transactionId || safeGet(rowTx, 'id') === transactionId)) {
					return row as HTMLElement;
				}
				const rowContentTx = rowContent.content || safeGet(rowContent, 'content');
				if (
					rowContentTx &&
					(rowContentTx.id === transactionId || safeGet(rowContentTx, 'id') === transactionId)
				) {
					return row as HTMLElement;
				}
			}
		}
	}
	return null;
}

export function applySelectionAndScroll(owner: EmberOwner, transactionId: string) {
	try {
		const store = owner.lookup('service:store');
		let txRecord: any = null;
		if (store) {
			const txModelName =
				store.peekAll('be_transaction').length > 0 ? 'be_transaction' : 'transaction';
			txRecord = store.peekRecord(txModelName, transactionId);
		}

		// Update controller:accounts/account
		const accountController = owner.lookup('controller:accounts/account');
		if (accountController) {
			try {
				accountController.set('focusedTransactionId', transactionId);
			} catch (e) {}
			if (txRecord) {
				try {
					accountController.set('focusedTransaction', txRecord);
				} catch (e) {}
			}
			try {
				accountController.set('selectedTransactionId', transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountController.get('selectedTransactionIds');
				if (currentSelected && typeof currentSelected.clear === 'function') {
					currentSelected.clear();
					if (typeof currentSelected.addObject === 'function') {
						currentSelected.addObject(transactionId);
					} else if (typeof currentSelected.add === 'function') {
						currentSelected.add(transactionId);
					}
				} else {
					accountController.set('selectedTransactionIds', [transactionId]);
				}
			} catch (e) {}
		}

		// Update controller:accounts
		const accountsController = owner.lookup('controller:accounts');
		if (accountsController) {
			try {
				accountsController.set('focusedTransactionId', transactionId);
			} catch (e) {}
			try {
				accountsController.set('selectedTransactionId', transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountsController.get('selectedTransactionIds');
				if (currentSelected && typeof currentSelected.clear === 'function') {
					currentSelected.clear();
					if (typeof currentSelected.addObject === 'function') {
						currentSelected.addObject(transactionId);
					} else if (typeof currentSelected.add === 'function') {
						currentSelected.add(transactionId);
					}
				} else {
					accountsController.set('selectedTransactionIds', [transactionId]);
				}
			} catch (e) {}
		}

		// Find DOM element and scroll
		const el = findElementForTransaction(transactionId, owner);
		if (el) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction DOM element, scrolling into view:`,
				el
			);
			el.scrollIntoView({ behavior: 'smooth', block: 'center' });

			// Highlight effect
			const originalBg = el.style.backgroundColor;
			el.style.transition = 'background-color 0.5s ease';
			el.style.backgroundColor = TRANSACTION_HIGHLIGHT_BG;
			setTimeout(() => {
				el.style.backgroundColor = originalBg;
			}, 1500);
		}
	} catch (err) {
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Error in applySelectionAndScroll:`,
			err
		);
	}
}

export function findTransactionRecord(transactionId: string, owner: EmberOwner): unknown {
	// 1. Try YNAB's native database/EntityManager (from budget service)
	try {
		const budgetService = owner.lookup('service:budget');
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			const record =
				em.getTransactionById?.(transactionId) ||
				em.getSubTransactionById?.(transactionId) ||
				em.getScheduledTransactionById?.(transactionId) ||
				em.getScheduledSubTransactionById?.(transactionId);
			if (record) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record in EntityManager:`,
					record
				);
				return record;
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to peek in EntityManager:`, e);
	}

	// 2. Try store service
	const store = getStoreService(owner);
	if (store) {
		try {
			const record =
				store.peekRecord('be_transaction', transactionId) ||
				store.peekRecord('transaction', transactionId) ||
				store.peekRecord('be_subtransaction', transactionId) ||
				store.peekRecord('subtransaction', transactionId);
			if (record) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record in Store:`,
					record
				);
				return record;
			}
		} catch (e) {}
	}

	return null;
}

export function wrapTransactionForNativeJump<T>(txRecord: T): T {
	return txRecord;
}

let activeNavCheckTimers: Array<ReturnType<typeof setTimeout>> = [];
let activeNavHighlightTimers: Array<ReturnType<typeof setTimeout>> = [];

function clearPendingNavigationTimers() {
	for (const id of activeNavCheckTimers) clearTimeout(id);
	activeNavCheckTimers = [];
	for (const id of activeNavHighlightTimers) clearTimeout(id);
	activeNavHighlightTimers = [];
}

export function navigateToTransaction(accountId: string, transactionId: string) {
	clearPendingNavigationTimers();
	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] navigateToTransaction called with accountId: "${accountId}", transactionId: "${transactionId}"`
	);

	const owner = getEmberOwner();
	if (!owner) return;

	const accountsService = owner.lookup('service:accounts');

	// Helper to call native jump
	const tryNativeJump = () => {
		if (accountsService && typeof accountsService.jumpToTransaction === 'function') {
			const txRecord = findTransactionRecord(transactionId, owner);
			if (txRecord) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Found transaction record, calling native accountsService.jumpToTransaction:`,
					txRecord
				);
				accountsService.jumpToTransaction(txRecord);

				// Apply highlight overlay when DOM element shows up
				const highlightIntervals = [100, 300, 600, 1000, 1500, 2000];
				const highlightTimers: Array<ReturnType<typeof setTimeout>> = [];
				highlightIntervals.forEach((delay) => {
					const timerId = setTimeout(() => {
						const el = findElementForTransaction(transactionId, owner) as
							| (HTMLElement & { __highlighted?: boolean })
							| null;
						if (el && !el.__highlighted) {
							highlightTimers.forEach((id) => clearTimeout(id));
							activeNavHighlightTimers = [];
							el.__highlighted = true;
							const originalBg = el.style.backgroundColor;
							el.style.transition = 'background-color 0.5s ease';
							el.style.backgroundColor = TRANSACTION_HIGHLIGHT_BG;
							setTimeout(() => {
								el.style.backgroundColor = originalBg;
								delete el.__highlighted;
							}, 1500);
						}
					}, delay);
					highlightTimers.push(timerId);
					activeNavHighlightTimers.push(timerId);
				});
				return true;
			}
		}
		return false;
	};

	// 1. Try immediately if already loaded
	if (tryNativeJump()) {
		return;
	}

	// 2. Not loaded yet. Transition to the account register first
	console.log(
		`[${getTimestamp()}] [Advanced Plan Bridge] Transaction not in store cache. Transitioning to account register first...`
	);
	const router =
		owner.lookup('service:router') ||
		owner.lookup('service:ynab-router') ||
		owner.lookup('router:main');
	if (!router) return;

	const selectParam = accountId;
	try {
		console.log(
			`[${getTimestamp()}] [Advanced Plan Bridge] Attempting transition to accounts.select for account: ${selectParam}`
		);
		router.transitionTo('accounts.select', selectParam);
	} catch (err) {
		const currentRoute = router.currentRouteName || '';
		const prefix = currentRoute.split('.')[0] || 'collab';
		const prefixedSelectRoute = `${prefix}.accounts.select`;
		console.warn(
			`[${getTimestamp()}] [Advanced Plan Bridge] Relative transition failed, trying prefixed fallback:`,
			prefixedSelectRoute,
			err
		);
		try {
			router.transitionTo(prefixedSelectRoute, selectParam);
		} catch (err2) {
			console.error(
				`[${getTimestamp()}] [Advanced Plan Bridge] Select transition failed, trying direct URL navigation as final fallback`,
				err2
			);
			const budgetId = extractBudgetVersionFromPage();
			if (budgetId && accountId) {
				try {
					router.transitionTo(`/${budgetId}/accounts/${accountId}`);
				} catch (err3) {
					console.error(
						`[${getTimestamp()}] [Advanced Plan Bridge] Direct URL transition failed`,
						err3
					);
				}
			}
		}
	}

	// Staggered checks to run native jump once the account transactions are loaded,
	// or fallback to custom selection if it never loads.
	let jumpSuccessful = false;
	const checkIntervals = [50, 150, 300, 450, 600, 800, 1000, 1500, 2000, 3000];
	const checkTimers: Array<ReturnType<typeof setTimeout>> = [];

	checkIntervals.forEach((delay) => {
		const timerId = setTimeout(() => {
			if (jumpSuccessful) return;

			console.log(`[${getTimestamp()}] [Advanced Plan Bridge] Staggered check (${delay}ms)...`);
			if (tryNativeJump()) {
				console.log(
					`[${getTimestamp()}] [Advanced Plan Bridge] Native jump succeeded at ${delay}ms!`
				);
				jumpSuccessful = true;
				checkTimers.forEach((id) => clearTimeout(id));
				activeNavCheckTimers = [];
			} else if (delay === 3000) {
				activeNavCheckTimers = [];
				// Last resort fallback
				console.warn(
					`[${getTimestamp()}] [Advanced Plan Bridge] Native jump failed after 3000ms. Applying manual custom selection/scroll.`
				);
				applySelectionAndScroll(owner, transactionId);
			}
		}, delay);
		checkTimers.push(timerId);
		activeNavCheckTimers.push(timerId);
	});
}

export function runUndoRedoDiagnostic() {
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.log(`[${getTimestamp()}] [Advanced Plan Diagnostic] Ember owner not found.`);
			return;
		}

		console.log(
			`[${getTimestamp()}] [Advanced Plan Diagnostic] --- Running Undo/Redo Diagnostic ---`
		);

		// 1. Scan the Ember registry for any registration keys matching undo/redo/history/stack
		try {
			const keys: string[] = [];
			const registry =
				owner.__registry__ || owner.registry || owner.base?.registry || owner.application?.registry;
			if (registry && registry.registrations) {
				keys.push(...Object.keys(registry.registrations));
			}
			const fallback = registry?.fallback || registry?.fallbackRegistry;
			if (fallback && fallback.registrations) {
				keys.push(...Object.keys(fallback.registrations));
			}

			// Also scan container factory cache if available
			const container = owner.__container__ || owner.container;
			if (container && container.factoryCache) {
				keys.push(...Object.keys(container.factoryCache));
			}

			const uniqueKeys = Array.from(new Set(keys));
			const matchingKeys = uniqueKeys.filter(
				(k) =>
					k.toLowerCase().includes('undo') ||
					k.toLowerCase().includes('redo') ||
					k.toLowerCase().includes('history') ||
					k.toLowerCase().includes('stack')
			);
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Matching Ember registry keys:`,
				matchingKeys
			);

			// Look up all matching keys to inspect their values
			matchingKeys.forEach((srvName) => {
				try {
					const service = owner.lookup(srvName);
					if (service) {
						console.log(
							`[${getTimestamp()}] [Advanced Plan Diagnostic] Found service "${srvName}":`,
							service
						);
						const props = [
							'canUndo',
							'canRedo',
							'undoStack',
							'redoStack',
							'undoActions',
							'redoActions',
							'stack',
							'undo',
							'redo'
						];
						const info: Record<string, any> = {};
						props.forEach((p) => {
							try {
								const val = service.get ? service.get(p) : service[p];
								if (val !== undefined) info[p] = val;
							} catch {}
						});
						console.log(
							`[${getTimestamp()}] [Advanced Plan Diagnostic] Service "${srvName}" states:`,
							info
						);
					}
				} catch {}
			});
		} catch (registryErr: unknown) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Registry scan failed:`,
				getErrorMessage(registryErr)
			);
		}

		// 2. Scan all DOM buttons for undo/redo matches
		try {
			const allButtons = Array.from(document.querySelectorAll('button, a, div[role="button"]'));
			const undoRelated = allButtons.filter((btn) => {
				const text = (btn.textContent || '').toLowerCase();
				const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
				const title = (btn.getAttribute('title') || '').toLowerCase();
				const cls = btn.className.toLowerCase();
				return (
					text.includes('undo') ||
					aria.includes('undo') ||
					title.includes('undo') ||
					cls.includes('undo') ||
					text.includes('redo') ||
					aria.includes('redo') ||
					title.includes('redo') ||
					cls.includes('redo')
				);
			});
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] Undo/Redo related DOM elements:`,
				undoRelated.map((btn) => ({
					tagName: btn.tagName,
					className: btn.className,
					text: (btn.textContent || '').trim().slice(0, 30),
					title: btn.getAttribute('title'),
					aria: btn.getAttribute('aria-label'),
					disabledAttribute: btn.hasAttribute('disabled'),
					disabledProperty: (btn as HTMLButtonElement).disabled
				}))
			);
		} catch (domErr: unknown) {
			console.log(
				`[${getTimestamp()}] [Advanced Plan Diagnostic] DOM button scan failed:`,
				getErrorMessage(domErr)
			);
		}
	} catch (err: unknown) {
		console.error(
			`[${getTimestamp()}] [Advanced Plan Diagnostic] Diagnostic error:`,
			getErrorMessage(err)
		);
	}
}

export function registerDevtoolsDiagnostics() {
	if (!import.meta.env.DEV) return;

	if (typeof window !== 'undefined') {
		(window as any).runUndoRedoDiagnostic = runUndoRedoDiagnostic;
	}

	(window as any).__YNAB_DEBUG_ROUTER = function () {
		console.log('--- YNAB Router Debug Diagnostics ---');

		// Inspect properties on document.body and other elements to see what is there
		try {
			const candidatesToLog = ['.ember-application', '#ynab-app', '.ynab-u.content', 'body'];
			for (const sel of candidatesToLog) {
				const el = sel === 'body' ? document.body : document.querySelector(sel);
				if (el) {
					const keys = [...Object.getOwnPropertyNames(el), ...Object.getOwnPropertySymbols(el)];
					const eKeys = keys.filter((k) => {
						const s = typeof k === 'symbol' ? k.toString() : String(k);
						return s.includes('ember') || s.includes('glimmer');
					});
					console.log(`[DEBUG] Element "${sel}" Ember/Glimmer keys:`, eKeys);
					for (const key of eKeys) {
						console.log(`  key "${key.toString()}":`, (el as any)[key]);
					}
				} else {
					console.log(`[DEBUG] Element "${sel}" not found in DOM.`);
				}
			}
		} catch (e) {
			console.error('[DEBUG] Failed to log element properties:', e);
		}

		const owner = getEmberOwner();
		if (!owner) {
			console.error('[DEBUG] Could not locate Ember owner container.');
			return;
		}
		console.log('[DEBUG] Ember Owner Container:', owner);
		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (!router) {
			console.error('[DEBUG] Could not locate router service.');
			return;
		}
		console.log('[DEBUG] Router Service:', router);
		console.log('[DEBUG] Current Route Name:', router.currentRouteName);
		console.log('[DEBUG] Current URL:', router.currentURL);
		try {
			const routerObject = router._router || router._routerMicronode || router.router;
			if (routerObject && routerObject.recognizer && routerObject.recognizer.names) {
				console.log('[DEBUG] Available Route Names:', Object.keys(routerObject.recognizer.names));
			}
		} catch (e) {
			console.log('[DEBUG] Could not fetch route names:', e);
		}

		const budgetVersionId = extractBudgetVersionFromPage();
		console.log('[DEBUG] Extracted Budget Version ID:', budgetVersionId);

		const testMonth = '202608';
		const targetUrl = budgetVersionId
			? `/${budgetVersionId}/budget/${testMonth}`
			: `/budget/${testMonth}`;
		console.log(`[DEBUG] Target URL for test transition: ${targetUrl}`);

		console.log('[DEBUG] To test a transition SPA-style directly, run:');
		console.log(`__YNAB_DEBUG_ROUTER_TRANSITION('${targetUrl}')`);
	};

	(window as any).__YNAB_DEBUG_ROUTER_TRANSITION = function (url: string) {
		const owner = getEmberOwner();
		const router =
			owner?.lookup('service:router') ||
			owner?.lookup('service:ynab-router') ||
			owner?.lookup('router:main');
		if (!router) {
			console.error('[DEBUG] Router not found.');
			return;
		}
		console.log(`[DEBUG] Attempting router.transitionTo('${url}')...`);
		try {
			router.transitionTo(url);
			console.log('[DEBUG] URL transition succeeded!');
		} catch (e) {
			console.error('[DEBUG] URL transition failed:', e);
			const prefix = (router.currentRouteName || '').split('.')[0] || 'collab';
			const budgetVersion = extractBudgetVersionFromPage();
			const monthParam = url.match(/\/budget\/(\d{6})/)?.[1] || '202608';

			console.log('[DEBUG] Attempting route name transitions as fallbacks...');
			const routesToTry = [`${prefix}.budget.index`, `${prefix}.budget`, 'budget.index', 'budget'];
			for (const routeName of routesToTry) {
				try {
					if (budgetVersion && routeName.startsWith(prefix)) {
						console.log(
							`[DEBUG] Attempting router.transitionTo('${routeName}', '${budgetVersion}', '${monthParam}')...`
						);
						router.transitionTo(routeName, budgetVersion, monthParam);
						console.log(`[DEBUG] Route name transition '${routeName}' succeeded!`);
						return;
					} else {
						console.log(
							`[DEBUG] Attempting router.transitionTo('${routeName}', '${monthParam}')...`
						);
						router.transitionTo(routeName, monthParam);
						console.log(`[DEBUG] Route name transition '${routeName}' succeeded!`);
						return;
					}
				} catch (e2) {
					console.error(`[DEBUG] Route name transition '${routeName}' failed:`, e2);
				}
			}
		}
	};

	(window as any).__YNAB_TEST_EMBER_DATA = function () {
		console.log('--- YNAB Ember Budget ViewModel Mutation Scan ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[DEBUG] Could not locate Ember owner container.');
			return;
		}

		const budgetSvc = owner.lookup('service:budget');
		if (budgetSvc) {
			const bvm = budgetSvc.budgetViewModel;
			if (bvm) {
				try {
					// 1. Read active month
					console.log('[DEBUG] Active Month (Raw):', bvm.month);
					console.log('[DEBUG] Active Month (String):', bvm.month?.toString());

					// 2. Read display items collection
					const collection = bvm.budgetMonthDisplayItemsCollection;
					const items = collection?.items || [];
					console.log(`[DEBUG] Found ${items.length} items in display collection.`);

					// 3. Print first 5 subcategories using native getters
					console.log('\n[DEBUG] --- First 5 Subcategory Budgets Natively Read ---');
					let count = 0;
					for (const item of items) {
						if (item && !item.isMasterCategory) {
							const mcb = item.monthlySubCategoryBudget || item.__monthlySubCategoryBudget;
							const mcbc =
								item.monthlySubCategoryBudgetCalculation ||
								item.__monthlySubCategoryBudgetCalculation;
							if (mcb) {
								count++;
								console.log(`[DEBUG] Category #${count}: "${item.displayName}"`);
								console.log(`  - Category ID (item.categoryId):`, item.categoryId);
								console.log(`  - Category ID (mcb.subCategoryId):`, mcb.subCategoryId);
								console.log(`  - Assigned (mcb.budgeted):`, mcb.budgeted);
								console.log(`  - Available (mcbc.balance):`, mcbc ? mcbc.balance : 'no calc');
								console.log(
									`  - Activity (mcbc.cashOutflows):`,
									mcbc ? mcbc.cashOutflows : 'no calc'
								);
								if (count >= 5) break;
							}
						}
					}

					// 4. Test peeking from Ember store
					console.log('\n[DEBUG] --- Peeking Ember Store ---');
					const store = owner.lookup('service:ynab-store') || owner.lookup('service:store');
					if (store) {
						const txModelNames = ['be_transaction', 'transaction'];
						for (const name of txModelNames) {
							try {
								const peeked = store.peekAll(name);
								if (peeked) {
									const arr = peeked.toArray();
									console.log(`[DEBUG] Peeked model "${name}" count:`, arr.length);
									if (arr.length > 0) {
										const sampleTx = arr[0];
										console.log(`  - Sample transaction ID:`, sampleTx.get('id'));
										console.log(`  - Sample transaction amount:`, sampleTx.get('amount'));
										console.log(`  - Sample transaction date:`, sampleTx.get('date'));
										break;
									}
								}
							} catch (peekErr: unknown) {
								console.log(`  - Failed to peek "${name}":`, getErrorMessage(peekErr));
							}
						}
					} else {
						console.log('[DEBUG] Store service not found.');
					}
				} catch (e: unknown) {
					console.error('[DEBUG] Read test failed:', getErrorMessage(e), getErrorStack(e));
				}
			}
		}
	};

	(window as any).__YNAB_SPY_NATIVE_CLICK = function () {
		console.log('[SPY] Starting YNAB Native Click Spier...');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[SPY] Ember owner not found.');
			return;
		}

		const router =
			owner.lookup('service:router') ||
			owner.lookup('service:ynab-router') ||
			owner.lookup('router:main');
		if (router && !router.__spied) {
			router.__spied = true;
			const originalTransition = router.transitionTo;
			router.transitionTo = function (...args: any[]) {
				console.warn('[SPY] router.transitionTo called with:', args);
				console.log('[SPY] Stack trace:', new Error().stack);
				return originalTransition.apply(this, args);
			};
			console.log('[SPY] Spied on router.transitionTo successfully.');
		}

		// Watch the budget activity popup click events
		document.addEventListener(
			'click',
			(event) => {
				const target = event.target as HTMLElement;
				const activityRow = target.closest(
					'.modal-budget-activity-transaction, .ynab-grid-body-row, tr'
				);
				if (activityRow) {
					console.log('[SPY] Clicked on row element:', activityRow);

					// Inspect internal Glimmer/Ember view properties associated with this row element
					try {
						const viewRegistry =
							owner.lookup('-view-registry:main') || owner.lookup('service:-view-registry');
						let view: any = null;
						let currentEl: HTMLElement | null = activityRow as HTMLElement;
						while (currentEl && !view) {
							if (currentEl.id && viewRegistry) {
								view = viewRegistry[currentEl.id];
							}
							currentEl = currentEl.parentElement;
						}

						if (view) {
							console.log('[SPY] Found Ember/Glimmer view metadata on row element:', view);
							console.log(
								'  - view.row:',
								view.row || (typeof view.get === 'function' && view.get('row'))
							);
							console.log(
								'  - view.content:',
								view.content || (typeof view.get === 'function' && view.get('content'))
							);
							console.log(
								'  - view.context:',
								view.context || (typeof view.get === 'function' && view.get('context'))
							);
							console.log(
								'  - view.transaction:',
								view.transaction || (typeof view.get === 'function' && view.get('transaction'))
							);
							const rowContent = view.row || (typeof view.get === 'function' && view.get('row'));
							if (rowContent && typeof rowContent === 'object') {
								console.log(
									'  - view.row.content:',
									rowContent.content ||
										(typeof rowContent.get === 'function' && rowContent.get('content'))
								);
								console.log(
									'  - view.row.transaction:',
									rowContent.transaction ||
										(typeof rowContent.get === 'function' && rowContent.get('transaction'))
								);
							}
						} else {
							// Fallback property search
							const keys = [
								...Object.getOwnPropertyNames(activityRow),
								...Object.getOwnPropertySymbols(activityRow)
							];
							const eKey = keys.find(
								(k) => String(k).includes('ember') || String(k).includes('glimmer')
							);
							if (eKey) {
								const directView = (activityRow as any)[eKey];
								console.log('[SPY] Found direct Glimmer view property:', directView);
							} else {
								console.log('[SPY] No Ember View found in registry or direct properties.');
							}
						}
					} catch (viewErr) {
						console.warn('[SPY] Failed to dump Ember view properties from DOM element:', viewErr);
					}

					// Log controller states
					try {
						const accountsController = owner.lookup('controller:accounts');
						const accountController = owner.lookup('controller:accounts/account');

						console.log('[SPY] accountsController state prior to/during click:');
						if (accountsController) {
							console.log(
								'  - selectedTransactionIds:',
								accountsController.get('selectedTransactionIds')
							);
							console.log(
								'  - selectedTransactionId:',
								accountsController.get('selectedTransactionId')
							);
							console.log(
								'  - focusedTransactionId:',
								accountsController.get('focusedTransactionId')
							);
						}

						console.log('[SPY] accountController state prior to/during click:');
						if (accountController) {
							console.log(
								'  - selectedTransactionIds:',
								accountController.get('selectedTransactionIds')
							);
							console.log(
								'  - selectedTransactionId:',
								accountController.get('selectedTransactionId')
							);
							console.log(
								'  - focusedTransactionId:',
								accountController.get('focusedTransactionId')
							);
							console.log('  - focusedTransaction:', accountController.get('focusedTransaction'));
						}
					} catch (e) {
						console.error('[SPY] Failed to inspect controllers during click:', e);
					}
				}
			},
			true
		);
	};

	(window as any).__YNAB_FIND_JUMP = function () {
		console.log('--- YNAB Search for jumpToTransaction ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		// 1. Search in cached objects
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj) {
				try {
					for (const prop of Object.keys(obj)) {
						try {
							if (typeof obj[prop] === 'function' && prop.includes('jumpToTransaction')) {
								console.log(`Found jumpToTransaction on cached object "${key}.${prop}":`);
								console.log(obj[prop].toString());
							}
						} catch (e) {}
					}
					if (typeof obj.jumpToTransaction === 'function') {
						console.log(`Found jumpToTransaction on cached object "${key}":`);
						console.log(obj.jumpToTransaction.toString());
					}
				} catch (e) {}
			}
		}

		// 2. Search common classes
		const searchTypes = [
			'controller:accounts',
			'controller:accounts/account',
			'service:router',
			'service:ynab-router',
			'service:ynab-register',
			'service:register'
		];
		for (const type of searchTypes) {
			try {
				const obj = owner.lookup(type);
				if (obj) {
					if (typeof obj.jumpToTransaction === 'function') {
						console.log(`Found jumpToTransaction on looked-up object "${type}":`);
						console.log(obj.jumpToTransaction.toString());
					}
					// Look at prototype/methods
					const proto = Object.getPrototypeOf(obj);
					if (proto) {
						for (const prop of Object.getOwnPropertyNames(proto)) {
							if (typeof obj[prop] === 'function' && prop.includes('jumpToTransaction')) {
								console.log(`Found jumpToTransaction on prototype of "${type}" -> "${prop}":`);
								console.log(obj[prop].toString());
							}
						}
					}
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_TEST_JUMP = function (transactionId: string) {
		console.log(`--- YNAB Test Jump for ID: "${transactionId}" ---`);
		const owner = getEmberOwner();
		if (!owner) {
			console.error('[TEST] Ember owner not found');
			return;
		}

		const store = getStoreService(owner);
		const accountsService = owner.lookup('service:accounts');
		console.log('[TEST] store found:', !!store, 'accountsService:', !!accountsService);

		const txRecord = findTransactionRecord(transactionId, owner);
		console.log('[TEST] txRecord found:', !!txRecord);
		if (!txRecord) {
			console.warn('[TEST] Record not found in EntityManager or Store cache.');
			if (store) {
				try {
					const txModel =
						store.peekAll('be_transaction').length > 0 ? 'be_transaction' : 'transaction';
					const txs = store.peekAll(txModel).toArray();
					console.log(`[TEST] Total cached transactions in store: ${txs.length}`);
					console.log(
						'[TEST] First 10 cached transaction IDs:',
						txs.slice(0, 10).map((t: any) => t.id || t.get?.('id'))
					);
				} catch (e) {
					console.warn('[TEST] Failed to peek all:', e);
				}
			}
			return;
		}

		const wrappedRecord = wrapTransactionForNativeJump(txRecord) as Record<string, unknown>;
		console.log('[TEST] wrappedRecord:', wrappedRecord);
		console.log('[TEST] wrappedRecord.entityId:', wrappedRecord.entityId);
		console.log('[TEST] wrappedRecord.accountId:', wrappedRecord.accountId);
		console.log('[TEST] Calling accountsService.jumpToTransaction...');
		try {
			accountsService.jumpToTransaction(wrappedRecord);
			console.log('[TEST] Called accountsService.jumpToTransaction successfully.');
		} catch (e) {
			console.error('[TEST] Call failed with error:', e);
		}
	};

	(window as any).__YNAB_FIND_STORE = function () {
		console.log('--- YNAB Search for Store Service ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		// 1. Check cached objects
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj && typeof obj.peekRecord === 'function' && typeof obj.peekAll === 'function') {
				console.log(`Found Store in cache: "${key}"!`);
			}
		}

		// 2. Check candidates
		const candidates = [
			'service:store',
			'store:main',
			'service:ynab-store',
			'service:-store',
			'store:ynab',
			'store:application',
			'service:data-store',
			'service:ember-data'
		];
		for (const cand of candidates) {
			try {
				const obj = owner.lookup(cand);
				if (obj && typeof obj.peekRecord === 'function' && typeof obj.peekAll === 'function') {
					console.log(`Found Store via lookup("${cand}")!`);
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_DUMP_SERVICES = function () {
		console.log('--- YNAB Dump Services and Cache Keys ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};
		console.log(`Total cached objects in container: ${Object.keys(cache).length}`);

		const keys = Object.keys(cache).sort();
		console.log('All cached keys:', keys);

		const storeLikeKeys = keys.filter(
			(k) =>
				k.includes('store') ||
				k.includes('database') ||
				k.includes('entity') ||
				k.includes('data') ||
				k.includes('schema') ||
				k.includes('record')
		);
		console.log('Store-like cached keys:', storeLikeKeys);

		// Log methods for each store-like key
		for (const key of storeLikeKeys) {
			try {
				const obj = cache[key];
				if (obj) {
					const methods = [];
					for (const prop in obj) {
						if (typeof obj[prop] === 'function') methods.push(prop);
					}
					console.log(`  key "${key}" methods:`, methods);
				}
			} catch (e) {}
		}
	};

	(window as any).__YNAB_FIND_ENTITY_MANAGER = function () {
		console.log('--- YNAB Search for Entity Manager ---');
		const owner = getEmberOwner();
		if (!owner) {
			console.error('Ember owner not found');
			return;
		}

		const container = owner.__container__ || owner;
		const cache = container.cache || {};

		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj) {
				try {
					if (
						typeof obj.getTransactionById === 'function' ||
						typeof obj.getTransactionByEntityId === 'function' ||
						typeof obj.getTransactionsByAccountId === 'function'
					) {
						console.log(`Found Entity Manager in cache: "${key}"!`);
						const methods = [];
						for (const prop in obj) {
							if (typeof obj[prop] === 'function') methods.push(prop);
						}
						console.log(`  methods:`, methods);
					}
					if (typeof obj.getEntityManager === 'function') {
						console.log(`Found getEntityManager() on cached key: "${key}"!`);
						try {
							const em = obj.getEntityManager();
							console.log('  Successfully retrieved entity manager:', em);
							const emMethods = [];
							for (const prop in em) {
								if (typeof em[prop] === 'function') emMethods.push(prop);
							}
							console.log(`  entity manager methods:`, emMethods);
						} catch (e) {}
					}
				} catch (e) {}
			}
		}
	};

	(window as any).__YNAB_INSPECT_ACCOUNTS = function () {
		console.log('--- Inspect service:accounts ---');
		const owner = getEmberOwner();
		if (!owner) return;

		const accountsService = owner.lookup('service:accounts');
		if (!accountsService) {
			console.error('service:accounts not found');
			return;
		}

		console.log('accountsService:', accountsService);
		const keys = Object.keys(accountsService);
		console.log('Properties:', keys);
		for (const key of keys) {
			try {
				const val = accountsService[key];
				if (val && typeof val === 'object') {
					console.log(`  - ${key} (Object):`, Object.keys(val).slice(0, 15));
				} else {
					console.log(`  - ${key} (${typeof val}):`, val);
				}
			} catch (e) {}
		}
	};
}
