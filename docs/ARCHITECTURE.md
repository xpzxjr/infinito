# Architecture

Infinito is deliberately small: **two core files** (`public/muse.mjs`, `public/engine.mjs`), one
zero-dependency server, one browser client that runs in two modes. The whole thing fits in one head.

## 1. Layers

```mermaid
flowchart TB
    subgraph Browser["Browser — public/"]
      UI["app.js — feed controller<br/>cards · canvas art · SSE parser · keys"]
      ENG["engine.mjs — state loop<br/>seq · lineage · stream() · feedback()"]
      MUSE["muse.mjs — generation core<br/>PRNG · composers · interest · envelope"]
      UI --> ENG --> MUSE
    end
    subgraph Node["Node — src/ + bin/"]
      SRV["server.mjs — node:http<br/>static + /api/*"]
      CH["channels.mjs — validate + load"]
      LLM["llm-provider.mjs — optional"]
      SRV --> ENG
      SRV --> CH
      SRV --> LLM
    end
    CH --> JSON["channels/*.json"]
    UI -- "SSE /api/shard · POST /api/feedback" --> SRV
```

`public/engine.mjs` and `public/muse.mjs` are **isomorphic**: Node imports them as ES modules, the
browser imports them as ES modules, and `scripts/build-demo.mjs` inlines them (import/export lines
stripped) into `docs/demo.html`. Same generation code in every mode — the single-file demo is not a
mock.

## 2. Data flow of one shard

```
client                     engine                         muse / provider
  │  stream({channel, mutate, exclude})                       │
  ├─────────────────────────►│                               │
  │                          ├─ channel lookup ──────────────│
  │                          ├─ parent = store.get(mutate)    │
  │                          ├─ seq = ++seqByChannel          │
  │                          ├─ provider? ── draft ──────────►│ (LLM, 25s timeout, may return null)
  │                          ├─ else generateShard() ───────►│ rng = hash(channel|seq|parent|now)
  │                          │                               │ choose material (greedy + rng)
  │                          │                               │ compose → draft
  │                          │                               │ finalizeShard → envelope
  │  ◄── {event:'meta'} ─────┤ store.set(id, shard)          │
  │  ◄── {event:'delta'} ×N ─┤ chunkText(body, lang)         │
  │  ◄── {event:'ready'} ────┤                               │
  │  POST /api/feedback ───► │ applyFeedback(interest, …)    │
  │  ◄── interest snapshot ──┤                               │
```

### Procedural Muse (`public/muse.mjs`)

- **Determinism.** `mulberry32(hashStr(channel|seq|parent|now))` drives everything: material choice,
  composers, palette/motif, visual seed. Same inputs → same shard (asserted in tests). `now` is the
  only non-deterministic ingredient, and it is passable for tests.
- **Selection.** Each material scores `Σ positive weights of its tags + rng() · 1.4`. The interest
  vector tilts the odds; the random term keeps the feed from collapsing onto one theme. `exclude`
  filters recently seen material ids.
- **Composers.** One per `kind` (`counterfactual`, `almanac`, `radio`, `fact`). A composer turns
  `(rng, channel, material, other?, seq)` into a *draft*: `{ kicker, headline, body, tags, hook }`.
  When `other` is present the draft is a crossover — that is all a mutation is.
- **Envelope.** `finalizeShard()` adds `spec`, `id`, `createdAt`, `visual`, `why`, `parent`,
  `generator` and clamps text lengths.
- **Interest vector.** Per-tag weights with decay; `explainWhy()` turns weights + chosen tags into
  the one-line `why`. No embedding model yet — challenge #3 on the board.
- **Streaming.** `chunkText(body, lang)` yields 3-character chunks for `zh`, 2-word chunks for `en`.
  Pacing is transport-level (`INFINITO_DELAY_MS`, default 26 ms) so the core stays synchronous.

### Engine (`public/engine.mjs`)

A closure with three moving parts: `interest`, `store` (shard id → shard, in-memory), and
`seqByChannel`. `stream()` is an async generator yielding `{event, data}` objects; the server
serialises them as SSE, the demo transport awaits a tiny delay between deltas. `feedback()` applies
signals, returns the interest snapshot. `provider` is an optional async function; any failure falls
back to the procedural Muse inside the same request.

### Server (`src/server.mjs`)

`node:http` only. Static files from `public/` with a MIME map and a path-traversal guard; five API
routes (protocol §3); SSE headers (`text/event-stream`, `no-cache, no-transform`, `X-Accel-Buffering: no`);
`req.on('close')` stops the generator so a closed tab does not keep generating.

### Client (`public/app.js`)

- **Two transports, same interface**: `createServerTransport()` parses SSE from `fetch` streams;
  `createLocalTransport()` wraps the in-browser engine. `resolveTransport()` picks: demo flag →
  local; `GET /api/channels` ok → server; otherwise local if a bundle is present.
- **Feed**: every card is an `<article class="card">` with a canvas, text slot, poll, action row and
  autoplay bar. `IntersectionObserver` (threshold 0.55) decides the active card; the active card
  starts a countdown of `channel.cadenceMs` when autoplay is on and the card is `ready`.
- **Prefetch**: when a card becomes ready and is the last one, the next card is appended and starts
  streaming immediately — scrolling never waits for generation.
- **Mutation**: drops every card after the active one, calls `appendCard({ mutate: id })`, scrolls
  to the child. The old future is gone; that is the point.
- **Art**: 5 deterministic canvas motifs keyed by `visual.motif` and `visual.seed`. DPR-aware,
  re-drawn on resize (debounced).
- **Panel**: interest bars + counters (`seen / liked / skipped / mutated`); bottom sheet under 1280 px.

## 3. Design decisions

| decision | why |
| --- | --- |
| One `stream()` = one shard (not a long-lived stream) | pull-driven = no runaway generation, trivial to test, each request has a natural end. A continuous stream is challenge #2. |
| `body` withheld from `meta` | forces clients to actually render streaming instead of animating afterwards. |
| Deterministic procedural Muse | the project must be demo-able with zero keys and testable without network; the LLM provider then drops into the same seam. |
| Interest vector = tag weights | interpretable → `why` stays honest; trivially serialisable; good baseline for the embedding challenge. |
| Lineage in memory only (v0.1) | no database, no accounts. Clients must tolerate an unknown `mutate` id (protocol §6). |
| Demo bundle instead of a bundler | no build step, no node_modules; `build-demo.mjs` is 60 lines. |
| Zero dependencies in the core | one `git clone`, one `node`, one file to read. |

## 4. Performance notes

Measured on the reference machine (Apple silicon, Node 22, procedural provider): generation +
envelope for one shard takes well under 1 ms; the perceived "generation time" is almost entirely
`INFINITO_DELAY_MS × chunks` pacing. With an LLM provider, latency is the provider's (hence the
25 s timeout and fallback). Targets for the video-shard challenge: first text frame < 300 ms, poster
frame < 1.5 s, clip replace-in-place with no layout shift.

## 5. Extension points

| you want to… | touch |
| --- | --- |
| add a channel | `channels/*.json` (validated by `src/channels.mjs`; add a test expectation if the kind is new) |
| add a model backend | `src/llm-provider.mjs` or pass `provider` to `createEngine` |
| add a content format | a composer in `public/muse.mjs` + a `KINDS` entry in `src/channels.mjs` + a channel file |
| add a visual | a `drawX` in `public/app.js` + the motif string in the channel |
| change transport (WS, HTTP/2 push, local bus) | wrap `engine.stream()` — the UI only consumes `{event, data}` |
| change storage of lineage | `store` inside `createEngine` |

## 6. Non-goals for v0.1

Accounts, server-side profiles, a database, recommendation models, moderation infrastructure, a
mobile app, a channel marketplace. If you need one, it is a challenge on the board.