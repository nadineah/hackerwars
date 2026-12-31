// One real request with Allow Artwork switched off, asking for a painted picture: the reply should say that Allow
// Artwork is off and where it is switched on (Advanced mode, the Permissions menu). Spends a few credits.
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online && node scripts/e2e/where-permissions.mjs
import { sleep, start } from './flows-lib.mjs';

const f = await start({ label: 'where-permissions', designer: 'gemini-helium' });
const { panel } = f;
let fails = 0;
try {
  await f.go('https://example.com/', 5000);
  await f.reopenPanel();
  await sleep(1500);
  // Advanced mode, and Allow Artwork unticked in its Permissions menu
  await panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(600);
  await panel.run(`document.querySelector('.perms-btn').click()`);
  await sleep(300);
  await panel.run(`[...document.querySelectorAll('.perms-menu .art-check')].find((l) => /^Allow Artwork/.test(l.textContent.trim())).querySelector('input').click()`);
  await sleep(300);
  const perms = await panel.run(`document.querySelector('.perms-now')?.textContent`);
  console.log('permissions now:', perms);
  await panel.run(`document.querySelector('.perms-btn').click()`);
  if (!(await f.type('Paint a soft watercolor forest as the background picture of this page.'))) throw new Error('the request could not be sent');
  const waited = await f.waitDone(300_000);
  await sleep(2500);
  const chat = await f.chat();
  const reply = (chat.bubbles.filter((b) => b.startsWith('AI: ')).at(-1) ?? '').slice(4);
  console.log(`\n(${Math.round(waited.seconds)} s) reply:\n${reply}\n`);
  if (chat.error) console.log('error shown:', chat.error);
  const good = /Advanced mode/i.test(reply) && /Permissions/i.test(reply) && /Allow Artwork/i.test(reply);
  if (!good) fails++;
  console.log(good ? 'ok   the reply says Allow Artwork is off and points to Advanced mode, Permissions' : 'FAIL the reply does not point to Advanced mode and the Permissions menu');
  await f.shot(panel, 'reply');
  await f.shot(f.page, 'page');
} catch (e) {
  fails++;
  console.log('FAIL (stopped)', e?.stack ?? e);
} finally {
  console.log(`pictures: ${f.out}`);
  await f.close();
}
process.exit(fails ? 1 : 0);
