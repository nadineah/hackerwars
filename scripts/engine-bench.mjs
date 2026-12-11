// The design engine's benchmark helper (docs/engine/BENCHMARK.md).
//
//   node scripts/engine-bench.mjs dry
//       A dry run with the mock designer: no AI, no cost. Proves the harness and the cost report.
//
//   node scripts/engine-bench.mjs report <export.json> [more.json ...] [--accepted accepted.txt]
//       Compares sessions exported from the extension (Settings, Design engine, Export JSON), grouped by pipeline,
//       designer model and reviewer. accepted.txt lists the session ids the owner judged acceptable (one per line):
//       with it, the cost per acceptable theme is worked out (all spend in a group, divided by its accepted sessions).
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [mode, ...rest] = process.argv.slice(2);

if (mode === 'dry') {
  const outfile = path.join('.test-build', 'bench-dry.cjs');
  await build({ entryPoints: ['scripts/bench/dry.ts'], outfile, bundle: true, platform: 'node', format: 'cjs', external: ['jsdom'], define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' });
  const r = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

if (mode === 'report') {
  const at = rest.indexOf('--accepted');
  const acceptedFile = at >= 0 ? rest[at + 1] : null;
  const files = rest.filter((f, i) => !f.startsWith('--') && (at < 0 || i !== at + 1));
  if (!files.length) {
    console.error('Give at least one exported JSON file.');
    process.exit(1);
  }
  const accepted = acceptedFile ? new Set(fs.readFileSync(acceptedFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  const sessions = new Map();
  for (const f of files) for (const l of JSON.parse(fs.readFileSync(f, 'utf8'))) sessions.set(l.session, l);
  const groups = new Map();
  for (const l of sessions.values()) {
    const key = `${l.pipeline ?? 'engine'} | ${l.designer.provider}:${l.designer.model || '(default)'} | reviewer ${l.reviewer.provider === 'off' ? 'off' : `${l.reviewer.provider}:${l.reviewer.model}`}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  const sum = (reqs, f = () => true) => reqs.filter(f).reduce((n, r) => n + (r.usd ?? 0), 0);
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
  };
  const usd = (n) => `$${n.toFixed(4)}`;
  console.log('Estimates from the extension\'s price table. The provider\'s bill is the truth; a small sample proves little.\n');
  console.log(['variant', 'sessions', 'done', 'median cost', 'min', 'max', 'median designer calls', 'median runs', 'median reviews', 'median seconds', 'median first preview s', 'uncertain requests', ...(accepted ? ['accepted', 'cost per accepted'] : [])].join('\t'));
  for (const [key, list] of groups) {
    const costs = list.map((l) => sum(l.requests));
    const total = costs.reduce((a, b) => a + b, 0);
    const ok = accepted ? list.filter((l) => accepted.has(l.session)).length : 0;
    console.log([
      key,
      list.length,
      list.filter((l) => l.outcome === 'done').length,
      usd(median(costs)),
      usd(Math.min(...costs)),
      usd(Math.max(...costs)),
      median(list.map((l) => l.requests.filter((r) => r.role === 'designer').length)),
      median(list.map((l) => l.counters.executions)),
      median(list.map((l) => l.counters.reviews)),
      median(list.map((l) => (l.endedAt ? (l.endedAt - l.startedAt) / 1000 : 0))).toFixed(1),
      median(list.filter((l) => l.firstPreviewMs !== null).map((l) => l.firstPreviewMs / 1000)).toFixed(1),
      list.reduce((n, l) => n + l.requests.filter((r) => !r.usage || r.unpriced).length, 0),
      // every session's spend counts, also the ones that were not accepted: failed tries are part of the cost
      ...(accepted ? [ok, ok ? usd(total / ok) : 'none accepted'] : []),
    ].join('\t'));
  }
  process.exit(0);
}

console.error('Usage: node scripts/engine-bench.mjs dry | report <export.json> [...] [--accepted accepted.txt]');
process.exit(1);
