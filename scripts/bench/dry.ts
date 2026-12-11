// The benchmark's dry run (spec §21.1 stage 0): the real orchestrator, the real sandbox runtime and picture cleaner, a
// scripted model and a stand-in page. It costs nothing and proves the harness and the cost report, never how well a
// model designs. Run: node scripts/engine-bench.mjs dry
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element', 'Node']) g[k] = (dom.window as any)[k];

import { runSession, type Host } from '../../src/engine/orchestrator';
import type { DesignJob, DesignJobResult } from '../../src/engine/kit';
import { loadVm, runJob } from '../../tests/support/vm';
import { pictureWork } from '../../src/content/picture';
import { capabilitiesFor } from '../../src/engine/scope';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import { mockDesigner, mockVision } from '../../src/engine/providers/mock';
import { ledgersCsv, ledgerLine, totalsOf, type SessionLedger } from '../../src/engine/ledger';
import type { Scene } from '../../src/engine/types';

/** The prompts every variant is run on (the same set the live benchmark uses: docs/engine/BENCHMARK.md). */
export const PROMPTS: { id: string; prompt: string; level: number }[] = [
  { id: 'palette', prompt: 'Make it pink', level: 1 },
  { id: 'cozy', prompt: 'Cozy cottagecore', level: 2 },
  { id: 'forest', prompt: 'An immersive enchanted night forest with fireflies', level: 3 },
  { id: 'anchored', prompt: 'A storybook sunrise theme with a garland along the header and vines down the sidebar', level: 2 },
  { id: 'kawaii', prompt: 'Cozy kawaii: pastel colours, rounded shapes, little stars and clouds', level: 3 },
  { id: 'panda', prompt: 'Panda tea time: bamboo greens, a tea-house feel, small pandas as ornaments', level: 2 },
];

const scene = (): Scene => ({
  revision: 1, host: 'fixture.test', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 3200, dpr: 1 }, tone: 'light', palette: ['#ffffff', '#0f0f0f', '#f2f2f2'],
  groups: [
    { id: '', kind: 'header', tag: 'header', selector: '#masthead', count: 1, box: [0, 0, 1280, 56], bg: '#ffffff', pinned: true, free: ['::after', '::before'] },
    { id: '', kind: 'navigation', tag: 'nav', selector: 'nav.guide', count: 1, box: [0, 56, 240, 744], bg: '#ffffff', free: ['::after', '::before'], static: true },
    { id: '', kind: 'main', tag: 'main', selector: 'main', count: 1, box: [240, 56, 1040, 2900], free: ['::after', '::before'], static: true },
    { id: '', kind: 'card', tag: 'div', selector: 'div.card', count: 24, box: [264, 120, 300, 260], bg: '#ffffff', radius: 12, media: true, free: ['::after', '::before'], static: true },
    { id: '', kind: 'search', tag: 'input', selector: 'input[name="search_query"]', count: 1, box: [400, 8, 480, 40], bg: '#f8f8f8', interactive: true, free: [] },
    { id: '', kind: 'button', tag: 'button', selector: 'button.chip', count: 9, box: [264, 72, 80, 32], bg: '#f2f2f2', radius: 8, interactive: true, label: 'All', free: ['::after', '::before'], static: true },
    { id: '', kind: 'heading', tag: 'h3', selector: 'div.card h3', count: 24, box: [276, 300, 270, 20], color: '#0f0f0f', font: 16, free: ['::after', '::before'], static: true },
    { id: '', kind: 'muted-text', tag: 'span', selector: 'span.meta', count: 24, box: [276, 326, 200, 14], color: '#606060', font: 12, free: ['::after', '::before'], static: true },
  ],
  protected: [[400, 8, 480, 40], [264, 72, 80, 32]],
});

const sandbox = (job: DesignJob): Promise<DesignJobResult> => Promise.resolve(runJob(job, { ms: 2000 }));

function host(): Host {
  let n = 0;
  let rev = 1;
  const art = new Map<string, string>();
  return {
    scene: async () => ({ ...scene(), revision: rev }),
    baseline: async () => undefined,
    preview: async () => ({ ok: true, scene: { ...scene(), revision: ++rev }, report: { revision: rev, checked: 60, passed: 60, fixed: 0, issues: [], untested: [], truncated: false } }),
    sandbox,
    picture: async (work) => pictureWork(work),
    storeArt: async (a) => {
      const token = `ww-asset-art:${(++n).toString(16).padStart(12, '0')}`;
      art.set(token, a.svg);
      return token;
    },
    artSvg: async (token) => art.get(token) ?? null,
    lookup: async () => '',
    screenshot: async () => ({ ok: true, data: 'AAAA', box: [0, 0, 1280, 800], fingerprint: `f${++n}` }),
    groupsAt: async () => ['#masthead'],
    progress: () => undefined,
  };
}

(async () => {
  await loadVm();
  const out: SessionLedger[] = [];
  const variants = [
    { name: 'mock designer, reviewer off', reviewer: false },
    { name: 'mock designer, mock reviewer on', reviewer: true },
  ];
  for (const v of variants) {
    for (const p of PROMPTS) {
      const r = await runSession(
        { session: `dry-${v.reviewer ? 'rev' : 'norev'}-${p.id}`, prompt: p.prompt, history: [], images: [], host: 'fixture.test', path: '/', scope: 'site', level: p.level, refinement: false, caps: capabilitiesFor({ prompt: p.prompt, level: p.level, refinement: false }), config: { ...DEFAULT_CONFIG, enabled: true, reviewer: v.reviewer ? { provider: 'mock', model: 'mock-reviewer-issue' } : { provider: 'off', model: '' }, reviewConsent: v.reviewer }, designer: mockDesigner('mock-designer'), model: 'mock-designer', ...(v.reviewer ? { vision: mockVision('mock-reviewer-issue') } : {}), paint: false, signal: new AbortController().signal },
        host(),
      );
      out.push(r.ledger);
      console.log(`${v.name.padEnd(34)} ${p.id.padEnd(9)} ${r.outcome.padEnd(6)} ${ledgerLine(r.ledger)}`);
    }
  }
  fs.mkdirSync('bench-out', { recursive: true });
  fs.writeFileSync('bench-out/dry-run.json', JSON.stringify(out, null, 2));
  fs.writeFileSync('bench-out/dry-run.csv', ledgersCsv(out));
  const all = out.flatMap((l) => l.requests);
  const t = totalsOf(all);
  const fine = out.every((l) => l.outcome === 'done' && l.endedAt !== undefined) && t.usd === 0 && t.uncertain === 0 && out.filter((l) => l.reviewer.provider === 'mock').every((l) => l.counters.reviews >= 1);
  console.log(`\n${out.length} sessions, ${t.requests} model requests (all mock), spend $${t.usd.toFixed(2)}. Written: bench-out/dry-run.json, bench-out/dry-run.csv`);
  console.log(fine ? 'DRY RUN OK' : 'DRY RUN FAILED');
  process.exit(fine ? 0 : 1);
})();
