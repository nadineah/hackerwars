// The owner's case of 2026-12-26: in "Castle Tower Study" (Google Docs) a glow laid over the painted candle left the
// candle when the window changed shape. One real request asks the AI to fix it; then the page is pictured at several
// window sizes, before and after, to see whether the glow keeps to the flame. Spends a few cents of AI money.
//   node scripts/e2e/js-resize.mjs [--spend bench-out/flows/js-1226-spend.json]
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const SPEND = argv.includes('--spend') ? argv[argv.indexOf('--spend') + 1] : 'bench-out/flows/js-1226-spend.json';
const SITE = fs.readFileSync('bench-out/flows/doc.txt', 'utf8').trim();
const SAY = 'the glow moves away from the candle when I resize the window. keep it on the candle flame at every window size';
const SIZES = [[1440, 900], [1050, 900], [1800, 760]];
const f = await start({ designer: 'gemini-helium', artist: 'gpt-6.2-sol', label: 'js-resize' });
const res = {};
const shots = async (tag) => {
  for (const [w, h] of SIZES) {
    await f.page.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await sleep(1400);
    const got = await f.page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    if (got.result?.data) fs.writeFileSync(path.join(f.out, `${tag}-${w}x${h}.jpg`), Buffer.from(got.result.data, 'base64'));
  }
  await f.page.cmd('Emulation.clearDeviceMetricsOverride');
  await sleep(600);
};
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  await f.loadState('bench-out/flows/castle-state.json');
  await f.go(SITE, 6500);
  await f.reopenPanel();
  await sleep(1200);
  const checks = () => f.panel.run(`chrome.tabs.query({ url: '*://docs.google.com/*' }).then((t) => chrome.tabs.sendMessage(t[0].id, { type: 'ww:checks' })).then((r) => String(r).split('\\n').filter((l) => /Placed by the window/.test(l)).join(' | ').slice(0, 300)).catch((e) => 'failed: ' + e.message)`);
  res.checkBefore = await checks();
  await shots('before');
  const before = (await f.transcript()).length;
  if (!(await f.type(SAY))) throw new Error('the request could not be sent');
  const w = await f.waitDone(420_000);
  await sleep(1500);
  const t = (await f.transcript()).slice(before);
  res.turn = { seconds: Math.round(w.seconds), usd: Math.round(costOf(t).usd * 10000) / 10000, requests: t.length };
  res.reply = (await f.chat()).bubbles?.filter((b) => b.startsWith('AI: ')).at(-1)?.slice(4, 500);
  const css = await f.stored(`(all) => ((all['site:docs.google.com'] || []).find((x) => x.enabled) || {}).css || ''`);
  res.candleRules = css.split('}').filter((r) => /\.ww-desk-candle\s*\{/.test(r) && /left|top|right/.test(r)).map((r) => r.replace(/\s+/g, ' ').trim().slice(0, 420)).slice(-2);
  res.script = await f.stored(`(all) => !!((all['site:docs.google.com'] || []).find((x) => x.enabled) || {}).script`);
  res.checkAfter = await checks();
  await shots('after');
} catch (e) {
  res.error = e.message;
} finally {
  let s = { usd: 0, runs: [] };
  try { s = JSON.parse(fs.readFileSync(SPEND, 'utf8')); } catch { /* first */ }
  s.usd = Math.round((s.usd + (res.turn?.usd ?? 0)) * 10000) / 10000;
  s.runs.push({ label: 'js-resize', usd: res.turn?.usd ?? 0 });
  fs.writeFileSync(SPEND, JSON.stringify(s, null, 1));
  console.log(JSON.stringify(res, null, 1));
  console.log(`out: ${f.out}; spent so far: $${s.usd}`);
  await f.close();
}
