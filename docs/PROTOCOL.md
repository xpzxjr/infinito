# Infinito Protocol — `infinito/0.1`

Status: **draft** · Editors: Infinito contributors · License: MIT (same as the repo)

Infinito defines how a client asks for, renders and steers a **generated feed**: a stream of
content items that did not exist before they were requested.

This document is normative. Anything bolded as **MUST** / **SHOULD** / **MAY** follows
[RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) semantics. The reference implementation lives in
[`public/muse.mjs`](../public/muse.mjs) and [`public/engine.mjs`](../public/engine.mjs); the HTTP bindings
are in [`src/server.mjs`](../src/server.mjs).

---

## 1. Design rules

1. **Born, not fetched.** A shard is produced in response to a request. Servers MUST NOT serve a
   pre-materialised shard as a new one. (Caching the *stream* for a specific request id is allowed.)
2. **Every push explains itself.** Each shard MUST carry a short, human-readable `why`.
3. **Taste stays on the device.** Interest state belongs to the client; a server MAY keep an ephemeral
   copy for one session, but the protocol never requires an account or a server-side profile.
4. **Lineage is data.** Shards MAY point at a `parent`. A client MUST render lineage when present.
5. **Extensible by default.** Unknown fields MUST be ignored. Unknown `kind` values MUST be rendered
   using the generic text fields (`kicker`, `headline`, `body`).

## 2. Objects

### 2.1 Channel

A channel is the generative program behind a feed. In the reference server it is a JSON file in
`channels/` and is validated by `src/channels.mjs`.

| field | type | req | notes |
| --- | --- | --- | --- |
| `id` | string | ✓ | lowercase slug, `[a-z0-9-]{2,41}` |
| `name` | string | ✓ | display name (any language) |
| `nameEn` | string | — | English display name, if different |
| `tagline` / `taglineEn` | string | — | one-line description |
| `lang` | `"zh"` \| `"en"` | ✓ | language of generated shards and of `chunkText` pacing |
| `kind` | `"counterfactual"` \| `"almanac"` \| `"radio"` \| `"fact"` | ✓ | which composer writes drafts; new kinds MAY be added |
| `cadenceMs` | number | — | suggested autoplay interval (default 9000) |
| `accent` | hex colour | — | UI accent |
| `palettes` | array of 4-colour arrays | — | `[bg, mid, accent, highlight]` |
| `motifs` | string[] | — | allowed visual motifs: `orbit`, `nebula`, `rain`, `signal`, `constellation` |
| `baseTags` | string[] | — | channel-level tags |
| `materials` | object[] | ✓ (≥ 2) | raw material pool; shape depends on `kind` (below) |

Material shapes (all carry `id?: string` and `tags?: string[]`):

| kind | required fields | meaning |
| --- | --- | --- |
| `counterfactual` | `p`, `c`, `e` | premise · consequence · ending (optional `era`) |
| `almanac` | `t`, `s`, `b`, `u` | title · short label · body · underdog detail (optional `sector`) |
| `radio` | `t`, `l` | title · array of lines |
| `fact` | `t`, `s`, `b`, `r` | headline fact · short label · detail · reframe |

**Channel endpoint representation** (`GET /api/channels`) exposes only the public fields:
`id, name, nameEn, tagline, taglineEn, lang, kind, cadenceMs, accent, materialCount`.
Raw `materials` stay server-side; a client never needs them.

### 2.2 Shard

A shard is one item of the feed, serialised as a JSON object. **The `body` is never delivered in
`meta`** — it arrives through `delta` events so that the client can render generation as it happens.

| field | type | req | notes |
| --- | --- | --- | --- |
| `spec` | `"infinito/0.1"` | ✓ | protocol version |
| `id` | string `sh_…` | ✓ | unique within a server session |
| `channel` | string | ✓ | channel id |
| `seq` | integer ≥ 1 | ✓ | monotonic per channel within a session |
| `createdAt` | ISO-8601 | ✓ | generation time |
| `lang` | `"zh"` \| `"en"` | ✓ | |
| `kicker` | string ≤ 60 | ✓ | eyebrow label, e.g. `SIGNAL #012 · SOLO` |
| `headline` | string ≤ 120 | ✓ | the hook |
| `body` | string ≤ 600 | ✓ | delivered as `delta` chunks; may contain `\n` |
| `tags` | string[] 2–5 | ✓ | lowercase slugs, used by the interest vector |
| `visual` | `{ motif, palette[4], seed }` | ✓ | enough to (re)draw generative art deterministically |
| `hook` | `{ type: "poll", question, options: [a, b] }` \| null | — | interactive footer |
| `why` | string | ✓ | human-readable push reason |
| `parent` | string \| null | ✓ | lineage: id of the shard this was mutated from |
| `material` | string \| null | — | material id used (procedural generator) |
| `generator` | `{ provider, model }` | ✓ | `procedural` / `openai-compatible` / anything else |

### 2.3 Feedback

```json
{ "shardId": "sh_1a2b3c4", "signal": "like", "dwellMs": 4200 }
```

| `signal` | meaning | reference update |
| --- | --- | --- |
| `like` | explicit positive | each tag weight `+1.0` |
| `skip` | explicit negative | each tag weight `−0.7` |
| `dwell` | implicit: time spent before leaving | `+min(1.5, dwellMs / 40000)` |

After each signal every weight decays ×0.99 (bounded to `[−2, 6]`). Unknown signals MUST be ignored.
This exact maths is a reference, not a requirement — clients MAY implement any local model, as long as
`why` remains truthful about what drove the choice.

### 2.4 Interest snapshot

```json
{ "count": 7, "tags": [{ "tag": "evolution", "weight": 1.94 }, { "tag": "ocean", "weight": 0.31 }] }
```

Top 8 positive weights, rounded to 2 decimals. Empty `tags` is valid (`count: 0`).

## 3. HTTP binding

All routes are prefixed by the server origin. JSON is UTF-8. CORS: `Access-Control-Allow-Origin: *`
on `/api/*` (the protocol carries no credentials).

### 3.1 `GET /api/channels`

```json
{ "spec": "infinito/0.1", "provider": "procedural", "channels": [ /* Channel[] */ ] }
```

`provider` is `"procedural"` when no LLM is configured, otherwise the provider name.

### 3.2 `GET /api/shard`

Query parameters:

| name | meaning |
| --- | --- |
| `channel` | channel id (defaults to the first channel) |
| `mutate` | shard id → generate a **child** of that shard |
| `exclude` | comma-separated `material` ids recently seen (max 40) — a hint, servers MAY ignore it |

Response: `200 text/event-stream`. Three event types, in this order:

```
event: meta
data: { …shard without "body"… }

event: delta
data: {"text": "光不再值得被"}

event: delta
data: {"text": "追逐。"}

event: ready
data: {"id":"sh_…","body":"…","hook":{…},"tags":[…],"why":"…","parent":null}
```

- `meta` — **MUST** be the first event. Carries the full shard envelope except `body`.
- `delta` — zero or more. Concatenating every `data.text` **MUST** equal `ready.body`.
- `ready` — **MUST** be last. Signals that the shard is complete; the client may now show the hook,
  tags, `why` and start its autoplay timer.
- `error` — MAY appear at any time: `data: {"message": "…"}`. The stream then ends.

The connection closes after `ready`. Errors before the stream starts use HTTP status codes:
`404 {"error":"unknown channel: …"}`.

### 3.3 `POST /api/feedback`

Body: a Feedback object. Response `200` with the updated interest snapshot. `400` on invalid JSON or
missing `shardId` / `signal`. Feedback for an unknown shard is a no-op that still returns `200`.

### 3.4 `GET /api/interest`

Returns the current Interest snapshot (the session's ephemeral copy).

### 3.5 `GET /healthz`

`{ "ok": true }` — for process supervisors and demos.

## 4. Provider extension point (non-normative)

A provider is any function `async ({ channel, parent, interest, exclude, now }) => draft | null`
where `draft = { kicker, headline, body, tags[3–5], hook? }` (plus optional `generator`). The engine
wraps every draft in `finalizeShard()`, so an LLM shard is indistinguishable on the wire from a
procedural one except for `generator`. Providers **SHOULD** time out within 25 s and **MUST NOT**
throw into the stream: return `null` and let the procedural fallback take over.

Reference: `src/llm-provider.mjs` (OpenAI-compatible `/chat/completions`, `response_format:
json_object`; works with OpenAI, DeepSeek, OpenRouter, Ollama, vLLM…).

## 5. Versioning

- `spec` is `infinito/<major>.<minor>`. Minor bumps add optional fields or events; major bumps may
  change semantics. Readers MUST ignore unknown fields and unknown events.
- Reserved event names for future minor versions: `ping`, `ack`, `replace` (streaming token
  correction), `moderation`.
- Reserved shard fields: `provenance` (signatures), `media` (video/audio descriptors), `ttl`.

## 6. Security & privacy considerations

- **Prompt injection through materials** is possible once channels are user-supplied. Hosts that
  accept third-party channels SHOULD run a moderation pass and SHOULD NOT let material text
  override provider system prompts (the reference provider keeps instructions in the system message
  and treats material as data only).
- **No telemetry by construction.** The reference server stores shards in process memory only and
  answers `feedback` from that memory; nothing is written to disk.
- **Lineage ids are session-scoped** in v0.1. A client MUST tolerate `mutate=<unknown id>` — the
  server MUST then generate a fresh shard (with `parent: null`).
- **Rate limiting** is left to hosts: `/api/shard` is the expensive endpoint when an LLM provider is on.

## 7. Conformance checklist

A `infinito/0.1` server conforms if:

- [ ] `GET /api/channels` returns the envelope with `spec: "infinito/0.1"`
- [ ] `GET /api/shard` streams `meta` → `delta`* → `ready`, and deltas join to `ready.body`
- [ ] every shard has `id`, `seq`, `headline`, `body`, `tags`, `visual.palette` (4), `why`, `parent`, `generator`
- [ ] `GET /api/shard?mutate=<id>` returns `parent: <id>` for a known id, and a fresh shard for an unknown one
- [ ] `POST /api/feedback` returns an interest snapshot; repeated signals accumulate; unknown signals are ignored
- [ ] unknown channels return `404` JSON, unknown fields are ignored

The reference implementation passes the checklist via `node --test` (see `test/server.test.mjs`).