/**
 * Infinito analytics — tiny, local-first, privacy-respecting (infinito-analytics/0.1).
 *
 * Design rules
 *   - Nothing leaves the device unless the app is configured with an `endpoint`
 *     (window.INFINITO_ANALYTICS_ENDPOINT or <meta name="infinito-analytics">).
 *   - Aggregates (days active, streak, dwell time) always stay on-device so the
 *     feed can show "your own numbers" without any backend.
 *   - Events are queued in storage (capped) so a dead network or a closed tab
 *     never loses them; `flush()` ships a batch with sendBeacon (survives unload).
 *   - Zero dependencies, no DOM access — the same module runs in Node tests.
 */

export const ANALYTICS_SPEC = 'infinito-analytics/0.1';
export const ANALYTICS_KEY = 'infinito.analytics.v1';

const MAX_QUEUE = 500;
const BATCH = 40;

const pad2 = (n) => String(n).padStart(2, '0');

/** Local calendar day key, e.g. 2026-12-22. */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function emptyState(now) {
  return {
    v: 1,
    firstSeen: now,
    sessions: 0,
    queue: [],
    totals: { shards: 0, likes: 0, skips: 0, mutates: 0, polls: 0, dwellMs: 0 },
    days: {},
  };
}

function load(storage, now) {
  if (!storage) return emptyState(now);
  try {
    const raw = storage.getItem(ANALYTICS_KEY);
    if (!raw) return emptyState(now);
    const s = JSON.parse(raw);
    if (!s || s.v !== 1 || typeof s.days !== 'object') return emptyState(now);
    s.queue = Array.isArray(s.queue) ? s.queue : [];
    s.totals = { ...emptyState(now).totals, ...(s.totals || {}) };
    return s;
  } catch {
    return emptyState(now);
  }
}

function defaultSend(url, payload) {
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) return true;
    }
  } catch { /* fall through to fetch */ }
  try {
    if (typeof fetch === 'function') {
      fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {});
      return true;
    }
  } catch { /* ignore */ }
  return false;
}

/**
 * @param {object} opts
 * @param {{getItem(k:string):string|null,setItem(k:string,v:string):void}|null} [opts.storage]
 * @param {string} [opts.endpoint]  collector URL; empty string = purely local (default)
 * @param {string} [opts.version]   app version, sent with every batch
 * @param {() => number} [opts.now]
 * @param {(url:string, payload:object) => boolean} [opts.send]  injectable transport (tests)
 */
export function createAnalytics(opts = {}) {
  const { storage = null, endpoint = '', version = '0.1', now = () => Date.now(), send = defaultSend } = opts;

  const state = load(storage, now());
  const sid = 's_' + Math.floor(now() % 1e9).toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  let sessionStart = now();

  state.sessions += 1;
  if (!state.firstSeen) state.firstSeen = now();
  persist();

  function persist() {
    if (!storage) return;
    try {
      storage.setItem(ANALYTICS_KEY, JSON.stringify(state));
    } catch { /* storage full / private mode — keep going in memory */ }
  }

  function day(ts) {
    const k = dayKey(ts);
    if (!state.days[k]) state.days[k] = { shards: 0, ms: 0 };
    return state.days[k];
  }

  /** Update cumulative aggregates derived from an event. */
  function aggregate(name, props, t) {
    const d = day(t);
    const T = state.totals;
    switch (name) {
      case 'shard_view':
        T.shards += 1;
        d.shards += 1;
        break;
      case 'dwell': {
        const ms = Math.max(0, Math.round(Number(props && props.ms) || 0));
        T.dwellMs += ms;
        d.ms += ms;
        break;
      }
      case 'like':
        T.likes += 1;
        break;
      case 'skip':
        T.skips += 1;
        break;
      case 'mutate':
        T.mutates += 1;
        break;
      case 'poll_vote':
        T.polls += 1;
        break;
      default:
        break;
    }
  }

  /**
   * Record an event. Never throws.
   * @param {string} name   e.g. shard_view, dwell, like, skip, mutate, poll_vote, app_open, channel_switch, shard_ready, install
   * @param {object} [props] flat JSON-able properties (no PII)
   */
  function track(name, props = {}) {
    const t = now();
    const event = { n: String(name), t, p: props };
    state.queue.push(event);
    if (state.queue.length > MAX_QUEUE) state.queue.splice(0, state.queue.length - MAX_QUEUE);
    aggregate(name, props, t);
    persist();
    if (endpoint && state.queue.length >= BATCH) flush();
    return event;
  }

  /**
   * Ship one batch (<= BATCH events) to the configured endpoint.
   * @returns {number} how many events were handed off (0 if nothing sent)
   */
  function flush() {
    if (!endpoint || !state.queue.length) return 0;
    const batch = state.queue.slice(0, BATCH);
    const payload = { spec: ANALYTICS_SPEC, v: version, sentAt: now(), events: batch };
    let ok = false;
    try {
      ok = !!send(endpoint, payload);
    } catch {
      ok = false;
    }
    if (ok) {
      state.queue.splice(0, batch.length);
      persist();
      return batch.length;
    }
    return 0;
  }

  /** Consecutive active days ending today (or yesterday, if today is still empty). */
  function streak() {
    const keys = Object.keys(state.days).filter((k) => state.days[k].shards > 0 || state.days[k].ms > 0).sort();
    if (!keys.length) return 0;
    const has = new Set(keys);
    const cursor = new Date(now());
    cursor.setHours(12, 0, 0, 0);
    if (!has.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
    let n = 0;
    while (has.has(dayKey(cursor.getTime()))) {
      n += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return n;
  }

  /** Local-only aggregate snapshot — what the "your numbers" panel shows. */
  function stats() {
    const t = now();
    const T = state.totals;
    const d = state.days[dayKey(t)] || { shards: 0, ms: 0 };
    return {
      shards: T.shards,
      likes: T.likes,
      skips: T.skips,
      mutates: T.mutates,
      polls: T.polls,
      dwellMs: T.dwellMs,
      todayShards: d.shards,
      todayMs: d.ms,
      activeDays: Object.keys(state.days).length,
      streak: streak(),
      sessions: state.sessions,
      pending: state.queue.length,
      firstSeen: state.firstSeen,
      sessionMs: t - sessionStart,
    };
  }

  /** Session teardown: record length, then try one last flush. */
  function end() {
    track('session_end', { ms: now() - sessionStart });
    flush();
  }

  /** Test / debug helper: inspect the raw buffer. */
  function dump() {
    return JSON.parse(JSON.stringify(state));
  }

  return { track, flush, stats, end, dump, sid };
}