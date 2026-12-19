import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithPopup, type User } from 'firebase/auth';

import { setUpRemake } from './remake';
import { showStats, type Stats } from './stats';

/** The admin dashboard. The server decides who is an admin; this page only shows what it answers. */
declare const __FIREBASE__: { apiKey: string; authDomain: string; projectId: string };

const auth = initializeAuth(initializeApp(__FIREBASE__), { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let me: User | null = null;

interface Overview {
  open: boolean;
  emails: string[];
  aiOn: boolean;
  dailyCapUsd: number;
  freeDayCapUsd: number;
  freeWeekCapUsd: number;
  freeUse: { day: number; week: number; held: number };
  adminToday: number;
  admins: string[];
  contact: { support: string; safety: string; copyright: string; waitlist: string; address: string; agent: string };
  spentToday: number;
  waitlist: { count: number; invited: number; unsent: number; seen: number; latest: { email: string; at: number }[] };
  log: { who: string; what: string; at: number }[];
}
interface Person {
  uid: string;
  email: string;
  plan: string;
  left: number;
  suspended: boolean;
  joined: string;
}

async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/admin${path}`, { method, headers: { authorization: `Bearer ${await me!.getIdToken()}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (!r.ok) throw new Error(json.message ?? (r.status === 403 ? 'This account is not an admin.' : 'That did not work. Try again.'));
  return json;
}
function say(text: string, bad = false): void {
  const s = $('status');
  s.textContent = text;
  s.hidden = !text;
  s.className = `alert ${bad ? 'error' : 'ok'}`;
}
/** Runs something a button asked for, with its answer said at the top. */
async function act(work: () => Promise<string | void>): Promise<void> {
  for (const b of document.querySelectorAll('button')) b.disabled = true;
  try {
    say((await work()) || '');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), true);
  }
  for (const b of document.querySelectorAll('button')) b.disabled = false;
}

const dollars = (micros: number): string => `$${(micros / 1_000_000).toFixed(2)}`;
const lines = (id: string): string[] => $<HTMLTextAreaElement>(id).value.split(/[\s,;]+/).filter(Boolean);
const el = (tag: string, text: string, cls = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

async function refresh(): Promise<void> {
  const o = await ask<Overview>('GET', '');
  $('spent').textContent = `${dollars(o.spentToday)} of $${o.dailyCapUsd}`;
  $('door').textContent = o.open ? 'Open to everyone' : 'Closed';
  $('waiting').textContent = String(o.waitlist.count);
  $('toggle-open').textContent = o.open ? 'Close sign-ups' : 'Open to everyone';
  $('toggle-open').dataset.on = String(o.open);
  $('toggle-ai').textContent = o.aiOn ? 'Turn AI off' : 'Turn AI on';
  $('toggle-ai').dataset.on = String(o.aiOn);
  $('ai').textContent = o.aiOn ? 'On' : 'Off';
  $<HTMLInputElement>('cap').value = String(o.dailyCapUsd);
  $('free-day').textContent = `${dollars(o.freeUse.day)} of $${o.freeDayCapUsd}`;
  $('free-week').textContent = `${dollars(o.freeUse.week)} of $${o.freeWeekCapUsd}`;
  $('free-held').textContent = dollars(o.freeUse.held);
  $('admin-today').textContent = dollars(o.adminToday);
  $<HTMLInputElement>('free-day-cap').value = String(o.freeDayCapUsd);
  $<HTMLInputElement>('free-week-cap').value = String(o.freeWeekCapUsd);
  $<HTMLTextAreaElement>('emails').value = o.emails.join('\n');
  $<HTMLTextAreaElement>('admins').value = o.admins.join('\n');
  for (const k of ['support', 'safety', 'copyright', 'waitlist', 'address', 'agent'] as const) $<HTMLInputElement>(`c-${k}`).value = o.contact[k];
  const w = o.waitlist;
  $('waitlist-count').textContent = `${w.count - w.invited} waiting, ${w.invited} invited${w.unsent ? `. ${w.unsent} emails still to send (if this doesn’t go down, email isn’t set up yet)` : ''}.`;
  const listed = (who: typeof w.latest) => who.map((p) => `${p.email}, ${new Date(p.at).toLocaleString()}`).join('\n');
  $('waitlist').textContent = listed(w.latest) || 'Nobody yet.';
  const fresh = w.latest.filter((p) => p.at > w.seen);
  const many = `${fresh.length}${fresh.length === 100 ? ' or more' : ''}`;
  $('fresh').hidden = !fresh.length;
  $('fresh-count').textContent = fresh.length === 1 ? 'Someone new joined the waitlist' : `${many} new people joined the waitlist`;
  $('fresh-list').textContent = listed(fresh);
  $('fresh-seen').dataset.until = String(Math.max(0, ...fresh.map((p) => p.at)));
  document.title = `${fresh.length ? `(${fresh.length}) ` : ''}Admin · Web Whimsy`;
  $('log').replaceChildren(...(o.log.length ? o.log.map((l) => el('li', `${new Date(l.at).toLocaleString()}: ${l.who}: ${l.what}`)) : [el('li', 'Nothing yet.')]));
}

let range = 30;
async function numbers(): Promise<void> {
  showStats(await ask<Stats>('GET', `/stats?days=${range}`));
  for (const b of document.querySelectorAll<HTMLElement>('[data-days]')) b.setAttribute('aria-pressed', String(Number(b.dataset.days) === range));
}
for (const b of document.querySelectorAll<HTMLElement>('[data-days]'))
  b.addEventListener('click', () => {
    range = Number(b.dataset.days);
    void act(numbers);
  });

async function people(email = ''): Promise<void> {
  const list = await ask<{ people: Person[] }>('POST', '/people', { email });
  $('people').replaceChildren(
    ...(list.people.length
      ? list.people.map((p) => {
          const row = el('li', '', 'admin-person');
          const who = el('div', '');
          who.append(el('strong', p.email || p.uid), el('div', `${p.plan === 'plus' ? 'Subscriber' : 'Free'}, ${dollars(p.left)} left, joined ${new Date(p.joined).toLocaleDateString()}${p.suspended ? ', suspended' : ''}`, 'muted small'));
          const b = el('button', p.suspended ? 'Let back in' : 'Suspend from sharing', `btn small ${p.suspended ? 'secondary' : 'danger'}`);
          b.addEventListener('click', () => void act(async () => {
            await ask('POST', '/suspend', { uid: p.uid, on: !p.suspended });
            await Promise.all([people(email), refresh()]);
            return `${p.email}: ${p.suspended ? 'let back in' : 'suspended'}.`;
          }));
          row.append(who, b);
          return row;
        })
      : [el('li', 'No such account.')]),
  );
}

const set = (change: object, done: string) => act(async () => {
  await ask('POST', '/settings', change);
  await refresh();
  return done;
});

$('sign-in').addEventListener('click', () => void act(async () => {
  try {
    me = (await signInWithPopup(auth, new GoogleAuthProvider())).user;
  } catch {
    throw new Error('You were not signed in.');
  }
  await refresh();
  await people();
  await numbers();
  await remake();
  $('signed-out').hidden = true;
  $('desk').hidden = false;
}));
/** Remake's queues and collection (remake.ts). */
const remake = setUpRemake(ask, act, () => me!.getIdToken());
$('toggle-open').addEventListener('click', (e) => {
  const open = (e.currentTarget as HTMLElement).dataset.on !== 'true';
  void set({ open }, open ? 'Web Whimsy is open to everyone.' : 'Sign-ups are closed.');
});
$('toggle-ai').addEventListener('click', (e) => {
  const aiOn = (e.currentTarget as HTMLElement).dataset.on !== 'true';
  void set({ aiOn }, aiOn ? 'AI is on.' : 'AI is off for everyone.');
});
$('save-cap').addEventListener('click', () => void set({ dailyCapUsd: Number($<HTMLInputElement>('cap').value) }, 'Daily limit saved.'));
$('save-free-caps').addEventListener('click', () => void set({ freeDayCapUsd: Number($<HTMLInputElement>('free-day-cap').value), freeWeekCapUsd: Number($<HTMLInputElement>('free-week-cap').value) }, 'Limits on free AI saved.'));
$('save-emails').addEventListener('click', () => void set({ emails: lines('emails') }, 'Testers saved.'));
$('save-admins').addEventListener('click', () => void set({ admins: lines('admins') }, 'Admins saved.'));
$('contact').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = (k: string) => $<HTMLInputElement>(`c-${k}`).value;
  void set({ contact: { support: v('support'), safety: v('safety'), copyright: v('copyright'), waitlist: v('waitlist'), address: v('address'), agent: v('agent') } }, 'Addresses saved. The site shows them within a few minutes.');
});
$('fresh-seen').addEventListener('click', (e) => {
  const until = Number((e.currentTarget as HTMLElement).dataset.until);
  void act(async () => {
    await ask('POST', '/seen', { until });
    await refresh();
  });
});
$('invite').addEventListener('submit', (e) => {
  e.preventDefault();
  const count = Number($<HTMLInputElement>('invite-count').value);
  if (!window.confirm(`Invite and email the next ${count} people?`)) return;
  void act(async () => {
    const { invited } = await ask<{ invited: number }>('POST', '/invite', { count });
    await refresh();
    return invited ? `Invited ${invited}.` : 'Nobody is waiting.';
  });
});
$('find').addEventListener('submit', (e) => {
  e.preventDefault();
  void act(() => people($<HTMLInputElement>('find-email').value));
});
