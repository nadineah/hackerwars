// A quick check of the follow-up rules (close-ups after a fix, a few tries, plain words, the see-through rule saved
// with a new theme) on a site other than Google Docs: a new theme, then one follow-up, in the test profile. AI money.
//   node scripts/e2e/other-site.mjs [--url https://www.youtube.com/] [--theme "..."] [--say "..."] [--label name]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const URL_ = one('url', 'https://www.youtube.com/');
const THEME = one('theme', 'A cozy autumn cabin: warm wood, amber light, soft plaid.');
const SAY = one('say', 'make the search box rounder and give the buttons on the left a soft amber look when I point at them');
const LABEL = one('label', 'other-site');
const TECHNICAL = /`|[#.][a-z][\w-]*[\s{,)]|#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|\d+px\b|z-index|!important|--[a-z][\w-]+|position:|inset:/i;

const f = await start({ label: LABEL });
const rows = [];
try {
  await f.go(URL_, 6000);
  await f.reopenPanel();
  await sleep(1500);
  for (const [i, say] of [THEME, SAY].entries()) {
    const versions = await f.stored((all) => Object.entries(all).filter(([k]) => k.startsWith('convo:')).flatMap(([, c]) => c.messages).filter((m) => m.role === 'assistant' && m.snapshot && !m.discarded).length);
    const before = (await f.transcript()).length;
    if (!(await f.type(say))) throw new Error('the request could not be sent');
    const done = await f.waitDone(420_000);
    await sleep(3000);
    const t = (await f.transcript()).slice(before);
    const ai = t.filter((c) => /\/ai\//.test(c.url));
    const lastSent = String(ai.at(-1)?.sent ?? '');
    const design = await f.stored((all) => Object.entries(all).filter(([k]) => k.startsWith('site:')).flatMap(([, v]) => v).at(-1) ?? null);
    const reply = ((await f.chat()).bubbles.at(-1) ?? '').replace(/^AI: /, '').replace(/[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M.*$/s, '');
    const shot = await f.page.cmd('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(f.out, `step${i + 1}.png`), Buffer.from(shot.result.data, 'base64'));
    fs.writeFileSync(path.join(f.out, `step${i + 1}.css`), design?.css ?? '');
    const row = {
      step: i ? 'follow-up' : 'new theme', seconds: Math.round(done.seconds), cost: Math.round(costOf(t).usd * 10000) / 10000, requests: ai.length,
      tries: Math.max(0, ...[...lastSent.matchAll(/This was try (\d) of/g)].map((m) => Number(m[1]))),
      closeUps: (lastSent.match(/Close-ups of what this change styles[^"]{0,160}/g) ?? []).map((s) => s.slice(37)),
      unseen: (lastSent.match(/Not on screen now, so not shown: [^.]{0,120}/g) ?? []),
      noEffect: (lastSent.match(/New rules that changed nothing on the page: [^.]{0,200}/g) ?? []),
      newVersions: (await f.stored((all) => Object.entries(all).filter(([k]) => k.startsWith('convo:')).flatMap(([, c]) => c.messages).filter((m) => m.role === 'assistant' && m.snapshot && !m.discarded).length)) - versions,
      seeThroughSaved: !!design?.seeThroughSaved, seeThroughRule: /:where\(/.test(design?.css ?? ''), clearMarks: await f.page.run(`document.querySelectorAll('[data-ww-clear], [data-ww-verify]').length`),
      technical: TECHNICAL.test(reply), reply: reply.slice(0, 400),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
} catch (e) {
  console.log(JSON.stringify({ error: e.message }));
} finally {
  fs.writeFileSync(path.join(f.out, 'summary.json'), JSON.stringify(rows, null, 1));
  console.log('out:', path.resolve(f.out));
  await f.close();
}
