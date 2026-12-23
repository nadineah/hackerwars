// What the automatic see-through fix (src/content/seeThrough.ts) changes on the library's themes: each seed theme is
// applied on its site through the real extension (test profile) and the boxes made see-through are listed, with a
// screenshot when there are any. No AI.   node scripts/e2e/see-through-scan.mjs [--only youtube,docs] [--max 200]
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const SITES = {
  youtube: 'https://www.youtube.com/',
  spotify: 'https://open.spotify.com/',
  calendar: 'https://calendar.google.com/calendar/u/0/r',
  pinterest: 'https://www.pinterest.com/',
  roblox: 'https://www.roblox.com/charts',
  twitch: 'https://www.twitch.tv/',
  wikipedia: 'https://en.wikipedia.org/wiki/Garden',
  docs: fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim(),
};
const only = one('only', '') ? one('only', '').split(',') : Object.keys(SITES);
const files = fs.readdirSync(path.join('web', 'seed', 'themes')).filter((f) => f.endsWith('.css'));
const jobs = files.map((f) => ({ f, site: Object.keys(SITES).find((s) => f.replace(/\.css$/, '').endsWith(`-${s}`)) })).filter((j) => j.site && only.includes(j.site)).slice(0, Number(one('max', '500')));

const f = await start({ label: 'see-through-scan' });
const rows = [];
try {
  let at = '';
  for (const j of jobs) {
    const host = new URL(SITES[j.site]).hostname;
    const css = fs.readFileSync(path.join('web', 'seed', 'themes', j.f), 'utf8');
    await f.panel.run(`chrome.storage.local.clear().then(() => chrome.storage.local.set({ ${JSON.stringify(`site:${host}`)}: [${JSON.stringify({ id: 'scan', host, scope: 'site', name: j.f, prompt: '', css, ops: [], enabled: true, createdAt: 1, updatedAt: Date.now() })}] })).then(() => 'ok')`);
    await f.go(SITES[j.site], at === j.site ? 5000 : 8000);
    at = j.site;
    await sleep(1500); // (the fix runs in the pass after the design is applied)
    const found = JSON.parse(await f.page.run(`JSON.stringify([...document.querySelectorAll('[data-ww-clear]')].map((e) => { const r = e.getBoundingClientRect(); return e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' at ' + Math.round(r.left) + ',' + Math.round(r.top); }))`));
    if (found.length) {
      const shot = await f.page.cmd('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(f.out, j.f.replace(/\.css$/, '.png')), Buffer.from(shot.result.data, 'base64'));
    }
    rows.push({ theme: j.f, found });
    console.log(`${j.f.padEnd(48)} ${found.length ? found.join(' | ') : '-'}`);
  }
} finally {
  fs.writeFileSync(path.join(f.out, 'scan.json'), JSON.stringify(rows, null, 1));
  console.log('written:', path.resolve(f.out));
  await f.close();
}
