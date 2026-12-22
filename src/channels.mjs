import fs from 'node:fs';
import path from 'node:path';

const KINDS = {
  counterfactual: ['p', 'c', 'e'],
  almanac: ['t', 's', 'b', 'u'],
  radio: ['t', 'l'],
  fact: ['t', 's', 'b', 'r'],
};

export function normalizeChannel(raw, source = 'channel') {
  const fail = (msg) => {
    throw new Error(`[infinito] invalid channel (${source}): ${msg}`);
  };
  if (!raw || typeof raw !== 'object') fail('not an object');
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(raw.id || '')) fail('id must be a lowercase slug (a-z, 0-9, -)');
  if (!raw.name) fail('missing "name"');
  if (!raw.lang) fail('missing "lang"');
  if (!KINDS[raw.kind]) fail(`unknown kind "${raw.kind}" (expected one of: ${Object.keys(KINDS).join(', ')})`);
  if (!Array.isArray(raw.materials) || raw.materials.length < 2) fail('needs at least 2 materials');

  const required = KINDS[raw.kind];
  const materials = raw.materials.map((m, i) => {
    for (const field of required) {
      if (m[field] === undefined || m[field] === null) fail(`material #${i} missing "${field}"`);
    }
    return {
      ...m,
      id: m.id || `${raw.id}#${String(i + 1).padStart(2, '0')}`,
      tags: Array.isArray(m.tags) ? m.tags : [raw.kind],
    };
  });

  return {
    ...raw,
    cadenceMs: Number(raw.cadenceMs) || 9000,
    baseTags: raw.baseTags || [raw.kind],
    materials,
  };
}

export function loadChannels(dir) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  return files.map((f) => normalizeChannel(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), f));
}