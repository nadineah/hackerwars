// The page check for something pinned to the window over a picture fitted to the window (content/overlap.ts
// pinnedOverFittedPicture), in the real extension with no AI. A design with a window-filling "cover" picture and one
// inserted element is put into storage twice: the element placed from the window's edges (as in Castle Tower Study,
// 2026-12-26, where a glow left its painted candle on resize), then placed by the picture's measure. The first must be
// reported to the designer, the second not.
//   node scripts/e2e/pinned.mjs
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://en.wikipedia.org/wiki/Candle';
const HOST = 'en.wikipedia.org';
const ID = 'e2e00000-0000-4000-8000-0000000p1nd';
const PIC = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024" viewBox="0 0 1536 1024"><rect width="1536" height="1024" fill="#e9dcc3"/><circle cx="1416" cy="450" r="30" fill="#f6b73c"/></svg>').toString('base64')}`;
const SCENE = `body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:url("${PIC}") 85% center/cover no-repeat}`;
const BY_WINDOW = `${SCENE}.ww-pin{position:fixed;right:18px;top:34%;width:96px;height:165px;pointer-events:none}`;
const BY_PICTURE = `${SCENE}.ww-pin{--s:max(100vw / 1536,100vh / 1024);position:fixed;left:calc((100vw - 1536 * var(--s)) * 0.85 + 0.922 * 1536 * var(--s));top:calc((100vh - 1024 * var(--s)) * 0.5 + 0.44 * 1024 * var(--s));width:calc(96 * var(--s));height:calc(165 * var(--s));translate:-50% -50%;pointer-events:none}`;

let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '').slice(0, 500)); return cond; };

const f = await start({ label: 'pinned' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  const put = (css) => f.panel.run(`(async () => {
    const key = 'site:${HOST}';
    const now = Date.now();
    const list = ((await chrome.storage.local.get(key))[key] || []).filter((d) => d.id !== ${JSON.stringify(ID)});
    if (${JSON.stringify(css)} !== null) list.push({ id: ${JSON.stringify(ID)}, host: '${HOST}', scope: 'site', name: 'Pinned check', prompt: 'e2e', css: ${JSON.stringify(css)}, ops: [{ op: 'insert', tag: 'div', className: 'ww-pin', target: 'body', position: 'beforeend' }], enabled: true, createdAt: now, updatedAt: now });
    await chrome.storage.local.set({ [key]: list });
    return true;
  })()`);
  const checks = () => f.panel.run(`chrome.tabs.query({ url: '*://${HOST}/*' }).then((t) => chrome.tabs.sendMessage(t[0].id, { type: 'ww:checks' })).then((r) => String(r)).catch((e) => 'failed: ' + e.message)`);
  const line = (text) => text.split('\n').find((l) => /Placed by the window/.test(l)) ?? '';

  await put(BY_WINDOW);
  await f.go(SITE, 3500);
  let said = await checks();
  ok('placed from the window\'s edges over a window-fitted picture: reported, with the element and the layer named', /div\.ww-pin over body::before/.test(line(said)), said.slice(-600));
  console.log('   ' + line(said).slice(0, 330));

  await put(BY_PICTURE);
  await f.go(SITE, 3500);
  said = await checks();
  ok('placed by the picture\'s measure: not reported', !line(said), line(said));

  await put(null);
  await sleep(500);
} catch (e) {
  fails++;
  console.log('error:', e.message);
} finally {
  await f.close();
  console.log(fails ? `${fails} failed` : 'all passed');
}
