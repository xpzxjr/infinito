/**
 * Infinito HTTP server — zero dependencies, two responsibilities:
 *   1. serve ./public (the feed UI)
 *   2. speak the infinito/0.1 protocol under /api
 *
 *   GET  /api/channels                     → { spec, channels: [...] }
 *   GET  /api/shard?channel=&mutate=&exclude=   → text/event-stream: meta → delta* → ready
 *   POST /api/feedback {shardId, signal, dwellMs} → { count, tags: [...] }
 *   GET  /api/interest                     → { count, tags: [...] }
 *   GET  /healthz                          → { ok: true }
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../public/engine.mjs';
import { SPEC } from '../public/muse.mjs';
import { loadChannels } from './channels.mjs';
import { createLlmProvider } from './llm-provider.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('forbidden');
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('not found');
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(buf);
  });
}

export function createInfinitoServer(options = {}) {
  const channels = options.channels || loadChannels(options.channelsDir || path.join(ROOT, 'channels'));
  const delayMs = options.delayMs ?? Number(process.env.INFINITO_DELAY_MS ?? 26);
  const provider = options.provider !== undefined ? options.provider : createLlmProvider(process.env);
  const engine = createEngine({ channels, provider });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;

    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,OPTIONS',
          'access-control-allow-headers': 'content-type',
        });
        return res.end();
      }

      if (pathname === '/healthz') return sendJson(res, 200, { ok: true });

      if (pathname === '/api/channels' && req.method === 'GET') {
        // ?full=1 adds each channel's materials so the client can keep an offline copy
        // and run the local engine when the network (or the server) is gone.
        if (url.searchParams.get('full') === '1') {
          const full = channels.map((c) => ({ ...c, materialCount: (c.materials || []).length }));
          return sendJson(res, 200, { spec: SPEC, provider: provider ? 'openai-compatible' : 'procedural', channels: full });
        }
        return sendJson(res, 200, { spec: SPEC, provider: provider ? 'openai-compatible' : 'procedural', channels: engine.listChannels() });
      }

      if (pathname === '/api/interest' && req.method === 'GET') {
        return sendJson(res, 200, engine.getInterest());
      }

      if (pathname === '/api/feedback' && req.method === 'POST') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          return sendJson(res, 400, { error: 'invalid JSON body' });
        }
        const { shardId, signal, dwellMs = 0 } = payload || {};
        if (typeof shardId !== 'string' || !signal) return sendJson(res, 400, { error: 'shardId and signal are required' });
        return sendJson(res, 200, engine.feedback({ shardId, signal, dwellMs }));
      }

      if (pathname === '/api/shard' && req.method === 'GET') {
        const channelId = url.searchParams.get('channel') || channels[0]?.id;
        if (!channelId || !engine.hasChannel(channelId)) {
          return sendJson(res, 404, { error: `unknown channel: ${channelId}` });
        }
        const mutate = url.searchParams.get('mutate') || null;
        const exclude = (url.searchParams.get('exclude') || '').split(',').filter(Boolean).slice(0, 40);

        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
          'access-control-allow-origin': '*',
        });
        let closed = false;
        req.on('close', () => { closed = true; });

        try {
          for await (const ev of engine.stream({ channelId, mutate, exclude })) {
            if (closed) break;
            res.write(`event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`);
            if (ev.event === 'delta' && delayMs > 0) await sleep(delayMs);
          }
        } catch (err) {
          if (!closed) res.write(`event: error\ndata: ${JSON.stringify({ message: String(err?.message || err) })}\n\n`);
        }
        return res.end();
      }

      if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        return res.end();
      }
      return serveStatic(req, res, pathname);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 500, { error: String(err?.message || err) });
      else res.end();
    }
  });

  server.engine = engine;
  server.channels = channels;
  return server;
}