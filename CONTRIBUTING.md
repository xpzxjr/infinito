# Contributing to Infinito

Thanks for being here. Infinito is an open protocol proposal — the most useful thing you can do is
**use it, break it, and tell us where it hurt**.

## Ground rules

- Be decent. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **The core stays dependency-free.** `public/muse.mjs`, `public/engine.mjs` and `src/server.mjs`
  must keep running on a bare `node` with no `node_modules`. Everything is open for discussion, but
  that rule needs a very good reason to change.
- **Both modes or it didn't happen.** The browser demo runs the same code as the server; a change
  that only works behind `/api` must at least degrade gracefully in `docs/demo.html`.
- **Small PRs win.** One challenge, one feature, one channel per PR.

## Development

```bash
git clone https://github.com/xpzxjr/infinito.git && cd infinito
node --test                    # 30 tests, < 1s
node bin/infinito.mjs          # http://localhost:8787
npm run demo                   # rebuild docs/demo.html after touching public/*
```

Requirements: Node ≥ 18.17. There is no build step and no lockfile.

```
public/muse.mjs    generation core — start reading here
public/engine.mjs  state loop, lineage, provider seam
public/app.js      feed controller (SSE parser, cards, canvas art)
src/server.mjs     HTTP binding of the protocol
src/channels.mjs   channel validation (`kind` → required material fields)
```

## Add a channel (a 15-minute first PR)

1. Copy a file in `channels/` to `channels/<your-slug>.json`. `id` must equal the file name.
2. Keep the shape of your `kind` (see [docs/PROTOCOL.md §2.1](docs/PROTOCOL.md#21-channel)):
   - `counterfactual`: `p` premise · `c` consequence · `e` ending · optional `era`
   - `almanac`: `t` title · `s` short label · `b` body · `u` underdog detail · optional `sector`
   - `radio`: `t` title · `l` array of lines
   - `fact`: `t` headline · `s` short label · `b` detail · `r` reframe
3. Write **at least 10 materials**, each with 2–4 lowercase `tags`. Quality bar: a stranger reads
   it and wants to tell someone. No filler, no listicles, no emoji.
4. Give the channel 2–3 `palettes` (4 colours each: bg, mid, accent, highlight) and `motifs`
   (`orbit`, `nebula`, `rain`, `signal`, `constellation`).
5. `node --test` — the suite checks your channel loads, has ≥ 10 materials, and gets fully explored
   within 60 shards.
6. Add a screenshot to your PR description (open the feed and click your channel chip).

## Add a provider

Implement `async ({ channel, parent, interest, exclude, now }) => draft | null` and wire it in
`src/llm-provider.mjs` (or pass it to `createEngine({ channels, provider })` from your own host).
Return `null` on any failure — never throw into the stream. See `docs/PROTOCOL.md §4`.

## Change the protocol

Open an issue with the `spec` label first. Additive changes (new optional fields/events) stay in
`0.x`; anything that changes existing semantics bumps the major version. Update
`docs/PROTOCOL.md` and the conformance checklist in the same PR.

## Taking a challenge

1. Pick a row from the [challenge board](ROADMAP.md).
2. Open an issue with the **Challenge** template, title `challenge: <name>`.
3. Say "taking this" with a one-paragraph plan and your rough approach.
4. Ship. Include: what changed, how you tested it in both modes, what you learned, what you'd do next.

You do not need permission to start. If the row is already taken, talk to whoever took it — or
build a different take and compare results.

## Pull requests

- Title: `feat: …` / `fix: …` / `docs: …` / `channel: …`
- Body: what, why, how tested (paste commands), screenshots for UI.
- Checklist: `node --test` green · `npm run demo` rebuilt if `public/*` changed · docs updated if the
  protocol changed.
- A maintainer aims to reply within a few days. If a PR goes quiet for a week, ping it.

## Reporting bugs / suggesting ideas

Use the issue templates. For ideas that aren't actionable yet, start a
[GitHub Discussion](https://github.com/xpzxjr/infinito/discussions) if available, or an issue with
the `idea` label.

## What we will not merge

- Telemetry, trackers, analytics, accounts or server-side profiles in the core.
- Closed-source model SDKs or anything that makes the zero-key path worse.
- Content that is hateful, harassing, or sexualised toward minors. Content guidelines for channels
  are intentionally light for now; moderation infrastructure is challenge #6.