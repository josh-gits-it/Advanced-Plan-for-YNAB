// app/src/extension/bridge/bridgeLogger.ts
// Main-world structured logger and telemetry emitter.
// IMPORTANT: Must remain completely self-contained (never import $lib or isolated-world
// modules) to preserve MV3 single-file bundle isolation between content.js and page_script.js.

export type BridgeTelemetryPrimitive = string | number | boolean | null;

export interface BridgeTelemetryErrorInfo {
	name: string;
	message: string;
	stack?: string;
}

export interface BridgeLogger {
	debug: (event: string, ...args: unknown[]) => void;
	info: (event: string, ...args: unknown[]) => void;
	warn: (event: string, meta?: Record<string, unknown>) => void;
	error: (event: string, err?: unknown, meta?: Record<string, unknown>) => void;
	metric: (name: string, value: number, meta?: Record<string, unknown>) => void;
}

const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const YNAB_URL_RE = /https:\/\/app\.ynab\.com[^\s)"']*/gi;
const EXT_ORIGIN_RE = /chrome-extension:\/\/[a-z]{32}\//gi;
const QUOTED_USER_STRING_RE = /"[^"\r\n]{1,120}"/g;

const RATE_WINDOW_MS = 10_000;
const MAX_EVENTS_PER_WINDOW = 35;
const MAX_META_KEYS = 12;

let bridgeDebugEnabled = Boolean(import.meta.env?.DEV);
const recentEmitTimestamps: number[] = [];

export function setBridgeDebugLogging(enabled: boolean): void {
	bridgeDebugEnabled = Boolean(enabled);
}

export function isBridgeDebugLogging(): boolean {
	return bridgeDebugEnabled;
}

function getLocalTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

function createId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0;
		return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
	});
}

export function scrubBridgeText(text: string, maxLen = 300): string {
	const scrubbed = text
		.replace(UUID_RE, '<uuid>')
		.replace(YNAB_URL_RE, '<ynab-url>')
		.replace(EXT_ORIGIN_RE, 'ext://')
		.replace(QUOTED_USER_STRING_RE, '"<redacted>"');
	if (scrubbed.length <= maxLen) return scrubbed;
	return scrubbed.slice(0, maxLen) + '...';
}

function sanitizeBridgeMeta(
	meta?: Record<string, unknown>
): Record<string, BridgeTelemetryPrimitive> | undefined {
	if (!meta || typeof meta !== 'object') return undefined;
	const clean: Record<string, BridgeTelemetryPrimitive> = {};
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
			clean[key] = scrubBridgeText(val, 120);
			count++;
		}
	}
	return count > 0 ? clean : undefined;
}

function formatBridgeError(err: unknown): BridgeTelemetryErrorInfo {
	const name = err instanceof Error && err.name ? scrubBridgeText(err.name, 64) : 'Error';
	const rawMessage = err instanceof Error ? err.message : String(err);
	const message = scrubBridgeText(rawMessage || 'Unknown error', 300);
	const rawStack = err instanceof Error ? err.stack : undefined;
	let stack: string | undefined;
	if (rawStack) {
		const lines = rawStack
			.split('\n')
			.slice(0, 5)
			.map((line) => scrubBridgeText(line.trim(), 200))
			.filter(Boolean);
		if (lines.length > 0) {
			stack = lines.join('\n');
		}
	}
	return stack ? { name, message, stack } : { name, message };
}

function canEmitTelemetry(): boolean {
	const now = Date.now();
	while (recentEmitTimestamps.length > 0 && now - recentEmitTimestamps[0] > RATE_WINDOW_MS) {
		recentEmitTimestamps.shift();
	}
	if (recentEmitTimestamps.length >= MAX_EVENTS_PER_WINDOW) {
		return false;
	}
	recentEmitTimestamps.push(now);
	return true;
}

function emitBridgeTelemetry(
	kind: 'warn' | 'error' | 'metric',
	scope: string,
	name: string,
	options?: {
		value?: number;
		error?: BridgeTelemetryErrorInfo;
		meta?: Record<string, unknown>;
	}
): void {
	if (!canEmitTelemetry()) return;
	if (
		typeof window === 'undefined' ||
		!window.location?.origin ||
		window.location.origin === 'null'
	) {
		return;
	}
	const cleanMeta = sanitizeBridgeMeta(options?.meta);
	const payload: Record<string, unknown> = {
		id: createId(),
		ts: Date.now(),
		world: 'page',
		kind,
		scope: scrubBridgeText(scope, 48),
		name: scrubBridgeText(name, 80)
	};
	if (options?.value !== undefined && Number.isFinite(options.value)) {
		payload.value = Math.round(options.value * 1000) / 1000;
	}
	if (options?.error) {
		payload.error = options.error;
	}
	if (cleanMeta) {
		payload.meta = cleanMeta;
	}
	window.postMessage(
		{
			namespace: NAMESPACE,
			type: 'TELEMETRY_EVENT',
			payload
		},
		window.location.origin
	);
}

export function createBridgeLogger(scope: string): BridgeLogger {
	const prefix = `[Advanced Plan Bridge:${scope}]`;

	return {
		debug(event: string, ...args: unknown[]) {
			if (!bridgeDebugEnabled) return;
			console.debug(`[${getLocalTimestamp()}] ${prefix} ${event}`, ...args);
		},

		info(event: string, ...args: unknown[]) {
			if (!bridgeDebugEnabled) return;
			console.info(`[${getLocalTimestamp()}] ${prefix} ${event}`, ...args);
		},

		warn(event: string, meta?: Record<string, unknown>) {
			if (bridgeDebugEnabled) {
				if (meta) {
					console.warn(`[${getLocalTimestamp()}] ${prefix} ${event}`, meta);
				} else {
					console.warn(`[${getLocalTimestamp()}] ${prefix} ${event}`);
				}
			}
			emitBridgeTelemetry('warn', scope, event, { meta });
		},

		error(event: string, err?: unknown, meta?: Record<string, unknown>) {
			if (bridgeDebugEnabled) {
				console.error(`[${getLocalTimestamp()}] ${prefix} ${event}`, err ?? '', meta ?? '');
			}
			const errorInfo = err !== undefined ? formatBridgeError(err) : undefined;
			emitBridgeTelemetry('error', scope, event, { error: errorInfo, meta });
		},

		metric(name: string, value: number, meta?: Record<string, unknown>) {
			if (!Number.isFinite(value)) return;
			if (bridgeDebugEnabled) {
				console.debug(`[${getLocalTimestamp()}] ${prefix} [metric] ${name}=${value}`, meta ?? '');
			}
			emitBridgeTelemetry('metric', scope, name, { value, meta });
		}
	};
}
