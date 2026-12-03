import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger, setDebugLogging } from './logger';
import {
	bucketCount,
	sanitizeTelemetryError,
	sanitizeTelemetryMeta,
	scrubTelemetryText,
	TelemetryService,
	telemetryService
} from './telemetry';

describe('telemetry privacy & sanitization', () => {
	it('scrubs UUIDs, YNAB URLs, extension origins, and truncates long text', () => {
		const raw =
			'Error at https://app.ynab.com/11111111-2222-3333-4444-555555555555/budget/202611 ' +
			'from chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef/content.js ' +
			'for id aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
		const scrubbed = scrubTelemetryText(raw);
		expect(scrubbed).not.toContain('11111111');
		expect(scrubbed).not.toContain('aaaaaaaa');
		expect(scrubbed).not.toContain('https://app.ynab.com');
		expect(scrubbed).not.toContain('abcdefghijklmnopqrstuvwxyzabcdef');
		expect(scrubbed).toContain('<ynab-url>');
		expect(scrubbed).toContain('ext://');
		expect(scrubbed).toContain('<uuid>');

		const long = 'x'.repeat(400);
		expect(scrubTelemetryText(long, 100).length).toBe(103);
	});

	it('sanitizes metadata to flat primitives, drops nested objects, and caps at 12 keys', () => {
		const input: Record<string, unknown> = {
			str: 'https://app.ynab.com/1234',
			num: 12.34567,
			inf: Number.POSITIVE_INFINITY,
			bool: true,
			nil: null,
			nested: { secret: 'nope' },
			arr: [1, 2, 3]
		};
		for (let i = 0; i < 15; i++) {
			input[`k${i}`] = i;
		}
		const clean = sanitizeTelemetryMeta(input);
		expect(clean).toBeDefined();
		expect(clean!.str).toBe('<ynab-url>');
		expect(clean!.num).toBe(12.346);
		expect(clean!.inf).toBeUndefined();
		expect(clean!.bool).toBe(true);
		expect(clean!.nil).toBeNull();
		expect(clean!.nested).toBeUndefined();
		expect(clean!.arr).toBeUndefined();
		expect(Object.keys(clean!).length).toBe(12);
	});

	it('scrubs error messages and truncates stack traces to 5 frames', () => {
		const err = new TypeError('Failed for 12345678-1234-1234-1234-1234567890ab');
		err.stack = [
			'TypeError: Failed for 12345678-1234-1234-1234-1234567890ab',
			'    at fn1 (chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef/content.js:10:5)',
			'    at fn2 (https://app.ynab.com/assets/app.js:20:5)',
			'    at fn3 (file.ts:30:1)',
			'    at fn4 (file.ts:40:1)',
			'    at fn5 (file.ts:50:1)',
			'    at fn6 (file.ts:60:1)'
		].join('\n');
		const info = sanitizeTelemetryError(err);
		expect(info.name).toBe('TypeError');
		expect(info.message).toBe('Failed for <uuid>');
		const frames = info.stack?.split('\n') ?? [];
		expect(frames.length).toBe(5);
		expect(info.stack).toContain('ext://content.js:10:5');
		expect(info.stack).toContain('<ynab-url>');
	});

	it('buckets counts into stable ranges', () => {
		expect(bucketCount(0, [50, 150])).toBe('0-50');
		expect(bucketCount(50, [50, 150])).toBe('0-50');
		expect(bucketCount(51, [50, 150])).toBe('51-150');
		expect(bucketCount(151, [50, 150])).toBe('151+');
	});
});

describe('telemetryService & logger', () => {
	beforeEach(() => {
		telemetryService.resetForTests();
		setDebugLogging(false);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('defaults TelemetryService to disabled until explicitly enabled', () => {
		const fresh = new TelemetryService();
		expect(fresh.isEnabled()).toBe(false);
		expect(
			fresh.record({
				world: 'content',
				kind: 'warn',
				scope: 'test',
				name: 'should_not_record'
			})
		).toBeNull();
		expect(fresh.getRecentEvents()).toHaveLength(0);
	});

	it('validates bridge payloads strictly and enforces burst rate limit', () => {
		expect(telemetryService.recordFromBridge(null)).toBeNull();
		expect(telemetryService.recordFromBridge({ kind: 'bogus', scope: 'a', name: 'b' })).toBeNull();
		expect(telemetryService.recordFromBridge({ kind: 'warn', scope: '', name: 'b' })).toBeNull();

		const accepted = telemetryService.recordFromBridge({
			kind: 'warn',
			scope: 'navigation',
			name: 'bridge.nav_fallback',
			meta: { target: 'tx', method: 'route_name', extraObj: { bad: 1 } }
		});
		expect(accepted).not.toBeNull();
		expect(accepted?.world).toBe('page');
		expect(accepted?.meta).toEqual({ target: 'tx', method: 'route_name' });

		// Rate limiter allows up to 40 events per 10s window
		for (let i = 0; i < 60; i++) {
			telemetryService.record({
				world: 'content',
				kind: 'metric',
				scope: 'perf',
				name: `perf.op_${i}`,
				value: i
			});
		}
		expect(telemetryService.getRecentEvents().length).toBe(40);
	});

	it('gates console.debug via setDebugLogging while recording warn/error/metric', () => {
		const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const log = createLogger('testScope');

		setDebugLogging(false);
		log.debug('hidden_trace', { a: 1 });
		expect(debugSpy).not.toHaveBeenCalled();

		setDebugLogging(true);
		log.debug('visible_trace', { a: 1 });
		expect(debugSpy).toHaveBeenCalledTimes(1);

		setDebugLogging(false);
		log.warn('warn_event', { step: 1 });
		log.error('error_event', new Error('boom'));
		log.metric('perf.sample_ms', 42.1234, { ok: true });
		expect(errorSpy).not.toHaveBeenCalled();

		const events = telemetryService.getRecentEvents();
		expect(events.map((e) => e.kind)).toEqual(['warn', 'error', 'metric']);
		expect(events[1].error?.message).toBe('boom');
		expect(events[2].value).toBe(42.123);
	});
});
