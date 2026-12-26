// A walk through the LOCAL website's pages that changed for themes with JavaScript, feedback and the Notification
// Center, as a person sees them (the site on localhost:3000 with the Firestore emulator; never the live site):
// the feedback form sent for real (the mail lands in web/data/dev-mail), sign-in with the test admin account, two test
// themes with a script put through the pipeline (web-seed-scripted.ts, with a real AI review), then pictures of the
// moderators' queue, the submission page, the public theme page, the maker's edit page and the Notification Center.
//   start first:  firebase emulators:start --only firestore --project web-whimsy --import web/data/firestore
//                 (cd web && npm run dev)
//   npx esbuild scripts/e2e/web-seed-scripted.ts --bundle --platform=node --format=cjs --tsconfig=web/tsconfig.json \
//       --external:jsdom --external:sharp --external:firebase-admin --external:@resvg/resvg-js --outfile=bench-out/flows/web-seed.cjs
//   node scripts/e2e/web-walk-scripted.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const B = 'http://localhost:3000';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const envOf = (file) => Object.fromEntries(fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const f = await start({ label: 'web-walk' });
const res = {};
const set = (sel, value) => f.page.run(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
const full = async (name) => {
  const m = (await f.page.cmd('Page.getLayoutMetrics')).result;
  const size = m.cssContentSize ?? m.contentSize;
  const got = await f.page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.min(size.width, 1440), height: Math.min(size.height, 5200), scale: 1 } });
  if (got.result?.data) fs.writeFileSync(path.join(f.out, `${name}.jpg`), Buffer.from(got.result.data, 'base64'));
};
const text = (sel, max = 500) => f.page.run(`(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, ${max})`);
try {
  // ---- the feedback form, sent
  await f.go(`${B}/feedback?v=1.0.0`, 5000);
  await f.page.run(`document.querySelector('input[name="kind"][value="ai"]').click()`);
  await sleep(300);
  await set('#fb-where', 'docs.google.com');
  await set('#fb-what', 'I asked for a candle that flickers when I type and it drew a lamp <b>instead</b>, twice in a row.');
  await set('#fb-expected', 'A candle on the desk.');
  await set('#fb-often', 'every');
  await full('feedback-filled');
  const before = new Set(fs.readdirSync('web/data/dev-mail'));
  await f.page.run(`document.querySelector('form button.btn').click()`);
  await sleep(5000);
  res.feedbackSaid = await text('main .card-surface, .card-surface');
  await full('feedback-sent');
  const mails = fs.readdirSync('web/data/dev-mail').filter((x) => !before.has(x));
  const mail = mails.length ? fs.readFileSync(path.join('web/data/dev-mail', mails[0]), 'utf8') : '';
  res.feedbackMail = { files: mails.length, subject: /subject[^\n]*/i.exec(mail)?.[0]?.slice(0, 120) ?? '', toHello: /hello@/i.test(mail), escaped: mail.includes('&lt;b&gt;instead&lt;/b&gt;'), rawTagInHtml: /<b>instead<\/b>[^]*<\/p>/.test(mail.split('html')[1] ?? '') };
  for (const m of mails) fs.rmSync(path.join('web/data/dev-mail', m));

  // ---- sign in with the test admin account (this app's own test account, on localhost). The local site lets in only
  // who is on its list, which it reads again every half minute: the account is put on it first.
  const env = { ...process.env, ...envOf('web/.env.local'), ...envOf('web/.env.development.local'), DATA_DIR: path.resolve('web/data'), NODE_ENV: 'development', NODE_PATH: path.resolve('web/node_modules'), NODE_NO_WARNINGS: '1' };
  execFileSync(process.execPath, ['bench-out/flows/web-seed.cjs', 'door'], { env, encoding: 'utf8', timeout: 120_000 });
  await sleep(33_000);
  await f.go(`${B}/sign-in`, 5000);
  // (the test browser may still be signed in from an earlier walk: then there is no form to fill in)
  if (await f.page.run(`!!document.querySelector('#password')`)) {
    await set('#email', email);
    await set('#password', password);
    await sleep(300);
    await f.page.run(`(() => { const form = document.querySelector('#password').closest('form'); (form.querySelector('button[type="submit"]') || [...form.querySelectorAll('button')].at(-1)).click(); })()`);
    for (let i = 0; i < 12 && (await f.page.run('location.pathname')) === '/sign-in'; i++) await sleep(2000);
    await sleep(2500);
  }
  res.afterSignIn = await f.page.run('location.pathname');

  // ---- two test themes with a script through the pipeline (local database), one waiting, one published
  const uploads = new Set(fs.existsSync('web/data/uploads') ? fs.readdirSync('web/data/uploads') : []);
  const out = execFileSync(process.execPath, ['bench-out/flows/web-seed.cjs'], { env, encoding: 'utf8', timeout: 300_000 });
  const seed = JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1));
  res.seed = seed;

  // ---- the pages
  await f.go(`${B}/moderation/themes`, 6000);
  res.queue = await f.page.run(`JSON.stringify([...document.querySelectorAll('tr')].filter((r) => /TEST /.test(r.innerText)).map((r) => r.innerText.replace(/\\s+/g, ' ').slice(0, 140)))`);
  await full('queue');
  await f.go(`${B}/moderation/themes/${seed.waiting.id}`, 7000);
  res.adminJs = await text('section[aria-labelledby="javascript"]', 420);
  res.adminCheck = await f.page.run(`(() => { const h = [...document.querySelectorAll('section[aria-labelledby="checks"] *')].find((e) => /^Script security review/.test((e.innerText || '').trim())); let n = h; for (let i = 0; i < 4 && n && !/ai-|recommend|scan/i.test(n.innerText); i++) n = n.parentElement; return (n?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 900); })()`);
  res.approveBox = await f.page.run(`!!document.querySelector('input[name="scriptRead"][required]')`);
  res.scriptIsText = await f.page.run(`(() => { const pre = document.querySelector('section[aria-labelledby="javascript"] pre'); return !!pre && pre.children.length === 0 && document.querySelectorAll('section[aria-labelledby="javascript"] script').length === 0; })()`);
  await full('admin-submission');
  await f.go(`${B}/themes/${seed.live.slug}`, 7000);
  res.publicBadge = await f.page.run(`[...document.querySelectorAll('.badge')].map((b) => b.innerText.trim()).filter((t) => /JavaScript/i.test(t))`);
  res.publicJs = await f.page.run(`(() => { const dt = [...document.querySelectorAll('dt')].find((d) => d.innerText.trim() === 'JavaScript'); return (dt?.nextElementSibling?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 330); })()`);
  await f.page.run(`document.querySelectorAll('details').forEach((d) => { if (/Read the script/.test(d.innerText)) d.open = true; })`);
  await sleep(400);
  await full('public-theme');
  await f.go(`${B}/themes/${seed.editSlug}/edit`, 7000);
  res.editNotice = await f.page.run(`(() => { const n = [...document.querySelectorAll('.alert')].find((a) => /This theme has JavaScript/.test(a.innerText)); return (n?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 330); })()`);
  await full('maker-edit');
  await f.go(`${B}/account`, 7000);
  res.notifications = await text('#notifications', 500);
  await f.page.run(`document.getElementById('notifications')?.scrollIntoView()`);
  await full('account-notifications-open');
  res.foldButton = await f.page.run(`(() => { const b = document.querySelector('#notifications button[aria-controls="notifications-body"]'); if (!b) return null; const was = b.textContent.trim(); b.click(); return was; })()`);
  await sleep(500);
  res.folded = await f.page.run(`JSON.stringify({ button: document.querySelector('#notifications button[aria-controls="notifications-body"]')?.textContent.trim(), bodyHidden: document.getElementById('notifications-body')?.hidden, height: Math.round(document.getElementById('notifications')?.getBoundingClientRect().height ?? 0) })`);
  await full('account-notifications-folded');
  await f.page.run(`document.querySelector('#notifications button[aria-controls="notifications-body"]')?.click()`);
  // the pictures made for the two test themes are taken away again (the local database forgets them when it stops)
  if (fs.existsSync('web/data/uploads')) for (const x of fs.readdirSync('web/data/uploads')) if (!uploads.has(x)) fs.rmSync(path.join('web/data/uploads', x), { recursive: true, force: true });
} catch (e) {
  res.error = String(e.message).slice(0, 600);
} finally {
  console.log(JSON.stringify(res, null, 1));
  console.log('out:', f.out);
  await f.close();
}
