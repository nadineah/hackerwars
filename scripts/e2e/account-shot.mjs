// What the tester's plan looks like right now, in the extension (Settings, Account) and on the website (Account), with
// a screenshot of each. Spends no AI and signs nothing out.   node scripts/e2e/account-shot.mjs <label>
import path from 'node:path';
import { start, sleep } from './flows-lib.mjs';

const label = (process.argv[2] || 'now').replace(/[^\w-]+/g, '-');
const f = await start({ who: 'tester', label: `account-${label}` });
try {
  // (the panel is opened again: it was open before the sign-in was put in place)
  await f.go('https://www.iana.org/help/example-domains', 2500);
  await f.reopenPanel();
  await sleep(1500);
  await f.panel.run(`(() => { if (document.querySelector('.settings-page')) return; const b = document.querySelector('button[aria-label="Settings"]'); if (b) b.click(); })()`);
  await sleep(1500);
  console.log('extension:', await f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 400)`));
  await f.shot(f.panel, '1-extension');
  await f.page.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await f.page.cmd('Page.navigate', { url: 'https://webwhimsy.com/account' });
  await sleep(5000);
  console.log('website:', await f.page.run(`(document.querySelector('.credits')?.closest('section, .card-surface, div')?.innerText || document.querySelector('main')?.innerText || '').replace(/\\n+/g, ' | ').slice(0, 400)`));
  await f.shot(f.page, '2-website');
  console.log('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
