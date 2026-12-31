// Signing the extension in (src/background/account.ts): only the sign-in it asked for, and passes to our server kept fresh.

const session: Record<string, unknown> = {};
const tabs: string[] = [];
(globalThis as any).chrome = {
  runtime: { id: 'me', sendMessage: async () => undefined },
  storage: { session: { get: async (k: string) => ({ [k]: session[k] }), set: async (o: object) => void Object.assign(session, o), remove: async (k: string) => void delete session[k] } },
  tabs: { create: async ({ url }: { url: string }) => void tabs.push(url) },
};
(globalThis as any).__WW_ACCOUNT__ = { api: 'https://api.example', auth: 'https://', key: 'public' };

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const calls: { url: string; body: any; auth?: string }[] = [];
let refresh: () => Response = () => Response.json({ id_token: 'pass-2', refresh_token: 'r2', expires_in: '3600' });
let server: () => Response = () => Response.json({ plan: 'plus', left: 4_200_000, renews: 1 });
let life = '3600';
(globalThis as any).fetch = async (url: string, init: any) => {
  calls.push({ url, body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.authorization });
  if (url.includes('signInWithCustomToken')) return Response.json({ idToken: jwt({ user_id: 'u1', email: 'ann@example.com' }), refreshToken: 'r1', expiresIn: life });
  if (url.includes('securetoken')) return refresh();
  return server();
};

(async () => {
  const a = await import('../src/background/account');
  ok('signed out: no AI through our server', !(await a.isSignedIn()) && (await a.accountState()).email === null && (await a.askServer('/x')).status === 401 && calls.length === 0);
  ok('a sign-in nobody asked for is refused', !(await a.finishSignIn('made-up', { token: 'token' })) && calls.length === 0);
  await a.startSignIn();
  const state = new URL(tabs[0]).searchParams.get('state')!;
  ok('signing in opens the website', tabs[0].includes('/connect?state=') && state.length === 36);
  ok('...and only its own answer counts', !(await a.finishSignIn('another', { token: 'token' })) && calls.length === 0);
  ok('the right one signs in', (await a.finishSignIn(state, { token: 'token' })) && (await a.isSignedIn()));
  ok('...once', !(await a.finishSignIn(state, { token: 'token' })));
  const st = await a.accountState();
  ok('the panel sees who, and what is left', st.email === 'ann@example.com' && st.plan === 'plus' && st.left === 4_200_000, st);
  ok('our server gets the pass', calls.at(-1)!.url === 'https://api.example/account' && calls.at(-1)!.auth!.startsWith('Bearer h.'));

  // a pass about to end is renewed first
  life = '60';
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs[1]).searchParams.get('state')!, { token: 'token' });
  await a.askServer('/ai/messages', { body: '{}' });
  ok('a pass about to end is renewed', calls.at(-2)!.url.includes('securetoken') && calls.at(-1)!.auth === 'Bearer pass-2');
  const before = calls.length;
  await a.askServer('/ai/messages', { body: '{}' });
  ok('...and a fresh one is not', calls.length === before + 1);

  ok('a payment page that is not Stripe’s is never opened', (server = () => Response.json({ url: 'https://evil.example/pay' }), !!(await a.openBilling('subscribe'))) && tabs.length === 2);
  server = () => Response.json({ url: 'https://checkout.stripe.com/c/pay/x' });
  ok('Stripe’s is', (await a.openBilling('subscribe')) === '' && tabs.length === 3);

  // the page that is online hands over the sign-in itself
  await a.startSignIn();
  refresh = () => Response.json({ id_token: jwt({ user_id: 'u2', email: 'bea@example.com' }), refresh_token: 'r9', expires_in: '3600' });
  ok('a sign-in handed over as it is works too', (await a.finishSignIn(new URL(tabs[3]).searchParams.get('state')!, { refreshToken: 'r8' })) && (await a.accountState()).email === 'bea@example.com');

  // the free tier: what the server says of an account, and what the extension holds back by it
  server = () => Response.json({ plan: 'free', left: 600_000, used: 0, usedEver: 0, renews: null, paying: false, admin: false, intro: 600_000, themesLeft: 2, paused: { kind: 'week', resets: Date.UTC(2026, 11, 21) } });
  const free = await a.accountState();
  ok('a free account: its introductory credit, its themes left, and that free AI is waiting', free.paying === false && free.intro === 600_000 && free.themesLeft === 2 && free.paused?.kind === 'week' && free.paused.resets === Date.UTC(2026, 11, 21), free);
  ok('...Bold, Ultra and the thinking settings are held back', (await a.accountFull()) === false);
  const asked = calls.length;
  ok('...which is not asked again for every request', (await a.accountFull()) === false && calls.length === asked);
  server = () => Response.json({ plan: 'free', left: 100_000_000, paying: true, admin: true, intro: 600_000, themesLeft: null, paused: null });
  const boss = await a.accountState();
  ok('an admin has everything', boss.paying === true && boss.admin === true && boss.themesLeft === null && boss.paused === null && (await a.accountFull()) === true, boss);
  server = () => Response.json({ plan: 'free', left: 0 });
  const old = await a.accountState();
  ok('a server that does not say (an older one): nothing is held back', old.paying === undefined && (await a.accountFull()) === true, old);
  server = () => Response.json({}, { status: 503 });
  const troubled = await a.accountState();
  ok('our server in trouble: the panel is told so, not shown less', troubled.unreachable === 'server' && troubled.email === 'bea@example.com' && troubled.plan === undefined, troubled);
  ok('...and a payment page that cannot be opened says to try again', /Try again in a moment/.test(await a.openBilling('topup5')));
  server = () => {
    throw new Error('offline');
  };
  ok('no connection: the panel is told so', (await a.accountState()).unreachable === 'offline');
  ok('...and a payment page says to check the connection', /Check your internet connection/.test(await a.openBilling('topup5')));
  server = () => Response.json({ code: 'theme_limit' }, { status: 402 });
  ok('the free themes used up: said with what is still free', /Accessibility themes are always free/.test(await a.mayTakeTheme('7b0a5c9e-0000-4000-8000-000000000001')));
  const noon = new Date(2026, 11, 16, 12).getTime();
  const { whenResets, freeLimitWords } = await import('../src/shared/resets');
  ok('when a limit starts afresh, in the person’s own time', /^today at /.test(whenResets(new Date(2026, 11, 16, 19).getTime(), noon)) && /^tomorrow at /.test(whenResets(new Date(2026, 11, 17, 1).getTime(), noon)) && /^on Monday at /.test(whenResets(new Date(2026, 11, 21, 1).getTime(), noon)), [whenResets(new Date(2026, 11, 16, 19).getTime(), noon), whenResets(new Date(2026, 11, 21, 1).getTime(), noon)]);
  ok('the day’s limit on free AI, in the words asked for', a.wordsFor('free_cap_day') === 'Web Whimsy has reached its free AI usage limit for today. Your remaining credits are safe and will be available again when the limit resets.' && a.wordsFor('free_cap_day', Date.now() + 3_600_000).startsWith(a.wordsFor('free_cap_day') + ' It resets t'), a.wordsFor('free_cap_day', Date.now() + 3_600_000));
  ok('...and the week’s', a.wordsFor('free_cap_week') === 'Web Whimsy has reached its free AI usage limit for this week. Your remaining credits are safe and will be available again when the limit resets.' && freeLimitWords('week', new Date(2026, 11, 21, 1).getTime(), noon).endsWith(' It resets on Monday at ' + new Date(2026, 11, 21, 1).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.'));
  ok('what comes with a plan is said so', /Bold, Ultra and the thinking settings come with a Web Whimsy plan/.test(a.wordsFor('plus_only')) && a.wordsFor('no such code') === '');
  server = () => Response.json({ plan: 'plus', left: 4_200_000, renews: 1 });

  // the sign-in ended (the account was deleted): signed out. Being offline is not that
  life = '60';
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs[4]).searchParams.get('state')!, { token: 'token' });
  refresh = () => {
    throw new Error('offline');
  };
  const offline = await a.askServer('/x').catch((e: Error) => e.message);
  ok('offline: said so, still signed in', /internet connection/.test(String(offline)) && (await a.isSignedIn()), offline);
  refresh = () => Response.json({ error: {} }, { status: 400 });
  ok('a sign-in that has ended signs out', (await a.askServer('/x')).status === 401 && !(await a.isSignedIn()));
  ok('...without signing the website out (that was not the person signing out)', !calls.some((c) => c.url.endsWith('/api/session')));

  // signing out on one side signs the other out, when both are the same person
  refresh = () => Response.json({ id_token: jwt({ user_id: 'u3', email: 'cy@example.com' }), refresh_token: 'r3', expires_in: '3600' });
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs.at(-1)!).searchParams.get('state')!, { refreshToken: 'r2' });
  ok('the website signing out someone else leaves the extension signed in', (await a.signOutAs('u1')) === false && (await a.signOutAs('')) === false && (await a.isSignedIn()));
  ok('the website signing out the same person signs the extension out, and does not call the website back', (await a.signOutAs('u3')) === true && !(await a.isSignedIn()) && !calls.some((c) => c.url.endsWith('/api/session')));
  ok('...nobody signed in: nothing to do', (await a.signOutAs('u3')) === false);
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs.at(-1)!).searchParams.get('state')!, { refreshToken: 'r3' });
  await a.signOut(true);
  const told = calls.at(-1)!;
  ok('the extension’s own Sign out signs the website out too, for that person only', !(await a.isSignedIn()) && told.url.endsWith('/api/session') && told.body?.uid === 'u3', told);

  // the account was deleted on the website: our server refuses the pass, and Firebase says the account is gone
  refresh = () => Response.json({ id_token: jwt({ user_id: 'u4', email: 'dee@example.com' }), refresh_token: 'r4', expires_in: '3600' });
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs.at(-1)!).searchParams.get('state')!, { refreshToken: 'r3' });
  ok('(signed in, and nothing has ended)', (await a.isSignedIn()) && (await a.accountState()).ended === undefined);
  server = () => Response.json({ code: 'sign_in' }, { status: 401 });
  refresh = () => Response.json({ error: { message: 'USER_NOT_FOUND' } }, { status: 400 });
  const deleted = await a.accountState();
  ok('a deleted account: signed out, and the panel is told it no longer exists (not "try again in a moment")', deleted.email === null && deleted.ended === 'gone' && deleted.unreachable === undefined && !(await a.isSignedIn()), deleted);
  ok('...still said when the panel asks again', (await a.accountState()).ended === 'gone');
  refresh = () => Response.json({ id_token: jwt({ user_id: 'u5', email: 'eve@example.com' }), refresh_token: 'r5', expires_in: '3600' });
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs.at(-1)!).searchParams.get('state')!, { refreshToken: 'r4' });
  server = () => Response.json({ plan: 'free', left: 1 });
  ok('...and no longer after signing in again', (await a.accountState()).ended === undefined);
  server = () => Response.json({ code: 'sign_in' }, { status: 401 });
  refresh = () => Response.json({ error: { message: 'TOKEN_EXPIRED' } }, { status: 400 });
  ok('signed out everywhere: said as the sign-in having ended', (await a.accountState()).ended === 'ended');
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
