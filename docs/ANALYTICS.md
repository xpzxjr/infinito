# Analytics — `infinito-analytics/0.1`

Infinito ships with a **local-first analytics skeleton** (`public/analytics.mjs`). It exists so the project can answer three questions without a vendor SDK, a cookie banner or a backend:

1. Is anyone coming back? (active days, streak, sessions)
2. Do shards hold attention? (view → dwell → like / skip / mutate / poll)
3. Where does the product leak? (time-to-first-word latency, stream failures)

**By default nothing leaves the device.** Events are kept in `localStorage` (`infinito.analytics.v1`) and the panel shows your own numbers ("今日", "连续天"). Data is only shipped if you point the app at a collector of your choosing.

## Turning shipping on

Set one of these before `app.js` loads, or add the meta tag to `public/index.html`:

```html
<meta name="infinito-analytics" content="https://your-collector.example/events">
```

```js
window.INFINITO_ANALYTICS_ENDPOINT = 'https://your-collector.example/events';
```

With an endpoint set, `analytics.mjs`:

- **auto-flushes** a batch whenever 40 events are queued,
- flushes again when the tab is hidden or closed (`navigator.sendBeacon` — survives unload),
- keeps events queued when the network fails (up to 500, oldest dropped first),
- never retries in a loop and never blocks the feed — every call is wrapped so a broken collector cannot break the UI.

## Wire format

`POST <endpoint>` with `content-type: application/json`:

```json
{
  "spec": "infinito-analytics/0.1",
  "v": "0.2.0",
  "sentAt": 1797932450365,
  "events": [
    { "n": "app_open", "t": 1797932449611, "p": { "mode": "server", "offline": false, "standalone": true } },
    { "n": "shard_view", "t": 1797932449611, "p": { "channel": "cosmos-rewind-zh", "shard": null, "kind": null, "latencyMs": 204, "parent": null } },
    { "n": "shard_ready", "t": 1797932450365, "p": { "channel": "cosmos-rewind-zh", "shard": "sh_0r3rxxk", "ms": 958, "mutated": false } },
    { "n": "dwell", "t": 1797932451730, "p": { "channel": "cosmos-rewind-zh", "shard": "sh_0r3rxxk", "ms": 2119 } }
  ]
}
```

Every event is `{ n: name, t: unix ms, p: props }`. No user id, no device id, no IP is stored by the client (a collector will of course see the request IP — hash or drop it if you care).

## Event reference

| `n` | when | `p` |
| --- | --- | --- |
| `app_open` | boot | `mode` (`server` \| `demo`), `offline`, `standalone` |
| `channel_switch` | a channel tab is tapped | `channel` |
| `shard_view` | a card first becomes the active ≥ 55% visible card | `channel`, `shard`, `kind`, `latencyMs` (created → visible), `parent` |
| `shard_ready` | the last streamed token arrived | `channel`, `shard`, `ms` (created → ready), `mutated` |
| `dwell` | leaving a card (scroll, auto-advance, like, skip, mutate, tab hidden) | `channel`, `shard`, `ms` |
| `like` | ♥ pressed | `channel`, `shard`, `ms` |
| `skip` | ↷ pressed | `channel`, `shard`, `ms` |
| `mutate` | 🧬 pressed (child shard requested) | `channel`, `shard` |
| `poll_vote` | answered the hook poll | `channel`, `shard`, `option` |
| `install` | install button / iOS hint / `appinstalled` | `outcome`: `prompt` \| `accepted` \| `dismissed` \| `installed` \| `ios-hint` |
| `session_end` | `pagehide` | `ms` (session length) |

Derived on-device metrics (`analytics.stats()`): `shards`, `likes`, `skips`, `mutates`, `polls`, `dwellMs`, `todayShards`, `todayMs`, `activeDays`, `streak`, `sessions`, `pending`, `sessionMs`.

## Rules of thumb when reading the numbers

- **Time-to-first-word** = `shard_ready.ms` (server mode includes network + LLM). Keep p50 < 1.5 s for text; pre-fetch the next shard to hide it.
- **Hold rate** = share of `dwell` ≥ 3 s (or ≈ half of `cadenceMs`). Below ~40% means the persona or the material is off.
- **Signal rate** = (`like` + `mutate` + `poll_vote`) / `shard_view`. Healthy short-video feeds sit around 5–15 % explicit feedback.
- **Streak** and `app_open` sessions on the on-device side are what "retention" means for an app with no accounts. If you add accounts later, send the same event names to your collector.

## Minimal collector (Cloudflare Worker)

```js
export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
    const body = await req.json();
    if (body?.spec !== 'infinito-analytics/0.1' || !Array.isArray(body.events)) {
      return new Response('bad payload', { status: 400 });
    }
    // One line per event is plenty for ClickHouse / BigQuery / SQLite / a file.
    const lines = body.events.map((e) => JSON.stringify({ ...e, v: body.v, sentAt: body.sentAt })).join('\n');
    console.log(lines); // or env.ANALYTICS.put(...), env.DB.prepare(...).bind(...)
    return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*' } });
  },
};
```

A 204 is all the client needs; any non-throwing `send()` is treated as delivered. To keep the endpoint private, verify a shared header via a Worker secret instead of trusting the URL.

## Privacy stance

- The analytics buffer contains only the events above — no message text, no interest weights, no identifiers.
- The interest vector lives in the engine, not in analytics, and is **never** included in payloads.
- Events are always recorded locally first; they leave the device only when an endpoint is configured.