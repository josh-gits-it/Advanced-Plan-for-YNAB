import { browser } from '$app/environment';
import { createLogger, setDebugLogging } from './logger';
import { telemetryService } from './telemetry';

const log = createLogger('settings');
const DEFAULT_COLLECTOR_URL = 'http://127.0.0.1:47321/ingest';
const BRIDGE_NAMESPACE = 'YNAB_EXT_DELTA_SYNC';
const SAFE_ENTITY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type RtaDisplayMode = 'both' | 'rta-only' | 'rollover-only';
export type ExcludedAccountsByBudget = Record<string, string[]>;

export function sanitizeExcludedAccountsByBudget(raw: unknown): ExcludedAccountsByBudget {
	const result: ExcludedAccountsByBudget = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
	const entries = Object.entries(raw as Record<string, unknown>);
	for (const [rawBudgetId, rawIds] of entries) {
		const budgetId = rawBudgetId.trim();
		if (!budgetId || FORBIDDEN_KEYS.has(budgetId) || !SAFE_ENTITY_ID_RE.test(budgetId)) continue;
		if (!Array.isArray(rawIds)) continue;
		const seen = new Set<string>();
		const cleanIds: string[] = [];
		for (const rawId of rawIds) {
			if (typeof rawId !== 'string') continue;
			const id = rawId.trim();
			if (!id || FORBIDDEN_KEYS.has(id) || !SAFE_ENTITY_ID_RE.test(id) || seen.has(id)) continue;
			seen.add(id);
			cleanIds.push(id);
		}
		if (cleanIds.length > 0) {
			result[budgetId] = cleanIds;
		}
	}
	return result;
}

export type SettingKeyMap = {
	rtaDisplay: RtaDisplayMode;
	enableScheduledInActivity: boolean;
	scheduledProjectionMonths: number;
	showReconcileIndicator: boolean;
	enableBulkReconcile: boolean;
	reconcileIncludeTracking: boolean;
	reconcileExcludedAccountIds: ExcludedAccountsByBudget;
	debugLogging: boolean;
	telemetryEnabled: boolean;
	telemetryCollectorUrl: string;
};

const LOCAL_SETTING_KEYS = new Set<keyof SettingKeyMap>([
	'debugLogging',
	'telemetryEnabled',
	'telemetryCollectorUrl'
]);

class SettingsService {
	rtaDisplay = $state<RtaDisplayMode>('both');
	enableScheduledInActivity = $state<boolean>(false);
	scheduledProjectionMonths = $state<number>(3);
	showReconcileIndicator = $state<boolean>(true);
	enableBulkReconcile = $state<boolean>(true);
	reconcileIncludeTracking = $state<boolean>(false);
	reconcileExcludedAccountIds = $state<ExcludedAccountsByBudget>({});
	debugLogging = $state<boolean>(false);
	telemetryEnabled = $state<boolean>(false);
	telemetryCollectorUrl = $state<string>(DEFAULT_COLLECTOR_URL);
	isLoaded = $state<boolean>(false);

	constructor() {
		if (browser) {
			this.load();
			this.listen();
		}
	}

	private applyDiagnosticsState() {
		const isDev = Boolean(import.meta.env?.DEV);
		setDebugLogging(this.debugLogging || isDev);
		telemetryService.setEnabled(this.telemetryEnabled);
	}

	private notifyBridgeDebugLogging(enabled: boolean) {
		if (
			typeof window === 'undefined' ||
			!window.location?.origin ||
			window.location.origin === 'null'
		) {
			return;
		}
		window.postMessage(
			{
				namespace: BRIDGE_NAMESPACE,
				type: 'SET_DEBUG_LOGGING',
				originator: 'content',
				payload: { enabled }
			},
			window.location.origin
		);
	}

	private async load() {
		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
			try {
				const result = await chrome.storage.sync.get({
					rtaDisplay: 'both',
					enableScheduledInActivity: false,
					scheduledProjectionMonths: 3,
					showReconcileIndicator: true,
					enableBulkReconcile: true,
					reconcileIncludeTracking: false,
					reconcileExcludedAccountIds: {}
				});
				this.rtaDisplay = result.rtaDisplay as RtaDisplayMode;
				this.enableScheduledInActivity = !!result.enableScheduledInActivity;
				this.scheduledProjectionMonths = Number(result.scheduledProjectionMonths ?? 3);
				this.showReconcileIndicator = result.showReconcileIndicator !== false;
				this.enableBulkReconcile = result.enableBulkReconcile !== false;
				this.reconcileIncludeTracking = Boolean(result.reconcileIncludeTracking);
				this.reconcileExcludedAccountIds = sanitizeExcludedAccountsByBudget(
					result.reconcileExcludedAccountIds
				);
			} catch (e) {
				log.error('settings.sync_load_failed', e);
				this.loadSyncFallback();
			}
		} else {
			this.loadSyncFallback();
		}

		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
			try {
				const localResult = await chrome.storage.local.get({
					debugLogging: false,
					telemetryEnabled: false,
					telemetryCollectorUrl: DEFAULT_COLLECTOR_URL
				});
				this.debugLogging = Boolean(localResult.debugLogging);
				this.telemetryEnabled = Boolean(localResult.telemetryEnabled);
				this.telemetryCollectorUrl =
					typeof localResult.telemetryCollectorUrl === 'string' &&
					localResult.telemetryCollectorUrl.length > 0
						? localResult.telemetryCollectorUrl
						: DEFAULT_COLLECTOR_URL;
			} catch (e) {
				log.error('settings.local_load_failed', e);
				this.loadLocalFallback();
			}
		} else {
			this.loadLocalFallback();
		}

		this.applyDiagnosticsState();
		this.isLoaded = true;
	}

	private loadSyncFallback() {
		if (typeof localStorage === 'undefined') return;
		const rta = localStorage.getItem('ynab_settings_rta_display');
		if (rta) {
			this.rtaDisplay = rta as RtaDisplayMode;
		}
		const sched = localStorage.getItem('ynab_settings_scheduled_activity');
		if (sched) {
			this.enableScheduledInActivity = sched === 'true';
		}
		const proj = localStorage.getItem('ynab_settings_scheduled_projection_months');
		if (proj) {
			this.scheduledProjectionMonths = Number(proj);
		}
		const showRec = localStorage.getItem('ynab_settings_show_reconcile_indicator');
		if (showRec !== null) {
			this.showReconcileIndicator = showRec === 'true';
		}
		const bulkRec = localStorage.getItem('ynab_settings_enable_bulk_reconcile');
		if (bulkRec !== null) {
			this.enableBulkReconcile = bulkRec === 'true';
		}
		const incTracking = localStorage.getItem('ynab_settings_reconcile_include_tracking');
		if (incTracking !== null) {
			this.reconcileIncludeTracking = incTracking === 'true';
		}
		const excludedRaw = localStorage.getItem('ynab_settings_reconcile_excluded_accounts');
		if (excludedRaw) {
			try {
				this.reconcileExcludedAccountIds = sanitizeExcludedAccountsByBudget(
					JSON.parse(excludedRaw)
				);
			} catch {
				this.reconcileExcludedAccountIds = {};
			}
		}
	}

	private loadLocalFallback() {
		if (typeof localStorage === 'undefined') return;
		const debug = localStorage.getItem('ynab_settings_debug_logging');
		if (debug !== null) {
			this.debugLogging = debug === 'true';
		}
		const telemetry = localStorage.getItem('ynab_settings_telemetry_enabled');
		if (telemetry !== null) {
			this.telemetryEnabled = telemetry === 'true';
		}
		const collectorUrl = localStorage.getItem('ynab_settings_telemetry_collector_url');
		if (collectorUrl) {
			this.telemetryCollectorUrl = collectorUrl;
		}
	}

	private listen() {
		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
			chrome.storage.onChanged.addListener((changes, areaName) => {
				if (areaName === 'sync') {
					if (changes.rtaDisplay) {
						this.rtaDisplay = changes.rtaDisplay.newValue as RtaDisplayMode;
					}
					if (changes.enableScheduledInActivity) {
						this.enableScheduledInActivity = Boolean(changes.enableScheduledInActivity.newValue);
					}
					if (changes.scheduledProjectionMonths) {
						this.scheduledProjectionMonths = Number(changes.scheduledProjectionMonths.newValue);
					}
					if (changes.showReconcileIndicator) {
						this.showReconcileIndicator = changes.showReconcileIndicator.newValue !== false;
					}
					if (changes.enableBulkReconcile) {
						this.enableBulkReconcile = changes.enableBulkReconcile.newValue !== false;
					}
					if (changes.reconcileIncludeTracking) {
						this.reconcileIncludeTracking = Boolean(changes.reconcileIncludeTracking.newValue);
					}
					if (changes.reconcileExcludedAccountIds) {
						this.reconcileExcludedAccountIds = sanitizeExcludedAccountsByBudget(
							changes.reconcileExcludedAccountIds.newValue
						);
					}
				} else if (areaName === 'local') {
					let diagnosticsChanged = false;
					if (changes.debugLogging) {
						this.debugLogging = Boolean(changes.debugLogging.newValue);
						diagnosticsChanged = true;
						this.notifyBridgeDebugLogging(this.debugLogging || Boolean(import.meta.env?.DEV));
					}
					if (changes.telemetryEnabled) {
						this.telemetryEnabled = Boolean(changes.telemetryEnabled.newValue);
						diagnosticsChanged = true;
					}
					if (changes.telemetryCollectorUrl) {
						this.telemetryCollectorUrl =
							typeof changes.telemetryCollectorUrl.newValue === 'string' &&
							changes.telemetryCollectorUrl.newValue.length > 0
								? changes.telemetryCollectorUrl.newValue
								: DEFAULT_COLLECTOR_URL;
					}
					if (diagnosticsChanged) {
						this.applyDiagnosticsState();
					}
				}
			});
		}
	}

	async saveSetting<K extends keyof SettingKeyMap>(key: K, value: SettingKeyMap[K]) {
		// Update reactive state
		if (key === 'rtaDisplay') {
			this.rtaDisplay = value as RtaDisplayMode;
		} else if (key === 'enableScheduledInActivity') {
			this.enableScheduledInActivity = value as boolean;
		} else if (key === 'scheduledProjectionMonths') {
			this.scheduledProjectionMonths = Number(value);
		} else if (key === 'showReconcileIndicator') {
			this.showReconcileIndicator = Boolean(value);
		} else if (key === 'enableBulkReconcile') {
			this.enableBulkReconcile = Boolean(value);
		} else if (key === 'reconcileIncludeTracking') {
			this.reconcileIncludeTracking = Boolean(value);
		} else if (key === 'reconcileExcludedAccountIds') {
			this.reconcileExcludedAccountIds = sanitizeExcludedAccountsByBudget(value);
			value = this.reconcileExcludedAccountIds as SettingKeyMap[K];
		} else if (key === 'debugLogging') {
			this.debugLogging = Boolean(value);
			const effectiveDebug = this.debugLogging || Boolean(import.meta.env?.DEV);
			setDebugLogging(effectiveDebug);
			this.notifyBridgeDebugLogging(effectiveDebug);
		} else if (key === 'telemetryEnabled') {
			this.telemetryEnabled = Boolean(value);
			telemetryService.setEnabled(this.telemetryEnabled);
		} else if (key === 'telemetryCollectorUrl') {
			this.telemetryCollectorUrl = String(value || DEFAULT_COLLECTOR_URL);
		}

		const isLocalKey = LOCAL_SETTING_KEYS.has(key);
		const storageArea =
			typeof chrome !== 'undefined' && chrome.storage
				? isLocalKey
					? chrome.storage.local
					: chrome.storage.sync
				: undefined;

		if (storageArea) {
			try {
				await storageArea.set({ [key]: value });
			} catch (e) {
				log.error('settings.save_failed', e, { key });
				this.saveFallback(key, value);
			}
		} else {
			this.saveFallback(key, value);
		}
	}

	private saveFallback(
		key: string,
		value: RtaDisplayMode | boolean | number | string | ExcludedAccountsByBudget
	) {
		if (typeof localStorage === 'undefined') return;
		if (key === 'rtaDisplay') {
			localStorage.setItem('ynab_settings_rta_display', String(value));
		} else if (key === 'enableScheduledInActivity') {
			localStorage.setItem('ynab_settings_scheduled_activity', String(value));
		} else if (key === 'scheduledProjectionMonths') {
			localStorage.setItem('ynab_settings_scheduled_projection_months', String(value));
		} else if (key === 'showReconcileIndicator') {
			localStorage.setItem('ynab_settings_show_reconcile_indicator', String(value));
		} else if (key === 'enableBulkReconcile') {
			localStorage.setItem('ynab_settings_enable_bulk_reconcile', String(value));
		} else if (key === 'reconcileIncludeTracking') {
			localStorage.setItem('ynab_settings_reconcile_include_tracking', String(value));
		} else if (key === 'reconcileExcludedAccountIds') {
			localStorage.setItem(
				'ynab_settings_reconcile_excluded_accounts',
				JSON.stringify(sanitizeExcludedAccountsByBudget(value))
			);
		} else if (key === 'debugLogging') {
			localStorage.setItem('ynab_settings_debug_logging', String(value));
		} else if (key === 'telemetryEnabled') {
			localStorage.setItem('ynab_settings_telemetry_enabled', String(value));
		} else if (key === 'telemetryCollectorUrl') {
			localStorage.setItem('ynab_settings_telemetry_collector_url', String(value));
		}
	}

	getExcludedReconcileAccountIds(budgetId: string): string[] {
		const id = budgetId.trim();
		if (!id || FORBIDDEN_KEYS.has(id) || !SAFE_ENTITY_ID_RE.test(id)) return [];
		return this.reconcileExcludedAccountIds[id] ?? [];
	}

	isAccountExcludedFromReconcileDefault(budgetId: string, accountId: string): boolean {
		const excluded = this.getExcludedReconcileAccountIds(budgetId);
		return excluded.includes(accountId.trim());
	}

	async setAccountExcludedFromReconcileDefault(
		budgetId: string,
		accountId: string,
		excluded: boolean
	): Promise<void> {
		const cleanBudgetId = budgetId.trim();
		const cleanAccountId = accountId.trim();
		if (
			!cleanBudgetId ||
			!cleanAccountId ||
			FORBIDDEN_KEYS.has(cleanBudgetId) ||
			FORBIDDEN_KEYS.has(cleanAccountId) ||
			!SAFE_ENTITY_ID_RE.test(cleanBudgetId) ||
			!SAFE_ENTITY_ID_RE.test(cleanAccountId)
		) {
			return;
		}
		const current = this.getExcludedReconcileAccountIds(cleanBudgetId);
		const nextSet = new Set(current);
		if (excluded) {
			nextSet.add(cleanAccountId);
		} else {
			nextSet.delete(cleanAccountId);
		}
		const nextMap: ExcludedAccountsByBudget = { ...this.reconcileExcludedAccountIds };
		if (nextSet.size > 0) {
			nextMap[cleanBudgetId] = Array.from(nextSet);
		} else {
			delete nextMap[cleanBudgetId];
		}
		await this.saveSetting('reconcileExcludedAccountIds', nextMap);
	}
}

export const settingsService = new SettingsService();
