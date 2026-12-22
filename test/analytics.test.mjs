import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics, dayKey, ANALYTICS_SPEC, ANALYTICS_KEY } from '../public/analytics.mjs';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    dump: () => m,
  };
}

const T0 = new Date(2026, 11, 22, 10, 0, 0).getTime(); // local time, 2026-12-22 10:00

test('dayKey uses the local calendar day', () => {
  assert.equal(dayKey(T0), '2026-12-22');
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
});

test('track aggregates on-device stats and persists across reloads', () => {
  const storage = fakeStorage();
  let now = T0;
  const a = createAnalytics({ storage, now: () => now });

  a.track('shard_view', { channel: 'c', shard: 's1' });
  a.track('shard_view', { channel: 'c', shard: 's2' });
  now += 4200;
  a.track('dwell', { channel: 'c', shard: 's1', ms: 4200 });
  a.track('like', { channel: 'c', shard: 's1' });
  a.track('skip', { channel: 'c', shard: 's2' });
  a.track('mutate', { channel: 'c', shard: 's2' });
  a.track('poll_vote', { channel: 'c', shard: 's1', option: 'A' });

  const s = a.stats();
  assert.equal(s.shards, 2);
  assert.equal(s.likes, 1);
  assert.equal(s.skips, 1);
  assert.equal(s.mutates, 1);
  assert.equal(s.polls, 1);
  assert.equal(s.dwellMs, 4200);
  assert.equal(s.todayShards, 2);
  assert.equal(s.streak, 1);
  assert.equal(s.sessions, 1);
  assert.equal(s.activeDays, 1);

  // A second visit on the same device picks up where it left off.
  now = T0 + 3600_000;
  const b = createAnalytics({ storage, now: () => now });
  const s2 = b.stats();
  assert.equal(s2.sessions, 2);
  assert.equal(s2.shards, 2);
  assert.equal(s2.dwellMs, 4200);
  assert.equal(s2.pending, 7); // events survived the reload
  assert.ok(storage.getItem(ANALYTICS_KEY));
});

test('streak counts consecutive active days and tolerates a quiet today', () => {
  const storage = fakeStorage();
  let now = new Date(2026, 11, 18, 9, 0, 0).getTime();
  const a = createAnalytics({ storage, now: () => now });
  for (let i = 0; i < 3; i++) {
    a.track('shard_view', { channel: 'c', shard: 's' + i });
    now += 24 * 3600_000;
  }
  // active on 18, 19, 20 → on 21 (nothing yet today) the streak still reads 2? no: 18–20 = 3 days, yesterday = 20
  assert.equal(dayKey(now - 24 * 3600_000), '2026-12-20');
  assert.equal(a.stats().streak, 3);

  // skipping a full day breaks the streak
  now += 2 * 24 * 3600_000; // 2026-12-22
  assert.equal(a.stats().streak, 0);
  a.track('shard_view', { channel: 'c', shard: 's9' });
  assert.equal(a.stats().streak, 1);
});

test('nothing leaves the device without an endpoint', () => {
  let sent = 0;
  const a = createAnalytics({ storage: fakeStorage(), send: () => { sent += 1; return true; } });
  for (let i = 0; i < 100; i++) a.track('shard_view', { channel: 'c', shard: 's' + i });
  assert.equal(a.flush(), 0);
  assert.equal(sent, 0);
  assert.equal(a.stats().pending, 100);
});

test('flush ships one batch with the spec header and clears what was sent', () => {
  const calls = [];
  const a = createAnalytics({
    storage: fakeStorage(),
    endpoint: 'https://collector.example/events',
    version: '0.2.0',
    now: () => T0,
    send: (url, payload) => { calls.push({ url, payload }); return true; },
  });
  for (let i = 0; i < 95; i++) a.track('shard_view', { channel: 'c', shard: 's' + i });

  // auto-flush kicked in at 40 and 80; the rest is still queued
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://collector.example/events');
  assert.equal(calls[0].payload.spec, ANALYTICS_SPEC);
  assert.equal(calls[0].payload.v, '0.2.0');
  assert.equal(calls[0].payload.events.length, 40);
  assert.equal(calls[0].payload.events[0].n, 'shard_view');

  assert.equal(a.stats().pending, 15);
  assert.equal(a.flush(), 15);
  assert.equal(a.stats().pending, 0);
  assert.equal(calls.length, 3);
});

test('a failing transport keeps events queued for later', () => {
  const a = createAnalytics({ storage: fakeStorage(), endpoint: 'https://x', send: () => false });
  for (let i = 0; i < 45; i++) a.track('skip', { channel: 'c', shard: 's' + i });
  assert.equal(a.stats().pending, 45);
  assert.equal(a.flush(), 0);
  assert.equal(a.stats().pending, 45);
});

test('queue is capped so storage never grows without bound', () => {
  const a = createAnalytics({ storage: fakeStorage() });
  for (let i = 0; i < 700; i++) a.track('shard_view', { channel: 'c', shard: 's' + i });
  assert.equal(a.stats().pending, 500);
  assert.equal(a.dump().queue[0].p.shard, 's_200'.replace('_', ''));
  assert.equal(a.stats().shards, 700); // aggregates are exact even though the raw queue is capped
});

test('end() records session length and flushes', () => {
  const calls = [];
  let now = T0;
  const a = createAnalytics({
    storage: fakeStorage(),
    endpoint: 'https://x',
    now: () => now,
    send: (u, p) => { calls.push(p); return true; },
  });
  a.track('app_open', {});
  now += 60_000;
  a.end();
  const last = calls.at(-1);
  const endEv = last.events.find((e) => e.n === 'session_end');
  assert.ok(endEv);
  assert.equal(endEv.p.ms, 60_000);
  assert.equal(a.stats().pending, 0);
});

test('corrupt storage never throws and starts fresh', () => {
  const storage = fakeStorage();
  storage.setItem(ANALYTICS_KEY, '{not json');
  const a = createAnalytics({ storage });
  assert.equal(a.stats().shards, 0);
  a.track('shard_view', {});
  assert.equal(a.stats().shards, 1);
});