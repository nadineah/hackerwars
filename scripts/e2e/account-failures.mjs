// The account and payments when things go wrong, in the real extension (dist-e2e, signed in as the tester) and on the
// website: a slow account lookup, our server answering with an error, the connection gone, and a payment page that
// cannot be opened. The trouble is made inside the test browser (requests held back or answered there); nothing on our
// server or at Stripe is touched, and no AI is used. A screenshot of every step.
//   node scripts/e2e/account-failures.mjs
import path from 'node:path';
import { start, sleep } from './flows-lib.mjs';

const say = (...a) => console.log(...a);
const f = await start({ who: 'tester', label: 'account-failures' });
let n = 0;
const shot = async (target, name) => {
  const file = `${String(++n).padStart(2, '0')}-${name}`;
  await f.shot(target, file);
  return `${file}.jpg`;
};
const API = '*cloudfunctions.net/api/';
const card = () => f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 400) || '(no card)'`);
const toast = () => f.panel.run(`document.querySelector('.toast')?.textContent?.trim() || ''`);
const openSettings = async () => {
  await f.panel.run(`(() => { const back = document.querySelector('button[aria-label="Back"]'); if (back && document.querySelector('.settings-page')) back.click(); })()`);
  await sleep(500);
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (b) b.click(); })()`);
};

/** Requests to our server that match `path` are held for `holdMs`, or answered with `status`, in the worker. */
let rule = null;
f.worker.on(async (d) => {
  if (d.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = d.params;
  const r = rule && request.url.includes(rule.path) ? rule : null;
  if (r?.holdMs) await sleep(r.holdMs);
  if (r?.status) return void f.worker.cmd('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') }).catch(() => undefined);
  void f.worker.cmd('Fetch.continueRequest', { requestId }).catch(() => undefined);
});
await f.worker.cmd('Fetch.enable', { patterns: [{ urlPattern: `${API}*` }] });
const net = (offline) => f.worker.cmd('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

try {
  await f.go('https://www.iana.org/help/example-domains', 2500);

  say('\n== the extension: a slow account lookup (8 s)');
  rule = { path: '/account', holdMs: 8000 };
  await f.reopenPanel();
  await sleep(1200);
  await openSettings();
  await sleep(1500);
  say('   while it waits:', await card(), `(${await shot(f.panel, 'ext-slow-lookup')})`);
  await sleep(9000);
  say('   afterwards:', (await card()).slice(0, 120), `(${await shot(f.panel, 'ext-slow-lookup-done')})`);

  say('\n== the extension: our server answers with an error');
  rule = { path: '/account', status: 503 };
  // (a panel opened afresh asks again; one already open keeps what it had)
  await f.reopenPanel();
  await sleep(1200);
  await openSettings();
  await sleep(2500);
  say('   account card:', await card(), `(${await shot(f.panel, 'ext-server-error')})`);

  say('\n== the extension: the connection gone');
  rule = null;
  await net(true);
  await f.reopenPanel();
  await sleep(1200);
  await openSettings();
  await sleep(2500);
  say('   account card:', await card(), `(${await shot(f.panel, 'ext-offline')})`);
  await net(false);
  await f.reopenPanel();
  await sleep(1200);
  await openSettings();
  await sleep(3000);
  say('   back online:', (await card()).slice(0, 120));

  say('\n== the extension: a payment page that cannot be opened');
  rule = { path: '/billing', status: 503 };
  say('   pressed "Add 400 credits, $5":', !!(await f.press('/Add 400 credits/')));
  await sleep(1500);
  say('   it says:', await toast(), `(${await shot(f.panel, 'ext-billing-error')})`);
  rule = null;
  await net(true);
  say('   offline, pressed "Manage or cancel plan":', !!(await f.press('/Manage or cancel plan/')));
  await sleep(1500);
  say('   it says:', await toast(), `(${await shot(f.panel, 'ext-billing-offline')})`);
  await net(false);

  // ---------------------------------------------------------------- the website (the page's own requests)
  say('\n== the website');
  const web = f.page;
  let webRule = null;
  web.on(async (d) => {
    if (d.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = d.params;
    if (webRule && request.url.includes(webRule.path)) return void web.cmd('Fetch.fulfillRequest', { requestId, responseCode: webRule.status, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') }).catch(() => undefined);
    void web.cmd('Fetch.continueRequest', { requestId }).catch(() => undefined);
  });
  await web.cmd('Fetch.enable', { patterns: [{ urlPattern: '*webwhimsy.com/api/*' }] });
  await web.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  webRule = { path: '/api/account', status: 503 };
  await web.cmd('Page.navigate', { url: 'https://webwhimsy.com/account' });
  await sleep(5000);
  const planCard = () => web.run(`(document.querySelector('.alert.error')?.textContent?.trim() || '') + ' || ' + ([...document.querySelectorAll('h2')].find((h) => /Plan and credits/.test(h.textContent))?.parentElement?.innerText?.replace(/\\n+/g, ' | ').slice(0, 300) || '')`);
  say('   credits lookup fails:', await planCard(), `(${await shot(web, 'web-credits-error')})`);
  webRule = null;
  await web.cmd('Page.reload');
  await sleep(5000);
  webRule = { path: '/api/billing', status: 503 };
  const pressed = await web.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /Add 400 credits/.test(x.textContent)); if (!b) return false; b.click(); return true; })()`);
  await sleep(2500);
  say('   pressed "Add 400 credits, $5" with the payment page failing:', pressed, '->', await planCard(), `(${await shot(web, 'web-billing-error')})`);
  webRule = null;
  say('\nscreenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
