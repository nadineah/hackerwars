// A real Ultra design in the real extension (dist-e2e, the signed-in test Chrome). THIS SPENDS CREDITS: one request to
// the AI at Ultra, from Advanced mode, with the product's own default models. It says what was made, how long it took,
// how many pictures were drawn and painted, how often the design was saved, and the credits the panel shows.
// Also checked on the way (no AI): Simplified has no Ultra button, Advanced has.
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/ultra-run.mjs [--site URL] [--prompt "…"] [--artwork off] [--designer id] [--artist id]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const SITE = arg('site', 'https://www.youtube.com/');
const PROMPT = arg('prompt', 'A cozy enchanted forest at night: deep greens and purples, fireflies, soft moonlight.');
const ARTWORK = arg('artwork', 'on') !== 'off';
const DESIGNER = arg('designer', 'gemini-helium');
const ARTIST = arg('artist', 'gpt-6.2-sol');

let failed = 0;
const ok = (name, pass, detail) => {
  if (!pass) failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass || detail === undefined ? '' : `\n     ${JSON.stringify(detail).slice(0, 900)}`}`);
};

const f = await start({ label: 'ultra-run', designer: DESIGNER, artist: ARTIST });
const { panel } = f;
const levels = () => panel.run(`JSON.stringify([...document.querySelectorAll('.level-row button')].map((b) => ({ name: b.textContent.trim(), on: b.classList.contains('on') })))`).then(JSON.parse);
try {
  await f.go(SITE, 7000);
  await f.reopenPanel();
  await sleep(2000);
  if (!(await panel.run(`!!document.querySelector('.level-row')`))) await f.press('/^\\+?\\s*new theme$/i');
  await sleep(1000);
  const advancedNow = () => panel.run(`!!document.querySelector('.perms-btn')`);
  if (await advancedNow()) {
    await panel.run(`document.querySelector('.mode-switch').click()`);
    await sleep(600);
  }
  const simple = await levels();
  ok('Simplified mode: Subtle, Themed and Bold, no Ultra', simple.map((l) => l.name.replace(/ \(.*$/, '')).join('|') === 'Subtle|Themed|Bold', simple);
  await panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(700);
  const advanced = await levels();
  ok('Advanced mode: Ultra is there, beside the other three', (await advancedNow()) && advanced.map((l) => l.name.replace(/ \(.*$/, '')).join('|') === 'Subtle|Themed|Bold|Ultra', advanced);

  // Allow Artwork, as asked
  await panel.run(`document.querySelector('.perms-btn').click()`);
  await sleep(300);
  const box = `[...document.querySelectorAll('.perms-menu .art-check')].find((l) => /^Allow Artwork/.test(l.textContent.trim())).querySelector('input')`;
  if ((await panel.run(`${box}.checked`)) !== ARTWORK) await panel.run(`${box}.click()`);
  await sleep(300);
  await panel.run(`document.querySelector('.perms-btn').click()`);
  await sleep(300);

  await panel.run(`[...document.querySelectorAll('.level-row button')].find((b) => /^Ultra/.test(b.textContent.trim())).click()`);
  await sleep(700);
  const chosen = await levels();
  const warn = await panel.run(`document.querySelector('.intensity-warn')?.textContent.trim() ?? ''`);
  ok('Ultra chosen, with its word about the cost', chosen.find((l) => l.on)?.name.startsWith('Ultra') && !!warn, { chosen, warn });
  await f.shot(panel, '1-ultra-chosen');
  await f.shot(f.page, '0-page-before');

  const used0 = (await f.transcript()).length;
  ok('the request was sent', await f.type(PROMPT));
  const waited = await f.waitDone(900_000);
  await sleep(3500);
  // a script the AI wrote is asked about when the turn has ended: agreed to, as a person who wants the theme would
  const asked = await panel.run(`(() => { const d = document.querySelector('.js-dialog'); return d ? d.innerText.replace(/\\s+/g, ' ').slice(0, 400) : ''; })()`).catch(() => '');
  if (asked) {
    await f.shot(panel, '2-script-asked');
    await panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => /Save and Enable/.test(x.textContent.trim())); if (b) b.click(); return !!b; })()`);
    await sleep(3500);
  }
  const done = await f.chat();
  await f.shot(panel, '3-panel-done');
  await f.shot(f.page, '4-page-top');
  await f.page.run('window.scrollBy(0, Math.round(innerHeight * 0.9))').catch(() => undefined);
  await sleep(1800);
  await f.shot(f.page, '5-page-scrolled');
  await f.page.run('window.scrollTo(0, 0)').catch(() => undefined);

  const calls = (await f.transcript()).slice(used0);
  const cost = costOf(calls);
  const model = (c) => {
    try {
      return JSON.parse(c.sent ?? '{}').model ?? '';
    } catch {
      return '';
    }
  };
  const painted = calls.filter((c) => /\/ai\/image/.test(c.url));
  const others = calls.filter((c) => !/\/ai\/image/.test(c.url));
  // (a drawing is a request to the illustrator: it has no tools of the designer's and asks for an SVG)
  const drawn = others.filter((c) => /<svg|SVG/.test(String(c.sent ?? '').slice(0, 6000)) && !/submit_design/.test(String(c.sent ?? '')));
  const designer = others.filter((c) => !drawn.includes(c));
  const saves = designer.reduce((n, c) => n + (String(c.got ?? '').match(/submit_design/g) ?? []).length, 0);
  const lastReply = await panel.run(`[...document.querySelectorAll('.bubble.assistant')].at(-1)?.textContent.trim() ?? ''`);
  const credits = /([0-9]+(?:[.][0-9]+)?) credits?/.exec(lastReply)?.[1] ?? null;
  const design = await f.stored(`(all) => Object.entries(all).filter(([k]) => k.startsWith('site:')).flatMap(([, v]) => (Array.isArray(v) ? v : [])).filter((d) => d.host === ${JSON.stringify(new URL(SITE).hostname)}).map((d) => ({ name: d.name, level: d.level, css: (d.css || '').length, ops: (d.ops || []).length, script: !!d.script, animations: ((d.css || '').match(/@keyframes/g) || []).length, pictures: new Set((d.css || '').match(/ww-(?:pic|picture|art):[a-z0-9-]+/gi) || []).size }))`);
  ok('the theme was made (no error), at Ultra', !done.error && design.some((d) => d.css > 0 && d.level === 4), { error: done.error, design });
  // (with Allow Artwork off the background scene is a drawing too: it is beside the four, not one of them)
  ok(`at most four pictures were drawn besides the background scene (the number an Ultra design is given)`, drawn.length <= (ARTWORK ? 4 : 5), drawn.length);
  ok('the design was saved at most three times', saves <= 3, saves);
  const made = { site: SITE, prompt: PROMPT, artwork: ARTWORK, designer: DESIGNER, artist: ARTIST, seconds: Math.round(waited.seconds), stages: waited.stages, creditsShown: credits, requests: calls.length, designerRequests: designer.length, drawn: drawn.length, painted: painted.length, saves, usdWithoutPictures: Math.round(cost.usd * 10000) / 10000, models: [...new Set(calls.map(model).filter(Boolean))], statuses: [...new Set(calls.map((c) => c.status))], design, reply: lastReply.slice(0, 900), scriptAsked: asked };
  fs.writeFileSync(path.join(f.out, 'made.json'), JSON.stringify(made, null, 1));
  console.log(JSON.stringify(made, null, 1));
  console.log(`${failed ? `${failed} FAILED` : 'all passed'}; screenshots: ${path.resolve(f.out)}`);
} finally {
  await f.close();
}
process.exit(failed ? 1 : 0);
