// After a deploy: one design made through the live server with the models people get by default (Gemini Helium
// designs, GPT-6.2 Sol draws), in the real extension (dist-e2e, signed in), at Themed so that a picture is drawn.
//   node scripts/e2e/defaults-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const say = (...a) => console.log(...a);
const f = await start({ designer: 'gemini-helium', artist: 'gpt-6.2-sol', label: 'defaults' });
try {
  await f.panel.run(`chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => /^(site|convo|art):/.test(k))))`);
  await f.go('https://www.iana.org/help/example-domains', 3000);
  await f.reopenPanel();
  await sleep(800);
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);
  await sleep(600);
  say('level:', await f.press('/Themed$/i'));
  say('sent:', await f.type('A cosy autumn reading-room look: warm paper, serif headings, and a small drawing of an oak leaf near the main heading.'));
  const w = await f.waitDone(420_000);
  const shown = await f.chat();
  const design = await f.stored(`(all) => { const d = (all['site:www.iana.org'] || []).find((x) => x.enabled) || {}; return { made: !!d.id, level: d.level, css: (d.css || '').length, pictures: [...new Set(String(d.css || '').concat(JSON.stringify(d.ops || [])).match(/ww-asset-art:[0-9a-f]{12}/g) || [])].length }; }`);
  const t = await f.transcript();
  const cost = costOf(t);
  say(`finished after ${w.seconds.toFixed(0)} s; stages: ${w.stages.slice(0, 8).join(' > ')}`);
  say('design:', JSON.stringify(design));
  say('reply:', (shown.bubbles.at(-1) ?? '').slice(0, 300));
  if (shown.error) say('ERROR SHOWN:', shown.error);
  for (const c of t) say(`   ${c.url.split('/api')[1] ?? c.url} ${c.status} ${(c.ms / 1000).toFixed(1)} s`);
  say(`AI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests (${[...new Set(cost.rows.map((r) => r.model))].join(' + ')})`);
  await f.shot(f.page, 'page');
  await f.shot(f.panel, 'panel');
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} defaults live ${cost.usd.toFixed(4)}\n`);
  say('written:', path.resolve(f.out));
} finally {
  await f.close();
}
