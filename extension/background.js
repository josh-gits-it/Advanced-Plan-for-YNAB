const DEFAULT_COLLECTOR_URL = 'http://127.0.0.1:47321/ingest';
const BUFFER_KEY = 'ap_telemetry_buffer';
const UNSENT_KEY = 'ap_telemetry_unsent';
const META_KEY = 'ap_telemetry_meta';

const MAX_BUFFER_EVENTS = 2500;
const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const FLUSH_CHUNK_SIZE = 200;
const FLUSH_TIMEOUT_MS = 3000;
const FLUSH_BACKOFF_MS = 60_000;
const AUTO_FLUSH_BATCH_THRESHOLD = 10;
const AUTO_FLUSH_INTERVAL_MS = 5000;

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const YNAB_URL_RE = /https:\/\/app\.ynab\.com[^\s)"']*/gi;
const EXT_ORIGIN_RE = /chrome-extension:\/\/[a-z]{32}\//gi;

let storageQueue = Promise.resolve();
let flushInFlight = null;

function runSerialized(fn) {
    const next = storageQueue.then(fn, fn);
    storageQueue = next.catch(() => {});
    return next;
}

function isLoopbackCollectorUrl(urlStr) {
    if (typeof urlStr !== 'string' || !urlStr) return false;
    try {
        const parsed = new URL(urlStr);
        return (
            parsed.protocol === 'http:' &&
            (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
        );
    } catch {
        return false;
    }
}

function getHealthUrl(ingestUrl) {
    const parsed = new URL(ingestUrl);
    return `${parsed.origin}/health`;
}

function scrubText(text, maxLen = 200) {
    const s = String(text)
        .replace(UUID_RE, '<uuid>')
        .replace(YNAB_URL_RE, '<ynab-url>')
        .replace(EXT_ORIGIN_RE, 'ext://');
    return s.length <= maxLen ? s : `${s.slice(0, maxLen)}...`;
}

function pruneEvents(events, now = Date.now()) {
    if (!Array.isArray(events)) return [];
    const cutoff = now - RETENTION_MS;
    const filtered = events.filter(
        (ev) => ev && typeof ev === 'object' && typeof ev.ts === 'number' && ev.ts >= cutoff
    );
    if (filtered.length <= MAX_BUFFER_EVENTS) return filtered;
    return filtered.slice(filtered.length - MAX_BUFFER_EVENTS);
}

function appendUniqueEvents(existing, incoming, now = Date.now()) {
    const pruned = pruneEvents(existing, now);
    const seenIds = new Set(pruned.map((e) => e.id).filter(Boolean));
    for (const ev of incoming) {
        if (!ev || typeof ev !== 'object') continue;
        if (ev.id && seenIds.has(ev.id)) continue;
        if (ev.id) seenIds.add(ev.id);
        pruned.push(ev);
    }
    return pruneEvents(pruned, now);
}

async function readTelemetryState() {
    const data = await chrome.storage.local.get({
        telemetryEnabled: false,
        telemetryCollectorUrl: DEFAULT_COLLECTOR_URL,
        [BUFFER_KEY]: [],
        [UNSENT_KEY]: [],
        [META_KEY]: {
            lastFlushTs: null,
            lastFlushStatus: 'idle',
            backoffUntilTs: 0
        }
    });
    const meta =
        data[META_KEY] && typeof data[META_KEY] === 'object'
            ? {
                  lastFlushTs:
                      typeof data[META_KEY].lastFlushTs === 'number'
                          ? data[META_KEY].lastFlushTs
                          : null,
                  lastFlushStatus: data[META_KEY].lastFlushStatus || 'idle',
                  backoffUntilTs: Number(data[META_KEY].backoffUntilTs || 0)
              }
            : { lastFlushTs: null, lastFlushStatus: 'idle', backoffUntilTs: 0 };

    return {
        enabled: Boolean(data.telemetryEnabled),
        collectorUrl:
            typeof data.telemetryCollectorUrl === 'string' && data.telemetryCollectorUrl
                ? data.telemetryCollectorUrl
                : DEFAULT_COLLECTOR_URL,
        buffer: Array.isArray(data[BUFFER_KEY]) ? data[BUFFER_KEY] : [],
        unsent: Array.isArray(data[UNSENT_KEY]) ? data[UNSENT_KEY] : [],
        meta
    };
}

function buildStatus(state) {
    return {
        enabled: state.enabled,
        collectorUrl: state.collectorUrl,
        bufferCount: state.buffer.length,
        unsentCount: state.unsent.length,
        lastFlushTs: state.meta.lastFlushTs,
        lastFlushStatus: state.enabled ? state.meta.lastFlushStatus : 'disabled'
    };
}

function recordBackgroundEvent(kind, name, meta) {
    const manifest = chrome.runtime?.getManifest?.();
    const extVersion = manifest?.version || '0.0.0';
    const event = {
        id:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `bg-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        ts: Date.now(),
        sessionId: 'background-sw',
        extVersion,
        world: 'background',
        kind,
        scope: 'background',
        name,
        meta: meta
            ? Object.fromEntries(
                  Object.entries(meta).map(([k, v]) => [
                      k,
                      typeof v === 'string' ? scrubText(v, 120) : v
                  ])
              )
            : undefined
    };
    void enqueueEvents([event], false);
}

async function enqueueEvents(incomingEvents, allowAutoFlush = true) {
    if (!Array.isArray(incomingEvents) || incomingEvents.length === 0) {
        return;
    }
    const result = await runSerialized(async () => {
        const state = await readTelemetryState();
        if (!state.enabled) {
            return { shouldFlush: false };
        }
        const now = Date.now();
        const nextBuffer = appendUniqueEvents(state.buffer, incomingEvents, now);
        const nextUnsent = appendUniqueEvents(state.unsent, incomingEvents, now);
        await chrome.storage.local.set({
            [BUFFER_KEY]: nextBuffer,
            [UNSENT_KEY]: nextUnsent
        });

        const sinceFlush = state.meta.lastFlushTs ? now - state.meta.lastFlushTs : Infinity;
        const shouldFlush =
            allowAutoFlush &&
            (nextUnsent.length >= AUTO_FLUSH_BATCH_THRESHOLD ||
                sinceFlush >= AUTO_FLUSH_INTERVAL_MS);
        return { shouldFlush };
    });

    if (result.shouldFlush) {
        void flushToCollector(false);
    }
}

async function fetchWithTimeout(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FLUSH_TIMEOUT_MS);
    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal
        });
    } finally {
        clearTimeout(timer);
    }
}

async function flushToCollector(force = false) {
    if (flushInFlight) {
        return flushInFlight;
    }

    flushInFlight = (async () => {
        const initial = await runSerialized(() => readTelemetryState());
        const now = Date.now();

        if (!initial.enabled || !isLoopbackCollectorUrl(initial.collectorUrl)) {
            const nextMeta = {
                ...initial.meta,
                lastFlushStatus: 'disabled'
            };
            await runSerialized(() => chrome.storage.local.set({ [META_KEY]: nextMeta }));
            const updated = await runSerialized(() => readTelemetryState());
            return { ok: false, sent: 0, status: buildStatus(updated) };
        }

        if (!force && now < initial.meta.backoffUntilTs) {
            return { ok: false, sent: 0, status: buildStatus(initial) };
        }

        if (initial.unsent.length === 0) {
            if (!force) {
                return { ok: true, sent: 0, status: buildStatus(initial) };
            }
            try {
                const healthRes = await fetchWithTimeout(getHealthUrl(initial.collectorUrl), {
                    method: 'GET'
                });
                const nextMeta = {
                    lastFlushTs: healthRes.ok ? Date.now() : initial.meta.lastFlushTs,
                    lastFlushStatus: healthRes.ok ? 'ok' : 'offline',
                    backoffUntilTs: healthRes.ok ? 0 : Date.now() + FLUSH_BACKOFF_MS
                };
                await runSerialized(() => chrome.storage.local.set({ [META_KEY]: nextMeta }));
                const updated = await runSerialized(() => readTelemetryState());
                return { ok: healthRes.ok, sent: 0, status: buildStatus(updated) };
            } catch {
                const nextMeta = {
                    ...initial.meta,
                    lastFlushStatus: 'offline',
                    backoffUntilTs: Date.now() + FLUSH_BACKOFF_MS
                };
                await runSerialized(() => chrome.storage.local.set({ [META_KEY]: nextMeta }));
                const updated = await runSerialized(() => readTelemetryState());
                return { ok: false, sent: 0, status: buildStatus(updated) };
            }
        }

        let totalSent = 0;
        const sentIds = new Set();
        let allOk = true;

        for (let i = 0; i < initial.unsent.length; i += FLUSH_CHUNK_SIZE) {
            const chunk = initial.unsent.slice(i, i + FLUSH_CHUNK_SIZE);
            try {
                const res = await fetchWithTimeout(initial.collectorUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ events: chunk })
                });
                if (!res.ok) {
                    allOk = false;
                    break;
                }
                for (const ev of chunk) {
                    if (ev && ev.id) sentIds.add(ev.id);
                }
                totalSent += chunk.length;
            } catch {
                allOk = false;
                break;
            }
        }

        await runSerialized(async () => {
            const current = await readTelemetryState();
            const remainingUnsent =
                sentIds.size > 0
                    ? current.unsent.filter((ev) => !ev || !ev.id || !sentIds.has(ev.id))
                    : current.unsent;
            const nextMeta = allOk
                ? {
                      lastFlushTs: Date.now(),
                      lastFlushStatus: 'ok',
                      backoffUntilTs: 0
                  }
                : {
                      lastFlushTs: totalSent > 0 ? Date.now() : current.meta.lastFlushTs,
                      lastFlushStatus: 'offline',
                      backoffUntilTs: Date.now() + FLUSH_BACKOFF_MS
                  };
            await chrome.storage.local.set({
                [UNSENT_KEY]: remainingUnsent,
                [META_KEY]: nextMeta
            });
        });

        const updated = await runSerialized(() => readTelemetryState());
        return { ok: allOk, sent: totalSent, status: buildStatus(updated) };
    })().finally(() => {
        flushInFlight = null;
    });

    return flushInFlight;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!sender || sender.id !== chrome.runtime.id) return;
    if (!message || typeof message !== 'object') return;

    if (message.type === 'FOCUS_YNAB_TAB' && sender.tab) {
        const tabId = sender.tab.id;
        const windowId = sender.tab.windowId;

        // Activate YNAB tab inside its window
        chrome.tabs.update(tabId, { active: true }, () => {
            if (chrome.runtime.lastError) {
                recordBackgroundEvent('warn', 'focus_tab_failed', {
                    reason: chrome.runtime.lastError.message || 'unknown'
                });
                return;
            }
            // Bring YNAB's browser window to focus
            chrome.windows.update(windowId, { focused: true }, () => {
                if (chrome.runtime.lastError) {
                    recordBackgroundEvent('warn', 'focus_window_failed', {
                        reason: chrome.runtime.lastError.message || 'unknown'
                    });
                }
            });
        });
        return;
    }

    if (message.type === 'TELEMETRY_BATCH') {
        void enqueueEvents(message.events, true).then(() => {
            sendResponse({ ok: true });
        });
        return true;
    }

    if (message.type === 'TELEMETRY_GET_STATUS') {
        void runSerialized(() => readTelemetryState()).then((state) => {
            sendResponse(buildStatus(state));
        });
        return true;
    }

    if (message.type === 'TELEMETRY_FLUSH_NOW') {
        void flushToCollector(true).then((res) => {
            sendResponse(res);
        });
        return true;
    }

    if (message.type === 'TELEMETRY_EXPORT') {
        void runSerialized(() => readTelemetryState()).then((state) => {
            sendResponse({ events: state.buffer });
        });
        return true;
    }

    if (message.type === 'TELEMETRY_CLEAR') {
        void runSerialized(async () => {
            await chrome.storage.local.set({
                [BUFFER_KEY]: [],
                [UNSENT_KEY]: [],
                [META_KEY]: {
                    lastFlushTs: null,
                    lastFlushStatus: 'idle',
                    backoffUntilTs: 0
                }
            });
        }).then(() => {
            sendResponse({ ok: true });
        });
        return true;
    }
});
