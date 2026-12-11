// Runs live.mjs over a panel of prompts and sites for one designer, one after the other, and prints one line a run.
// This spends money (see live.mjs). Usage:
//   node scripts/e2e/live-panel.mjs --tag p1 --designer gemini-3.8-flash [--reviewer model] [--sites a,b,c] [--prompts "x|y|z"] [--level 2] [--max-usd 0.6]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const one = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const tag = one('tag', 'panel');
const designer = one('designer', 'gemini-3.8-flash');
const reviewer = one('reviewer', 'off');
const sites = one('sites', 'wikipedia,youtube,github').split(',');
const prompts = one('prompts', 'cozy cottagecore|enchanted forest|panda tea time').split('|');
const short = designer.replace(/^claude-/, '').replace(/^gemini-/, 'g').replace(/[^a-z0-9]+/gi, '').slice(0, 10);
const rows = [];
for (const prompt of prompts) {
  for (const site of sites) {
    const label = `${tag}-${short}${reviewer === 'off' ? '' : '-rev'}-${site}-${prompt.replace(/[^a-z0-9]+/gi, '-').slice(0, 18)}`;
    const r = spawnSync(process.execPath, ['scripts/e2e/live.mjs', '--site', site, '--prompt', prompt, '--designer', designer, '--reviewer', reviewer, '--max-usd', one('max-usd', '0.6'), '--level', one('level', '2'), '--looks', one('looks', '2'), '--thinking', one('thinking', 'low'), '--review-at', one('review-at', 'stages'), '--label', label], { encoding: 'utf8', env: process.env });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    const dir = /written: (.+)/.exec(out)?.[1]?.trim() ?? '';
    let line = `${designer}\t${site}\t${prompt}\tFAILED\t${out.split('\n').filter((l) => /BLOCKED|FAIL|error/.test(l)).join(' | ').slice(0, 200)}`;
    try {
      const rep = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'));
      const t = rep.turns[0];
      const c = t.counters ?? {};
      line = [designer, site, prompt, t.ok ? 'ok' : 'FAILED', `$${t.usd.toFixed(4)}`, `${t.requests.length} req`, `${Math.round(t.seconds)}s`, `pics ${c.assetsMade ?? 0}`, `rolled ${c.batchesRolledBack ?? 0}`, `refused ${c.opsRefused ?? 0}`, `fixes ${c.qaFixes ?? 0}`, `reviews ${c.reviews ?? 0}`, rep.overlay ? 'OVERLAY' : '', dir].join('\t');
      rows.push({ designer, reviewer, site, prompt, usd: t.usd, requests: t.requests.length, seconds: t.seconds, dir });
    } catch {
      /* the line says it failed */
    }
    console.log(line);
  }
}
const total = rows.reduce((n, r) => n + r.usd, 0);
console.log(`\n${designer}${reviewer === 'off' ? '' : ` + reviewer ${reviewer}`}: ${rows.length} runs, $${total.toFixed(4)} in all, $${(total / Math.max(1, rows.length)).toFixed(4)} a design, ${Math.round(rows.reduce((n, r) => n + r.seconds, 0) / Math.max(1, rows.length))}s a design`);
fs.mkdirSync('bench-out/live', { recursive: true });
fs.writeFileSync(`bench-out/live/panel-${tag}-${short}${reviewer === 'off' ? '' : '-rev'}.json`, JSON.stringify(rows, null, 2));
