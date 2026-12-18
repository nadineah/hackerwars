// What the design model is told about a page (the page context the content script builds), with no model and no cost.
// Run:  node scripts/e2e/context.mjs <address> [<address> ...]     (build first, as for live.mjs)
// Prints each page's context, and saves it to bench-out/context/<host>.txt.
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './harness.mjs';

const urls = process.argv.slice(2).filter((a) => /^https?:\/\//.test(a));
if (!urls.length) {
  console.log('Usage: node scripts/e2e/context.mjs <address> [<address> ...]');
  process.exit(2);
}
const OUT = path.join('bench-out', 'context');
fs.mkdirSync(OUT, { recursive: true });
const { page, panel, tabId, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: Number(process.env.LIVE_PORT) || 9352 });
try {
  for (const url of urls) {
    await page.cmd('Page.navigate', { url });
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      if ((await page.run('document.readyState').catch(() => '')) === 'complete') break;
    }
    await sleep(4000);
    const got = await panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:extract' }).then((r) => JSON.stringify(r), (e) => JSON.stringify({ error: String(e) }))`);
    const ctx = JSON.parse(got);
    const text = ctx.context ?? `(no context: ${ctx.error})`;
    const file = path.join(OUT, `${new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_')}.txt`);
    fs.writeFileSync(file, text);
    console.log(`\n===== ${url}  (${text.length} characters, about ${Math.round(text.length / 4)} tokens; saved ${file})`);
    if (!process.argv.includes('--quiet')) console.log(text);
  }
} finally {
  await done();
}
