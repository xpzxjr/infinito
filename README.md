<div align="center">

<img src="docs/assets/banner.jpg" alt="Infinito banner" width="100%">

# Infinito

**The feed that is never fetched — always born.**

An open protocol (`infinito/0.1`) and a local-first, zero-dependency engine for infinite,
AI-generated, personally-tuned streams.

[![license](https://img.shields.io/badge/license-MIT-brightgreen)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A518.17-339933?logo=node.js&logoColor=white)](package.json)
[![dependencies](https://img.shields.io/badge/dependencies-0-blue)](package.json)
[![spec](https://img.shields.io/badge/spec-infinito%2F0.1-8b7bff)](docs/PROTOCOL.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-ff69b4)](CONTRIBUTING.md)

[**▶ Open the single-file demo**](docs/demo.html) · [Read the spec](docs/PROTOCOL.md) · [Architecture](docs/ARCHITECTURE.md) · [Challenge board](ROADMAP.md) · [中文说明](README.zh-CN.md)

<img src="docs/assets/screenshot-desktop.jpg" alt="Infinito — the feed" width="100%">

</div>

---

## The idea

TikTok serves you what other people already made. Every feed you have ever used is **finite**: it is fetched from a database of things that exist.

Infinito inverts that. A **channel** is a generative program — a persona, a pool of material, and constraints. A **shard** is one item of the feed: born at the exact moment you scroll to it, streamed word by word, and never fetched from anywhere because *it did not exist a second ago*.

- 🌀 **No end.** There is no database row to run out of. `seq` goes to infinity.
- 🧬 **Mutation.** Don't just scroll — fork the thought. A mutation is a child shard that crosses its parent with another idea; lineage is part of the protocol.
- ✦ **Why you're seeing this.** Every shard carries a human-readable reason for being pushed to you. No black-box algorithm, no "because engagement".
- 🛡️ **Your taste stays yours.** The interest vector lives on your device and never leaves it.
- 🔑 **Zero-config, zero-dependency.** `node bin/infinito.mjs` and you have a working feed offline. Bring any OpenAI-compatible model when you want the training wheels off.

> **Why now?** Generative models are finally cheap enough to render *per-view*; agents can be handed taste; and open protocols keep winning — the social web, RSS, ActivityPub, MCP. The "generated feed" is missing its protocol. This is an attempt at one.

## 30-second quickstart

```bash
git clone https://github.com/xpzxjr/infinito.git && cd infinito
node bin/infinito.mjs            # → http://localhost:8787
```

Node ≥ 18.17. **Zero dependencies, no build step, no API key.** The built-in procedural *Muse* writes every shard offline.

| key | action |
| --- | --- |
| `↑` `↓` / `J` `K` / scroll | move through the feed |
| `L` | like → tunes your interest vector, advances |
| `S` | skip → teaches the engine what to avoid |
| `M` | 🧬 mutate this shard into a child |
| `A` | toggle autoplay (the feed advances itself) |

**No terminal?** Open [`docs/demo.html`](docs/demo.html) — one self-contained file that runs the entire engine (muse + engine + UI + channels) in your browser. GitHub Pages serves the same file at `https://<you>.github.io/infinito/` if you enable Pages (Settings → Pages → Source: **GitHub Actions**; the workflow in `.github/workflows/pages.yml` does the rest).

### Install it as an app (PWA) — no app store required

The page is a full PWA: live at **https://xpzxjr.github.io/infinito/**.

- **iPhone / iPad (Safari)** → Share ⤴ → **Add to Home Screen**
- **Android (Chrome)** → ⋮ → **Install app** (or the **安装 App** button in the header)
- **Desktop (Chrome / Edge)** → the install icon in the address bar

Once installed it opens full-screen with its own icon and no address bar, caches its shell with a service worker, and **keeps working offline**: the channels are cached locally and the built-in Muse composer takes over whenever `/api` is unreachable. Files: `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*` (copied into `docs/` by `scripts/build-demo.mjs`).

### Measure what matters (built-in, privacy-first analytics)

`public/analytics.mjs` records the few events a feed needs to be improved — `shard_view`, `shard_ready` (time-to-first-token), `dwell`, `like`, `skip`, `mutate`, `poll_vote`, `install`, `app_open`, `session_end` — into `localStorage`, shows today's shards and your streak in the interest panel, and **sends nothing anywhere** unless you set an endpoint (`<meta name="infinito-analytics" content="…">` or `window.INFINITO_ANALYTICS_ENDPOINT`). See [`docs/ANALYTICS.md`](docs/ANALYTICS.md) for the event schema, derived metrics and a 20-line collector.

### Bring your own model (optional)

Any OpenAI-compatible `/chat/completions` endpoint works — OpenAI, DeepSeek, OpenRouter, a local Ollama, vLLM…

```bash
export INFINITO_PROVIDER=openai-compatible
export OPENAI_BASE_URL=https://api.deepseek.com/v1     # default: https://api.openai.com/v1
export OPENAI_API_KEY=sk-...
export INFINITO_MODEL=deepseek-chat                    # default: gpt-4o-mini
node bin/infinito.mjs
```

The provider returns a *draft*; the engine wraps it in the same `infinito/0.1` envelope as the procedural Muse. If the model errors or times out, the stream silently falls back to procedural generation — the feed never breaks.

```bash
# fully local, no key (Ollama example)
export INFINITO_PROVIDER=openai-compatible OPENAI_BASE_URL=http://localhost:11434/v1 INFINITO_MODEL=llama3.1
```

## What's inside

| | |
| --- | --- |
| 🌀 **Streaming, not loading** | SSE: `meta` → `delta`… → `ready`. Text types itself onto the card as it is generated. |
| 🧬 **Mutation tree** | Every shard may carry `parent`; mutating discards the predicted future and inserts the child. |
| ✦ **Transparent push** | `why` explains each recommendation in one sentence (e.g. *"You lingered on `evolution` & `ocean` recently."*). |
| 📊 **On-device interest vector** | `like` / `skip` / `dwell` update per-tag weights with decay. 8 signals max, stored locally. |
| 🎨 **Generative art** | Five canvas motifs (`orbit`, `nebula`, `rain`, `signal`, `constellation`) drawn from a seed + a 4-colour palette — no image assets anywhere. |
| 📚 **Four shipped channels** | 宇宙重播 (counterfactual evolution) · Founder's Almanac 2027 (startup signals) · 凌晨三点电台 (late-night radio) · Curiosity Wire (true facts). 46 hand-written material units. |
| 🧩 **Channel-as-data** | A channel is a JSON file in `channels/`. Adding one is a great first PR. |
| 📱 **Responsive** | Phone-first vertical feed, desktop with a live interest panel. |
| 📲 **Installable PWA** | manifest + Service Worker: Add to Home Screen, full-screen launch, works offline (falls back to the local engine). |
| 📈 **On-device analytics** | Event queue + today/streak stats; nothing leaves the device unless you set an endpoint. |
| 🧪 **Tested** | 30 tests on `node --test`, no test framework dependencies. |
| 📦 **Single-file demo** | `npm run demo` bundles the whole app into `docs/index.html` + `docs/demo.html` (91 KB, offline). |

<p align="center">
<img src="docs/assets/screenshot-midnight.jpg" alt="Midnight Radio channel" width="49%">
<img src="docs/assets/screenshot-almanac.jpg" alt="Founder's Almanac channel" width="49%">
</p>
<p align="center">
<img src="docs/assets/screenshot-mutation.jpg" alt="A mutated shard with lineage" width="49%">
<img src="docs/assets/screenshot-mobile.jpg" alt="Mobile layout" width="32%">
</p>

## How it works

```mermaid
flowchart LR
    A["channels/*.json<br/>Channel = persona + material + constraints"] --> B
    I["Interest vector<br/>(on your device)"] --> B
    subgraph ENGINE["engine.mjs — isomorphic state loop"]
      B["stream({channel, mutate?, exclude?})"] --> C["choose material<br/>weighted by interest + explore"]
      C --> D["Muse composer → draft<br/>or LLM provider → draft"]
      D --> E["finalizeShard()<br/>envelope + visual + why + id"]
      E --> F["meta → delta* → ready"]
    end
    F --> G["SSE /api/shard"] --> H["Browser feed<br/>canvas art + streaming text"]
    H -- "like / skip / dwell / mutate" --> I
    H -- "POST /api/feedback" --> I
```

1. **Channel** (`channels/*.json`) — `kind` picks a composer (`counterfactual`, `almanac`, `radio`, `fact`), `materials` is the raw material pool, `palettes` + `motifs` style the art.
2. **Engine** (`public/engine.mjs`) — a tiny pure state machine, shared verbatim by the Node server and the in-browser demo. It mints `seq`, resolves `mutate` → parent, asks the provider (or the procedural Muse) for a draft, and emits SSE-style events.
3. **Muse** (`public/muse.mjs`) — deterministic PRNG, material selection, composers, the interest vector, `finalizeShard()` and `chunkText()`. Imports nothing. This is the file to read first.
4. **Server** (`src/server.mjs`) — 200 lines of `node:http`: static files + 4 API routes. No framework.

Deep dive: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · Formal spec: [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

## The protocol in 60 seconds — `infinito/0.1`

Three objects and four routes, all JSON over HTTP; streaming is Server-Sent Events.

**Channel** (portable, forkable)
```json
{
  "id": "cosmos-rewind-zh",
  "name": "宇宙重播",
  "lang": "zh",
  "kind": "counterfactual",
  "cadenceMs": 9500,
  "accent": "#8b7bff",
  "palettes": [["#05071a", "#1b1a52", "#7c5cff", "#ffb86b"]],
  "motifs": ["orbit", "nebula"],
  "materials": [{ "id": "cosmos-rewind-zh#02", "era": "5.4 亿年前", "p": "…", "c": "…", "e": "…", "tags": ["evolution"] }]
}
```

**Shard** (one feed item — born, streamed, never stored by the protocol)
```json
{
  "spec": "infinito/0.1", "id": "sh_1a2b3c4", "channel": "cosmos-rewind-zh", "seq": 12,
  "kicker": "岔路 #012 · 5.4 亿年前",
  "headline": "如果寒武纪没有长出第一只眼睛",
  "body": "光不再值得被追逐。…",
  "tags": ["evolution", "biology", "senses"],
  "visual": { "motif": "nebula", "palette": ["#05071a", "#1b1a52", "#7c5cff", "#ffb86b"], "seed": 153504168 },
  "hook": { "type": "poll", "question": "你敢搬进这条时间线吗？", "options": ["敢", "不敢"] },
  "why": "你最近对「evolution」停留更久，所以推给你。",
  "parent": null, "material": "cosmos-rewind-zh#02",
  "generator": { "provider": "procedural", "model": "infinito-muse-0.1" }
}
```

| route | returns |
| --- | --- |
| `GET /api/channels` | `{ spec, provider, channels: Channel[] }` |
| `GET /api/shard?channel=&mutate=&exclude=` | `text/event-stream`: `meta` → `delta`* → `ready` |
| `POST /api/feedback` `{ shardId, signal: "like"\|"skip"\|"dwell", dwellMs }` | updated interest snapshot |
| `GET /api/interest` | `{ count, tags: [{ tag, weight }] }` |

Full field semantics, design rules and the conformance checklist: [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

## Repository map

```
bin/infinito.mjs        CLI entry — `node bin/infinito.mjs [--port 8787]`
src/server.mjs          node:http server — static files + protocol routes
src/channels.mjs        channel JSON validation / loading
src/llm-provider.mjs    optional OpenAI-compatible provider
public/muse.mjs         ✦ generation core: PRNG, composers, interest vector, envelope
public/engine.mjs       ✦ state loop: stream(), feedback(), lineage
public/app.js           feed client (server mode + demo mode, same file)
public/analytics.mjs    local-first analytics: events, aggregates, sendBeacon flush
public/index.html       UI shell
public/style.css        editorial dark theme
public/manifest.webmanifest · public/sw.js · public/icons/   PWA: installable + offline
channels/*.json         4 shipped channels (46 material units)
scripts/build-demo.mjs  bundles everything → docs/index.html + docs/demo.html (+ PWA assets)
docs/                   PROTOCOL.md · ARCHITECTURE.md · ANALYTICS.md · demo.html · assets/
test/                   30 tests, `node --test`
```

✦ = the two files that define Infinito. Everything else is replaceable.

## Challenge board — help us change the feed

Infinito is an open protocol proposal, not a finished product. Here is what we think the hard, worth-doing problems are. **Nothing on this list is claimed** — open an issue titled `challenge: <name>` (template provided) and take it.

| # | Challenge | Size | Area |
| --- | --- | --- | --- |
| 1 | **Video shards.** Turn `visual` into a real 9:16 clip: poster-first, stream the text while the clip renders, fall back to canvas art. Adapter for any text-to-video API (Veo, Seedance, Wan…). | L | generation |
| 2 | **Continuous stream.** `GET /api/stream` — a long-lived cadence-driven SSE with backpressure, prefetch and client acknowledgements. | M | protocol |
| 3 | **Embedding interest vector.** Replace per-tag counting with a tiny embedding model (hashed features → MiniLM in WebGPU). Measure whether shards "get you" faster. | M | personalisation |
| 4 | **More providers.** Anthropic, Gemini, Ollama, llama.cpp, and a streaming token path for LLM drafts. | S–M | providers |
| 5 | **The whole feed on-device.** WebGPU/MLC: run the model *and* the engine in the tab, zero network, zero server. | XL | edge |
| 6 | **Provenance & safety.** Signed shards, a local moderation hook, and a falsifiable "who generated this" stamp. | M | trust |
| 7 | **Channel discovery without a platform.** Channels as feeds: publish, subscribe, gossip over libp2p or plain RSS/Atom bridge. | XL | network |
| 8 | **PWA + offline feed.** Installable, prefetch the next 3 shards, resume offline. | M | client |
| 9 | **Channel Studio.** Author and fork channels in the browser, prompt-as-code, export JSON, instant preview. | M | tooling |
| 10 | **Audio shards.** TTS narration or music per shard; a "radio" channel you can listen to with the screen off. | L | multimodal |
| 11 | **Mutation tree explorer.** Visualise the lineage tree of a session; share a branch as a URL. | M | client |
| 12 | **A benchmark with teeth.** How do you measure a generative feed — surprise, coherence, non-repetition, "would you keep scrolling"? Define it, ship it, make it falsifiable. | M–L | research |

Also very welcome: **new channels** (a JSON file + 10–12 materials), **translations** of the protocol docs, and **a11y** audits of the feed.

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md). The short version:

- `node --test` must stay green, and the core (`public/muse.mjs`, `public/engine.mjs`, `src/server.mjs`) **stays dependency-free**.
- Good first issues are labelled `good first issue`: add a channel, add a provider, translate docs, fix UI paper-cuts.
- Protocol changes go through issues with the `spec` label; `infinito/0.1` is intentionally small and will stay backwards-readable.
- Be kind — see [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

**Ways to help without writing code:** run the feed for a week and post what surprised you, design a channel, break the protocol and tell us where it hurt, or share the demo.

## Design principles

1. **Born, not fetched.** If a shard could have been cached, it should have been generated differently.
2. **Show your work.** Every push decision has a one-line human reason.
3. **Your taste is local.** No accounts, no telemetry, no server-side profile.
4. **The core is a spec, not a startup.** Everything around `muse` + `engine` is a replaceable adapter.
5. **Zero dependencies.** One `git clone`, one `node` binary, one file to read.

## License

[MIT](LICENSE) © 2026 Gary (xpzxjr) and Infinito contributors.

<div align="center">
<sub>Fork it, host a channel, break the spec. That's the point.</sub>
</div>