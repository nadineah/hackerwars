import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithPopup, type User } from 'firebase/auth';

/** The account page: what someone has used, what is left, and paying. */
declare const __FIREBASE__: { apiKey: string; authDomain: string; projectId: string };
const auth = initializeAuth(initializeApp(__FIREBASE__), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
const $ = (id: string) => document.getElementById(id) as HTMLElement;
let me: User;

const ask = async (method: string, path: string): Promise<Response> => fetch(`/api${path}`, { method, headers: { authorization: `Bearer ${await me.getIdToken()}` } });
const problem = (text: string): void => {
  $('problem').textContent = text;
  $('problem').hidden = !text;
};
/** A credit is a cent of AI. */
const credits = (micros: number): string => Math.max(0, Math.floor(micros / 10_000)).toLocaleString();

async function show(): Promise<void> {
  const r = await ask('GET', '/account');
  if (r.status === 403) return problem('Web Whimsy isn’t open to this account yet. We’ll email you when it is.');
  if (!r.ok) return problem('That didn’t work. Try again in a moment.');
  const a = (await r.json()) as { plan: string; left: number; used: number; usedEver: number; renews: number | null };
  $('who').textContent = me.email ?? '';
  $('left').textContent = credits(a.left);
  $('used').textContent = credits(a.used);
  $('ever').textContent = credits(a.usedEver);
  ($('meter') as HTMLProgressElement).value = a.left + a.used > 0 ? a.used / (a.left + a.used) : 0;
  $('renews').textContent = a.renews ? `Your plan ${a.plan === 'plus' ? 'renews' : 'ends'} on ${new Date(a.renews).toLocaleDateString()}. Unused monthly credits don’t carry over; top-ups do.` : 'Subscribe to get credits.';
  $('subscribe').hidden = a.plan === 'plus';
  for (const id of ['topup5', 'topup10', 'manage']) $(id).hidden = a.plan !== 'plus';
  $('signed-out').hidden = true;
  $('account').hidden = false;
}

$('google').addEventListener('click', () => void (async () => {
  problem('');
  try {
    me = (await signInWithPopup(auth, new GoogleAuthProvider())).user;
    await show();
  } catch {
    problem('You were not signed in.');
  }
})());
for (const what of ['subscribe', 'topup5', 'topup10', 'manage'])
  $(what).addEventListener('click', () => void (async () => {
    const r = await ask('POST', `/billing/${what}`).catch(() => null);
    const url = r?.ok ? String(((await r.json()) as { url?: unknown }).url) : '';
    if (/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url)) window.location.assign(url);
    else problem('That page could not be opened. Try again in a moment.');
  })());
const paid = new URLSearchParams(location.search).get('paid');
if (paid) $('thanks').hidden = false;
