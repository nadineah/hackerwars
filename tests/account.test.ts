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

  // the sign-in ended (the account was deleted): signed out. Being offline is not that
  life = '60';
  await a.startSignIn();
  await a.finishSignIn(new URL(tabs[4]).searchParams.get('state')!, { token: 'token' });
  refresh = () => {
    throw new Error('offline');
  };
  const offline = await a.askServer('/x').catch((e: Error) => e.message);
  ok('offline: said so, still signed in', /connection/.test(String(offline)) && (await a.isSignedIn()), offline);
  refresh = () => Response.json({ error: {} }, { status: 400 });
  ok('a sign-in that has ended signs out', (await a.askServer('/x')).status === 401 && !(await a.isSignedIn()));
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
