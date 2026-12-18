// Our own password sign-in emails: Firebase's one-time code, on our page, sent from a Web Whimsy address in our look.
import { actionUrl, sendAccountMail } from '../web/src/lib/account-mail';
import type { MailMessage } from '../web/src/lib/mail';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra).slice(0, 400));
  }
};

const SITE = 'https://webwhimsy.com';
const FIREBASE = 'https://web-whimsy.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=AbC-123_x&apiKey=k&lang=en';

const url = actionUrl(SITE, FIREBASE, 'resetPassword', '/connect?x=1');
const u = new URL(url ?? 'https://none');
ok('the link opens our page, not Firebase’s', u.origin === SITE && u.pathname === '/sign-in/action', url);
ok('...with the same one-time code, the step and where to go next', u.searchParams.get('oobCode') === 'AbC-123_x' && u.searchParams.get('mode') === 'resetPassword' && u.searchParams.get('next') === '/connect?x=1', url);
ok('...and nothing else of Firebase’s (no api key)', !u.searchParams.has('apiKey'), url);
ok('a link without a code gives nothing', actionUrl(SITE, 'https://web-whimsy.firebaseapp.com/__/auth/action?mode=resetPassword', 'resetPassword', '/') === null);

(async () => {
  const sent: MailMessage[] = [];
  const deps = { site: SITE, from: 'hello@webwhimsy.com', firebaseLink: async () => FIREBASE, send: async (m: MailMessage) => void sent.push(m) };
  ok('a reset email is sent', (await sendAccountMail('ann@example.com', 'resetPassword', '/explore', deps)) && sent.length === 1);
  const m = sent[0];
  ok('...from Web Whimsy’s own address', m.from === 'Web Whimsy <hello@webwhimsy.com>' && m.to === 'ann@example.com', m);
  ok('...named for Web Whimsy, never the Firebase project', /Web Whimsy/.test(m.subject) && !/project-|firebase/i.test(`${m.subject}${m.text}${m.html}`), m.subject);
  ok('...with a button to our page in the letter', m.html.includes('/sign-in/action?mode=resetPassword&amp;oobCode=AbC-123_x') && m.text.includes(`${SITE}/sign-in/action?`), m.html.slice(0, 300));
  await sendAccountMail('bo@example.com', 'verifyEmail', '/explore', deps);
  ok('a confirmation email says so', /Confirm/.test(sent[1].subject) && sent[1].html.includes('mode=verifyEmail'), sent[1].subject);
  ok('nothing is sent when Firebase’s link has no code', !(await sendAccountMail('c@example.com', 'resetPassword', '/', { ...deps, firebaseLink: async () => 'https://x.test/?mode=resetPassword' })) && sent.length === 2);
  if (fails) process.exit(1);
})();
