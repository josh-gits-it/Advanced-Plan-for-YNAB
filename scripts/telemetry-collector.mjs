import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const PORT = Number(process.env.TELEMETRY_PORT || 47321);
const HOST = '127.0.0.1';
const TELEMETRY_FILE = path.resolve(
	process.env.TELEMETRY_FILE || path.join(REPO_ROOT, '.telemetry', 'events.jsonl')
);
const TELEMETRY_DIR = path.dirname(TELEMETRY_FILE);

const MAX_BODY_BYTES = 512 * 1024; // 512 KB
const MAX_SEEN_IDS = 5000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

const ALLOWED_KINDS = new Set(['error', 'warn', 'metric', 'event']);
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const YNAB_URL_RE = /https:\/\/app\.ynab\.com[^\s)"']*/gi;
const EXT_ORIGIN_RE = /chrome-extension:\/\/[a-z]{32}\//gi;
const SAFE_OPAQUE_ID_RE = /^[a-z0-9._:-]{1,64}$/i;

const startTime = Date.now();
const seenIds = new Set();
const seenIdQueue = [];
let totalEvents = 0;
let lastIngestTs = null;

function scrubText(text, maxLen = 300) {
	const cleaned = String(text)
		.replace(UUID_RE, '<uuid>')
		.replace(YNAB_URL_RE, '<ynab-url>')
		.replace(EXT_ORIGIN_RE, 'ext://');
	return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, maxLen)}...`;
}

function trackSeenId(id) {
	if (!id || typeof id !== 'string') return;
	if (seenIds.has(id)) return;
	seenIds.add(id);
	seenIdQueue.push(id);
	if (seenIdQueue.length > MAX_SEEN_IDS) {
		const evicted = seenIdQueue.shift();
		if (evicted) seenIds.delete(evicted);
	}
}

function sanitizeEvent(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	if (typeof raw.ts !== 'number' || !Number.isFinite(raw.ts)) return null;
	if (typeof raw.kind !== 'string' || !ALLOWED_KINDS.has(raw.kind)) return null;
	if (typeof raw.scope !== 'string' || !raw.scope) return null;
	if (typeof raw.name !== 'string' || !raw.name) return null;

	const clean = {
		id: typeof raw.id === 'string' && SAFE_OPAQUE_ID_RE.test(raw.id) ? raw.id : undefined,
		ts: raw.ts,
		sessionId:
			typeof raw.sessionId === 'string' && SAFE_OPAQUE_ID_RE.test(raw.sessionId)
				? raw.sessionId
				: 'unknown',
		extVersion: typeof raw.extVersion === 'string' ? scrubText(raw.extVersion, 32) : '0.0.0',
		world: typeof raw.world === 'string' ? scrubText(raw.world, 24) : 'content',
		kind: raw.kind,
		scope: scrubText(raw.scope, 48),
		name: scrubText(raw.name, 80)
	};

	if (typeof raw.value === 'number' && Number.isFinite(raw.value)) {
		clean.value = Math.round(raw.value * 1000) / 1000;
	}

	if (raw.error && typeof raw.error === 'object' && !Array.isArray(raw.error)) {
		clean.error = {
			name: typeof raw.error.name === 'string' ? scrubText(raw.error.name, 64) : 'Error',
			message:
				typeof raw.error.message === 'string' ? scrubText(raw.error.message, 300) : 'Unknown error'
		};
		if (typeof raw.error.stack === 'string' && raw.error.stack) {
			clean.error.stack = scrubText(raw.error.stack, 1000);
		}
	}

	if (raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta)) {
		const cleanMeta = {};
		let count = 0;
		for (const [k, v] of Object.entries(raw.meta)) {
			if (count >= 12) break;
			if (!k || k.length > 48) continue;
			if (v === null || typeof v === 'boolean') {
				cleanMeta[k] = v;
				count++;
			} else if (typeof v === 'number' && Number.isFinite(v)) {
				cleanMeta[k] = Math.round(v * 1000) / 1000;
				count++;
			} else if (typeof v === 'string') {
				cleanMeta[k] = scrubText(v, 120);
				count++;
			}
		}
		if (count > 0) {
			clean.meta = cleanMeta;
		}
	}

	return clean;
}

function ensureStorageAndPrune() {
	fs.mkdirSync(TELEMETRY_DIR, { recursive: true });
	if (!fs.existsSync(TELEMETRY_FILE)) {
		fs.writeFileSync(TELEMETRY_FILE, '', 'utf8');
		totalEvents = 0;
		return;
	}

	const raw = fs.readFileSync(TELEMETRY_FILE, 'utf8');
	if (!raw.trim()) {
		totalEvents = 0;
		return;
	}

	const cutoff = Date.now() - RETENTION_MS;
	const lines = raw.split(/\r?\n/).filter(Boolean);
	const kept = [];
	let prunedCount = 0;

	for (const line of lines) {
		try {
			const parsed = JSON.parse(line);
			if (parsed && typeof parsed.ts === 'number' && parsed.ts >= cutoff) {
				kept.push(JSON.stringify(parsed));
			} else {
				prunedCount++;
			}
		} catch {
			prunedCount++;
		}
	}

	if (prunedCount > 0) {
		const tmpFile = `${TELEMETRY_FILE}.tmp.${process.pid}`;
		fs.writeFileSync(tmpFile, kept.length > 0 ? `${kept.join('\n')}\n` : '', 'utf8');
		fs.renameSync(tmpFile, TELEMETRY_FILE);
	}

	totalEvents = kept.length;
	const tailStart = Math.max(0, kept.length - MAX_SEEN_IDS);
	for (let i = tailStart; i < kept.length; i++) {
		try {
			const parsed = JSON.parse(kept[i]);
			if (parsed.id) trackSeenId(parsed.id);
			if (typeof parsed.ts === 'number' && (lastIngestTs === null || parsed.ts > lastIngestTs)) {
				lastIngestTs = parsed.ts;
			}
		} catch {}
	}
}

const ALLOWED_HOST_RE = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;
const ALLOWED_ORIGIN_RE = /^chrome-extension:\/\/[a-z]{32}$/i;

function setCorsHeaders(res, allowedOrigin) {
	if (!allowedOrigin) return;
	res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
	res.setHeader('Vary', 'Origin');
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, statusCode, body, allowedOrigin = null) {
	setCorsHeaders(res, allowedOrigin);
	res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
	res.end(JSON.stringify(body));
}

function readJsonBody(req) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on('data', (chunk) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				reject(new Error('PAYLOAD_TOO_LARGE'));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on('end', () => {
			try {
				const raw = Buffer.concat(chunks).toString('utf8');
				resolve(raw ? JSON.parse(raw) : {});
			} catch {
				reject(new Error('INVALID_JSON'));
			}
		});
		req.on('error', reject);
	});
}

ensureStorageAndPrune();
const pruneTimer = setInterval(() => {
	try {
		ensureStorageAndPrune();
	} catch {}
}, PRUNE_INTERVAL_MS);
pruneTimer.unref?.();

const server = http.createServer(async (req, res) => {
	const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
	if (!hostHeader || !ALLOWED_HOST_RE.test(hostHeader)) {
		sendJson(res, 403, { ok: false, error: 'Forbidden host' });
		return;
	}

	const rawOrigin = req.headers.origin;
	let allowedOrigin = null;
	if (rawOrigin !== undefined) {
		if (typeof rawOrigin !== 'string' || !ALLOWED_ORIGIN_RE.test(rawOrigin.trim())) {
			sendJson(res, 403, { ok: false, error: 'Forbidden origin' });
			return;
		}
		allowedOrigin = rawOrigin.trim();
	}

	const method = req.method || 'GET';
	const urlPath = (req.url || '/').split('?')[0];

	if (method === 'OPTIONS') {
		setCorsHeaders(res, allowedOrigin);
		res.writeHead(204);
		res.end();
		return;
	}

	if (method === 'GET' && urlPath === '/health') {
		sendJson(
			res,
			200,
			{
				ok: true,
				port: PORT,
				uptimeSec: Math.floor((Date.now() - startTime) / 1000),
				totalEvents,
				lastIngestTs
			},
			allowedOrigin
		);
		return;
	}

	if (method === 'POST' && urlPath === '/ingest') {
		const contentType = String(req.headers['content-type'] || '').toLowerCase();
		if (!contentType.includes('application/json')) {
			sendJson(res, 415, { ok: false, error: 'Unsupported Media Type' }, allowedOrigin);
			return;
		}

		try {
			const body = await readJsonBody(req);
			const events = Array.isArray(body?.events) ? body.events : null;
			if (!events) {
				sendJson(res, 400, { ok: false, error: 'Expected { events: [...] }' }, allowedOrigin);
				return;
			}

			const linesToAppend = [];
			let accepted = 0;
			let duplicates = 0;

			for (const rawEv of events) {
				const clean = sanitizeEvent(rawEv);
				if (!clean) continue;
				if (clean.id && seenIds.has(clean.id)) {
					duplicates++;
					continue;
				}
				if (clean.id) trackSeenId(clean.id);
				linesToAppend.push(JSON.stringify(clean));
				accepted++;
			}

			if (linesToAppend.length > 0) {
				fs.appendFileSync(TELEMETRY_FILE, `${linesToAppend.join('\n')}\n`, 'utf8');
				totalEvents += accepted;
				lastIngestTs = Date.now();
			}

			sendJson(res, 200, { ok: true, accepted, duplicates }, allowedOrigin);
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'ERROR';
			if (msg === 'PAYLOAD_TOO_LARGE') {
				sendJson(res, 413, { ok: false, error: 'Payload too large' }, allowedOrigin);
			} else if (msg === 'INVALID_JSON') {
				sendJson(res, 400, { ok: false, error: 'Invalid JSON' }, allowedOrigin);
			} else {
				sendJson(res, 500, { ok: false, error: 'Internal error' }, allowedOrigin);
			}
		}
		return;
	}

	sendJson(res, 404, { ok: false, error: 'Not found' }, allowedOrigin);
});

server.listen(PORT, HOST, () => {
	console.log(`[telemetry-collector] Listening on http://${HOST}:${PORT} -> ${TELEMETRY_FILE}`);
});

function shutdown() {
	server.close(() => {
		process.exit(0);
	});
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
