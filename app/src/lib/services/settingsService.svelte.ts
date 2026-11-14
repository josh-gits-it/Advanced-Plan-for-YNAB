import { browser } from '$app/environment';

export type RtaDisplayMode = 'both' | 'rta-only' | 'rollover-only';

class SettingsService {
	rtaDisplay = $state<RtaDisplayMode>('both');
	enableScheduledInActivity = $state<boolean>(false);
	scheduledProjectionMonths = $state<number>(3);
	isLoaded = $state<boolean>(false);

	constructor() {
		if (browser) {
			this.load();
			this.listen();
		}
	}

	private async load() {
		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
			try {
				const result = await chrome.storage.sync.get({
					rtaDisplay: 'both',
					enableScheduledInActivity: false,
					scheduledProjectionMonths: 3
				});
				this.rtaDisplay = result.rtaDisplay as RtaDisplayMode;
				this.enableScheduledInActivity = !!result.enableScheduledInActivity;
				this.scheduledProjectionMonths = Number(result.scheduledProjectionMonths ?? 3);
			} catch (e) {
				console.error('[SettingsService] Failed to load settings from chrome.storage.sync:', e);
				this.loadFallback();
			}
		} else {
			this.loadFallback();
		}
		this.isLoaded = true;
	}

	private loadFallback() {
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
				}
			});
		}
	}

	async saveSetting<
		K extends keyof {
			rtaDisplay: RtaDisplayMode;
			enableScheduledInActivity: boolean;
			scheduledProjectionMonths: number;
		}
	>(
		key: K,
		value: {
			rtaDisplay: RtaDisplayMode;
			enableScheduledInActivity: boolean;
			scheduledProjectionMonths: number;
		}[K]
	) {
		// Update reactive state
		if (key === 'rtaDisplay') {
			this.rtaDisplay = value as RtaDisplayMode;
		} else if (key === 'enableScheduledInActivity') {
			this.enableScheduledInActivity = value as boolean;
		} else if (key === 'scheduledProjectionMonths') {
			this.scheduledProjectionMonths = Number(value);
		}

		if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
			try {
				await chrome.storage.sync.set({ [key]: value });
			} catch (e) {
				console.error(`[SettingsService] Failed to save setting ${key} to chrome.storage.sync:`, e);
				this.saveFallback(key, value);
			}
		} else {
			this.saveFallback(key, value);
		}
	}

	private saveFallback(key: string, value: RtaDisplayMode | boolean | number) {
		if (key === 'rtaDisplay') {
			localStorage.setItem('ynab_settings_rta_display', String(value));
		} else if (key === 'enableScheduledInActivity') {
			localStorage.setItem('ynab_settings_scheduled_activity', String(value));
		} else if (key === 'scheduledProjectionMonths') {
			localStorage.setItem('ynab_settings_scheduled_projection_months', String(value));
		}
	}
}

export const settingsService = new SettingsService();
