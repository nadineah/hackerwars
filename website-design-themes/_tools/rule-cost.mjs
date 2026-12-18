// What the design's CSS costs the browser on a real page, and how much of that is the part the extension adds to every
// rule to keep clear of video players (":where(:not([data-ww-player],[data-ww-player] *))", media.ts). On ONE loaded
// page, the design's stylesheet is swapped between: off, as the extension wrote it, and the same without the player
// part; each time the whole page is restyled 30 times and timed. Same-page numbers only (loads vary too much).
//   from the repo root, after the test build:  node website-design-themes/_tools/rule-cost.mjs bench-out/live/<run>
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from '../../scripts/e2e/harness.mjs';

const dir = process.argv[2];
if (!dir) {
  console.log('Usage: node website-design-themes/_tools/rule-cost.mjs bench-out/live/<run>');
  process.exit(2);
}
let css = '';
for (const c of JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'))) {
  for (const part of c.got?.candidates?.[0]?.content?.parts ?? []) {
    const a = part.functionCall?.name === 'submit_design' ? part.functionCall.args : null;
    if (a) css = a.change === 'edit' ? `${css}\n${a.css ?? ''}` : String(a.css ?? '');
  }
}
const url = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).url;
const host = new URL(url).host;
const now = Date.now();
const design = { id: 'cost-1', host, scope: 'site', name: 'cost', prompt: '', css, ops: [], enabled: true, level: 2, createdAt: now, updatedAt: now };

const { page, panel, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: 9353 });
try {
  await panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${host}`)}: [${JSON.stringify(design)}] })`);
  await page.cmd('Page.navigate', { url });
  await sleep(9000);
  const result = await page.run(`(async () => {
    const st = document.querySelector('style[data-whimsyweb]');
    if (!st) return JSON.stringify({ error: 'the design is not on the page' });
    const written = st.textContent;
    const PLAYER = /:where\\(:not\\(\\[data-ww-player\\],\\s*\\[data-ww-player\\] \\*\\)\\)/g;
    const HOLDS = /:where\\(:not\\(\\[data-ww-holds-player\\]\\)\\)/g;
    const plain = written.replace(PLAYER, '').replace(HOLDS, '');
    const restyle = () => {
      const t = performance.now();
      for (let i = 0; i < 30; i++) {
        // (every element's style is worked out again: a class on the root that no rule names still dirties the tree)
        document.documentElement.classList.toggle('ww-cost-probe');
        document.documentElement.style.setProperty('--ww-cost-probe', String(i));
        getComputedStyle(document.body).color;
        void document.body.offsetHeight;
      }
      return (performance.now() - t) / 30;
    };
    const time = (text) => { st.textContent = text; void document.body.offsetHeight; const runs = [restyle(), restyle(), restyle()].sort((a, b) => a - b); return Math.round(runs[1] * 100) / 100; };
    const out = { elements: document.querySelectorAll('*').length, rules: (written.match(/{/g) || []).length, playerParts: (written.match(PLAYER) || []).length, holdsParts: (written.match(HOLDS) || []).length, players: document.querySelectorAll('[data-ww-player]').length, chars: { written: written.length, plain: plain.length } };
    out.off = time('');
    out.asWritten = time(written);
    out.withoutPlayerPart = time(plain);
    out.off2 = time('');
    out.asWritten2 = time(written);
    out.withoutPlayerPart2 = time(plain);
    st.textContent = written;
    return JSON.stringify(out);
  })()`);
  console.log(path.basename(dir));
  console.log(JSON.stringify(JSON.parse(result), null, 1));
} finally {
  await done(0);
}
