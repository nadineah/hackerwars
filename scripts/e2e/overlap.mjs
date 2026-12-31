// The page's check for a design's pictures lying over the page's words (src/content/overlap.ts), in a real browser on
// a real page, with no model and no cost. Three designs on a Wikipedia article: a floating picture over the article's
// text and a ::after over the title (both must be reported, with where there is room), one small picture in a corner
// that is measured empty first (must not be reported), and a picture behind the whole page (a backdrop: not this
// check's business). Also says how long the page's checks take with and without such pictures.
// Run:  node scripts/e2e/overlap.mjs      (build first, as for live.mjs)
import { launch, sleep } from './harness.mjs';

const URL_ = 'https://en.wikipedia.org/wiki/Cat';
const HOST = 'en.wikipedia.org';
const PIC = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Ccircle cx='5' cy='5' r='4' fill='%23c66'/%3E%3C/svg%3E")`;
const design = (css, ops = []) => ({ id: 'overlap-1', host: HOST, scope: 'site', name: 'overlap', prompt: '', css, ops, enabled: true, level: 2, aiTouched: true, createdAt: Date.now(), updatedAt: Date.now() });
const insert = [{ op: 'insert', tag: 'div', target: 'body', position: 'beforeend', className: 'ww-t-pic' }];

const { page, panel, tabId, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: 9354 });
let fails = 0;
const ok = (name, cond, extra) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', String(extra).slice(0, 700));
  }
};
const checks = async () => {
  const got = await panel.run(`(async () => { const t = performance.now(); const text = await chrome.tabs.sendMessage(${tabId}, { type: 'ww:checks' }); return JSON.stringify({ text, ms: Math.round(performance.now() - t) }); })()`);
  return JSON.parse(got);
};
const set = async (d) => {
  await panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${HOST}`)}: [${JSON.stringify(d)}] })`);
  await sleep(1500);
};
try {
  await page.cmd('Page.navigate', { url: URL_ });
  await sleep(7000);

  await set(design('body{outline:0}'));
  const plain = await checks();
  ok('a design with no pictures: nothing is said about pictures', !/Picture over/.test(plain.text), plain.text);

  // over the article's words, and over its title
  await set(design(`.ww-t-pic{position:fixed;left:340px;top:330px;width:220px;height:170px;background-image:${PIC};background-size:cover;pointer-events:none;z-index:9}\n#firstHeading{position:relative}\n#firstHeading::after{content:"";position:absolute;left:0;top:0;width:90px;height:36px;background-image:${PIC};pointer-events:none}`, insert));
  const over = await checks();
  const lines = over.text.split('\n').filter((l) => /^Picture over/.test(l));
  ok('a floating picture over the article is reported, with the words under it', lines.some((l) => /ww-t-pic/.test(l) && /it lies over "/.test(l)), over.text);
  ok('...and says where the window is empty, or that no corner is', lines.some((l) => /ww-t-pic/.test(l) && /(The window is empty now at: |No corner of the window is empty)/.test(l)), lines.join(' | '));
  ok('a ::after lying over the title is reported by its rule', lines.some((l) => /#firstHeading::after/.test(l)), lines.join(' | '));

  // in a corner that is measured empty first
  const corner = JSON.parse(await page.run(`(() => { const free = (x, y) => { const at = document.caretRangeFromPoint(x, y); return !(at && at.startContainer.nodeType === 3 && at.startContainer.textContent.trim()) && !document.elementFromPoint(x, y)?.closest('svg,img'); }; for (const [name, x, y] of [['bottom-right', innerWidth - 70, innerHeight - 60], ['bottom-left', 70, innerHeight - 60]]) { let clear = true; for (let dx = -40; dx <= 40 && clear; dx += 10) for (let dy = -30; dy <= 30 && clear; dy += 10) clear = free(x + dx, y + dy); if (clear) return JSON.stringify({ name }); } return JSON.stringify({ name: '' }); })()`));
  if (corner.name) {
    await set(design(`.ww-t-pic{position:fixed;${corner.name === 'bottom-right' ? 'right:20px' : 'left:20px'};bottom:20px;width:90px;height:70px;background-image:${PIC};background-size:cover;pointer-events:none;z-index:9}`, insert));
    const clear = await checks();
    ok(`a small picture in the empty ${corner.name} corner is not reported`, !/Picture over/.test(clear.text), clear.text);
  } else console.log('skip a picture in an empty corner (this window has none)');

  // a backdrop behind the whole page is not a picture over words
  await set(design(`body::before{content:"";position:fixed;inset:0;background-image:${PIC};background-size:cover;z-index:-1;pointer-events:none}`));
  const back = await checks();
  ok('a picture behind the whole page is not reported here', !/Picture over/.test(back.text), back.text);

  // a small picture hung on the corner of a part (a bow on a button): reported when its hanging part is cut off,
  // with how to let it show, or where it cannot be let out (a part that scrolls) to put it inside; not when it shows
  const BOW = `content:"";position:absolute;top:-10px;right:-12px;width:26px;height:18px;background-image:${PIC};background-size:contain;background-repeat:no-repeat;pointer-events:none`;
  const cutLines = async (css) => {
    await set(design(css));
    return (await checks()).text.split('\n').filter((l) => /^Decoration cut off/.test(l));
  };
  const clipped = await cutLines(`#firstHeading{position:relative;overflow:hidden !important}\n#firstHeading::after{${BOW}}`);
  ok('a bow hung on a corner that the part itself cuts off is reported, with how to let it show', clipped.length === 1 && /#firstHeading::after/.test(clipped[0]) && /is cut off by the part itself\. Let it show: overflow: visible !important on h1#firstHeading/.test(clipped[0]) && /put the picture inside the part instead/.test(clipped[0]), clipped.join(' | '));
  const scrolling = await cutLines(`#firstHeading{position:relative;overflow:auto !important}\n#firstHeading::after{${BOW}}`);
  ok('...and where what cuts it off scrolls, it is told to put the picture inside', scrolling.length === 1 && /which scrolls and cannot let it out\. Here, put the picture inside the part instead/.test(scrolling[0]), scrolling.join(' | '));
  const shown = await cutLines(`#firstHeading{position:relative;overflow:visible !important;z-index:5}\n#firstHeading::after{${BOW}}`);
  ok('a bow hung on a corner that shows is not reported', shown.length === 0, shown.join(' | '));
  const inside = await cutLines(`#firstHeading{position:relative;overflow:hidden !important}\n#firstHeading::after{${BOW};top:4px;right:4px}`);
  ok('a picture inside the part is not reported', inside.length === 0, inside.join(' | '));

  // words straight on a busy picture (bareText.ts): a scene behind the page whose boxes were made see-through
  const BUSY = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23061a2e'/%3E%3Ccircle cx='20' cy='25' r='16' fill='%23ffd166'/%3E%3Ccircle cx='70' cy='60' r='24' fill='%2338bdf8'/%3E%3Crect x='5' y='70' width='40' height='22' fill='%23f472b6'/%3E%3C/svg%3E")`;
  const QUIET = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='1.5' fill='%23f1e9ee'/%3E%3C/svg%3E")`;
  const seeThrough = '*:not(html):not(body){background-color:transparent !important;background-image:none !important}';
  await set(design(`${seeThrough}\nbody{background-color:#061a2e !important;background-image:${BUSY} !important;background-size:cover !important;color:#eef !important}`));
  const busy = await checks();
  ok('words straight on a busy picture are reported, with the parts they are in', /Words straight on a busy picture/.test(busy.text) && /texts in the window, most in /.test(busy.text), busy.text);
  await set(design(`${seeThrough}\nbody{background-color:#fff8fb !important;background-image:${QUIET} !important;background-size:20px 20px !important}`));
  const quiet = await checks();
  ok('words on a quiet texture are not', !/Words straight on a busy picture/.test(quiet.text), quiet.text);
  await set(design(`body{background-color:#061a2e !important;background-image:${BUSY} !important;background-size:cover !important}`));
  const backed = await checks();
  ok('words on their own solid boxes over a busy picture are not', !/Words straight on a busy picture/.test(backed.text), backed.text);
  console.log(`with a busy picture behind bare text the checks took ${busy.ms} ms`);

  console.log(`\nthe page's checks took ${plain.ms} ms with no pictures, ${over.ms} ms with two reported (each with the corners measured), ${back.ms} ms with a backdrop`);
} finally {
  await done(fails ? 1 : 0);
}
