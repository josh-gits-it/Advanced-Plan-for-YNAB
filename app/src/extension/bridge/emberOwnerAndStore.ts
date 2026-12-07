// app/src/extension/bridge/emberOwnerAndStore.ts

import { createBridgeLogger } from './bridgeLogger';

const bridgeLog = createBridgeLogger('ownerAndStore');

export const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';

export interface BridgeOutboundMessage {
	namespace: string;
	type: string;
	payload?: unknown;
	requestId?: string;
	success?: boolean;
}

export interface EmberOwner {
	lookup(key: string): any;
	__container__?: EmberOwner;
	container?: EmberOwner;
	cache?: Record<string, any>;
	factoryCache?: Record<string, unknown>;
	__registry__?: Record<string, any>;
	registry?: Record<string, any>;
	base?: Record<string, any>;
	application?: Record<string, any>;
}

export interface EmberStoreCollection<T = Record<string, unknown>> {
	length: number;
	toArray(): T[];
	map?<U>(cb: (item: T, index: number, array: T[]) => U): U[];
	filter?(cb: (item: T, index: number, array: T[]) => unknown): T[];
}

export interface EmberStoreAdapter {
	peekAll(modelName: string): EmberStoreCollection<any>;
	peekRecord(modelName: string, id: string): any;
	_isAdapter?: boolean;
	_underlyingEntityManager?: any;
}

export function getErrorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export function getErrorStack(err: unknown): string | undefined {
	return err instanceof Error ? err.stack : undefined;
}

export function bridgePostMessage(message: BridgeOutboundMessage): void {
	if (!window.location.origin || window.location.origin === 'null') return;
	window.postMessage(message, window.location.origin);
}

export function safeGet(record: unknown, prop: string): any {
	if (!record || typeof record !== 'object') return undefined;
	const rec = record as Record<string, unknown>;
	try {
		const direct = rec[prop];
		if (direct !== undefined) return direct;
	} catch {}
	try {
		if (typeof rec.get === 'function') {
			return (rec.get as (key: string) => unknown)(prop);
		}
	} catch {}
	return undefined;
}

export function safeGetDateString(record: unknown, prop: string): string {
	const val = safeGet(record, prop);
	if (!val) return '';
	if (typeof val === 'string') return val;
	if (typeof val.toString === 'function') {
		const str = val.toString();
		if (str !== '[object Object]') return str;
	}
	return '';
}

export function getTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

export function generateUUID(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0;
		return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
	});
}

export function extractActiveUserIdFromDOM(): string {
	try {
		const el = document.getElementById('ynab_client_constants');
		if (el && el.textContent) {
			const data = JSON.parse(el.textContent);
			if (data && data.USER && data.USER.id) {
				return data.USER.id;
			}
		}
	} catch (e) {
		bridgeLog.warn('parse_client_constants_failed', {
			reason: getErrorMessage(e)
		});
	}
	return '';
}

export function extractDateStr(val: unknown): string | null {
	if (!val) return null;
	if (typeof val === 'string') {
		const trimmed = val.trim();
		return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
	}
	if (typeof val === 'object' && !(val instanceof Date)) {
		if (typeof val.toString === 'function' && val.toString !== Object.prototype.toString) {
			try {
				const str = val.toString();
				if (typeof str === 'string' && /^\d{4}-\d{2}-\d{2}/.test(str)) {
					return str.slice(0, 10);
				}
			} catch {}
		}
	}
	return null;
}

const serverSerializedObjects = new WeakSet<object>();

export function normalizeServerObjectDates(obj: any): any {
	if (obj === null || typeof obj !== 'object' || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (Array.isArray(obj)) {
		let mutated: any[] | null = null;
		for (let i = 0; i < obj.length; i++) {
			const orig = obj[i];
			const norm = normalizeServerObjectDates(orig);
			if (norm !== orig && !mutated) {
				mutated = obj.slice(0, i);
			}
			if (mutated) {
				mutated.push(norm);
			}
		}
		return mutated ?? obj;
	}
	const rec = obj as Record<string, any>;
	let clone: Record<string, any> | null = null;
	for (const key of Object.keys(rec)) {
		const orig = rec[key];
		if (orig !== null && typeof orig === 'object') {
			const norm = normalizeServerObjectDates(orig);
			if (norm !== orig) {
				const target: Record<string, any> = clone ?? { ...rec };
				target[key] = norm;
				clone = target;
			}
		}
	}
	return clone ?? obj;
}

export function serializeEntities(entities: any[]): Record<string, any>[] {
	if (!entities || !Array.isArray(entities)) return [];
	return entities.map((e) => {
		let obj = e;
		let fromServerObject = false;
		if (e && typeof e.toServerObject === 'function') {
			obj = e.toServerObject();
			fromServerObject = true;
		} else if (e && typeof e.toDatabaseObject === 'function') {
			obj = e.toDatabaseObject();
		}
		if (obj && typeof obj === 'object') {
			if (!obj.id) {
				if (obj.entityId) {
					obj.id = obj.entityId;
				} else if (obj.entity_id) {
					obj.id = obj.entity_id;
				}
			}
			if (fromServerObject) {
				serverSerializedObjects.add(obj);
			}
		}
		return obj;
	});
}

export function getCollectionByName(em: any, colName: string | null): any {
	if (!em || !colName) return null;
	if (em.budgetSourceCollections?.map?.[colName]) return em.budgetSourceCollections.map[colName];
	if (em.budgetCalcCollections?.map?.[colName]) return em.budgetCalcCollections.map[colName];
	if (em.catalogCollections?.map?.[colName]) return em.catalogCollections.map[colName];
	if (em.familyCollections?.map?.[colName]) return em.familyCollections.map[colName];
	return null;
}

export function getEntitiesFromCollection(coll: any): any[] {
	if (!coll) return [];
	if (coll.collectionByEntityId && coll.collectionByEntityId.dictionaryObj) {
		return Object.values(coll.collectionByEntityId.dictionaryObj);
	}
	if (coll.collectionById && coll.collectionById.dictionaryObj) {
		return Object.values(coll.collectionById.dictionaryObj);
	}
	for (const key of Object.keys(coll)) {
		const val = coll[key];
		if (val && typeof val === 'object' && val.dictionaryObj) {
			return Object.values(val.dictionaryObj);
		}
	}
	return [];
}

export function camelToSnake(str: string): string {
	let hasUpper = false;
	for (let i = 0; i < str.length; i++) {
		const code = str.charCodeAt(i);
		if (code >= 65 && code <= 90) {
			hasUpper = true;
			break;
		}
	}
	if (!hasUpper) return str;
	return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

export function convertObjectKeysToSnakeCase(obj: any): any {
	if (obj === null || typeof obj !== 'object' || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (serverSerializedObjects.has(obj)) {
		return normalizeServerObjectDates(obj);
	}
	if (Array.isArray(obj)) {
		return obj.map(convertObjectKeysToSnakeCase);
	}
	const newObj: any = {};
	for (const key of Object.keys(obj)) {
		const snakeKey = camelToSnake(key);
		newObj[snakeKey] = convertObjectKeysToSnakeCase(obj[key]);
	}
	return newObj;
}

let cachedWebpackRequire: any = null;

export function getWebpackRequire(): any {
	if (cachedWebpackRequire) return cachedWebpackRequire;
	try {
		if (
			(window as any).webpackChunkynab_web &&
			typeof (window as any).webpackChunkynab_web.push === 'function'
		) {
			(window as any).webpackChunkynab_web.push([
				['ap_probe_' + Math.random()],
				{},
				(r: any) => {
					cachedWebpackRequire = r;
				}
			]);
		}
	} catch (e) {
		bridgeLog.warn('capture_webpack_require_failed', {
			reason: getErrorMessage(e)
		});
	}
	return cachedWebpackRequire;
}

let cachedDateWithoutTime: any = null;

export function getDateWithoutTime(cat?: any, bvm?: any): any {
	if (cachedDateWithoutTime && typeof cachedDateWithoutTime.createFromString === 'function') {
		return cachedDateWithoutTime;
	}

	const candidate =
		(window as any).ynab?.utilities?.DateWithoutTime ||
		(window as any).DateWithoutTime ||
		cat?.goalCreatedOn?.constructor ||
		cat?.goalTargetDate?.constructor ||
		bvm?.month?.constructor;

	if (candidate && typeof candidate.createFromString === 'function') {
		cachedDateWithoutTime = candidate;
		return cachedDateWithoutTime;
	}

	if (typeof getWebpackRequire === 'function') {
		try {
			const req = getWebpackRequire();
			if (req && req.c) {
				for (const modId of Object.keys(req.c)) {
					const exp = req.c[modId]?.exports;
					const c = exp?.DateWithoutTime || exp?.default?.DateWithoutTime || exp;
					if (c && typeof c.createFromString === 'function') {
						cachedDateWithoutTime = c;
						break;
					}
				}
			}
		} catch (e) {}
	}

	return cachedDateWithoutTime;
}

let cachedEmberOwner: EmberOwner | null = null;

export function getEmberOwner(): EmberOwner | null {
	if (cachedEmberOwner) return cachedEmberOwner;

	// 1. Try YNAB namespaces (fast-path, independent of other extensions)
	try {
		const ynabApp = (window as any).YNAB?.NAMESPACES?.[0];
		if (ynabApp) {
			const owner = ynabApp.__deprecatedInstance__ || ynabApp.__container__;
			if (owner && typeof owner.lookup === 'function') {
				cachedEmberOwner = owner;
				return owner;
			}
		}
	} catch (e) {}

	// 2. Try to get getOwner function from window.Ember or Loader.js
	let getOwnerFn: any = null;
	let emberInstance: any = null;

	try {
		getOwnerFn = (window as any).Ember?.getOwner;
	} catch (e) {}

	if (typeof (window as any).require === 'function') {
		const req = (window as any).require;
		try {
			const emberAppModule = req('@ember/application');
			if (emberAppModule && typeof emberAppModule.getOwner === 'function') {
				getOwnerFn = emberAppModule.getOwner;
			}
		} catch {}

		if (!getOwnerFn) {
			try {
				const emberOwnerModule = req('@ember/owner');
				if (emberOwnerModule && typeof emberOwnerModule.getOwner === 'function') {
					getOwnerFn = emberOwnerModule.getOwner;
				}
			} catch {}
		}

		try {
			const emberModule = req('ember');
			emberInstance = emberModule?.default || emberModule;
			if (emberInstance && !getOwnerFn && typeof emberInstance.getOwner === 'function') {
				getOwnerFn = emberInstance.getOwner;
			}
		} catch {}
	}

	// Helper to extract owner from any framework object
	function getOwnerFromObject(obj: any): any {
		if (!obj) return null;
		if (typeof obj.lookup === 'function') return obj;

		// Use the native getOwner function if available
		if (getOwnerFn) {
			try {
				const owner = getOwnerFn(obj);
				if (owner && typeof owner.lookup === 'function') return owner;
			} catch (e) {}
		}

		let current = obj;
		while (current && current !== Object.prototype) {
			// A. Check symbols (e.g. Symbol(OWNER) or Symbol(owner))
			const symbols = Object.getOwnPropertySymbols(current);
			for (const sym of symbols) {
				try {
					const symStr = sym.toString();
					if (
						symStr === 'Symbol(OWNER)' ||
						symStr === 'Symbol(owner)' ||
						sym.description === 'OWNER' ||
						sym.description === 'owner'
					) {
						const owner = current[sym];
						if (owner && typeof owner.lookup === 'function') return owner;
					}
				} catch (e) {}
			}

			// B. Check standard property names
			const props = [
				'owner',
				'container',
				'__container__',
				'__deprecatedInstance__',
				'application',
				'context'
			];
			for (const prop of props) {
				try {
					const owner = current[prop];
					if (owner) {
						if (typeof owner.lookup === 'function') return owner;
						if (owner.__container__ && typeof owner.__container__.lookup === 'function')
							return owner.__container__;
					}
				} catch (e) {}
			}
			current = Object.getPrototypeOf(current);
		}
		return null;
	}

	// Inner helper to check a DOM element for the Ember owner
	function checkElementForOwner(el: any): any {
		if (!el) return null;

		// Check element itself
		const directOwner = getOwnerFromObject(el);
		if (directOwner) return directOwner;

		// Check glimmer/ember component instances attached to the element
		try {
			const keys = [...Object.getOwnPropertyNames(el), ...Object.getOwnPropertySymbols(el)];
			for (const key of keys) {
				try {
					const val = el[key];
					if (val && val !== el) {
						const owner = getOwnerFromObject(val);
						if (owner) return owner;
					}
				} catch (e) {}
			}
		} catch (e) {}

		// Check __ember_meta__
		try {
			if (el.__ember_meta__?.source) {
				const owner = getOwnerFromObject(el.__ember_meta__.source);
				if (owner) return owner;
			}
		} catch (e) {}

		return null;
	}

	// 3. Try standard candidate containers first (extremely fast & reliable)
	const candidates = [
		document.querySelector('.ember-application'),
		document.querySelector('#ynab-app'),
		document.querySelector('.ynab-app'),
		document.querySelector('.ynab-u.content'),
		document.querySelector('.budget-header'),
		document.querySelector('.budget-table'),
		document.body
	];
	for (const cand of candidates) {
		const owner = checkElementForOwner(cand);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}

	// 4. Try to query all auto-generated Ember elements or views
	const views = document.querySelectorAll('.ember-view, [id^="ember"]');
	for (const view of views) {
		const owner = checkElementForOwner(view);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}

	// 5. Try to find the application from Ember NAMESPACES if available
	try {
		if (emberInstance && emberInstance.Namespace && emberInstance.Namespace.NAMESPACES) {
			const namespaces = emberInstance.Namespace.NAMESPACES;
			for (const ns of namespaces) {
				if (ns && ns.__container__ && typeof ns.__container__.lookup === 'function') {
					cachedEmberOwner = ns.__container__;
					return ns.__container__;
				}
			}
		}
	} catch {}

	// 6. Fallback: scan global window properties
	for (const key of Object.keys(window)) {
		try {
			const val = (window as any)[key];
			const owner = getOwnerFromObject(val);
			if (owner) {
				cachedEmberOwner = owner;
				return owner;
			}
		} catch {}
	}

	return null;
}

export function extractBudgetVersionFromPage(): string {
	// 1. Try URL pathname matching first (most up-to-date representation of active route)
	try {
		const pathMatch = window.location.pathname.match(
			/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i
		);
		if (pathMatch && /^[0-9a-f-]{36}$/i.test(pathMatch[1])) {
			return pathMatch[1].trim();
		}
	} catch {}

	// 2. Try data attribute set on documentElement by content script
	try {
		const docBudget = document.documentElement.getAttribute('data-ynab-active-budget-id');
		if (docBudget && /^[0-9a-f-]{36}$/i.test(docBudget.trim())) {
			return docBudget.trim();
		}
	} catch {}

	// 3. Try Ember service:budget / budgetViewModel
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup('service:budget');
			const bvm = budgetService?.budgetViewModel;
			const bvmVersionId = bvm?.budgetVersionId || bvm?.get?.('budgetVersionId');
			if (bvmVersionId && /^[0-9a-f-]{36}$/i.test(bvmVersionId.trim())) {
				return bvmVersionId.trim();
			}

			const activeBudget = budgetService?.activeBudget || budgetService?.budget;
			if (activeBudget) {
				const budgetId =
					safeGet(activeBudget, 'budgetId') ||
					safeGet(activeBudget, 'budget_id') ||
					safeGet(activeBudget, 'id');
				if (budgetId && /^[0-9a-f-]{36}$/i.test(budgetId.trim())) {
					return budgetId.trim();
				}
			}
		}
	} catch {}

	return '';
}

export function getRecordFromEm(em: any, entityType: string, id: string): any {
	try {
		if (entityType === 'monthlySubCategoryBudget') {
			return em.getMonthlySubCategoryBudgetById?.(id);
		}
		if (entityType === 'subCategory') {
			return em.getSubCategoryById?.(id);
		}
		if (entityType === 'masterCategory') {
			return em.getMasterCategoryById?.(id);
		}
		if (entityType === 'monthlySubCategoryBudgetCalculation') {
			return em.getMonthlySubCategoryBudgetCalculationById?.(id);
		}
		if (entityType === 'monthlyBudget') {
			return em.getMonthlyBudgetById?.(id);
		}
		if (entityType === 'monthlyBudgetCalculation') {
			return em.getMonthlyBudgetCalculationById?.(id);
		}
	} catch (e) {}
	return null;
}

export function getStoreService(owner: EmberOwner | null): EmberStoreAdapter | null {
	const container = owner?.__container__ || owner;
	if (!container) return null;

	// Helpers for wrapping EntityManager
	function mapModelNameToGetAllMethod(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'getAllTransactions',
			transaction: 'getAllTransactions',
			be_subtransaction: 'getAllSubTransactions',
			subtransaction: 'getAllSubTransactions',
			be_account: 'getAllAccounts',
			account: 'getAllAccounts',
			be_subcategory: 'getAllSubCategories',
			subcategory: 'getAllSubCategories',
			be_master_category: 'getAllMasterCategories',
			master_category: 'getAllMasterCategories',
			be_monthly_budget: 'getAllMonthlyBudgets',
			monthly_budget: 'getAllMonthlyBudgets',
			be_monthly_budget_calculation: 'getAllMonthlyBudgetCalculations',
			monthly_budget_calculation: 'getAllMonthlyBudgetCalculations',
			be_payee: 'getAllPayees',
			payee: 'getAllPayees',
			be_scheduled_transaction: 'getAllScheduledTransactions',
			scheduled_transaction: 'getAllScheduledTransactions',
			be_scheduled_subtransaction: 'getAllScheduledSubTransactions',
			scheduled_subtransaction: 'getAllScheduledSubTransactions'
		};
		return mapping[clean] || null;
	}

	function mapModelNameToFindMethod(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'getTransactionById',
			transaction: 'getTransactionById',
			be_subtransaction: 'getSubTransactionById',
			subtransaction: 'getSubTransactionById',
			be_account: 'getAccountById',
			account: 'getAccountById',
			be_subcategory: 'getSubCategoryById',
			subcategory: 'getSubCategoryById',
			be_master_category: 'getMasterCategoryById',
			master_category: 'getMasterCategoryById',
			be_monthly_budget: 'getMonthlyBudgetById',
			monthly_budget: 'getMonthlyBudgetById',
			be_monthly_subcategory_budget: 'getMonthlySubCategoryBudgetById',
			monthly_subcategory_budget: 'getMonthlySubCategoryBudgetById',
			be_monthly_subcategory_budget_calculation: 'getMonthlySubCategoryBudgetCalculationById',
			monthly_subcategory_budget_calculation: 'getMonthlySubCategoryBudgetCalculationById',
			be_scheduled_transaction: 'getScheduledTransactionById',
			scheduled_transaction: 'getScheduledTransactionById',
			be_scheduled_subtransaction: 'getScheduledSubTransactionById',
			scheduled_subtransaction: 'getScheduledSubTransactionById'
		};
		return mapping[clean] || null;
	}

	function mapModelNameToCollectionName(modelName: string): string | null {
		const clean = modelName.replace(/-/g, '_').toLowerCase();
		const mapping: Record<string, string> = {
			be_transaction: 'transactionsCollection',
			transaction: 'transactionsCollection',
			be_subtransaction: 'subTransactionsCollection',
			subtransaction: 'subTransactionsCollection',
			be_account: 'accountsCollection',
			account: 'accountsCollection',
			be_subcategory: 'subCategoriesCollection',
			subcategory: 'subCategoriesCollection',
			be_master_category: 'masterCategoriesCollection',
			master_category: 'masterCategoriesCollection',
			be_monthly_subcategory_budget: 'monthlySubCategoryBudgetsCollection',
			monthly_subcategory_budget: 'monthlySubCategoryBudgetsCollection',
			be_monthly_subcategory_budget_calculation: 'monthlySubCategoryBudgetCalculationsCollection',
			monthly_subcategory_budget_calculation: 'monthlySubCategoryBudgetCalculationsCollection',
			be_monthly_budget: 'monthlyBudgetsCollection',
			monthly_budget: 'monthlyBudgetsCollection',
			be_monthly_budget_calculation: 'monthlyBudgetCalculationsCollection',
			monthly_budget_calculation: 'monthlyBudgetCalculationsCollection',
			be_payee: 'payeesCollection',
			payee: 'payeesCollection',
			be_scheduled_transaction: 'scheduledTransactionsCollection',
			scheduled_transaction: 'scheduledTransactionsCollection',
			be_scheduled_subtransaction: 'scheduledSubTransactionsCollection',
			scheduled_subtransaction: 'scheduledSubTransactionsCollection'
		};
		return mapping[clean] || null;
	}

	function createStoreAdapter(em: any): any {
		return {
			peekAll(modelName: string) {
				const nativeMethodName = mapModelNameToGetAllMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === 'function') {
					const items = em[nativeMethodName]();
					return {
						length: items.length,
						toArray() {
							return items;
						},
						map(cb: any) {
							return items.map(cb);
						},
						filter(cb: any) {
							return items.filter(cb);
						}
					};
				}

				const colName = mapModelNameToCollectionName(modelName);
				const coll = getCollectionByName(em, colName);
				const items = getEntitiesFromCollection(coll);
				return {
					length: items.length,
					toArray() {
						return items;
					},
					map(cb: any) {
						return items.map(cb);
					},
					filter(cb: any) {
						return items.filter(cb);
					}
				};
			},
			peekRecord(modelName: string, id: string) {
				const nativeMethodName = mapModelNameToFindMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === 'function') {
					const rec = em[nativeMethodName](id);
					if (rec) return rec;
				}

				const colName = mapModelNameToCollectionName(modelName);
				const coll = getCollectionByName(em, colName);
				if (coll && coll.collectionByEntityId?.dictionaryObj) {
					const rec = coll.collectionByEntityId.dictionaryObj[id];
					if (rec) return rec;
				}
				if (coll && coll.collectionById?.dictionaryObj) {
					const rec = coll.collectionById.dictionaryObj[id];
					if (rec) return rec;
				}

				const all = this.peekAll(modelName).toArray();
				return (
					all.find((r: any) => r.id === id || r.entityId === id || safeGet(r, 'id') === id) || null
				);
			},
			_isAdapter: true,
			_underlyingEntityManager: em
		};
	}

	// 1. Try active budget view model EntityManager first (most accurate for live YNAB data)
	try {
		const budgetService = container.lookup('service:budget');
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			return createStoreAdapter(em);
		}
	} catch (e) {}

	// 2. Deep scanning cache for any getEntityManager or getTransactionById
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (!obj) continue;

			if (typeof obj.getEntityManager === 'function') {
				const em = obj.getEntityManager();
				if (em) {
					return createStoreAdapter(em);
				}
			}

			if (typeof obj.getTransactionById === 'function') {
				return createStoreAdapter(obj);
			}

			const props = ['budgetViewModel', 'entityManager', 'syncService'];
			for (const prop of props) {
				try {
					const val = obj[prop];
					if (val) {
						if (typeof val.getEntityManager === 'function') {
							const em = val.getEntityManager();
							if (em) return createStoreAdapter(em);
						}
						if (typeof val.getTransactionById === 'function') {
							return createStoreAdapter(val);
						}
					}
				} catch (e) {}
			}
		}
	} catch (e) {}

	// 3. Fallback to standard store service in cache
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (
				obj &&
				typeof obj.peekRecord === 'function' &&
				typeof obj.peekAll === 'function' &&
				!obj._isAdapter
			) {
				return obj;
			}
		}
	} catch (e) {}

	// 4. Fallback to standard lookup keys for standard store
	const storeKeys = [
		'service:ynab-store-service',
		'service:store',
		'store:main',
		'service:ynab-store'
	];
	for (const key of storeKeys) {
		try {
			const store = container.lookup(key);
			if (
				store &&
				typeof store.peekRecord === 'function' &&
				typeof store.peekAll === 'function' &&
				!store._isAdapter
			) {
				return store;
			}
		} catch (e) {}
	}

	return null;
}

export function safePeekAll(store: EmberStoreAdapter | null, modelName: string): any[] {
	if (!store) return [];
	try {
		const res = store.peekAll(modelName);
		if (res) {
			if (typeof res.toArray === 'function') return res.toArray() || [];
			if (Array.isArray(res)) return res;
			if (res.length !== undefined) return Array.from(res as unknown as ArrayLike<any>);
		}
	} catch {}
	return [];
}
