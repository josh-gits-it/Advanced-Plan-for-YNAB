//#region src/extension/bridge/bridgeLogger.ts
var NAMESPACE$1 = "YNAB_EXT_DELTA_SYNC";
var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
var YNAB_URL_RE = /https:\/\/app\.ynab\.com[^\s)"']*/gi;
var EXT_ORIGIN_RE = /chrome-extension:\/\/[a-z]{32}\//gi;
var QUOTED_USER_STRING_RE = /"[^"\r\n]{1,120}"/g;
var RATE_WINDOW_MS = 1e4;
var MAX_EVENTS_PER_WINDOW = 35;
var MAX_META_KEYS = 12;
var bridgeDebugEnabled = Boolean(false);
var recentEmitTimestamps = [];
function setBridgeDebugLogging(enabled) {
	bridgeDebugEnabled = Boolean(enabled);
}
function getLocalTimestamp() {
	const d = /* @__PURE__ */ new Date();
	return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
}
function createId() {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
		const r = Math.random() * 16 | 0;
		return (c === "x" ? r : r & 3 | 8).toString(16);
	});
}
function scrubBridgeText(text, maxLen = 300) {
	const scrubbed = text.replace(UUID_RE, "<uuid>").replace(YNAB_URL_RE, "<ynab-url>").replace(EXT_ORIGIN_RE, "ext://").replace(QUOTED_USER_STRING_RE, "\"<redacted>\"");
	if (scrubbed.length <= maxLen) return scrubbed;
	return scrubbed.slice(0, maxLen) + "...";
}
function sanitizeBridgeMeta(meta) {
	if (!meta || typeof meta !== "object") return void 0;
	const clean = {};
	let count = 0;
	for (const [key, val] of Object.entries(meta)) {
		if (count >= MAX_META_KEYS) break;
		if (!key || key.length > 48) continue;
		if (val === null) {
			clean[key] = null;
			count++;
		} else if (typeof val === "boolean") {
			clean[key] = val;
			count++;
		} else if (typeof val === "number") {
			if (Number.isFinite(val)) {
				clean[key] = Math.round(val * 1e3) / 1e3;
				count++;
			}
		} else if (typeof val === "string") {
			clean[key] = scrubBridgeText(val, 120);
			count++;
		}
	}
	return count > 0 ? clean : void 0;
}
function formatBridgeError(err) {
	const name = err instanceof Error && err.name ? scrubBridgeText(err.name, 64) : "Error";
	const message = scrubBridgeText((err instanceof Error ? err.message : String(err)) || "Unknown error", 300);
	const rawStack = err instanceof Error ? err.stack : void 0;
	let stack;
	if (rawStack) {
		const lines = rawStack.split("\n").slice(0, 5).map((line) => scrubBridgeText(line.trim(), 200)).filter(Boolean);
		if (lines.length > 0) stack = lines.join("\n");
	}
	return stack ? {
		name,
		message,
		stack
	} : {
		name,
		message
	};
}
function canEmitTelemetry() {
	const now = Date.now();
	while (recentEmitTimestamps.length > 0 && now - recentEmitTimestamps[0] > RATE_WINDOW_MS) recentEmitTimestamps.shift();
	if (recentEmitTimestamps.length >= MAX_EVENTS_PER_WINDOW) return false;
	recentEmitTimestamps.push(now);
	return true;
}
function emitBridgeTelemetry(kind, scope, name, options) {
	if (!canEmitTelemetry()) return;
	if (typeof window === "undefined" || !window.location?.origin || window.location.origin === "null") return;
	const cleanMeta = sanitizeBridgeMeta(options?.meta);
	const payload = {
		id: createId(),
		ts: Date.now(),
		world: "page",
		kind,
		scope: scrubBridgeText(scope, 48),
		name: scrubBridgeText(name, 80)
	};
	if (options?.value !== void 0 && Number.isFinite(options.value)) payload.value = Math.round(options.value * 1e3) / 1e3;
	if (options?.error) payload.error = options.error;
	if (cleanMeta) payload.meta = cleanMeta;
	window.postMessage({
		namespace: NAMESPACE$1,
		type: "TELEMETRY_EVENT",
		payload
	}, window.location.origin);
}
function createBridgeLogger(scope) {
	const prefix = `[Advanced Plan Bridge:${scope}]`;
	return {
		debug(event, ...args) {
			if (!bridgeDebugEnabled) return;
			console.debug(`[${getLocalTimestamp()}] ${prefix} ${event}`, ...args);
		},
		info(event, ...args) {
			if (!bridgeDebugEnabled) return;
			console.info(`[${getLocalTimestamp()}] ${prefix} ${event}`, ...args);
		},
		warn(event, meta) {
			if (bridgeDebugEnabled) if (meta) console.warn(`[${getLocalTimestamp()}] ${prefix} ${event}`, meta);
			else console.warn(`[${getLocalTimestamp()}] ${prefix} ${event}`);
			emitBridgeTelemetry("warn", scope, event, { meta });
		},
		error(event, err, meta) {
			if (bridgeDebugEnabled) console.error(`[${getLocalTimestamp()}] ${prefix} ${event}`, err ?? "", meta ?? "");
			emitBridgeTelemetry("error", scope, event, {
				error: err !== void 0 ? formatBridgeError(err) : void 0,
				meta
			});
		},
		metric(name, value, meta) {
			if (!Number.isFinite(value)) return;
			if (bridgeDebugEnabled) console.debug(`[${getLocalTimestamp()}] ${prefix} [metric] ${name}=${value}`, meta ?? "");
			emitBridgeTelemetry("metric", scope, name, {
				value,
				meta
			});
		}
	};
}
//#endregion
//#region src/extension/bridge/emberOwnerAndStore.ts
var bridgeLog$4 = createBridgeLogger("ownerAndStore");
var NAMESPACE = "YNAB_EXT_DELTA_SYNC";
function getErrorMessage(err) {
	return err instanceof Error ? err.message : String(err);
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
		bridgeLog$4.warn("parse_client_constants_failed", { reason: getErrorMessage(e) });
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
var serverSerializedObjects = /* @__PURE__ */ new WeakSet();
function normalizeServerObjectDates(obj) {
	if (obj === null || typeof obj !== "object" || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (Array.isArray(obj)) {
		let mutated = null;
		for (let i = 0; i < obj.length; i++) {
			const orig = obj[i];
			const norm = normalizeServerObjectDates(orig);
			if (norm !== orig && !mutated) mutated = obj.slice(0, i);
			if (mutated) mutated.push(norm);
		}
		return mutated ?? obj;
	}
	const rec = obj;
	let clone = null;
	for (const key of Object.keys(rec)) {
		const orig = rec[key];
		if (orig !== null && typeof orig === "object") {
			const norm = normalizeServerObjectDates(orig);
			if (norm !== orig) {
				const target = clone ?? { ...rec };
				target[key] = norm;
				clone = target;
			}
		}
	}
	return clone ?? obj;
}
function serializeEntities(entities) {
	if (!entities || !Array.isArray(entities)) return [];
	return entities.map((e) => {
		let obj = e;
		let fromServerObject = false;
		if (e && typeof e.toServerObject === "function") {
			obj = e.toServerObject();
			fromServerObject = true;
		} else if (e && typeof e.toDatabaseObject === "function") obj = e.toDatabaseObject();
		if (obj && typeof obj === "object") {
			if (!obj.id) {
				if (obj.entityId) obj.id = obj.entityId;
				else if (obj.entity_id) obj.id = obj.entity_id;
			}
			if (fromServerObject) serverSerializedObjects.add(obj);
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
function convertObjectKeysToSnakeCase(obj) {
	if (obj === null || typeof obj !== "object" || obj instanceof Date) return obj;
	const dateStr = extractDateStr(obj);
	if (dateStr) return dateStr;
	if (serverSerializedObjects.has(obj)) return normalizeServerObjectDates(obj);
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
		bridgeLog$4.warn("capture_webpack_require_failed", { reason: getErrorMessage(e) });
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
//#region src/extension/bridge/ynabContractValidator.ts
var bridgeLog$3 = createBridgeLogger("contract");
var MAX_RECORDS_PER_ENTITY = 5;
var ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;
var KNOWN_BE_COLLECTIONS = new Set([
	"be_budget",
	"be_budgets",
	"be_users",
	"be_master_categories",
	"be_subcategories",
	"be_monthly_subcategory_budgets",
	"be_monthly_subcategory_budget_calculations",
	"be_monthly_budgets",
	"be_monthly_budget_calculations",
	"be_transactions",
	"be_subtransactions",
	"be_transaction_groups",
	"be_transaction_images",
	"be_scheduled_transactions",
	"be_scheduled_subtransactions",
	"be_scheduled_transaction_groups",
	"be_payees",
	"be_payee_locations",
	"be_payee_rename_conditions",
	"be_accounts",
	"be_account_calculations",
	"be_account_mappings",
	"be_money_movements",
	"be_money_movement_groups",
	"be_settings",
	"be_transaction_flags",
	"be_master_category_views",
	"be_subcategory_views",
	"be_monthly_budget_views",
	"be_debt_accounts",
	"be_loan_accounts",
	"be_reconciliations",
	"be_account_calculation_histories",
	"be_onboarding_events",
	"be_onboarding_targets",
	"be_expected_income",
	"be_monthly_account_calculations",
	"be_subtransaction_views",
	"be_transaction_views",
	"be_scheduled_transaction_views"
]);
var ENTITY_CONTRACTS = {
	be_master_categories: { fields: [
		{
			name: "id",
			type: "string",
			required: true
		},
		{
			name: "name",
			type: "string",
			required: true
		},
		{
			name: "is_hidden",
			type: "boolean"
		},
		{
			name: "sortable_index",
			type: "number"
		}
	] },
	be_subcategories: {
		fields: [
			{
				name: "id",
				type: "string",
				required: true
			},
			{
				name: "name",
				type: "string",
				required: true
			},
			{
				name: "is_hidden",
				type: "boolean"
			},
			{
				name: "goal_target_amount",
				type: "number"
			},
			{
				name: "goal_cadence",
				type: "number"
			},
			{
				name: "goal_cadence_frequency",
				type: "number"
			},
			{
				name: "goal_day",
				type: "number"
			},
			{
				name: "goal_needs_whole_amount",
				type: "boolean"
			},
			{
				name: "sortable_index",
				type: "number"
			}
		],
		conditionalRequired: (rec) => !rec.internal_name ? [{
			name: "entities_master_category_id",
			type: "string",
			required: true
		}] : [],
		enumField: {
			name: "goal_type",
			allowed: new Set([
				"TB",
				"TBD",
				"MF",
				"NEED",
				"DEBT"
			])
		}
	},
	be_monthly_subcategory_budgets: { fields: [{
		name: "id",
		type: "string",
		required: true,
		requireSlash: true
	}, {
		name: "budgeted",
		type: "number",
		required: true
	}] },
	be_monthly_subcategory_budget_calculations: { fields: [
		{
			name: "id",
			type: "string",
			required: true
		},
		{
			name: "balance",
			type: "number",
			required: true
		},
		{
			name: "cash_outflows",
			type: "number"
		},
		{
			name: "credit_outflows",
			type: "number"
		},
		{
			name: "goal_under_funded",
			type: "number"
		},
		{
			name: "goal_overall_left",
			type: "number"
		},
		{
			name: "goal_percentage_complete",
			type: "number"
		},
		{
			name: "goal_target",
			type: "number"
		}
	] },
	be_monthly_budgets: { fields: [
		{
			name: "id",
			type: "string",
			required: true
		},
		{
			name: "income",
			type: "number"
		},
		{
			name: "to_be_budgeted",
			type: "number"
		}
	] },
	be_monthly_budget_calculations: { fields: [
		{
			name: "id",
			type: "string",
			required: true
		},
		{
			name: "immediate_income",
			type: "number"
		},
		{
			name: "budgeted",
			type: "number"
		},
		{
			name: "cash_outflows",
			type: "number"
		},
		{
			name: "balance",
			type: "number"
		},
		{
			name: "over_spent",
			type: "number"
		},
		{
			name: "available_to_budget",
			type: "number"
		}
	] },
	be_transactions: { fields: [
		{
			name: "id",
			type: "string",
			required: true
		},
		{
			name: "date",
			type: "string",
			required: true,
			pattern: ISO_DATE_PREFIX_RE,
			patternName: "YYYY-MM-DD"
		},
		{
			name: "amount",
			type: "number",
			required: true
		},
		{
			name: "entities_subcategory_id",
			type: "string"
		},
		{
			name: "entities_account_id",
			type: "string"
		}
	] },
	be_scheduled_transactions: {
		fields: [
			{
				name: "id",
				type: "string",
				required: true
			},
			{
				name: "date",
				type: "string",
				required: true,
				pattern: ISO_DATE_PREFIX_RE,
				patternName: "YYYY-MM-DD"
			},
			{
				name: "amount",
				type: "number",
				required: true
			}
		],
		enumField: {
			name: "frequency",
			allowed: new Set([
				"Never",
				"Once",
				"Daily",
				"Weekly",
				"EveryOtherWeek",
				"TwiceAMonth",
				"EveryFourWeeks",
				"Monthly",
				"EveryOtherMonth",
				"EveryThreeMonths",
				"EveryFourMonths",
				"SemiAnnually",
				"Yearly",
				"EveryOtherYear"
			])
		}
	}
};
var reportedDriftKeys = /* @__PURE__ */ new Set();
var hasProbedCapabilities = false;
function reportOnce(key, event, meta) {
	if (reportedDriftKeys.has(key)) return;
	reportedDriftKeys.add(key);
	bridgeLog$3.warn(event, meta);
}
function actualTypeOf(val) {
	if (val === null) return "null";
	if (Array.isArray(val)) return "array";
	return typeof val;
}
function validateField(entity, rec, spec, source) {
	const val = rec[spec.name];
	if (val === void 0 || val === null) {
		if (spec.required) reportOnce(`missing:${entity}:${spec.name}`, "schema.missing_field", {
			entity,
			field: spec.name,
			source
		});
		return;
	}
	const actual = actualTypeOf(val);
	if (actual !== spec.type || spec.type === "number" && !Number.isFinite(val)) {
		reportOnce(`type:${entity}:${spec.name}:${actual}`, "schema.type_mismatch", {
			entity,
			field: spec.name,
			expected: spec.type,
			actual: actual === "number" ? "non-finite" : actual,
			source
		});
		return;
	}
	if (spec.type === "string" && typeof val === "string") {
		if (spec.pattern && !spec.pattern.test(val)) reportOnce(`fmt:${entity}:${spec.name}:${spec.patternName ?? "regex"}`, "schema.format_mismatch", {
			entity,
			field: spec.name,
			pattern: spec.patternName ?? "regex",
			source
		});
		if (spec.requireSlash && !val.includes("/")) reportOnce(`fmt:${entity}:${spec.name}:slash`, "schema.format_mismatch", {
			entity,
			field: spec.name,
			pattern: "contains_slash",
			source
		});
	}
}
function validateSchemaVersion(schemaVersion) {
	if (typeof schemaVersion === "number" && Number.isFinite(schemaVersion) && schemaVersion > 46) reportOnce(`ver:${schemaVersion}`, "schema.version_bumped", {
		version: schemaVersion,
		expectedMax: 46
	});
}
function validateCatalogSchema(entities, source) {
	if (!entities || typeof entities !== "object" || Array.isArray(entities)) return;
	for (const key of Object.keys(entities)) if (key.startsWith("be_") && !KNOWN_BE_COLLECTIONS.has(key)) reportOnce(`unknown_coll:${key}`, "schema.unknown_collection", {
		collection: key,
		source
	});
	for (const [entityName, contract] of Object.entries(ENTITY_CONTRACTS)) {
		const rawList = entities[entityName];
		if (!Array.isArray(rawList) || rawList.length === 0) continue;
		let sampled = 0;
		for (let i = 0; i < rawList.length; i++) {
			const item = rawList[i];
			if (!item || typeof item !== "object" || Array.isArray(item)) continue;
			const rec = item;
			if (rec.is_tombstone === true) continue;
			if (sampled < MAX_RECORDS_PER_ENTITY) {
				sampled++;
				for (const spec of contract.fields) validateField(entityName, rec, spec, source);
				if (contract.conditionalRequired) for (const spec of contract.conditionalRequired(rec)) validateField(entityName, rec, spec, source);
			}
			if (contract.enumField) {
				const enumVal = rec[contract.enumField.name];
				if (enumVal !== void 0 && enumVal !== null && enumVal !== "") {
					if (typeof enumVal !== "string") reportOnce(`type:${entityName}:${contract.enumField.name}:${actualTypeOf(enumVal)}`, "schema.type_mismatch", {
						entity: entityName,
						field: contract.enumField.name,
						expected: "string",
						actual: actualTypeOf(enumVal),
						source
					});
					else if (!contract.enumField.allowed.has(enumVal)) reportOnce(`enum:${entityName}:${contract.enumField.name}:${enumVal}`, "schema.unknown_enum", {
						entity: entityName,
						field: contract.enumField.name,
						value: enumVal,
						source
					});
				}
			}
		}
	}
}
function probeEmberCapabilities(owner) {
	if (hasProbedCapabilities || !owner) return;
	const budgetSvc = owner.lookup("service:budget");
	const bvm = budgetSvc?.budgetViewModel;
	const em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager;
	if (!bvm || !em) return;
	hasProbedCapabilities = true;
	const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
	const accountsSvc = owner.lookup("service:accounts");
	const store = getStoreService(owner);
	const hasUndoRedoManager = Boolean(em?._sharedLibInstance?.getUndoRedoManager || em?._sharedLibInstance?.undoRedoManager);
	const hasTransitionMapManager = typeof em?._sharedLibInstance?.transitionMapManager?.transitionTo === "function";
	const checks = [
		["router.service", Boolean(router)],
		["router.transitionTo", typeof router?.transitionTo === "function"],
		["router.on", typeof router?.on === "function"],
		["budget.createCategory", typeof budgetSvc?.createCategory === "function" || typeof (budgetSvc?.categoriesViewModel || bvm?.categoriesViewModel)?.getSubCategoryForCreation === "function" && typeof em?.budgetSourceCollections?.map?.subCategoriesCollection?.addItem === "function"],
		["budget.deleteCategory", typeof budgetSvc?.deleteCategory === "function"],
		["bvm.moveMoneyBetweenMonthlySubCategoryBudgets", typeof bvm?.moveMoneyBetweenMonthlySubCategoryBudgets === "function"],
		["em.getAllMasterCategories", typeof em?.getAllMasterCategories === "function"],
		["em.getAllSubCategories", typeof em?.getAllSubCategories === "function"],
		["em.getSubCategoryById", typeof em?.getSubCategoryById === "function"],
		["em.getMasterCategoryById", typeof em?.getMasterCategoryById === "function"],
		["em.budgetSourceCollections", Boolean(em?.budgetSourceCollections?.map)],
		["em.undoRedoManager", hasUndoRedoManager],
		["em.transitionMapManager", hasTransitionMapManager],
		["accounts.jumpToTransaction", typeof accountsSvc?.jumpToTransaction === "function"],
		["store.service", Boolean(store)]
	];
	let missingCount = 0;
	for (const [capability, ok] of checks) if (!ok) {
		missingCount++;
		reportOnce(`cap:${capability}`, "bridge.capability_missing", { capability });
	}
	if (missingCount === 0) bridgeLog$3.debug("capability_probe_ok", { checked: checks.length });
}
//#endregion
//#region src/extension/bridge/navigationAndDiagnostics.ts
var bridgeLog$2 = createBridgeLogger("navigation");
var TRANSACTION_HIGHLIGHT_BG = "color-mix(in srgb, var(--ynab-color-warning, var(--currencyCaution)) 40%, transparent)";
function triggerNativeSync() {
	try {
		window.dispatchEvent(new Event("focus"));
		document.dispatchEvent(new Event("visibilitychange"));
		document.body.dispatchEvent(new Event("focus"));
	} catch (e) {
		bridgeLog$2.warn("trigger_sync_events_failed", { reason: getErrorMessage(e) });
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
		bridgeLog$2.warn("trigger_native_sync_failed", { reason: getErrorMessage(e) });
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
						bridgeLog$2.debug("transition_month_url", { targetUrl });
						router.transitionTo(targetUrl);
						return true;
					} catch (e1) {
						bridgeLog$2.warn("bridge.nav_fallback", {
							target: "month",
							method: "url_failed",
							reason: getErrorMessage(e1)
						});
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
							bridgeLog$2.debug("transition_month_route_prefixed", { routeName });
							router.transitionTo(routeName, budgetVersion, monthParam);
							bridgeLog$2.warn("bridge.nav_fallback", {
								target: "month",
								method: "route_name"
							});
							return true;
						} else {
							bridgeLog$2.debug("transition_month_route", { routeName });
							router.transitionTo(routeName, monthParam);
							bridgeLog$2.warn("bridge.nav_fallback", {
								target: "month",
								method: "route_name"
							});
							return true;
						}
					} catch (err) {
						bridgeLog$2.debug("transition_month_route_failed", {
							routeName,
							reason: getErrorMessage(err)
						});
					}
				} else bridgeLog$2.error("bridge.router_missing_transition", void 0, { type: typeof router.transitionTo });
			} else bridgeLog$2.error("bridge.router_missing");
		} else bridgeLog$2.error("bridge.owner_missing");
	} catch (e) {
		bridgeLog$2.warn("transition_native_month_failed", { reason: getErrorMessage(e) });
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
		bridgeLog$2.warn("refresh_native_route_failed", { reason: getErrorMessage(e) });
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
			bridgeLog$2.debug("tx_dom_found_scrolling");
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
		bridgeLog$2.warn("apply_selection_scroll_failed", { reason: getErrorMessage(err) });
	}
}
function findTransactionRecord(transactionId, owner) {
	try {
		const bvm = owner.lookup("service:budget")?.budgetViewModel;
		const em = bvm?.getEntityManager?.() || bvm?.entityManager;
		if (em) {
			const record = em.getTransactionById?.(transactionId) || em.getSubTransactionById?.(transactionId) || em.getScheduledTransactionById?.(transactionId) || em.getScheduledSubTransactionById?.(transactionId);
			if (record) {
				bridgeLog$2.debug("tx_record_found_em");
				return record;
			}
		}
	} catch (e) {
		bridgeLog$2.warn("tx_peek_em_failed", { reason: getErrorMessage(e) });
	}
	const store = getStoreService(owner);
	if (store) try {
		const record = store.peekRecord("be_transaction", transactionId) || store.peekRecord("transaction", transactionId) || store.peekRecord("be_subtransaction", transactionId) || store.peekRecord("subtransaction", transactionId);
		if (record) {
			bridgeLog$2.debug("tx_record_found_store");
			return record;
		}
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
	bridgeLog$2.debug("navigate_to_tx_start");
	const owner = getEmberOwner();
	if (!owner) {
		bridgeLog$2.error("bridge.owner_missing", void 0, { op: "navigateToTransaction" });
		return;
	}
	const accountsService = owner.lookup("service:accounts");
	const tryNativeJump = () => {
		if (accountsService && typeof accountsService.jumpToTransaction === "function") {
			const txRecord = findTransactionRecord(transactionId, owner);
			if (txRecord) {
				bridgeLog$2.debug("navigate_to_tx_native_jump");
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
	bridgeLog$2.debug("navigate_to_tx_loading_register");
	const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
	if (!router) {
		bridgeLog$2.error("bridge.router_missing", void 0, { op: "navigateToTransaction" });
		return;
	}
	const selectParam = accountId;
	try {
		bridgeLog$2.debug("navigate_to_tx_accounts_select");
		router.transitionTo("accounts.select", selectParam);
	} catch (err) {
		const prefixedSelectRoute = `${(router.currentRouteName || "").split(".")[0] || "collab"}.accounts.select`;
		bridgeLog$2.warn("bridge.nav_fallback", {
			target: "tx",
			method: "route_name",
			reason: getErrorMessage(err)
		});
		try {
			router.transitionTo(prefixedSelectRoute, selectParam);
		} catch (err2) {
			bridgeLog$2.warn("bridge.nav_fallback", {
				target: "tx",
				method: "direct_url",
				reason: getErrorMessage(err2)
			});
			const budgetId = extractBudgetVersionFromPage();
			if (budgetId && accountId) try {
				router.transitionTo(`/${budgetId}/accounts/${accountId}`);
			} catch (err3) {
				bridgeLog$2.error("bridge.tx_direct_url_failed", err3);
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
			bridgeLog$2.debug("navigate_to_tx_staggered_check", { delay });
			if (tryNativeJump()) {
				bridgeLog$2.debug("navigate_to_tx_native_jump_ok", { delay });
				jumpSuccessful = true;
				checkTimers.forEach((id) => clearTimeout(id));
				activeNavCheckTimers = [];
			} else if (delay === 3e3) {
				activeNavCheckTimers = [];
				bridgeLog$2.warn("bridge.nav_fallback", {
					target: "tx",
					method: "manual_scroll_3000ms"
				});
				applySelectionAndScroll(owner, transactionId);
			}
		}, delay);
		checkTimers.push(timerId);
		activeNavCheckTimers.push(timerId);
	});
}
//#endregion
//#region src/extension/bridge/reconcileSummary.ts
var bridgeLog$1 = createBridgeLogger("reconcileSummary");
var STRICT_UUID_RE$1 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isLoanAccountType(accountType) {
	const normalized = String(accountType || "").toLowerCase().replace(/[^a-z]/g, "");
	if (!normalized || normalized === "creditcard" || normalized === "lineofcredit") return false;
	if (normalized === "mortgage" || normalized === "autoloan" || normalized === "studentloan" || normalized === "personalloan" || normalized === "medicaldebt" || normalized === "otherdebt") return true;
	return normalized.endsWith("loan") || normalized.endsWith("debt");
}
function serializeTimestamp(val) {
	if (!val) return null;
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length > 0 ? trimmed : null;
	}
	if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
	if (typeof val === "object") {
		const maybeObj = val;
		if (typeof maybeObj.toISOString === "function") try {
			const iso = maybeObj.toISOString();
			if (typeof iso === "string" && iso.length > 0) return iso;
		} catch {}
		return extractDateStr(val);
	}
	return null;
}
var EXCLUDED_TRANSACTION_SOURCES = new Set([
	"Pending",
	"matched_import",
	"matched_pending",
	"raw_import"
]);
function readBooleanOrMethod(obj, key) {
	const val = safeGet(obj, key);
	if (typeof val === "function") try {
		return Boolean(val.call(obj));
	} catch {
		return false;
	}
	return val === true;
}
function computeAccountReconcileSummaryFromEntities(input) {
	const txStatsByAccount = /* @__PURE__ */ new Map();
	for (const tx of input.transactions || []) {
		if (!tx || typeof tx !== "object") continue;
		if (Boolean(safeGet(tx, "isTombstone") ?? safeGet(tx, "is_tombstone"))) continue;
		const source = safeGet(tx, "source");
		if (typeof source === "string" && EXCLUDED_TRANSACTION_SOURCES.has(source)) continue;
		const accountId = safeGet(tx, "accountId") || safeGet(tx, "entitiesAccountId") || safeGet(tx, "entities_account_id");
		if (typeof accountId !== "string" || !accountId) continue;
		let stats = txStatsByAccount.get(accountId);
		if (!stats) {
			stats = {
				clearedUnreconciledCount: 0,
				unclearedCount: 0,
				unapprovedCount: 0
			};
			txStatsByAccount.set(accountId, stats);
		}
		const clearedVal = safeGet(tx, "cleared");
		const isReconciled = clearedVal === "Reconciled" || readBooleanOrMethod(tx, "isReconciled");
		const isClearedUnreconciled = !isReconciled && (clearedVal === "Cleared" || readBooleanOrMethod(tx, "isCleared"));
		const isUncleared = !isReconciled && !isClearedUnreconciled && (clearedVal === "Uncleared" || readBooleanOrMethod(tx, "isUncleared"));
		const isUnapproved = safeGet(tx, "accepted") === false;
		if (isClearedUnreconciled && !isUnapproved) stats.clearedUnreconciledCount++;
		if (isUncleared) stats.unclearedCount++;
		if (isUnapproved) stats.unapprovedCount++;
	}
	const clearedBalanceByAccount = /* @__PURE__ */ new Map();
	for (const calc of input.accountCalculations || []) {
		if (!calc || typeof calc !== "object") continue;
		if (Boolean(safeGet(calc, "isTombstone") ?? safeGet(calc, "is_tombstone"))) continue;
		const accountId = safeGet(calc, "entitiesAccountId") || safeGet(calc, "entities_account_id") || safeGet(calc, "accountId") || safeGet(calc, "id");
		if (typeof accountId !== "string" || !accountId) continue;
		const clearedBalance = safeGet(calc, "clearedBalance") ?? safeGet(calc, "cleared_balance");
		if (typeof clearedBalance === "number" && Number.isFinite(clearedBalance)) clearedBalanceByAccount.set(accountId, clearedBalance);
	}
	const items = [];
	for (const acc of input.accounts || []) {
		if (!acc || typeof acc !== "object") continue;
		if (Boolean(safeGet(acc, "isTombstone") ?? safeGet(acc, "is_tombstone"))) continue;
		const accountId = safeGet(acc, "entityId") || safeGet(acc, "id");
		if (typeof accountId !== "string" || !accountId) continue;
		const name = safeGet(acc, "accountName") || safeGet(acc, "account_name") || safeGet(acc, "name") || "Unnamed Account";
		const rawOnBudget = safeGet(acc, "onBudget") ?? safeGet(acc, "on_budget");
		const onBudget = rawOnBudget !== void 0 ? Boolean(rawOnBudget) : true;
		const closed = Boolean(safeGet(acc, "isClosed") ?? safeGet(acc, "is_closed") ?? safeGet(acc, "closed"));
		const accountType = String(safeGet(acc, "accountType") ?? safeGet(acc, "account_type") ?? "");
		const isLoan = isLoanAccountType(accountType);
		const rawSortable = safeGet(acc, "sortableIndex") ?? safeGet(acc, "sortable_index") ?? 0;
		const sortableIndex = typeof rawSortable === "number" && Number.isFinite(rawSortable) ? rawSortable : 0;
		const stats = txStatsByAccount.get(accountId);
		const clearedBalance = clearedBalanceByAccount.get(accountId) ?? null;
		const rawActive = safeGet(acc, "isDirectImportActive");
		const isLinked = rawActive !== void 0 ? Boolean(rawActive) : Boolean(safeGet(acc, "directImportStatus") || safeGet(acc, "direct_import_status"));
		const isDirectImportError = Boolean(safeGet(acc, "isDirectImportError") || safeGet(acc, "isDirectImportUserActionable"));
		const rawBankBalance = safeGet(acc, "directImportBalance") ?? safeGet(acc, "direct_import_balance");
		const directImportBalance = typeof rawBankBalance === "number" && Number.isFinite(rawBankBalance) ? rawBankBalance : null;
		const rawRecent = safeGet(acc, "directImportBalanceUpdatedRecently");
		const directImportBalanceUpdatedRecently = rawRecent === void 0 ? isLinked : Boolean(rawRecent);
		const bankBalanceMatchesCleared = isLinked && !isDirectImportError && directImportBalance !== null && clearedBalance !== null && directImportBalance === clearedBalance && directImportBalanceUpdatedRecently;
		const lastReconciledAt = serializeTimestamp(safeGet(acc, "lastReconciledAt") ?? safeGet(acc, "last_reconciled_at"));
		items.push({
			accountId,
			name: String(name),
			onBudget,
			closed,
			accountType,
			isLoan,
			sortableIndex,
			clearedUnreconciledCount: stats?.clearedUnreconciledCount ?? 0,
			unclearedCount: stats?.unclearedCount ?? 0,
			unapprovedCount: stats?.unapprovedCount ?? 0,
			clearedBalance,
			isLinked,
			isDirectImportError,
			directImportBalance,
			directImportBalanceUpdatedRecently,
			bankBalanceMatchesCleared,
			lastReconciledAt
		});
	}
	items.sort((a, b) => {
		if (a.onBudget !== b.onBudget) return a.onBudget ? -1 : 1;
		if (a.sortableIndex !== b.sortableIndex) return a.sortableIndex - b.sortableIndex;
		return a.name.localeCompare(b.name);
	});
	return items;
}
function mergeCollectionModels(coll, getFallbackArray) {
	const merged = /* @__PURE__ */ new Map();
	const socDict = coll?.serverObjectCollection?.collectionById?.dictionaryObj;
	if (socDict && typeof socDict === "object") for (const k in socDict) {
		if (!Object.prototype.hasOwnProperty.call(socDict, k)) continue;
		const v = socDict[k];
		if (v) merged.set(k, v);
	}
	const liveDict = coll?.collectionByEntityId?.dictionaryObj;
	if (liveDict && typeof liveDict === "object") for (const k in liveDict) {
		if (!Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
		const v = liveDict[k];
		if (v) {
			const id = safeGet(v, "entityId") || safeGet(v, "id") || k;
			merged.set(id, v);
		}
	}
	if (merged.size === 0 && getFallbackArray) {
		const fallbackArray = getFallbackArray();
		if (Array.isArray(fallbackArray)) return fallbackArray;
	}
	return Array.from(merged.values());
}
function isActionableReconcileTx(tx) {
	if (!tx || typeof tx !== "object") return false;
	if (Boolean(safeGet(tx, "isTombstone") ?? safeGet(tx, "is_tombstone"))) return false;
	if (!(safeGet(tx, "cleared") === "Reconciled" || readBooleanOrMethod(tx, "isReconciled"))) return true;
	return safeGet(tx, "accepted") === false;
}
/**
* Streams unreconciled / unapproved transactions across live models and SOC without
* allocating a 20k+ merged Map or eagerly invoking `em.getAllTransactions()`.
* Live models take precedence over stale SOC entries with the same entity ID.
*/
function collectCandidateTransactionsForReconcile(coll, getFallbackArray) {
	const candidates = [];
	const socDict = coll?.serverObjectCollection?.collectionById?.dictionaryObj;
	const liveDict = coll?.collectionByEntityId?.dictionaryObj;
	const hasSoc = Boolean(socDict && typeof socDict === "object");
	const hasLive = Boolean(liveDict && typeof liveDict === "object");
	let extraLiveIds = null;
	let sawAnyRecord = false;
	if (hasLive) for (const k in liveDict) {
		if (!Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
		const v = liveDict[k];
		if (!v) continue;
		sawAnyRecord = true;
		const id = safeGet(v, "entityId") || safeGet(v, "id") || k;
		if (id !== k) {
			if (!extraLiveIds) extraLiveIds = /* @__PURE__ */ new Set();
			extraLiveIds.add(id);
		}
		if (isActionableReconcileTx(v)) candidates.push(v);
	}
	if (hasSoc) for (const k in socDict) {
		if (!Object.prototype.hasOwnProperty.call(socDict, k)) continue;
		const v = socDict[k];
		if (!v) continue;
		sawAnyRecord = true;
		if (hasLive && Object.prototype.hasOwnProperty.call(liveDict, k)) continue;
		const id = v.entityId || v.id || v.entity_id || k;
		if (id !== k && hasLive && Object.prototype.hasOwnProperty.call(liveDict, id)) continue;
		if (extraLiveIds && (extraLiveIds.has(k) || extraLiveIds.has(id))) continue;
		const raw = v;
		if (raw.is_tombstone === true || raw.isTombstone === true) continue;
		if (raw.cleared === "Reconciled" && raw.accepted !== false) continue;
		if (isActionableReconcileTx(v)) candidates.push(v);
	}
	if (!sawAnyRecord && getFallbackArray) {
		const fallbackArray = getFallbackArray();
		if (Array.isArray(fallbackArray)) {
			for (const v of fallbackArray) if (isActionableReconcileTx(v)) candidates.push(v);
		}
	}
	return candidates;
}
function collectReconcileSummaryFromEmber() {
	try {
		const owner = getEmberOwner();
		if (!owner) return null;
		const bvm = owner.lookup("service:budget")?.budgetViewModel;
		const em = bvm?.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager;
		if (!em) return null;
		const accColl = getCollectionByName(em, "accountsCollection");
		const calcColl = getCollectionByName(em, "accountCalculationsCollection");
		const txColl = getCollectionByName(em, "transactionsCollection");
		const accounts = mergeCollectionModels(accColl, () => em.getAllAccounts?.());
		if (accounts.length === 0) return null;
		const accountCalculations = mergeCollectionModels(calcColl);
		const transactions = collectCandidateTransactionsForReconcile(txColl, () => em.getAllTransactions?.());
		return {
			budgetId: typeof bvm?.budgetVersionId === "string" && bvm.budgetVersionId || extractBudgetVersionFromPage(),
			accounts: computeAccountReconcileSummaryFromEntities({
				accounts,
				accountCalculations,
				transactions
			}),
			generatedAt: Date.now()
		};
	} catch (e) {
		bridgeLog$1.warn("collect_reconcile_summary_failed", { reason: getErrorMessage(e) });
		return null;
	}
}
function buildSummaryFingerprint(payload) {
	return payload.budgetId + "|" + payload.accounts.map((a) => `${a.accountId}:${a.clearedUnreconciledCount}:${a.unclearedCount}:${a.unapprovedCount}:${a.clearedBalance ?? ""}:${a.bankBalanceMatchesCleared ? 1 : 0}:${a.isLinked ? 1 : 0}:${a.isDirectImportError ? 1 : 0}:${a.closed ? 1 : 0}:${a.onBudget ? 1 : 0}:${a.lastReconciledAt ?? ""}:${a.name}`).join(";");
}
var summaryBroadcastTimer = null;
var lastSummaryFingerprint = "";
function resetReconcileSummaryState() {
	if (summaryBroadcastTimer) {
		clearTimeout(summaryBroadcastTimer);
		summaryBroadcastTimer = null;
	}
	lastSummaryFingerprint = "";
}
function scheduleReconcileSummaryBroadcast(reason, force = false) {
	if (summaryBroadcastTimer) clearTimeout(summaryBroadcastTimer);
	summaryBroadcastTimer = setTimeout(() => {
		summaryBroadcastTimer = null;
		const payload = collectReconcileSummaryFromEmber();
		if (!payload) return;
		const fp = buildSummaryFingerprint(payload);
		if (!force && fp === lastSummaryFingerprint) return;
		lastSummaryFingerprint = fp;
		bridgeLog$1.debug("reconcile_summary_broadcast", {
			reason,
			accountCount: payload.accounts.length
		});
		bridgePostMessage({
			namespace: NAMESPACE,
			type: "ACCOUNT_RECONCILE_SUMMARY",
			payload
		});
	}, force ? 0 : 50);
}
function navigateToAccount(accountId) {
	if (!STRICT_UUID_RE$1.test(accountId)) {
		bridgeLog$1.warn("navigate_to_account_invalid_id");
		return false;
	}
	try {
		const owner = getEmberOwner();
		if (!owner) {
			bridgeLog$1.warn("navigate_to_account_owner_missing");
			return false;
		}
		const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
		if (!router || typeof router.transitionTo !== "function") {
			bridgeLog$1.warn("navigate_to_account_router_missing");
			return false;
		}
		try {
			router.transitionTo("accounts.select", accountId);
			return true;
		} catch {
			const prefix = (router.currentRouteName || "").split(".")[0] || "collab";
			try {
				router.transitionTo(`${prefix}.accounts.select`, accountId);
				return true;
			} catch {
				const budgetId = extractBudgetVersionFromPage();
				if (budgetId) try {
					router.transitionTo(`/${budgetId}/accounts/${accountId}`);
					return true;
				} catch (e3) {
					bridgeLog$1.warn("navigate_to_account_url_failed", { reason: getErrorMessage(e3) });
				}
			}
		}
	} catch (e) {
		bridgeLog$1.warn("navigate_to_account_failed", { reason: getErrorMessage(e) });
	}
	return false;
}
function navigateToAllAccounts() {
	try {
		const owner = getEmberOwner();
		if (!owner) return false;
		const router = owner.lookup("service:router") || owner.lookup("service:ynab-router") || owner.lookup("router:main");
		if (!router || typeof router.transitionTo !== "function") return false;
		const budgetId = extractBudgetVersionFromPage();
		if (budgetId) try {
			router.transitionTo(`/${budgetId}/accounts`);
			return true;
		} catch {}
		const prefix = (router.currentRouteName || "").split(".")[0] || "collab";
		const routeCandidates = [
			`${prefix}.accounts.index`,
			`${prefix}.accounts`,
			"accounts.index",
			"accounts"
		];
		for (const routeName of routeCandidates) try {
			if (budgetId && routeName.startsWith(prefix)) router.transitionTo(routeName, budgetId);
			else router.transitionTo(routeName);
			return true;
		} catch {}
	} catch (e) {
		bridgeLog$1.warn("navigate_to_all_accounts_failed", { reason: getErrorMessage(e) });
	}
	return false;
}
//#endregion
//#region src/extension/page_script.ts
var bridgeLog = createBridgeLogger("page");
bridgeLog.debug("page_script_injected");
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
var pendingUndoMovementIds = /* @__PURE__ */ new Set();
var pendingUndoMcbIds = /* @__PURE__ */ new Set();
var pendingUndoStepDeltas = [];
var PENDING_UNDO_TTL_MS = 3e4;
var pendingUndoExpiresAt = 0;
function clearPendingUndoTracking() {
	pendingUndoMovementIds.clear();
	pendingUndoMcbIds.clear();
	pendingUndoStepDeltas.length = 0;
	pendingUndoExpiresAt = 0;
}
function pruneExpiredPendingUndoTracking(now = Date.now()) {
	if (pendingUndoExpiresAt > 0 && now > pendingUndoExpiresAt) clearPendingUndoTracking();
}
var bridgePayloadSeq = 0;
var nativeBackfillInFlight = false;
var nativeBackfillCompletedBudget = "";
var nativeBootstrapSeenAt = 0;
var socBackfillReconciledBudget = "";
var socReconciledTxsBudget = "";
var socReconciledTxCount = 0;
var lastSocServerKnowledge = 0;
var lastEmptyUserIdPosted = "";
var lastPostedScheduledFingerprint = "";
var pendingSwitchFetchBudget = "";
var watchdogTimers = [];
var chunkDispatchTimers = [];
var lastLocalAck = null;
var clientBackfillWatermark = null;
function clearWatchdogTimers() {
	while (watchdogTimers.length > 0) {
		const id = watchdogTimers.pop();
		if (id !== void 0) clearTimeout(id);
	}
}
function clearChunkDispatchTimers() {
	while (chunkDispatchTimers.length > 0) {
		const id = chunkDispatchTimers.pop();
		if (id !== void 0) clearTimeout(id);
	}
}
function postBudgetDataResponse(payload) {
	bridgePostMessage({
		namespace: NAMESPACE,
		type: "BUDGET_DATA_RESPONSE",
		payload: {
			...payload,
			bridgeSeq: ++bridgePayloadSeq
		}
	});
}
function computeScheduledFingerprint(schedTxs, schedSubTxs) {
	let hash = 2166136261;
	const mix = (str) => {
		for (let i = 0; i < str.length; i++) {
			hash ^= str.charCodeAt(i);
			hash = Math.imul(hash, 16777619);
		}
	};
	for (const st of schedTxs) {
		if (!st) continue;
		mix(`${st.id || st.entityId || ""}|${st.date_next || st.date || ""}|${st.amount ?? 0}|${st.is_tombstone ? "1" : "0"};`);
	}
	for (const sub of schedSubTxs) {
		if (!sub) continue;
		mix(`${sub.id || sub.entityId || ""}|${sub.amount ?? 0}|${sub.entities_subcategory_id || sub.category_id || ""}|${sub.is_tombstone ? "1" : "0"};`);
	}
	return `${schedTxs.length}:${schedSubTxs.length}:${(hash >>> 0).toString(36)}`;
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
function isSameOriginApiUrl(rawUrl) {
	if (!rawUrl || typeof rawUrl !== "string") return false;
	try {
		const resolved = new URL(rawUrl, window.location.origin);
		return resolved.origin === window.location.origin && resolved.pathname.startsWith("/api/");
	} catch {
		return false;
	}
}
function hasValidAuthHeaders(headers) {
	return Boolean(headers["x-session-token"] || headers["authorization"]);
}
function captureAuthHeaders(headers, isCatalog) {
	if (!hasValidAuthHeaders(headers)) return false;
	const wasCaptured = hasCapturedAuthHeaders;
	const sessionRotated = Boolean(headers["x-session-token"]) && headers["x-session-token"] !== capturedHeaders["x-session-token"] || Boolean(headers["authorization"]) && headers["authorization"] !== capturedHeaders["authorization"];
	if (!hasCapturedAuthHeaders || isCatalog || sessionRotated) {
		capturedHeaders = {
			...capturedHeaders,
			...headers,
			"content-type": "application/x-www-form-urlencoded; charset=UTF-8",
			accept: "application/json, text/javascript, */*; q=0.01"
		};
		for (const key of Object.keys(capturedHeaders)) if (key.startsWith("x-castle-")) delete capturedHeaders[key];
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
	let isSameOriginApiRequest = false;
	let isCatalogRequest = false;
	let requestBody = "";
	let isBackfillRequest = false;
	let reqStart = 0;
	let reqParseMs = 0;
	let reqSyncType = "delta";
	const originalOpen = xhr.open.bind(xhr);
	xhr.open = function(method, url, ...rest) {
		const normalizedUrl = url instanceof URL ? url.href : typeof url === "string" ? url : String(url ?? "");
		requestUrl = normalizedUrl;
		isSameOriginApiRequest = isSameOriginApiUrl(normalizedUrl);
		isCatalogRequest = isSameOriginApiRequest && normalizedUrl.includes("/api/v1/catalog");
		return originalOpen(method, url, ...rest);
	};
	const originalSetRequestHeader = xhr.setRequestHeader.bind(xhr);
	xhr.setRequestHeader = function(name, value) {
		if (isSameOriginApiRequest) {
			const lower = name.toLowerCase();
			if ((lower.includes("x-session") || lower.includes("x-ynab") || lower.includes("x-requested") || lower.startsWith("x-csrf") || lower === "authorization") && !lower.startsWith("x-castle-")) pendingHeaders[lower] = value;
		}
		return originalSetRequestHeader(name, value);
	};
	const originalSend = xhr.send.bind(xhr);
	xhr.send = function(body) {
		if (isCatalogRequest) {
			const bodyStr = body && typeof body === "string" ? body : "";
			if (requestUrl.includes("syncCatalogData") || bodyStr.includes("syncCatalogData")) isCatalogRequest = false;
		}
		if (isCatalogRequest) {
			reqStart = performance.now();
			bridgeLog.debug("xhr_send_intercepted", {
				url: requestUrl,
				bodyType: typeof body,
				bodyLength: body ? typeof body === "string" ? body.length : "unknown" : 0
			});
		}
		if (body && typeof body === "string" && isCatalogRequest) {
			requestBody = body;
			const reqParseStart = performance.now();
			try {
				let reqData = null;
				const trimmed = body.trim();
				if (trimmed.startsWith("{")) {
					reqData = JSON.parse(trimmed);
					bridgeLog.debug("xhr_parsed_json_body", Object.keys(reqData));
				} else {
					const reqDataStr = new URLSearchParams(body).get("request_data");
					if (reqDataStr) {
						reqData = JSON.parse(reqDataStr);
						bridgeLog.debug("xhr_parsed_form_body", Object.keys(reqData));
					}
				}
				if (reqData) {
					if (typeof reqData.sync_type === "string" && reqData.sync_type) reqSyncType = reqData.sync_type;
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
						nativeBootstrapSeenAt = Date.now();
						pendingBackfill = false;
						if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
						capturedBudgetId = extractBudgetVersionFromPage();
					} else if (reqData.sync_type === "backfill") {
						isBackfillRequest = true;
						nativeBackfillInFlight = true;
					}
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === "number") {
						capturedSchemaVersion = reqData.schema_version;
						validateSchemaVersion(reqData.schema_version);
					}
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				bridgeLog.warn("xhr_parse_request_body_failed", { reason: getErrorMessage(e) });
			}
			reqParseMs = Math.round((performance.now() - reqParseStart) * 10) / 10;
		}
		if (isBackfillRequest) {
			const clearBackfillInFlight = () => {
				nativeBackfillInFlight = false;
			};
			xhr.addEventListener("error", clearBackfillInFlight);
			xhr.addEventListener("abort", clearBackfillInFlight);
		}
		if (isSameOriginApiRequest && hasValidAuthHeaders(pendingHeaders)) captureAuthHeaders(pendingHeaders, isCatalogRequest);
		xhr.addEventListener("load", function() {
			if (isSameOriginApiRequest && !hasCapturedAuthHeaders && hasValidAuthHeaders(pendingHeaders)) captureAuthHeaders(pendingHeaders, isCatalogRequest);
			if (isCatalogRequest) try {
				const networkMs = reqStart > 0 ? performance.now() - reqStart : 0;
				const respKb = Math.round((xhr.responseText?.length || 0) / 1024 * 10) / 10;
				if (isBackfillRequest || requestBody && requestBody.includes("backfill")) {
					nativeBackfillInFlight = false;
					nativeBackfillCompletedBudget = capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
					bridgeLog.debug("xhr_backfill_completed", { bytes: xhr.responseText ? xhr.responseText.length : 0 });
					bridgeLog.metric("bridge.xhr_catalog_ms", networkMs, {
						transport: "xhr",
						syncType: "backfill",
						reqParseMs,
						parseMs: 0,
						respKb
					});
					scheduleSocReconciliation(100, "backfill_xhr_completion");
					return;
				}
				const isInitialUserData = requestUrl.includes("operation_name=getInitialUserData") || requestBody && requestBody.includes("getInitialUserData");
				const metricSyncType = isInitialUserData ? "initial_user_data" : reqSyncType;
				const rawResponseText = xhr.responseText || "";
				const processXhrPayload = () => {
					try {
						const parseStart = performance.now();
						const data = JSON.parse(rawResponseText);
						const parseMs = performance.now() - parseStart;
						bridgeLog.metric("bridge.xhr_catalog_ms", networkMs, {
							transport: "xhr",
							syncType: metricSyncType,
							reqParseMs,
							parseMs: Math.round(parseMs * 10) / 10,
							respKb
						});
						if (parseMs >= 5) bridgeLog.metric("bridge.xhr_parse_ms", parseMs, {
							transport: "xhr",
							syncType: metricSyncType,
							respKb
						});
						if (data && data.changed_entities) cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
						if (isInitialUserData) bridgePostMessage({
							namespace: NAMESPACE,
							type: "INITIAL_USER_DATA",
							payload: data
						});
						else forwardCatalogResponse(data, requestBody);
					} catch {}
				};
				if (!isInitialUserData && rawResponseText.length > 65536) setTimeout(processXhrPayload, 0);
				else {
					const parseStart = performance.now();
					const data = JSON.parse(rawResponseText);
					const parseMs = performance.now() - parseStart;
					bridgeLog.metric("bridge.xhr_catalog_ms", networkMs, {
						transport: "xhr",
						syncType: metricSyncType,
						reqParseMs,
						parseMs: Math.round(parseMs * 10) / 10,
						respKb
					});
					if (parseMs >= 5) bridgeLog.metric("bridge.xhr_parse_ms", parseMs, {
						transport: "xhr",
						syncType: metricSyncType,
						respKb
					});
					if (data && data.changed_entities) cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
					if (isInitialUserData) bridgePostMessage({
						namespace: NAMESPACE,
						type: "INITIAL_USER_DATA",
						payload: data
					});
					else setTimeout(() => {
						forwardCatalogResponse(data, requestBody);
					}, 0);
				}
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
	const isSameOriginApi = isSameOriginApiUrl(url);
	const isCatalog = isSameOriginApi && url.includes("/api/v1/catalog");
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
	if (!isExtensionRequest && isSameOriginApi) {
		const processHeader = (name, value) => {
			const lower = name.toLowerCase();
			if ((lower.includes("x-session") || lower.includes("x-ynab") || lower.includes("x-requested") || lower.startsWith("x-csrf") || lower === "authorization") && !lower.startsWith("x-castle-")) headersToCapture[lower] = value;
		};
		if (input instanceof Request && input.headers) input.headers.forEach((value, name) => processHeader(name, value));
		if (init && init.headers) {
			if (init.headers instanceof Headers) init.headers.forEach((value, name) => processHeader(name, value));
			else if (Array.isArray(init.headers)) for (const [name, value] of init.headers) processHeader(name, value);
			else if (typeof init.headers === "object") for (const [name, value] of Object.entries(init.headers)) processHeader(name, value);
		}
	}
	const reqStart = performance.now();
	let reqParseMs = 0;
	let reqSyncType = "delta";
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
		if (isBudgetData && requestBody) {
			const reqParseStart = performance.now();
			try {
				let reqData = null;
				const trimmed = requestBody.trim();
				if (trimmed.startsWith("{")) reqData = JSON.parse(trimmed);
				else {
					const reqDataStr = new URLSearchParams(requestBody).get("request_data");
					if (reqDataStr) reqData = JSON.parse(reqDataStr);
				}
				if (reqData) {
					if (typeof reqData.sync_type === "string" && reqData.sync_type) reqSyncType = reqData.sync_type;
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
						nativeBootstrapSeenAt = Date.now();
						pendingBackfill = false;
						if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
						capturedBudgetId = extractBudgetVersionFromPage();
					} else if (reqData.sync_type === "backfill") {
						isBackfillRequest = true;
						nativeBackfillInFlight = true;
					} else if (reqData.changed_entities) bridgeLog.debug("fetch_outgoing_changed_entities", Object.keys(reqData.changed_entities));
					if (reqData.budget_version_id) capturedBudgetVersionId = reqData.budget_version_id;
					if (typeof reqData.schema_version === "number") {
						capturedSchemaVersion = reqData.schema_version;
						validateSchemaVersion(reqData.schema_version);
					}
					capturedBudgetId = extractBudgetVersionFromPage();
				}
			} catch (e) {
				bridgeLog.warn("fetch_parse_request_body_failed", { reason: getErrorMessage(e) });
			}
			reqParseMs = Math.round((performance.now() - reqParseStart) * 10) / 10;
		}
	}
	if (!isExtensionRequest && isSameOriginApi && hasValidAuthHeaders(headersToCapture)) captureAuthHeaders(headersToCapture, isCatalog);
	let response;
	try {
		response = await OriginalFetch(fetchInput, fetchInit);
	} finally {
		if (isBackfillRequest) nativeBackfillInFlight = false;
	}
	if (isBudgetData && !isExtensionRequest && response.ok) try {
		const networkMs = performance.now() - reqStart;
		const contentLenHeader = Number(response.headers.get("content-length") || "0");
		const respKb = Number.isFinite(contentLenHeader) && contentLenHeader > 0 ? Math.round(contentLenHeader / 1024 * 10) / 10 : 0;
		if (isBackfillRequest || requestBody && requestBody.includes("backfill")) {
			nativeBackfillInFlight = false;
			nativeBackfillCompletedBudget = capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
			bridgeLog.debug("fetch_backfill_completed");
			bridgeLog.metric("bridge.xhr_catalog_ms", networkMs, {
				transport: "fetch",
				syncType: "backfill",
				reqParseMs,
				parseMs: 0,
				respKb
			});
			scheduleSocReconciliation(100, "backfill_fetch_completion");
			return response;
		}
		const isInitialUserData = url.includes("operation_name=getInitialUserData") || requestBody && requestBody.includes("getInitialUserData");
		const metricSyncType = isInitialUserData ? "initial_user_data" : reqSyncType;
		const parseStart = performance.now();
		response.clone().json().then((data) => {
			const parseMs = performance.now() - parseStart;
			bridgeLog.metric("bridge.xhr_catalog_ms", networkMs, {
				transport: "fetch",
				syncType: metricSyncType,
				reqParseMs,
				parseMs: Math.round(parseMs * 10) / 10,
				respKb
			});
			if (parseMs >= 5) bridgeLog.metric("bridge.xhr_parse_ms", parseMs, {
				transport: "fetch",
				syncType: metricSyncType,
				respKb
			});
			if (data && data.changed_entities) cacheBudgetedValues(data.changed_entities.be_monthly_subcategory_budgets);
			if (isInitialUserData) bridgePostMessage({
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
		if (movementsList.length > 0) {
			const sample = serializedMovements[0];
			bridgeLog.debug("recent_moves_sample", {
				movementCount: serializedMovements.length,
				groupCount: serializedGroups.length,
				hasId: Boolean(sample?.id || sample?.entityId),
				hasAmount: typeof sample?.amount === "number",
				hasFromMcb: Boolean(sample?.fromMonthlySubcategoryBudgetId),
				hasToMcb: Boolean(sample?.toMonthlySubcategoryBudgetId)
			});
		}
		bridgeLog.debug("recent_moves_member_summary", {
			memberCount: Object.keys(memberMap).length,
			hasActiveUser: Boolean(activeUserId)
		});
		return {
			movements: serializedMovements,
			groups: serializedGroups,
			members: memberMap,
			activeUserId
		};
	} catch (e) {
		const msg = getErrorMessage(e);
		bridgeLog.warn("recent_moves_error", { reason: msg });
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
		bridgeLog.warn("fetch_monthly_budgets_ember_failed", { reason: getErrorMessage(e) });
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
		bridgeLog.warn("parse_request_body_sync_type_failed", { reason: getErrorMessage(e) });
	}
	const currentActiveBudgetBeforeIngest = extractBudgetVersionFromPage() || capturedBudgetVersionId;
	if ((source === "extension_fetch" || syncType === "backfill") && reqBudgetVersionId && currentActiveBudgetBeforeIngest && reqBudgetVersionId !== currentActiveBudgetBeforeIngest) {
		bridgeLog.debug("discard_cross_budget_response", {
			source,
			syncType
		});
		return;
	}
	const responseData = data?.data || data;
	if (!responseData) {
		bridgeLog.warn("forward_catalog_missing_response_data", {
			source,
			syncType
		});
		return;
	}
	const entities = responseData.changed_entities || {};
	if (syncType === "bootstrap" || syncType === "backfill" || source === "ember_memory_ingest") validateCatalogSchema(entities, source);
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
	const hasDirectSchedChange = scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0;
	let isFullScheduledSnapshot = false;
	if (hasDirectSchedChange || transactions.length > 0 || subtransactions.length > 0) {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const mergedSchedTxs = mergeEntityArrays(scheduledTransactions, liveSched.scheduledTransactions);
			const mergedSchedSubtxs = mergeEntityArrays(scheduledSubtransactions, liveSched.scheduledSubtransactions);
			const schedFp = computeScheduledFingerprint(mergedSchedTxs, mergedSchedSubtxs);
			if (hasDirectSchedChange || schedFp !== lastPostedScheduledFingerprint) {
				scheduledTransactions = mergedSchedTxs;
				scheduledSubtransactions = mergedSchedSubtxs;
				isFullScheduledSnapshot = true;
				lastPostedScheduledFingerprint = schedFp;
			}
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
	const activeBudgetVersion = capturedBudgetVersionId || extractBudgetVersionFromPage();
	const activeBudgetId = capturedBudgetId || activeBudgetVersion;
	if (source === "xhr_intercept" && syncType === "delta" && lastLocalAck && hasSvelteListenerConnected && activeBudgetVersion === lastLocalAck.budgetId && Date.now() - lastLocalAck.timestamp < 5e3 && typeof deviceKnowledge === "number" && deviceKnowledge === lastLocalAck.deviceKnowledge && transactions.length === 0 && subtransactions.length === 0 && scheduledTransactions.length === 0 && scheduledSubtransactions.length === 0 && payees.length === 0 && accounts.length === 0) {
		const rawMonthlyBudgets = entities.be_monthly_budgets || [];
		if ((() => {
			if (!lastLocalAck) return false;
			for (const grp of masterCategories) if (!lastLocalAck.groupIds.has(grp?.id || grp?.entity_id || grp?.entityId)) return false;
			for (const sub of subcategories) if (!lastLocalAck.catIds.has(sub?.id || sub?.entity_id || sub?.entityId)) return false;
			for (const mcb of mcbs) {
				const id = mcb?.id || mcb?.entity_id || mcb?.entityId;
				const expectedBudgeted = id ? lastLocalAck.mcbBudgeted.get(id) : void 0;
				if (expectedBudgeted === void 0 || mcb?.budgeted !== expectedBudgeted) return false;
			}
			if (mcbcs.length > 0) return false;
			for (const mbcal of mbcals) {
				const parts = String(mbcal?.id || mbcal?.entity_id || mbcal?.entityId || "").split("/");
				const mPrefix = parts.length >= 2 ? parts[1] : "";
				const expectedRta = mPrefix ? lastLocalAck.monthRta.get(mPrefix) : void 0;
				if (expectedRta === void 0 || mbcal?.available_to_budget === void 0 || mbcal.available_to_budget !== expectedRta) return false;
			}
			for (const mb of rawMonthlyBudgets) {
				const parts = String(mb?.id || mb?.entity_id || mb?.entityId || "").split("/");
				const mPrefix = parts.length >= 2 ? parts[1] : "";
				const val = mb?.to_be_budgeted !== void 0 ? mb.to_be_budgeted : mb?.toBeBudgeted;
				const expectedRta = mPrefix ? lastLocalAck.monthRta.get(mPrefix) : void 0;
				if (expectedRta === void 0 || val === void 0 || val !== expectedRta) return false;
			}
			return true;
		})()) {
			bridgePostMessage({
				namespace: NAMESPACE,
				type: "CONFIRM_LOCAL_SYNC",
				payload: {
					budgetId: activeBudgetVersion,
					deviceKnowledge,
					keys: Array.from(lastLocalAck.mcbBudgeted.keys())
				}
			});
			lastLocalAck = null;
			return;
		}
	}
	if (!(masterCategories.length > 0 || subcategories.length > 0 || mcbs.length > 0 || mcbcs.length > 0 || mbcals.length > 0 || transactions.length > 0 || subtransactions.length > 0 || scheduledTransactions.length > 0 || scheduledSubtransactions.length > 0)) {
		if (Object.keys(entities).some((k) => k.startsWith("be_"))) {}
		if (Array.isArray(entities.be_transactions) && entities.be_transactions.length > 0 || Array.isArray(entities.be_accounts) && entities.be_accounts.length > 0 || Array.isArray(entities.be_account_calculations) && entities.be_account_calculations.length > 0 || Array.isArray(entities.be_reconciliations) && entities.be_reconciliations.length > 0) scheduleReconcileSummaryBroadcast("catalog_non_budget_delta");
		if (capturedActiveUserId && (syncType !== "delta" || capturedActiveUserId !== lastEmptyUserIdPosted)) {
			lastEmptyUserIdPosted = capturedActiveUserId;
			postBudgetDataResponse({
				budgetVersionId: activeBudgetVersion,
				budgetId: activeBudgetId,
				activeUserId: capturedActiveUserId,
				serverKnowledge,
				deviceKnowledge,
				syncType,
				source,
				scheduledTransactions: [],
				scheduledSubtransactions: []
			});
		}
		return;
	}
	let monthlyBudgets = entities.be_monthly_budgets || [];
	if (!monthlyBudgets || monthlyBudgets.length === 0) if (syncType === "delta") if (!(mcbs.length > 0 || mcbcs.length > 0 || mbcals.length > 0 || transactions.length > 0 || subtransactions.length > 0)) monthlyBudgets = [];
	else {
		const now = /* @__PURE__ */ new Date();
		const prevCurrentDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
		let minDeltaMonth = `${prevCurrentDate.getFullYear()}-${String(prevCurrentDate.getMonth() + 1).padStart(2, "0")}-01`;
		const considerMonthPrefix = (prefix) => {
			if (!prefix || prefix.length < 7) return;
			const normalized = `${prefix.slice(0, 7)}-01`;
			if (/^\d{4}-\d{2}-01$/.test(normalized) && normalized < minDeltaMonth) minDeltaMonth = normalized;
		};
		for (const item of mcbs) considerMonthPrefix(extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId));
		for (const item of mcbcs) considerMonthPrefix(extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId));
		for (const item of mbcals) considerMonthPrefix(extractMcbMonthPrefixFromId(item?.id || item?.entity_id || item?.entityId));
		for (const tx of transactions) if (typeof tx?.date === "string" && tx.date.length >= 7) considerMonthPrefix(tx.date.slice(0, 7));
		if (subtransactions.length > 0 && transactions.length === 0) considerMonthPrefix(getActive24mCutoffMonthPrefix(now));
		monthlyBudgets = getMonthlyBudgetsFromEmber().filter((m) => !m?.month || m.month >= minDeltaMonth);
	}
	else monthlyBudgets = getMonthlyBudgetsFromEmber();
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
	bridgeLog.debug("forward_catalog_response", {
		syncType,
		source,
		masterCategories: masterCategories.length,
		subcategories: subcategories.length,
		mcbs: mcbs.length,
		mcbcs: mcbcs.length,
		transactions: transactions.length,
		subtransactions: subtransactions.length,
		serverKnowledge
	});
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
		budgetVersionId: activeBudgetVersion,
		budgetId: activeBudgetId,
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
	else if (source === "extension_fetch" || syncType === "backfill") dispatchSocPayload(payload, syncType === "backfill");
	else postBudgetDataResponse(payload);
	if (syncType !== "delta" || transactions.length > 0 || accounts.length > 0 || Array.isArray(entities.be_account_calculations) && entities.be_account_calculations.length > 0 || Array.isArray(entities.be_reconciliations) && entities.be_reconciliations.length > 0) scheduleReconcileSummaryBroadcast(`catalog_${syncType}`);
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
				let snake;
				if (e && typeof e.toServerObject === "function") snake = normalizeServerObjectDates({ ...e.toServerObject() });
				else if (e && typeof e.toDatabaseObject === "function") snake = convertObjectKeysToSnakeCase({ ...e.toDatabaseObject() });
				else if (e && typeof e === "object") snake = convertObjectKeysToSnakeCase({ ...e });
				else snake = convertObjectKeysToSnakeCase(e);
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
				let snake;
				if (st && typeof st.toServerObject === "function") snake = normalizeServerObjectDates({ ...st.toServerObject() });
				else if (st && typeof st.toDatabaseObject === "function") snake = convertObjectKeysToSnakeCase({ ...st.toDatabaseObject() });
				else if (st && typeof st === "object") snake = convertObjectKeysToSnakeCase({ ...st });
				else snake = convertObjectKeysToSnakeCase(st);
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
	const scrapeStart = performance.now();
	try {
		const mcbColl = getCollectionByName(em, "monthlySubCategoryBudgetsCollection");
		const mcbcColl = getCollectionByName(em, "monthlySubCategoryBudgetCalculationsCollection");
		const masterCategories = serializeEntities(em.getAllMasterCategories?.() || []);
		const subcategories = serializeEntities(em.getAllSubCategories?.() || []);
		const budgets = serializeEntities(getEntitiesFromCollection(mcbColl));
		if (masterCategories.length === 0 || subcategories.length === 0 || budgets.length === 0) {
			bridgeLog.warn("ember_scrape_incomplete", {
				masterCategories: masterCategories.length,
				subcategories: subcategories.length,
				budgets: budgets.length
			});
			return null;
		}
		const result = {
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
		};
		const snakeCaseResult = convertObjectKeysToSnakeCase(result);
		bridgeLog.metric("bridge.ember_scrape_ms", performance.now() - scrapeStart, {
			includeTxs: includeTransactions,
			mcbs: budgets.length,
			txs: result.be_transactions.length,
			cats: subcategories.length
		});
		return {
			changed_entities: snakeCaseResult,
			server_knowledge: -1
		};
	} catch (e) {
		bridgeLog.warn("ember_scrape_failed", { reason: getErrorMessage(e) });
		return null;
	}
}
var socReconcileTimer = null;
var socRetryCount = 0;
var lastSocReconciledBudget = "";
var lastSocReconciledFingerprint = "";
var lastSocReconciledTimestamp = 0;
function scheduleSocReconciliation(delay = 100, reason = "backfill_xhr_completion") {
	if (socReconcileTimer) clearTimeout(socReconcileTimer);
	socReconcileTimer = setTimeout(() => {
		triggerSocReconciliation(reason);
	}, delay);
}
function getActiveCutoffMonthPrefix(now = /* @__PURE__ */ new Date()) {
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 12, 1);
	return `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, "0")}`;
}
function getActive24mCutoffMonthPrefix(now = /* @__PURE__ */ new Date()) {
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 24, 1);
	return `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, "0")}`;
}
function hasNewerNumericKnowledge(item, minKnowledge) {
	if (!minKnowledge || minKnowledge <= 0 || !item || typeof item !== "object") return false;
	const candidates = [
		item.server_knowledge,
		item.serverKnowledge,
		item.knowledge,
		item.entity_version,
		item.entityVersion,
		getPropertyValue(item, "serverKnowledge"),
		getPropertyValue(item, "knowledge"),
		getPropertyValue(item, "entityVersion")
	];
	for (const c of candidates) if (typeof c === "number" && Number.isFinite(c) && c > minKnowledge) return true;
	return false;
}
function normalizeSocEntityDate(d) {
	if (!d) return "";
	if (typeof d === "string") return d;
	if (typeof d === "object") {
		const dateObj = d;
		if (typeof dateObj.toISOString === "function") try {
			const iso = dateObj.toISOString();
			if (typeof iso === "string" && iso) return iso;
		} catch {}
		if (typeof dateObj.toUTCMidnightISOString === "function") try {
			const iso = dateObj.toUTCMidnightISOString();
			if (typeof iso === "string" && iso) return iso;
		} catch {}
		if (typeof dateObj.format === "function") try {
			const formatted = dateObj.format("YYYY-MM-DD");
			if (typeof formatted === "string" && formatted) return formatted;
		} catch {}
	}
	const str = String(d ?? "");
	return str === "[object Object]" ? "" : str;
}
function shouldIncludeSocTxEntity(dictKey, val, txCutoffDate, minEntityKnowledge, includedTxIds) {
	if (!val || typeof val !== "object") return false;
	if (!txCutoffDate) return true;
	const txDate = normalizeSocEntityDate(val.date !== void 0 ? val.date : getPropertyValue(val, "date"));
	const isTomb = val.is_tombstone === true || val.isTombstone === true || getPropertyValue(val, "isTombstone") === true;
	const keep = !txDate || txDate >= txCutoffDate || isTomb || hasNewerNumericKnowledge(val, minEntityKnowledge);
	if (keep && includedTxIds) {
		const id = val.id || val.entity_id || val.entityId || getPropertyValue(val, "entityId") || dictKey;
		if (typeof id === "string" && id) includedTxIds.add(id);
	}
	return keep;
}
function shouldIncludeSocSubTxEntity(val, minEntityKnowledge, includedTxIds) {
	if (!val || typeof val !== "object") return false;
	if (!includedTxIds) return true;
	const parentId = val.entities_transaction_id || val.entitiesTransactionId || val.transaction_id || val.transactionId || getPropertyValue(val, "entitiesTransactionId") || getPropertyValue(val, "transactionId") || "";
	const isTomb = val.is_tombstone === true || val.isTombstone === true || getPropertyValue(val, "isTombstone") === true;
	return typeof parentId === "string" && includedTxIds.has(parentId) || isTomb || hasNewerNumericKnowledge(val, minEntityKnowledge);
}
function extractMcbMonthPrefixFromId(rawId) {
	if (typeof rawId !== "string" || !rawId) return "";
	const firstSlash = rawId.indexOf("/");
	if (firstSlash === -1) return "";
	const prefix = rawId.slice(firstSlash + 1, firstSlash + 8);
	return prefix.length === 7 ? prefix : "";
}
function scrapeServerObjectCollections(em, optionsOrIncludeTxs = true) {
	try {
		const opts = typeof optionsOrIncludeTxs === "boolean" ? { includeTransactions: optionsOrIncludeTxs } : optionsOrIncludeTxs;
		const onlyTransactions = Boolean(opts.onlyTransactions);
		const includeTransactions = onlyTransactions || (opts.includeTransactions ?? true);
		const mcbCutoffMonth = Boolean(opts.skipHistoricalMcbs) ? opts.activeCutoffMonth || getActiveCutoffMonthPrefix() : "";
		const txCutoffDate = opts.txCutoffDate || "";
		const minEntityKnowledge = opts.minEntityKnowledge ?? 0;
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
		const isHistoricalMcbId = (rawId, minCutoff) => {
			if (!minCutoff) return false;
			const prefix = extractMcbMonthPrefixFromId(rawId);
			return prefix.length === 7 && prefix < minCutoff;
		};
		const mergeSocAndLiveCollection = (coll, convertSnake = true, minCutoff = "", shouldIncludeSocItem) => {
			const socSource = coll?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			let mergedDict;
			if (!minCutoff && !shouldIncludeSocItem) mergedDict = { ...socSource };
			else {
				mergedDict = {};
				for (const [dictKey, val] of Object.entries(socSource)) {
					if (shouldIncludeSocItem) {
						if (!shouldIncludeSocItem(dictKey, val)) continue;
					} else if (isHistoricalMcbId(dictKey || val?.id || val?.entity_id || val?.entityId, minCutoff) && !hasNewerNumericKnowledge(val, minEntityKnowledge)) continue;
					mergedDict[dictKey] = val;
				}
			}
			const liveDict = coll?.collectionByEntityId?.dictionaryObj || {};
			let rawLive;
			if (shouldIncludeSocItem) {
				rawLive = [];
				for (const [liveKey, item] of Object.entries(liveDict)) if (shouldIncludeSocItem(liveKey, item)) rawLive.push(item);
			} else if (minCutoff) rawLive = Object.values(liveDict).filter((item) => {
				return !isHistoricalMcbId(item?.entityId || item?.id || item?.entity_id, minCutoff) || hasNewerNumericKnowledge(item, minEntityKnowledge);
			});
			else rawLive = Object.values(liveDict);
			const liveItems = convertSnake ? convertObjectKeysToSnakeCase(serializeEntities(rawLive)) : rawLive.map((item) => item?.toServerObject ? item.toServerObject() : item);
			for (const item of liveItems) {
				const key = item?.id || item?.entity_id || item?.entityId;
				if (key && typeof item === "object") {
					if (shouldIncludeSocItem) {
						if (!shouldIncludeSocItem(key, item)) continue;
					} else if (minCutoff && isHistoricalMcbId(key, minCutoff) && !hasNewerNumericKnowledge(item, minEntityKnowledge)) continue;
					mergedDict[key] = mergeDefinedFields(mergedDict[key], item);
				}
			}
			return Object.values(mergedDict);
		};
		const mcbs = onlyTransactions ? [] : mergeSocAndLiveCollection(mcbColl, true, mcbCutoffMonth);
		const mcbcs = onlyTransactions ? [] : mergeSocAndLiveCollection(mcbcColl, true, mcbCutoffMonth);
		if (mcbs.length > 0) cacheBudgetedValues(mcbs);
		const monthlyBudgets = onlyTransactions ? [] : mergeSocAndLiveCollection(mbColl, true);
		const monthlyBudgetCalculations = onlyTransactions ? [] : mergeSocAndLiveCollection(mbcColl, true);
		const masterCategories = onlyTransactions ? [] : mergeSocAndLiveCollection(groupColl, true);
		const subcategories = onlyTransactions ? [] : mergeSocAndLiveCollection(catColl, true);
		const includedTxIds = txCutoffDate ? /* @__PURE__ */ new Set() : null;
		const transactions = includeTransactions ? mergeSocAndLiveCollection(txColl, false, "", txCutoffDate ? (dictKey, val) => shouldIncludeSocTxEntity(dictKey, val, txCutoffDate, minEntityKnowledge, includedTxIds) : void 0) : [];
		if (includedTxIds) for (const t of transactions) {
			const id = t?.id || t?.entity_id || t?.entityId;
			if (typeof id === "string" && id) includedTxIds.add(id);
		}
		const subtransactions = includeTransactions ? mergeSocAndLiveCollection(subTxColl, false, "", includedTxIds ? (_dictKey, val) => shouldIncludeSocSubTxEntity(val, minEntityKnowledge, includedTxIds) : void 0) : [];
		const payees = onlyTransactions ? [] : mergeSocAndLiveCollection(payeeColl, false);
		const accounts = onlyTransactions ? [] : mergeSocAndLiveCollection(accColl, false);
		const liveSched = onlyTransactions ? null : getScheduledEntitiesFromEmber(em);
		const scheduledTransactions = onlyTransactions ? [] : liveSched?.scheduledTransactions || convertObjectKeysToSnakeCase(serializeEntities(Object.values(schedTxColl?.collectionByEntityId?.dictionaryObj || {})));
		const scheduledSubtransactions = onlyTransactions ? [] : liveSched?.scheduledSubtransactions || convertObjectKeysToSnakeCase(serializeEntities(Object.values(schedSubTxColl?.collectionByEntityId?.dictionaryObj || {})));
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
		bridgeLog.warn("soc_scrape_failed", { reason: getErrorMessage(e) });
		return null;
	}
}
function dispatchSocPayload(payload, isBackfillSnapshot, skipHistoricalMcbs = false, options = {}) {
	const postStart = performance.now();
	const hasTrailingBackfillBatch = Boolean(options.hasTrailingBackfillBatch);
	const onDrained = options.onDrained;
	const mcbs = Array.isArray(payload.mcbs) ? payload.mcbs : [];
	const mcbcs = Array.isArray(payload.mcbcs) ? payload.mcbcs : [];
	const transactions = Array.isArray(payload.transactions) ? payload.transactions : [];
	const subtransactions = Array.isArray(payload.subtransactions) ? payload.subtransactions : [];
	const CHUNK_THRESHOLD = 2500;
	const CHUNK_SIZE = 3e3;
	const needsChunking = skipHistoricalMcbs || mcbs.length > CHUNK_THRESHOLD || transactions.length > CHUNK_THRESHOLD;
	const nonBackfillSyncType = payload.source === "ember_soc_reconcile" ? "soc_reconcile" : payload.syncType && payload.syncType !== "backfill" ? payload.syncType : "delta";
	if (!needsChunking) {
		const singlePayload = { ...payload };
		if (hasTrailingBackfillBatch) delete singlePayload.backfillWatermarkMeta;
		postBudgetDataResponse({
			...singlePayload,
			syncType: isBackfillSnapshot ? "backfill" : nonBackfillSyncType,
			...isBackfillSnapshot && hasTrailingBackfillBatch ? { isBackfillChunk: true } : {}
		});
		onDrained?.();
		return Math.round((performance.now() - postStart) * 10) / 10;
	}
	const now = /* @__PURE__ */ new Date();
	const minActiveDate = new Date(now.getFullYear(), now.getMonth() - 12, 1);
	const maxActiveDate = new Date(now.getFullYear(), now.getMonth() + 13, 1);
	const minMonthPrefix = `${minActiveDate.getFullYear()}-${String(minActiveDate.getMonth() + 1).padStart(2, "0")}`;
	const maxMonthPrefix = `${maxActiveDate.getFullYear()}-${String(maxActiveDate.getMonth() + 1).padStart(2, "0")}`;
	const extractMonthPrefix = (item) => {
		const parts = String(item?.id || item?.entity_id || item?.entityId || "").split("/");
		return parts.length >= 2 ? parts[1] : "";
	};
	const isWithinActiveWindow = (item) => {
		const prefix = extractMonthPrefix(item);
		if (!prefix || prefix.length < 7) return true;
		return prefix >= minMonthPrefix && prefix <= maxMonthPrefix;
	};
	const activeMcbs = [];
	const histMcbs = [];
	for (const m of mcbs) if (isWithinActiveWindow(m)) activeMcbs.push(m);
	else if (!skipHistoricalMcbs) histMcbs.push(m);
	const activeMcbcs = [];
	const histMcbcs = [];
	for (const c of mcbcs) if (isWithinActiveWindow(c)) activeMcbcs.push(c);
	else if (!skipHistoricalMcbs) histMcbcs.push(c);
	if (histMcbs.length > 1) histMcbs.sort((a, b) => {
		const ma = extractMonthPrefix(a);
		const mb = extractMonthPrefix(b);
		return ma < mb ? -1 : ma > mb ? 1 : 0;
	});
	if (histMcbcs.length > 1) histMcbcs.sort((a, b) => {
		const ma = extractMonthPrefix(a);
		const mb = extractMonthPrefix(b);
		return ma < mb ? -1 : ma > mb ? 1 : 0;
	});
	const expectedBudgetId = payload.budgetVersionId || payload.budgetId || "";
	const baseMeta = {
		budgetVersionId: payload.budgetVersionId,
		budgetId: payload.budgetId,
		activeUserId: payload.activeUserId,
		serverKnowledge: payload.serverKnowledge,
		deviceKnowledge: payload.deviceKnowledge,
		source: payload.source
	};
	const chunkSyncType = isBackfillSnapshot ? "backfill" : nonBackfillSyncType;
	const chunks = [];
	const histMcbTotal = Math.max(histMcbs.length, histMcbcs.length);
	for (let i = 0; i < histMcbTotal; i += CHUNK_SIZE) chunks.push({
		...baseMeta,
		mcbs: histMcbs.slice(i, i + CHUNK_SIZE),
		mcbcs: histMcbcs.slice(i, i + CHUNK_SIZE),
		syncType: chunkSyncType,
		...isBackfillSnapshot ? { isBackfillChunk: true } : {}
	});
	for (let i = 0; i < transactions.length; i += CHUNK_SIZE) chunks.push({
		...baseMeta,
		transactions: transactions.slice(i, i + CHUNK_SIZE),
		subtransactions: [],
		syncType: chunkSyncType,
		...isBackfillSnapshot ? { isBackfillChunk: true } : {}
	});
	for (let i = 0; i < subtransactions.length; i += CHUNK_SIZE) chunks.push({
		...baseMeta,
		transactions: [],
		subtransactions: subtransactions.slice(i, i + CHUNK_SIZE),
		syncType: chunkSyncType,
		...isBackfillSnapshot ? { isBackfillChunk: true } : {}
	});
	const hasCategorySnapshot = Array.isArray(payload.masterCategories) && payload.masterCategories.length > 0 && Array.isArray(payload.subcategories) && payload.subcategories.length > 0;
	if (chunks.length === 0) {
		const singlePayload = { ...payload };
		if (hasTrailingBackfillBatch) delete singlePayload.backfillWatermarkMeta;
		postBudgetDataResponse({
			...singlePayload,
			mcbs: activeMcbs,
			mcbcs: activeMcbcs,
			transactions: [],
			subtransactions: [],
			...hasCategorySnapshot ? { isCategorySnapshot: true } : {},
			syncType: isBackfillSnapshot ? "backfill" : nonBackfillSyncType,
			...isBackfillSnapshot && hasTrailingBackfillBatch ? { isBackfillChunk: true } : {}
		});
		onDrained?.();
		return Math.round((performance.now() - postStart) * 10) / 10;
	}
	const watermarkMeta = payload.backfillWatermarkMeta;
	const phase1Payload = { ...payload };
	delete phase1Payload.backfillWatermarkMeta;
	if (isBackfillSnapshot && !hasTrailingBackfillBatch) {
		chunks[chunks.length - 1].syncType = "backfill";
		delete chunks[chunks.length - 1].isBackfillChunk;
		if (watermarkMeta) chunks[chunks.length - 1].backfillWatermarkMeta = watermarkMeta;
	}
	if (activeMcbs.length > 0 || activeMcbcs.length > 0 || hasCategorySnapshot || Array.isArray(phase1Payload.monthlyBudgets) && phase1Payload.monthlyBudgets.length > 0 || Array.isArray(phase1Payload.accounts) && phase1Payload.accounts.length > 0 || Array.isArray(phase1Payload.payees) && phase1Payload.payees.length > 0) postBudgetDataResponse({
		...phase1Payload,
		mcbs: activeMcbs,
		mcbcs: activeMcbcs,
		transactions: [],
		subtransactions: [],
		...hasCategorySnapshot ? { isCategorySnapshot: true } : {},
		syncType: isBackfillSnapshot ? "backfill" : nonBackfillSyncType,
		...isBackfillSnapshot ? { isBackfillChunk: true } : {}
	});
	const phase1PostMs = Math.round((performance.now() - postStart) * 10) / 10;
	const CHUNK_PACE_MS = 120;
	let idx = 0;
	const pumpNextChunk = () => {
		if (idx >= chunks.length) return;
		const currentActive = capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
		if (expectedBudgetId && currentActive && currentActive !== expectedBudgetId) return;
		postBudgetDataResponse(chunks[idx]);
		idx++;
		if (idx < chunks.length) {
			const t = setTimeout(pumpNextChunk, CHUNK_PACE_MS);
			chunkDispatchTimers.push(t);
		} else onDrained?.();
	};
	const firstTimer = setTimeout(pumpNextChunk, CHUNK_PACE_MS);
	chunkDispatchTimers.push(firstTimer);
	return phase1PostMs;
}
function triggerSocReconciliation(reason = "backfill_complete") {
	if (socReconcileTimer) {
		clearTimeout(socReconcileTimer);
		socReconcileTimer = null;
	}
	tryHookUndoRedo();
	try {
		const currentBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
		if (reason === "periodic_watchdog") {
			if (!hasSvelteListenerConnected) return;
			if (currentBudget && socBackfillReconciledBudget === currentBudget) return;
			if (nativeBackfillInFlight) return;
			if (inFlightOrSeenNativeBootstrap && nativeBackfillCompletedBudget !== currentBudget && Date.now() - nativeBootstrapSeenAt < 2e4) return;
		}
		const owner = getEmberOwner();
		if (!owner) {
			bridgeLog.warn("soc_reconcile_owner_missing", { reason });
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
		const mcbColl = em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"];
		const socDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj;
		const socCount = socDict ? Object.keys(socDict).length : 0;
		const liveMcbCount = Object.keys(mcbColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const catColl = em.budgetSourceCollections?.map?.["subCategoriesCollection"];
		const catCount = Object.keys(catColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length + Object.keys(catColl?.collectionByEntityId?.dictionaryObj || {}).length;
		if (socCount === 0 || catCount === 0 || currentBudget !== "" && activeBackfillBudgetId === currentBudget) {
			if (socRetryCount < 25) {
				socRetryCount++;
				scheduleSocReconciliation(250, reason);
				return;
			}
		}
		const txColl = getCollectionByName(em, "transactionsCollection");
		const txSocLen = Object.keys(txColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length;
		const txLiveLen = Object.keys(txColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const txTotalCount = Math.max(txSocLen, txLiveLen);
		const subTxColl = getCollectionByName(em, "subTransactionsCollection");
		const subTxSocLen = Object.keys(subTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {}).length;
		const subTxLiveLen = Object.keys(subTxColl?.collectionByEntityId?.dictionaryObj || {}).length;
		const subTxTotalCount = Math.max(subTxSocLen, subTxLiveLen);
		const serverKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
		const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0;
		const txFingerprint = `${currentBudget}:${txTotalCount}:${subTxTotalCount}`;
		const socFingerprint = reason === "periodic_watchdog" ? `${socCount}:${catCount}:${txFingerprint}:${serverKnowledge}` : `${socCount}:${catCount}:${txFingerprint}:${serverKnowledge}:${deviceKnowledge}`;
		socRetryCount = 0;
		if (lastSocReconciledBudget === currentBudget && lastSocReconciledFingerprint === socFingerprint && (reason === "periodic_watchdog" || Date.now() - lastSocReconciledTimestamp < 5e3)) return;
		const wmMatchesBudget = Boolean(clientBackfillWatermark && currentBudget && clientBackfillWatermark.budgetId === currentBudget && serverKnowledge > 0 && serverKnowledge >= clientBackfillWatermark.serverKnowledge);
		const wmExactKnowledge = wmMatchesBudget && clientBackfillWatermark.serverKnowledge === serverKnowledge;
		const wmSkipTxs = wmExactKnowledge;
		const wmSkipHistMcbs = wmMatchesBudget;
		const includeTransactions = !wmSkipTxs && (wmMatchesBudget || socReconciledTxsBudget !== currentBudget || txTotalCount - socReconciledTxCount > 100);
		const activeCutoffMonth = wmExactKnowledge ? getActiveCutoffMonthPrefix() : getActive24mCutoffMonthPrefix();
		const txCutoffDate = wmMatchesBudget && !wmExactKnowledge ? `${activeCutoffMonth}-01` : "";
		const minEntityKnowledge = wmMatchesBudget ? clientBackfillWatermark.serverKnowledge : 0;
		const isBackfillSnapshot = reason === "backfill_xhr_completion" || reason === "backfill_fetch_completion" || socCount > liveMcbCount && socCount > 0 || Boolean(currentBudget) && nativeBackfillCompletedBudget === currentBudget;
		const shouldYieldTxScrape = includeTransactions && txTotalCount > 1500;
		const scrapeStart = performance.now();
		const payload = scrapeServerObjectCollections(em, {
			includeTransactions: shouldYieldTxScrape ? false : includeTransactions,
			skipHistoricalMcbs: wmSkipHistMcbs,
			activeCutoffMonth,
			txCutoffDate,
			minEntityKnowledge
		});
		if (!payload) return;
		const scrapeMs = performance.now() - scrapeStart;
		const watermarkMeta = isBackfillSnapshot && serverKnowledge > 0 ? {
			serverKnowledge,
			txCount: txTotalCount,
			subTxCount: subTxTotalCount,
			mcbCount: socCount
		} : void 0;
		if (watermarkMeta && !shouldYieldTxScrape) payload.backfillWatermarkMeta = watermarkMeta;
		lastSocReconciledBudget = currentBudget;
		lastSocReconciledFingerprint = socFingerprint;
		lastSocReconciledTimestamp = Date.now();
		lastSocServerKnowledge = serverKnowledge || 0;
		if (isBackfillSnapshot && currentBudget) {
			socBackfillReconciledBudget = currentBudget;
			clearWatchdogTimers();
		}
		if ((includeTransactions || wmSkipTxs) && currentBudget) {
			socReconciledTxsBudget = currentBudget;
			socReconciledTxCount = txTotalCount;
		}
		bridgeLog.debug("soc_reconcile_dispatched", {
			mcbs: payload.mcbs.length,
			mcbcs: payload.mcbcs.length,
			monthlyBudgets: payload.monthlyBudgets.length,
			txs: payload.transactions.length,
			wmSkipTxs,
			wmSkipHistMcbs,
			yieldedTxs: shouldYieldTxScrape,
			reason
		});
		const expectedBudget = currentBudget;
		const scheduleYieldedTxScrape = () => {
			const TX_SLICE_SIZE = 1500;
			const sliceTxColl = getCollectionByName(em, "transactionsCollection");
			const sliceSubTxColl = getCollectionByName(em, "subTransactionsCollection");
			const txSocDict = sliceTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			const txLiveDict = sliceTxColl?.collectionByEntityId?.dictionaryObj || {};
			const subSocDict = sliceSubTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
			const subLiveDict = sliceSubTxColl?.collectionByEntityId?.dictionaryObj || {};
			const txKeySet = new Set(Object.keys(txSocDict));
			for (const k of Object.keys(txLiveDict)) txKeySet.add(k);
			const txKeys = Array.from(txKeySet);
			const subKeySet = new Set(Object.keys(subSocDict));
			for (const k of Object.keys(subLiveDict)) subKeySet.add(k);
			const subKeys = Array.from(subKeySet);
			const baseMeta = {
				budgetVersionId: capturedBudgetVersionId || extractBudgetVersionFromPage(),
				budgetId: capturedBudgetId || extractBudgetVersionFromPage(),
				activeUserId: capturedActiveUserId || extractActiveUserIdFromDOM(),
				serverKnowledge: em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0,
				deviceKnowledge: em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge || 0,
				source: "ember_soc_reconcile"
			};
			const sliceSyncType = isBackfillSnapshot ? "backfill" : "soc_reconcile";
			const includedTxIds = txCutoffDate ? /* @__PURE__ */ new Set() : null;
			const materializeSlice = (keys, start, end, socDict, liveDict, kind) => {
				const out = [];
				for (let i = start; i < end; i++) {
					const k = keys[i];
					const socVal = socDict[k];
					const liveRaw = liveDict[k];
					if (txCutoffDate) {
						const liveKeep = liveRaw !== void 0 && (kind === "tx" ? shouldIncludeSocTxEntity(k, liveRaw, txCutoffDate, minEntityKnowledge, includedTxIds) : shouldIncludeSocSubTxEntity(liveRaw, minEntityKnowledge, includedTxIds));
						const socKeep = !liveKeep && socVal !== void 0 && (kind === "tx" ? shouldIncludeSocTxEntity(k, socVal, txCutoffDate, minEntityKnowledge, includedTxIds) : shouldIncludeSocSubTxEntity(socVal, minEntityKnowledge, includedTxIds));
						if (!liveKeep && !socKeep) continue;
					}
					if (liveRaw) {
						const liveVal = typeof liveRaw.toServerObject === "function" ? liveRaw.toServerObject() : liveRaw;
						if (liveVal && typeof liveVal === "object") {
							const candidate = !socVal || typeof socVal !== "object" ? liveVal : (() => {
								const merged = { ...socVal };
								for (const [fieldKey, fieldVal] of Object.entries(liveVal)) if (fieldVal !== void 0) merged[fieldKey] = fieldVal;
								return merged;
							})();
							if (includedTxIds && kind === "tx") {
								const id = candidate.id || candidate.entity_id || candidate.entityId || k;
								if (typeof id === "string" && id) includedTxIds.add(id);
							}
							out.push(candidate);
							continue;
						}
					}
					if (socVal && typeof socVal === "object") {
						if (includedTxIds && kind === "tx") {
							const id = socVal.id || socVal.entity_id || socVal.entityId || k;
							if (typeof id === "string" && id) includedTxIds.add(id);
						}
						out.push(socVal);
					}
				}
				return out;
			};
			let txCursor = 0;
			let subCursor = 0;
			let totalScrapeMs = 0;
			let totalPostMs = 0;
			let totalTxSent = 0;
			let chunksSent = 0;
			const pumpNextSlice = () => {
				const activeNow = capturedBudgetVersionId || capturedBudgetId || extractBudgetVersionFromPage();
				if (expectedBudget && activeNow && activeNow !== expectedBudget) return;
				const sliceStart = performance.now();
				let batchTxs = [];
				let batchSubs = [];
				if (txCursor < txKeys.length) {
					const nextEnd = Math.min(txCursor + TX_SLICE_SIZE, txKeys.length);
					batchTxs = materializeSlice(txKeys, txCursor, nextEnd, txSocDict, txLiveDict, "tx");
					txCursor = nextEnd;
					totalTxSent += batchTxs.length;
				} else if (subCursor < subKeys.length) {
					const nextEnd = Math.min(subCursor + TX_SLICE_SIZE, subKeys.length);
					batchSubs = materializeSlice(subKeys, subCursor, nextEnd, subSocDict, subLiveDict, "subtx");
					subCursor = nextEnd;
				}
				const isFinalSlice = txCursor >= txKeys.length && subCursor >= subKeys.length;
				const sliceScrapeMs = performance.now() - sliceStart;
				totalScrapeMs += sliceScrapeMs;
				if (batchTxs.length > 0 || batchSubs.length > 0 || isFinalSlice) {
					const pStart = performance.now();
					postBudgetDataResponse({
						...baseMeta,
						transactions: batchTxs,
						subtransactions: batchSubs,
						syncType: sliceSyncType,
						...!isFinalSlice ? { isBackfillChunk: true } : {},
						...isBackfillSnapshot && isFinalSlice && watermarkMeta ? { backfillWatermarkMeta: watermarkMeta } : {}
					});
					totalPostMs += performance.now() - pStart;
					chunksSent++;
				}
				if (!isFinalSlice) {
					const t = setTimeout(pumpNextSlice, 0);
					chunkDispatchTimers.push(t);
				} else {
					bridgeLog.metric("bridge.soc_scrape_ms", totalScrapeMs, {
						reason: `${reason}_tx_yielded`,
						includeTxs: true,
						wmSkipTxs: false,
						wmSkipHistMcbs,
						sliced: true,
						chunks: chunksSent,
						postMs: Math.round(totalPostMs * 10) / 10,
						mcbs: 0,
						txs: totalTxSent,
						cats: 0
					});
					scheduleReconcileSummaryBroadcast(`soc_${reason}`);
				}
			};
			const deferredTimer = setTimeout(pumpNextSlice, reason === "fetch_budget_soc_ready" ? 0 : 50);
			chunkDispatchTimers.push(deferredTimer);
		};
		const postMs = dispatchSocPayload(payload, isBackfillSnapshot, wmSkipHistMcbs, shouldYieldTxScrape ? {
			hasTrailingBackfillBatch: isBackfillSnapshot,
			onDrained: scheduleYieldedTxScrape
		} : void 0);
		bridgeLog.metric("bridge.soc_scrape_ms", scrapeMs, {
			reason,
			includeTxs: includeTransactions && !shouldYieldTxScrape,
			wmSkipTxs,
			wmSkipHistMcbs,
			postMs,
			mcbs: payload.mcbs.length,
			txs: payload.transactions.length,
			cats: payload.subcategories.length
		});
		if (!shouldYieldTxScrape && (includeTransactions || isBackfillSnapshot)) scheduleReconcileSummaryBroadcast(`soc_${reason}`);
	} catch (e) {
		bridgeLog.warn("soc_reconcile_error", { reason: getErrorMessage(e) });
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
var isInsideUrmRedo = false;
var lastUndoRedoSuppressedTransition = false;
var lastUndoRedoHadTxChange = false;
var nativeUndoTimer = null;
function isAdvancedPlanViewActive() {
	const container = document.getElementById("ynab-advanced-plan-container");
	return Boolean(container && container.style.visibility === "visible");
}
function clearNativeUndoState() {
	isPerformingNativeUndo = false;
	clearPendingUndoTracking();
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
function handleFetchBudget(requestedBudgetId, backfillWatermark) {
	const fetchStart = performance.now();
	hasSvelteListenerConnected = true;
	tryHookUndoRedo();
	const activeBudget = requestedBudgetId || extractBudgetVersionFromPage();
	if (backfillWatermark !== void 0) clientBackfillWatermark = backfillWatermark;
	if (activeBudget) {
		capturedBudgetId = activeBudget;
		capturedBudgetVersionId = activeBudget;
		pendingSwitchFetchBudget = activeBudget;
	}
	const hasCachedBootstrap = cachedPayloads.findIndex((p) => p.syncType === "bootstrap") !== -1;
	const hasNativeBootstrap = inFlightOrSeenNativeBootstrap || hasCachedBootstrap;
	const awaitingNativeBackfill = nativeBackfillInFlight || inFlightOrSeenNativeBootstrap && Boolean(activeBudget) && nativeBackfillCompletedBudget !== activeBudget;
	let emberScrapeSuccess = false;
	let hasHistoricalSoc = false;
	try {
		const owner = getEmberOwner();
		if (owner) {
			const budgetService = owner.lookup("service:budget");
			if (budgetService && budgetService.budgetViewModel) {
				const bvm = budgetService.budgetViewModel;
				const bvmVersionId = bvm.budgetVersionId || bvm.get?.("budgetVersionId");
				if (activeBudget && bvmVersionId && bvmVersionId !== activeBudget) bridgeLog.warn("fetch_budget_bvm_mismatch");
				else {
					const em = bvm.getEntityManager ? bvm.getEntityManager() : bvm?.entityManager || budgetService?.entityManager;
					if (em) {
						const mcbColl = em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"];
						const socDict = mcbColl?.serverObjectCollection?.collectionById?.dictionaryObj;
						const socCount = socDict ? Object.keys(socDict).length : 0;
						hasHistoricalSoc = socCount > Object.keys(mcbColl?.collectionByEntityId?.dictionaryObj || {}).length && socCount > 0;
						if (!awaitingNativeBackfill && socCount > 0 && (!activeBudget || activeBackfillBudgetId !== activeBudget)) {
							bridgeLog.debug("fetch_budget_soc_ready", { socCount });
							triggerSocReconciliation("fetch_budget_soc_ready");
							emberScrapeSuccess = true;
						} else if (!hasCachedBootstrap) {
							const extracted = scrapeEmberMemory(em);
							if (extracted) {
								bridgeLog.debug("fetch_budget_ember_scraped");
								forwardCatalogResponse(extracted, "", "ember_memory_ingest");
								emberScrapeSuccess = true;
							} else bridgeLog.warn("fetch_budget_ember_scrape_null");
						}
					} else bridgeLog.warn("fetch_budget_entity_manager_null");
				}
			} else bridgeLog.warn("fetch_budget_bvm_missing");
		} else bridgeLog.warn("bridge.owner_missing", { op: "handleFetchBudget" });
	} catch (e) {
		bridgeLog.error("fetch_budget_ember_scrape_error", e);
	}
	if (cachedPayloads.length > 0) {
		bridgeLog.debug("fetch_budget_deliver_cached", { count: cachedPayloads.length });
		const alreadyReconciledBackfill = Boolean(activeBudget) && socBackfillReconciledBudget === activeBudget;
		for (const payload of cachedPayloads) {
			if (alreadyReconciledBackfill && (payload.syncType === "bootstrap" || payload.syncType === "delta") && (payload.serverKnowledge || 0) <= lastSocServerKnowledge) {
				bridgeLog.debug("fetch_budget_discard_superseded_cache", { syncType: payload.syncType });
				continue;
			}
			if (emberScrapeSuccess && payload.syncType === "delta") {
				bridgeLog.debug("fetch_budget_discard_cached_delta");
				continue;
			}
			if (payload.source === "extension_fetch" || payload.syncType === "backfill") dispatchSocPayload(payload, payload.syncType === "backfill");
			else postBudgetDataResponse(payload);
		}
		cachedPayloads = [];
	}
	if (!hasNativeBootstrap && !hasHistoricalSoc) {
		bridgeLog.debug("fetch_budget_trigger_manual_backfill");
		pendingBackfill = true;
		if (hasCapturedAuthHeaders && hasValidAuthHeaders(capturedHeaders)) {
			pendingBackfill = false;
			triggerBackfill();
		} else bridgeLog.warn("bridge.auth_headers_missing", { op: "handleFetchBudget" });
	} else bridgeLog.debug("fetch_budget_await_native_backfill");
	if (!emberScrapeSuccess && !hasNativeBootstrap && !hasCachedBootstrap) pendingFetchBudget = true;
	bridgeLog.metric("bridge.fetch_budget_ms", performance.now() - fetchStart, {
		emberScrapeSuccess,
		hasNativeBootstrap
	});
}
var activeBackfillBudgetId = "";
function resetBudgetPartitionBridgeState(nextBudgetId) {
	capturedBudgetId = nextBudgetId;
	capturedBudgetVersionId = nextBudgetId;
	activeBackfillBudgetId = "";
	inFlightOrSeenNativeBootstrap = false;
	nativeBootstrapSeenAt = 0;
	nativeBackfillInFlight = false;
	nativeBackfillCompletedBudget = "";
	socBackfillReconciledBudget = "";
	socReconciledTxsBudget = "";
	socReconciledTxCount = 0;
	lastSocServerKnowledge = 0;
	lastSocReconciledBudget = "";
	lastSocReconciledFingerprint = "";
	lastSocReconciledTimestamp = 0;
	lastEmptyUserIdPosted = "";
	lastPostedScheduledFingerprint = "";
	lastLocalAck = null;
	clientBackfillWatermark = null;
	socRetryCount = 0;
	clearWatchdogTimers();
	clearChunkDispatchTimers();
	clearNativeUndoState();
	cachedPayloads = [];
	previousBudgetedValues.clear();
	sessionEditedMcbs.clear();
	clearPendingUndoTracking();
	resetReconcileSummaryState();
}
async function triggerBackfill() {
	if (!hasCapturedAuthHeaders || !hasValidAuthHeaders(capturedHeaders)) {
		pendingBackfill = true;
		return;
	}
	if (!capturedBudgetVersionId) capturedBudgetVersionId = extractBudgetVersionFromPage();
	const requestedVersionId = capturedBudgetVersionId;
	if (!requestedVersionId || !isValidBudgetId(requestedVersionId)) return;
	if (activeBackfillBudgetId === requestedVersionId) {
		bridgeLog.debug("backfill_already_inflight");
		return;
	}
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
		if (name === "content-length" || name.startsWith("x-castle-")) continue;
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
		if (activeVersionId && activeVersionId !== requestedVersionId) {
			bridgeLog.debug("backfill_stale_discarded");
			return;
		}
		if (response.ok) try {
			const data = await response.json();
			const postJsonActiveVersionId = capturedBudgetVersionId || extractBudgetVersionFromPage();
			if (postJsonActiveVersionId && postJsonActiveVersionId !== requestedVersionId) {
				bridgeLog.debug("backfill_stale_json_discarded");
				return;
			}
			forwardCatalogResponse(data, backfillBody, "extension_fetch");
		} catch (e) {
			bridgeLog.error("backfill_parse_error", e);
		}
		else {
			await response.text();
			bridgeLog.warn("backfill_http_failed", { status: response.status });
		}
	}).catch((err) => {
		bridgeLog.error("backfill_network_error", err);
	}).finally(() => {
		if (activeBackfillBudgetId === requestedVersionId) activeBackfillBudgetId = "";
	});
}
function extractChangesetScope(changes) {
	const touchedCategoryIds = /* @__PURE__ */ new Set();
	const touchedGroupIds = /* @__PURE__ */ new Set();
	let earliestTouchedMonth = "";
	let hasBudgetOrMonthChange = false;
	let hasTargetOrCategoryChange = false;
	let hadTxChange = false;
	let hasScheduledChange = false;
	let hasUnknownEntity = false;
	const touchedTransactionIds = /* @__PURE__ */ new Set();
	const touchedSubtransactionIds = /* @__PURE__ */ new Set();
	const recordMonth = (prefix) => {
		if (!prefix || prefix.length < 7) return;
		const norm = prefix.slice(0, 7);
		if (!earliestTouchedMonth || norm < earliestTouchedMonth) earliestTouchedMonth = norm;
	};
	const recordEntityCatAndDate = (ent) => {
		if (!ent || typeof ent !== "object") return;
		const catId = getPropertyValue(ent, "entitiesSubcategoryId") || getPropertyValue(ent, "subCategoryId") || getPropertyValue(ent, "entities_subcategory_id");
		if (typeof catId === "string" && catId) {
			touchedCategoryIds.add(catId);
			hasBudgetOrMonthChange = true;
		}
		const txDate = extractDateStr(getPropertyValue(ent, "date"));
		if (txDate && txDate.length >= 7) {
			recordMonth(txDate.slice(0, 7));
			hasBudgetOrMonthChange = true;
		}
	};
	if (Array.isArray(changes) && changes.length > 0) for (const ch of changes) {
		const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
		const eId = String(getPropertyValue(entity, "entityId") || getPropertyValue(entity, "id") || (typeof ch?.entityId === "string" ? ch.entityId : ""));
		const eType = String(ch?.entityType || ch?.type || entity?.entityType || entity?.constructor?.name || "").toLowerCase();
		if (eType.includes("scheduledsubtransaction") || eType.includes("scheduled_subtransaction") || eType.includes("scheduledtransaction") || eType.includes("scheduled_transaction")) hasScheduledChange = true;
		else if (eType.includes("subtransaction") || eType.includes("sub_transaction")) {
			hadTxChange = true;
			if (eId) touchedSubtransactionIds.add(eId);
			for (const candidate of [
				entity,
				ch?.oldEntity,
				ch?.newEntity
			]) {
				if (!candidate || typeof candidate !== "object") continue;
				const parentTxId = getPropertyValue(candidate, "entitiesTransactionId") || getPropertyValue(candidate, "transactionId") || getPropertyValue(candidate, "entities_transaction_id");
				if (typeof parentTxId === "string" && parentTxId) touchedTransactionIds.add(parentTxId);
				recordEntityCatAndDate(candidate);
			}
		} else if (eType.includes("transaction")) {
			hadTxChange = true;
			if (eId) touchedTransactionIds.add(eId);
			recordEntityCatAndDate(entity);
			if (ch?.oldEntity) recordEntityCatAndDate(ch.oldEntity);
			if (ch?.newEntity) recordEntityCatAndDate(ch.newEntity);
		} else if (eType.includes("moneymovement") || eType.includes("money_movement")) {
			hasBudgetOrMonthChange = true;
			const mmMonth = extractDateStr(getPropertyValue(entity, "month"));
			if (mmMonth) recordMonth(mmMonth.slice(0, 7));
		} else if (eId.startsWith("mcb/") || eId.startsWith("mcbc/") || eType.includes("monthlysubcategorybudget")) {
			const parts = eId.split("/");
			if (parts.length >= 3) {
				recordMonth(parts[1]);
				touchedCategoryIds.add(parts[2]);
			} else {
				const catId = getPropertyValue(entity, "subCategoryId");
				if (typeof catId === "string" && catId) touchedCategoryIds.add(catId);
				const mStr = extractDateStr(getPropertyValue(entity, "month"));
				if (mStr) recordMonth(mStr.slice(0, 7));
			}
			hasBudgetOrMonthChange = true;
		} else if (eId.startsWith("mb/") || eId.startsWith("mbc/") || eType.includes("monthlybudget")) {
			hasBudgetOrMonthChange = true;
			const parts = eId.split("/");
			if (parts.length >= 2) recordMonth(parts[1]);
		} else if (eType.includes("subcategory")) {
			if (eId) touchedCategoryIds.add(eId);
			hasTargetOrCategoryChange = true;
		} else if (eType.includes("mastercategory")) {
			if (eId) touchedGroupIds.add(eId);
			hasTargetOrCategoryChange = true;
		} else if (eType.includes("calculation") || eType.includes("payee") || eType.includes("account") || eType.includes("reconcil")) {} else hasUnknownEntity = true;
	}
	else hasUnknownEntity = true;
	return {
		touchedCategoryIds,
		touchedGroupIds,
		touchedTransactionIds,
		touchedSubtransactionIds,
		earliestTouchedMonth,
		hasBudgetOrMonthChange,
		hasTargetOrCategoryChange,
		hadTxChange,
		hasScheduledChange,
		hasUnknownEntity
	};
}
function buildScopedEmberAckPayload(em, opts) {
	const { touchedCategoryIds, touchedGroupIds, touchedTransactionIds, touchedSubtransactionIds, earliestTouchedMonth, hasBudgetOrMonthChange, hasTargetOrCategoryChange, hasScheduledChange = false, hasNoteChange = false, includeDeletedRtaReadback = false, source, activeBudgetVersionId = "" } = opts;
	const mcbColl = em.budgetSourceCollections?.map?.["monthlySubCategoryBudgetsCollection"];
	const mcbcColl = em.budgetCalcCollections?.map?.["monthlySubCategoryBudgetCalculationsCollection"];
	const mbColl = em.budgetSourceCollections?.map?.["monthlyBudgetsCollection"];
	const mbcColl = em.budgetCalcCollections?.map?.["monthlyBudgetCalculationsCollection"];
	const ackMasterCategories = hasTargetOrCategoryChange && touchedGroupIds.size > 0 ? convertObjectKeysToSnakeCase(serializeEntities(Array.from(touchedGroupIds).map((gid) => em.getMasterCategoryById?.(gid) || em.getCategoryGroupById?.(gid)).filter(Boolean))) : [];
	const ackSubcategories = (hasTargetOrCategoryChange || hasNoteChange) && touchedCategoryIds.size > 0 ? convertObjectKeysToSnakeCase(serializeEntities(Array.from(touchedCategoryIds).map((cid) => em.getSubCategoryById?.(cid)).filter(Boolean))) : [];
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
	const isImmediateLocalAck = source === "native_write_ack";
	const isUndoRedoSource = source === "undo" || source === "redo";
	const omitUnrecalculatedCalcs = isImmediateLocalAck && !includeDeletedRtaReadback || isUndoRedoSource;
	const includeMonthEntities = hasTargetOrCategoryChange || hasBudgetOrMonthChange;
	const ackMcbs = includeMonthEntities ? filterRelevantMonthEntities(getEntitiesFromCollection(mcbColl)) : [];
	const ackMcbcs = omitUnrecalculatedCalcs || !includeMonthEntities ? [] : filterRelevantMonthEntities(getEntitiesFromCollection(mcbcColl));
	if (ackMcbs.length > 0) cacheBudgetedValues(ackMcbs, source);
	let ackMonthlyBudgets = [];
	let ackMonthlyBudgetCalculations = [];
	if (isUndoRedoSource && (hasBudgetOrMonthChange || hasTargetOrCategoryChange)) {
		const rawMbs = convertObjectKeysToSnakeCase(serializeEntities(em.getAllMonthlyBudgets?.() || getEntitiesFromCollection(mbColl)));
		const filterMonthPrefix = !hasTargetOrCategoryChange && earliestTouchedMonth ? earliestTouchedMonth : "";
		ackMonthlyBudgets = (filterMonthPrefix ? rawMbs.filter((mb) => {
			const parts = (typeof mb.id === "string" ? mb.id : "").split("/");
			const mp = parts.length >= 2 ? parts[1] : typeof mb.month === "string" ? mb.month.slice(0, 7) : "";
			return !mp || mp >= filterMonthPrefix;
		}) : rawMbs).filter((mb) => mb && !mb.is_tombstone && (mb.id || mb.month)).map((mb) => ({
			...mb.id ? { id: mb.id } : {},
			...mb.month ? { month: mb.month } : {},
			note: mb.note ?? null
		}));
	} else if (!omitUnrecalculatedCalcs && (hasBudgetOrMonthChange || hasTargetOrCategoryChange)) {
		const rawMbs = convertObjectKeysToSnakeCase(serializeEntities(em.getAllMonthlyBudgets?.() || getEntitiesFromCollection(mbColl)));
		const filterMonthPrefix = !hasTargetOrCategoryChange && earliestTouchedMonth ? earliestTouchedMonth : "";
		const scopedRawMbs = filterMonthPrefix ? rawMbs.filter((mb) => {
			const parts = (typeof mb.id === "string" ? mb.id : "").split("/");
			const mp = parts.length >= 2 ? parts[1] : typeof mb.month === "string" ? mb.month.slice(0, 7) : "";
			return !mp || mp >= filterMonthPrefix;
		}) : rawMbs;
		const emberStoreMbs = getMonthlyBudgetsFromEmber();
		if (emberStoreMbs.length > 0 && scopedRawMbs.length > 0) {
			const storeMbByMonth = new Map(emberStoreMbs.map((m) => [m.month, m]));
			ackMonthlyBudgets = scopedRawMbs.map((mb) => {
				const parts = typeof mb.id === "string" ? mb.id.split("/") : [];
				const mKey = parts.length >= 2 ? `${parts[1]}-01` : typeof mb.month === "string" && mb.month.length >= 7 ? `${mb.month.slice(0, 7)}-01` : "";
				const match = mKey ? storeMbByMonth.get(mKey) : null;
				if (match && match.to_be_budgeted !== void 0) return {
					...mb,
					to_be_budgeted: match.to_be_budgeted
				};
				return mb;
			});
		} else ackMonthlyBudgets = scopedRawMbs;
		const rawMbcs = convertObjectKeysToSnakeCase(serializeEntities(em.getAllMonthlyBudgetCalculations?.() || getEntitiesFromCollection(mbcColl)));
		ackMonthlyBudgetCalculations = filterMonthPrefix ? rawMbcs.filter((mc) => {
			const parts = (typeof mc.id === "string" ? mc.id : "").split("/");
			const mp = parts.length >= 2 ? parts[1] : typeof mc.month === "string" ? mc.month.slice(0, 7) : "";
			return !mp || mp >= filterMonthPrefix;
		}) : rawMbcs;
	}
	let ackTransactions = [];
	let ackSubtransactions = [];
	if (touchedTransactionIds && touchedTransactionIds.size > 0 || touchedSubtransactionIds && touchedSubtransactionIds.size > 0) {
		const txColl = em.budgetSourceCollections?.map?.["transactionsCollection"];
		const subTxColl = em.budgetSourceCollections?.map?.["subTransactionsCollection"];
		const txLiveDict = txColl?.collectionByEntityId?.dictionaryObj || {};
		const txSocDict = txColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
		const subLiveDict = subTxColl?.collectionByEntityId?.dictionaryObj || {};
		const subSocDict = subTxColl?.serverObjectCollection?.collectionById?.dictionaryObj || {};
		if (touchedTransactionIds && touchedTransactionIds.size > 0) {
			const rawTxs = [];
			for (const tid of touchedTransactionIds) {
				const liveTx = em.getTransactionById?.(tid) || txLiveDict[tid];
				if (liveTx) rawTxs.push(liveTx);
				else if (txSocDict[tid]) rawTxs.push(txSocDict[tid]);
				else rawTxs.push({
					id: tid,
					is_tombstone: true
				});
			}
			ackTransactions = convertObjectKeysToSnakeCase(serializeEntities(rawTxs));
		}
		const subIdsToEmit = new Set(touchedSubtransactionIds ?? []);
		if (touchedTransactionIds && touchedTransactionIds.size > 0) {
			for (const k in subLiveDict) {
				if (!Object.prototype.hasOwnProperty.call(subLiveDict, k)) continue;
				const st = subLiveDict[k];
				const pId = getPropertyValue(st, "entitiesTransactionId") || getPropertyValue(st, "transactionId") || getPropertyValue(st, "entities_transaction_id");
				if (typeof pId === "string" && touchedTransactionIds.has(pId)) subIdsToEmit.add(k);
			}
			for (const k in subSocDict) {
				if (!Object.prototype.hasOwnProperty.call(subSocDict, k)) continue;
				const st = subSocDict[k];
				const pId = st?.entities_transaction_id || st?.entitiesTransactionId || st?.transaction_id;
				if (typeof pId === "string" && touchedTransactionIds.has(pId)) subIdsToEmit.add(k);
			}
		}
		if (subIdsToEmit.size > 0) {
			const rawSubs = [];
			for (const stid of subIdsToEmit) {
				const liveSub = em.getSubTransactionById?.(stid) || subLiveDict[stid];
				if (liveSub) rawSubs.push(liveSub);
				else if (subSocDict[stid]) rawSubs.push(subSocDict[stid]);
				else rawSubs.push({
					id: stid,
					is_tombstone: true
				});
			}
			ackSubtransactions = convertObjectKeysToSnakeCase(serializeEntities(rawSubs));
		}
	}
	const liveSched = hasScheduledChange ? getScheduledEntitiesFromEmber(em) : null;
	const ackScheduledTransactions = liveSched?.scheduledTransactions ?? [];
	const ackScheduledSubtransactions = liveSched?.scheduledSubtransactions ?? [];
	if (ackMasterCategories.length === 0 && ackSubcategories.length === 0 && ackMcbs.length === 0 && ackMcbcs.length === 0 && ackMonthlyBudgets.length === 0 && ackMonthlyBudgetCalculations.length === 0 && ackTransactions.length === 0 && ackSubtransactions.length === 0 && !liveSched) return {
		payload: null,
		mcbsCount: 0
	};
	const serverKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._deviceKnowledgeOfServer || 0;
	const deviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge;
	const budgetVersionId = capturedBudgetVersionId || activeBudgetVersionId || extractBudgetVersionFromPage();
	const budgetId = capturedBudgetId || activeBudgetVersionId || extractBudgetVersionFromPage();
	if (!omitUnrecalculatedCalcs && budgetVersionId && typeof deviceKnowledge === "number" && !hasTargetOrCategoryChange) {
		const mcbBudgeted = /* @__PURE__ */ new Map();
		const catIds = new Set(touchedCategoryIds);
		const groupIds = new Set(touchedGroupIds);
		const monthRta = /* @__PURE__ */ new Map();
		for (const mcb of ackMcbs) if (mcb?.id && typeof mcb.budgeted === "number") mcbBudgeted.set(mcb.id, mcb.budgeted);
		for (const mbcal of ackMonthlyBudgetCalculations) {
			const parts = String(mbcal?.id || "").split("/");
			if (parts.length >= 2 && typeof mbcal.available_to_budget === "number") monthRta.set(parts[1], mbcal.available_to_budget);
		}
		lastLocalAck = {
			budgetId: budgetVersionId,
			deviceKnowledge,
			timestamp: Date.now(),
			mcbBudgeted,
			catIds,
			groupIds,
			monthRta
		};
	} else lastLocalAck = null;
	return {
		mcbsCount: ackMcbs.length,
		payload: {
			masterCategories: ackMasterCategories,
			subcategories: ackSubcategories,
			mcbs: ackMcbs,
			mcbcs: ackMcbcs,
			monthlyBudgets: ackMonthlyBudgets,
			monthlyBudgetCalculations: ackMonthlyBudgetCalculations,
			transactions: ackTransactions,
			subtransactions: ackSubtransactions,
			...liveSched ? {
				scheduledTransactions: ackScheduledTransactions,
				scheduledSubtransactions: ackScheduledSubtransactions,
				isFullScheduledSnapshot: true
			} : {},
			payees: [],
			accounts: [],
			budgetVersionId,
			budgetId,
			activeUserId: capturedActiveUserId || extractActiveUserIdFromDOM(),
			serverKnowledge,
			deviceKnowledge,
			syncType: "delta",
			source
		}
	};
}
var pendingUndoRedoScope = null;
function hookUndoRedoManager(urm) {
	if (!urm) return;
	currentUrm = urm;
	const tmm = urm.transitionMapManager || urm._sharedLibInstance?.transitionMapManager;
	const tmmTarget = tmm ? Object.getPrototypeOf(tmm) !== Object.prototype ? Object.getPrototypeOf(tmm) : tmm : null;
	if (tmmTarget && typeof tmmTarget.transitionTo === "function" && !tmmTarget.__ap_tmm_hooked) {
		tmmTarget.__ap_tmm_hooked = true;
		const origTransitionTo = tmmTarget.transitionTo;
		tmmTarget.transitionTo = function(...args) {
			if ((isInsideUrmUndo || isInsideUrmRedo) && isAdvancedPlanViewActive()) {
				lastUndoRedoSuppressedTransition = true;
				bridgeLog.debug("urm_transition_suppressed", {
					entityType: args[0]?.entityType || "unknown",
					targetName: args[1]?.targetName || "unknown"
				});
				return Promise.resolve();
			}
			return origTransitionTo.apply(this, args);
		};
	}
	const proto = Object.getPrototypeOf(urm) || urm;
	if (proto.__ap_hooked) {
		notifyUndoRedoState?.("hook");
		return;
	}
	proto.__ap_hooked = true;
	bridgeLog.debug("undo_redo_hooked");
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
					bridgeLog.debug("undo_redo_notify", {
						source,
						delay,
						canUndo,
						canRedo
					});
					if (canUndo !== lastCanUndo || canRedo !== lastCanRedo || source === "query" || source === "undo" || source === "redo" || source === "closeChangeSet" || source === "hook") {
						lastCanUndo = canUndo;
						lastCanRedo = canRedo;
						bridgeLog.debug("undo_redo_posting_state", {
							canUndo,
							canRedo
						});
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
					bridgeLog.warn("undo_redo_notify_failed", { reason: getErrorMessage(e) });
				}
			}, delay);
		});
		if (source === "undo" || source === "redo") {
			if (undoRedoScrapeTimer) clearTimeout(undoRedoScrapeTimer);
			const capturedScope = pendingUndoRedoScope;
			pendingUndoRedoScope = null;
			undoRedoScrapeTimer = setTimeout(() => {
				undoRedoScrapeTimer = null;
				try {
					const em = (getEmberOwner()?.lookup("service:budget"))?.budgetViewModel?.getEntityManager();
					if (em) {
						if (capturedScope && !capturedScope.hasUnknownEntity && (!capturedScope.hadTxChange || capturedScope.touchedTransactionIds.size > 0 || capturedScope.touchedSubtransactionIds.size > 0) && (capturedScope.touchedCategoryIds.size > 0 || capturedScope.touchedGroupIds.size > 0 || capturedScope.hasBudgetOrMonthChange || capturedScope.touchedTransactionIds.size > 0 || capturedScope.touchedSubtransactionIds.size > 0 || capturedScope.hasScheduledChange)) {
							const { payload: scopedPayload } = buildScopedEmberAckPayload(em, {
								...capturedScope,
								source
							});
							if (scopedPayload) {
								postBudgetDataResponse(scopedPayload);
								return;
							}
						}
						const extracted = scrapeEmberMemory(em, lastUndoRedoHadTxChange);
						if (extracted) forwardCatalogResponse(extracted, "", source);
					}
				} catch (e) {
					bridgeLog.warn("undo_redo_scrape_failed", { reason: getErrorMessage(e) });
				}
			}, 0);
		}
		if (source === "closeChangeSet" || source === "undo" || source === "redo") scheduleReconcileSummaryBroadcast(`urm_${source}`);
	};
	notifyUndoRedoState = (source) => notify(source, currentUrm);
	const wrap = (methodName) => {
		const orig = proto[methodName];
		if (typeof orig === "function") proto[methodName] = function(...args) {
			bridgeLog.debug("urm_method_called", { methodName });
			const isUndoOrRedo = methodName === "undo" || methodName === "redo";
			const opStart = isUndoOrRedo ? performance.now() : 0;
			const apActiveAtStart = isUndoOrRedo ? isAdvancedPlanViewActive() : false;
			let hadTxChange = false;
			if (isUndoOrRedo) {
				lastUndoRedoSuppressedTransition = false;
				lastUndoRedoHadTxChange = false;
				pendingUndoRedoScope = null;
			}
			const preUndoMcbBudgeted = /* @__PURE__ */ new Map();
			let undoEm = null;
			if (methodName === "undo") {
				markNativeUndoStart();
				isInsideUrmUndo = true;
				pruneExpiredPendingUndoTracking();
				pendingUndoExpiresAt = Date.now() + PENDING_UNDO_TTL_MS;
				try {
					undoEm = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager?.();
					const stack = this?._undoStack;
					const changes = (Array.isArray(stack) && stack.length > 0 ? stack[stack.length - 1] : null)?.changes;
					pendingUndoRedoScope = extractChangesetScope(changes);
					hadTxChange = pendingUndoRedoScope.hadTxChange;
					if (Array.isArray(changes)) for (const ch of changes) {
						const entity = ch?.entity || ch?.newEntity || ch?.oldEntity || ch;
						const eId = getPropertyValue(entity, "entityId") || getPropertyValue(entity, "id") || (typeof ch?.entityId === "string" ? ch.entityId : "");
						const eType = String(ch?.entityType || ch?.type || entity?.entityType || entity?.constructor?.name || "").toLowerCase();
						if (typeof eId === "string" && eId) {
							if (eType.includes("moneymovement") || eType.includes("money_movement")) pendingUndoMovementIds.add(eId);
							else if (eId.startsWith("mcb/")) {
								pendingUndoMcbIds.add(eId);
								if (undoEm && !preUndoMcbBudgeted.has(eId)) {
									const liveMcb = getRecordFromEm(undoEm, "monthlySubCategoryBudget", eId);
									const preVal = liveMcb ? getPropertyValue(liveMcb, "budgeted") : void 0;
									if (typeof preVal === "number") preUndoMcbBudgeted.set(eId, preVal);
								}
							}
						}
					}
				} catch {}
				lastUndoRedoHadTxChange = hadTxChange;
			} else if (methodName === "redo" || methodName === "clearUndoRedoStacks" || methodName === "initialize" || methodName === "closeChangeSet" && !isInsideUrmUndo) {
				if (methodName === "redo") {
					isInsideUrmRedo = true;
					try {
						const redoStack = this?._redoStack;
						pendingUndoRedoScope = extractChangesetScope((Array.isArray(redoStack) && redoStack.length > 0 ? redoStack[redoStack.length - 1] : null)?.changes);
						hadTxChange = pendingUndoRedoScope.hadTxChange;
					} catch {}
					lastUndoRedoHadTxChange = hadTxChange;
				}
				clearNativeUndoState();
			}
			const recordPostUndoStepDeltas = () => {
				if (methodName !== "undo" || !undoEm || preUndoMcbBudgeted.size === 0) return;
				try {
					for (const [mcbId, preVal] of preUndoMcbBudgeted.entries()) {
						const liveMcb = getRecordFromEm(undoEm, "monthlySubCategoryBudget", mcbId);
						const postVal = liveMcb ? getPropertyValue(liveMcb, "budgeted") : void 0;
						if (typeof postVal === "number" && postVal !== preVal) pendingUndoStepDeltas.push({
							mcbId,
							delta: postVal - preVal
						});
					}
				} catch {}
			};
			const finalizeUndoRedo = (ok) => {
				if (methodName === "undo") {
					if (ok) recordPostUndoStepDeltas();
					isInsideUrmUndo = false;
				}
				if (methodName === "redo") isInsideUrmRedo = false;
				if (isUndoOrRedo) bridgeLog.metric("bridge.undo_redo_ms", performance.now() - opStart, {
					action: methodName,
					apActive: apActiveAtStart,
					suppressedTransition: lastUndoRedoSuppressedTransition,
					hadTxChange,
					ok
				});
			};
			let res;
			try {
				res = orig.apply(this, args);
			} catch (err) {
				finalizeUndoRedo(false);
				throw err;
			}
			if (res && typeof res.then === "function") res.then(() => {
				finalizeUndoRedo(true);
				bridgeLog.debug("urm_method_resolved", { methodName });
				notify(methodName, this);
			}, (err) => {
				finalizeUndoRedo(false);
				bridgeLog.error("urm_method_rejected", err, { methodName });
				notify(methodName, this);
			});
			else {
				finalizeUndoRedo(true);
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
					bridgeLog.debug("route_did_change_budget_switch");
					pendingSwitchFetchBudget = "";
					resetBudgetPartitionBridgeState(currentBudget);
					bridgePostMessage({
						namespace: NAMESPACE,
						type: "BUDGET_SWITCH_STARTING",
						payload: { budgetId: currentBudget }
					});
					setTimeout(() => {
						if (pendingSwitchFetchBudget !== currentBudget) handleFetchBudget(currentBudget);
					}, 600);
				}
				const container = document.getElementById("ynab-advanced-plan-container");
				if (container && container.style.visibility === "visible") {
					if (!window.location.hash.includes("advanced") && window.location.pathname.includes("/budget")) {
						const url = new URL(window.location.href);
						url.hash = "advanced";
						window.history.replaceState(null, "", url.toString());
					}
					const contentArea = document.querySelector(".ynab-u.content");
					if (contentArea) {
						contentArea.classList.add("ynab-advanced-plan-active");
						const nativeContent = contentArea.children[0];
						if (nativeContent && nativeContent.id !== "ynab-advanced-plan-container" && nativeContent.id !== "ynab-ap-reconcile-overlay") nativeContent.style.display = "none";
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
				scheduleReconcileSummaryBroadcast("route_did_change");
			});
			routerHooked = true;
			bridgeLog.debug("router_route_did_change_hooked");
		}
	} catch (e) {
		bridgeLog.error("hook_router_transitions_error", e);
	}
}
function tryHookUndoRedo() {
	try {
		const owner = getEmberOwner();
		if (!owner) return;
		hookRouterTransitions();
		const em = (owner.lookup("service:budget")?.budgetViewModel)?.getEntityManager();
		if (!em) {
			bridgeLog.debug("try_hook_undo_redo_no_em");
			return;
		}
		probeEmberCapabilities(owner);
		const urm = em._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em._sharedLibInstance?.undoRedoManager;
		if (!urm) {
			bridgeLog.debug("try_hook_undo_redo_no_urm");
			return;
		}
		hookUndoRedoManager(urm);
	} catch (e) {
		bridgeLog.error("try_hook_undo_redo_error", e);
	}
}
var cachedUtcDateTime = null;
function getUtcDateTimeCtor() {
	if (cachedUtcDateTime) return cachedUtcDateTime;
	const win = window;
	const direct = win.ynab?.utilities?.UTCDateTime || win.UTCDateTime;
	if (direct && (typeof direct.now === "function" || typeof direct.createFromISOString === "function" || typeof direct.createFromDate === "function")) {
		cachedUtcDateTime = direct;
		return cachedUtcDateTime;
	}
	try {
		const req = getWebpackRequire();
		if (req && req.c) for (const modId of Object.keys(req.c)) {
			const exp = req.c[modId]?.exports;
			const candidate = exp?.UTCDateTime || exp?.default?.UTCDateTime || exp;
			if (candidate && candidate !== Date && typeof candidate === "function" && (typeof candidate.now === "function" || typeof candidate.createFromISOString === "function" || typeof candidate.createFromDate === "function")) {
				cachedUtcDateTime = candidate;
				return cachedUtcDateTime;
			}
		}
	} catch {}
	return null;
}
function constructTimestampFromSample(sample, isoNow, nowDate) {
	if (sample === null || sample === void 0) return null;
	if (typeof sample === "string") return {
		kind: "string",
		value: isoNow
	};
	if (sample instanceof Date) return {
		kind: "Date",
		value: nowDate
	};
	if (typeof sample === "object") {
		if (sample._isAMomentObject) {
			const winMoment = window.moment;
			if (typeof winMoment?.utc === "function") return {
				kind: "moment_utc",
				value: winMoment.utc()
			};
			if (typeof sample.clone === "function") try {
				const cloned = sample.clone();
				if (typeof cloned.utc === "function") cloned.utc();
				return {
					kind: "moment_clone",
					value: cloned
				};
			} catch {}
		}
		const ctor = sample.constructor;
		if (ctor && ctor !== Object) {
			const ctorName = ctor.name || "CustomTimestamp";
			try {
				if (typeof ctor.now === "function") return {
					kind: `${ctorName}.now`,
					value: ctor.now()
				};
				if (typeof ctor.createFromISOString === "function") return {
					kind: `${ctorName}.createFromISOString`,
					value: ctor.createFromISOString(isoNow)
				};
				if (typeof ctor.createFromDate === "function") return {
					kind: `${ctorName}.createFromDate`,
					value: ctor.createFromDate(nowDate)
				};
				if (typeof ctor.createFromString === "function") try {
					return {
						kind: `${ctorName}.createFromString`,
						value: ctor.createFromString(isoNow)
					};
				} catch {
					return {
						kind: `${ctorName}.createFromString_ymd`,
						value: ctor.createFromString(isoNow.slice(0, 10), "YYYY-MM-DD")
					};
				}
			} catch {}
		}
	}
	return null;
}
function buildSnoozeTimestampCandidates(em, mcbColl, toDateWithoutTime) {
	const nowDate = /* @__PURE__ */ new Date();
	const isoNow = nowDate.toISOString();
	const todayYmd = isoNow.slice(0, 10);
	const candidates = [];
	const seenSigs = /* @__PURE__ */ new Set();
	const pushCandidate = (cand) => {
		if (!cand || cand.value === null || cand.value === void 0) return;
		const val = cand.value;
		const sig = `${typeof val}:${val?.constructor?.name || ""}:${String(val)}`;
		if (seenSigs.has(sig)) return;
		seenSigs.add(sig);
		candidates.push(cand);
	};
	try {
		const loadedMcbs = getEntitiesFromCollection(mcbColl);
		for (const existing of loadedMcbs) {
			const sample = existing?.goalSnoozedAt ?? existing?.get?.("goalSnoozedAt");
			if (sample !== null && sample !== void 0) {
				pushCandidate(constructTimestampFromSample(sample, isoNow, nowDate));
				break;
			}
		}
	} catch {}
	try {
		const mmColl = em?.budgetSourceCollections?.map?.moneyMovementsCollection;
		const movements = getEntitiesFromCollection(mmColl);
		for (const mm of movements) {
			const sample = mm?.moveStartedAt ?? mm?.moveAcceptedAt ?? mm?.get?.("moveStartedAt") ?? mm?.get?.("moveAcceptedAt");
			if (sample !== null && sample !== void 0) {
				pushCandidate(constructTimestampFromSample(sample, isoNow, nowDate));
				break;
			}
		}
	} catch {}
	const UtcDateTime = getUtcDateTimeCtor();
	if (UtcDateTime) try {
		if (typeof UtcDateTime.now === "function") pushCandidate({
			kind: "UTCDateTime.now",
			value: UtcDateTime.now()
		});
		else if (typeof UtcDateTime.createFromISOString === "function") pushCandidate({
			kind: "UTCDateTime.createFromISOString",
			value: UtcDateTime.createFromISOString(isoNow)
		});
		else if (typeof UtcDateTime.createFromDate === "function") pushCandidate({
			kind: "UTCDateTime.createFromDate",
			value: UtcDateTime.createFromDate(nowDate)
		});
	} catch {}
	pushCandidate({
		kind: "Date",
		value: nowDate
	});
	try {
		const dwt = toDateWithoutTime(todayYmd);
		if (dwt) pushCandidate({
			kind: "DateWithoutTime",
			value: dwt
		});
	} catch {}
	pushCandidate({
		kind: "isoString",
		value: isoNow
	});
	return candidates;
}
function setMcbGoalSnoozedAt(mcb, value) {
	if (typeof mcb.setGoalSnoozedAt === "function") mcb.setGoalSnoozedAt(value);
	else if (typeof mcb.set === "function") mcb.set("goalSnoozedAt", value);
	else mcb.goalSnoozedAt = value;
}
function applySnoozeToMcb(mcb, targetSnoozed, em, mcbColl, toDateWithoutTime) {
	const prevVal = mcb.goalSnoozedAt ?? null;
	if (!targetSnoozed) try {
		setMcbGoalSnoozedAt(mcb, null);
		if (typeof mcb.toServerObject === "function") {
			const srv = mcb.toServerObject();
			if (srv && srv.goal_snoozed_at !== null && srv.goal_snoozed_at !== void 0) throw new Error(`Expected null goal_snoozed_at after unsnooze`);
		}
		if (typeof mcb.isGoalSnoozed === "boolean" && mcb.isGoalSnoozed !== false) throw new Error("Expected isGoalSnoozed to be false after unsnooze");
		bridgeLog.debug("goal_snooze_toggled", {
			targetSnoozed: false,
			candidateKind: "null"
		});
		return;
	} catch (err) {
		try {
			setMcbGoalSnoozedAt(mcb, prevVal);
		} catch {}
		throw err;
	}
	const candidates = buildSnoozeTimestampCandidates(em, mcbColl, toDateWithoutTime);
	for (const cand of candidates) try {
		setMcbGoalSnoozedAt(mcb, cand.value);
		if (typeof mcb.toServerObject === "function") {
			const srv = mcb.toServerObject();
			if (typeof srv?.goal_snoozed_at !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(srv.goal_snoozed_at)) throw new Error(`Invalid serialized goal_snoozed_at for ${cand.kind}`);
		}
		if (typeof mcb.isGoalSnoozed === "boolean" && mcb.isGoalSnoozed !== true) throw new Error(`isGoalSnoozed remained false for ${cand.kind}`);
		bridgeLog.debug("goal_snooze_toggled", {
			targetSnoozed: true,
			candidateKind: cand.kind
		});
		return;
	} catch {
		try {
			setMcbGoalSnoozedAt(mcb, prevVal);
		} catch {}
	}
	try {
		setMcbGoalSnoozedAt(mcb, prevVal);
	} catch {}
	throw new Error("Could not apply valid goalSnoozedAt type without breaking entity serialization");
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
		const isInitialBootWindow = Date.now() - pageSessionStartTime < 3e4;
		const owner = getEmberOwner();
		if (!owner) {
			if (isInitialBootWindow) bridgeLog.warn("bridge.owner_not_ready", { op: "native_batch_write" });
			else bridgeLog.error("bridge.owner_missing", void 0, { op: "native_batch_write" });
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "Ember owner not found",
					retryable: true
				}
			});
			return;
		}
		const budgetSvc = owner.lookup("service:budget");
		if (!budgetSvc) {
			if (isInitialBootWindow) bridgeLog.warn("bridge.budget_service_not_ready", { op: "native_batch_write" });
			else bridgeLog.error("bridge.budget_service_missing", void 0, { op: "native_batch_write" });
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "Budget service not found",
					retryable: true
				}
			});
			return;
		}
		const bvm = budgetSvc.budgetViewModel;
		const em = bvm?.getEntityManager();
		if (!em) {
			if (isInitialBootWindow) bridgeLog.warn("bridge.entity_manager_not_ready", { op: "native_batch_write" });
			else bridgeLog.error("bridge.entity_manager_missing", void 0, { op: "native_batch_write" });
			if (batchId) bridgePostMessage({
				namespace: NAMESPACE,
				type: "APPLY_NATIVE_BATCH_WRITE_ERROR",
				payload: {
					batchId,
					error: "EntityManager not found",
					retryable: true
				}
			});
			return;
		}
		const mcbColl = getCollectionByName(em, "monthlySubCategoryBudgetsCollection");
		const mbColl = getCollectionByName(em, "monthlyBudgetsCollection");
		const mcbs = getEntitiesFromCollection(mcbColl);
		const activeBudgetVersionId = bvm.budgetVersionId || bvm.get?.("budgetVersionId");
		const createdCategories = [];
		const tempToRealCategoryId = /* @__PURE__ */ new Map();
		const touchedCategoryIds = /* @__PURE__ */ new Set();
		const touchedGroupIds = /* @__PURE__ */ new Set();
		let hasTargetOrCategoryChange = false;
		let hasNoteChange = false;
		let hasBudgetOrMonthChange = false;
		let hasCategoryDelete = false;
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
		const changeSetStart = performance.now();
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
							bridgeLog.error("bridge.target_mcb_not_found");
							throw new Error(`Target MCB not found: ${mcbId}`);
						}
						touchedCategoryIds.add(categoryId);
						recordTouchedMonth(monthPrefix);
						hasBudgetOrMonthChange = true;
						sessionEditedMcbs.add(mcbId);
						const rawCurrentBudgeted = target.budgeted;
						const currentBudgetedMilliunits = typeof rawCurrentBudgeted === "number" && Number.isFinite(rawCurrentBudgeted) ? rawCurrentBudgeted : 0;
						if (!previousBudgetedValues.has(mcbId)) previousBudgetedValues.set(mcbId, currentBudgetedMilliunits);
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
							bridgeLog.warn("move_money_helper_fallback", { reason: getErrorMessage(e) });
						}
						if (target.budgeted !== targetBudgetedMilliunits) if (typeof target.set === "function") target.set("budgeted", targetBudgetedMilliunits);
						else target.budgeted = targetBudgetedMilliunits;
						appliedCount++;
					} else if (type === "note") {
						if (note !== void 0 && note !== null && (typeof note !== "string" || note.length > 5e4)) throw new Error("Invalid note payload: expected string <= 50000 chars or null");
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for note update: ${categoryId}`);
						const currentNote = cat.note || null;
						const targetNote = note || null;
						if (currentNote !== targetNote) if (typeof cat.setNote === "function") cat.setNote(targetNote);
						else cat.note = targetNote;
						touchedCategoryIds.add(categoryId);
						hasNoteChange = true;
						appliedCount++;
					} else if (type === "month_note") {
						if (note !== void 0 && note !== null && (typeof note !== "string" || note.length > 5e4)) throw new Error("Invalid month_note payload: expected string <= 50000 chars or null");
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
							bridgeLog.warn("category_editor_fallback", { reason: getErrorMessage(editorErr) });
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
							if (currentlySnoozed !== targetSnoozed) applySnoozeToMcb(mcb, targetSnoozed, em, mcbColl, toDateWithoutTime);
							touchedCategoryIds.add(categoryId);
							recordTouchedMonth(monthPrefix);
							appliedCount++;
						} else throw new Error(`Target MCB not found for snooze: ${mcbId}`);
					} else if (type === "create_category") {
						const groupId = payload.groupId || payload.categoryGroupId || categoryId;
						const rawName = payload.name !== void 0 ? payload.name : payload.categoryName;
						if (rawName !== void 0 && rawName !== null && (typeof rawName !== "string" || rawName.trim().length === 0 || rawName.length > 500)) throw new Error("Invalid category name for create_category");
						const name = typeof rawName === "string" ? rawName : "New Category";
						if (!isSafeEntityId(groupId)) throw new Error(`Invalid groupId for category creation: ${String(groupId)}`);
						const group = em.getMasterCategoryById?.(groupId) || em.getCategoryGroupById?.(groupId);
						if (!group) throw new Error(`Master category group not found for creation: ${groupId}`);
						const subColl = getCollectionByName(em, "subCategoriesCollection") || em.subCategories;
						const existingIds = new Set(getEntitiesFromCollection(subColl).map((s) => s.entityId || s.__entityId || s.id));
						let realCategoryId = null;
						const cvm = budgetSvc?.categoriesViewModel || bvm?.categoriesViewModel;
						if (budgetSvc && typeof budgetSvc.createCategory === "function") {
							const created = budgetSvc.createCategory(group, name);
							realCategoryId = created?.entityId || created?.__entityId || created?.id || created?.subCategory?.entityId || created?.subCategory?.id || null;
						} else if (cvm && typeof cvm.getSubCategoryForCreation === "function" && subColl && typeof subColl.addItem === "function") {
							const subCat = cvm.getSubCategoryForCreation(groupId);
							if (!subCat) throw new Error(`getSubCategoryForCreation returned null for group ${groupId}`);
							if (typeof subCat.setName === "function") subCat.setName(name);
							else if (typeof subCat.set === "function") subCat.set("name", name);
							else subCat.name = name;
							let maxSortable = 0;
							for (const existingSub of getEntitiesFromCollection(subColl)) {
								const mId = getPropertyValue(existingSub, "masterCategoryId") || existingSub?.entities_master_category_id;
								const sIdx = getPropertyValue(existingSub, "sortableIndex");
								if (mId === groupId && typeof sIdx === "number" && sIdx > maxSortable) maxSortable = sIdx;
							}
							const nextSortable = maxSortable + 1e4;
							if (typeof subCat.setSortableIndex === "function") subCat.setSortableIndex(nextSortable);
							else if (typeof subCat.set === "function") subCat.set("sortableIndex", nextSortable);
							else subCat.sortableIndex = nextSortable;
							subColl.addItem(subCat);
							realCategoryId = subCat.entityId || subCat.__entityId || subCat.id || null;
						} else throw new Error("Neither budgetService.createCategory nor categoriesViewModel.getSubCategoryForCreation is available");
						if (!realCategoryId) {
							const matchingSub = getEntitiesFromCollection(getCollectionByName(em, "subCategoriesCollection") || em.subCategories).find((s) => {
								const sid = s.entityId || s.__entityId || s.id;
								return sid && !existingIds.has(sid);
							});
							realCategoryId = matchingSub?.entityId || matchingSub?.__entityId || matchingSub?.id || null;
						}
						if (!realCategoryId) throw new Error(`Failed to resolve created category ID (entity=category, tempCategoryId=${rawCategoryId || "none"})`);
						const rawNote = payload.note;
						if (rawNote !== void 0 && rawNote !== null && (typeof rawNote !== "string" || rawNote.length > 5e4)) throw new Error("Invalid note payload for create_category");
						if (typeof rawNote === "string" && rawNote.length > 0) {
							const createdSub = em.getSubCategoryById?.(realCategoryId);
							if (createdSub) if (typeof createdSub.setNote === "function") createdSub.setNote(rawNote);
							else if (typeof createdSub.set === "function") createdSub.set("note", rawNote);
							else createdSub.note = rawNote;
						}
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
						bridgeLog.debug("category_created");
					} else if (type === "rename_category") {
						const targetName = payload.name;
						if (typeof targetName !== "string" || targetName.trim().length === 0 || targetName.length > 500) throw new Error("Invalid category name for rename_category");
						const cat = em.getSubCategoryById?.(categoryId);
						if (!cat) throw new Error(`Category not found for rename: ${categoryId}`);
						if (cat.name !== targetName) {
							if (typeof cat.setName === "function") cat.setName(targetName);
							else if (typeof cat.set === "function") cat.set("name", targetName);
							else cat.name = targetName;
							bridgeLog.debug("category_renamed");
						}
						touchedCategoryIds.add(categoryId);
						hasTargetOrCategoryChange = true;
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
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug("category_hidden");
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
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug("category_unhidden");
					} else if (type === "delete_category") {
						const cat = em.getSubCategoryById?.(categoryId);
						if (cat) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === "function") try {
								budgetSvc.deleteCategory(cat);
							} catch (e) {
								bridgeLog.warn("delete_category_tombstone_fallback", { reason: getErrorMessage(e) });
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
							else if (typeof cat.deleteRecord === "function") cat.deleteRecord();
							else {
								cat.is_tombstone = true;
								cat.isTombstone = true;
							}
							touchedCategoryIds.add(categoryId);
							hasTargetOrCategoryChange = true;
							hasBudgetOrMonthChange = true;
							hasCategoryDelete = true;
							appliedCount++;
							bridgeLog.debug("category_deleted");
						} else {
							appliedCount++;
							bridgeLog.debug("category_delete_idempotent");
						}
					} else if (type === "rename_master_category") {
						const targetName = payload.name;
						if (typeof targetName !== "string" || targetName.trim().length === 0 || targetName.length > 500) throw new Error("Invalid group name for rename_master_category");
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (!group) throw new Error(`Category group not found for rename: ${categoryId}`);
						if (group.name !== targetName) {
							if (typeof group.setName === "function") group.setName(targetName);
							else if (typeof group.set === "function") group.set("name", targetName);
							else group.name = targetName;
							bridgeLog.debug("group_renamed");
						}
						touchedGroupIds.add(categoryId);
						hasTargetOrCategoryChange = true;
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
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug("group_hidden");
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
						hasTargetOrCategoryChange = true;
						appliedCount++;
						bridgeLog.debug("group_unhidden");
					} else if (type === "delete_master_category") {
						const group = em.getMasterCategoryById?.(categoryId) || em.getCategoryGroupById?.(categoryId);
						if (group) {
							if (budgetSvc && typeof budgetSvc.deleteCategory === "function") try {
								budgetSvc.deleteCategory(group);
							} catch (e) {
								bridgeLog.warn("delete_group_tombstone_fallback", { reason: getErrorMessage(e) });
								group.is_tombstone = true;
								group.isTombstone = true;
							}
							else if (typeof group.deleteRecord === "function") group.deleteRecord();
							else {
								group.is_tombstone = true;
								group.isTombstone = true;
							}
							touchedGroupIds.add(categoryId);
							hasTargetOrCategoryChange = true;
							hasBudgetOrMonthChange = true;
							hasCategoryDelete = true;
							appliedCount++;
							bridgeLog.debug("group_deleted");
						} else {
							appliedCount++;
							bridgeLog.debug("group_delete_idempotent");
						}
					}
				} catch (itemErr) {
					const errMsg = getErrorMessage(itemErr);
					itemErrors.push(errMsg);
					failedItems.push({
						index: itemIndex,
						error: errMsg
					});
					bridgeLog.warn("batch_item_write_error", {
						opType: String(payload?.type ?? ""),
						reason: errMsg
					});
				}
			}
		});
		const changeSetMs = performance.now() - changeSetStart;
		if (appliedCount === 0 && items.length > 0) throw new Error(itemErrors.length > 0 ? itemErrors.join("; ") : "No operations applied in batch");
		if (itemErrors.length > 0) bridgeLog.warn("batch_partial_write", {
			appliedCount,
			totalCount: items.length,
			errorCount: itemErrors.length
		});
		bridgeLog.debug("batch_write_applied", {
			appliedCount,
			totalCount: items.length
		});
		const postWriteDeviceKnowledge = em._sharedLibInstance?.store?._budgetKnowledge?._currentDeviceKnowledge;
		const postWriteBudgetId = capturedBudgetVersionId || activeBudgetVersionId || extractBudgetVersionFromPage();
		if (batchId) bridgePostMessage({
			namespace: NAMESPACE,
			type: "APPLY_NATIVE_BATCH_WRITE_SUCCESS",
			payload: {
				batchId,
				count: appliedCount,
				createdCategories,
				failedItems,
				budgetId: postWriteBudgetId,
				...typeof postWriteDeviceKnowledge === "number" && Number.isFinite(postWriteDeviceKnowledge) ? { deviceKnowledge: postWriteDeviceKnowledge } : {}
			}
		});
		let ackBuildMs = 0;
		let ackMcbsCount = 0;
		if (hasTargetOrCategoryChange || hasNoteChange || hasCategoryDelete) {
			const ackBuildStart = performance.now();
			try {
				const { payload: ackPayload, mcbsCount } = buildScopedEmberAckPayload(em, {
					touchedCategoryIds,
					touchedGroupIds,
					earliestTouchedMonth,
					hasBudgetOrMonthChange,
					hasTargetOrCategoryChange,
					hasNoteChange,
					includeDeletedRtaReadback: hasCategoryDelete,
					source: "native_write_ack",
					activeBudgetVersionId
				});
				ackMcbsCount = mcbsCount;
				if (ackPayload) postBudgetDataResponse(ackPayload);
				ackBuildMs = performance.now() - ackBuildStart;
			} catch (ackErr) {
				ackBuildMs = performance.now() - ackBuildStart;
				bridgeLog.warn("post_write_readback_warning", { reason: getErrorMessage(ackErr) });
			}
		} else lastLocalAck = null;
		bridgeLog.metric("bridge.native_write_ms", changeSetMs, {
			itemCount: items.length,
			appliedCount,
			failedCount: failedItems.length,
			ackBuildMs: Math.round(ackBuildMs * 10) / 10,
			ackMcbs: ackMcbsCount
		});
	} catch (e) {
		const errMsg = getErrorMessage(e);
		bridgeLog.error("bridge.native_write_error", e, { itemCount: items.length });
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
	bridgeLog.debug("auto_tombstone_active");
	try {
		const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
		if (!em) {
			bridgeLog.debug("auto_tombstone_no_em");
			return false;
		}
		const movementsColl = em.budgetSourceCollections?.map?.moneyMovementsCollection;
		const activeMovements = extractListFromCollection(movementsColl).filter((m) => {
			return !(getPropertyValue(m, "isTombstone") === true || getPropertyValue(m, "is_tombstone") === true || m.isTombstone === true || m.isDeleted === true);
		});
		const movementsToTombstone = [];
		const existingMovements = reqData.changed_entities.be_money_movements || [];
		const queuedMovementIds = new Set(existingMovements.map((m) => m?.id).filter((id) => Boolean(id)));
		const now = Date.now();
		pruneExpiredPendingUndoTracking(now);
		const MAX_UNDO_RECENCY_MS = 12e4;
		const movementFields = [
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
		];
		const queueMovementTombstone = (movement) => {
			const serialized = serializeEmberModel(movement, movementFields);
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
				bridgeLog.debug("auto_tombstone_movement");
			}
		};
		if (pendingUndoMovementIds.size > 0) for (const m of activeMovements) {
			const mId = getPropertyValue(m, "entityId") || getPropertyValue(m, "id");
			if (typeof mId === "string" && pendingUndoMovementIds.has(mId)) queueMovementTombstone(m);
		}
		const getMoveTime = (m) => {
			const moveStartedAtStr = getPropertyValue(m, "moveStartedAt") || getPropertyValue(m, "move_started_at");
			return moveStartedAtStr ? new Date(moveStartedAtStr).getTime() : 0;
		};
		const sortNewestFirst = (a, b) => getMoveTime(b) - getMoveTime(a);
		for (const mcb of mcbs) {
			const mcbId = mcb.id;
			const budgetedNew = mcb.budgeted;
			if (typeof budgetedNew !== "number") continue;
			const currentMcb = getRecordFromEm(em, "monthlySubCategoryBudget", mcbId);
			if (!currentMcb) continue;
			const budgetedCurrent = getPropertyValue(currentMcb, "budgeted") || 0;
			const delta = budgetedNew - (previousBudgetedValues.has(mcbId) ? previousBudgetedValues.get(mcbId) : budgetedCurrent);
			previousBudgetedValues.set(mcbId, budgetedNew);
			const stepDeltasForMcb = pendingUndoStepDeltas.filter((s) => s.mcbId === mcbId && s.delta !== 0).map((s) => s.delta);
			const candidateDeltas = stepDeltasForMcb.length > 0 ? stepDeltasForMcb : delta !== 0 ? [delta] : [];
			if (candidateDeltas.length === 0) continue;
			for (const candDelta of candidateDeltas) {
				const targetAmount = Math.abs(candDelta);
				const matchesEndpointAndAmount = (m) => {
					const mId = getPropertyValue(m, "entityId") || getPropertyValue(m, "id");
					if (typeof mId === "string" && queuedMovementIds.has(mId)) return false;
					if ((getPropertyValue(m, "amount") || 0) !== targetAmount) return false;
					if (candDelta < 0) return (getPropertyValue(m, "toMonthlySubcategoryBudgetId") || getPropertyValue(m, "to_entities_monthly_subcategory_budget_id")) === mcbId;
					else return (getPropertyValue(m, "fromMonthlySubcategoryBudgetId") || getPropertyValue(m, "from_entities_monthly_subcategory_budget_id")) === mcbId;
				};
				let matchingMovement = activeMovements.filter((m) => {
					if (!matchesEndpointAndAmount(m)) return false;
					const moveTime = getMoveTime(m);
					return moveTime > 0 && now - moveTime <= MAX_UNDO_RECENCY_MS && now - moveTime >= -5e3;
				}).sort(sortNewestFirst)[0];
				if (!matchingMovement && (sessionEditedMcbs.has(mcbId) || pendingUndoMcbIds.has(mcbId))) matchingMovement = activeMovements.filter((m) => {
					if (!matchesEndpointAndAmount(m)) return false;
					const moveTime = getMoveTime(m);
					if (!moveTime || moveTime < pageSessionStartTime - 5e3 || now - moveTime < -5e3) return false;
					if (capturedActiveUserId) {
						const performedBy = getPropertyValue(m, "performedByUserId");
						if (performedBy && performedBy !== capturedActiveUserId) return false;
					}
					return true;
				}).sort(sortNewestFirst)[0];
				if (matchingMovement) queueMovementTombstone(matchingMovement);
			}
		}
		clearNativeUndoState();
		if (movementsToTombstone.length > 0) {
			if (!reqData.changed_entities.be_money_movements) reqData.changed_entities.be_money_movements = [];
			reqData.changed_entities.be_money_movements.push(...movementsToTombstone);
			return true;
		}
	} catch (e) {
		bridgeLog.warn("auto_tombstone_error", { reason: getErrorMessage(e) });
	}
	return false;
}
var ALLOWED_INBOUND_MESSAGE_TYPES = new Set([
	"PING",
	"PING_BRIDGE",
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
	"NAVIGATE_TO_TRANSACTION",
	"GET_RECONCILE_SUMMARY",
	"NAVIGATE_TO_ACCOUNT",
	"NAVIGATE_TO_ALL_ACCOUNTS",
	"SET_DEBUG_LOGGING"
]);
window.addEventListener("message", (event) => {
	if (event.source !== window || event.origin !== window.location.origin) return;
	if (!event.data || typeof event.data !== "object" || event.data.namespace !== "YNAB_EXT_DELTA_SYNC") return;
	const { type, payload } = event.data;
	if (typeof type !== "string" || !ALLOWED_INBOUND_MESSAGE_TYPES.has(type)) return;
	if (type === "SET_DEBUG_LOGGING") {
		if (payload && typeof payload === "object" && typeof payload.enabled === "boolean") setBridgeDebugLogging(payload.enabled);
		return;
	}
	if (type === "PING" || type === "PING_BRIDGE") bridgePostMessage({
		namespace: NAMESPACE,
		type: "PAGE_SCRIPT_READY"
	});
	else if (type === "ACTIVATED") {
		const liveSched = getScheduledEntitiesFromEmber();
		if (liveSched) {
			const schedFp = computeScheduledFingerprint(liveSched.scheduledTransactions, liveSched.scheduledSubtransactions);
			if (schedFp !== lastPostedScheduledFingerprint) {
				lastPostedScheduledFingerprint = schedFp;
				const activeBudget = capturedBudgetVersionId || extractBudgetVersionFromPage();
				postBudgetDataResponse({
					budgetVersionId: activeBudget,
					budgetId: capturedBudgetId || activeBudget,
					activeUserId: capturedActiveUserId,
					syncType: "delta",
					source: "activated_scheduled_sync",
					scheduledTransactions: liveSched.scheduledTransactions,
					scheduledSubtransactions: liveSched.scheduledSubtransactions,
					isFullScheduledSnapshot: true
				});
			}
		}
	} else if (type === "FETCH_BUDGET") {
		const rawBudgetId = payload?.budgetId;
		const rawWm = payload?.backfillWatermark;
		let parsedWatermark = void 0;
		if (rawWm === null) parsedWatermark = null;
		else if (rawWm && typeof rawWm === "object" && typeof rawWm.serverKnowledge === "number" && Number.isFinite(rawWm.serverKnowledge) && rawWm.serverKnowledge > 0 && typeof rawWm.txCount === "number" && Number.isFinite(rawWm.txCount) && rawWm.txCount >= 0 && typeof rawWm.subTxCount === "number" && Number.isFinite(rawWm.subTxCount) && rawWm.subTxCount >= 0 && typeof rawWm.mcbCount === "number" && Number.isFinite(rawWm.mcbCount) && rawWm.mcbCount >= 0) {
			const wmBudgetId = (typeof rawWm.budgetId === "string" && isValidBudgetId(rawWm.budgetId) ? rawWm.budgetId : "") || (typeof rawBudgetId === "string" && isValidBudgetId(rawBudgetId) ? rawBudgetId : "") || extractBudgetVersionFromPage();
			if (wmBudgetId) parsedWatermark = {
				budgetId: wmBudgetId,
				serverKnowledge: rawWm.serverKnowledge,
				txCount: rawWm.txCount,
				subTxCount: rawWm.subTxCount,
				mcbCount: rawWm.mcbCount
			};
		}
		if (rawBudgetId !== void 0 && rawBudgetId !== null && rawBudgetId !== "") {
			if (!isValidBudgetId(rawBudgetId)) {
				bridgeLog.warn("fetch_budget_invalid_id");
				return;
			}
			handleFetchBudget(rawBudgetId, parsedWatermark);
		} else handleFetchBudget(void 0, parsedWatermark);
	} else if (type === "BUDGET_SWITCH_STARTING") {
		const rawBudgetId = payload?.budgetId;
		if (rawBudgetId !== void 0 && rawBudgetId !== null && rawBudgetId !== "") {
			if (!isValidBudgetId(rawBudgetId)) {
				bridgeLog.warn("budget_switch_invalid_id");
				return;
			}
		}
		const newBudgetId = (isValidBudgetId(rawBudgetId) ? rawBudgetId : "") || extractBudgetVersionFromPage();
		if (newBudgetId && isValidBudgetId(newBudgetId)) if (capturedBudgetId && newBudgetId !== capturedBudgetId) {
			bridgeLog.debug("budget_switch_starting");
			pendingSwitchFetchBudget = "";
			resetBudgetPartitionBridgeState(newBudgetId);
			setTimeout(() => {
				if (pendingSwitchFetchBudget !== newBudgetId) handleFetchBudget(newBudgetId);
			}, 600);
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
			if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) document.activeElement.blur();
			const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.undo === "function") {
				while (urm._undoStack && urm._undoStack.length > 0) {
					const latest = urm._undoStack[urm._undoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) {
						bridgeLog.debug("pop_empty_undo_changeset");
						urm._undoStack.pop();
					} else break;
				}
				urm.undo();
			}
		} catch (e) {
			bridgeLog.error("native_undo_error", e);
		}
	} else if (type === "TRIGGER_NATIVE_REDO") {
		tryHookUndoRedo();
		clearNativeUndoState();
		try {
			if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement) document.activeElement.blur();
			const em = getEmberOwner()?.lookup("service:budget")?.budgetViewModel?.getEntityManager();
			const urm = em?._sharedLibInstance?.getUndoRedoManager ? em._sharedLibInstance.getUndoRedoManager() : em?._sharedLibInstance?.undoRedoManager;
			if (urm && typeof urm.redo === "function") {
				while (urm._redoStack && urm._redoStack.length > 0) {
					const latest = urm._redoStack[urm._redoStack.length - 1];
					if (!latest.changes || latest.changes.length === 0) {
						bridgeLog.debug("pop_empty_redo_changeset");
						urm._redoStack.pop();
					} else break;
				}
				urm.redo();
			}
		} catch (e) {
			bridgeLog.error("native_redo_error", e);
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
		if (targetMonth !== void 0 && targetMonth !== null && targetMonth !== "") if (!isSafeMonthParam(targetMonth)) bridgeLog.warn("trigger_native_refresh_invalid_month");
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
			bridgeLog.warn("navigate_to_tx_invalid_payload");
			return;
		}
		navigateToTransaction(accountId ?? "", transactionId);
	} else if (type === "GET_RECONCILE_SUMMARY") scheduleReconcileSummaryBroadcast("requested", true);
	else if (type === "NAVIGATE_TO_ACCOUNT") {
		const accountId = payload?.accountId;
		if (!isValidBudgetId(accountId)) {
			bridgeLog.warn("navigate_to_account_invalid_payload");
			return;
		}
		navigateToAccount(accountId);
	} else if (type === "NAVIGATE_TO_ALL_ACCOUNTS") navigateToAllAccounts();
});
bridgePostMessage({
	namespace: NAMESPACE,
	type: "PAGE_SCRIPT_READY"
});
[
	1e3,
	3e3,
	6e3,
	1e4
].forEach((delay) => {
	const t = setTimeout(() => {
		tryHookUndoRedo();
		if (delay >= 3e3) triggerSocReconciliation("periodic_watchdog");
	}, delay);
	watchdogTimers.push(t);
});
//#endregion
