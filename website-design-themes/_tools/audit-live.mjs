// Measures each theme on its live site, theme off then on, in headless Chrome (THEME-LESSONS.md, "Speed" and "Layout"):
//   full      time for one restyle of the whole page (a value every element inherits changes): what the theme's rules
//             cost across the page, the clearest measure of a theme's weight
//   churn     time for 40 small page changes, each followed by a restyle (what the site's own updates cost)
//   idle      style recalculations over a few quiet seconds (animations that make Chrome restyle; headless shows few)
//   overflow  whether the page became wider than the window (the page shifts sideways)
//   bars      scrollbars that are drawn (a page-wide scrollbar-color can make a site's hidden ones show)
// Pinterest and Google Calendar need a signed-in profile: a copy of the review window's (.cache/review-profile) is used,
// so close the review tool's Chrome first. Everything else is looked at signed out.
//   node audit-live.mjs [id part...]      (default: the library) -> ../audit/live.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, signedInProfile, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { libraryIds, themeFolders } from './audit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const signedInSite = (site) => /pinterest|calendar/i.test(site);

const parts = process.argv.slice(2);
const folders = themeFolders();
const ids = parts.length ? [...folders.keys()].filter((id) => parts.some((p) => id.includes(p))) : libraryIds();

const PROBE = `(() => {
  const bars = [...document.querySelectorAll('body *')].filter((e) => {
    const s = getComputedStyle(e);
    const x = /scroll|auto/.test(s.overflowX) && e.offsetHeight - e.clientHeight > 2 && e.clientWidth > 0;
    const y = /scroll|auto/.test(s.overflowY) && e.offsetWidth - e.clientWidth > 2 && e.clientHeight > 0;
    return x || y;
  }).length;
  return { overflow: document.documentElement.scrollWidth > innerWidth + 1, bars };
})()`;

/** One restyle of the whole page, timed: a value every element inherits is changed, then style is read (median of 9). */
const FULL = `(() => {
  const deep = [...document.querySelectorAll('body *')].pop() || document.body;
  const times = [];
  for (let i = 0; i < 9; i++) {
    const t0 = performance.now();
    document.documentElement.style.setProperty('--ww-audit', String(i));
    getComputedStyle(deep).color; document.body.offsetHeight;
    times.push(performance.now() - t0);
  }
  document.documentElement.style.removeProperty('--ww-audit');
  times.sort((a, b) => a - b);
  return { ms: +times[4].toFixed(1), elements: document.getElementsByTagName('*').length };
})()`;

/** Small page changes, each followed by a restyle (40 of them). */
const CHURN = `(() => {
  const host = document.querySelector('[role="main"], main, #content, #page-manager, .rbx-body, body') || document.body;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) {
    const d = document.createElement('div'); d.textContent = 'x'; host.appendChild(d);
    getComputedStyle(document.body).color; document.body.offsetHeight;
    d.remove(); getComputedStyle(document.body).color;
  }
  return Math.round(performance.now() - t0);
})()`;

async function measure(page) {
  await page.send('Performance.enable');
  const read = async () => Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const a = await read();
  await sleep(3000);
  const b = await read();
  // (busy: all the page's main-thread work, painting included; a pulse inside a blurred bar showed there and not in style)
  const idle = { recalcs: b.RecalcStyleCount - a.RecalcStyleCount, ms: Math.round((b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000), busy: Math.round((b.TaskDuration - a.TaskDuration) * 1000) };
  const churn = Math.min(await page.eval(CHURN), await page.eval(CHURN));
  const full = await page.eval(FULL);
  return { idle, churn, full: full.ms, elements: full.elements, ...(await page.eval(PROBE)) };
}

const out = path.join(ROOT, 'audit/live.json');
const results = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
let signed = null, plain = null, profile = null;
try {
  for (const id of ids) {
    const meta = JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
    const needs = signedInSite(meta.site);
    if (needs && !signed) { profile = signedInProfile(); signed = await launch({ headless: true, profile, width: 1440, height: 900 }); }
    if (!needs && !plain) plain = await launch({ headless: true, width: 1440, height: 900 });
    const { page } = needs ? signed : plain;
    try {
      await page.scheme(meta.appearance === 'dark');
      await page.goto(meta.targetUrl, /calendar/i.test(meta.site) ? 14000 : 6000);
      await page.noCss().catch(() => {});
      const off = await measure(page);
      await page.css(asExtension(meta.css));
      await sleep(2500);
      const on = await measure(page);
      await page.noCss();
      const r = {
        site: meta.site, url: meta.targetUrl, off, on, at: new Date().toISOString(),
        fullRatio: +(on.full / Math.max(0.1, off.full)).toFixed(2), churnRatio: +(on.churn / Math.max(1, off.churn)).toFixed(2),
      };
      results[id] = r;
      console.log(`${id.padEnd(40)} full ${off.full} -> ${on.full}ms (x${r.fullRatio}, ${on.elements} el)  churn ${off.churn} -> ${on.churn}ms  idle ${off.idle.recalcs} -> ${on.idle.recalcs} restyles, busy ${off.idle.busy} -> ${on.idle.busy}ms per 3s  overflow ${off.overflow}->${on.overflow}  bars ${off.bars}->${on.bars}`);
    } catch (e) {
      results[id] = { site: meta.site, error: String(e.message ?? e).slice(0, 300) };
      console.log(`${id}: ERROR ${results[id].error}`);
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
  }
} finally {
  await signed?.close().catch(() => {});
  await plain?.close().catch(() => {});
  if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
