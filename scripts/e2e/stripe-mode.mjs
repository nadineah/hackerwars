// Whether the live server's Stripe is its sandbox: a checkout page is asked for (nothing is paid or entered), and only
// the kind of its session is read ("cs_test_" or "cs_live_").   node scripts/e2e/stripe-mode.mjs
import { start, sleep } from './flows-lib.mjs';

const f = await start({ label: 'stripe-mode' });
try {
  await sleep(1500);
  const problem = await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:billing', what: 'subscribe' })`);
  await sleep(4000);
  const urls = await f.panel.run(`chrome.tabs.query({}).then((ts) => JSON.stringify(ts.map((t) => t.pendingUrl || t.url || '')))`).then(JSON.parse);
  const stripe = urls.find((u) => /^https:\/\/(checkout|billing)\.stripe\.com\//.test(u)) ?? '';
  console.log('asked for the plan’s checkout page:', problem ? `refused (${problem})` : 'opened');
  console.log('Stripe page:', stripe ? `${new URL(stripe).host}, session kind: ${/cs_test_/.test(stripe) ? 'TEST (sandbox)' : /cs_live_/.test(stripe) ? 'LIVE' : /test/.test(stripe) ? 'test' : 'unknown'}` : 'none opened');
} finally {
  await f.close();
}
