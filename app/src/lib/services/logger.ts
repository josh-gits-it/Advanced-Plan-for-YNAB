// app/src/lib/services/logger.ts
// Isolated-world structured logger backed by TelemetryService.
// IMPORTANT: Never import this module from page_script.ts or extension/bridge/*.

import { getTimestamp } from '$lib/utils';
import { sanitizeTelemetryError, telemetryService } from './telemetry';

export interface ScopedLogger {
	debug: (event: string, ...args: unknown[]) => void;
	info: (event: string, ...args: unknown[]) => void;
	warn: (event: string, meta?: Record<string, unknown>) => void;
	error: (event: string, err?: unknown, meta?: Record<string, unknown>) => void;
	metric: (name: string, value: number, meta?: Record<string, unknown>) => void;
}

let debugLoggingEnabled = Boolean(import.meta.env?.DEV);

export function setDebugLogging(enabled: boolean): void {
	debugLoggingEnabled = Boolean(enabled);
}

export function isDebugLogging(): boolean {
	return debugLoggingEnabled;
}

export function createLogger(scope: string): ScopedLogger {
	const prefix = `[Advanced Plan:${scope}]`;

	return {
		debug(event: string, ...args: unknown[]) {
			if (!debugLoggingEnabled) return;
			console.debug(`[${getTimestamp()}] ${prefix} ${event}`, ...args);
		},

		info(event: string, ...args: unknown[]) {
			if (!debugLoggingEnabled) return;
			console.info(`[${getTimestamp()}] ${prefix} ${event}`, ...args);
		},

		warn(event: string, meta?: Record<string, unknown>) {
			if (debugLoggingEnabled) {
				if (meta) {
					console.warn(`[${getTimestamp()}] ${prefix} ${event}`, meta);
				} else {
					console.warn(`[${getTimestamp()}] ${prefix} ${event}`);
				}
			}
			telemetryService.record({
				world: 'content',
				kind: 'warn',
				scope,
				name: event,
				meta
			});
		},

		error(event: string, err?: unknown, meta?: Record<string, unknown>) {
			if (debugLoggingEnabled) {
				console.error(`[${getTimestamp()}] ${prefix} ${event}`, err ?? '', meta ?? '');
			}
			const errorInfo = err !== undefined ? sanitizeTelemetryError(err) : undefined;
			telemetryService.record({
				world: 'content',
				kind: 'error',
				scope,
				name: event,
				error: errorInfo,
				meta
			});
		},

		metric(name: string, value: number, meta?: Record<string, unknown>) {
			if (!Number.isFinite(value)) return;
			if (debugLoggingEnabled) {
				console.debug(`[${getTimestamp()}] ${prefix} [metric] ${name}=${value}`, meta ?? '');
			}
			telemetryService.record({
				world: 'content',
				kind: 'metric',
				scope,
				name,
				value,
				meta
			});
		}
	};
}
