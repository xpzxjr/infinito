import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadChannels } from '../src/channels.mjs';
import {
  SPEC,
  generateShard,
  createInterest,
  applyFeedback,
  topTags,
  explainWhy,
  chunkText,
  hashStr,
  mulberry32,
  pick,
} from '../public/muse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const channels = loadChannels(path.join(ROOT, 'channels'));

test('channel files load and validate', () => {
  assert.equal(channels.length, 4);
  for (const ch of channels) {
    assert.ok(ch.id && ch.name && ch.lang, 'channel has identity');
    assert.ok(ch.materials.length >= 10, `${ch.id} has a real material pool`);
    assert.ok(ch.palettes.every((p) => p.length === 4), `${ch.id} palettes are 4-colour`);
  }
});

test('all channels share the same id space rules', () => {
  const ids = channels.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('PRNG is deterministic and stable', () => {
  assert.equal(hashStr('infinito'), hashStr('infinito'));
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  assert.equal(pick(mulberry32(7), ['a', 'b', 'c']), pick(mulberry32(7), ['a', 'b', 'c']));
});

test('generateShard is deterministic for identical input', () => {
  for (const ch of channels) {
    const args = { channel: ch, interest: createInterest(), seq: 3, now: 1700000000000 };
    const a = generateShard(args);
    const b = generateShard(args);
    assert.deepEqual(a, b);
  }
});

test('shard envelope follows infinito/0.1', () => {
  for (const ch of channels) {
    const s = generateShard({ channel: ch, seq: 1, now: 1700000000000 });
    assert.equal(s.spec, SPEC);
    assert.match(s.id, /^sh_[a-z0-9]{4,10}$/);
    assert.equal(s.channel, ch.id);
    assert.equal(s.lang, ch.lang);
    assert.ok(s.kicker.length > 0);
    assert.ok(s.headline.length > 0);
    assert.ok(s.body.length > 20);
    assert.ok(s.tags.length >= 2 && s.tags.length <= 5);
    assert.deepEqual(Object.keys(s.visual).sort(), ['motif', 'palette', 'seed']);
    assert.equal(s.visual.palette.length, 4);
    assert.ok(ch.motifs.includes(s.visual.motif));
    assert.ok(s.hook && s.hook.type === 'poll' && s.hook.options.length === 2);
    assert.equal(s.parent, null);
    assert.equal(s.generator.provider, 'procedural');
  }
});

test('exclude removes materials from the pool', () => {
  const ch = channels[0];
  const keep = ch.materials[5];
  const exclude = ch.materials.filter((m) => m.id !== keep.id).map((m) => m.id);
  let hits = 0;
  for (let seq = 1; seq <= 12; seq++) {
    const s = generateShard({ channel: ch, seq, exclude, now: 1700000000000 + seq });
    if (s.material === keep.id) hits++;
  }
  assert.equal(hits, 12, 'only the non-excluded material can be picked');
});

test('a mutation is a child of its parent and crosses its material over', () => {
  for (const ch of channels) {
    const parent = generateShard({ channel: ch, seq: 1, now: 1700000000000 });
    const child = generateShard({ channel: ch, parent, seq: 2, now: 1700000000001 });
    assert.equal(child.parent, parent.id);
    assert.equal(child.material, parent.material, 'mutation keeps the parent material');
    assert.notEqual(child.id, parent.id);
    assert.notEqual(child.headline, parent.headline);
    assert.notEqual(child.body, parent.body);
  }
});

test('sequencing explores the whole material pool', () => {
  for (const ch of channels) {
    const seen = new Set();
    for (let seq = 1; seq <= 60; seq++) {
      const s = generateShard({ channel: ch, seq, now: 1700000000000 + seq * 7919 });
      seen.add(s.material);
    }
    assert.equal(seen.size, ch.materials.length, `${ch.id}: every material shows up within 60 shards`);
  }
});

test('interest vector reacts to signals', () => {
  const interest = createInterest();
  const shard = { tags: ['space', 'moon'] };
  applyFeedback(interest, shard, 'like');
  assert.ok(interest.weights.space > 0.9);
  assert.ok(interest.weights.moon > 0.9);
  applyFeedback(interest, shard, 'skip');
  assert.ok(interest.weights.space < 0.9);
  applyFeedback(interest, shard, 'dwell', 40000);
  assert.ok(interest.weights.space > 0);
  assert.equal(interest.count, 3);
  assert.equal(topTags(interest, 1)[0].weight > 0, true);
});

test('explainWhy is honest about fresh vs informed streams', () => {
  const zhFresh = explainWhy('zh', ['moon'], {});
  assert.match(zhFresh, /第一次见面/);
  const zhInformed = explainWhy('zh', ['moon', 'space'], { moon: 1.2 });
  assert.match(zhInformed, /moon/);
  const enExplore = explainWhy('en', ['ocean'], { space: 1.5 });
  assert.match(enExplore, /detour/);
});

test('chunkText round-trips the body', () => {
  for (const ch of channels) {
    const s = generateShard({ channel: ch, seq: 1, now: 1700000000000 });
    const chunks = chunkText(s.body, ch.lang);
    assert.ok(chunks.length > 3, 'streams in several chunks');
    assert.equal(chunks.join(''), s.body);
  }
});