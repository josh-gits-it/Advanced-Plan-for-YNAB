// app/src/lib/services/telemetry.ts
// Isolated-world telemetry aggregator, sanitizer, and service-worker transport.
// IMPORTANT: Never import this module from page_script.ts or extension/bridge/*.

import { generateUUID } from '$lib/utils';

export type TelemetryKind = 'error' | 'warn' | 'metric' | 'event';
export type TelemetryWorld = 'content' | 'page' | 'background';
export type TelemetryPrimitive = string | number | boolean | null;

export interface TelemetryErrorInfo {
	name: string;
	message: string;
	stack?: string;
}

export interface TelemetryEvent {
	id: string;
	ts: number;
	sessionId: string;
	extVersion: string;
	world: TelemetryWorld;
	kind: TelemetryKind;
	scope: string;
	name: string;
	value?: number;
	error?: TelemetryErrorInfo;
	meta?: Record<string, TelemetryPrimitive>;
}

export interface TelemetryStatus {
	enabled: boolean;
	collectorUrl: string;
	bufferCount: number;
	unsentCount: number;
	lastFlushTs: number | null;
	lastFlushStatus: 'ok' | 'offline' | 'disabled' | 'idle';
}

export interface RecordTelemetryInput {
	id?: string;
	ts?: number;
	world: TelemetryWorld;
	kind: TelemetryKind;
	scope: string;
	name: string;
	value?: number;
	error?: TelemetryErrorInfo;
	meta?: Record<string, unknown>;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const YNAB_URL_RE = /https:\/\/app\.ynab\.com[^\s)"']*/gi;
const EXT_ORIGIN_RE = /chrome-extension:\/\/[a-z]{32}\//gi;

const ALLOWED_KINDS = new Set<TelemetryKind>(['error', 'warn', 'metric', 'event']);
const RATE_WINDOW_MS = 10_000;
const MAX_EVENTS_PER_WINDOW = 40;
const MAX_URGENT_EVENTS_PER_WINDOW = 60;
const MAX_BRIDGE_URGENT_EVENTS_PER_WINDOW = 25;
const DEDUPE_WINDOW_MS = 5_000;
const MAX_DEDUPE_ENTRIES = 256;
const MAX_META_KEYS = 12;
const MAX_RING_BUFFER = 200;
const BATCH_FLUSH_SIZE = 10;
const BATCH_FLUSH_MS = 2_000;
const MAX_LONG_TASKS_PER_SESSION = 30;

export function scrubTelemetryText(input: string, maxLen = 300): string {
	const scrubbed = String(input)
		.replace(UUID_RE, '<uuid>')
		.replace(YNAB_URL_RE, '<ynab-url>')
		.replace(EXT_ORIGIN_RE, 'ext://');
	if (scrubbed.length <= maxLen) return scrubbed;
	return scrubbed.slice(0, maxLen) + '...';
}

export function sanitizeTelemetryMeta(
	meta?: Record<string, unknown>
): Record<string, TelemetryPrimitive> | undefined {
	if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined;
	const clean: Record<string, TelemetryPrimitive> = {};
	let count = 0;
	for (const [key, val] of Object.entries(meta)) {
		if (count >= MAX_META_KEYS) break;
		if (!key || key.length > 48) continue;
		if (val === null) {
			clean[key] = null;
			count++;
		} else if (typeof val === 'boolean') {
			clean[key] = val;
			count++;
		} else if (typeof val === 'number') {
			if (Number.isFinite(val)) {
				clean[key] = Math.round(val * 1000) / 1000;
				count++;
			}
		} else if (typeof val === 'string') {
			clean[key] = scrubTelemetryText(val, 120);
			count++;
		}
	}
	return count > 0 ? clean : undefined;
}

export function sanitizeTelemetryError(err: unknown): TelemetryErrorInfo {
	if (err instanceof Error) {
		const name = scrubTelemetryText(err.name || 'Error', 64);
		const message = scrubTelemetryText(err.message || 'Unknown error', 300);
		let stack: string | undefined;
		if (typeof err.stack === 'string' && err.stack.length > 0) {
			const lines = err.stack
				.split('\n')
				.slice(0, 5)
				.map((line) => scrubTelemetryText(line.trim(), 200))
				.filter(Boolean);
			if (lines.length > 0) {
				stack = lines.join('\n');
			}
		}
		return stack ? { name, message, stack } : { name, message };
	}

	if (err && typeof err === 'object') {
		const obj = err as { name?: unknown; message?: unknown; stack?: unknown };
		const name =
			typeof obj.name === 'string' && obj.name ? scrubTelemetryText(obj.name, 64) : 'Error';
		const message =
			typeof obj.message === 'string' && obj.message
				? scrubTelemetryText(obj.message, 300)
				: scrubTelemetryText(String(err), 300);
		let stack: string | undefined;
		if (typeof obj.stack === 'string' && obj.stack.length > 0) {
			const lines = obj.stack
				.split('\n')
				.slice(0, 5)
				.map((line) => scrubTelemetryText(line.trim(), 200))
				.filter(Boolean);
			if (lines.length > 0) {
				stack = lines.join('\n');
			}
		}
		return stack ? { name, message, stack } : { name, message };
	}

	return {
		name: 'Error',
		message: scrubTelemetryText(err === undefined ? 'Unknown error' : String(err), 300)
	};
}

export function bucketCount(count: number, thresholds: number[]): string {
	if (!Number.isFinite(count) || count < 0 || thresholds.length === 0) {
		return '0';
	}
	const sorted = [...thresholds].sort((a, b) => a - b);
	let lower = 0;
	for (const upper of sorted) {
		if (count <= upper) {
			return lower === upper ? String(lower) : `${lower}-${upper}`;
		}
		lower = upper + 1;
	}
	return `${lower}+`;
}

function hasExtensionRuntime(): boolean {
	return (
		typeof chrome !== 'undefined' &&
		Boolean(chrome.runtime) &&
		typeof chrome.runtime.sendMessage === 'function'
	);
}

const DEFAULT_STATUS: TelemetryStatus = {
	enabled: false,
	collectorUrl: 'http://127.0.0.1:47321/ingest',
	bufferCount: 0,
	unsentCount: 0,
	lastFlushTs: null,
	lastFlushStatus: 'idle'
};

export class TelemetryService {
	private readonly sessionId: string;
	private readonly extVersion: string;
	private enabled = false;
	private ringBuffer: TelemetryEvent[] = [];
	private pendingQueue: TelemetryEvent[] = [];
	private flushTimer: ReturnType<typeof setTimeout> | null = null;
	private recentWindowTs: number[] = [];
	private recentUrgentWindowTs: number[] = [];
	private recentBridgeUrgentWindowTs: number[] = [];
	private recentDedupeMap = new Map<string, number>();
	private longTaskObserver: PerformanceObserver | null = null;
	private longTaskCount = 0;
	private longTaskWindowTs: number[] = [];
	private errorListenersInstalled = false;
	private visibilityListenerInstalled = false;
	private readonly boundHandleVisibilityChange = () => {
		if (typeof document !== 'undefined' && document.hidden && this.pendingQueue.length > 0) {
			void this.flushPendingToBackground();
		}
	};
	private readonly boundHandleWindowError = (event: ErrorEvent) => {
		const filename = typeof event.filename === 'string' ? event.filename : '';
		const stack =
			event.error instanceof Error && typeof event.error.stack === 'string'
				? event.error.stack
				: '';
		if (!filename.includes('chrome-extension://') && !stack.includes('chrome-extension://')) {
			return;
		}
		this.record({
			world: 'content',
			kind: 'error',
			scope: 'runtime',
			name: 'runtime.uncaught_error',
			error: sanitizeTelemetryError(event.error || event.message),
			meta: {
				lineno: typeof event.lineno === 'number' ? event.lineno : 0
			}
		});
	};
	private readonly boundHandleUnhandledRejection = (event: PromiseRejectionEvent) => {
		const reason = event.reason;
		const stack = reason instanceof Error && typeof reason.stack === 'string' ? reason.stack : '';
		if (!stack.includes('chrome-extension://')) {
			return;
		}
		this.record({
			world: 'content',
			kind: 'error',
			scope: 'runtime',
			name: 'runtime.unhandled_rejection',
			error: sanitizeTelemetryError(reason)
		});
	};

	constructor() {
		this.sessionId = generateUUID();
		this.extVersion =
			typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0';
	}

	setEnabled(enabled: boolean): void {
		this.enabled = Boolean(enabled);
	}

	isEnabled(): boolean {
		return this.enabled;
	}

	getRecentEvents(): TelemetryEvent[] {
		return [...this.ringBuffer];
	}

	resetForTests(): void {
		if (this.flushTimer !== null) {
			clearTimeout(this.flushTimer);
			this.flushTimer = null;
		}
		this.ringBuffer = [];
		this.pendingQueue = [];
		this.recentWindowTs = [];
		this.recentUrgentWindowTs = [];
		this.recentBridgeUrgentWindowTs = [];
		this.recentDedupeMap.clear();
		this.longTaskCount = 0;
		this.longTaskWindowTs = [];
		this.enabled = true;
	}

	private allowEvent(
		kind: TelemetryKind,
		scope: string,
		name: string,
		errorMsg?: string,
		fromBridge = false
	): boolean {
		const now = Date.now();

		// 1. Dedupe identical non-metric events within 5 seconds (bounded to MAX_DEDUPE_ENTRIES via FIFO)
		if (kind !== 'metric') {
			const dedupeKey = `${scope}:${name}:${errorMsg ?? ''}`;
			const prevTs = this.recentDedupeMap.get(dedupeKey);
			if (prevTs !== undefined && now - prevTs < DEDUPE_WINDOW_MS) {
				return false;
			}
			if (prevTs !== undefined) {
				this.recentDedupeMap.delete(dedupeKey);
			}
			this.recentDedupeMap.set(dedupeKey, now);
			if (this.recentDedupeMap.size > MAX_DEDUPE_ENTRIES) {
				for (const [k, t] of this.recentDedupeMap.entries()) {
					if (now - t >= DEDUPE_WINDOW_MS) {
						this.recentDedupeMap.delete(k);
					}
				}
				while (this.recentDedupeMap.size > MAX_DEDUPE_ENTRIES) {
					const oldestKey = this.recentDedupeMap.keys().next().value;
					if (oldestKey !== undefined) {
						this.recentDedupeMap.delete(oldestKey);
					} else {
						break;
					}
				}
			}
		}

		// 2. Burst rate-limiter (sliding 10s window).
		// Urgent warn/error signals use a separate bucket so high-volume metrics/events never starve
		// contract/invariant signals, while still bounding main-world bridge error floods.
		if (kind === 'warn' || kind === 'error') {
			while (
				this.recentUrgentWindowTs.length > 0 &&
				now - this.recentUrgentWindowTs[0] > RATE_WINDOW_MS
			) {
				this.recentUrgentWindowTs.shift();
			}
			if (this.recentUrgentWindowTs.length >= MAX_URGENT_EVENTS_PER_WINDOW) {
				return false;
			}
			if (fromBridge) {
				while (
					this.recentBridgeUrgentWindowTs.length > 0 &&
					now - this.recentBridgeUrgentWindowTs[0] > RATE_WINDOW_MS
				) {
					this.recentBridgeUrgentWindowTs.shift();
				}
				if (this.recentBridgeUrgentWindowTs.length >= MAX_BRIDGE_URGENT_EVENTS_PER_WINDOW) {
					return false;
				}
				this.recentBridgeUrgentWindowTs.push(now);
			}
			this.recentUrgentWindowTs.push(now);
		} else {
			while (this.recentWindowTs.length > 0 && now - this.recentWindowTs[0] > RATE_WINDOW_MS) {
				this.recentWindowTs.shift();
			}
			if (this.recentWindowTs.length >= MAX_EVENTS_PER_WINDOW) {
				return false;
			}
			this.recentWindowTs.push(now);
		}
		return true;
	}

	record(input: RecordTelemetryInput): TelemetryEvent | null {
		return this.recordInternal(input, false);
	}

	private recordInternal(input: RecordTelemetryInput, fromBridge: boolean): TelemetryEvent | null {
		if (!this.enabled) return null;
		if (!ALLOWED_KINDS.has(input.kind)) return null;

		const scope = scrubTelemetryText(input.scope || 'unknown', 48);
		const name = scrubTelemetryText(input.name || 'unknown', 80);
		if (!scope || !name) return null;

		const cleanError = input.error ? sanitizeTelemetryError(input.error) : undefined;
		if (!this.allowEvent(input.kind, scope, name, cleanError?.message, fromBridge)) {
			return null;
		}

		const event: TelemetryEvent = {
			id: typeof input.id === 'string' && input.id.length <= 64 ? input.id : generateUUID(),
			ts: typeof input.ts === 'number' && Number.isFinite(input.ts) ? input.ts : Date.now(),
			sessionId: this.sessionId,
			extVersion: this.extVersion,
			world: input.world,
			kind: input.kind,
			scope,
			name
		};

		if (input.value !== undefined && Number.isFinite(input.value)) {
			event.value = Math.round(input.value * 1000) / 1000;
		}
		if (cleanError) {
			event.error = cleanError;
		}
		const cleanMeta = sanitizeTelemetryMeta(input.meta);
		if (cleanMeta) {
			event.meta = cleanMeta;
		}

		this.ringBuffer.push(event);
		if (this.ringBuffer.length > MAX_RING_BUFFER) {
			this.ringBuffer.splice(0, this.ringBuffer.length - MAX_RING_BUFFER);
		}

		if (hasExtensionRuntime()) {
			this.ensureVisibilityFlushListener();
			this.pendingQueue.push(event);
			if (this.pendingQueue.length >= BATCH_FLUSH_SIZE) {
				void this.flushPendingToBackground();
			} else if (this.flushTimer === null) {
				this.flushTimer = setTimeout(() => {
					this.flushTimer = null;
					void this.flushPendingToBackground();
				}, BATCH_FLUSH_MS);
			}
		}

		return event;
	}

	recordFromBridge(rawPayload: unknown): TelemetryEvent | null {
		if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
			return null;
		}
		const p = rawPayload as Record<string, unknown>;
		if (typeof p.kind !== 'string' || !ALLOWED_KINDS.has(p.kind as TelemetryKind)) {
			return null;
		}
		if (typeof p.scope !== 'string' || p.scope.length === 0 || p.scope.length > 64) {
			return null;
		}
		if (typeof p.name !== 'string' || p.name.length === 0 || p.name.length > 120) {
			return null;
		}

		let value: number | undefined;
		if (p.value !== undefined) {
			if (typeof p.value !== 'number' || !Number.isFinite(p.value)) {
				return null;
			}
			value = p.value;
		}

		let error: TelemetryErrorInfo | undefined;
		if (p.error !== undefined) {
			if (!p.error || typeof p.error !== 'object' || Array.isArray(p.error)) {
				return null;
			}
			error = sanitizeTelemetryError(p.error);
		}

		let meta: Record<string, unknown> | undefined;
		if (p.meta !== undefined) {
			if (!p.meta || typeof p.meta !== 'object' || Array.isArray(p.meta)) {
				return null;
			}
			meta = p.meta as Record<string, unknown>;
		}

		return this.recordInternal(
			{
				id: typeof p.id === 'string' ? p.id : undefined,
				ts: typeof p.ts === 'number' && Number.isFinite(p.ts) ? p.ts : undefined,
				world: 'page',
				kind: p.kind as TelemetryKind,
				scope: p.scope,
				name: p.name,
				value,
				error,
				meta
			},
			true
		);
	}

	private ensureVisibilityFlushListener(): void {
		if (this.visibilityListenerInstalled || typeof document === 'undefined') return;
		this.visibilityListenerInstalled = true;
		document.addEventListener('visibilitychange', this.boundHandleVisibilityChange);
	}

	private async flushPendingToBackground(): Promise<void> {
		if (this.flushTimer !== null) {
			clearTimeout(this.flushTimer);
			this.flushTimer = null;
		}
		if (this.pendingQueue.length === 0 || !hasExtensionRuntime()) return;

		const batch = this.pendingQueue.splice(0, this.pendingQueue.length);
		try {
			await chrome.runtime.sendMessage({
				type: 'TELEMETRY_BATCH',
				events: batch
			});
		} catch {
			// Service worker may be restarting or extension reloaded; drop silently
		}
	}

	startLongTaskObserver(): void {
		if (this.longTaskObserver || typeof PerformanceObserver === 'undefined') return;
		try {
			const supported = PerformanceObserver.supportedEntryTypes;
			if (Array.isArray(supported) && !supported.includes('longtask')) return;

			this.longTaskObserver = new PerformanceObserver((list) => {
				const now = Date.now();
				while (
					this.longTaskWindowTs.length > 0 &&
					now - this.longTaskWindowTs[0] > RATE_WINDOW_MS
				) {
					this.longTaskWindowTs.shift();
				}
				for (const entry of list.getEntries()) {
					if (this.longTaskCount >= MAX_LONG_TASKS_PER_SESSION) {
						this.stopLongTaskObserver();
						break;
					}
					if (this.longTaskWindowTs.length >= 5) {
						break;
					}
					if (entry.duration >= 50) {
						this.longTaskWindowTs.push(now);
						this.longTaskCount++;
						this.record({
							world: 'content',
							kind: 'metric',
							scope: 'perf',
							name: 'perf.long_task_ms',
							value: entry.duration,
							meta: {
								entryType: entry.entryType
							}
						});
					}
				}
			});
			this.longTaskObserver.observe({ type: 'longtask', buffered: false });
		} catch {
			this.longTaskObserver = null;
		}
	}

	stopLongTaskObserver(): void {
		if (!this.longTaskObserver) return;
		try {
			this.longTaskObserver.disconnect();
		} catch {}
		this.longTaskObserver = null;
	}

	installExtensionErrorListeners(): void {
		if (this.errorListenersInstalled || typeof window === 'undefined') return;
		this.errorListenersInstalled = true;

		window.addEventListener('error', this.boundHandleWindowError);
		window.addEventListener('unhandledrejection', this.boundHandleUnhandledRejection);
	}

	destroy(): void {
		this.stopLongTaskObserver();
		if (this.flushTimer !== null) {
			clearTimeout(this.flushTimer);
			this.flushTimer = null;
		}
		if (this.visibilityListenerInstalled && typeof document !== 'undefined') {
			this.visibilityListenerInstalled = false;
			document.removeEventListener('visibilitychange', this.boundHandleVisibilityChange);
		}
		if (this.errorListenersInstalled && typeof window !== 'undefined') {
			this.errorListenersInstalled = false;
			window.removeEventListener('error', this.boundHandleWindowError);
			window.removeEventListener('unhandledrejection', this.boundHandleUnhandledRejection);
		}
	}

	async getStatus(): Promise<TelemetryStatus> {
		if (!hasExtensionRuntime()) {
			return {
				...DEFAULT_STATUS,
				enabled: this.enabled,
				bufferCount: this.ringBuffer.length
			};
		}
		try {
			const res = (await chrome.runtime.sendMessage({
				type: 'TELEMETRY_GET_STATUS'
			})) as TelemetryStatus | undefined;
			if (res && typeof res === 'object') {
				return res;
			}
		} catch {}
		return {
			...DEFAULT_STATUS,
			enabled: this.enabled,
			bufferCount: this.ringBuffer.length
		};
	}

	async flushNow(): Promise<{ ok: boolean; sent: number; status: TelemetryStatus }> {
		await this.flushPendingToBackground();
		if (!hasExtensionRuntime()) {
			return {
				ok: false,
				sent: 0,
				status: await this.getStatus()
			};
		}
		try {
			const res = (await chrome.runtime.sendMessage({
				type: 'TELEMETRY_FLUSH_NOW'
			})) as { ok?: boolean; sent?: number; status?: TelemetryStatus } | undefined;
			if (res && typeof res === 'object') {
				return {
					ok: Boolean(res.ok),
					sent: Number(res.sent ?? 0),
					status: res.status ?? (await this.getStatus())
				};
			}
		} catch {}
		return {
			ok: false,
			sent: 0,
			status: await this.getStatus()
		};
	}

	async exportEvents(): Promise<TelemetryEvent[]> {
		await this.flushPendingToBackground();
		if (!hasExtensionRuntime()) {
			return this.getRecentEvents();
		}
		try {
			const res = (await chrome.runtime.sendMessage({
				type: 'TELEMETRY_EXPORT'
			})) as { events?: TelemetryEvent[] } | undefined;
			if (res && Array.isArray(res.events)) {
				return res.events;
			}
		} catch {}
		return this.getRecentEvents();
	}

	async clearBuffer(): Promise<void> {
		this.ringBuffer = [];
		this.pendingQueue = [];
		if (!hasExtensionRuntime()) return;
		try {
			await chrome.runtime.sendMessage({ type: 'TELEMETRY_CLEAR' });
		} catch {}
	}
}

export const telemetryService = new TelemetryService();
