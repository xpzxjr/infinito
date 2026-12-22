/**
 * Optional LLM provider — any OpenAI-compatible /chat/completions endpoint.
 *
 *   INFINITO_PROVIDER=openai-compatible   (default: auto — on when a key is set)
 *   OPENAI_API_KEY=…                      (or INFINITO_API_KEY)
 *   OPENAI_BASE_URL=https://…/v1          (default https://api.openai.com/v1; DeepSeek / OpenRouter / Ollama work)
 *   INFINITO_MODEL=gpt-4o-mini
 *
 * The provider only returns a *draft*; the engine wraps it in the same
 * finalizeShard() envelope as the procedural Muse. On any failure it returns
 * null and the stream silently falls back to procedural generation.
 */

const SYSTEM = [
  'You are the writer for an infinite generative feed called Infinito.',
  'Each request asks you to write exactly ONE "shard": a tiny, self-contained, memorable piece of content.',
  'Reply with a single JSON object and nothing else. No markdown fences, no commentary.',
  'JSON schema: {"kicker": string (<= 40 chars, uppercase-ish label), "headline": string (<= 60 chars),',
  '"body": string (<= 220 chars, 1-3 sentences, no emoji), "tags": string[3-5] (lowercase slugs in English),',
  '"hook": {"q": string (<= 60 chars, a poll question), "options": [string, string] (two short answers)}}',
].join(' ');

function buildPrompt({ channel, parent, interest, exclude }) {
  const lines = [];
  lines.push(`Channel: "${channel.name}" — ${channel.tagline || channel.baseTags.join(', ')}`);
  lines.push(`Language of kicker/headline/body/hook: ${channel.lang === 'zh' ? 'Chinese (简体中文)' : 'English'}.`);
  lines.push(`Format (kind): ${channel.kind}. Themes: ${(channel.baseTags || []).join(', ')}.`);
  const top = Object.entries(interest || {})
    .sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v > 0.05)
    .slice(0, 4)
    .map(([k]) => k);
  if (top.length) lines.push(`This listener lingers on: ${top.join(', ')}. Lean slightly toward these themes, tags included.`);
  if (exclude && exclude.length) lines.push(`Do NOT reuse these material ids: ${exclude.slice(0, 20).join(', ')}.`);
  if (parent) {
    lines.push(`This shard is a MUTATION of a previous shard. Parent headline: "${parent.headline}". Parent body: "${parent.body}".`);
    lines.push('Create a surprising crossover or escalation of the parent: keep the universe, break its assumption, make it feel like a fork of the same thought.');
  } else {
    lines.push('Make it fresh, specific and slightly unexpected — never generic listicle prose.');
  }
  lines.push('Return the JSON object now.');
  return lines.join('\n');
}

function parseJsonLoose(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function createLlmProvider(env = process.env) {
  const mode = String(env.INFINITO_PROVIDER || 'auto').toLowerCase();
  const apiKey = env.OPENAI_API_KEY || env.INFINITO_API_KEY || '';
  const baseUrl = (env.OPENAI_BASE_URL || env.INFINITO_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = env.INFINITO_MODEL || env.OPENAI_MODEL || 'gpt-4o-mini';

  if (mode === 'procedural' || mode === 'off') return null;
  const local = /localhost|127\.0\.0\.1/.test(baseUrl); // e.g. Ollama needs no key
  if (mode === 'auto' && !apiKey && !local) return null;
  if (mode === 'openai-compatible' && !apiKey && !local) return null;

  return async function generate({ channel, parent, interest, exclude }) {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.95,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: buildPrompt({ channel, parent, interest, exclude }) },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const draft = parseJsonLoose(data?.choices?.[0]?.message?.content);
    if (!draft || !draft.headline || !draft.body) return null;
    return {
      kicker: draft.kicker || '',
      headline: String(draft.headline),
      body: String(draft.body),
      tags: Array.isArray(draft.tags) ? draft.tags : channel.baseTags,
      hook: draft.hook && draft.hook.q ? draft.hook : null,
      generator: { provider: 'openai-compatible', model },
    };
  };
}