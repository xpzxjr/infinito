#!/usr/bin/env node
/**
 * infinito — start the local feed.
 *
 *   npx infinito            → http://localhost:8787
 *   infinito --port 9000
 */

import { createInfinitoServer } from '../src/server.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`∞ Infinito — the feed that is never fetched, always born.

Usage:
  infinito [--port 8787] [--host 127.0.0.1]

Environment:
  PORT                         port (default 8787)
  INFINITO_PROVIDER            procedural | openai-compatible | auto (default auto)
  OPENAI_API_KEY / INFINITO_API_KEY   key for any OpenAI-compatible endpoint
  OPENAI_BASE_URL              default https://api.openai.com/v1
  INFINITO_MODEL               default gpt-4o-mini
  INFINITO_DELAY_MS            per-chunk stream pacing (default 26, 0 = instant)

Zero-config: with no key it runs on the built-in procedural Muse, fully offline.`);
  process.exit(0);
}

const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const port = Number(arg('--port', process.env.PORT || 8787));
const host = arg('--host', process.env.HOST || '127.0.0.1');

const server = createInfinitoServer();
server.listen(port, host, () => {
  const mode = server.engine ? 'engine ready' : '';
  console.log(`\n  ∞ Infinito is live → http://localhost:${port}  (${mode})\n  Ctrl+C to stop.\n`);
});