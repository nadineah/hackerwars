// Follow-up requests from the Parchment & Sage chat (2026-12-22), sent again from the version the user had at the
// time, through the panel in the test profile, and the result measured on the page. Spends AI money (the default
// designer and illustrator). Compare builds with WW_EXT_DIR (dist-e2e-base = before the stability changes).
//   node scripts/e2e/followups.mjs [--only S1,S2] [--runs 2] [--label name]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const RUNS = Number(one('runs', '2'));
const LABEL = one('label', 'followups');
const DIR = path.join('bench-out', 'fixtures', 'parchment');
const convo = Object.values(JSON.parse(fs.readFileSync(path.join(DIR, 'convo.json'), 'utf8'))).find((c) => c.messages.length > 40);
const arts = JSON.parse(fs.readFileSync(path.join(DIR, 'arts.json'), 'utf8'));
const DOC = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();

// the scenarios: the version the user had, and what they said then (word for word, apart from S5: no screenshot here)
const SCENARIOS = [
  { id: 'S1-border-over-header', from: 3, say: 'this scrollbar border kinda overlaps the header. fix.' },
  { id: 'S2-do-it-differently', from: 4, say: "no it looks weird now and there's a weird arrow. do it a different way" },
  { id: 'S3-share-shape', from: 2, say: 'the share button and its arrow: can you make these buttons shaped like previous' },
  { id: 'S4-green-share-gold-icons', from: 18, say: 'the button is still blue, i want it to be a soft grene adn the share button at top i want a soft green and gold icons not like it is' },
  { id: 'S5-tabs-pill-match', from: 17, say: 'make the Tab 1 pill button in the document tabs panel match the theme' },
].filter((s) => !argv.includes('--only') || one('only', '').split(',').includes(s.id.split('-')[0]));

/** The chat as it stood at version `v`: its messages up to that version, and the design at that version. */
function stateAt(v) {
  let n = -1;
  const messages = [];
  for (const m of convo.messages) {
    messages.push(m);
    if (m.snapshot && ++n === v) break;
  }
  const snap = messages[messages.length - 1].snapshot;
  const now = Date.now();
  const design = { id: convo.designId, host: 'docs.google.com', scope: 'site', name: 'Parchment & Sage', prompt: 'Cozy fantasy writing aesthetic.', css: snap.css, ops: snap.ops ?? [], edits: snap.edits ?? [], level: 2, enabled: true, createdAt: now - 60_000, updatedAt: now - 60_000 };
  return { [`site:docs.google.com`]: [design], [`convo:${convo.id}`]: { ...convo, messages, updatedAt: now - 60_000 }, ...arts };
}

/** What happened on the page: the side panel, the header, the Share button's two halves, the tabs pill, Docs blue. */
const MEASURE = `(() => {
  const parse = (c) => { const m = c && c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,\\/]+/).map(Number); return { r, g, b, a }; };
  const box = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const cs = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e) : null; };
  const blueish = (c) => !!c && c.a > 0.5 && c.b > c.r + 25 && c.b > c.g + 10;
  const panel = box('div.docs-companion-app-switcher-container');
  const arrow = box('div.companion-collapser-button-container');
  const chrome = cs('#docs-chrome');
  const side = cs('div.companion-app-switcher-container');
  const header = box('#docs-chrome');
  // the Share button's halves: rounded where they meet, or each with a border there
  const l = cs('#docs-titlebar-share-client-button .jfk-button'), r = cs('#scb-quick-actions-menu-button');
  const pill = document.querySelector('button.appsKixClientUiWizMiniChapterSwitcherSurfaceSwitcher');
  const pillBlue = pill ? [pill, ...pill.querySelectorAll('*')].filter((e) => blueish(parse(getComputedStyle(e).backgroundColor)) || (e instanceof SVGElement && blueish(parse(getComputedStyle(e).fill)))).length : null;
  return JSON.stringify({
    panel, arrow, arrowAtBottom: !!arrow && arrow.y > innerHeight - 120,
    headerPositioned: !!chrome && chrome.position !== 'static', headerZ: chrome?.zIndex,
    lineThroughHeader: !!side && parseFloat(side.borderLeftWidth) > 0 && side.borderLeftStyle !== 'none' && !!panel && !!header && panel.y < header.y + header.h - 4,
    shareSplit: !!l && !!r && (parseFloat(l.borderTopRightRadius) > 4 || parseFloat(r.borderTopLeftRadius) > 4 || (parseFloat(l.borderRightWidth) > 0 && parseFloat(r.borderLeftWidth) > 0 && l.borderRightStyle !== 'none' && r.borderLeftStyle !== 'none')),
    shareBg: l?.backgroundColor, pillBg: pill ? getComputedStyle(pill).backgroundColor : null, pillBlueParts: pillBlue,
  });
})()`;

const rows = [];
for (const sc of SCENARIOS) {
  for (let run = 1; run <= RUNS; run++) {
    const f = await start({ designer: 'gemini-helium', artist: 'gpt-6.2-sol', label: `${LABEL}-${sc.id}-${run}` });
    try {
      const state = stateAt(sc.from);
      for (const [k, v] of Object.entries(state)) await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(k)}: ${JSON.stringify(v)} }).then(() => 'ok')`);
      await f.go(DOC, 7000);
      await f.reopenPanel();
      await sleep(1500);
      const before = JSON.parse(await f.page.run(MEASURE));
      const bubbles = await f.panel.run(`document.querySelectorAll('.thread .bubble').length`);
      if (!bubbles) throw new Error('the chat did not open');
      if (!(await f.type(sc.say))) throw new Error('the request could not be sent');
      const done = await f.waitDone();
      await sleep(3000);
      const after = JSON.parse(await f.page.run(MEASURE));
      const made = await f.stored(`(all) => (all['site:docs.google.com'] || [])[0]?.css || ''`);
      fs.writeFileSync(path.join(f.out, 'theme.css'), made);
      const shot = await f.page.cmd('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(f.out, 'page.png'), Buffer.from(shot.result.data, 'base64'));
      const reply = (await f.chat()).bubbles.at(-1) ?? '';
      const transcript = await f.transcript();
      const row = { sc: sc.id, run, seconds: Math.round(done.seconds), cost: Math.round(costOf(transcript).usd * 10000) / 10000, requests: transcript.filter((c) => /\/ai\//.test(c.url)).length, before, after, reply: reply.slice(0, 300), out: f.out };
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
