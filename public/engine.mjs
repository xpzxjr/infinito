/**
 * Infinito Engine — the stateful loop that turns a Channel into a stream of Shards.
 *
 * Isomorphic: the Node server runs it with real SSE pacing; the single-file demo
 * runs the very same engine inside the browser. Zero dependencies.
 *
 *   const engine = createEngine({ channels })
 *   for await (const ev of engine.stream({ channelId })) { … }   // meta → delta… → ready
 *   engine.feedback({ shardId, signal: 'like', dwellMs })
 */

import {
  generateShard,
  finalizeShard,
  chunkText,
  createInterest,
  applyFeedback,
  topTags,
} from './muse.mjs';

const SIGNALS = new Set(['like', 'skip', 'dwell']);

export function createEngine({ channels = [], provider = null, now = () => Date.now() } = {}) {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const interest = createInterest();
  const store = new Map(); // shard id → shard (in-memory lineage in v0.1)
  const seqByChannel = new Map();

  function snapshotInterest() {
    return {
      count: interest.count,
      tags: topTags(interest, 8)
        .filter((t) => t.weight > 0.01)
        .map((t) => ({ tag: t.tag, weight: Math.round(t.weight * 100) / 100 })),
    };
  }

  function publicChannel(c) {
    return {
      id: c.id,
      name: c.name,
      nameEn: c.nameEn || c.name,
      tagline: c.tagline || '',
      taglineEn: c.taglineEn || '',
      lang: c.lang,
      kind: c.kind,
      cadenceMs: c.cadenceMs || 9000,
      accent: c.accent || '#7c5cff',
      materialCount: (c.materials || []).length,
    };
  }

  return {
    listChannels: () => channels.map(publicChannel),
    hasChannel: (id) => byId.has(id),
    getInterest: snapshotInterest,

    /**
     * Stream one shard: `meta` → `delta`* → `ready`.
     * `mutate` = id of a previous shard → the new shard is its child (crossover).
     * `exclude` = recently seen material ids, to avoid repeats.
     */
    async *stream({ channelId, mutate = null, exclude = [] } = {}) {
      const channel = byId.get(channelId);
      if (!channel) throw new Error(`unknown channel: ${channelId}`);

      const parent = mutate ? store.get(mutate) || null : null;
      const seq = (seqByChannel.get(channelId) || 0) + 1;
      seqByChannel.set(channelId, seq);

      let shard = null;
      if (provider) {
        try {
          const draft = await provider({
            channel,
            parent,
            interest: interest.weights,
            exclude,
            now: now(),
          });
          if (draft && draft.headline && draft.body) {
            shard = finalizeShard({ channel, draft, parent, interest, seq, now: now() });
          }
        } catch {
          shard = null; // provider hiccup → procedural Muse takes over
        }
      }
      if (!shard) {
        shard = generateShard({ channel, parent, interest, seq, exclude, now: now() });
      }

      store.set(shard.id, shard);

      const { body, ...meta } = shard;
      yield { event: 'meta', data: meta };
      for (const chunk of chunkText(body, channel.lang)) {
        yield { event: 'delta', data: { text: chunk } };
      }
      yield {
        event: 'ready',
        data: { id: shard.id, body, hook: shard.hook, tags: shard.tags, why: shard.why, parent: shard.parent },
      };
    },

    feedback({ shardId, signal, dwellMs = 0 } = {}) {
      const shard = store.get(shardId);
      if (shard && SIGNALS.has(signal)) {
        applyFeedback(interest, shard, signal, Number(dwellMs) || 0);
      }
      return snapshotInterest();
    },
  };
}