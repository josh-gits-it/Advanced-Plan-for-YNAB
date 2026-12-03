import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DIR = path.join(REPO_ROOT, '.telemetry');
const DEFAULT_JSONL = path.join(DEFAULT_DIR, 'events.jsonl');

function parseArgs(argv) {
	let days = 7;
	let filePath = null;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--days' && argv[i + 1]) {
			const n = Number(argv[++i]);
			if (Number.isFinite(n) && n > 0) days = Math.floor(n);
		} else if (arg === '--file' && argv[i + 1]) {
			filePath = path.resolve(argv[++i]);
		}
	}
	return { days, filePath };
}

function resolveTelemetryFile(explicitPath) {
	if (explicitPath) return explicitPath;
	if (fs.existsSync(DEFAULT_JSONL)) return DEFAULT_JSONL;
	if (fs.existsSync(DEFAULT_DIR)) {
		const exports = fs
			.readdirSync(DEFAULT_DIR)
			.filter((f) => f.startsWith('advanced-plan-telemetry') && f.endsWith('.json'))
			.map((f) => ({
				path: path.join(DEFAULT_DIR, f),
				mtime: fs.statSync(path.join(DEFAULT_DIR, f)).mtimeMs
			}))
			.sort((a, b) => b.mtime - a.mtime);
		if (exports.length > 0) return exports[0].path;
	}
	return DEFAULT_JSONL;
}

function loadEvents(filePath) {
	if (!fs.existsSync(filePath)) return [];
	const raw = fs.readFileSync(filePath, 'utf8').trim();
	if (!raw) return [];

	if (filePath.endsWith('.json')) {
		try {
			const parsed = JSON.parse(raw);
			const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.events) ? parsed.events : [];
			return list.filter((e) => e && typeof e === 'object' && typeof e.ts === 'number');
		} catch {
			return [];
		}
	}

	const events = [];
	for (const line of raw.split(/\r?\n/)) {
		if (!line.trim()) continue;
		try {
			const ev = JSON.parse(line);
			if (ev && typeof ev === 'object' && typeof ev.ts === 'number') {
				events.push(ev);
			}
		} catch {}
	}
	return events;
}

function percentile(sortedNums, p) {
	if (sortedNums.length === 0) return 0;
	const idx = Math.min(
		sortedNums.length - 1,
		Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1)
	);
	return sortedNums[idx];
}

function formatMs(val) {
	return `${Math.round(val)}ms`;
}

function summarizeWindow(events) {
	const sessions = new Set();
	const errorSessions = new Set();
	const versions = new Set();
	let errors = 0;
	let warnings = 0;

	for (const ev of events) {
		if (ev.sessionId) sessions.add(ev.sessionId);
		if (ev.extVersion) versions.add(ev.extVersion);
		if (ev.kind === 'error') {
			errors++;
			if (ev.sessionId) errorSessions.add(ev.sessionId);
		} else if (ev.kind === 'warn') {
			warnings++;
		}
	}

	const sessionCount = sessions.size;
	const errorFreeRate =
		sessionCount > 0 ? ((sessionCount - errorSessions.size) / sessionCount) * 100 : 100;

	return {
		total: events.length,
		sessions: sessionCount,
		errors,
		warnings,
		errorFreeRate: Number(errorFreeRate.toFixed(1)),
		versions: Array.from(versions).sort()
	};
}

function topFrameFromStack(stack) {
	if (!stack || typeof stack !== 'string') return '-';
	const lines = stack.split('\n').map((l) => l.trim()).filter(Boolean);
	const frame = lines.find((l) => l.startsWith('at ')) || lines[1] || lines[0] || '-';
	return frame.slice(0, 72).replace(/\|/g, '/');
}

function formatDelta(curr, prev, suffix = '') {
	if (prev === 0 && curr === 0) return '0';
	const diff = curr - prev;
	const sign = diff > 0 ? '+' : '';
	return `${sign}${Number(diff.toFixed(1))}${suffix}`;
}

function isContractOrDriftEvent(ev) {
	if (!ev || typeof ev.name !== 'string') return false;
	return (
		ev.name.startsWith('schema.') ||
		ev.name === 'bridge.capability_missing' ||
		ev.name.startsWith('invariant.')
	);
}

function formatDriftDetail(ev) {
	if (ev.meta && typeof ev.meta === 'object') {
		const parts = Object.entries(ev.meta)
			.filter(([, v]) => v !== undefined && v !== null && v !== '')
			.slice(0, 5)
			.map(([k, v]) => `${k}=${v}`);
		if (parts.length > 0) {
			return parts.join(', ').slice(0, 96).replace(/\|/g, '/');
		}
	}
	if (ev.error?.message) {
		return String(ev.error.message).slice(0, 96).replace(/\|/g, '/');
	}
	return '-';
}

const METRIC_TARGETS = {
	'perf.inject_mount_ms': { target: '< 150ms', limit: 150 },
	'perf.long_task_ms': { target: '< 50ms (0 critical)', limit: 100 },
	'perf.initial_hydrate_ms': { target: '< 500ms', limit: 500 },
	'perf.delta_sync_ms': { target: '< 150ms', limit: 150 },
	'perf.refresh_from_db_ms': { target: '< 150ms', limit: 150 },
	'perf.persist_budget_ms': { target: '< 100ms', limit: 100 },
	'bridge.fetch_budget_ms': { target: '< 200ms', limit: 200 }
};

function main() {
	const { days, filePath: explicitPath } = parseArgs(process.argv.slice(2));
	const filePath = resolveTelemetryFile(explicitPath);
	const allEvents = loadEvents(filePath);

	const now = Date.now();
	const windowMs = days * 24 * 60 * 60 * 1000;
	const currStart = now - windowMs;
	const prevStart = now - windowMs * 2;

	console.log(`# Advanced Plan Weekly Telemetry Digest (Last ${days} Days)\n`);

	if (allEvents.length === 0) {
		console.log('## Collection Status');
		console.log(`- **Source**: \`${filePath}\``);
		console.log('- **Status**: No telemetry events recorded yet.');
		console.log(
			'- **Tip**: Ensure the local collector is running (`npm run telemetry:status`) and use Advanced Plan in YNAB.'
		);
		process.exit(0);
	}

	const latestTs = allEvents.reduce((m, e) => (e.ts > m ? e.ts : m), 0);
	const staleDays = (now - latestTs) / (24 * 60 * 60 * 1000);

	const currEvents = allEvents.filter((e) => e.ts >= currStart && e.ts <= now);
	const prevEvents = allEvents.filter((e) => e.ts >= prevStart && e.ts < currStart);

	const currSummary = summarizeWindow(currEvents);
	const prevSummary = summarizeWindow(prevEvents);

	console.log('## Collection Status');
	console.log(`- **Source**: \`${filePath}\` (${allEvents.length} total retained events)`);
	console.log(
		`- **Window**: ${new Date(currStart).toISOString().slice(0, 10)} to ${new Date(now).toISOString().slice(0, 10)}`
	);
	console.log(
		`- **Latest Event**: ${new Date(latestTs).toISOString()}${staleDays > days ? ` (STALE: ${staleDays.toFixed(1)} days old)` : ''}`
	);
	console.log(
		`- **Extension Versions**: ${currSummary.versions.length > 0 ? currSummary.versions.join(', ') : 'none in window'}\n`
	);

	if (currEvents.length === 0) {
		console.log(
			`No telemetry events recorded in the last ${days} days (latest event was ${staleDays.toFixed(1)} days ago).`
		);
		process.exit(0);
	}

	console.log('## Week-over-Week Health');
	console.log('| Metric | Current Window | Prior Window | Delta |');
	console.log('| :--- | ---: | ---: | ---: |');
	console.log(
		`| Active Sessions | ${currSummary.sessions} | ${prevSummary.sessions} | ${formatDelta(currSummary.sessions, prevSummary.sessions)} |`
	);
	console.log(
		`| Total Events | ${currSummary.total} | ${prevSummary.total} | ${formatDelta(currSummary.total, prevSummary.total)} |`
	);
	console.log(
		`| Errors | ${currSummary.errors} | ${prevSummary.errors} | ${formatDelta(currSummary.errors, prevSummary.errors)} |`
	);
	console.log(
		`| Warnings / Fallbacks | ${currSummary.warnings} | ${prevSummary.warnings} | ${formatDelta(currSummary.warnings, prevSummary.warnings)} |`
	);
	console.log(
		`| Error-Free Sessions | ${currSummary.errorFreeRate}% | ${prevSummary.errorFreeRate}% | ${formatDelta(currSummary.errorFreeRate, prevSummary.errorFreeRate, '%')} |\n`
	);

	// YNAB Contract & Drift Signals (schema.*, bridge.capability_missing, invariant.*)
	const driftGroups = new Map();
	for (const ev of currEvents) {
		if (!isContractOrDriftEvent(ev)) continue;
		const detail = formatDriftDetail(ev);
		const key = `${ev.kind}|${ev.scope}|${ev.name}|${detail}`;
		let g = driftGroups.get(key);
		if (!g) {
			g = {
				kind: ev.kind,
				scope: ev.scope,
				name: ev.name,
				detail,
				count: 0,
				sessions: new Set(),
				lastTs: 0
			};
			driftGroups.set(key, g);
		}
		g.count++;
		if (ev.sessionId) g.sessions.add(ev.sessionId);
		if (ev.ts > g.lastTs) g.lastTs = ev.ts;
	}

	console.log('## YNAB Contract & Drift Signals');
	if (driftGroups.size === 0) {
		console.log(
			'No YNAB schema drift, missing Ember capabilities, or math invariant mismatches detected.\n'
		);
	} else {
		const topDrift = Array.from(driftGroups.values())
			.sort((a, b) => b.count - a.count)
			.slice(0, 20);
		console.log('| Kind | Scope | Event | Detail | Count | Sessions | Last Seen |');
		console.log('| :--- | :--- | :--- | :--- | ---: | ---: | :--- |');
		for (const g of topDrift) {
			console.log(
				`| ${g.kind} | \`${g.scope}\` | \`${g.name}\` | ${g.detail} | ${g.count} | ${g.sessions.size} | ${new Date(g.lastTs).toISOString().slice(0, 16)} |`
			);
		}
		console.log('');
	}

	// Top Errors & Bridge Fallbacks
	const issueGroups = new Map();
	for (const ev of currEvents) {
		if (ev.kind !== 'error' && ev.kind !== 'warn') continue;
		if (isContractOrDriftEvent(ev)) continue;
		const errMsg =
			ev.error?.message ||
			(typeof ev.meta?.reason === 'string' ? ev.meta.reason : '') ||
			(typeof ev.meta?.method === 'string' ? `method=${ev.meta.method}` : '-');
		const frame = topFrameFromStack(ev.error?.stack);
		const key = `${ev.kind}|${ev.scope}|${ev.name}|${errMsg}|${frame}`;
		let g = issueGroups.get(key);
		if (!g) {
			g = {
				kind: ev.kind,
				scope: ev.scope,
				name: ev.name,
				errMsg: String(errMsg).slice(0, 80).replace(/\|/g, '/'),
				frame,
				count: 0,
				sessions: new Set(),
				lastTs: 0
			};
			issueGroups.set(key, g);
		}
		g.count++;
		if (ev.sessionId) g.sessions.add(ev.sessionId);
		if (ev.ts > g.lastTs) g.lastTs = ev.ts;
	}

	console.log('## Top Errors & YNAB Bridge Fallbacks');
	if (issueGroups.size === 0) {
		console.log('No errors or bridge fallback warnings recorded in this window.\n');
	} else {
		const topIssues = Array.from(issueGroups.values())
			.sort((a, b) => b.count - a.count)
			.slice(0, 15);
		console.log('| Kind | Scope | Event | Detail | Top Frame | Count | Sessions | Last Seen |');
		console.log('| :--- | :--- | :--- | :--- | :--- | ---: | ---: | :--- |');
		for (const g of topIssues) {
			console.log(
				`| ${g.kind} | \`${g.scope}\` | \`${g.name}\` | ${g.errMsg} | \`${g.frame}\` | ${g.count} | ${g.sessions.size} | ${new Date(g.lastTs).toISOString().slice(0, 16)} |`
			);
		}
		console.log('');
	}

	// Performance Metrics
	const metricGroups = new Map();
	const scaleBreakdowns = new Map();
	for (const ev of currEvents) {
		if (ev.kind !== 'metric' || typeof ev.value !== 'number') continue;
		if (ev.name === 'sync.batch_result') continue;
		if (!metricGroups.has(ev.name)) metricGroups.set(ev.name, []);
		metricGroups.get(ev.name).push(ev.value);

		if (ev.meta && typeof ev.meta.cats === 'string') {
			const sk = `${ev.name} (${ev.meta.cats} cats)`;
			if (!scaleBreakdowns.has(sk)) scaleBreakdowns.set(sk, []);
			scaleBreakdowns.get(sk).push(ev.value);
		}
	}

	console.log('## Performance Metrics (p50 / p95 / max)');
	if (metricGroups.size === 0) {
		console.log('No timing metrics recorded in this window.\n');
	} else {
		console.log('| Metric | Count | p50 | p95 | Max | Target | Status |');
		console.log('| :--- | ---: | ---: | ---: | ---: | :--- | :--- |');
		for (const [name, vals] of Array.from(metricGroups.entries()).sort((a, b) =>
			a[0].localeCompare(b[0])
		)) {
			const sorted = [...vals].sort((a, b) => a - b);
			const p50 = percentile(sorted, 50);
			const p95 = percentile(sorted, 95);
			const max = sorted[sorted.length - 1];
			const spec = METRIC_TARGETS[name];
			const status = spec ? (p95 > spec.limit ? 'REGRESSION' : 'OK') : '-';
			console.log(
				`| \`${name}\` | ${sorted.length} | ${formatMs(p50)} | ${formatMs(p95)} | ${formatMs(max)} | ${spec ? spec.target : '-'} | ${status} |`
			);
		}
		console.log('');

		if (scaleBreakdowns.size > 0) {
			console.log('### Latency by Budget Scale');
			console.log('| Metric & Scale | Count | p50 | p95 |');
			console.log('| :--- | ---: | ---: | ---: |');
			for (const [label, vals] of Array.from(scaleBreakdowns.entries()).sort((a, b) =>
				a[0].localeCompare(b[0])
			)) {
				const sorted = [...vals].sort((a, b) => a - b);
				console.log(
					`| ${label} | ${sorted.length} | ${formatMs(percentile(sorted, 50))} | ${formatMs(percentile(sorted, 95))} |`
				);
			}
			console.log('');
		}
	}

	// Sync Queue Reliability
	const syncBatches = currEvents.filter(
		(e) => e.kind === 'metric' && e.name === 'sync.batch_result'
	);
	const retryExhausted = currEvents.filter((e) => e.name === 'sync.retry_exhausted').length;
	const okBatches = syncBatches.filter((e) => e.meta?.ok === true).length;
	const failedBatches = syncBatches.length - okBatches;
	const batchDurations = syncBatches
		.map((e) => e.value)
		.filter((v) => typeof v === 'number')
		.sort((a, b) => a - b);

	console.log('## Sync Queue Reliability');
	if (syncBatches.length === 0 && retryExhausted === 0) {
		console.log('No sync queue batches executed in this window.\n');
	} else {
		const successRate =
			syncBatches.length > 0 ? ((okBatches / syncBatches.length) * 100).toFixed(1) : '100.0';
		console.log(`- **Batch Writes**: ${syncBatches.length} total (${okBatches} ok, ${failedBatches} failed, ${successRate}% success)`);
		console.log(`- **Retry Exhaustions**: ${retryExhausted}`);
		if (batchDurations.length > 0) {
			console.log(
				`- **Batch Ack Latency**: p50=${formatMs(percentile(batchDurations, 50))}, p95=${formatMs(percentile(batchDurations, 95))}`
			);
		}
		console.log('');
	}

	// Usage & View Activation
	const activations = currEvents.filter((e) => e.name === 'ui.view_activated').length;
	const navFallbacks = currEvents.filter((e) => e.name === 'bridge.nav_fallback').length;
	console.log('## Usage & Bridge Signals');
	console.log(`- **Advanced Plan View Activations**: ${activations}`);
	console.log(`- **Navigation Fallbacks Triggered**: ${navFallbacks}`);
}

main();
