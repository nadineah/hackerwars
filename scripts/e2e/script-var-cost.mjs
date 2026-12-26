// What does it cost a page when a script changes a CSS variable on every scroll frame, set on the whole page (html)
// or on the one element that uses it? Real extension, no AI: the same hand-written script twice, on a long Wikipedia
// page, while the page is scrolled for six seconds. Measured by the browser's own counters.
//   node scripts/e2e/script-var-cost.mjs
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://en.wikipedia.org/wiki/Moon';
const HOST = 'en.wikipedia.org';
const ID = 'e2e00000-0000-4000-8000-0000000c0575';
const CSS = '.ww-e2e-moon{position:fixed;right:40px;top:calc(120px - var(--ww-scroll,0) * 80px);width:60px;height:60px;border-radius:50%;background:#f4ecc8;opacity:calc(0.5 + var(--ww-scroll,0) * 0.5);pointer-events:none;z-index:5}';
const code = (onRoot) => `
const moon = document.createElement('div');
moon.className = 'ww-e2e-moon';
document.body.append(moon);
const target = ${onRoot ? 'document.documentElement' : 'moon'};
let ticking = false;
const update = () => { ticking = false; const max = Math.max(1, document.documentElement.scrollHeight - innerHeight); target.style.setProperty('--ww-scroll', Math.min(1, scrollY / max).toFixed(4)); };
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true, signal: whimsy.signal });
whimsy.onStop(() => { moon.remove(); document.documentElement.style.removeProperty('--ww-scroll'); });
`.trim();

const f = await start({ label: 'script-var-cost' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set')`);
  await sleep(600);
  const put = (script) => f.panel.run(`(async () => {
    const key = 'site:${HOST}';
    const now = Date.now();
    const list = ((await chrome.storage.local.get(key))[key] || []).filter((d) => d.id !== ${JSON.stringify(ID)}).map((d) => ({ ...d, enabled: false }));
    const script = ${JSON.stringify(script)};
    if (script) { const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script.code)); script.approved = [[...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')]; }
    list.push({ id: ${JSON.stringify(ID)}, host: '${HOST}', scope: 'site', name: 'Variable cost', prompt: 'e2e', css: ${JSON.stringify(CSS)}, ops: [], enabled: true, createdAt: now, updatedAt: now, ...(script ? { script } : {}) });
    await chrome.storage.local.set({ [key]: list });
    return true;
  })()`);
  const measure = async () => {
    await f.go(SITE, 4000);
    await f.page.cmd('Performance.enable');
    const read = async () => Object.fromEntries((await f.page.cmd('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
    await f.page.run(`(() => { window.__long = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long += e.duration; }).observe({ type: 'longtask' }); })()`);
    const a = await read();
    const t0 = Date.now();
    for (let n = 0; Date.now() - t0 < 6000; n++) { await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 400, deltaX: 0, deltaY: n % 60 < 30 ? 160 : -160 }); await sleep(30); }
    const b = await read();
    const secs = (Date.now() - t0) / 1000;
    return { styleMsPerSec: Math.round(((b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000) / secs), layoutMsPerSec: Math.round(((b.LayoutDuration - a.LayoutDuration) * 1000) / secs), taskMsPerSec: Math.round(((b.TaskDuration - a.TaskDuration) * 1000) / secs), restyles: b.RecalcStyleCount - a.RecalcStyleCount, longTaskMs: Math.round(await f.page.run('window.__long')), nodes: b.Nodes };
  };
  await put(null);
  console.log('no script (the moon is not there):', JSON.stringify(await measure()));
  await put({ code: code(true), about: 'on the whole page' });
  console.log('variable set on the whole page:  ', JSON.stringify(await measure()));
  await put({ code: code(false), about: 'on its own element' });
  console.log('variable set on its own element: ', JSON.stringify(await measure()));
  await f.panel.run(`chrome.storage.local.get('site:${HOST}').then((r) => chrome.storage.local.set({ 'site:${HOST}': (r['site:${HOST}'] || []).filter((d) => d.id !== ${JSON.stringify(ID)}) })).then(() => true)`);
} catch (e) {
  console.log('error:', e.message);
} finally {
  await f.close();
}
