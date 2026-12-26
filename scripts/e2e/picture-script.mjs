// The illustrator may make a picture with a script of its own while Interactive Effects is ticked (owner, 2026-12-26),
// in the real extension with the real AI (dist-e2e, the signed-in test Chrome; some cents). Through Edit Mode's box:
//   - ticked: the illustrator is told a script is allowed; a picture of many similar shapes (a starry sky) is asked
//     for, and whatever it answers (a script, run in the sandbox, or the SVG itself) becomes a stored picture
//   - a single subject (a teapot): the same, to see which way it chooses
//   - unticked: it is not told about scripts
// The pictures are written to the run's folder as SVG and PNG, to be looked at.
//   node scripts/e2e/picture-script.mjs [--artist id] [--ask "one request of your own, instead of the three"]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { start, sleep, costOf } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const ARTIST = argv.includes('--artist') ? argv[argv.indexOf('--artist') + 1] : '';
const ASK = argv.includes('--ask') ? argv[argv.indexOf('--ask') + 1] : '';
const SITE = 'https://www.iana.org/help/example-domains';
const H1 = `document.querySelector('h1')`;
const say = (...a) => console.log(...a);
let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  say(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '')?.slice(0, 600));
  return cond;
};

const f = await start({ label: 'picture-script' });
const inEdit = () => f.panel.run(`!!document.querySelector('.ed-claude')`);
const openBox = () => f.panel.run(`(() => { if (document.querySelector('.ed-claude')) return true; const b = [...document.querySelectorAll('button')].find((x) => /Add or modify with AI/.test(x.textContent || '')); if (!b) return false; b.click(); return true; })()`);
async function enterEdit() {
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Edit Mode"]'); if (b) b.click(); return !!b; })()`);
  for (let i = 0; i < 30 && !(await f.panel.run(`!!document.querySelector('.ed-head')`)); i++) await sleep(500);
  await sleep(1500);
  for (let i = 0; i < 12 && !(await inEdit()); i++) {
    await openBox();
    await sleep(500);
  }
  return inEdit();
}
async function select(js) {
  const at = await f.page.run(`(() => { const el = ${js}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) }; })()`);
  if (!at) return null;
  await sleep(300);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  for (let i = 0; i < 16; i++) {
    const name = await f.panel.run(`document.querySelector('.ed-sel-name')?.textContent || ''`);
    if (name) return name;
    await sleep(300);
  }
  return '';
}
/** The stored drawings (SVG pictures), by their storage key. */
const drawings = () => f.stored(`(all) => Object.fromEntries(Object.entries(all).filter(([k, v]) => k.startsWith('art:') && typeof v?.data === 'string' && v.data.startsWith('data:image/svg')).map(([k, v]) => [k, v.data]))`);
const svgOf = (dataUrl) => (/;base64,/.test(dataUrl) ? Buffer.from(dataUrl.split(',')[1], 'base64').toString('utf8') : decodeURIComponent(dataUrl.slice(dataUrl.indexOf(',') + 1)));
const sharp = (() => { try { return createRequire(import.meta.url)(path.resolve('web/node_modules/sharp')); } catch { return null; } })();

/** A request to the box; says what the illustrator was told and how it answered, and keeps the new pictures. */
async function askBox(name, text) {
  const before = (await f.transcript()).length;
  const had = await drawings();
  await openBox();
  await sleep(300);
  await f.panel.run(`(() => { const ta = document.querySelector('.ed-claude textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  await f.panel.run(`(() => { const b = [...document.querySelectorAll('.ed-claude .composer button')].find((x) => /^Send$/.test(x.textContent.trim()) && !x.disabled); b?.click(); return !!b; })()`);
  const t0 = Date.now();
  await sleep(1500);
  for (let i = 0; i < 400 && (await f.panel.run(`!!document.querySelector('.ed-claude .bubble.thinking')`)); i++) await sleep(500);
  await sleep(900);
  const shown = await f.panel.run(`JSON.stringify({ reply: [...document.querySelectorAll('.ed-claude .bubble.assistant:not(.thinking)')].at(-1)?.innerText?.trim().slice(0, 400) || '', error: document.querySelector('.ed-claude .ed-reply')?.textContent?.trim() || '' })`).then(JSON.parse);
  const t = (await f.transcript()).slice(before);
  const drew = t.filter((c) => String(c.sent ?? '').includes('Draw this as an SVG illustration'));
  const told = drew.some((c) => String(c.sent ?? '').includes('JavaScript is allowed for this picture'));
  const scripted = drew.filter((c) => String(c.got ?? '').includes('picture_script')).length;
  const now = await drawings();
  const fresh = Object.entries(now).filter(([k]) => !(k in had));
  let i = 0;
  for (const [, data] of fresh) {
    const svg = svgOf(data);
    const file = path.join(f.out, `${name}${i ? `-${i}` : ''}`);
    fs.writeFileSync(`${file}.svg`, svg);
    if (sharp) await sharp(Buffer.from(svg), { density: 96 }).resize({ width: 900, withoutEnlargement: false }).flatten({ background: '#1b2238' }).png().toFile(`${file}.png`).catch((e) => say('   (no PNG:', e.message.slice(0, 80), ')'));
    i++;
  }
  const cost = costOf(t);
  say(`   ${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s, ${t.length} requests (${drew.length} to the illustrator, ${scripted} answered with a script), $${cost.usd.toFixed(4)}; new pictures: ${fresh.length}${fresh.length ? ` (${fresh.map(([, d]) => `${Math.round(svgOf(d).length / 1000)}k chars, ${(svgOf(d).match(/<(circle|path|rect|ellipse|polygon|use|line)\b/g) ?? []).length} shapes`).join('; ')})` : ''}`);
  say(`      reply: ${shown.reply.replace(/\s+/g, ' ').slice(0, 260)}${shown.error ? ` | ERROR: ${shown.error}` : ''}`);
  await f.shot(f.page, `${name}-page`);
  return { shown, drew: drew.length, told, scripted, fresh: fresh.length };
}

try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  ok('Edit Mode opens with its AI box', await enterEdit());
  if (ARTIST) await f.panel.run(`(() => { const b = document.querySelectorAll('.ed-model-row select')[1]; if (!b) return; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(b, ${JSON.stringify(ARTIST)}); b.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  say('   illustrator:', await f.panel.run(`document.querySelectorAll('.ed-model-row select')[1]?.value`));
  say('   selected:', await select(H1));

  if (ASK) {
    const own = await askBox('ask', ASK);
    ok('the request made a picture', own.drew >= 1 && own.fresh >= 1 && !own.shown.error, own);
    throw Object.assign(new Error('done'), { done: true });
  }
  const sky = await askBox('sky', 'Add a wide drawing above this heading: a night sky full of stars of different sizes, with a crescent moon.');
  ok('ticked: the illustrator is told a script is allowed, and a picture is made and kept', sky.drew >= 1 && sky.told && sky.fresh >= 1 && !sky.shown.error, sky);
  const pot = await askBox('teapot', 'Add a small drawing of a teapot after this heading’s words.');
  ok('a single subject: a picture is made and kept too', pot.drew >= 1 && pot.fresh >= 1 && !pot.shown.error, pot);

  await f.panel.run(`(() => { const box = [...document.querySelectorAll('.ed-claude .ed-checks label')].find((l) => /Interactive Effects/.test(l.textContent))?.querySelector('input'); if (box?.checked) box.click(); return !!box; })()`);
  await sleep(400);
  const plain = await askBox('unticked', 'Add a wide drawing under this heading: a meadow with many small flowers.');
  ok('unticked: the illustrator is not told about scripts, and still draws', plain.drew >= 1 && !plain.told && plain.scripted === 0 && plain.fresh >= 1, plain);
} catch (e) {
  if (!e?.done) fails++;
  if (!e?.done) say('error:', String(e?.message ?? e).slice(0, 500));
} finally {
  const cost = costOf(await f.transcript());
  say(`\nAI cost of this run: $${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} picture-script ${cost.usd.toFixed(4)}\n`);
  say('written:', path.resolve(f.out));
  await f.close();
}
say(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
