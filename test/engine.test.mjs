import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadChannels } from '../src/channels.mjs';
import { createEngine } from '../public/engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const channels = loadChannels(path.join(ROOT, 'channels'));

async function collect(engine, query) {
  const events = [];
  for await (const ev of engine.stream(query)) events.push(ev);
  return events;
}

test('stream emits meta → delta* → ready, and deltas rebuild the body', async () => {
  const engine = createEngine({ channels });
  const events = await collect(engine, { channelId: 'cosmos-rewind-zh' });
  assert.equal(events[0].event, 'meta');
  assert.equal(events.at(-1).event, 'ready');
  assert.ok(events.length > 5, 'streams in multiple chunks');
  const text = events.filter((e) => e.event === 'delta').map((e) => e.data.text).join('');
  assert.equal(text, events.at(-1).data.body);
  assert.ok(!('body' in events[0].data), 'meta must not leak the full body before it streams');
});

test('seq increments per channel', async () => {
  const engine = createEngine({ channels });
  const a = await collect(engine, { channelId: 'curiosity-wire' });
  const b = await collect(engine, { channelId: 'curiosity-wire' });
  const c = await collect(engine, { channelId: 'founder-almanac' });
  assert.equal(a[0].data.seq, 1);
  assert.equal(b[0].data.seq, 2);
  assert.equal(c[0].data.seq, 1);
});

test('mutate produces a child shard', async () => {
  const engine = createEngine({ channels });
  const first = await collect(engine, { channelId: 'midnight-radio-zh' });
  const parentId = first[0].data.id;
  const child = await collect(engine, { channelId: 'midnight-radio-zh', mutate: parentId });
  assert.equal(child[0].data.parent, parentId);
  assert.equal(child[0].data.material, first[0].data.material);
});

test('feedback moves the interest vector and shows up in the next "why"', async () => {
  const engine = createEngine({ channels });
  const first = await collect(engine, { channelId: 'founder-almanac' });
  const tags = first[0].data.tags;
  const after = engine.feedback({ shardId: first[0].data.id, signal: 'like', dwellMs: 5000 });
  assert.equal(after.count, 1);
  assert.ok(after.tags.some((t) => tags.includes(t.tag)), 'liked tags appear in the vector');

  const next = await collect(engine, { channelId: 'founder-almanac' });
  assert.notEqual(next[0].data.why, 'First contact: random for now. Keep scrolling and it learns.');
});

test('unknown channel and unknown shard are handled gracefully', async () => {
  const engine = createEngine({ channels });
  await assert.rejects(async () => {
    for await (const _ of engine.stream({ channelId: 'nope' })) { /* noop */ }
  }, /unknown channel/);
  const snap = engine.feedback({ shardId: 'sh_missing', signal: 'like' });
  assert.equal(snap.count, 0);
});

test('an LLM provider draft goes through the same envelope; failures fall back', async () => {
  const draftProvider = async ({ channel }) => ({
    kicker: 'CUSTOM',
    headline: 'A draft from a model',
    body: 'Body text produced by a model, streamed like everything else.',
    tags: ['Model-Written', 'custom'],
    hook: { q: 'Custom poll?', options: ['A', 'B'] },
    generator: { provider: 'openai-compatible', model: 'test-model' },
  });
  const good = createEngine({ channels, provider: draftProvider });
  const evs = await collect(good, { channelId: 'curiosity-wire' });
  assert.equal(evs[0].data.headline, 'A draft from a model');
  assert.equal(evs[0].data.generator.model, 'test-model');
  assert.deepEqual(evs[0].data.tags, ['model-written', 'custom']);
  assert.equal(evs.at(-1).data.body, 'Body text produced by a model, streamed like everything else.');

  const flaky = createEngine({ channels, provider: async () => { throw new Error('boom'); } });
  const fallback = await collect(flaky, { channelId: 'curiosity-wire' });
  assert.equal(fallback[0].data.generator.provider, 'procedural');
});