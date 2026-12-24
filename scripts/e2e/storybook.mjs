// The owner's Storybook Parchment Desk chat (2026-12-23), replayed in the test profile on the test Doc: follow-ups sent
// again from the version the user had then (their words, with a few words of where they pointed, since their
// screenshots are not here), and a new theme made from scratch then reloaded (the see-through box must not flash).
// Spends AI money (the default models, as Simplified mode uses them).
//   node scripts/e2e/storybook.mjs [--only B2,B4,F1] [--runs 1] [--label name]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const RUNS = Number(one('runs', '1'));
const LABEL = one('label', 'storybook');
const DIR = path.join('bench-out', 'fixtures', 'storybook');
const convo = Object.values(JSON.parse(fs.readFileSync(path.join(DIR, 'convo.json'), 'utf8')))[0];
const arts = JSON.parse(fs.readFileSync(path.join(DIR, 'arts.json'), 'utf8'));
const DOC = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();

const SCENARIOS = [
  { id: 'B1-header-line', from: 1, say: 'this border is a little lost here. can you investigate (the line under the top header, above the toolbar)' },
  { id: 'B2-toolbar-corners', from: 4, say: 'and then can you fix this border too? it looks funny here (the rounded border around the toolbar, at its corners)' },
  { id: 'B3-beige-band', from: 9, say: 'can you remove this heading biege thing here at the top and just have it transparent there? (the beige band between the toolbar and the page)' },
  { id: 'B4-side-panel', from: 21, say: 'can you permanently close and get rid of this side panel? (the panel of app icons on the right)' },
  { id: 'B5-ruler-green', from: 18, say: 'can you change the color of these to a nice gree that matches the theme? (the blue markers on the ruler)' },
  { id: 'B6-question', from: 14, say: 'did you check your work after?' },
  { id: 'F1-new-theme', from: 0, say: 'Cozy fantasy writing aesthetic.' },
  { id: 'F2-new-theme-no-artwork', from: 0, say: 'Cozy fantasy writing aesthetic.', paint: false },
].filter((s) => !argv.includes('--only') || one('only', '').split(',').includes(s.id.split('-')[0]));

/** The chat as it stood at version `v` (its messages up to that version, the design at that version). */
function stateAt(v) {
  let n = -1;
  const messages = [];
  for (const m of convo.messages) {
    messages.push(m);
    if (m.snapshot && ++n === v) break;
  }
  const snap = messages[messages.length - 1].snapshot;
  const now = Date.now();
  const design = { id: convo.designId, host: 'docs.google.com', scope: 'site', name: 'Storybook Parchment Desk', prompt: 'Cozy fantasy writing aesthetic.', css: snap.css, ops: snap.ops ?? [], edits: snap.edits ?? [], level: 2, enabled: true, createdAt: now - 60_000, updatedAt: now - 60_000 };
  // (before its first message a chat has no session yet: it is set by the first turn)
  const { session, ...unstarted } = convo;
  return { 'site:docs.google.com': [design], [`convo:${convo.id}`]: { ...(v === 0 ? unstarted : convo), messages, updatedAt: now - 60_000 }, ...arts };
}

const MEASURE = `(() => {
  const alpha = (c) => { const m = c && c.match(/rgba?\\(([^)]+)\\)/); if (!m) return 0; const p = m[1].split(/[ ,\\/]+/).map(Number); return p.length > 3 ? p[3] : 1; };
  const inner = ['#docs-primary-toolbars', '#docs-toolbar', '#docs-side-toolbar', '#docs-omnibox-toolbar'].map((s) => document.querySelector(s)).filter(Boolean);
  const side = document.querySelector('.docs-companion-app-switcher-container');
  const sr = side?.getBoundingClientRect();
  const ed = document.querySelector('.kix-appview-editor')?.getBoundingClientRect();
  return JSON.stringify({
    innerOpaque: inner.filter((e) => alpha(getComputedStyle(e).backgroundColor) > 0.5).length,
    sidePanelShown: !!sr && sr.width > 0 && sr.height > 0,
    editorGapRight: ed ? Math.round(innerWidth - ed.right) : null,
    clearMarks: document.querySelectorAll('[data-ww-clear]').length,
  });
})()`;
const TECHNICAL = /`|[#.][a-z][\w-]*[\s{,)]|#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|\d+px\b|z-index|!important|--[a-z][\w-]+|position:|inset:/i;

const rows = [];
for (const sc of SCENARIOS) {
  for (let run = 1; run <= RUNS; run++) {
    const f = await start({ label: `${LABEL}-${sc.id}-${run}` });
    try {
      // (version 0 is how New theme leaves it: an empty theme, and a chat with only its welcome)
      for (const [k, v] of Object.entries(stateAt(sc.from))) await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(k)}: ${JSON.stringify(v)} }).then(() => 'ok')`);
      if (sc.paint === false) await f.panel.run(`(localStorage.setItem('ww.paint', '0'), localStorage.setItem('ww.paintSince', '2'), 'ok')`);
      await f.go(DOC, 7000);
      await f.reopenPanel();
      await sleep(1500);
      const versions = (all) => Object.entries(all).filter(([k]) => k.startsWith('convo:')).flatMap(([, c]) => c.messages).filter((m) => m.role === 'assistant' && m.snapshot && !m.discarded).length;
      const vBefore = await f.stored(versions);
      if (!(await f.type(sc.say))) throw new Error('the request could not be sent');
      const done = await f.waitDone(420_000);
      await sleep(3000);
      const after = JSON.parse(await f.page.run(MEASURE));
      const design = await f.stored(`(all) => (all['site:docs.google.com'] || []).at(-1) || null`);
      fs.writeFileSync(path.join(f.out, 'theme.css'), design?.css ?? '');
      const shot = await f.page.cmd('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(f.out, 'page.png'), Buffer.from(shot.result.data, 'base64'));
      // (the page a little later, and what of the live drawing is left on it)
      const liveNow = await f.page.run(`document.querySelectorAll('[data-ww-live], #ww-live-style').length`);
      await sleep(10_000);
      const later = await f.page.cmd('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(f.out, 'page-later.png'), Buffer.from(later.result.data, 'base64'));
      const liveLater = await f.page.run(`document.querySelectorAll('[data-ww-live], #ww-live-style').length`);
      const reply = ((await f.chat()).bubbles.at(-1) ?? '').replace(/^AI: /, '').replace(/[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M.*$/s, '');
      const transcript = await f.transcript();
      const ai = transcript.filter((c) => /\/ai\//.test(c.url));
      const lastSent = String(ai.at(-1)?.sent ?? '');
      const tries = Math.max(0, ...[...lastSent.matchAll(/This was try (\d) of/g)].map((m) => Number(m[1])));
      const closeUps = (lastSent.match(/Close-ups of what this change styles/g) ?? []).length;
      const row = { sc: sc.id, run, live: [liveNow, liveLater], seconds: Math.round(done.seconds), cost: Math.round(costOf(transcript).usd * 10000) / 10000, requests: ai.length, tries, closeUps, newVersions: (await f.stored(versions)) - vBefore, technical: TECHNICAL.test(reply), after, reply: reply.slice(0, 400), out: f.out };
      if (!sc.from) {
        row.backdrop = await f.panel.run(`chrome.tabs.query({ url: '*://docs.google.com/*' }).then((t) => chrome.tabs.sendMessage(t[0].id, { type: 'ww:backdrop' }))`);
        row.pictures = [...new Set(design?.css.match(/ww-asset-art:[0-9a-f]+|ww-asset-[0-9a-f]{8}:\d+|ww-picture:[\w-]+/g) ?? [])].length;
        // the new theme: its see-through rule saved with it, and after a reload no box is fixed on page load
        row.seeThroughSaved = !!design?.seeThroughSaved;
        row.rule = (design?.css.match(/:where\((.*?)\) \{/) ?? ['', ''])[1];
        await f.page.cmd('Page.navigate', { url: DOC });
        const seen = [];
        for (let i = 0; i < 80; i++) {
          await sleep(100);
          const s = await f.page.run(`(() => { const d = document.querySelector('style[data-whimsyweb]'); if (!d) return null; const els = ${JSON.stringify(row.rule)} ? [...document.querySelectorAll(${JSON.stringify(row.rule)})] : []; return els.map((e) => getComputedStyle(e).backgroundColor).join('|') + ' marks:' + document.querySelectorAll('[data-ww-clear]').length; })()`).catch(() => null);
          if (s) seen.push(s);
          if (seen.length >= 10) break;
        }
        row.afterReload = [...new Set(seen)];
      }
      rows.push(row);
      console.log(JSON.stringify(row));
    } catch (e) {
      rows.push({ sc: sc.id, run, error: e.message });
      console.log(JSON.stringify({ sc: sc.id, run, error: e.message }));
    } finally {
      await f.close();
    }
  }
}
fs.writeFileSync(path.join('bench-out', 'flows', `${LABEL}-summary.json`), JSON.stringify(rows, null, 1));
console.log('summary:', path.resolve(path.join('bench-out', 'flows', `${LABEL}-summary.json`)));
