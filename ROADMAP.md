# Roadmap & Challenge Board

`infinito/0.1` is a working seed, not a product. This file is the honest map of what we think is
missing, in the order we would attack it — and an open invitation to take any piece of it.

How to claim something: open a **Challenge** issue (`docs` → issue template `challenge.yml`), say
which row you are taking and roughly how, and link the issue in your first PR. Multiple people may
take the same row; winners are whoever ships something testable.

---

## Milestones

### M0 — "It runs" ✅ *(this repo)*
- [x] `infinito/0.1` protocol draft, SSE `meta → delta* → ready`
- [x] procedural Muse: 4 kinds × 4 channels, 46 material units, bilingual
- [x] lineage / mutation, on-device interest vector, `why` on every shard
- [x] zero-dependency server + editorial feed UI + generative canvas art
- [x] single-file demo (`docs/demo.html`, GitHub Pages ready)
- [x] installable PWA: manifest, icons, service worker, offline fallback to the local engine
- [x] local-first analytics skeleton (`public/analytics.mjs`) + `docs/ANALYTICS.md`
- [x] 30 tests on `node --test`, CI on Node 18/20/22

### M1 — "It sings"
- [ ] LLM provider: true token streaming (deltas from the model, not post-chunked)
- [ ] embedding interest vector + an honest evaluation ("does it know me faster?")
- [ ] continuous `GET /api/stream` with backpressure & client acks
- [ ] Channel Studio: author / fork / preview channels in the browser, export JSON

### M2 — "It's a medium"
- [ ] video shards (poster-first, then clip replace-in-place)
- [ ] audio shards (TTS narration / music)
- [ ] provenance stamps + local moderation hook
- [ ] PWA, offline prefetch, share-a-branch links

### M3 — "It's a network"
- [ ] channel discovery without a platform (feed-of-feeds over libp2p / RSS / Atom bridge)
- [ ] federation: any host can serve any channel; clients merge
- [ ] the feed on-device (WebGPU / MLC), zero network

---

## Challenge board (all open — nothing is claimed)

| # | Challenge | Size | Area | Why it matters |
| --- | --- | --- | --- | --- |
| 1 | **Video shards** — `visual` → a real 9:16 clip from any text-to-video API. Poster first; stream the text while the clip renders; swap in place; fall back to canvas art. | L | generation | "Infinito" means moving pictures next. |
| 2 | **Continuous stream** — `GET /api/stream`: long-lived SSE, cadence-driven, backpressure, prefetch, client ack. | M | protocol | A feed should feel like a river, not a vending machine. |
| 3 | **Embedding interest vector** — hashed features → MiniLM in WebGPU; measure "time-to-understood" against the tag baseline. | M | personalisation | Makes `why` smarter, not just rarer. |
| 4 | **Provider adapters** — Anthropic, Gemini, Ollama, llama.cpp; streaming token path. | S–M | providers | Bring your own brain. |
| 5 | **On-device feed** — WebGPU/MLC: model + engine inside the tab, zero network. | XL | edge | Privacy is a feature only when it is total. |
| 6 | **Provenance & safety** — signed shards, a "who generated this and how" stamp, a moderation hook. | M | trust | A generative medium needs receipts. |
| 7 | **Channel discovery without a platform** — channels as feeds; subscribe over libp2p or an RSS/Atom bridge. | XL | network | So the protocol can't be owned by one server. |
| 8 | **PWA + offline** — installable; prefetch next 3 shards; resume offline. | M | client | The feed should survive the subway. |
| 9 | **Channel Studio** — prompt-as-code editor, fork an existing channel, instant preview, JSON export. | M | tooling | Lower the cost of creating a channel to ten minutes. |
| 10 | **Audio shards** — TTS narration or music per shard; a channel you can "listen to" with the screen off. | L | multimodal | Midnight Radio wants a voice. |
| 11 | **Mutation tree explorer** — visualise the lineage of a session; a branch becomes a shareable URL. | M | client | Lineage is the most distinctive part of the protocol — show it. |
| 12 | **A benchmark with teeth** — define and ship a falsifiable evaluation for generative feeds: surprise, coherence, non-repetition, "would you keep scrolling?". | M–L | research | Without measurement this is a toy. |

### Good first issues (no challenge claim needed)

- Add a channel: copy a file in `channels/`, write 10–12 materials, run `node --test`. (See CONTRIBUTING.)
- Translate `docs/PROTOCOL.md` or `README.md` into another language.
- Accessibility pass on the feed: focus order, `aria-live` behaviour, reduced-motion coverage.
- A `--headless` CLI mode that prints 10 shards of a channel as markdown.
- Better empty/error states in the client; keyboard shortcut cheat-sheet overlay.
- Screenshot and copy pass on the demo page for narrow phones (≤ 360 px).

### Ideas we are not sure about (discuss in Issues → Ideas)

- A "slow feed": one shard per hour, delivered as a notification / email (anti-doomscroll channel).
- Shard → card image export (share a single shard as a poster PNG).
- Multiple shards per card ("double exposure" mutation).
- Channel-level memory: a channel whose materials grow from its own mutations.

---

## Definition of done for a challenge PR

1. It works in **both** modes (server and single-file demo) — or explains why it cannot.
2. Tests cover the new behaviour; `node --test` stays green; `node scripts/build-demo.mjs` still builds.
3. The core stays dependency-free unless the README is updated with a very good reason.
4. Protocol changes touch `docs/PROTOCOL.md` and bump the spec string (`infinito/0.2` for additive).
5. You can describe the change in one paragraph a stranger would understand.