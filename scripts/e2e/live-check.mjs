// After a deploy: what the live server says of the test account, through the real extension (dist-e2e, signed in).
// No AI is used.   node scripts/e2e/live-check.mjs
import { start, sleep } from './flows-lib.mjs';

const f = await start({ label: 'live-check' });
try {
  await sleep(1500);
  const a = await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:get' }).then((x) => JSON.stringify({ plan: x?.plan, paying: x?.paying, admin: x?.admin, left: x?.left, intro: x?.intro, themesLeft: x?.themesLeft, paused: x?.paused ?? null, waiting: x?.waiting ?? false, signedIn: !!x?.email }))`);
  console.log('the live server says of the test account:', a);
} finally {
  await f.close();
}
