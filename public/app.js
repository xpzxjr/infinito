/**
 * Infinito feed client.
 * Works in two modes with the same code:
 *   - server mode: talks SSE to /api/shard (Node server in src/)
 *   - demo mode:   runs the same engine in the browser (single-file docs/demo.html)
 */

import { createEngine } from './engine.mjs';
import { mulberry32 } from './muse.mjs';
import { createAnalytics } from './analytics.mjs';

/* ============================================================ helpers */

const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

/* ============================================================ state */

const state = {
  transport: null,
  channels: [],
  channel: null,
  cards: [],
  active: null,
  auto: true,
  pickedPoll: 0,
  stats: { seen: 0, liked: 0, skipped: 0, mutated: 0 },
  recent: new Map(), // channelId → recent material ids (sent as ?exclude=)
  analytics: null,
  offline: false,
};

/* ============================================================ analytics */

const APP_VERSION = '0.2.0';

function appStorage() {
  try {
    const k = '__inf.init';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null; // private mode / file:// with storage blocked → in-memory only
  }
}

function analyticsConfig() {
  const meta = document.querySelector('meta[name="infinito-analytics"]');
  return {
    endpoint: window.INFINITO_ANALYTICS_ENDPOINT || (meta && meta.content) || '',
    version: APP_VERSION,
    storage: appStorage(),
  };
}

function track(name, props) {
  try {
    if (state.analytics) state.analytics.track(name, props || {});
  } catch { /* analytics must never break the feed */ }
}

function logDwell(card) {
  if (!card || !card.shownAt || !card.shard || !card.shard.id) return;
  if (card.dwellLogged === card.shownAt) return;
  card.dwellLogged = card.shownAt;
  track('dwell', { channel: card.channel.id, shard: card.shard.id, ms: Math.max(0, Date.now() - card.shownAt) });
}

let feedEl = null;
let io = null;

/* ============================================================ transport */

function createServerTransport(channels) {
  return {
    mode: 'server',
    async listChannels() {
      return channels;
    },
    async *stream(query) {
      const qs = new URLSearchParams({ channel: query.channelId });
      if (query.mutate) qs.set('mutate', query.mutate);
      if (query.exclude && query.exclude.length) qs.set('exclude', query.exclude.join(','));
      const res = await fetch('/api/shard?' + qs.toString());
      if (!res.ok || !res.body) throw new Error('shard request failed: ' + res.status);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let event = 'message';
          let data = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (!data) continue;
          yield { event, data: JSON.parse(data) };
        }
      }
    },
    async feedback(p) {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(p),
      });
      if (!r.ok) throw new Error('feedback failed: ' + r.status);
      return r.json();
    },
  };
}

function createLocalTransport(channels) {
  const engine = createEngine({ channels });
  return {
    mode: 'demo',
    async listChannels() {
      return engine.listChannels();
    },
    async *stream(query) {
      const delay = 14;
      for await (const ev of engine.stream(query)) {
        if (ev.event === 'delta' && delay) await sleep(delay);
        yield ev;
      }
    },
    async feedback(p) {
      return engine.feedback(p);
    },
  };
}

const CHANNELS_CACHE_KEY = 'infinito.channels.v1';

async function resolveTransport() {
  // Single-file demo (docs/demo.html): never touch the network at all.
  if (window.INFINITO_DEMO && typeof DEMO_CHANNELS !== 'undefined') return createLocalTransport(DEMO_CHANNELS);
  try {
    const res = await fetch('/api/channels?full=1');
    if (res.ok) {
      const data = await res.json();
      // Keep an offline copy of the channels so the installed app still works with
      // no network: the same local engine (procedural composer) takes over.
      try {
        window.localStorage.setItem(CHANNELS_CACHE_KEY, JSON.stringify(data.channels));
      } catch { /* storage full / blocked — online mode still works */ }
      return createServerTransport(data.channels);
    }
  } catch {
    /* offline, or not served by the Node server → try caches, then demo mode */
  }
  try {
    const cached = JSON.parse(window.localStorage.getItem(CHANNELS_CACHE_KEY) || 'null');
    if (Array.isArray(cached) && cached.length) {
      state.offline = true;
      return createLocalTransport(cached);
    }
  } catch { /* ignore corrupt cache */ }
  if (typeof DEMO_CHANNELS !== 'undefined') return createLocalTransport(DEMO_CHANNELS);
  throw new Error('No channels: run the Infinito server, or open the single-file demo.');
}

/* ============================================================ generative art */

function hexToRgba(hex, a = 1) {
  let h = String(hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return `rgba(255,255,255,${a})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function drawStars(ctx, w, h, rng, n, alpha = 1) {
  const k = w / 800;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, (0.4 + rng() * 1.3) * k + 0.3, 0, TAU);
    ctx.fillStyle = `rgba(255,255,255,${(0.12 + rng() * 0.55) * alpha})`;
    ctx.fill();
  }
}

function drawOrbit(ctx, w, h, rng, pal) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, pal[0]);
  bg.addColorStop(0.55, pal[1]);
  bg.addColorStop(1, pal[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawStars(ctx, w, h, rng, 170);

  const cx = w * (0.58 + rng() * 0.2);
  const cy = h * (0.2 + rng() * 0.12);
  const R = Math.min(w, h) * (0.17 + rng() * 0.06);

  const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 3.4);
  glow.addColorStop(0, hexToRgba(pal[2], 0.5));
  glow.addColorStop(0.4, hexToRgba(pal[1], 0.3));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const pg = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.08, cx, cy, R);
  pg.addColorStop(0, pal[3]);
  pg.addColorStop(0.55, pal[2]);
  pg.addColorStop(1, pal[1]);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fillStyle = pg;
  ctx.fill();

  const tilt = -0.35 - rng() * 0.25;
  const rings = 5 + Math.floor(rng() * 4);
  const k = w / 900;
  for (let i = 0; i < rings; i++) {
    const rx = R * (1.45 + i * 0.28 + rng() * 0.1);
    const ry = rx * (0.24 + rng() * 0.06);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.strokeStyle = i % 2 ? hexToRgba(pal[3], 0.14 + rng() * 0.2) : hexToRgba(pal[2], 0.22 + rng() * 0.24);
    ctx.lineWidth = (1 + rng() * 1.6) * k + 0.4;
    ctx.stroke();
    const a = rng() * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rx, Math.sin(a) * ry, (2 + rng() * 3.2) * k + 0.6, 0, TAU);
    ctx.fillStyle = hexToRgba(pal[3], 0.9);
    ctx.fill();
    ctx.restore();
  }
}

function drawNebula(ctx, w, h, rng, pal) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, pal[1]);
  bg.addColorStop(0.5, pal[0]);
  bg.addColorStop(1, pal[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'lighter';
  const cols = [pal[2], pal[1], pal[3], pal[2]];
  for (let i = 0; i < 9; i++) {
    const x = rng() * w;
    const y = h * (0.06 + rng() * 0.5);
    const r = Math.min(w, h) * (0.2 + rng() * 0.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = cols[i % cols.length];
    g.addColorStop(0, hexToRgba(c, 0.32));
    g.addColorStop(0.5, hexToRgba(c, 0.1));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  drawStars(ctx, w, h, rng, 220);

  ctx.beginPath();
  ctx.arc(w * 0.5, h * 1.32, w * 0.72, Math.PI * 1.05, Math.PI * 1.95);
  ctx.strokeStyle = hexToRgba(pal[3], 0.3);
  ctx.lineWidth = 1.5 * (w / 900) + 0.5;
  ctx.stroke();
}

function drawRain(ctx, w, h, rng, pal) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, pal[1]);
  bg.addColorStop(0.62, pal[0]);
  bg.addColorStop(1, pal[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const x = rng() * w;
    const y = h * (0.12 + rng() * 0.5);
    const r = Math.min(w, h) * (0.04 + rng() * 0.12);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = i % 3 === 0 ? pal[3] : pal[2];
    g.addColorStop(0, hexToRgba(c, 0.22));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const n = Math.floor(w / 5) + 60;
  const k = w / 700;
  for (let i = 0; i < n; i++) {
    const x = rng() * (w + 200) - 100;
    const y = rng() * h;
    const len = (10 + rng() * 34) * k + 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.18, y + len);
    ctx.strokeStyle = i % 4 === 0 ? hexToRgba(pal[2], 0.28) : `rgba(255,255,255,${0.05 + rng() * 0.15})`;
    ctx.lineWidth = (0.5 + rng() * 0.8) * (w / 900) + 0.3;
    ctx.stroke();
  }

  const gg = ctx.createLinearGradient(0, h * 0.7, 0, h);
  gg.addColorStop(0, hexToRgba(pal[2], 0));
  gg.addColorStop(1, hexToRgba(pal[2], 0.18));
  ctx.fillStyle = gg;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
}

function drawSignal(ctx, w, h, rng, pal) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, pal[0]);
  bg.addColorStop(0.55, pal[1]);
  bg.addColorStop(1, pal[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawStars(ctx, w, h * 0.45, rng, 70, 0.55);

  const horizon = h * 0.58;
  const sx = w * (0.28 + rng() * 0.44);
  const sr = Math.min(w, h) * 0.13;
  const sg = ctx.createRadialGradient(sx, horizon, 0, sx, horizon, sr * 3);
  sg.addColorStop(0, hexToRgba(pal[3], 0.8));
  sg.addColorStop(0.35, hexToRgba(pal[2], 0.36));
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, horizon - sr * 3, w, sr * 3);
  ctx.beginPath();
  ctx.arc(sx, horizon, sr, Math.PI, TAU);
  ctx.fillStyle = hexToRgba(pal[3], 0.88);
  ctx.fill();

  ctx.strokeStyle = hexToRgba(pal[2], 0.2);
  ctx.lineWidth = Math.max(1, w / 900);
  const vx = w / 2;
  const vy = horizon - h * 0.02;
  for (let i = 0; i <= 14; i++) {
    const bx = (i / 14 - 0.5) * w * 2.2 + vx;
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo(bx, h * 1.02);
    ctx.stroke();
  }
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    const y = horizon + (h - horizon) * (t * t * 0.96 + 0.02);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const bars = 16 + Math.floor(rng() * 10);
  const bw = w / bars;
  const maxH = Math.min(w, h) * 0.3;
  for (let i = 0; i < bars; i++) {
    const bh = maxH * (0.04 + Math.pow(rng(), 2.2) * 0.96);
    const x = i * bw + bw * 0.2;
    const wd = bw * 0.6;
    const g = ctx.createLinearGradient(0, horizon - bh, 0, horizon);
    g.addColorStop(0, hexToRgba(pal[2], 0.9));
    g.addColorStop(1, hexToRgba(pal[2], 0.06));
    ctx.fillStyle = g;
    ctx.fillRect(x, horizon - bh, wd, bh);
    ctx.fillStyle = hexToRgba(pal[3], 0.95);
    ctx.fillRect(x, horizon - bh - 2, wd, 2.5);
  }

  ctx.fillStyle = hexToRgba(pal[3], 0.55);
  ctx.fillRect(0, horizon - 1, w, 1.5);

  const scanY = horizon - maxH * (0.3 + rng() * 0.6);
  const lg = ctx.createLinearGradient(0, scanY - 14, 0, scanY + 14);
  lg.addColorStop(0, 'rgba(0,0,0,0)');
  lg.addColorStop(0.5, hexToRgba(pal[3], 0.16));
  lg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(0, scanY - 14, w, 28);
}

function drawConstellation(ctx, w, h, rng, pal) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, pal[0]);
  bg.addColorStop(0.5, pal[1]);
  bg.addColorStop(1, pal[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawStars(ctx, w, h, rng, 190);

  const pts = [];
  for (let i = 0; i < 26; i++) {
    pts.push({ x: rng() * w * 0.86 + w * 0.07, y: h * (0.05 + rng() * 0.52), r: (1.4 + rng() * 2.2) * (w / 800) + 0.5 });
  }
  ctx.strokeStyle = hexToRgba(pal[2], 0.3);
  ctx.lineWidth = Math.max(1, w / 1000);
  for (let i = 0; i < pts.length; i++) {
    const near = pts
      .map((p, j) => ({ j, d: Math.hypot(p.x - pts[i].x, p.y - pts[i].y) }))
      .filter((o) => o.j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    for (const kk of near) {
      if (kk.j < i) continue;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[kk.j].x, pts[kk.j].y);
      ctx.stroke();
    }
  }
  for (const p of pts) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
    g.addColorStop(0, hexToRgba(pal[3], 0.55));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pal[3];
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
  }

  const cx = w * (0.6 + rng() * 0.2);
  const cy = h * 0.3;
  const R = Math.min(w, h) * 0.28;
  ctx.strokeStyle = hexToRgba(pal[2], 0.35);
  ctx.lineWidth = 1.5 * (w / 900) + 0.5;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.62, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
}

function renderArt(canvas, visual) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = (canvas.width = Math.max(1, Math.round(rect.width * dpr)));
  const h = (canvas.height = Math.max(1, Math.round(rect.height * dpr)));
  const ctx = canvas.getContext('2d');
  const pal = (visual && visual.palette) || ['#05060a', '#1b1a52', '#8b7bff', '#ffb86b'];
  const rng = mulberry32(((visual && visual.seed) || 1) >>> 0);

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, w, h);

  const motif = visual && visual.motif;
  if (motif === 'orbit') drawOrbit(ctx, w, h, rng, pal);
  else if (motif === 'nebula') drawNebula(ctx, w, h, rng, pal);
  else if (motif === 'rain') drawRain(ctx, w, h, rng, pal);
  else if (motif === 'signal') drawSignal(ctx, w, h, rng, pal);
  else drawConstellation(ctx, w, h, rng, pal);

  const vg = ctx.createRadialGradient(w / 2, h * 0.42, Math.min(w, h) * 0.2, w / 2, h * 0.42, Math.max(w, h) * 0.8);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
}

/* ============================================================ cards */

function actionBtn(kind, icon, label, key) {
  const b = el('button', 'act ' + kind);
  b.type = 'button';
  b.dataset.action = kind;
  b.title = `${label} (${key})`;
  const ico = el('span', 'ico');
  ico.textContent = icon;
  const txt = el('span');
  txt.textContent = label;
  const sm = el('small');
  sm.textContent = key;
  b.append(ico, txt, sm);
  return b;
}

function createCard(channel) {
  const root = el('article', 'card');
  root.dataset.channel = channel.id;
  root.style.setProperty('--accent', channel.accent || '#b3a4ff');

  const canvas = el('canvas', 'art');
  const veil = el('div', 'veil');

  const inner = el('div', 'card-inner');
  const lineage = el('div', 'lineage');
  lineage.hidden = true;
  const kicker = el('div', 'kicker');
  const headline = el('h1', 'headline');
  const body = el('p', 'body');
  const textSpan = el('span', 'text');
  const caret = el('span', 'caret');
  caret.textContent = '▍';
  body.append(textSpan, caret);

  const metaRow = el('div', 'meta-row');
  const tags = el('div', 'tags');
  const why = el('div', 'why');
  metaRow.append(tags, why);

  const hook = el('div', 'hook');
  hook.hidden = true;

  const actions = el('div', 'actions');
  const btnLike = actionBtn('like', '♥', '喜欢', 'L');
  const btnSkip = actionBtn('skip', '↷', '跳过', 'S');
  const btnMutate = actionBtn('mutate', '🧬', '变异', 'M');
  actions.append(btnLike, btnSkip, btnMutate);

  inner.append(lineage, kicker, headline, body, metaRow, hook, actions);

  const timer = el('div', 'timer');
  const timerBar = el('i');
  timer.append(timerBar);

  root.append(canvas, veil, inner, timer);

  const card = {
    el: root,
    canvas,
    lineage,
    kicker,
    headline,
    textSpan,
    caret,
    tags,
    why,
    hook,
    timerBar,
    btns: { like: btnLike, skip: btnSkip, mutate: btnMutate },
    channel,
    shard: null,
    bodyText: '',
    ready: false,
    shownAt: 0,
    dwellLogged: 0,
    createdAt: Date.now(),
    voted: false,
    timerId: 0,
  };

  btnLike.addEventListener('click', () => onLike(card));
  btnSkip.addEventListener('click', () => onSkip(card));
  btnMutate.addEventListener('click', () => mutateFrom(card));

  return card;
}

function applyMeta(card, meta) {
  card.shard = { ...meta };
  card.el.style.setProperty('--accent', meta.visual.palette[2] || card.channel.accent || '#b3a4ff');
  card.kicker.textContent = meta.kicker || '';
  card.headline.textContent = meta.headline || '';
  renderArt(card.canvas, meta.visual);
  if (meta.parent) {
    card.lineage.hidden = false;
    card.lineage.textContent = '🧬 变异自 ' + meta.parent;
  }
  if (card === state.active) {
    document.documentElement.style.setProperty('--accent', meta.visual.palette[2] || card.channel.accent);
  }
  if (meta.material) {
    const arr = state.recent.get(card.channel.id) || [];
    arr.push(meta.material);
    state.recent.set(card.channel.id, arr.slice(-12));
  }
}

function renderHook(card, hook) {
  card.hook.hidden = false;
  card.hook.textContent = '';

  const q = el('div', 'hook-q');
  q.textContent = hook.question;
  const opts = el('div', 'hook-opts');
  const note = el('div', 'hook-note');
  note.textContent = '已计入你的兴趣向量';

  for (const option of hook.options) {
    const b = el('button', 'opt');
    b.type = 'button';
    b.textContent = option;
    b.addEventListener('click', () => {
      if (card.voted) return;
      card.voted = true;
      b.classList.add('picked');
      card.hook.classList.add('voted');
      track('poll_vote', { channel: card.channel.id, shard: card.shard && card.shard.id, option });
    });
    opts.append(b);
  }
  card.hook.append(q, opts, note);
}

function applyReady(card, ready) {
  card.shard = { ...card.shard, ...ready };
  card.ready = true;
  card.caret.style.display = 'none';

  card.tags.textContent = '';
  for (const t of ready.tags || []) {
    const s = el('span', 'tag');
    s.textContent = '# ' + t;
    card.tags.append(s);
  }

  card.why.textContent = '';
  const spark = el('span', 'spark');
  spark.textContent = '✦';
  const wtxt = el('span');
  wtxt.textContent = '为什么推给你：' + (ready.why || '');
  card.why.append(spark, wtxt);

  if (ready.hook) renderHook(card, ready.hook);

  track('shard_ready', {
    channel: card.channel.id,
    shard: ready.id,
    ms: Date.now() - card.createdAt,
    mutated: !!card.parentShard,
  });

  if (card === state.active) startTimer(card);
  if (card === state.cards[state.cards.length - 1]) ensureNext(card);
}

async function streamCard(card, { mutate = null } = {}) {
  const channelId = card.channel.id;
  const exclude = mutate ? [] : (state.recent.get(channelId) || []).slice(-8);
  const gen = state.transport.stream({ channelId, mutate, exclude });

  try {
    for await (const ev of gen) {
      if (ev.event === 'meta') applyMeta(card, ev.data);
      else if (ev.event === 'delta') {
        card.bodyText += ev.data.text;
        card.textSpan.textContent = card.bodyText;
      } else if (ev.event === 'ready') applyReady(card, ev.data);
      else if (ev.event === 'error') throw new Error(ev.data.message || 'stream error');
    }
  } catch (err) {
    console.error('[infinito] stream failed', err);
    card.caret.style.display = 'none';
    if (!card.bodyText) {
      card.kicker.textContent = '连接中断';
      card.textSpan.textContent = '这一条没能生成出来。检查一下服务是否还在运行，然后点「跳过」继续。';
      card.ready = true;
    }
  }
}

function appendCard({ channel, mutate = null, parent = null }) {
  const card = createCard(channel);
  if (parent) card.parentShard = parent;
  state.cards.push(card);
  feedEl.append(card.el);
  if (io) io.observe(card.el);
  streamCard(card, { mutate });
  return card;
}

/* ============================================================ feed control */

function ensureNext(card) {
  if (state.channel !== card.channel) return;
  const last = state.cards[state.cards.length - 1];
  if (last === card) appendCard({ channel: card.channel });
}

function startTimer(card) {
  clearTimer(card);
  if (!state.auto || !card.ready) return;
  const ms = card.channel.cadenceMs || 9000;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (state.active !== card || !state.auto) return;
      card.timerBar.style.transition = `width ${ms}ms linear`;
      card.timerBar.style.width = '100%';
    });
  });
  card.timerId = setTimeout(() => {
    if (state.active === card && state.auto) advance(card);
  }, ms);
}

function clearTimer(card) {
  if (!card) return;
  clearTimeout(card.timerId);
  card.timerId = 0;
  card.timerBar.style.transition = 'none';
  card.timerBar.style.width = '0%';
}

function activateCard(card) {
  if (state.active === card) return;
  logDwell(state.active);
  clearTimer(state.active);
  state.active = card;

  for (const c of state.cards) c.el.classList.toggle('active', c === card);

  if (!card.shownAt) {
    card.shownAt = Date.now();
    state.stats.seen += 1;
    renderStats();
    track('shard_view', {
      channel: card.channel.id,
      shard: card.shard && card.shard.id,
      kind: card.shard && card.shard.kind,
      latencyMs: card.shownAt - card.createdAt,
      parent: card.parentShard ? card.parentShard.id : null,
    });
    renderLocalStats();
  }
  const accent = (card.shard && card.shard.visual && card.shard.visual.palette[2]) || card.channel.accent || '#b3a4ff';
  document.documentElement.style.setProperty('--accent', accent);

  ensureNext(card);
  if (card.ready) startTimer(card);
}

function advance(card = state.active) {
  if (!card) return;
  const i = state.cards.indexOf(card);
  let next = state.cards[i + 1];
  if (!next) next = appendCard({ channel: state.channel });
  next.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function back() {
  const i = state.cards.indexOf(state.active);
  if (i > 0) state.cards[i - 1].el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ============================================================ feedback */

async function sendFeedback(card, signal, dwellMs = 0, silent = false) {
  if (!card.shard || !card.shard.id) return null;
  try {
    const res = await state.transport.feedback({ shardId: card.shard.id, signal, dwellMs });
    renderInterest(res);
    return res;
  } catch (err) {
    if (!silent) console.warn('[infinito] feedback failed', err);
    return null;
  }
}

function onLike(card) {
  if (card.btns.like.classList.contains('on')) return;
  card.btns.like.classList.add('on');
  state.stats.liked += 1;
  renderStats();
  clearTimer(card);
  track('like', { channel: card.channel.id, shard: card.shard && card.shard.id, ms: Date.now() - card.shownAt });
  sendFeedback(card, 'like', Date.now() - card.shownAt);
  setTimeout(() => advance(card), 420);
}

function onSkip(card) {
  state.stats.skipped += 1;
  renderStats();
  clearTimer(card);
  track('skip', { channel: card.channel.id, shard: card.shard && card.shard.id, ms: Date.now() - card.shownAt });
  sendFeedback(card, 'skip', Date.now() - card.shownAt);
  advance(card);
}

function mutateFrom(card) {
  if (!card.shard || !card.shard.id) return;
  const idx = state.cards.indexOf(card);
  if (idx < 0) return;

  // Rewrite the future: everything after this card is discarded.
  for (const dead of state.cards.splice(idx + 1)) {
    io.unobserve(dead.el);
    clearTimer(dead);
    dead.el.remove();
  }
  clearTimer(card);
  state.stats.mutated += 1;
  renderStats();
  track('mutate', { channel: card.channel.id, shard: card.shard.id });

  const child = appendCard({ channel: card.channel, mutate: card.shard.id, parent: card.shard });
  child.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ============================================================ interest panel */

function renderInterest(snapshot) {
  const box = $('#interestBars');
  if (!box) return;
  const tags = (snapshot && snapshot.tags) || [];
  box.textContent = '';
  if (!tags.length) {
    const p = el('p', 'dim');
    p.textContent = '还没有信号。点赞、跳过，或者只是多停一会儿。';
    box.append(p);
    return;
  }
  const max = Math.max(...tags.map((t) => Math.abs(t.weight)), 0.001);
  for (const { tag, weight } of tags) {
    const row = el('div', 'bar' + (weight < 0 ? ' neg' : ''));
    const name = el('span', 'bar-tag');
    name.textContent = tag;
    const track = el('span', 'bar-track');
    const fill = el('i');
    fill.style.width = Math.max(4, Math.round((Math.max(0, weight) / max) * 100)) + '%';
    track.append(fill);
    const w = el('span', 'bar-w');
    w.textContent = (weight >= 0 ? '+' : '') + Number(weight).toFixed(1);
    row.append(name, track, w);
    box.append(row);
  }
}

function renderStats() {
  const s = state.stats;
  const set = (id, v) => {
    const n = document.getElementById(id);
    if (n) n.textContent = String(v);
  };
  set('statSeen', s.seen);
  set('statLiked', s.liked);
  set('statSkipped', s.skipped);
  set('statMutated', s.mutated);
}

/** On-device numbers from analytics.mjs: today's shards + consecutive days. */
function renderLocalStats() {
  if (!state.analytics) return;
  try {
    const a = state.analytics.stats();
    const t = document.getElementById('statToday');
    const k = document.getElementById('statStreak');
    if (t) t.textContent = String(a.todayShards);
    if (k) k.textContent = String(a.streak);
  } catch { /* ignore */ }
}

/* ============================================================ channels & boot */

function buildChannels() {
  const wrap = $('#channels');
  wrap.textContent = '';
  for (const ch of state.channels) {
    const b = el('button', 'chan');
    b.type = 'button';
    b.dataset.id = ch.id;
    b.style.setProperty('--c', ch.accent || '#b3a4ff');
    b.title = (ch.tagline || ch.name) + ' · ' + ch.materialCount + ' 份素材';
    const dot = el('span', 'dot');
    const nm = el('span');
    nm.textContent = ch.name;
    b.append(dot, nm);
    b.addEventListener('click', () => switchChannel(ch));
    wrap.append(b);
  }
}

function switchChannel(channel) {
  if (state.channel && state.channel.id === channel.id && state.cards.length) return;
  logDwell(state.active);
  clearTimer(state.active);
  state.active = null;
  track('channel_switch', { channel: channel.id });
  for (const c of state.cards) {
    if (io) io.unobserve(c.el);
    clearTimer(c);
  }
  state.cards = [];
  state.recent.set(channel.id, state.recent.get(channel.id) || []);
  feedEl.textContent = '';
  state.channel = channel;

  for (const b of document.querySelectorAll('.chan')) b.classList.toggle('on', b.dataset.id === channel.id);
  document.documentElement.style.setProperty('--accent', channel.accent || '#b3a4ff');
  document.title = `${channel.name} · Infinito ∞`;
  try {
    history.replaceState(null, '', '#' + channel.id);
  } catch { /* file:// demo */ }

  feedEl.scrollTop = 0;
  appendCard({ channel });
}

function bindKeys() {
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowdown' || k === 'j' || k === ' ' || k === 'pagedown') {
      e.preventDefault();
      advance();
    } else if (k === 'arrowup' || k === 'k' || k === 'pageup') {
      e.preventDefault();
      back();
    } else if (k === 'l') {
      if (state.active) onLike(state.active);
    } else if (k === 's') {
      if (state.active) onSkip(state.active);
    } else if (k === 'm') {
      if (state.active) mutateFrom(state.active);
    } else if (k === 'a') {
      toggleAuto();
    }
  });
}

function toggleAuto() {
  state.auto = !state.auto;
  const btn = $('#autoBtn');
  btn.classList.toggle('on', state.auto);
  btn.textContent = state.auto ? '自动播放' : '手动播放';
  if (state.auto && state.active && state.active.ready) startTimer(state.active);
  else clearTimer(state.active);
}

function bindResize() {
  let t = 0;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      for (const c of state.cards) {
        if (c.shard && c.shard.visual) renderArt(c.canvas, c.shard.visual);
      }
    }, 180);
  });
}

/* ============================================================ app shell (PWA) */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !local) return; // SW only on https (or localhost)
  const go = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('[infinito] service worker registration failed', err);
    });
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

function isStandalone() {
  return (
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
}

/** "安装 App" button: native prompt where available (Chrome/Edge/Android), a hint on iOS Safari. */
function setupInstall() {
  const btn = $('#installBtn');
  if (!btn || isStandalone()) return;

  let deferred = null;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS) btn.hidden = false; // iOS Safari never fires beforeinstallprompt

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    btn.hidden = true;
    track('install', { outcome: 'installed' });
  });

  btn.addEventListener('click', async () => {
    if (deferred) {
      track('install', { outcome: 'prompt' });
      deferred.prompt();
      const choice = await deferred.userChoice.catch(() => null);
      track('install', { outcome: choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed' });
      deferred = null;
      btn.hidden = true;
    } else if (isIOS) {
      const hint = $('#hint');
      if (hint) {
        hint.textContent = '点下方 分享 ⤴ → 「添加到主屏幕」，即可全屏使用';
        hint.hidden = false;
        hint.style.display = 'block';
        setTimeout(() => { hint.style.display = ''; hint.hidden = true; }, 6000);
      }
      track('install', { outcome: 'ios-hint' });
    }
  });
}

function bindLifecycle() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      logDwell(state.active);
      try { if (state.analytics) state.analytics.flush(); } catch { /* ignore */ }
    }
  });
  window.addEventListener('pagehide', () => {
    logDwell(state.active);
    try { if (state.analytics) state.analytics.end(); } catch { /* ignore */ }
  });
}

async function boot() {
  feedEl = $('#feed');
  state.analytics = createAnalytics(analyticsConfig());
  try {
    state.transport = await resolveTransport();
    state.channels = await state.transport.listChannels();
  } catch (err) {
    feedEl.innerHTML = '';
    const p = el('p', '');
    p.style.cssText = 'padding:120px 24px;text-align:center;opacity:.7';
    p.textContent = '没有可用的频道。请运行 node bin/infinito.mjs，或打开单文件演示 docs/demo.html。';
    feedEl.append(p);
    console.error(err);
    return;
  }

  io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.55) continue;
        const card = state.cards.find((c) => c.el === entry.target);
        if (card) activateCard(card);
      }
    },
    { root: feedEl, threshold: [0.55] },
  );

  const modeLine = $('#modeLine');
  if (modeLine) {
    modeLine.textContent = state.offline
      ? '离线模式 · 已缓存的频道在本机生成'
      : state.transport.mode === 'demo'
        ? '离线演示模式 · 单文件运行'
        : '本地引擎已连接 · infinito/0.1';
  }

  buildChannels();

  const wanted = decodeURIComponent(location.hash.replace('#', ''));
  const start = state.channels.find((c) => c.id === wanted) || state.channels[0];
  switchChannel(start);

  $('#autoBtn').addEventListener('click', toggleAuto);
  $('#panelBtn').addEventListener('click', () => $('#panel').classList.toggle('open'));
  bindKeys();
  bindResize();
  bindLifecycle();
  setupInstall();
  registerServiceWorker();
  renderLocalStats();
  track('app_open', { mode: state.transport.mode, offline: state.offline, standalone: isStandalone() });
}

boot();