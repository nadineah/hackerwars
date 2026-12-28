// What is free is free once for each person (server/src/core/claims.ts): one mailbox is one person whatever way its
// address is written, an account made again goes on from what the deleted one left, and a second account for the same
// address starts with nothing free. And deleting an account on the website leaves that word (web/src/lib/close-account).
import { decorativeHad, freshAccount, hold, Refused, settle, startMonth, takeTheme, themesLeft, type Account } from '../server/src/core/account';
import { CLAIM_KEEP_MS, claimKey, leftBy, normalEmail, takeClaim, type Claim } from '../server/src/core/claims';
import { PLAN, usd } from '../server/src/core/money';
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import { closeAccount } from '../web/src/lib/close-account';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const why = (fn: () => unknown): string => {
  try {
    fn();
    return '';
  } catch (e) {
    return e instanceof Refused ? e.code : e instanceof Error ? e.message : String(e);
  }
};
const NOW = Date.UTC(2026, 11, 19, 12);
const DAY = 86_400_000;

void (async () => {
  // ---- one mailbox, one address
  ok('an address is compared in lower case, without spaces around it', normalEmail('  Kim@Example.COM ') === 'kim@example.com');
  ok('a +tag goes (mail to it reaches the same mailbox)', normalEmail('kim+whimsy@example.com') === 'kim@example.com' && normalEmail('kim+a+b@outlook.com') === 'kim@outlook.com');
  ok('Gmail: dots in the name do not count, and its two domains are one', normalEmail('K.i.m.Lee+x@googlemail.com') === 'kimlee@gmail.com' && normalEmail('kim.lee@gmail.com') === 'kimlee@gmail.com');
  ok('elsewhere dots are part of the name', normalEmail('kim.lee@example.com') === 'kim.lee@example.com' && normalEmail('kim.lee@example.com') !== normalEmail('kimlee@example.com'));
  ok('something that is no address is left as it is', normalEmail('nonsense') === 'nonsense' && normalEmail('@x.com') === '@x.com');
  const key = claimKey('Kim.Lee+1@gmail.com', 'secret');
  ok('the mark is the same for every way of writing the address, and says nothing of it', key === claimKey('kimlee@googlemail.com', 'secret') && /^[0-9a-f]{40}$/.test(key) && !key.includes('kim'));
  ok('...another address, or another secret, gives another mark', key !== claimKey('kimlee2@gmail.com', 'secret') && key !== claimKey('kimlee@gmail.com', 'other secret'));

  // ---- an account's first use
  const first = freshAccount();
  const c1 = takeClaim(first, 'u1', null, false, NOW);
  ok('the first account of an address has everything free, and holds it', first.intro === PLAN.intro && themesLeft(first, NOW) === 2 && first.claimed === true && c1?.uid === 'u1', [first, c1]);
  ok('...and is not looked at again', takeClaim(first, 'u1', { uid: 'someone-else', intro: 0, themes: 2, at: NOW }, false, NOW) === null && first.intro === PLAN.intro);
  const again = freshAccount();
  ok('the same account seen anew (its mark was lost) keeps what it has', takeClaim(again, 'u1', c1, false, NOW) === null && again.intro === PLAN.intro && again.claimed === true);

  // a second account for the same address while the first lives
  const second = freshAccount();
  const c2 = takeClaim(second, 'u2', c1, false, NOW);
  ok('a second account for the same address starts with no free AI and no free decorative themes', second.intro === 0 && themesLeft(second, NOW) === 0 && c2 === null && why(() => hold(second, 'r', usd(0.1), NOW)) === 'no_allowance' && why(() => takeTheme(second, 'd1', NOW)) === 'theme_limit', second);
  ok('...accessibility themes, and anything paid for, are theirs as for anyone', why(() => takeTheme(second, 'easy', NOW, { open: true })) === '' && (startMonth(second, NOW + 30 * DAY), why(() => hold(second, 'p', usd(0.1), NOW)) === '') && themesLeft(second, NOW) === null);

  // the first uses some, is deleted, and comes back
  hold(first, 'a', PLAN.intro, NOW);
  settle(first, 'a', usd(0.45), NOW);
  takeTheme(first, 'd1', NOW);
  takeTheme(first, 'easy1', NOW, { open: true });
  const left = leftBy(first, NOW);
  ok('a deleted account leaves word of what it had left: its introductory AI, and its decorative themes', left.uid === '' && left.intro === PLAN.intro - usd(0.45) && left.themes === 1 && left.at === NOW, left);
  const back = freshAccount();
  const c3 = takeClaim(back, 'u3', left, false, NOW + 10 * DAY);
  ok('made again with the same address, it goes on from there', back.intro === PLAN.intro - usd(0.45) && decorativeHad(back) === 1 && themesLeft(back, NOW) === 1 && c3?.uid === 'u3', [back, c3]);
  ok('...one more decorative theme, then none', why(() => takeTheme(back, 'd2', NOW)) === '' && why(() => takeTheme(back, 'd3', NOW)) === 'theme_limit');
  const backAgain = leftBy(back, NOW + 20 * DAY);
  const third = freshAccount();
  takeClaim(third, 'u4', backAgain, false, NOW + 21 * DAY);
  ok('deleting and coming back again gains nothing', third.intro === PLAN.intro - usd(0.45) && themesLeft(third, NOW) === 0, third);
  const late = freshAccount();
  const c4 = takeClaim(late, 'u5', left, false, NOW + CLAIM_KEEP_MS + DAY);
  ok('after a year the word is forgotten: a new account starts afresh', late.intro === PLAN.intro && themesLeft(late, NOW) === 2 && c4?.uid === 'u5');
  const orphan = freshAccount();
  const c5 = takeClaim(orphan, 'u6', { uid: 'gone-without-a-word', intro: 0, themes: 0, at: NOW }, true, NOW);
  ok('a record whose account no longer exists and left no word is taken over (nothing is known against the new one)', orphan.intro === PLAN.intro && c5?.uid === 'u6');
  const more = freshAccount();
  more.intro = usd(0.2);
  takeClaim(more, 'u7', { uid: '', intro: usd(0.5), themes: 0, at: NOW }, false, NOW);
  ok('an account never gains by it: it keeps the lesser of what it has and what was left', more.intro === usd(0.2));

  // ---- an account whose address changes
  const mover = freshAccount();
  const atA = takeClaim(mover, 'm', null, false, NOW, 'key-a');
  hold(mover, 'x', PLAN.intro, NOW);
  settle(mover, 'x', usd(0.3), NOW);
  ok('an account is looked at under the mark of its address', atA?.uid === 'm' && mover.claimKey === 'key-a' && takeClaim(mover, 'm', atA, false, NOW, 'key-a') === null);
  const atB = takeClaim(mover, 'm', null, false, NOW, 'key-b');
  ok('when its address changes it keeps what it has, and holds the new address’s record too', atB?.uid === 'm' && mover.claimKey === 'key-b' && mover.intro === PLAN.intro - usd(0.3), [atB, mover]);
  const newAtA = freshAccount();
  takeClaim(newAtA, 'n', atA, false, NOW, 'key-a');
  ok('...so a new account with the old address gets nothing free while that account lives', newAtA.intro === 0 && themesLeft(newAtA, NOW) === 0);
  const taken = freshAccount();
  takeClaim(taken, 't', null, false, NOW, 'key-c');
  ok('...and changing to an address another live account holds takes nothing from either', takeClaim(mover, 'm', { uid: 't', intro: 0, themes: 0, at: NOW }, false, NOW, 'key-c') === null && mover.intro === PLAN.intro - usd(0.3) && taken.intro === PLAN.intro);

  // ---- the website: deleting an account leaves the word
  const db = testDb();
  await accounts.createUser(db, { id: 'u', email: 'kim@example.com' });
  await db.put('accounts', { id: 'u', plan: 'free', intro: 150_000, themes: { had: ['d1', 'easy1', 'd2'], open: ['easy1'], before: 0 } });
  await db.put('claims', { id: 'mark-of-kim', uid: 'u', intro: 0, themes: 0, at: 1 });
  await db.put('claims', { id: 'mark-of-someone-else', uid: 'v', intro: 0, themes: 0, at: 1 });
  // (what the account was when the record was written: seen by wrapping the one step that does both)
  let stoppedWith: { frozen?: boolean; intro?: number } | null = null;
  const realTx = db.tx.bind(db);
  db.tx = ((fn: Parameters<typeof realTx>[0]) => realTx(async (t) => { const r = await fn(t); const c = await t.get('claims', 'mark-of-kim'); if (c?.uid === '' && !stoppedWith) stoppedWith = await t.get('accounts', 'u'); return r; })) as typeof db.tx;
  await closeAccount(db, 'u', { cancelPlan: false });
  db.tx = realTx;
  const kept = await db.get('claims', 'mark-of-kim');
  ok('deleting an account on the website leaves what it had left in its address’s record, with the day the record goes', kept?.uid === '' && kept.intro === 150_000 && kept.themes === 2 && kept.at > 1 && kept.gone instanceof Date && Math.abs(kept.gone.getTime() - kept.at - CLAIM_KEEP_MS) < 1000, kept);
  ok('...the account is stopped in the same step as the word is left (nothing more could be spent in between)', stoppedWith?.frozen === true && stoppedWith.intro === 150_000, stoppedWith);
  ok('...the account itself is gone, and nobody else’s record is touched', (await db.get('accounts', 'u')) === null && (await db.get('claims', 'mark-of-someone-else'))?.uid === 'v');
  const reborn: Account = freshAccount();
  takeClaim(reborn, 'u-new', kept as Claim, false, Date.now());
  ok('...and the server goes on from that record for an account made again', reborn.intro === 150_000 && themesLeft(reborn, NOW) === 0, reborn);
  // an account from before the free tier, its themes never sorted: its accessibility themes are not counted against it
  await accounts.createUser(db, { id: 'old', email: 'old@example.com' });
  await db.put('themes', { id: 'easy-theme', ownerId: 'someone', tags: ['accessibility', 'high-contrast'], status: 'published' } as never);
  await db.put('themes', { id: 'plain-theme', ownerId: 'someone', tags: ['forest'], status: 'published' } as never);
  await db.put('accounts', { id: 'old', plan: 'free', intro: 600_000, themes: { had: ['easy-theme', 'plain-theme'] } });
  await db.put('claims', { id: 'mark-of-old', uid: 'old', intro: 0, themes: 0, at: 1 });
  await closeAccount(db, 'old', { cancelPlan: false });
  ok('themes never sorted are sorted before they are counted: an accessibility theme is not held against the person', (await db.get('claims', 'mark-of-old'))?.themes === 1, await db.get('claims', 'mark-of-old'));
  await accounts.createUser(db, { id: 'w', email: 'w@example.com' });
  await closeAccount(db, 'w', { cancelPlan: false });
  ok('an account that holds no record (a second one for its address) leaves none', (await db.find('claims', ['uid', '==', 'w'])).length === 0);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
