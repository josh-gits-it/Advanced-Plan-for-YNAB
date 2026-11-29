//#region src/extension/bridge/emberOwnerAndStore.ts
var NAMESPACE = "YNAB_EXT_DELTA_SYNC";
function getErrorMessage(err) {
	return err instanceof Error ? err.message : String(err);
}
function getErrorStack(err) {
	return err instanceof Error ? err.stack : void 0;
}
function bridgePostMessage(message) {
	if (!window.location.origin || window.location.origin === "null") return;
	window.postMessage(message, window.location.origin);
}
function safeGet(record, prop) {
	if (!record || typeof record !== "object") return void 0;
	const rec = record;
	try {
		const direct = rec[prop];
		if (direct !== void 0) return direct;
	} catch {}
	try {
		if (typeof rec.get === "function") return rec.get(prop);
	} catch {}
}
function safeGetDateString(record, prop) {
	const val = safeGet(record, prop);
	if (!val) return "";
	if (typeof val === "string") return val;
	if (typeof val.toString === "function") {
		const str = val.toString();
		if (str !== "[object Object]") return str;
	}
	return "";
}
function getTimestamp() {
	const d = /* @__PURE__ */ new Date();
	return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
}
function generateUUID() {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
		const r = Math.random() * 16 | 0;
		return (c === "x" ? r : r & 3 | 8).toString(16);
	});
}
function extractActiveUserIdFromDOM() {
	try {
		const el = document.getElementById("ynab_client_constants");
		if (el && el.textContent) {
			const data = JSON.parse(el.textContent);
			if (data && data.USER && data.USER.id) return data.USER.id;
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse ynab_client_constants:`, e);
	}
	return "";
}
function extractDateStr(val) {
	if (!val) return null;
	if (typeof val === "string") {
		const trimmed = val.trim();
		return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
	}
	if (typeof val === "object" && !(val instanceof Date)) {
		if (typeof val.toString === "function" && val.toString !== Object.prototype.toString) try {
			const str = val.toString();
			if (typeof str === "string" && /^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
		} catch {}
	}
	return null;
}
function serializeEntities(entities) {
	if (!entities || !Array.isArray(entities)) return [];
	return entities.map((e) => {
		let obj = e;
		if (e && typeof e.toServerObject === "function") obj = e.toServerObject();
		else if (e && typeof e.toDatabaseObject === "function") obj = e.toDatabaseObject();
		if (obj && typeof obj === "object" && !obj.id) {
			if (obj.entityId) obj.id = obj.entityId;
			else if (obj.entity_id) obj.id = obj.entity_id;
		}
		return obj;
	});
}
function getCollectionByName(em, colName) {
	if (!em || !colName) return null;
	if (em.budgetSourceCollections?.map?.[colName]) return em.budgetSourceCollections.map[colName];
	if (em.budgetCalcCollections?.map?.[colName]) return em.budgetCalcCollections.map[colName];
	if (em.catalogCollections?.map?.[colName]) return em.catalogCollections.map[colName];
	if (em.familyCollections?.map?.[colName]) return em.familyCollections.map[colName];
	return null;
}
function getEntitiesFromCollection(coll) {
	if (!coll) return [];
	if (coll.collectionByEntityId && coll.collectionByEntityId.dictionaryObj) return Object.values(coll.collectionByEntityId.dictionaryObj);
	if (coll.collectionById && coll.collectionById.dictionaryObj) return Object.values(coll.collectionById.dictionaryObj);
	for (const key of Object.keys(coll)) {
		const val = coll[key];
		if (val && typeof val === "object" && val.dictionaryObj) return Object.values(val.dictionaryObj);
	}
	return [];
}
function camelToSnake(str) {
	return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}
function convertObjectKeysToSnakeCase(obj) {
	if (obj === null || typeof obj !== "object" || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (Array.isArray(obj)) return obj.map(convertObjectKeysToSnakeCase);
	const newObj = {};
	for (const key of Object.keys(obj)) {
		const snakeKey = camelToSnake(key);
		newObj[snakeKey] = convertObjectKeysToSnakeCase(obj[key]);
	}
	return newObj;
}
var cachedWebpackRequire = null;
function getWebpackRequire() {
	if (cachedWebpackRequire) return cachedWebpackRequire;
	try {
		if (window.webpackChunkynab_web && typeof window.webpackChunkynab_web.push === "function") window.webpackChunkynab_web.push([
			["ap_probe_" + Math.random()],
			{},
			(r) => {
				cachedWebpackRequire = r;
			}
		]);
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Could not capture webpack require:`, e);
	}
	return cachedWebpackRequire;
}
var cachedDateWithoutTime = null;
function getDateWithoutTime(cat, bvm) {
	if (cachedDateWithoutTime && typeof cachedDateWithoutTime.createFromString === "function") return cachedDateWithoutTime;
	const candidate = window.ynab?.utilities?.DateWithoutTime || window.DateWithoutTime || cat?.goalCreatedOn?.constructor || cat?.goalTargetDate?.constructor || bvm?.month?.constructor;
	if (candidate && typeof candidate.createFromString === "function") {
		cachedDateWithoutTime = candidate;
		return cachedDateWithoutTime;
	}
	if (typeof getWebpackRequire === "function") try {
		const req = getWebpackRequire();
		if (req && req.c) for (const modId of Object.keys(req.c)) {
			const exp = req.c[modId]?.exports;
			const c = exp?.DateWithoutTime || exp?.default?.DateWithoutTime || exp;
			if (c && typeof c.createFromString === "function") {
				cachedDateWithoutTime = c;
				break;
			}
		}
	} catch (e) {}
	return cachedDateWithoutTime;
}
var cachedEmberOwner = null;
function getEmberOwner() {
	if (cachedEmberOwner) return cachedEmberOwner;
	try {
		const ynabApp = window.YNAB?.NAMESPACES?.[0];
		if (ynabApp) {
			const owner = ynabApp.__deprecatedInstance__ || ynabApp.__container__;
			if (owner && typeof owner.lookup === "function") {
				cachedEmberOwner = owner;
				return owner;
			}
		}
	} catch (e) {}
	let getOwnerFn = null;
	let emberInstance = null;
	try {
		getOwnerFn = window.Ember?.getOwner;
	} catch (e) {}
	if (typeof window.require === "function") {
		const req = window.require;
		try {
			const emberAppModule = req("@ember/application");
			if (emberAppModule && typeof emberAppModule.getOwner === "function") getOwnerFn = emberAppModule.getOwner;
		} catch {}
		if (!getOwnerFn) try {
			const emberOwnerModule = req("@ember/owner");
			if (emberOwnerModule && typeof emberOwnerModule.getOwner === "function") getOwnerFn = emberOwnerModule.getOwner;
		} catch {}
		try {
			const emberModule = req("ember");
			emberInstance = emberModule?.default || emberModule;
			if (emberInstance && !getOwnerFn && typeof emberInstance.getOwner === "function") getOwnerFn = emberInstance.getOwner;
		} catch {}
	}
	function getOwnerFromObject(obj) {
		if (!obj) return null;
		if (typeof obj.lookup === "function") return obj;
		if (getOwnerFn) try {
			const owner = getOwnerFn(obj);
			if (owner && typeof owner.lookup === "function") return owner;
		} catch (e) {}
		let current = obj;
		while (current && current !== Object.prototype) {
			const symbols = Object.getOwnPropertySymbols(current);
			for (const sym of symbols) try {
				const symStr = sym.toString();
				if (symStr === "Symbol(OWNER)" || symStr === "Symbol(owner)" || sym.description === "OWNER" || sym.description === "owner") {
					const owner = current[sym];
					if (owner && typeof owner.lookup === "function") return owner;
				}
			} catch (e) {}
			for (const prop of [
				"owner",
				"container",
				"__container__",
				"__deprecatedInstance__",
				"application",
				"context"
			]) try {
				const owner = current[prop];
				if (owner) {
					if (typeof owner.lookup === "function") return owner;
					if (owner.__container__ && typeof owner.__container__.lookup === "function") return owner.__container__;
				}
			} catch (e) {}
			current = Object.getPrototypeOf(current);
		}
		return null;
	}
	function checkElementForOwner(el) {
		if (!el) return null;
		const directOwner = getOwnerFromObject(el);
		if (directOwner) return directOwner;
		try {
			const keys = [...Object.getOwnPropertyNames(el), ...Object.getOwnPropertySymbols(el)];
			for (const key of keys) try {
				const val = el[key];
				if (val && val !== el) {
					const owner = getOwnerFromObject(val);
					if (owner) return owner;
				}
			} catch (e) {}
		} catch (e) {}
		try {
			if (el.__ember_meta__?.source) {
				const owner = getOwnerFromObject(el.__ember_meta__.source);
				if (owner) return owner;
			}
		} catch (e) {}
		return null;
	}
	const candidates = [
		document.querySelector(".ember-application"),
		document.querySelector("#ynab-app"),
		document.querySelector(".ynab-app"),
		document.querySelector(".ynab-u.content"),
		document.querySelector(".budget-header"),
		document.querySelector(".budget-table"),
		document.body
	];
	for (const cand of candidates) {
		const owner = checkElementForOwner(cand);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}
	const views = document.querySelectorAll(".ember-view, [id^=\"ember\"]");
	for (const view of views) {
		const owner = checkElementForOwner(view);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	}
	try {
		if (emberInstance && emberInstance.Namespace && emberInstance.Namespace.NAMESPACES) {
			const namespaces = emberInstance.Namespace.NAMESPACES;
			for (const ns of namespaces) if (ns && ns.__container__ && typeof ns.__container__.lookup === "function") {
				cachedEmberOwner = ns.__container__;
				return ns.__container__;
			}
		}
	} catch {}
	for (const key of Object.keys(window)) try {
		const val = window[key];
		const owner = getOwnerFromObject(val);
		if (owner) {
			cachedEmberOwner = owner;
			return owner;
		}
	} catch {}
	return null;
}
function extractBudgetVersionFromPage() {
	try {
		const pathMatch = window.location.pathname.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
		if (pathMatch && /^[0-9a-f-]{36}$/i.test(pathMatch[1])) return pathMatch[1].trim();
	} catch {}
	try {
		const docBudget = document.documentElement.getAttribute("data-ynab-active-budget-id");
		if (docBudget && /^[0-9a-f-]{36}$/i.test(docBudget.trim())) return docBudget.trim();
	} catch {}
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup("service:budget");
			const bvm = budgetService?.budgetViewModel;
			const bvmVersionId = bvm?.budgetVersionId || bvm?.get?.("budgetVersionId");
			if (bvmVersionId && /^[0-9a-f-]{36}$/i.test(bvmVersionId.trim())) return bvmVersionId.trim();
			const activeBudget = budgetService?.activeBudget || budgetService?.budget;
			if (activeBudget) {
				const budgetId = safeGet(activeBudget, "budgetId") || safeGet(activeBudget, "budget_id") || safeGet(activeBudget, "id");
				if (budgetId && /^[0-9a-f-]{36}$/i.test(budgetId.trim())) return budgetId.trim();
			}
		}
	} catch {}
	return "";
}
function getRecordFromEm(em, entityType, id) {
	try {
		if (entityType === "monthlySubCategoryBudget") return em.getMonthlySubCategoryBudgetById?.(id);
		if (entityType === "subCategory") return em.getSubCategoryById?.(id);
		if (entityType === "masterCategory") return em.getMasterCategoryById?.(id);
		if (entityType === "monthlySubCategoryBudgetCalculation") return em.getMonthlySubCategoryBudgetCalculationById?.(id);
		if (entityType === "monthlyBudget") return em.getMonthlyBudgetById?.(id);
		if (entityType === "monthlyBudgetCalculation") return em.getMonthlyBudgetCalculationById?.(id);
	} catch (e) {}
	return null;
}
function getStoreService(owner) {
	const container = owner?.__container__ || owner;
	if (!container) return null;
	function mapModelNameToGetAllMethod(modelName) {
		return {
			be_transaction: "getAllTransactions",
			transaction: "getAllTransactions",
			be_subtransaction: "getAllSubTransactions",
			subtransaction: "getAllSubTransactions",
			be_account: "getAllAccounts",
			account: "getAllAccounts",
			be_subcategory: "getAllSubCategories",
			subcategory: "getAllSubCategories",
			be_master_category: "getAllMasterCategories",
			master_category: "getAllMasterCategories",
			be_monthly_budget: "getAllMonthlyBudgets",
			monthly_budget: "getAllMonthlyBudgets",
			be_monthly_budget_calculation: "getAllMonthlyBudgetCalculations",
			monthly_budget_calculation: "getAllMonthlyBudgetCalculations",
			be_payee: "getAllPayees",
			payee: "getAllPayees",
			be_scheduled_transaction: "getAllScheduledTransactions",
			scheduled_transaction: "getAllScheduledTransactions",
			be_scheduled_subtransaction: "getAllScheduledSubTransactions",
			scheduled_subtransaction: "getAllScheduledSubTransactions"
		}[modelName.replace(/-/g, "_").toLowerCase()] || null;
	}
	function mapModelNameToFindMethod(modelName) {
		return {
			be_transaction: "getTransactionById",
			transaction: "getTransactionById",
			be_subtransaction: "getSubTransactionById",
			subtransaction: "getSubTransactionById",
			be_account: "getAccountById",
			account: "getAccountById",
			be_subcategory: "getSubCategoryById",
			subcategory: "getSubCategoryById",
			be_master_category: "getMasterCategoryById",
			master_category: "getMasterCategoryById",
			be_monthly_budget: "getMonthlyBudgetById",
			monthly_budget: "getMonthlyBudgetById",
			be_monthly_subcategory_budget: "getMonthlySubCategoryBudgetById",
			monthly_subcategory_budget: "getMonthlySubCategoryBudgetById",
			be_monthly_subcategory_budget_calculation: "getMonthlySubCategoryBudgetCalculationById",
			monthly_subcategory_budget_calculation: "getMonthlySubCategoryBudgetCalculationById",
			be_scheduled_transaction: "getScheduledTransactionById",
			scheduled_transaction: "getScheduledTransactionById",
			be_scheduled_subtransaction: "getScheduledSubTransactionById",
			scheduled_subtransaction: "getScheduledSubTransactionById"
		}[modelName.replace(/-/g, "_").toLowerCase()] || null;
	}
	function mapModelNameToCollectionName(modelName) {
		return {
			be_transaction: "transactionsCollection",
			transaction: "transactionsCollection",
			be_subtransaction: "subTransactionsCollection",
			subtransaction: "subTransactionsCollection",
			be_account: "accountsCollection",
			account: "accountsCollection",
			be_subcategory: "subCategoriesCollection",
			subcategory: "subCategoriesCollection",
			be_master_category: "masterCategoriesCollection",
			master_category: "masterCategoriesCollection",
			be_monthly_subcategory_budget: "monthlySubCategoryBudgetsCollection",
			monthly_subcategory_budget: "monthlySubCategoryBudgetsCollection",
			be_monthly_subcategory_budget_calculation: "monthlySubCategoryBudgetCalculationsCollection",
			monthly_subcategory_budget_calculation: "monthlySubCategoryBudgetCalculationsCollection",
			be_monthly_budget: "monthlyBudgetsCollection",
			monthly_budget: "monthlyBudgetsCollection",
			be_monthly_budget_calculation: "monthlyBudgetCalculationsCollection",
			monthly_budget_calculation: "monthlyBudgetCalculationsCollection",
			be_payee: "payeesCollection",
			payee: "payeesCollection",
			be_scheduled_transaction: "scheduledTransactionsCollection",
			scheduled_transaction: "scheduledTransactionsCollection",
			be_scheduled_subtransaction: "scheduledSubTransactionsCollection",
			scheduled_subtransaction: "scheduledSubTransactionsCollection"
		}[modelName.replace(/-/g, "_").toLowerCase()] || null;
	}
	function createStoreAdapter(em) {
		return {
			peekAll(modelName) {
				const nativeMethodName = mapModelNameToGetAllMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === "function") {
					const items = em[nativeMethodName]();
					return {
						length: items.length,
						toArray() {
							return items;
						},
						map(cb) {
							return items.map(cb);
						},
						filter(cb) {
							return items.filter(cb);
						}
					};
				}
				const items = getEntitiesFromCollection(getCollectionByName(em, mapModelNameToCollectionName(modelName)));
				return {
					length: items.length,
					toArray() {
						return items;
					},
					map(cb) {
						return items.map(cb);
					},
					filter(cb) {
						return items.filter(cb);
					}
				};
			},
			peekRecord(modelName, id) {
				const nativeMethodName = mapModelNameToFindMethod(modelName);
				if (nativeMethodName && typeof em[nativeMethodName] === "function") {
					const rec = em[nativeMethodName](id);
					if (rec) return rec;
				}
				const coll = getCollectionByName(em, mapModelNameToCollectionName(modelName));
				if (coll && coll.collectionByEntityId?.dictionaryObj) {
					const rec = coll.collectionByEntityId.dictionaryObj[id];
					if (rec) return rec;
				}
				if (coll && coll.collectionById?.dictionaryObj) {
					const rec = coll.collectionById.dictionaryObj[id];
					if (rec) return rec;
				}
				return this.peekAll(modelName).toArray().find((r) => r.id === id || r.entityId === id || safeGet(r, "id") === id) || null;
			},
			_isAdapter: true,
			_underlyingEntityManager: em
		};
	}
	try {
		const bvm = container.lookup("service:budget")?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) return createStoreAdapter(em);
	} catch (e) {}
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (!obj) continue;
			if (typeof obj.getEntityManager === "function") {
				const em = obj.getEntityManager();
				if (em) return createStoreAdapter(em);
			}
			if (typeof obj.getTransactionById === "function") return createStoreAdapter(obj);
			for (const prop of [
				"budgetViewModel",
				"entityManager",
				"syncService"
			]) try {
				const val = obj[prop];
				if (val) {
					if (typeof val.getEntityManager === "function") {
						const em = val.getEntityManager();
						if (em) return createStoreAdapter(em);
					}
					if (typeof val.getTransactionById === "function") return createStoreAdapter(val);
				}
			} catch (e) {}
		}
	} catch (e) {}
	try {
		const cache = container.cache || {};
		for (const key of Object.keys(cache)) {
			const obj = cache[key];
			if (obj && typeof obj.peekRecord === "function" && typeof obj.peekAll === "function" && !obj._isAdapter) return obj;
		}
	} catch (e) {}
	for (const key of [
		"service:ynab-store-service",
		"service:store",
		"store:main",
		"service:ynab-store"
	]) try {
		const store = container.lookup(key);
		if (store && typeof store.peekRecord === "function" && typeof store.peekAll === "function" && !store._isAdapter) return store;
	} catch (e) {}
	return null;
}
//#endregion
//#region src/extension/bridge/navigationAndDiagnostics.ts
var TRANSACTION_HIGHLIGHT_BG = "color-mix(in srgb, var(--ynab-color-warning, var(--currencyCaution)) 40%, transparent)";
function triggerNativeSync() {
	try {
		window.dispatchEvent(new Event("focus"));
		document.dispatchEvent(new Event("visibilitychange"));
		document.body.dispatchEvent(new Event("focus"));
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to dispatch events:`, e);
	}
	try {
		const owner = getEmberOwner();
		if (owner) {
			const syncService = owner.lookup("service:ynab-sync") || owner.lookup("service:sync") || owner.lookup("service:ynab-sync-service") || owner.lookup("service:sync-service") || owner.lookup("service:syncManager") || owner.lookup("service:sync-manager");
			if (syncService) {
				const syncMethod = syncService.syncBudgetData || syncService.sync || syncService.triggerSync || syncService.syncBudget;
				if (typeof syncMethod === "function") {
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
var SAFE_MONTH_PARAM_RE$1 = /^\d{4}-\d{2}(-\d{2})?$|^\d{6}$/;
function transitionToNativeMonth(monthParam) {
	if (!monthParam || typeof monthParam !== "string" || !SAFE_MONTH_PARAM_RE$1.test(monthParam)) return false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
			if (router) {
				const budgetVersionId = extractBudgetVersionFromPage();
				const targetUrl = budgetVersionId ? `/${budgetVersionId}/budget/${monthParam}` : `/budget/${monthParam}`;
				if (typeof router.transitionTo === "function") {
					try {
						router.transitionTo(targetUrl);
						return true;
					} catch (e1) {
						console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] URL transition failed:`, e1);
					}
					const budgetVersion = budgetVersionId || extractBudgetVersionFromPage();
					const prefix = (router.currentRouteName || "").split(".")[0] || "collab";
					const routesToTry = [
						`${prefix}.budget.index`,
						`${prefix}.budget`,
						"budget.index",
						"budget"
					];
					for (const routeName of routesToTry) try {
						if (budgetVersion && routeName.startsWith(prefix)) {
							router.transitionTo(routeName, budgetVersion, monthParam);
							return true;
						} else {
							router.transitionTo(routeName, monthParam);
							return true;
						}
					} catch (err) {
						console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Route transition for ${routeName} failed:`, err);
					}
				} else console.error(`[${getTimestamp()}] [Advanced Plan Bridge] router.transitionTo is not a function:`, typeof router.transitionTo);
			} else console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate router service.`);
		} else console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Could not locate Ember owner.`);
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to transition native month:`, e);
	}
	return false;
}
function refreshNativeRoute() {
	try {
		const owner = getEmberOwner();
		if (owner) {
			const router = owner.lookup("service:router") || owner.lookup("service:ynab-router");
			if (router && typeof router.refresh === "function") {
				router.refresh();
				return true;
			}
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to refresh native route:`, e);
	}
	return false;
}
function findElementForTransaction(transactionId, owner) {
	const rows = document.querySelectorAll(".ynab-grid-body-row, .ynab-grid-row, tr");
	const viewRegistry = owner.lookup("-view-registry:main") || owner.lookup("service:-view-registry");
	if (!viewRegistry) return null;
	for (const row of Array.from(rows)) {
		let view = null;
		let currentEl = row;
		while (currentEl && !view) {
			if (currentEl.id) view = viewRegistry[currentEl.id];
			currentEl = currentEl.parentElement;
		}
		if (view) {
			const tx = view.transaction || safeGet(view, "transaction");
			if (tx && (tx.id === transactionId || safeGet(tx, "id") === transactionId)) return row;
			const rowContent = view.row || safeGet(view, "row");
			if (rowContent) {
				const rowTx = rowContent.transaction || safeGet(rowContent, "transaction");
				if (rowTx && (rowTx.id === transactionId || safeGet(rowTx, "id") === transactionId)) return row;
				const rowContentTx = rowContent.content || safeGet(rowContent, "content");
				if (rowContentTx && (rowContentTx.id === transactionId || safeGet(rowContentTx, "id") === transactionId)) return row;
			}
		}
	}
	return null;
}
function applySelectionAndScroll(owner, transactionId) {
	try {
		const store = owner.lookup("service:store");
		let txRecord = null;
		if (store) {
			const txModelName = store.peekAll("be_transaction").length > 0 ? "be_transaction" : "transaction";
			txRecord = store.peekRecord(txModelName, transactionId);
		}
		const accountController = owner.lookup("controller:accounts/account");
		if (accountController) {
			try {
				accountController.set("focusedTransactionId", transactionId);
			} catch (e) {}
			if (txRecord) try {
				accountController.set("focusedTransaction", txRecord);
			} catch (e) {}
			try {
				accountController.set("selectedTransactionId", transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountController.get("selectedTransactionIds");
				if (currentSelected && typeof currentSelected.clear === "function") {
					currentSelected.clear();
					if (typeof currentSelected.addObject === "function") currentSelected.addObject(transactionId);
					else if (typeof currentSelected.add === "function") currentSelected.add(transactionId);
				} else accountController.set("selectedTransactionIds", [transactionId]);
			} catch (e) {}
		}
		const accountsController = owner.lookup("controller:accounts");
		if (accountsController) {
			try {
				accountsController.set("focusedTransactionId", transactionId);
			} catch (e) {}
			try {
				accountsController.set("selectedTransactionId", transactionId);
			} catch (e) {}
			try {
				const currentSelected = accountsController.get("selectedTransactionIds");
				if (currentSelected && typeof currentSelected.clear === "function") {
					currentSelected.clear();
					if (typeof currentSelected.addObject === "function") currentSelected.addObject(transactionId);
					else if (typeof currentSelected.add === "function") currentSelected.add(transactionId);
				} else accountsController.set("selectedTransactionIds", [transactionId]);
			} catch (e) {}
		}
		const el = findElementForTransaction(transactionId, owner);
		if (el) {
			el.scrollIntoView({
				behavior: "smooth",
				block: "center"
			});
			const originalBg = el.style.backgroundColor;
			el.style.transition = "background-color 0.5s ease";
			el.style.backgroundColor = TRANSACTION_HIGHLIGHT_BG;
			setTimeout(() => {
				el.style.backgroundColor = originalBg;
			}, 1500);
		}
	} catch (err) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Error in applySelectionAndScroll:`, err);
	}
}
function findTransactionRecord(transactionId, owner) {
	try {
		const bvm = owner.lookup("service:budget")?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			const record = em.getTransactionById?.(transactionId) || em.getSubTransactionById?.(transactionId) || em.getScheduledTransactionById?.(transactionId) || em.getScheduledSubTransactionById?.(transactionId);
			if (record) return record;
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to peek in EntityManager:`, e);
	}
	const store = getStoreService(owner);
	if (store) try {
		const record = store.peekRecord("be_transaction", transactionId) || store.peekRecord("transaction", transactionId) || store.peekRecord("be_subtransaction", transactionId) || store.peekRecord("subtransaction", transactionId);
		if (record) return record;
	} catch (e) {}
	return null;
}
var activeNavCheckTimers = [];
var activeNavHighlightTimers = [];
function clearPendingNavigationTimers() {
	for (const id of activeNavCheckTimers) clearTimeout(id);
	activeNavCheckTimers = [];
	for (const id of activeNavHighlightTimers) clearTimeout(id);
	activeNavHighlightTimers = [];
}
function navigateToTransaction(accountId, transactionId) {
	clearPendingNavigationTimers();
	const owner = getEmberOwner();
	if (!owner) return;
	const accountsService = owner.lookup("service:accounts");
	const tryNativeJump = () => {
		if (accountsService && typeof accountsService.jumpToTransaction === "function") {
			const txRecord = findTransactionRecord(transactionId, owner);
			if (txRecord) {
				accountsService.jumpToTransaction(txRecord);
				const highlightIntervals = [
					100,
					300,
					600,
					1e3,
					1500,
					2e3
				];
				const highlightTimers = [];
				highlightIntervals.forEach((delay) => {
					const timerId = setTimeout(() => {
						const el = findElementForTransaction(transactionId, owner);
						if (el && !el.__highlighted) {
							highlightTimers.forEach((id) => clearTimeout(id));
							activeNavHighlightTimers = [];
							el.__highlighted = true;
							const originalBg = el.style.backgroundColor;
							el.style.transition = "background-color 0.5s ease";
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
	if (tryNativeJump()) return;
	const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
	if (!router) return;
	const selectParam = accountId;
	try {
		router.transitionTo("accounts.select", selectParam);
	} catch (err) {
		const prefixedSelectRoute = `${(router.currentRouteName || "").split(".")[0] || "collab"}.accounts.select`;
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Relative transition failed, trying prefixed fallback:`, prefixedSelectRoute, err);
		try {
			router.transitionTo(prefixedSelectRoute, selectParam);
		} catch (err2) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Select transition failed, trying direct URL navigation as final fallback`, err2);
			const budgetId = extractBudgetVersionFromPage();
			if (budgetId && accountId) try {
				router.transitionTo(`/${budgetId}/accounts/${accountId}`);
			} catch (err3) {
				console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Direct URL transition failed`, err3);
			}
		}
	}
	let jumpSuccessful = false;
	const checkIntervals = [
		50,
		150,
		300,
		450,
		600,
		800,
		1e3,
		1500,
		2e3,
		3e3
	];
	const checkTimers = [];
	checkIntervals.forEach((delay) => {
		const timerId = setTimeout(() => {
			if (jumpSuccessful) return;
			if (tryNativeJump()) {
				jumpSuccessful = true;
				checkTimers.forEach((id) => clearTimeout(id));
				activeNavCheckTimers = [];
			} else if (delay === 3e3) {
				activeNavCheckTimers = [];
				console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Native jump failed after 3000ms. Applying manual custom selection/scroll.`);
				applySelectionAndScroll(owner, transactionId);
			}
		}, delay);
		checkTimers.push(timerId);
		activeNavCheckTimers.push(timerId);
	});
}
//#endregion
//#region src/extension/page_script.ts
generateUUID();
var SAFE_ENTITY_ID_RE = /^[0-9a-z_-]{1,128}$/i;
var STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var SAFE_MONTH_PARAM_RE = /^\d{4}-\d{2}(-\d{2})?$|^\d{6}$/;
var ISO_MONTH_RE = /^\d{4}-\d{2}(-\d{2})?$/;
function isSafeEntityId(value) {
	return typeof value === "string" && SAFE_ENTITY_ID_RE.test(value);
}
function isValidBudgetId(value) {
	return typeof value === "string" && STRICT_UUID_RE.test(value);
}
function isSafeMonthParam(value) {
	return typeof value === "string" && SAFE_MONTH_PARAM_RE.test(value);
}
function isIsoMonthStr(value) {
	return typeof value === "string" && ISO_MONTH_RE.test(value);
}
var pageSessionStartTime = Date.now();
var previousBudgetedValues = /* @__PURE__ */ new Map();
var sessionEditedMcbs = /* @__PURE__ */ new Set();
var lastUndoChangesetMovementIds = /* @__PURE__ */ new Set();
var lastUndoChangesetMcbIds = /* @__PURE__ */ new Set();
var txDeltaSeq = 0;
function hasTransactionDeltaEntities(changedEntities) {
	if (!changedEntities || typeof changedEntities !== "object") return false;
	const txs = changedEntities.be_transactions;
	const subtxs = changedEntities.be_subtransactions;
	const groups = changedEntities.be_transaction_groups;
	return Array.isArray(txs) && txs.length > 0 || Array.isArray(subtxs) && subtxs.length > 0 || Array.isArray(groups) && groups.length > 0;
}
function cacheBudgetedValues(mcbs, source) {
	if (!mcbs || isPerformingNativeUndo || source === "undo") return;
	for (const mcb of mcbs) if (mcb && mcb.id && typeof mcb.budgeted === "number") previousBudgetedValues.set(mcb.id, mcb.budgeted);
}
var capturedHeaders = {};
var capturedBudgetId = extractBudgetVersionFromPage();
var capturedBudgetVersionId = "";
var capturedSchemaVersion = 42;
var capturedActiveUserId = extractActiveUserIdFromDOM();
var hasCapturedAuthHeaders = false;
var pendingFetchBudget = false;
var inFlightOrSeenNativeBootstrap = false;
function captureAuthHeaders(headers, isCatalog) {
	if (!headers["x-session-token"]) return false;
	const wasCaptured = hasCapturedAuthHeaders;
	if (!hasCapturedAuthHeaders || isCatalog) {
		capturedHeaders = {
			...capturedHeaders,
			...headers,
			"content-type": "application/x-www-form-urlencoded; charset=UTF-8",
			accept: "application/json, text/javascript, */*; q=0.01"
		};
		delete capturedHeaders["x-castle-client-id"];
		delete capturedHeaders["x-castle-signature"];
		delete capturedHeaders["content-length"];
		hasCapturedAuthHeaders = true;
		if (!wasCaptured) bridgePostMessage({
			namespace: NAMESPACE,
			type: "PAGE_SCRIPT_READY"
		});
		if (pendingFetchBudget) pendingFetchBudget = false;
		if (pendingBackfill && !inFlightOrSeenNativeBootstrap) {
			pendingBackfill = false;
			triggerBackfill();
		}
		return true;
	}
	return false;
}
var OriginalXHR = window.XMLHttpRequest;
window.XMLHttpRequest = function() {
	const xhr = new OriginalXHR();
	let requestUrl = "";
	const pendingHeaders = {};
	let isCatalogRequest = false;
	let requestBody = "";
	let isBackfillRequest = false;
	const originalOpen = xhr.open.bind(xhr);
	xhr.open = function(method, url, ...rest) {
		requestUrl = url;
		isCatalogRequest = url.includes("/api/v1/catalog");
		return originalOpen(method, url, ...rest);
	};
	const originalSetRequestHeader = xhr.setRequestHeader.bind(xhr);
	xhr.setRequestHeader = function(name, value) {
		const lower = name.toLowerCase();
		if (lower.includes("x-session") || lower.includes("x-castle") || lower.includes("x-ynab") || lower.includes("x-requested") || lower === "authorization") pendingHeaders[lower] = value;
		return originalSetRequestHeader(name, value);
	};
	const originalSend = xhr.send.bind(xhr);
	xhr.send = function(body) {
		if (isCatalogRequest) {
			const bodyStr = body && typeof body === "string" ? body : "";
			if (requestUrl.includes("syncCatalogData") || bodyStr.includes("syncCatalogData")) isCatalogRequest = false;
		}
		if (isCatalogRequest) {}
		if (body && typeof body === "string" && isCatalogRequest) {
			requestBody = body;
			try {
				let reqData = null;
				const trimmed = body.trim();
				if (trimmed.startsWith("{")) reqData = JSON.parse(trimmed);
				else {
					const reqDataStr = new URLSearchParams(body).get("request_data");
					if (reqDataStr) reqData = JSON.parse(reqDataStr);
				}
				if (reqData) {
					if (hasTransactionDeltaEntities(reqData.changed_entities)) txDeltaSeq++;
					if (autoTombstoneMoneyMovements(reqData)) {
						if (trimmed.startsWith("{")) body = JSON.stringify(reqData);
						else {
							const params = new URLSearchParams(body);
							params.set("request_data", JSON.stringify(reqData));
							body = params.toString();
						}
						requestBody = body;
					}
					if (reqData.sync_type === "bootstrap") {
						inFlightOrSeenNativeBootstrap = true;
						pendingBackfill = false;
						if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
						capturedBudgetId = extractBudgetVersionFromPage();
					} else if (reqData.sync_type === "backfill") isBackfillRequest = true;
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === "number") capturedSchemaVersion = reqData.schema_version;
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse request body in send:`, e);
			}
		}
		if (pendingHeaders["x-session-token"]) captureAuthHeaders(pendingHeaders, isCatalogRequest);
		xhr.addEventListener("load", function() {
			if (!hasCapturedAuthHeaders && pendingHeaders["x-session-token"]) captureAuthHeaders(pendingHeaders, isCatalogRequest);
			if (isCatalogRequest) try {
				if (isBackfillRequest || requestBody && requestBody.includes("backfill")) {
					scheduleSocReconciliation(100, "backfill_xhr_completion");
					return;
				}
				const data = JSON.parse(xhr.responseText);
				if (data && data.changed_entities) cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
				if (requestUrl.includes("operation_name=getInitialUserData") || requestBody && requestBody.includes("getInitialUserData")) bridgePostMessage({
					namespace: NAMESPACE,
					type: "INITIAL_USER_DATA",
					payload: data
				});
				else setTimeout(() => {
					forwardCatalogResponse(data, requestBody);
				}, 0);
			} catch {}
		});
		return originalSend(body);
	};
	return xhr;
};
Object.setPrototypeOf(window.XMLHttpRequest, OriginalXHR);
Object.defineProperty(window.XMLHttpRequest, "prototype", {
	value: OriginalXHR.prototype,
	writable: false
});
var OriginalFetch = window.fetch;
window.fetch = async function(input, init) {
	let url = "";
	if (typeof input === "string") url = input;
	else if (input instanceof URL) url = input.toString();
	else if (input instanceof Request) url = input.url;
	const isCatalog = url.includes("/api/v1/catalog");
	let isBudgetData = isCatalog;
	if (isCatalog) {
		const bodyStr = init && init.body && typeof init.body === "string" ? init.body : "";
		if (url.includes("syncCatalogData") || bodyStr.includes("syncCatalogData")) isBudgetData = false;
	}
	const getHeader = (name) => {
		const lowerName = name.toLowerCase();
		if (init && init.headers) {
			let val = null;
			if (init.headers instanceof Headers) val = init.headers.get(lowerName);
			else if (Array.isArray(init.headers)) {
				const found = init.headers.find(([n]) => n.toLowerCase() === lowerName);
				val = found ? found[1] : null;
			} else if (typeof init.headers === "object") {
				const record = init.headers;
				val = record[lowerName] ?? record[name] ?? null;
			}
			if (val !== null) return val;
		}
		if (input instanceof Request && input.headers) return input.headers.get(lowerName);
		return null;
	};
	const isExtensionRequest = getHeader("x-mm-client-request") === "true";
	const headersToCapture = {};
	if (!isExtensionRequest) {
		const processHeader = (name, value) => {
			const lower = name.toLowerCase();
			if (lower.includes("x-session") || lower.includes("x-castle") || lower.includes("x-ynab") || lower.includes("x-requested") || lower === "authorization") headersToCapture[lower] = value;
		};
		if (input instanceof Request && input.headers) input.headers.forEach((value, name) => processHeader(name, value));
		if (init && init.headers) {
			if (init.headers instanceof Headers) init.headers.forEach((value, name) => processHeader(name, value));
			else if (Array.isArray(init.headers)) for (const [name, value] of init.headers) processHeader(name, value);
			else if (typeof init.headers === "object") for (const [name, value] of Object.entries(init.headers)) processHeader(name, value);
		}
	}
	let fetchInput = input;
	let fetchInit = init;
	let requestBody = "";
	let isBackfillRequest = false;
	if (isBudgetData && !isExtensionRequest) {
		if (init && init.body && typeof init.body === "string") requestBody = init.body;
		else if (input instanceof Request) try {
			requestBody = await input.clone().text();
		} catch {}
		if (requestBody && requestBody.includes("syncCatalogData")) isBudgetData = false;
		if (isBudgetData && requestBody) try {
			let reqData = null;
			const trimmed = requestBody.trim();
			if (trimmed.startsWith("{")) reqData = JSON.parse(trimmed);
			else {
				const reqDataStr = new URLSearchParams(requestBody).get("request_data");
				if (reqDataStr) reqData = JSON.parse(reqDataStr);
			}
			if (reqData) {
				if (hasTransactionDeltaEntities(reqData.changed_entities)) txDeltaSeq++;
				if (autoTombstoneMoneyMovements(reqData)) {
					if (trimmed.startsWith("{")) requestBody = JSON.stringify(reqData);
					else {
						const params = new URLSearchParams(requestBody);
						params.set("request_data", JSON.stringify(reqData));
						requestBody = params.toString();
					}
					if (fetchInit !== void 0) fetchInit = {
						...fetchInit,
						body: requestBody
					};
					else if (fetchInput instanceof Request) fetchInput = new Request(fetchInput, { body: requestBody });
					else fetchInit = { body: requestBody };
				}
				if (reqData.sync_type === "bootstrap") {
					inFlightOrSeenNativeBootstrap = true;
					pendingBackfill = false;
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					capturedBudgetId = extractBudgetVersionFromPage();
				} else if (reqData.sync_type === "backfill") isBackfillRequest = true;
				else if (reqData.changed_entities) {}
				if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
				if (typeof reqData.schema_version === "number") capturedSchemaVersion = reqData.schema_version;
				capturedBudgetId = extractBudgetVersionFromPage();
			}
		} catch (e) {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse fetch request body:`, e);
		}
	}
	if (!isExtensionRequest && headersToCapture["x-session-token"]) captureAuthHeaders(headersToCapture, isCatalog);
	const response = await OriginalFetch(fetchInput, fetchInit);
	if (isBudgetData && !isExtensionRequest && response.ok) try {
		if (isBackfillRequest || requestBody && requestBody.includes("backfill")) {
			scheduleSocReconciliation(100, "backfill_fetch_completion");
			return response;
		}
		response.clone().json().then((data) => {
			if (data && data.changed_entities) cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
			if (url.includes("operation_name=getInitialUserData") || requestBody && requestBody.includes("getInitialUserData")) bridgePostMessage({
				namespace: NAMESPACE,
				type: "INITIAL_USER_DATA",
				payload: data
			});
			else setTimeout(() => {
				forwardCatalogResponse(data, requestBody);
			}, 0);
		}).catch(() => {});
	} catch (e) {}
	return response;
};
function getPropertyValue(model, field) {
	if (!model) return null;
	const aliases = [
		field,
		"__" + field,
		"_" + field
	];
	const snake = field.replace(/([A-Z])/g, "_$1").toLowerCase();
	if (snake !== field) {
		aliases.push(snake);
		aliases.push("__" + snake);
		aliases.push("_" + snake);
	}
	if (field === "toMonthlySubcategoryBudgetId") {
		aliases.push("to_entities_monthly_subcategory_budget_id");
		aliases.push("__to_entities_monthly_subcategory_budget_id");
	}
	if (field === "fromMonthlySubcategoryBudgetId") {
		aliases.push("from_entities_monthly_subcategory_budget_id");
		aliases.push("__from_entities_monthly_subcategory_budget_id");
	}
	if (field === "moneyMovementGroupId") {
		aliases.push("entities_money_movement_group_id");
		aliases.push("__entities_money_movement_group_id");
	}
	if (field === "userId") {
		aliases.push("user_id");
		aliases.push("__user_id");
	}
	if (field === "firstName") {
		aliases.push("first_name");
		aliases.push("__first_name");
	}
	for (const alias of aliases) if (model[alias] !== void 0 && model[alias] !== null) return model[alias];
	if (model.get) try {
		const val = model.get(field);
		if (val !== void 0 && val !== null) return val;
	} catch (e) {}
	return null;
}
function extractListFromCollection(coll) {
	if (!coll) return [];
	let records = null;
	if (Array.isArray(coll)) records = coll;
	else if (coll.models) records = coll.models;
	else if (coll.content) records = coll.content;
	else if (coll._models) records = coll._models;
	else if (coll.items) records = coll.items;
	else if (typeof coll.toArray === "function") try {
		records = coll.toArray();
	} catch (e) {}
	if (!records && typeof coll.get === "function") try {
		records = coll.get("content");
	} catch (e) {}
	return Array.from(records || []);
}
function getRecentMovesData() {
	try {
		const owner = getEmberOwner();
		const em = owner?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
		if (!em) return { error: "EntityManager not found" };
		const movementsColl = em.budgetSourceCollections?.map?.moneyMovementsCollection;
		const groupsColl = em.budgetSourceCollections?.map?.moneyMovementGroupsCollection;
		const movementsList = extractListFromCollection(movementsColl).filter((m) => {
			if (!m) return false;
			return !(getPropertyValue(m, "isTombstone") === true || getPropertyValue(m, "is_tombstone") === true || m.isTombstone === true || m.isDeleted === true);
		});
		const groupsList = extractListFromCollection(groupsColl).filter((g) => {
			if (!g) return false;
			return !(getPropertyValue(g, "isTombstone") === true || getPropertyValue(g, "is_tombstone") === true || g.isTombstone === true || g.isDeleted === true);
		});
		const movementsFields = [
			"id",
			"amount",
			"source",
			"type",
			"moveStartedAt",
			"moveAcceptedAt",
			"moneyMovementGroupId",
			"fromMonthlySubcategoryBudgetId",
			"toMonthlySubcategoryBudgetId",
			"performedByUserId",
			"entityId"
		];
		const groupsFields = [
			"id",
			"month",
			"source",
			"groupCreatedAt",
			"performedByUserId",
			"deletedEntitiesSubcategoryId",
			"deletedSubCategoryId",
			"entityId"
		];
		const serializedMovements = movementsList.map((m) => serializeEmberModel(m, movementsFields));
		const serializedGroups = groupsList.map((g) => serializeEmberModel(g, groupsFields));
		const memberMap = {};
		const memberColl = em.familyCollections?.map?.feFamilyMembersCollection || em.familyCollections?.map?.familyMembersCollection || em.familyCollections?.map?.budgetMembersCollection || em.catalogCollections?.map?.feFamilyMembersCollection || em.catalogCollections?.map?.familyMembersCollection || em.catalogCollections?.map?.budgetMembersCollection;
		if (memberColl) extractListFromCollection(memberColl).forEach((m) => {
			const id = getPropertyValue(m, "userId") || getPropertyValue(m, "id");
			const name = getPropertyValue(m, "firstName") || getPropertyValue(m, "name");
			const initial = getPropertyValue(m, "displayInitial") || name?.trim().charAt(0).toUpperCase() || "";
			if (id && name) memberMap[id] = {
				name,
				initial
			};
		});
		let activeUserId = null;
		try {
			const userSvc = owner?.lookup("service:user") || owner?.lookup("service:ynab-user") || owner?.lookup("service:session");
			const activeUser = userSvc?.user || userSvc?.currentUser;
			const activeUserName = getPropertyValue(activeUser, "name") || activeUser?.userName;
			const activeUserIdVal = getPropertyValue(activeUser, "id");
			activeUserId = activeUserIdVal || null;
			const activeUserInitial = getPropertyValue(activeUser, "displayInitial") || activeUserName?.trim().charAt(0).toUpperCase() || "";
			if (activeUserIdVal && activeUserName) memberMap[activeUserIdVal] = {
				name: activeUserName,
				initial: activeUserInitial
			};
		} catch (e) {}
		if (movementsList.length > 0) {}
		return {
			movements: serializedMovements,
			groups: serializedGroups,
			members: memberMap,
			activeUserId
		};
	} catch (e) {
		const msg = getErrorMessage(e);
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Error in getRecentMovesData:`, msg);
		return { error: msg };
	}
}
function serializeEmberModel(model, fields) {
	const obj = {};
	fields.forEach((field) => {
		try {
			let val = getPropertyValue(model, field);
			if (val && typeof val === "object" && val._isAMomentObject) val = val.format("YYYY-MM-DDTHH:mm:ss.SSSZ");
			else if (val && typeof val === "object" && val.toISOString) val = val.toISOString();
			obj[field] = val;
		} catch (e) {
			obj[field] = null;
		}
	});
	return obj;
}
function getMonthlyBudgetsFromEmber() {
	const owner = getEmberOwner();
	if (!owner) return [];
	const store = getStoreService(owner);
	if (!store) return [];
	try {
		const modelNames = [
			"be_monthly_budget",
			"monthly_budget",
			"monthly-budget",
			"be-monthly-budget"
		];
		let allBudgets = [];
		for (const name of modelNames) try {
			const peeked = store.peekAll(name);
			if (peeked && peeked.length > 0) {
				allBudgets = peeked.toArray();
				break;
			}
		} catch {}
		if (allBudgets.length === 0) return [];
		return allBudgets.map((mb) => {
			return {
				id: safeGet(mb, "id") || "",
				month: safeGetDateString(mb, "month"),
				to_be_budgeted: safeGet(mb, "toBeBudgeted") !== void 0 ? safeGet(mb, "toBeBudgeted") : safeGet(mb, "to_be_budgeted") || 0,
				income: safeGet(mb, "income") !== void 0 ? safeGet(mb, "income") : 0,
				note: safeGet(mb, "note") || null
			};
		});
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to fetch monthly budgets from Ember store:`, e);
	}
	return [];
}
function forwardCatalogResponse(data, requestBodyStr, source = "xhr_intercept") {
	let syncType = "delta";
	let bodyDeviceKnowledge = void 0;
	let reqChangedEntities = null;
	let reqBudgetVersionId = "";
	if (requestBodyStr) try {
		let reqData = null;
		const trimmed = requestBodyStr.trim();
		if (trimmed.startsWith("{")) reqData = JSON.parse(trimmed);
		else {
			const reqDataStr = new URLSearchParams(requestBodyStr).get("request_data");
			if (reqDataStr) reqData = JSON.parse(reqDataStr);
		}
		if (reqData) {
			if (reqData.sync_type) syncType = reqData.sync_type;
			if (reqData.changed_entities) reqChangedEntities = reqData.changed_entities;
			if (typeof reqData.budget_version_id === "string" && reqData.budget_version_id) reqBudgetVersionId = reqData.budget_version_id;
			if (!capturedBudgetVersionId && reqBudgetVersionId) capturedBudgetVersionId = reqBudgetVersionId;
			capturedBudgetId = extractBudgetVersionFromPage();
			if (typeof reqData.ending_device_knowledge === "number") bodyDeviceKnowledge = reqData.ending_device_knowledge;
			else if (typeof reqData.starting_device_knowledge === "number") bodyDeviceKnowledge = reqData.starting_device_knowledge;
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse request body for sync type:`, getErrorMessage(e));
	}
	const currentActiveBudgetBeforeIngest = extractBudgetVersionFromPage() || capturedBudgetVersionId;
	if ((source === "extension_fetch" || syncType === "backfill") && reqBudgetVersionId && currentActiveBudgetBeforeIngest && reqBudgetVersionId !== currentActiveBudgetBeforeIngest) return;
	const responseData = data?.data || data;
	if (!responseData) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] No responseData found in payload!`);
		return;
	}
	const entities = responseData.changed_entities || {};
	const beBudget = entities.be_budget || (Array.isArray(entities.be_budgets) ? entities.be_budgets[0] : null);
	if (beBudget) {
		const versionId = beBudget.id || beBudget.budget_id;
		if (versionId) {
			capturedBudgetId = versionId;
			capturedBudgetVersionId = versionId;
			try {
				document.documentElement.setAttribute("data-ynab-active-budget-id", versionId);
			} catch {}
		}
	}
	const currentActiveBudget = extractBudgetVersionFromPage();
	if (currentActiveBudget) {
		capturedBudgetId = currentActiveBudget;
		if (!capturedBudgetVersionId) capturedBudgetVersionId = currentActiveBudget;
	}
	const masterCategories = entities.be_master_categories || [];
	const subcategories = entities.be_subcategories || [];
	const mcbs = entities.be_monthly_subcategory_budgets || [];
	cacheBudgetedValues(mcbs, source);
	const mcbcs = entities.be_monthly_subcategory_budget_calculations || [];
	const mbcals = entities.be_monthly_budget_calculations || [];
	function mergeEntityArrays(primary, secondary) {
		if (!secondary || secondary.length === 0) return primary || [];
		if (!primary || primary.length === 0) return secondary || [];
		const map = /* @__PURE__ */ new Map();
		for (const item of secondary) {
			const id = item?.id || item?.entity_id || item?.entityId;
			if (id) map.set(id, item);
		}
		for (const item of primary) {
			const id = item?.id || item?.entity_id || item?.entityId;
			if (id) {
				const prev = map.get(id);
				map.set(id, prev ? {
					...prev,
					...item
				} : item);
			}
		}
		return Array.from(map.values());
	}
	function unpackTransactionGroups(groups) {
		const txs = [];
		const subtxs = [];
		for (const group of groups) {
			if (!group) continue;
			const isTombstone = Boolean(group.is_tombstone);
			if (group.be_transaction) {
				const tx = { ...group.be_transaction };
				if (isTombstone) tx.is_tombstone = true;
				txs.push(tx);
			} else if (isTombstone && group.id) txs.push({
				id: group.id,
				is_tombstone: true
			});
			if (group.be_subtransactions && Array.isArray(group.be_subtransactions)) for (const st of group.be_subtransactions) {
				const sub = { ...st };
				if (isTombstone) sub.is_tombstone = true;
				subtxs.push(sub);
			}
		}
		return {
			txs,
			subtxs
		};
	}
	function unpackScheduledTransactionGroups(groups) {
		const schedTxs = [];
		const schedSubtxs = [];
		for (const group of groups) {
			if (!group) continue;
			const isTombstone = Boolean(group.is_tombstone);
			const rawSchedTx = group.be_scheduled_transaction || group.scheduled_transaction;
			if (rawSchedTx) {
				const tx = { ...rawSchedTx };
				if (isTombstone) tx.is_tombstone = true;
				schedTxs.push(tx);
			} else if (isTombstone && group.id) schedTxs.push({
				id: group.id,
				is_tombstone: true
			});
			const rawSchedSubtxs = group.be_scheduled_subtransactions || group.scheduled_subtransactions;
			if (rawSchedSubtxs && Array.isArray(rawSchedSubtxs)) for (const st of rawSchedSubtxs) {
				const sub = { ...st };
				if (isTombstone) sub.is_tombstone = true;
				schedSubtxs.push(sub);
			}
		}
		return {
			schedTxs,
			schedSubtxs
		};
	}
	let transactions = entities.be_transactions || [];
	let subtransactions = entities.be_subtransactions || [];
	if (entities.be_transaction_groups && Array.isArray(entities.be_transaction_groups)) {
		const unpacked = unpackTransactionGroups(entities.be_transaction_groups);
		transactions = [...transactions, ...unpacked.txs];
		subtransactions = [...subtransactions, ...unpacked.subtxs];
	}
	if (reqChangedEntities) {
		let reqTxs = reqChangedEntities.be_transactions || [];
		let reqSubtxs = reqChangedEntities.be_subtransactions || [];
		if (reqChangedEntities.be_transaction_groups && Array.isArray(reqChangedEntities.be_transaction_groups)) {
			const unpackedReq = unpackTransactionGroups(reqChangedEntities.be_transaction_groups);
			reqTxs = [...reqTxs, ...unpackedReq.txs];
			reqSubtxs = [...reqSubtxs, ...unpackedReq.subtxs];
		}
		transactions = mergeEntityArrays(transactions, reqTxs);
		subtransactions = mergeEntityArrays(subtransactions, reqSubtxs);
	}
	if (transactions.length > 0 || subtransactions.length > 0) txDeltaSeq++;
	const payees = entities.be_payees || [];
	const accounts = entities.be_accounts || [];
	let scheduledTransactions = entities.be_scheduled_transactions || [];
	let scheduledSubtransactions = entities.be_scheduled_subtransactions || [];
	if (entities.be_scheduled_transaction_groups && Array.isArray(entities.be_scheduled_transaction_groups)) {
		const unpackedSched = unpackScheduledTransactionGroups(entities.be_scheduled_transaction_groups);
		scheduledTransactions = [...scheduledTransactions, ...unpackedSched.schedTxs];
		scheduledSubtransactions = [...scheduledSubtransactions, ...unpackedSched.schedSubtxs];
	}
	if (reqChangedEntities) {
		let reqSchedTxs = reqChangedEntities.be_scheduled_transactions || [];
		let reqSchedSubtxs = reqChangedEntities.be_scheduled_subtransactions || [];
		if (reqChangedEntities.be_scheduled_transaction_groups && Array.isArray(reqChangedEntities.be_scheduled_transaction_groups)) {
			const unpackedReqSched = unpackScheduledTransactionGroups(reqChangedEntities.be_scheduled_transaction_groups);
			reqSchedTxs = [...reqSchedTxs, ...unpackedReqSched.schedTxs];
			reqSchedSubtxs = [...reqSchedSubtxs, ...unpackedReqSched.schedSubtxs];
		}
		if (reqSchedTxs.length > 0) scheduledTransactions = mergeEntityArrays(scheduledTransactions, reqSchedTxs);
		if (reqSchedSubtxs.length > 0) scheduledSubtransactions = mergeEntityArrays(scheduledSubtransactions, reqSchedSubtxs);
	}
	let isFullScheduledSnapshot = false;
	if (scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0 || transactions.length > 0 || subtransactions.length > 0) {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			scheduledTransactions = mergeEntityArrays(scheduledTransactions, liveSched.scheduledTransactions);
			scheduledSubtransactions = mergeEntityArrays(scheduledSubtransactions, liveSched.scheduledSubtransactions);
			isFullScheduledSnapshot = true;
		}
	}
	let monthlyBudgets = entities.be_monthly_budgets || [];
	if (!monthlyBudgets || monthlyBudgets.length === 0) monthlyBudgets = getMonthlyBudgetsFromEmber();
	else {
		const emberMbs = getMonthlyBudgetsFromEmber();
		if (emberMbs && emberMbs.length > 0) {
			const map = new Map(emberMbs.map((m) => [m.month, m]));
			monthlyBudgets = monthlyBudgets.map((mb) => {
				const parts = mb.id ? mb.id.split("/") : [];
				let month = "";
				if (parts.length >= 2) month = parts[1] + "-01";
				else if (mb.month) month = (typeof mb.month === "string" ? mb.month : typeof mb.month.toString === "function" ? mb.month.toString() : "").slice(0, 7) + "-01";
				const match = month ? map.get(month) : null;
				if (match) return {
					...mb,
					to_be_budgeted: match.to_be_budgeted,
					toBeBudgeted: match.to_be_budgeted,
					income: mb.income !== void 0 ? mb.income : match.income,
					note: mb.note !== void 0 ? mb.note : match.note
				};
				return mb;
			});
		}
	}
	const users = entities.be_users || entities.ce_users || [];
	if (users.length > 0 && users[0].id) capturedActiveUserId = users[0].id;
	const serverKnowledge = responseData.server_knowledge || responseData.current_server_knowledge || 0;
	let deviceKnowledge = void 0;
	if (typeof bodyDeviceKnowledge === "number") deviceKnowledge = bodyDeviceKnowledge;
	else if (responseData) {
		if (typeof responseData.device_knowledge === "number") deviceKnowledge = responseData.device_knowledge;
		else if (typeof responseData.current_device_knowledge === "number") deviceKnowledge = responseData.current_device_knowledge;
	}
	if (!(masterCategories.length > 0 || subcategories.length > 0 || mcbs.length > 0 || mcbcs.length > 0 || mbcals.length > 0 || transactions.length > 0 || subtransactions.length > 0 || scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0)) {
		if (Object.keys(entities).some((k) => k.startsWith("be_"))) {}
		if (capturedActiveUserId) bridgePostMessage({
			namespace: NAMESPACE,
			type: "BUDGET_DATA_RESPONSE",
			payload: {
				budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
				budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
				activeUserId: capturedActiveUserId,
				serverKnowledge,
				deviceKnowledge,
				syncType,
				source,
				scheduledTransactions: [],
				scheduledSubtransactions: []
			}
		});
		return;
	}
	const payload = {
		masterCategories,
		subcategories,
		mcbs,
		mcbcs,
		monthlyBudgets,
		monthlyBudgetCalculations: mbcals,
		transactions,
		subtransactions,
		payees,
		accounts,
		budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
		budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
		activeUserId: capturedActiveUserId,
		serverKnowledge,
		deviceKnowledge,
		syncType,
		source,
		scheduledTransactions,
		scheduledSubtransactions,
		isFullScheduledSnapshot
	};
	if (!hasSvelteListenerConnected) cachedPayloads.push(payload);
	bridgePostMessage({
		namespace: NAMESPACE,
		type: "BUDGET_DATA_RESPONSE",
		payload
	});
}
function getScheduledEntitiesFromEmber(emOverride) {
	try {
		let em = emOverride;
		if (!em) {
			const budgetService = getEmberOwner()?.lookup?.("service:budget");
			const bvm = budgetService?.budgetViewModel;
			em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager || budgetService?.entityManager;
		}
		if (!em) return null;
		const schedTxColl = getCollectionByName(em, "scheduledTransactionsCollection");
		const schedSubTxColl = getCollectionByName(em, "scheduledSubTransactionsCollection");
		const socDict = schedTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
		const rawSchedTxs = em.getAllScheduledTransactions?.() || getEntitiesFromCollection(schedTxColl);
		const rawSchedSubTxs = em.getAllScheduledSubTransactions?.() || getEntitiesFromCollection(schedSubTxColl);
		if (!Array.isArray(rawSchedTxs)) return null;
		return {
			scheduledTransactions: rawSchedTxs.map((e) => {
				let base = e;
				if (e && typeof e.toServerObject === "function") base = { ...e.toServerObject() };
				else if (e && typeof e.toDatabaseObject === "function") base = { ...e.toDatabaseObject() };
				else if (e && typeof e === "object") base = { ...e };
				const snake = convertObjectKeysToSnakeCase(base);
				const id = getPropertyValue(e, "entityId") || getPropertyValue(e, "id") || snake.id || snake.entity_id;
				const socEntry = id ? socDict[id] : null;
				const date = extractDateStr(getPropertyValue(e, "date")) || extractDateStr(snake.date) || extractDateStr(socEntry?.date);
				const dateNext = extractDateStr(getPropertyValue(e, "dateNext")) || extractDateStr(snake.date_next) || extractDateStr(socEntry?.date_next);
				const amount = getPropertyValue(e, "amount") ?? snake.amount ?? socEntry?.amount;
				const frequency = getPropertyValue(e, "frequency") ?? snake.frequency ?? socEntry?.frequency;
				const memo = getPropertyValue(e, "memo") ?? snake.memo ?? socEntry?.memo;
				const isTombstone = Boolean(getPropertyValue(e, "isTombstone") ?? getPropertyValue(e, "is_tombstone") ?? snake.is_tombstone ?? socEntry?.is_tombstone);
				const subCatId = getPropertyValue(e, "entitiesSubcategoryId") ?? getPropertyValue(e, "subCategoryId") ?? snake.entities_subcategory_id ?? snake.sub_category_id ?? socEntry?.entities_subcategory_id;
				const payeeId = getPropertyValue(e, "entitiesPayeeId") ?? getPropertyValue(e, "payeeId") ?? snake.entities_payee_id ?? snake.payee_id ?? socEntry?.entities_payee_id;
				const accountId = getPropertyValue(e, "entitiesAccountId") ?? getPropertyValue(e, "accountId") ?? snake.entities_account_id ?? snake.account_id ?? socEntry?.entities_account_id;
				const transferAccountId = getPropertyValue(e, "transferAccountId") ?? snake.transfer_account_id ?? socEntry?.transfer_account_id;
				let upcomingInstances = snake.upcoming_instances;
				if (!upcomingInstances || Array.isArray(upcomingInstances) && upcomingInstances.length === 0) {
					const liveUpcoming = getPropertyValue(e, "upcomingInstances");
					if (Array.isArray(liveUpcoming) && liveUpcoming.length > 0) upcomingInstances = liveUpcoming.map((d) => extractDateStr(d)).filter(Boolean);
					else if (socEntry?.upcoming_instances) upcomingInstances = socEntry.upcoming_instances;
				}
				return {
					...socEntry || {},
					...snake,
					...id ? { id } : {},
					...date ? { date } : {},
					...dateNext ? { date_next: dateNext } : {},
					...amount !== void 0 && amount !== null ? { amount } : {},
					...frequency !== void 0 && frequency !== null ? { frequency } : {},
					...memo !== void 0 && memo !== null ? { memo } : {},
					is_tombstone: isTombstone,
					...subCatId !== void 0 ? { entities_subcategory_id: subCatId } : {},
					...payeeId !== void 0 ? { entities_payee_id: payeeId } : {},
					...accountId !== void 0 ? { entities_account_id: accountId } : {},
					...transferAccountId !== void 0 ? { transfer_account_id: transferAccountId } : {},
					...upcomingInstances !== void 0 ? { upcoming_instances: upcomingInstances } : {}
				};
			}),
			scheduledSubtransactions: (Array.isArray(rawSchedSubTxs) ? rawSchedSubTxs : []).map((st) => {
				let base = st;
				if (st && typeof st.toServerObject === "function") base = { ...st.toServerObject() };
				else if (st && typeof st.toDatabaseObject === "function") base = { ...st.toDatabaseObject() };
				else if (st && typeof st === "object") base = { ...st };
				const snake = convertObjectKeysToSnakeCase(base);
				const id = getPropertyValue(st, "entityId") || getPropertyValue(st, "id") || snake.id || snake.entity_id;
				const amount = getPropertyValue(st, "amount") ?? snake.amount;
				const memo = getPropertyValue(st, "memo") ?? snake.memo;
				const isTombstone = Boolean(getPropertyValue(st, "isTombstone") ?? getPropertyValue(st, "is_tombstone") ?? snake.is_tombstone);
				const subCatId = getPropertyValue(st, "entitiesSubcategoryId") ?? getPropertyValue(st, "subCategoryId") ?? snake.entities_subcategory_id ?? snake.sub_category_id;
				const parentId = getPropertyValue(st, "entitiesScheduledTransactionId") ?? getPropertyValue(st, "scheduledTransactionId") ?? getPropertyValue(st, "entitiesTransactionId") ?? getPropertyValue(st, "transactionId") ?? snake.entities_scheduled_transaction_id ?? snake.scheduled_transaction_id ?? snake.entities_transaction_id;
				return {
					...snake,
					...id ? { id } : {},
					...amount !== void 0 && amount !== null ? { amount } : {},
					...memo !== void 0 && memo !== null ? { memo } : {},
					is_tombstone: isTombstone,
					...subCatId !== void 0 ? { entities_subcategory_id: subCatId } : {},
					...parentId ? { entities_scheduled_transaction_id: parentId } : {}
				};
			})
		};
	} catch (e) {
		return null;
	}
}
function scrapeEmberMemory(em, includeTransactions = true) {
	try {
		const mcbColl = getCollectionByName(em, "monthlySubCategoryBudgetsCollection");
		const mcbcColl = getCollectionByName(em, "monthlySubCategoryBudgetCalculationsCollection");
		const masterCategories = serializeEntities(em.getAllMasterCategories?.() || []);
		const subcategories = serializeEntities(em.getAllSubCategories?.() || []);
		const budgets = serializeEntities(getEntitiesFromCollection(mcbColl));
		if (masterCategories.length === 0 || subcategories.length === 0 || budgets.length === 0) {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Ember memory scrape returned incomplete data (masterCategories:`, masterCategories.length, "subcategories:", subcategories.length, "budgets:", budgets.length, "). Rejecting as partial hydration.");
			return null;
		}
		return {
			changed_entities: convertObjectKeysToSnakeCase({
				be_transactions: includeTransactions ? serializeEntities(em.getAllTransactions?.() || []) : [],
				be_subtransactions: includeTransactions ? serializeEntities(em.getAllSubTransactions?.() || []) : [],
				be_monthly_budgets: serializeEntities(em.getAllMonthlyBudgets?.() || []),
				be_monthly_budget_calculations: serializeEntities(em.getAllMonthlyBudgetCalculations?.() || []),
				be_subcategories: subcategories,
				be_master_categories: masterCategories,
				be_accounts: includeTransactions ? serializeEntities(em.getAllAccounts?.() || []) : [],
				be_payees: includeTransactions ? serializeEntities(em.getAllPayees?.() || []) : [],
				be_scheduled_transactions: includeTransactions ? serializeEntities(em.getAllScheduledTransactions?.() || []) : [],
				be_scheduled_subtransactions: includeTransactions ? serializeEntities(em.getAllScheduledSubTransactions?.() || []) : [],
				be_monthly_subcategory_budgets: budgets,
				be_monthly_subcategory_budget_calculations: serializeEntities(getEntitiesFromCollection(mcbcColl))
			}),
			server_knowledge: -1
		};
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Ember memory scrape failed:`, e);
		return null;
	}
}
var socReconcileTimer = null;
var socRetryCount = 0;
var lastSocReconciledBudget = "";
var lastSocReconciledFingerprint = "";
var lastSocTxFingerprint = "";
var lastSocReconciledTimestamp = 0;
function scheduleSocReconciliation(delay = 100, reason = "backfill_xhr_completion") {
	if (socReconcileTimer) clearTimeout(socReconcileTimer);
	socReconcileTimer = setTimeout(() => {
		triggerSocReconciliation(reason);
	}, delay);
}
function scrapeServerObjectCollections(em, includeTransactions = true) {
	try {
		const mcbColl = em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"];
		const mcbcColl = em.budgetCalcCollections?.map?.["monthlySubCategoryBudgetCalculationsCollection"];
		const mbColl = em.budgetSourceCollections?.map?.["monthlyBudgetsCollection"];
		const mbcColl = em.budgetCalcCollections?.map?.["monthlyBudgetCalculationsCollection"];
		const catColl = em.budgetSourceCollections?.map?.["subCategoriesCollection"];
		const groupColl = em.budgetSourceCollections?.map?.["masterCategoriesCollection"];
		const txColl = em.budgetSourceCollections?.map?.["transactionsCollection"];
		const subTxColl = em.budgetSourceCollections?.map?.["subTransactionsCollection"];
		const payeeColl = em.budgetSourceCollections?.map?.["payeesCollection"];
		const accColl = em.budgetSourceCollections?.map?.["accountsCollection"];
		const schedTxColl = em.budgetSourceCollections?.map?.["scheduledTransactionsCollection"];
		const schedSubTxColl = em.budgetSourceCollections?.map?.["scheduledSubTransactionsCollection"];
		const mergeDefinedFields = (base, overlay) => {
			if (!base) return overlay;
			const merged = { ...base };
			for (const [k, v] of Object.entries(overlay || {})) if (v !== void 0) merged[k] = v;
			return merged;
		};
		const mergeSocAndLiveCollection = (coll, convertSnake = true) => {
			const mergedDict = { ...coll?.serverObjectCollection?.collectionById?.dictionaryObj || {} };
			const rawLive = Object.values(coll?.collectionByEntityId?.dictionaryObj || {});
			const liveItems = convertSnake ? convertObjectKeysToSnakeCase(serializeEntities(rawLive)) : rawLive.map((item) => item?.toServerObject ? item.toServerObject() : item);
			for (const item of liveItems) {
				const key = item?.id || item?.entity_id || item?.entityId;
				if (key && typeof item === "object") mergedDict[key] = mergeDefinedFields(mergedDict[key], item);
			}
			return Object.values(mergedDict);
		};
		const mcbs = mergeSocAndLiveCollection(mcbColl, true);
		const mcbcs = mergeSocAndLiveCollection(mcbcColl, true);
		cacheBudgetedValues(mcbs);
		const monthlyBudgets = mergeSocAndLiveCollection(mbColl, true);
		const monthlyBudgetCalculations = mergeSocAndLiveCollection(mbcColl, true);
		const masterCategories = mergeSocAndLiveCollection(groupColl, true);
		const subcategories = mergeSocAndLiveCollection(catColl, true);
		const transactions = includeTransactions ? mergeSocAndLiveCollection(txColl, false) : [];
		const subtransactions = includeTransactions ? mergeSocAndLiveCollection(subTxColl, false) : [];
		const payees = mergeSocAndLiveCollection(payeeColl, false);
		const accounts = mergeSocAndLiveCollection(accColl, false);
		const liveSched = getScheduledEntitiesFromEmber(em);
		const scheduledTransactions = liveSched?.scheduledTransactions || convertObjectKeysToSnakeCase(Object.values(schedTxColl?.collectionByEntityId?.dictionaryObj || {}).map((st) => st.toServerObject ? st.toServerObject() : st));
		const scheduledSubtransactions = liveSched?.scheduledSubtransactions || convertObjectKeysToSnakeCase(Object.values(schedSubTxColl?.collectionByEntityId?.dictionaryObj || {}).map((sst) => sst.toServerObject ? sst.toServerObject() : sst));
		const serverKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
		const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0;
		const budgetVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
		const budgetId = capturedBudgetId || extractBudgetVersionFromPage();
		const activeUserId = capturedActiveUserId || extractActiveUserIdFromDOM();
		return {
			masterCategories,
			subcategories,
			mcbs,
			mcbcs,
			monthlyBudgets,
			monthlyBudgetCalculations,
			transactions,
			subtransactions,
			payees,
			accounts,
			scheduledTransactions,
			scheduledSubtransactions,
			isFullScheduledSnapshot: Boolean(liveSched),
			budgetVersionId,
			budgetId,
			activeUserId,
			serverKnowledge,
			deviceKnowledge,
			syncType: "backfill",
			source: "ember_soc_reconcile"
		};
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] scrapeServerObjectCollections failed:`, e);
		return null;
	}
}
function triggerSocReconciliation(reason = "backfill_complete") {
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] triggerSocReconciliation: owner not found.`);
			return;
		}
		const budgetService = owner.lookup?.("service:budget");
		const bvm = budgetService?.budgetViewModel;
		const em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager || budgetService?.entityManager;
		if (!em) {
			if (socRetryCount < 25) {
				socRetryCount++;
				scheduleSocReconciliation(200, reason);
			}
			return;
		}
		const socDict = (em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"])?.serverObjectCollection?.collectionById?.dictionaryObj;
		const socCount = socDict ? Object.keys(socDict).length : 0;
		const catColl = em.budgetSourceCollections?.map?.["subCategoriesCollection"];
		const catCount = Object.keys(catColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length + Object.keys(catColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const currentBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
		if (socCount === 0 || catCount === 0 || currentBudget !== "" && activeBackfillBudgetId === currentBudget) {
			if (socRetryCount < 25) {
				socRetryCount++;
				scheduleSocReconciliation(250, reason);
				return;
			}
		}
		const txColl = em.budgetSourceCollections?.map?.["transactionsCollection"];
		const txSocCount = Object.keys(txColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length;
		const txLiveCount = Object.keys(txColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const subTxColl = em.budgetSourceCollections?.map?.["subTransactionsCollection"];
		const subTxSocCount = Object.keys(subTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length;
		const subTxLiveCount = Object.keys(subTxColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const serverKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
		const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0;
		const txFingerprint = `${currentBudget}:${txSocCount}:${txLiveCount}:${subTxSocCount}:${subTxLiveCount}:${txDeltaSeq}`;
		const socFingerprint = `${socCount}:${catCount}:${txFingerprint}:${serverKnowledge}:${deviceKnowledge}`;
		socRetryCount = 0;
		if (lastSocReconciledBudget === currentBudget && lastSocReconciledFingerprint === socFingerprint && (reason === "periodic_watchdog" || Date.now() - lastSocReconciledTimestamp < 5e3)) return;
		const payload = scrapeServerObjectCollections(em, txFingerprint !== lastSocTxFingerprint);
		if (!payload) return;
		lastSocReconciledBudget = currentBudget;
		lastSocReconciledFingerprint = socFingerprint;
		lastSocTxFingerprint = txFingerprint;
		lastSocReconciledTimestamp = Date.now();
		bridgePostMessage({
			namespace: NAMESPACE,
			type: "BUDGET_DATA_RESPONSE",
			payload
		});
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] triggerSocReconciliation error:`, getErrorMessage(e));
	}
}
var pendingBackfill = false;
var cachedPayloads = [];
var hasSvelteListenerConnected = false;
var currentUrm = null;
var notifyUndoRedoState = null;
var undoRedoScrapeTimer = null;
var isPerformingNativeUndo = false;
var isInsideUrmUndo = false;
var nativeUndoTimer = null;
function clearNativeUndoState() {
	isPerformingNativeUndo = false;
	if (nativeUndoTimer) {
		clearTimeout(nativeUndoTimer);
		nativeUndoTimer = null;
	}
}
function markNativeUndoStart() {
	isPerformingNativeUndo = true;
	if (nativeUndoTimer) clearTimeout(nativeUndoTimer);
	nativeUndoTimer = setTimeout(() => {
		isPerformingNativeUndo = false;
		nativeUndoTimer = null;
	}, 2e3);
}
function handleFetchBudget(requestedBudgetId) {
	hasSvelteListenerConnected = true;
	tryHookUndoRedo();
	const activeBudget = requestedBudgetId || extractBudgetVersionFromPage();
	if (activeBudget) {
		capturedBudgetId = activeBudget;
		capturedBudgetVersionId = activeBudget;
	}
	const hasNativeBootstrap = inFlightOrSeenNativeBootstrap || cachedPayloads.some((p) => p.syncType === "bootstrap");
	let emberScrapeSuccess = false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup("service:budget");
			if (budgetService && budgetService.budgetViewModel) {
				const bvm = budgetService.budgetViewModel;
				const bvmVersionId = bvm.budgetVersionId || bvm.get?.("budgetVersionId");
				if (activeBudget && bvmVersionId && bvmVersionId !== activeBudget) console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Ember budgetViewModel (${bvmVersionId}) does not match requested budget (${activeBudget}). Skipping stale Ember memory scrape.`);
				else {
					const em = bvm.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager || budgetService?.entityManager;
					if (em) {
						const socDict = (em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"])?.serverObjectCollection?.collectionById?.dictionaryObj;
						if ((socDict ? Object.keys(socDict).length : 0) > 0 && (!activeBudget || activeBackfillBudgetId !== activeBudget)) {
							triggerSocReconciliation("fetch_budget_soc_ready");
							emberScrapeSuccess = true;
						} else {
							const extracted = scrapeEmberMemory(em);
							if (extracted) {
								forwardCatalogResponse(extracted, "", "ember_memory_ingest");
								emberScrapeSuccess = true;
							} else console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] scrapeEmberMemory returned null.`);
						}
					} else console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] getEntityManager returned null.`);
				}
			} else console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] budgetViewModel not found on service:budget.`);
		} else console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] getEmberOwner returned null.`);
	} catch (e) {
		console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Error while trying to scrape Ember memory:`, e);
	}
	if (cachedPayloads.length > 0) {
		for (const payload of cachedPayloads) {
			if (emberScrapeSuccess && payload.syncType === "delta") continue;
			bridgePostMessage({
				namespace: NAMESPACE,
				type: "BUDGET_DATA_RESPONSE",
				payload
			});
		}
		cachedPayloads = [];
	}
	if (emberScrapeSuccess || cachedPayloads.length > 0) cachedPayloads = [];
	if (!hasNativeBootstrap) {
		pendingBackfill = true;
		if (hasCapturedAuthHeaders && capturedHeaders["x-session-token"]) {
			pendingBackfill = false;
			triggerBackfill();
		}
	}
	if (!emberScrapeSuccess && !hasNativeBootstrap) pendingFetchBudget = true;
}
var activeBackfillBudgetId = "";
function resetBudgetPartitionBridgeState(nextBudgetId) {
	capturedBudgetId = nextBudgetId;
	capturedBudgetVersionId = nextBudgetId;
	activeBackfillBudgetId = "";
	inFlightOrSeenNativeBootstrap = false;
	lastSocReconciledBudget = "";
	lastSocReconciledFingerprint = "";
	lastSocTxFingerprint = "";
	lastSocReconciledTimestamp = 0;
	socRetryCount = 0;
	clearNativeUndoState();
	cachedPayloads = [];
	previousBudgetedValues.clear();
	sessionEditedMcbs.clear();
	lastUndoChangesetMovementIds.clear();
	lastUndoChangesetMcbIds.clear();
	txDeltaSeq = 0;
}
async function triggerBackfill() {
	if (!hasCapturedAuthHeaders || !capturedHeaders["x-session-token"]) {
		pendingBackfill = true;
		return;
	}
	if (!capturedBudgetVersionId) capturedBudgetVersionId = extractBudgetVersionFromPage();
	const requestedVersionId = capturedBudgetVersionId;
	if (!requestedVersionId || !isValidBudgetId(requestedVersionId)) return;
	if (activeBackfillBudgetId === requestedVersionId) return;
	activeBackfillBudgetId = requestedVersionId;
	const requestData = JSON.stringify({
		budget_version_id: requestedVersionId,
		sync_type: "backfill",
		starting_device_knowledge: 0,
		ending_device_knowledge: 0,
		device_knowledge_of_server: 0,
		calculated_entities_included: true,
		schema_version: capturedSchemaVersion,
		schema_version_of_knowledge: capturedSchemaVersion,
		changed_entities: {}
	});
	const backfillBody = new URLSearchParams({
		operation_name: "syncBudgetData",
		request_data: requestData
	}).toString();
	const headers = new Headers();
	for (const [name, value] of Object.entries(capturedHeaders)) {
		if (name === "content-length") continue;
		try {
			headers.append(name, value);
		} catch {}
	}
	headers.set("x-ynab-client-request-id", generateUUID());
	headers.set("x-mm-client-request", "true");
	fetch("/api/v1/catalog?operation_name=syncBudgetData", {
		method: "POST",
		headers,
		body: backfillBody,
		credentials: "same-origin"
	}).then(async (response) => {
		const activeVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
		if (activeVersionId && activeVersionId !== requestedVersionId) return;
		if (response.ok) try {
			const data = await response.json();
			const postJsonActiveVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
			if (postJsonActiveVersionId && postJsonActiveVersionId !== requestedVersionId) return;
			forwardCatalogResponse(data, backfillBody, "extension_fetch");
		} catch (e) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Failed to parse backfill response:`, e);
		}
		else {
			const text = await response.text();
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Backfill failed:`, response.status, text.slice(0, 200));
		}
	}).catch((err) => {
		console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Backfill network error:`, err);
	}).finally(() => {
		if (activeBackfillBudgetId === requestedVersionId) activeBackfillBudgetId = "";
	});
}
function hookUndoRedoManager(urm) {
	if (!urm) return;
	currentUrm = urm;
	const proto = Object.getPrototypeOf(urm) || urm;
	if (proto.__ap_hooked) {
		notifyUndoRedoState?.("hook");
		return;
	}
	proto.__ap_hooked = true;
	let lastCanUndo = false;
	let lastCanRedo = false;
	const notify = (source, instance) => {
		if (instance) currentUrm = instance;
		const activeUrm = instance || currentUrm || urm;
		[0, 150].forEach((delay) => {
			setTimeout(() => {
				try {
					const canUndo = (activeUrm._undoStack?.length || 0) > 0;
					const canRedo = (activeUrm._redoStack?.length || 0) > 0;
					if (canUndo !== lastCanUndo || canRedo !== lastCanRedo || source === "query" || source === "undo" || source === "redo" || source === "closeChangeSet" || source === "hook") {
						lastCanUndo = canUndo;
						lastCanRedo = canRedo;
						bridgePostMessage({
							namespace: NAMESPACE,
							type: "UNDO_REDO_STATE",
							payload: {
								canUndo,
								canRedo
							}
						});
					}
				} catch (e) {
					console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] notify async handler failed:`, getErrorMessage(e));
				}
			}, delay);
		});
		if (source === "undo" || source === "redo") {
			if (undoRedoScrapeTimer) clearTimeout(undoRedoScrapeTimer);
			undoRedoScrapeTimer = setTimeout(() => {
				undoRedoScrapeTimer = null;
				try {
					const em = (getEmberOwner()?.lookup("service:budget"))?.budgetViewModel?.getEntityManager();
					if (em) {
						const extracted = scrapeEmberMemory(em, false);
						if (extracted) forwardCatalogResponse(extracted, "", source);
					}
				} catch (e) {
					console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Undo/Redo Ember scrape failed:`, getErrorMessage(e));
				}
			}, 150);
		}
	};
	notifyUndoRedoState = (source) => notify(source, currentUrm);
	const wrap = (methodName) => {
		const orig = proto[methodName];
		if (typeof orig === "function") proto[methodName] = function(...args) {
			if (methodName === "undo") {
				markNativeUndoStart();
				isInsideUrmUndo = true;
				lastUndoChangesetMovementIds.clear();
				lastUndoChangesetMcbIds.clear();
				try {
					const stack = this?._undoStack;
					const changes = (Array.isArray(stack) && stack.length > 0 ? stack[stack.length - 1] : null)?.changes;
					if (Array.isArray(changes)) for (const ch of changes) {
						const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
						const eId = getPropertyValue(entity, "entityId") || getPropertyValue(entity, "id") || (typeof ch?.entityId === "string" ? ch.entityId : "");
						const eType = String(ch?.entityType || ch?.type || entity?.entityType || entity?.constructor?.name || "").toLowerCase();
						if (typeof eId === "string" && eId) {
							if (eType.includes("moneymovement") || eType.includes("money_movement")) lastUndoChangesetMovementIds.add(eId);
							else if (eId.startsWith("mcb/")) lastUndoChangesetMcbIds.add(eId);
							if (eType.includes("transaction")) txDeltaSeq++;
						}
					}
				} catch {}
			} else if (methodName === "redo" || methodName === "clearUndoRedoStacks" || methodName === "initialize" || methodName === "closeChangeSet" && !isInsideUrmUndo) {
				if (methodName === "redo") try {
					const redoStack = this?._redoStack;
					const changes = (Array.isArray(redoStack) && redoStack.length > 0 ? redoStack[redoStack.length - 1] : null)?.changes;
					if (Array.isArray(changes)) for (const ch of changes) {
						const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
						if (String(ch?.entityType || ch?.type || entity?.entityType || entity?.constructor?.name || "").toLowerCase().includes("transaction")) {
							txDeltaSeq++;
							break;
						}
					}
				} catch {}
				clearNativeUndoState();
			}
			let res;
			try {
				res = orig.apply(this, args);
			} catch (err) {
				if (methodName === "undo") isInsideUrmUndo = false;
				throw err;
			}
			if (res && typeof res.then === "function") res.then(() => {
				if (methodName === "undo") isInsideUrmUndo = false;
				notify(methodName, this);
			}, (err) => {
				if (methodName === "undo") isInsideUrmUndo = false;
				console.error(`[${getTimestamp()}] [Advanced Plan Bridge] urm.${methodName} rejected:`, getErrorMessage(err), getErrorStack(err));
				notify(methodName, this);
			});
			else {
				if (methodName === "undo") isInsideUrmUndo = false;
				notify(methodName, this);
			}
			return res;
		};
	};
	wrap("closeChangeSet");
	wrap("clearUndoRedoStacks");
	wrap("undo");
	wrap("redo");
	wrap("initialize");
	notify("hook", urm);
}
var routerHooked = false;
function hookRouterTransitions() {
	if (routerHooked) return;
	try {
		const router = getEmberOwner()?.lookup("service:router");
		if (router && typeof router.on === "function") {
			router.on("routeDidChange", () => {
				const currentBudget = extractBudgetVersionFromPage();
				if (currentBudget && capturedBudgetId && currentBudget !== capturedBudgetId) {
					resetBudgetPartitionBridgeState(currentBudget);
					bridgePostMessage({
						namespace: NAMESPACE,
						type: "BUDGET_SWITCH_STARTING",
						payload: { budgetId: currentBudget }
					});
					setTimeout(() => {
						handleFetchBudget(currentBudget);
					}, 200);
				}
				const container = document.getElementById("ynab-advanced-plan-container");
				if (container && container.style.visibility === "visible") {
					if (!window.location.hash.includes("advanced") && window.location.pathname.includes("/budget")) {
						const url = new URL(window.location.href);
						url.hash = "advanced";
						window.history.replaceState(null, "", url.toString());
					}
					const navLink = document.getElementById("ynab-advanced-plan-nav");
					if (navLink) {
						if (!navLink.classList.contains("active")) navLink.classList.add("active");
						const navA = navLink.querySelector("a");
						if (navA && !navA.classList.contains("active")) navA.classList.add("active");
					}
					document.querySelectorAll(".navlink:not(#ynab-advanced-plan-nav)").forEach((el) => {
						el.classList.remove("active");
						el.querySelector("a")?.classList.remove("active");
					});
					notifyUndoRedoState?.("routeDidChange");
				}
			});
			routerHooked = true;
		}
	} catch (e) {
		console.error(`[${getTimestamp()}] [Advanced Plan Bridge] hookRouterTransitions error:`, getErrorMessage(e));
	}
}
function tryHookUndoRedo() {
	try {
		const owner = getEmberOwner();
		if (!owner) return;
		hookRouterTransitions();
		const em = (owner.lookup("service:budget")?.budgetViewModel)?.getEntityManager();
		if (!em) return;
		const urm = em._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em._sharedLibInstance?.undoRedoManager;
		if (!urm) return;
		hookUndoRedoManager(urm);
	} catch (e) {
		console.error(`[${getTimestamp()}] [Advanced Plan Bridge] tryHookUndoRedo error:`, getErrorMessage(e), getErrorStack(e));
	}
}
function handleApplyNativeBatchWrite(payload) {
	let items = [];
	let batchId = "";
	if (Array.isArray(payload)) items = payload;
	else if (payload && typeof payload === "object" && Array.isArray(payload.items)) {
		items = payload.items;
		batchId = typeof payload.batchId === "string" ? payload.batchId : "";
	}
	if (items.length === 0) return;
	tryHookUndoRedo();
	try {
		const owner = getEmberOwner();
		if (!owner) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Ember owner not found for native batch write`);
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "Ember owner not found"
				}
			});
			return;
		}
		const budgetSvc = owner.lookup("service:budget");
		if (!budgetSvc) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Budget service not found for native batch write`);
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "Budget service not found"
				}
			});
			return;
		}
		const bvm = budgetSvc.budgetViewModel;
		const em = bvm?.getEntityManager();
		if (!em) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] EntityManager not found for native batch write`);
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "EntityManager not found"
				}
			});
			return;
		}
		const mcbColl = getCollectionByName(em, "monthlySubCategoryBudgetsCollection");
		const mcbcColl = getCollectionByName(em, "monthlySubCategoryBudgetCalculationsCollection");
		const mbColl = getCollectionByName(em, "monthlyBudgetsCollection");
		const mbcColl = getCollectionByName(em, "monthlyBudgetCalculationsCollection");
		const mcbs = getEntitiesFromCollection(mcbColl);
		const activeBudgetVersionId = bvm.budgetVersionId || bvm.get?.("budgetVersionId");
		const createdCategories = [];
		const tempToRealCategoryId = /* @__PURE__ */ new Map();
		const touchedCategoryIds = /* @__PURE__ */ new Set();
		const touchedGroupIds = /* @__PURE__ */ new Set();
		let hasTargetOrCategoryChange = false;
		let hasBudgetOrMonthChange = false;
		let earliestTouchedMonth = null;
		const recordTouchedMonth = (monthPrefix) => {
			if (!monthPrefix) return;
			if (!earliestTouchedMonth || monthPrefix < earliestTouchedMonth) earliestTouchedMonth = monthPrefix;
		};
		const toDateWithoutTime = (fullDateStr, refCat) => {
			const DateWithoutTime = getDateWithoutTime(refCat, bvm);
			if (DateWithoutTime && typeof DateWithoutTime.createFromString === "function") try {
				return DateWithoutTime.createFromString(fullDateStr, "YYYY-MM-DD");
			} catch {}
			return null;
		};
		const resolveMcbForWrite = (catId, monthPrefix) => {
			const mcbId = `mcb/${monthPrefix}/${catId}`;
			const fullDateStr = `${monthPrefix}-01`;
			const dwt = toDateWithoutTime(fullDateStr);
			const queryLoadedMcb = () => {
				let found = null;
				if (typeof em.getMonthlySubCategoryBudgetById === "function") found = em.getMonthlySubCategoryBudgetById(mcbId);
				if (!found && mcbColl?.collectionByEntityId?.dictionaryObj?.[mcbId]) found = mcbColl.collectionByEntityId.dictionaryObj[mcbId];
				if (!found && typeof em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth === "function") {
					try {
						found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, monthPrefix);
					} catch {}
					if (!found) try {
						found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, fullDateStr);
					} catch {}
					if (!found && dwt) try {
						found = em.getMonthlySubCategoryBudgetBySubCategoryIdAndMonth(catId, dwt);
					} catch {}
				}
				if (!found) {
					const currentMcbs = getEntitiesFromCollection(mcbColl);
					found = (currentMcbs.length >= mcbs.length ? currentMcbs : mcbs).find((m) => (m.entityId || m.__entityId || m.id) === mcbId || (m.subCategoryId || m.sub_category_id || m.entitiesSubcategoryId) === catId && (m.month === monthPrefix || m.month === fullDateStr || m.month?.toString?.()?.slice?.(0, 7) === monthPrefix));
				}
				return found || null;
			};
			let target = queryLoadedMcb();
			if (target) return target;
			const socEntry = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj?.[mcbId];
			if (socEntry) {
				try {
					if (typeof em.mergeEntityFromServerObject === "function") em.mergeEntityFromServerObject("monthlySubCategoryBudget", socEntry);
				} catch {}
				try {
					if (!queryLoadedMcb() && typeof mcbColl?.loadEntityFromServerObject === "function") mcbColl.loadEntityFromServerObject(socEntry);
				} catch {}
				target = queryLoadedMcb();
				if (target) return target;
			}
			const dateArg = dwt || fullDateStr;
			const monthInitializers = [
				() => bvm?.ensureMonthlyBudgetExistsForMonth?.(dateArg),
				() => em?.createNewMonthlyBudgetIfNeeded?.(dateArg),
				() => em?.getOrCreateMonthlyBudgetByMonth?.(dateArg),
				() => em?.addMonthlyBudgetIfNeeded?.(dateArg),
				() => budgetSvc?.ensureMonthlyBudgetExistsForMonth?.(dateArg)
			];
			for (const initFn of monthInitializers) try {
				initFn();
				target = queryLoadedMcb();
				if (target) return target;
			} catch {}
			return null;
		};
		let appliedCount = 0;
		const itemErrors = [];
		const failedItems = [];
		clearNativeUndoState();
		em.performAsSingleChangeSet(() => {
			for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
				const payload = items[itemIndex];
				try {
					if (!payload || typeof payload !== "object") throw new Error("Invalid batch write item payload");
					const { type, categoryId: rawCategoryId, month, movementAmount, targetBudgeted, note, goalType, goalTarget, goalCreatedOn, goalTargetMonth, goalNeedsWholeAmount, goalCadence, goalCadenceFrequency, goalDay, isSnoozed } = payload;
					if (typeof type !== "string" || !type) throw new Error("Invalid batch write operation type");
					if (type !== "month_note" && type !== "create_category") {
						if (!isSafeEntityId(rawCategoryId)) throw new Error(`Invalid category/group entity ID for "${type}"`);
					} else if (rawCategoryId !== void 0 && rawCategoryId !== null && rawCategoryId !== "") {
						if (!isSafeEntityId(rawCategoryId)) throw new Error(`Invalid entity ID for "${type}"`);
					}
					const categoryId = rawCategoryId && tempToRealCategoryId.has(rawCategoryId) ? tempToRealCategoryId.get(rawCategoryId) : rawCategoryId;
					if (type === "budget") {
						if (!isIsoMonthStr(month)) throw new Error(`Invalid month format for budget write: ${String(month)}`);
						if (targetBudgeted !== void 0) {
							if (typeof targetBudgeted !== "number" || !Number.isFinite(targetBudgeted)) throw new Error(`Invalid targetBudgeted value: ${String(targetBudgeted)}`);
						} else if (movementAmount !== void 0 && (typeof movementAmount !== "number" || !Number.isFinite(movementAmount))) throw new Error(`Invalid movementAmount value: ${String(movementAmount)}`);
						const monthPrefix = month.slice(0, 7);
						const mcbId = `mcb/${monthPrefix}/${categoryId}`;
						const target = resolveMcbForWrite(categoryId, monthPrefix);
						if (!target) {
							console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Target MCB not found for native write:`, mcbId);
							throw new Error(`Target MCB not found: ${mcbId}`);
						}
						touchedCategoryIds.add(categoryId);
						recordTouchedMonth(monthPrefix);
						hasBudgetOrMonthChange = true;
						sessionEditedMcbs.add(mcbId);
						const rawCurrentBudgeted = target.budgeted;
						const currentBudgetedMilliunits = typeof rawCurrentBudgeted === "number" && Number.isFinite(rawCurrentBudgeted) ? rawCurrentBudgeted : 0;
						const targetBudgetedMilliunits = targetBudgeted !== void 0 ? Math.round(targetBudgeted * 1e3) : currentBudgetedMilliunits + Math.round((movementAmount || 0) * 1e3);
						if (!Number.isFinite(targetBudgetedMilliunits)) throw new Error("Computed non-finite targetBudgetedMilliunits");
						const deltaMilliunits = targetBudgetedMilliunits - currentBudgetedMilliunits;
						if (deltaMilliunits === 0) {
							appliedCount++;
							continue;
						}
						if (typeof bvm?.moveMoneyBetweenMonthlySubCategoryBudgets === "function") try {
							if (deltaMilliunits > 0) bvm.moveMoneyBetweenMonthlySubCategoryBudgets(null, target, deltaMilliunits);
							else bvm.moveMoneyBetweenMonthlySubCategoryBudgets(target, null, -deltaMilliunits);
						} catch (e) {
							console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] moveMoneyBetweenMonthlySubCategoryBudgets failed, falling back to direct assignment:`, getErrorMessage(e));
						}
						if (target.budgeted !== targetBudgetedMilliunits) if (typeof target.set === "function") target.set("budgeted", targetBudgetedMilliunits);
						else target.budgeted = targetBudgetedMilliunits;
						appliedCount++;
					} else if (type === "note") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for note update: ${categoryId}`);
						const currentNote = cat.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) if (typeof cat.setNote === "function") cat.setNote(targetNote);
						else cat.note = targetNote;
						touchedCategoryIds.add(categoryId);
						appliedCount++;
					} else if (type === "month_note") {
						if (!isIsoMonthStr(month)) throw new Error(`Invalid month format for month_note: ${String(month)}`);
						const monthPrefix = month.slice(0, 7);
						const mbId = `mb/${monthPrefix}/${activeBudgetVersionId}`;
						let mb = em.getMonthlyBudgetById?.(mbId);
						if (!mb) {
							const socMb = mbColl?.serverObjectCollection?.collectionById?.dictionaryObj?.[mbId];
							if (socMb && typeof em.mergeEntityFromServerObject === "function") try {
								em.mergeEntityFromServerObject("monthlyBudget", socMb);
								mb = em.getMonthlyBudgetById?.(mbId);
							} catch {}
							if (!mb) {
								const dwt = toDateWithoutTime(`${monthPrefix}-01`);
								try {
									mb = em.getOrCreateMonthlyBudgetByMonth?.(dwt || `${monthPrefix}-01`);
								} catch {}
							}
						}
						if (!mb) throw new Error(`Monthly budget not found for month note: ${mbId}`);
						const currentNote = mb.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) if (typeof mb.setNote === "function") mb.setNote(targetNote);
						else mb.note = targetNote;
						recordTouchedMonth(monthPrefix);
						hasBudgetOrMonthChange = true;
						appliedCount++;
					} else if (type === "target") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for target update: ${categoryId}`);
						if (goalTarget !== void 0 && goalTarget !== null && (typeof goalTarget !== "number" || !Number.isFinite(goalTarget))) throw new Error(`Invalid goalTarget value: ${String(goalTarget)}`);
						if (goalCadence !== void 0 && goalCadence !== null && (typeof goalCadence !== "number" || !Number.isFinite(goalCadence))) throw new Error(`Invalid goalCadence value: ${String(goalCadence)}`);
						if (goalCadenceFrequency !== void 0 && goalCadenceFrequency !== null && (typeof goalCadenceFrequency !== "number" || !Number.isFinite(goalCadenceFrequency))) throw new Error(`Invalid goalCadenceFrequency value: ${String(goalCadenceFrequency)}`);
						if (goalDay !== void 0 && goalDay !== null && (typeof goalDay !== "number" || !Number.isFinite(goalDay))) throw new Error(`Invalid goalDay value: ${String(goalDay)}`);
						if (goalCreatedOn !== void 0 && goalCreatedOn !== null && !isIsoMonthStr(goalCreatedOn)) throw new Error(`Invalid goalCreatedOn format: ${String(goalCreatedOn)}`);
						if (goalTargetMonth !== void 0 && goalTargetMonth !== null && !isIsoMonthStr(goalTargetMonth)) throw new Error(`Invalid goalTargetMonth format: ${String(goalTargetMonth)}`);
						const gType = goalType || null;
						const gTarget = gType && goalTarget ? Math.round(goalTarget * 1e3) : 0;
						const gTargetMonth = gType ? goalTargetMonth || null : null;
						const gWholeAmount = gType ? Boolean(goalNeedsWholeAmount) : false;
						const gCadence = gType && goalCadence !== void 0 ? goalCadence : null;
						const gCadenceFreq = gType && goalCadenceFrequency !== void 0 ? goalCadenceFrequency : null;
						const gDay = gType && goalDay !== void 0 ? goalDay : null;
						const gCreatedOn = gType ? goalCreatedOn || null : null;
						const toYnabDate = (dStr) => {
							if (!dStr) return null;
							const cleanStr = dStr.length === 7 ? `${dStr}-01` : dStr;
							return toDateWithoutTime(cleanStr, cat) || cleanStr;
						};
						const budgetMonthDate = toYnabDate(gCreatedOn);
						const targetDateObj = toYnabDate(gTargetMonth);
						let appliedViaEditor = false;
						if (typeof cat.getCategoryEditor === "function") try {
							const editor = cat.getCategoryEditor(budgetMonthDate);
							if (editor) {
								if (budgetMonthDate && "budgetMonth" in editor) editor.budgetMonth = budgetMonthDate;
								if (gType === null) {
									if (typeof editor.clearTarget === "function") {
										editor.clearTarget();
										appliedViaEditor = true;
									}
								} else if (typeof editor.createOrUpdateTargetByType === "function") {
									editor.createOrUpdateTargetByType(gType, gTarget, targetDateObj, gCadence, gCadenceFreq, gDay, budgetMonthDate);
									if (typeof editor.setGoalNeedsWholeAmount === "function") editor.setGoalNeedsWholeAmount(gWholeAmount);
									else if ("goalNeedsWholeAmount" in editor) editor.goalNeedsWholeAmount = gWholeAmount;
									appliedViaEditor = true;
								}
								if (appliedViaEditor && typeof editor.saveChanges === "function") editor.saveChanges();
							}
						} catch (editorErr) {
							appliedViaEditor = false;
							console.warn(`[${getTimestamp()}] [Advanced Plan] Category editor failed, falling back to direct setters:`, editorErr);
						}
						if (!appliedViaEditor) if (typeof cat.setGoalType === "function") {
							cat.setGoalType(gType);
							cat.setGoalTargetAmount(gTarget);
							cat.setGoalTargetDate(targetDateObj);
							cat.setGoalNeedsWholeAmount(gWholeAmount);
							if (typeof cat.setMonthlyFunding === "function") cat.setMonthlyFunding(gType === "MF" ? gTarget : 0);
							else cat.monthlyFunding = gType === "MF" ? gTarget : 0;
							if (budgetMonthDate) if (typeof cat.setGoalCreatedOn === "function") cat.setGoalCreatedOn(budgetMonthDate);
							else if (typeof cat.set === "function") cat.set("goalCreatedOn", budgetMonthDate);
							else cat.goalCreatedOn = budgetMonthDate;
							else if (gType === null) if (typeof cat.setGoalCreatedOn === "function") cat.setGoalCreatedOn(null);
							else if (typeof cat.set === "function") cat.set("goalCreatedOn", null);
							else cat.goalCreatedOn = null;
							if (typeof cat.setGoalCadence === "function") cat.setGoalCadence(gCadence);
							else cat.goalCadence = gCadence;
							if (typeof cat.setGoalCadenceFrequency === "function") cat.setGoalCadenceFrequency(gCadenceFreq);
							else cat.goalCadenceFrequency = gCadenceFreq;
							if (typeof cat.setGoalDay === "function") cat.setGoalDay(gDay);
							else cat.goalDay = gDay;
						} else {
							cat.goalType = gType;
							cat.goalTargetAmount = gTarget;
							cat.monthlyFunding = gType === "MF" ? gTarget : 0;
							cat.goalTargetDate = targetDateObj;
							cat.goalNeedsWholeAmount = gWholeAmount;
							if (budgetMonthDate) if (typeof cat.set === "function") cat.set("goalCreatedOn", budgetMonthDate);
							else cat.goalCreatedOn = budgetMonthDate;
							else if (gType === null) if (typeof cat.set === "function") cat.set("goalCreatedOn", null);
							else cat.goalCreatedOn = null;
							cat.goalCadence = gCadence;
							cat.goalCadenceFrequency = gCadenceFreq;
							cat.goalDay = gDay;
						}
						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
					} else if (type === "snooze") {
						if (!isIsoMonthStr(month)) throw new Error(`Invalid month format for snooze: ${String(month)}`);
						const monthPrefix = month.slice(0, 7);
						const mcbId = `mcb/${monthPrefix}/${categoryId}`;
						const mcb = resolveMcbForWrite(categoryId, monthPrefix);
						if (mcb) {
							const currentlySnoozed = !!(mcb.goal_snoozed_at || mcb.goalSnoozedAt || mcb.isGoalSnoozed || mcb.isSnoozed);
							const targetSnoozed = !!isSnoozed;
							if (currentlySnoozed !== targetSnoozed) if (typeof mcb.toggleGoalSnooze === "function") mcb.toggleGoalSnooze();
							else if (typeof mcb.toggleSnooze === "function") mcb.toggleSnooze();
							else if (typeof mcb.setGoalSnoozedAt === "function") mcb.setGoalSnoozedAt(targetSnoozed ? (/* @__PURE__ */ new Date()).toISOString() : null);
							else {
								const isoString = targetSnoozed ? (/* @__PURE__ */ new Date()).toISOString() : null;
								if (typeof mcb.set === "function") {
									mcb.set("goal_snoozed_at", isoString);
									mcb.set("goalSnoozedAt", isoString);
								} else {
									mcb.goal_snoozed_at = isoString;
									mcb.goalSnoozedAt = isoString;
								}
							}
							touchedCategoryIds.add(categoryId);
							recordTouchedMonth(monthPrefix);
							appliedCount++;
						} else throw new Error(`Target MCB not found for snooze: ${mcbId}`);
					} else if (type === "create_category") {
						const groupId = payload.groupId || payload.categoryGroupId || categoryId;
						const name = payload.name || payload.categoryName || "New Category";
						if (!isSafeEntityId(groupId)) throw new Error(`Invalid groupId for category creation: ${String(groupId)}`);
						if (!budgetSvc || typeof budgetSvc.createCategory !== "function") throw new Error("budgetService.createCategory not available on Ember budget service");
						const group = em.getMasterCategoryById?.(groupId) || em.getCategoryGroupById?.(groupId);
						if (!group) throw new Error(`Master category group not found for creation: ${groupId}`);
						const subCollBefore = getCollectionByName(em, "subCategoriesCollection") || em.subCategories;
						const existingIds = new Set(getEntitiesFromCollection(subCollBefore).map((s) => s.entityId || s.__entityId || s.id));
						const created = budgetSvc.createCategory(group, name);
						let realCategoryId = created?.entityId || created?.__entityId || created?.id || created?.subCategory?.entityId || created?.subCategory?.id || null;
						if (!realCategoryId) {
							const matchingSub = getEntitiesFromCollection(getCollectionByName(em, "subCategoriesCollection") || em.subCategories).find((s) => {
								const sid = s.entityId || s.__entityId || s.id;
								return sid && !existingIds.has(sid);
							});
							realCategoryId = matchingSub?.entityId || matchingSub?.__entityId || matchingSub?.id || null;
						}
						if (!realCategoryId) throw new Error(`Failed to resolve created category ID for "${name}"`);
						if (rawCategoryId) {
							createdCategories.push({
								tempCategoryId: rawCategoryId,
								realCategoryId
							});
							tempToRealCategoryId.set(rawCategoryId, realCategoryId);
						}
						touchedCategoryIds.add(realCategoryId);
						touchedGroupIds.add(groupId);
						hasTargetOrCategoryChange = true;
						appliedCount++;
					} else if (type === "rename_category") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for rename: ${categoryId}`);
						const targetName = payload.name;
						if (targetName && cat.name !== targetName) if (typeof cat.setName === "function") cat.setName(targetName);
						else if (typeof cat.set === "function") cat.set("name", targetName);
						else cat.name = targetName;
						touchedCategoryIds.add(categoryId);
						appliedCount++;
					} else if (type === "hide_category") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for hide: ${categoryId}`);
						if (typeof cat.setIsHidden === "function") cat.setIsHidden(true);
						else if (typeof cat.set === "function") {
							cat.set("isHidden", true);
							cat.set("hidden", true);
							cat.set("is_hidden", true);
						} else {
							cat.hidden = true;
							cat.is_hidden = true;
						}
						touchedCategoryIds.add(categoryId);
						appliedCount++;
					} else if (type === "unhide_category") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for unhide: ${categoryId}`);
						if (typeof cat.setIsHidden === "function") cat.setIsHidden(false);
						else if (typeof cat.set === "function") {
							cat.set("isHidden", false);
							cat.set("hidden", false);
							cat.set("is_hidden", false);
						} else {
							cat.hidden = false;
							cat.is_hidden = false;
						}
						touchedCategoryIds.add(categoryId);
						appliedCount++;
					} else if (type === "delete_category") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (cat) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === "function") try {
								budgetSvc.deleteCategory(cat);
							} catch (e) {
								console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.deleteCategory failed, marking tombstone:`, e);
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
							else if (typeof cat.deleteRecord === "function") cat.deleteRecord();
							else {
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
							hasBudgetOrMonthChange = true;
							appliedCount++;
						} else appliedCount++;
					} else if (type === "rename_master_category") {
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) throw new Error(`Category group not found for rename: ${categoryId}`);
						const targetName = payload.name;
						if (targetName && group.name !== targetName) if (typeof group.setName === "function") group.setName(targetName);
						else if (typeof group.set === "function") group.set("name", targetName);
						else group.name = targetName;
						touchedGroupIds.add(categoryId);
						appliedCount++;
					} else if (type === "hide_master_category") {
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) throw new Error(`Category group not found for hide: ${categoryId}`);
						if (typeof group.setIsHidden === "function") group.setIsHidden(true);
						else if (typeof group.set === "function") {
							group.set("isHidden", true);
							group.set("hidden", true);
							group.set("is_hidden", true);
						} else {
							group.hidden = true;
							group.is_hidden = true;
						}
						touchedGroupIds.add(categoryId);
						appliedCount++;
					} else if (type === "unhide_master_category") {
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) throw new Error(`Category group not found for unhide: ${categoryId}`);
						if (typeof group.setIsHidden === "function") group.setIsHidden(false);
						else if (typeof group.set === "function") {
							group.set("isHidden", false);
							group.set("hidden", false);
							group.set("is_hidden", false);
						} else {
							group.hidden = false;
							group.is_hidden = false;
						}
						touchedGroupIds.add(categoryId);
						appliedCount++;
					} else if (type === "delete_master_category") {
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (group) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === "function") try {
								budgetSvc.deleteCategory(group);
							} catch (e) {
								console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] budgetService.deleteCategory failed for group, marking tombstone:`, e);
								group.is_tombstone = true;
								group.isTombstone = true;
							}
							else if (typeof group.deleteRecord === "function") group.deleteRecord();
							else {
								group.is_tombstone = true;
								group.isTombstone = true;
							}
							hasBudgetOrMonthChange = true;
							appliedCount++;
						} else appliedCount++;
					}
				} catch (itemErr) {
					const errMsg = getErrorMessage(itemErr);
					itemErrors.push(errMsg);
					failedItems.push({
						index: itemIndex,
						error: errMsg
					});
					console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Item write error in batch (${payload?.type}):`, errMsg);
				}
			}
		});
		if (appliedCount === 0 && items.length > 0) throw new Error(itemErrors.length > 0 ? itemErrors.join("; ") : "No operations applied in batch");
		if (itemErrors.length > 0) console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Partial batch write succeeded (${appliedCount}/${items.length}); ${itemErrors.length} item(s) skipped:`, itemErrors);
		if (batchId) bridgePostMessage({
			namespace: NAMESPACE,
			type: "APPLY_NATIVE_BATCH_WRITE_SUCCESS",
			payload: {
				batchId,
				count: appliedCount,
				createdCategories,
				failedItems
			}
		});
		try {
			const ackMasterCategories = convertObjectKeysToSnakeCase(serializeEntities(Array.from(touchedGroupIds).map((gid) => em.getMasterCategoryById?.(gid) || em.getCategoryGroupById?.(gid)).filter(Boolean)));
			const ackSubcategories = convertObjectKeysToSnakeCase(serializeEntities(Array.from(touchedCategoryIds).map((cid) => em.getSubCategoryById?.(cid)).filter(Boolean)));
			const filterRelevantMonthEntities = (rawList) => {
				if (touchedCategoryIds.size === 0) return [];
				const matched = [];
				for (const item of rawList) {
					if (!item) continue;
					const idStr = item.entityId || item.__entityId || item.id || "";
					const parts = idStr ? idStr.split("/") : [];
					const itemMonthPrefix = parts.length >= 3 ? parts[1] : (item.month?.toString?.() || "").slice(0, 7);
					const itemCatId = parts.length >= 3 ? parts[2] : item.subCategoryId || item.sub_category_id || item.entitiesSubcategoryId || "";
					if (!itemCatId || !touchedCategoryIds.has(itemCatId)) continue;
					if (!hasTargetOrCategoryChange && earliestTouchedMonth && itemMonthPrefix && itemMonthPrefix < earliestTouchedMonth) continue;
					matched.push(item);
				}
				return convertObjectKeysToSnakeCase(serializeEntities(matched));
			};
			const ackMcbs = filterRelevantMonthEntities(getEntitiesFromCollection(mcbColl));
			const ackMcbcs = filterRelevantMonthEntities(getEntitiesFromCollection(mcbcColl));
			cacheBudgetedValues(ackMcbs);
			let ackMonthlyBudgets = [];
			let ackMonthlyBudgetCalculations = [];
			if (hasBudgetOrMonthChange || hasTargetOrCategoryChange) {
				ackMonthlyBudgets = convertObjectKeysToSnakeCase(serializeEntities(em.getAllMonthlyBudgets?.() || getEntitiesFromCollection(mbColl)));
				const emberStoreMbs = getMonthlyBudgetsFromEmber();
				if (emberStoreMbs.length > 0 && ackMonthlyBudgets.length > 0) {
					const storeMbByMonth = new Map(emberStoreMbs.map((m) => [m.month, m]));
					ackMonthlyBudgets = ackMonthlyBudgets.map((mb) => {
						const parts = typeof mb.id === "string" ? mb.id.split("/") : [];
						const mKey = parts.length >= 2 ? `${parts[1]}-01` : typeof mb.month === "string" && mb.month.length >= 7 ? `${mb.month.slice(0, 7)}-01` : "";
						const match = mKey ? storeMbByMonth.get(mKey) : null;
						if (match && match.to_be_budgeted !== void 0) return {
							...mb,
							to_be_budgeted: match.to_be_budgeted
						};
						return mb;
					});
				}
				ackMonthlyBudgetCalculations = convertObjectKeysToSnakeCase(serializeEntities(em.getAllMonthlyBudgetCalculations?.() || getEntitiesFromCollection(mbcColl)));
			}
			if (ackMasterCategories.length > 0 || ackSubcategories.length > 0 || ackMcbs.length > 0 || ackMcbcs.length > 0 || ackMonthlyBudgets.length > 0 || ackMonthlyBudgetCalculations.length > 0) {
				const serverKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
				const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge;
				bridgePostMessage({
					namespace: NAMESPACE,
					type: "BUDGET_DATA_RESPONSE",
					payload: {
						masterCategories: ackMasterCategories,
						subcategories: ackSubcategories,
						mcbs: ackMcbs,
						mcbcs: ackMcbcs,
						monthlyBudgets: ackMonthlyBudgets,
						monthlyBudgetCalculations: ackMonthlyBudgetCalculations,
						transactions: [],
						subtransactions: [],
						payees: [],
						accounts: [],
						budgetVersionId: capturedBudgetVersionId || activeBudgetVersionId || extractBudgetVersionFromPage(),
						budgetId: capturedBudgetId || activeBudgetVersionId || extractBudgetVersionFromPage(),
						activeUserId: capturedActiveUserId || extractActiveUserIdFromDOM(),
						serverKnowledge,
						deviceKnowledge,
						syncType: "delta",
						source: "native_write_ack"
					}
				});
			}
		} catch (ackErr) {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Non-fatal post-write readback warning:`, getErrorMessage(ackErr));
		}
	} catch (e) {
		const errMsg = getErrorMessage(e);
		console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Error in handleApplyNativeBatchWrite:`, errMsg, getErrorStack(e));
		if (batchId) bridgePostMessage({
			namespace: NAMESPACE,
			type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
			payload: {
				batchId,
				error: errMsg
			}
		});
	}
}
function handleApplyNativeWrite(payload) {
	if (!payload || typeof payload !== "object") return;
	handleApplyNativeBatchWrite([payload]);
}
function autoTombstoneMoneyMovements(reqData) {
	if (!reqData || !reqData.changed_entities) return false;
	const mcbs = reqData.changed_entities.be_monthly_subcategory_budgets;
	if (!Array.isArray(mcbs) || mcbs.length === 0) return false;
	if (!isPerformingNativeUndo) {
		for (const mcb of mcbs) if (mcb && mcb.id && typeof mcb.budgeted === "number") {
			previousBudgetedValues.set(mcb.id, mcb.budgeted);
			sessionEditedMcbs.add(mcb.id);
		}
		return false;
	}
	try {
		const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
		if (!em) return false;
		const movementsColl = em.budgetSourceCollections?.map?.moneyMovementsCollection;
		const activeMovements = extractListFromCollection(movementsColl).filter((m) => {
			return !(getPropertyValue(m, "isTombstone") === true || getPropertyValue(m, "is_tombstone") === true || m.isTombstone === true || m.isDeleted === true);
		});
		const movementsToTombstone = [];
		const existingMovements = reqData.changed_entities.be_money_movements || [];
		const queuedMovementIds = new Set(existingMovements.map((m) => m?.id).filter((id) => Boolean(id)));
		const now = Date.now();
		const MAX_UNDO_RECENCY_MS = 12e4;
		for (const mcb of mcbs) {
			const mcbId = mcb.id;
			const budgetedNew = mcb.budgeted;
			if (typeof budgetedNew !== "number") continue;
			const currentMcb = getRecordFromEm(em, "monthlySubCategoryBudget", mcbId);
			if (!currentMcb) continue;
			const budgetedCurrent = getPropertyValue(currentMcb, "budgeted") || 0;
			const delta = budgetedNew - (previousBudgetedValues.has(mcbId) ? previousBudgetedValues.get(mcbId) : budgetedCurrent);
			previousBudgetedValues.set(mcbId, budgetedNew);
			if (delta === 0) continue;
			const targetAmount = Math.abs(delta);
			const matchesEndpointAndAmount = (m) => {
				if ((getPropertyValue(m, "amount") || 0) !== targetAmount) return false;
				if (delta < 0) return (getPropertyValue(m, "toMonthlySubcategoryBudgetId") || getPropertyValue(m, "to_entities_monthly_subcategory_budget_id")) === mcbId;
				else return (getPropertyValue(m, "fromMonthlySubcategoryBudgetId") || getPropertyValue(m, "from_entities_monthly_subcategory_budget_id")) === mcbId;
			};
			const getMoveTime = (m) => {
				const moveStartedAtStr = getPropertyValue(m, "moveStartedAt") || getPropertyValue(m, "move_started_at");
				return moveStartedAtStr ? new Date(moveStartedAtStr).getTime() : 0;
			};
			const sortNewestFirst = (a, b) => getMoveTime(b) - getMoveTime(a);
			let matchingMovement = lastUndoChangesetMovementIds.size > 0 ? activeMovements.filter((m) => {
				const mId = getPropertyValue(m, "entityId") || getPropertyValue(m, "id");
				return typeof mId === "string" && lastUndoChangesetMovementIds.has(mId) && matchesEndpointAndAmount(m);
			}).sort(sortNewestFirst)[0] : void 0;
			if (!matchingMovement) matchingMovement = activeMovements.filter((m) => {
				if (!matchesEndpointAndAmount(m)) return false;
				const moveTime = getMoveTime(m);
				return moveTime > 0 && now - moveTime <= MAX_UNDO_RECENCY_MS && now - moveTime >= -5e3;
			}).sort(sortNewestFirst)[0];
			if (!matchingMovement && (sessionEditedMcbs.has(mcbId) || lastUndoChangesetMcbIds.has(mcbId))) matchingMovement = activeMovements.filter((m) => {
				if (!matchesEndpointAndAmount(m)) return false;
				const moveTime = getMoveTime(m);
				if (!moveTime || moveTime < pageSessionStartTime - 5e3 || now - moveTime < -5e3) return false;
				if (capturedActiveUserId) {
					const performedBy = getPropertyValue(m, "performedByUserId");
					if (performedBy && performedBy !== capturedActiveUserId) return false;
				}
				return true;
			}).sort(sortNewestFirst)[0];
			if (matchingMovement) {
				const serialized = serializeEmberModel(matchingMovement, [
					"id",
					"entityId",
					"isTombstone",
					"toMonthlySubcategoryBudgetId",
					"fromMonthlySubcategoryBudgetId",
					"moneyMovementGroupId",
					"entitiesMoneyMovementGroupId",
					"amount",
					"performedByUserId",
					"note",
					"source",
					"moveStartedAt",
					"moveAcceptedAt"
				]);
				const snakeObj = {
					id: serialized.id || serialized.entityId,
					is_tombstone: true,
					to_entities_monthly_subcategory_budget_id: serialized.toMonthlySubcategoryBudgetId,
					from_entities_monthly_subcategory_budget_id: serialized.fromMonthlySubcategoryBudgetId,
					entities_money_movement_group_id: serialized.moneyMovementGroupId ?? serialized.entitiesMoneyMovementGroupId ?? null,
					amount: serialized.amount,
					performed_by_user_id: serialized.performedByUserId,
					note: serialized.note,
					source: serialized.source,
					move_started_at: serialized.moveStartedAt,
					move_accepted_at: serialized.moveAcceptedAt
				};
				if (snakeObj.id && !queuedMovementIds.has(snakeObj.id)) {
					queuedMovementIds.add(snakeObj.id);
					movementsToTombstone.push(snakeObj);
				}
			}
		}
		if (movementsToTombstone.length > 0) {
			if (!reqData.changed_entities.be_money_movements) reqData.changed_entities.be_money_movements = [];
			reqData.changed_entities.be_money_movements.push(...movementsToTombstone);
			clearNativeUndoState();
			return true;
		}
	} catch (e) {
		console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] Error in autoTombstoneMoneyMovements:`, getErrorMessage(e));
	}
	return false;
}
var ALLOWED_INBOUND_MESSAGE_TYPES = new Set([
	"PING",
	"ACTIVATED",
	"FETCH_BUDGET",
	"BUDGET_SWITCH_STARTING",
	"APPLY_NATIVE_WRITE",
	"APPLY_NATIVE_BATCH_WRITE",
	"GET_UNDO_REDO_STATE",
	"TRIGGER_NATIVE_UNDO",
	"TRIGGER_NATIVE_REDO",
	"GET_RECENT_MOVES",
	"TRIGGER_NATIVE_REFRESH",
	"NAVIGATE_TO_TRANSACTION"
]);
window.addEventListener("message", (event) => {
	if (event.source !== window || event.origin !== window.location.origin) return;
	if (!event.data || typeof event.data !== "object" || event.data.namespace !== "YNAB_EXT_DELTA_SYNC") return;
	const { type, payload } = event.data;
	if (typeof type !== "string" || !ALLOWED_INBOUND_MESSAGE_TYPES.has(type)) return;
	if (type === "PING") bridgePostMessage({
		namespace: NAMESPACE,
		type: "PAGE_SCRIPT_READY"
	});
	else if (type === "ACTIVATED") {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const activeBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
			bridgePostMessage({
				namespace: NAMESPACE,
				type: "BUDGET_DATA_RESPONSE",
				payload: {
					budgetVersionId: activeBudget,
					budgetId: capturedBudgetId || activeBudget,
					activeUserId: capturedActiveUserId,
					syncType: "delta",
					source: "activated_scheduled_sync",
					scheduledTransactions: liveSched.scheduledTransactions,
					scheduledSubtransactions: liveSched.scheduledSubtransactions,
					isFullScheduledSnapshot: true
				}
			});
		}
	} else if (type === "FETCH_BUDGET") {
		const rawBudgetId = payload?.budgetId;
		if (rawBudgetId !== void 0 && rawBudgetId !== null && rawBudgetId !== "") {
			if (!isValidBudgetId(rawBudgetId)) {
				console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] FETCH_BUDGET rejected: invalid budgetId`);
				return;
			}
			handleFetchBudget(rawBudgetId);
		} else handleFetchBudget();
	} else if (type === "BUDGET_SWITCH_STARTING") {
		const rawBudgetId = payload?.budgetId;
		if (rawBudgetId !== void 0 && rawBudgetId !== null && rawBudgetId !== "") {
			if (!isValidBudgetId(rawBudgetId)) {
				console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] BUDGET_SWITCH_STARTING rejected: invalid budgetId`);
				return;
			}
		}
		const newBudgetId = (isValidBudgetId(rawBudgetId) ? rawBudgetId : "") || extractBudgetVersionFromPage();
		if (newBudgetId && isValidBudgetId(newBudgetId)) if (capturedBudgetId && newBudgetId !== capturedBudgetId) {
			resetBudgetPartitionBridgeState(newBudgetId);
			setTimeout(() => {
				handleFetchBudget(newBudgetId);
			}, 150);
		} else {
			capturedBudgetId = newBudgetId;
			capturedBudgetVersionId = newBudgetId;
		}
	} else if (type === "APPLY_NATIVE_WRITE") handleApplyNativeWrite(payload);
	else if (type === "APPLY_NATIVE_BATCH_WRITE") handleApplyNativeBatchWrite(payload);
	else if (type === "GET_UNDO_REDO_STATE") {
		tryHookUndoRedo();
		if (notifyUndoRedoState) notifyUndoRedoState("query");
	} else if (type === "TRIGGER_NATIVE_UNDO") {
		tryHookUndoRedo();
		markNativeUndoStart();
		try {
			if (document.activeElement && typeof document.activeElement.blur === "function") document.activeElement.blur();
			const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.undo === "function") {
				while (urm._undoStack && urm._undoStack.length > 0) {
					const latest = urm._undoStack[urm._undoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) urm._undoStack.pop();
					else break;
				}
				urm.undo();
			}
		} catch (e) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Error triggering native undo:`, getErrorMessage(e));
		}
	} else if (type === "TRIGGER_NATIVE_REDO") {
		tryHookUndoRedo();
		clearNativeUndoState();
		try {
			if (document.activeElement && typeof document.activeElement.blur === "function") document.activeElement.blur();
			const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.redo === "function") {
				while (urm._redoStack && urm._redoStack.length > 0) {
					const latest = urm._redoStack[urm._redoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) urm._redoStack.pop();
					else break;
				}
				urm.redo();
			}
		} catch (e) {
			console.error(`[${getTimestamp()}] [Advanced Plan Bridge] Error triggering native redo:`, getErrorMessage(e));
		}
	} else if (type === "GET_RECENT_MOVES") {
		const data = getRecentMovesData();
		bridgePostMessage({
			namespace: NAMESPACE,
			type: "GET_RECENT_MOVES_RESPONSE",
			requestId: payload?.requestId,
			payload: data
		});
	} else if (type === "TRIGGER_NATIVE_REFRESH") {
		const { targetMonth, hasEdits } = payload || {};
		let safeTargetMonth = "";
		if (targetMonth !== void 0 && targetMonth !== null && targetMonth !== "") if (!isSafeMonthParam(targetMonth)) console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] TRIGGER_NATIVE_REFRESH rejected invalid targetMonth`);
		else safeTargetMonth = targetMonth;
		let transitionSuccess = false;
		if (safeTargetMonth) transitionSuccess = transitionToNativeMonth(safeTargetMonth);
		let syncResult = false;
		if (hasEdits === true) syncResult = triggerNativeSync();
		let routeResult = false;
		if (safeTargetMonth && !transitionSuccess) routeResult = refreshNativeRoute();
		bridgePostMessage({
			namespace: NAMESPACE,
			type: "TRIGGER_NATIVE_REFRESH_RESULT",
			success: transitionSuccess || syncResult || routeResult
		});
	} else if (type === "NAVIGATE_TO_TRANSACTION") {
		const { accountId, transactionId } = payload || {};
		if (!isSafeEntityId(transactionId) || accountId != null && !isSafeEntityId(accountId)) {
			console.warn(`[${getTimestamp()}] [Advanced Plan Bridge] NAVIGATE_TO_TRANSACTION rejected: invalid payload`);
			return;
		}
		navigateToTransaction(accountId ?? "", transactionId);
	}
});
bridgePostMessage({
	namespace: NAMESPACE,
	type: "PAGE_SCRIPT_READY"
});
[
	3e3,
	6e3,
	1e4
].forEach((delay) => {
	setTimeout(() => {
		triggerSocReconciliation("periodic_watchdog");
	}, delay);
});
//#endregion
