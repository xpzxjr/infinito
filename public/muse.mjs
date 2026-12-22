/**
 * Infinito Muse — the isomorphic generation core.
 *
 * Runs unchanged in the browser (single-file demo) and in Node (server mode).
 * Zero dependencies. Deterministic for a given (channel, seq, parent, now).
 *
 *   draft   = { kicker, headline, body, tags[], hook }
 *   shard   = draft + protocol envelope (spec, id, visual, why, parent, generator…)
 *
 * The built-in procedural Muse is the "zero-key" fallback: it needs no model,
 * no network, no API key. The server can swap in any LLM through a provider;
 * its draft goes through the exact same finalizeShard() envelope.
 */

export const SPEC = 'infinito/0.1';
export const MUSE_VERSION = 'infinito-muse-0.1';

/* ------------------------------------------------------------------ */
/* Deterministic randomness                                            */
/* ------------------------------------------------------------------ */

export function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function uniq(arr) {
  return [...new Set(arr)];
}

const pad = (n, w = 3) => String(n).padStart(w, '0');

/* ------------------------------------------------------------------ */
/* Interest vector — lives on the user's device, never uploaded        */
/* ------------------------------------------------------------------ */

export function createInterest() {
  return { weights: {}, count: 0 };
}

export function topTags(interest, n = 6) {
  return Object.entries(interest.weights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([tag, weight]) => ({ tag, weight }));
}

/**
 * Signals: 'like' (+1) · 'skip' (−0.7) · 'dwell' (0…1.5, scaled by dwellMs)
 * Weights decay 1% per observation so taste is allowed to drift.
 */
export function applyFeedback(interest, shard, signal, dwellMs = 0) {
  if (!shard || !Array.isArray(shard.tags)) return interest;
  let delta = 0;
  if (signal === 'like') delta = 1;
  else if (signal === 'skip') delta = -0.7;
  else if (signal === 'dwell') delta = Math.max(0, Math.min(1.5, dwellMs / 40000));
  else return interest;

  for (const tag of shard.tags) {
    const next = (interest.weights[tag] ?? 0) + delta;
    interest.weights[tag] = Math.max(-2, Math.min(6, next));
  }
  for (const k of Object.keys(interest.weights)) interest.weights[k] *= 0.99;
  interest.count += 1;
  return interest;
}

/* ------------------------------------------------------------------ */
/* "Why you're seeing this" — every shard explains its own push        */
/* ------------------------------------------------------------------ */

export function explainWhy(lang, tags, weights) {
  const w = weights || {};
  const hits = tags.filter((t) => (w[t] || 0) > 0.05).sort((a, b) => (w[b] || 0) - (w[a] || 0)).slice(0, 2);
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.05).slice(0, 1).map(([k]) => k);

  if (lang === 'zh') {
    if (hits.length) return `你最近对「${hits.join('」「')}」停留更久，所以推给你。`;
    if (top.length) return `换个方向：跳出「${top[0]}」，随机探索一条新岔路。`;
    return '第一次见面：先随机走走，你滑久了它就会懂你。';
  }
  if (hits.length) return `You lingered on ${hits.join(' & ')} lately — so here is more of it.`;
  if (top.length) return `A detour away from ${top[0]} — exploring something new.`;
  return 'First contact: random for now. Keep scrolling and it learns.';
}

/* ------------------------------------------------------------------ */
/* Polls per channel kind                                              */
/* ------------------------------------------------------------------ */

const POLLS = {
  counterfactual: {
    zh: [
      { q: '你敢搬进这条时间线吗？', options: ['敢', '不敢'] },
      { q: '这条岔路，你想继续往下看吗？', options: ['想看', '太黑了'] },
      { q: '如果只能保留一个世界——', options: ['原来的', '这条'] },
    ],
    en: [
      { q: 'Would you live in this timeline?', options: ['In', 'Pass'] },
      { q: 'Keep pulling this thread?', options: ['Pull it', 'Too dark'] },
    ],
  },
  almanac: {
    en: [
      { q: 'Would you bet on this for 2027?', options: ['Yes', 'Not yet'] },
      { q: 'Feature, or a company?', options: ['Feature', 'Company'] },
      { q: 'Is the wedge big enough?', options: ['Big enough', 'Too narrow'] },
    ],
    zh: [
      { q: '2027 年，你会押注它吗？', options: ['会', '先观望'] },
      { q: '这是功能，还是一家公司？', options: ['功能', '公司'] },
    ],
  },
  radio: {
    zh: [
      { q: '此刻的你——', options: ['还醒着', '在梦里'] },
      { q: '要不要把这句话发给那个人？', options: ['发', '算了'] },
      { q: '听完这首，就去睡吗？', options: ['好', '再等等'] },
      { q: '你那边现在几点？', options: ['也很晚', '还早'] },
    ],
    en: [
      { q: 'Are you still awake?', options: ['Still awake', 'Dreaming'] },
      { q: 'Send it?', options: ['Send', 'Leave it'] },
    ],
  },
  fact: {
    en: [
      { q: 'Did you know this?', options: ['Yep', 'Nope'] },
      { q: 'Did that just bend your brain a little?', options: ['Yes', 'No'] },
      { q: 'Tell a friend tonight?', options: ['Definitely', 'Maybe'] },
    ],
    zh: [
      { q: '你之前知道吗？', options: ['知道', '不知道'] },
      { q: '今晚讲给朋友听？', options: ['一定', '也许'] },
    ],
  },
};

const RADIO_ENDINGS = [
  '夜还长，别急着回答。',
  '把这句话留在风里，风会替你转交。',
  '如果此刻还有谁没睡，就当是说给他听的。',
  '晚安，如果还说得出口的话。',
];

/* ------------------------------------------------------------------ */
/* Composers — one per channel kind. Each returns a draft.             */
/* `other` is set when this shard is a mutation (crossover).           */
/* ------------------------------------------------------------------ */

function composeCounterfactual(rng, ch, m, other, seq) {
  const zh = ch.lang === 'zh';
  let headline;
  let body;
  if (other) {
    headline = zh ? `如果${m.p}，而且${other.p}` : `What if ${m.p} — and also ${other.p}`;
    body = zh
      ? `${m.c}${pick(rng, ['另一边，', '而在另一条岔路上，', '再叠上另一个变量：'])}${other.c}${pick(rng, [m.e, other.e])}`
      : `${m.c} Meanwhile, ${other.c} ${pick(rng, [m.e, other.e])}`;
  } else {
    headline = zh ? (rng() < 0.22 ? `假如${m.p}` : `如果${m.p}`) : `What if ${m.p}`;
    body = `${m.c}${m.e}`;
  }
  return {
    kicker: zh ? `岔路 #${pad(seq)} · ${m.era || '另一条时间线'}` : `FORK #${pad(seq)} · ${m.era || 'alternate timeline'}`,
    headline,
    body,
    tags: uniq([...m.tags, ...(other ? other.tags : [])]).slice(0, 4),
    hook: pick(rng, POLLS.counterfactual[ch.lang] || POLLS.counterfactual.en),
  };
}

function composeAlmanac(rng, ch, m, other, seq) {
  const headline = other ? `${m.s} × ${other.s}` : m.t;
  const body = other
    ? `Two 2027 signals collide. ${m.b} Now add ${other.s}: ${other.b}`
    : `${m.b} ${m.u}`;
  return {
    kicker: `SIGNAL #${pad(seq)} · ${m.sector || channelSector(ch)}`,
    headline,
    body,
    tags: uniq([...m.tags, ...(other ? other.tags : [])]).slice(0, 4),
    hook: pick(rng, POLLS.almanac[ch.lang] || POLLS.almanac.en),
  };
}

function channelSector(ch) {
  return (ch.baseTags && ch.baseTags[0]) || '2027';
}

function composeRadio(rng, ch, m, other, seq) {
  const headline = other ? `${m.t}，还有${other.t}` : m.t;
  const body = other
    ? `${m.l[0]}\n${other.l[1]}\n${pick(rng, RADIO_ENDINGS)}`
    : m.l.join('\n');
  return {
    kicker: `凌晨 3:${pad((seq * 17 + 3) % 60, 2)} · 第 ${pad(seq, 2)} 封`,
    headline,
    body,
    tags: uniq([...m.tags, ...(other ? other.tags : [])]).slice(0, 4),
    hook: pick(rng, POLLS.radio[ch.lang] || POLLS.radio.zh),
  };
}

function composeFact(rng, ch, m, other, seq) {
  const headline = other ? `${m.s} × ${other.s}` : m.t;
  const body = other ? `${m.b} Meanwhile — ${other.b}` : `${m.b} ${m.r}`;
  return {
    kicker: `CURIOSITY WIRE · #${pad(seq)}`,
    headline,
    body,
    tags: uniq([...m.tags, ...(other ? other.tags : [])]).slice(0, 4),
    hook: pick(rng, POLLS.fact[ch.lang] || POLLS.fact.en),
  };
}

const COMPOSERS = {
  counterfactual: composeCounterfactual,
  almanac: composeAlmanac,
  radio: composeRadio,
  fact: composeFact,
};

/* ------------------------------------------------------------------ */
/* Envelope                                                            */
/* ------------------------------------------------------------------ */

function normalizeTag(t) {
  return String(t).toLowerCase().trim().replace(/[^a-z0-9\u4e00-\u9fff-]+/g, '-').replace(/^-+|-+$/g, '');
}

export function finalizeShard({ channel, draft, parent = null, interest = null, seq = 1, now = Date.now(), rng = null }) {
  const r = rng || mulberry32(hashStr([channel.id, seq, parent?.id ?? '', now].join('|')));
  const palettes = channel.palettes && channel.palettes.length
    ? channel.palettes
    : [['#0a0c1a', '#1d1b4b', '#7c5cff', '#ffb86b']];
  const palette = pick(r, palettes);
  const motifs = channel.motifs && channel.motifs.length ? channel.motifs : ['orbit'];
  const motif = pick(r, motifs);

  const tags = uniq(
    (Array.isArray(draft.tags) && draft.tags.length ? draft.tags : channel.baseTags || [channel.kind])
      .map(normalizeTag)
      .filter(Boolean),
  ).slice(0, 5);

  const why = draft.why || explainWhy(channel.lang, tags, interest?.weights || null);
  const id = 'sh_' + hashStr([channel.id, seq, parent?.id ?? '', draft.headline].join('|')).toString(36).padStart(7, '0').slice(0, 7);

  return {
    spec: SPEC,
    id,
    channel: channel.id,
    seq,
    createdAt: new Date(now).toISOString(),
    lang: channel.lang,
    kicker: String(draft.kicker || '').slice(0, 60),
    headline: String(draft.headline || '').slice(0, 120),
    body: String(draft.body || '').slice(0, 600),
    tags,
    visual: { motif, palette, seed: Math.floor(r() * 1e9) },
    hook: draft.hook && draft.hook.q ? { type: 'poll', question: String(draft.hook.q).slice(0, 90), options: (draft.hook.options || []).slice(0, 2).map((o) => String(o).slice(0, 24)) } : null,
    why,
    parent: parent?.id ?? null,
    material: draft.material ?? null,
    generator: draft.generator || { provider: 'procedural', model: MUSE_VERSION },
  };
}

/* ------------------------------------------------------------------ */
/* The procedural generator                                            */
/* ------------------------------------------------------------------ */

export function generateShard({ channel, parent = null, interest = null, seq = 1, exclude = [], now = Date.now() }) {
  const rng = mulberry32(hashStr([channel.id, seq, parent?.id ?? '', now].join('|')));
  const weights = interest?.weights ?? {};
  const all = channel.materials || [];
  if (!all.length) throw new Error(`channel "${channel.id}" has no materials`);
  const pool = all.filter((m) => !exclude.includes(m.id));
  const materials = pool.length ? pool : all;

  // Greedy weighted choice: tags the listener lingers on pull harder, plus a
  // dash of randomness so the stream never collapses into one theme.
  function choose(skipId = null) {
    let best = null;
    let bestScore = -Infinity;
    for (const m of materials) {
      if (skipId && m.id === skipId) continue;
      let fit = 0;
      for (const t of m.tags || []) fit += Math.max(0, weights[t] || 0);
      const score = fit + rng() * 1.4;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  const parentMaterial = parent?.material ? all.find((m) => m.id === parent.material) : null;
  let material;
  let other = null;
  if (parentMaterial) {
    material = parentMaterial;
    other = choose(parentMaterial.id);
  } else {
    material = choose();
  }
  if (!material) material = materials[0];

  const compose = COMPOSERS[channel.kind] || composeCounterfactual;
  const draft = compose(rng, channel, material, other, seq);
  draft.material = material.id;

  return finalizeShard({ channel, draft, parent, interest, seq, now, rng });
}

/* ------------------------------------------------------------------ */
/* Streaming helpers                                                   */
/* ------------------------------------------------------------------ */

export function chunkText(text, lang = 'zh') {
  const out = [];
  if (!text) return out;
  if (lang === 'zh') {
    for (let i = 0; i < text.length; i += 3) out.push(text.slice(i, i + 3));
  } else {
    const words = text.match(/\S+\s*/g) || [];
    for (let i = 0; i < words.length; i += 2) out.push(words[i] + (words[i + 1] || ''));
  }
  return out;
}