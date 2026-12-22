import test from 'node:test';
import assert from 'node:assert/strict';
import { createInfinitoServer } from '../src/server.mjs';

async function withServer(fn) {
  const server = createInfinitoServer({ delayMs: 0, provider: null });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function parseSse(text) {
  return text
    .split('\n\n')
    .map((frame) => frame.trim())
    .filter(Boolean)
    .map((frame) => {
      let event = 'message';
      let data = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      return { event, data: JSON.parse(data) };
    });
}

test('GET /api/channels lists the public channel catalogue', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/channels`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.spec, 'infinito/0.1');
    assert.equal(body.channels.length, 4);
    const ch = body.channels[0];
    assert.ok(ch.id && ch.name && ch.tagline && ch.cadenceMs > 0);
    assert.ok(!('materials' in ch), 'raw materials stay server-side');
  });
});

test('GET /api/shard streams SSE meta → delta* → ready', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/shard?channel=cosmos-rewind-zh`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const events = parseSse(await res.text());
    assert.equal(events[0].event, 'meta');
    assert.equal(events.at(-1).event, 'ready');
    const streamed = events.filter((e) => e.event === 'delta').map((e) => e.data.text).join('');
    assert.equal(streamed, events.at(-1).data.body);
  });
});

test('POST /api/feedback updates /api/interest', async () => {
  await withServer(async (base) => {
    const sse = parseSse(await (await fetch(`${base}/api/shard?channel=curiosity-wire`)).text());
    const shardId = sse[0].data.id;

    const res = await fetch(`${base}/api/feedback`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ shardId, signal: 'like', dwellMs: 2000 }),
    });
    assert.equal(res.status, 200);
    const snap = await res.json();
    assert.equal(snap.count, 1);
    assert.ok(snap.tags.length > 0);

    const interest = await (await fetch(`${base}/api/interest`)).json();
    assert.equal(interest.count, 1);

    const bad = await fetch(`${base}/api/feedback`, { method: 'POST', body: '{oops' });
    assert.equal(bad.status, 400);
  });
});

test('mutate + bad channel + static + health', async () => {
  await withServer(async (base) => {
    const first = parseSse(await (await fetch(`${base}/api/shard?channel=midnight-radio-zh`)).text());
    const parentId = first[0].data.id;
    const child = parseSse(await (await fetch(`${base}/api/shard?channel=midnight-radio-zh&mutate=${parentId}`)).text());
    assert.equal(child[0].data.parent, parentId);

    const missing = await fetch(`${base}/api/shard?channel=does-not-exist`);
    assert.equal(missing.status, 404);

    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.ok, true);

    const html = await fetch(`${base}/`);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /Infinito/);

    const trav = await fetch(`${base}/..%2f..%2fetc/passwd`);
    assert.ok([403, 404].includes(trav.status));
  });
});