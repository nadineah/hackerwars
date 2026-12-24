// A new theme at each intensity on one page, with the default models (as Simplified mode uses them), in the test
// profile: for looking at what each level makes after a change to the AI's instructions. Optionally one follow-up in
// the same chat. Spends AI money through the test admin account; stops at --cap dollars (counted over every run that
// shares the same --spend file).
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/levels.mjs --site https://www.youtube.com/ [--levels 1,2,3,4] [--say "request"] [--follow "follow-up"]
//        [--paint off] [--label name] [--cap 3] [--spend bench-out/flows/levels-spend.json]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const SITE = one('site', 'https://www.youtube.com/');
const HOST = new URL(SITE).hostname;
const LEVELS = one('levels', '1,2,3,4').split(',').map(Number);
const SAY = one('say', 'A cozy autumn cabin: warm wood, amber light, soft plaid.');
const FOLLOW = one('follow', '');
const PAINT = one('paint', 'on') !== 'off';
const LABEL = one('label', 'levels');
const CAP = Number(one('cap', '3'));
const SPEND = one('spend', path.join('bench-out', 'flows', 'levels-spend.json'));
const NAMES = ['', 'Subtle', 'Themed', 'Bold', 'Ultra'];

const spent = () => (fs.existsSync(SPEND) ? JSON.parse(fs.readFileSync(SPEND, 'utf8')).usd : 0);
const spend = (usd, what) => {
  const now = fs.existsSync(SPEND) ? JSON.parse(fs.readFileSync(SPEND, 'utf8')) : { usd: 0, runs: [] };
  now.usd = Math.round((now.usd + usd) * 10000) / 10000;
  now.runs.push({ what, usd });
  fs.writeFileSync(SPEND, JSON.stringify(now, null, 1));
};

/** What one turn's requests show: its cost, how much was read from the provider's cache, and which tools were called. */
function turnFacts(t) {
  const ai = t.filter((c) => /\/ai\/(gemini|messages|openai)/.test(c.url));
  const text = (c) => String(c.got ?? '');
  const last = (s, re) => { const all = [...s.matchAll(re)]; return all.length ? Number(all.at(-1)[1]) : 0; };
  const tools = {};
  let prompt = 0;
  let cached = 0;
  for (const c of ai) {
    prompt += last(text(c), /"promptTokenCount":\s*(\d+)/g) + last(text(c), /"input_tokens":\s*(\d+)/g);
    cached += last(text(c), /"cachedContentTokenCount":\s*(\d+)/g) + last(text(c), /"cache_read_input_tokens":\s*(\d+)/g);
    for (const m of text(c).matchAll(/"functionCall"\s*:\s*\{\s*"name"\s*:\s*"([a-z_]+)"/g)) tools[m[1]] = (tools[m[1]] ?? 0) + 1;
  }
  // (a request with an answer and no price here: counted at 5 cents, and named, so the cap is never passed unseen. A
  // painting whose answer gives no token counts is still billed by the server, by its size and quality: counted here
  // at more than the server charges, 6 cents, or 50 for a high-quality one; Codex review)
  const priced = costOf(t);
  const unpriced = priced.rows.filter((r) => r.usd === 0 && r.output > 0).map((r) => r.model);
  const blind = t.filter((c) => /\/ai\/image/.test(c.url) && c.status === 200 && !/"output_tokens":\s*[1-9]/.test(String(c.got ?? '')));
  const blindCost = blind.reduce((sum, c) => sum + (/"quality":\s*"high"/.test(String(c.sent ?? '')) ? 0.5 : 0.06), 0);
  return { cost: Math.round((priced.usd + unpriced.length * 0.05 + blindCost) * 10000) / 10000, ...(unpriced.length || blind.length ? { unpriced: [...unpriced, ...blind.map(() => 'a painting without token counts')] } : {}), requests: ai.length, painted: t.filter((c) => /\/ai\/image/.test(c.url)).length, promptTokens: prompt, cachedTokens: cached, tools };
}

const rows = [];
for (const level of LEVELS) {
  if (spent() >= CAP) {
    console.log(JSON.stringify({ level, skipped: `the cap of $${CAP} is reached ($${spent()} spent)` }));
    continue;
  }
  const f = await start({ label: `${LABEL}-L${level}` });
  try {
    await f.panel.run(`localStorage.setItem('ww.levelSince', '2'); localStorage.setItem('ww.level', '${level}'); localStorage.setItem('ww.paintSince', '2'); localStorage.setItem('ww.paint', '${PAINT ? '1' : '0'}')`);
    await f.go(SITE, 7000);
    await f.reopenPanel();
    await sleep(1500);
    for (const [i, say] of [SAY, ...(FOLLOW ? [FOLLOW] : [])].entries()) {
      if (i && spent() >= CAP) {
        console.log(JSON.stringify({ level, skipped: `the follow-up: the cap of $${CAP} is reached ($${spent()} spent)` }));
        break;
      }
      const before = (await f.transcript()).length;
      if (!(await f.type(say))) throw new Error('the request could not be sent');
      const done = await f.waitDone(level >= 4 ? 900_000 : 480_000);
      await sleep(4000);
      const t = (await f.transcript()).slice(before);
      const facts = turnFacts(t);
      spend(facts.cost, `${LABEL} ${HOST} ${NAMES[level]}${i ? ' follow-up' : ''}`);
      const design = await f.stored(`(all) => Object.entries(all).filter(([k]) => k.startsWith('site:') || k.startsWith('page:')).flatMap(([, v]) => v).at(-1) ?? null`);
      const chat = await f.chat();
      const step = i ? 'follow' : 'new';
      const css = design?.css ?? '';
      fs.writeFileSync(path.join(f.out, `${step}.css`), css);
      await f.page.run('window.scrollTo(0, 0)').catch(() => undefined);
      await sleep(600);
      await f.shot(f.page, `${step}-top`);
      await f.page.run('window.scrollTo(0, 800)').catch(() => undefined);
      await sleep(1800);
      await f.shot(f.page, `${step}-scrolled`);
      await f.page.run('window.scrollTo(0, 0)').catch(() => undefined);
      await f.shot(f.panel, `${step}-panel`);
      const row = {
        site: HOST, level: NAMES[level], step: i ? 'follow-up' : 'new theme', seconds: Math.round(done.seconds), ...facts,
        name: design?.name, cssChars: css.length, pictures: new Set(`${css}\n${JSON.stringify(design?.ops ?? [])}`.match(/ww-asset-art:[0-9a-f]+/g) ?? []).size,
        animations: (css.match(/@keyframes/g) ?? []).length, fixedLayer: /position:\s*fixed/.test(css), ops: (design?.ops ?? []).length,
        gaveUp: done.stages.includes('(gave up waiting)'), error: chat.error ?? null,
        reply: (chat.bubbles.at(-1) ?? '').replace(/^AI: /, '').slice(0, 300), out: f.out,
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } catch (e) {
    console.log(JSON.stringify({ site: HOST, level: NAMES[level], error: e.message }));
    rows.push({ site: HOST, level: NAMES[level], error: e.message });
  } finally {
    await f.close();
  }
}
const sum = path.join('bench-out', 'flows', `${LABEL}-summary.json`);
fs.writeFileSync(sum, JSON.stringify(rows, null, 1));
console.log(`summary: ${path.resolve(sum)}; spent so far: $${spent()} of $${CAP}`);
