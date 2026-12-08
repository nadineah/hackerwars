import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth, isSignInWithEmailLink, sendSignInLinkToEmail, signInWithEmailLink, signInWithPopup, type User } from 'firebase/auth';
import { PROTOCOL } from '../../theme-core/src';

/**
 * Where the extension sends people to sign in or make an account. Once they have, the sign-in is handed to the
 * extension and nothing is kept in the browser. `state` proves the extension asked.
 */
declare const __FIREBASE__: { apiKey: string; authDomain: string; projectId: string };
declare const __EXTENSIONS__: string[];

const auth = initializeAuth(initializeApp(__FIREBASE__), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const state = new URLSearchParams(location.search).get('state') ?? '';
const fromEmail = isSignInWithEmailLink(auth, location.href);
const EMAIL_KEY = 'ww.signInEmail';

const remembered = (): string => {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
};
const remember = (email: string | null): void => {
  try {
    if (email) localStorage.setItem(EMAIL_KEY, email);
    else localStorage.removeItem(EMAIL_KEY);
  } catch {
    /* asked for again instead */
  }
};

function say(title: string, text: string, card: 'sign-in' | 'none'): void {
  $('title').textContent = title;
  $('text').textContent = text;
  $('card').hidden = card === 'none';
}
function problem(text: string): void {
  $('problem').textContent = text;
  $('problem').hidden = !text;
}
function busy(on: boolean): void {
  for (const b of document.querySelectorAll('button')) b.disabled = on;
}

interface Runtime {
  sendMessage(id: string, msg: unknown, cb: (r: unknown) => void): void;
  lastError?: unknown;
}
const tell = (id: string, msg: unknown): Promise<{ ok?: boolean; message?: string } | null> =>
  new Promise((resolve) => {
    const rt = (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
    if (!rt?.sendMessage) return resolve(null);
    const timer = setTimeout(() => resolve(null), 15_000);
    rt.sendMessage(id, msg, (r) => {
      clearTimeout(timer);
      resolve(rt.lastError || !r ? null : (r as { ok?: boolean; message?: string }));
    });
  });

async function handOver(user: User): Promise<void> {
  say('Almost there', 'Connecting the extension…', 'none');
  // before it opens, only people who were invited get any further; the rest go on the waitlist
  const r = await fetch('/api/account', { headers: { authorization: `Bearer ${await user.getIdToken()}` } }).catch(() => null);
  if (r?.status === 403 && ((await r.json().catch(() => null)) as { code?: string } | null)?.code === 'not_open') {
    const listed = await fetch('/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: user.email }) }).catch(() => null);
    return say('We’re not open yet', listed?.ok ? 'You’re on the waitlist. We’ll email you when it’s your turn.' : 'We couldn’t add you to the waitlist just now. Please join it on webwhimsy.com in a little while.', 'none');
  }
  for (const id of __EXTENSIONS__) {
    const answer = await tell(id, { type: 'whimsyweb:sign-in', protocol: PROTOCOL, state, refreshToken: user.refreshToken });
    if (answer?.ok) return say('You’re all set', `The extension is signed in as ${user.email}. You can close this tab.`, 'none');
    if (answer) return say('That took a little too long', answer.message ?? 'Click “Continue” in the extension’s Settings again.', 'none');
  }
  say('Extension not found', 'Open this page in the browser that has Web Whimsy installed.', 'none');
}

const codeOf = (e: unknown): string => (e && typeof e === 'object' && 'code' in e ? String(e.code) : '');

async function google(): Promise<void> {
  busy(true);
  problem('');
  try {
    await handOver((await signInWithPopup(auth, new GoogleAuthProvider())).user);
  } catch (e) {
    // closing Google's window is not a problem
    if (!/popup-closed|cancelled-popup/.test(codeOf(e))) problem(/popup-blocked/.test(codeOf(e)) ? 'Your browser blocked Google’s window. Allow pop-ups for this site and try again.' : 'We could not sign you in. Please try again.');
  }
  busy(false);
}

async function byEmail(e: Event): Promise<void> {
  e.preventDefault();
  const email = $<HTMLInputElement>('email').value.trim();
  busy(true);
  problem('');
  try {
    if (fromEmail) {
      await handOver((await signInWithEmailLink(auth, email, location.href)).user);
      remember(null);
    } else {
      await sendSignInLinkToEmail(auth, email, { url: `${location.origin}/connect?state=${encodeURIComponent(state)}`, handleCodeInApp: true });
      remember(email);
      say('Check your email', `We sent a sign-in link to ${email}. Open it in this browser.`, 'none');
    }
  } catch (err) {
    const code = codeOf(err);
    problem(/invalid-email/.test(code) ? (fromEmail ? 'This link was sent to a different address.' : 'Enter a valid email address.') : /action-code/.test(code) ? 'This link has expired or was already used. Click “Continue” in the extension’s Settings for a new one.' : /too-many|quota/.test(code) ? 'Too many tries. Wait a little and try again.' : 'That did not work. Please try again.');
  }
  busy(false);
}

if (!/^[0-9a-f-]{36}$/.test(state)) say('Open this from the extension', 'In the Web Whimsy side panel, open Settings and click “Continue” under Account.', 'none');
else {
  say(fromEmail ? 'One last step' : 'Sign in or create an account', fromEmail ? 'Confirm the email address this link was sent to.' : 'One account for the website and the extension.', 'sign-in');
  if (fromEmail) {
    $('others').hidden = true;
    $('send').textContent = 'Sign in';
    $('hint').hidden = true;
    $<HTMLInputElement>('email').value = remembered();
  }
  $('google').addEventListener('click', () => void google());
  $('form').addEventListener('submit', (e) => void byEmail(e));
}
