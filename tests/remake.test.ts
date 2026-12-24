// Remake (docs/spec-remake.md): what the server takes from the extension, keeps and lets go, and what the AI finds.
import { decide, find, LIMITS, receive, scoreOf, waitingId, type Kept, type Pool, type Waiting } from '../server/src/core/remake';
import { madeNext } from '../src/shared/art';
import { collectible } from '../src/background/remakeOrigin';
import { plainWords } from '../src/shared/plainWords';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

const DAY = 24 * 3_600_000;
/** Meanings as tiny vectors: what a word is about, one number each (pandas, dragons, lanterns). */
const MEANINGS: Record<string, number[]> = { panda: [1, 0, 0], 'sleepy panda': [0.99, 0.1, 0], dragon: [0, 1, 0], lantern: [0, 0, 1] };
const cosine = (a: number[], b: number[]) => 1 - a.reduce((s, x, i) => s + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));

function memory(collecting = true) {
  const waiting = new Map<string, Waiting>();
  const files = new Map<string, Uint8Array>();
  const decided = new Set<string>();
  const kept = new Map<string, Kept>();
  const tallies: Record<string, number> = {};
  const whose = (uid?: string) => [...waiting.values()].filter((w) => uid === undefined || w.uid === uid);
  const pool: Pool = {
    collecting: async () => collecting,
    tally: async (what, from) => (tallies[what + from] = (tallies[what + from] ?? 0) + 1),
    meaning: async (text) => MEANINGS[text.toLowerCase()] ?? null,
    waiting: async (id) => structuredClone(waiting.get(id) ?? null),
    isDecided: async (id) => decided.has(id),
    update: async (id, fn) => {
      const next = fn(structuredClone(waiting.get(id) ?? null), decided.has(id));
      if (next === 'keep') return structuredClone(waiting.get(id) ?? null);
      if (next === null) waiting.delete(id);
      else waiting.set(id, structuredClone(next));
      return next;
    },
    count: async (uid) => whose(uid).length,
    lowest: async (uid, most) => whose(uid).sort((a, b) => a.score - b.score || a.made - b.made).slice(0, most),
    oldest: async (uid) => whose(uid).sort((a, b) => a.made - b.made)[0] ?? null,
    nearest: async (m, where, most) => [...(where === 'kept' ? kept.values() : waiting.values())].filter((x) => x.meaning).map((item) => ({ item, distance: cosine(m, item.meaning!) })).sort((a, b) => a.distance - b.distance).slice(0, most),
    saveFile: async (where, key, file) => void files.set(`${where}/${key}`, file),
    file: async (where, key) => files.get(`${where}/${key}`) ?? null,
    deleteFile: async (where, key) => void files.delete(`${where}/${key}`),
    decide: async (id, hash, _now, keep) => {
      const cur = waiting.get(id);
      if (!cur) return 'gone';
      if (cur.hash !== hash) return 'changed';
      decided.add(id);
      waiting.delete(id);
      if (keep) kept.set(keep.id, keep);
      return '';
    },
    kept: async () => [...kept.values()],
    change: async (id, k) => void kept.set(id, { ...kept.get(id)!, ...k }),
    unkeep: async (id) => void kept.delete(id),
    list: async () => ({ items: [], next: null }),
  };
  return { pool, waiting, files, kept, decided };
}

const drawing = (n: number | string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="${n}"/></svg>`;
const sent = (over: Record<string, unknown> = {}) => ({ id: 'a1b2c3d4e5f6a7b8', by: 'ai', edits: 0, kind: 'drawn', w: 10, h: 10, description: 'Panda', data: drawing(1), ...over });
const NOW = Date.UTC(2026, 11, 9, 12);
const filler = (i: number, over: Partial<Waiting> = {}): Waiting => ({ id: `w${i}`, uid: 'u1', kind: 'drawn', by: 'ai', edits: 0, seen: 0, seenBy: [], score: 0, w: 1, h: 1, description: '', hash: `h${i}`, file: `w${i}/h${i}`, bytes: 1, queue: 'review', made: NOW - 30 * DAY + i, at: NOW - 30 * DAY + i, ...over });

(async () => {
  // ---- where a picture comes from
  const first = madeNext(undefined, 'ai');
  const changed = madeNext(madeNext(first, 'hand'), 'ai');
  ok('a picture keeps the id it was made with, and once changed by hand it stays "hand"', changed.id === first.id && changed.by === 'hand' && changed.edits === 2 && first.edits === 0, [first, changed]);
  ok('our AI\'s new drawing can be collected', !!collectible('ai', undefined).made);
  ok('a picture of their own changed by hand never can be (an upload has no "made")', !collectible('hand', { data: 'x', w: 1, h: 1, prompt: 'An image you chose' }).made && !collectible('hand', undefined).made);
  ok('...but our AI\'s picture changed by hand can, as a version of it', collectible('hand', { data: 'x', w: 1, h: 1, prompt: '', made: first }).made?.id === first.id);

  // ---- taking pictures
  let m = memory(false);
  ok('nothing is taken while collecting is off', (await receive(m.pool, 'u1', sent(), NOW)) === 'off' && m.waiting.size === 0);
  m = memory();
  ok('a picture from our AI waits for review, with what it means', (await receive(m.pool, 'u1', sent(), NOW)) === 'ok' && [...m.waiting.values()][0].queue === 'review' && !![...m.waiting.values()][0].meaning);
  const id = waitingId('u1', 'a1b2c3d4e5f6a7b8');
  ok('the same picture again is not taken twice', (await receive(m.pool, 'u1', sent(), NOW)) === 'same' && m.waiting.size === 1);
  await receive(m.pool, 'u1', sent({ data: drawing(2), edits: 1, description: 'make it blue' }), NOW + 1);
  const v2 = m.waiting.get(id)!;
  ok('a newer version takes its place, keeping the first description', m.waiting.size === 1 && v2.edits === 1 && v2.description === 'Panda' && new TextDecoder().decode(m.files.get(`waiting/${v2.file}`)).includes('r="2"'));
  ok('...and the earlier version\'s file goes', [...m.files.keys()].filter((k) => k.startsWith(`waiting/${id}/`)).length === 1);
  await receive(m.pool, 'u1', sent({ data: drawing(3), edits: 2, by: 'hand' }), NOW + 2);
  const before = m.waiting.get(id)!.hash;
  const late = await receive(m.pool, 'u1', sent({ data: drawing(1.5), edits: 0 }), NOW + 1);
  ok('an older version that comes late does not take the place of a newer one', late === 'same' && m.waiting.get(id)!.hash === before, late);
  ok('changed by hand, it moves to the Studio', m.waiting.get(id)!.queue === 'studio' && m.waiting.get(id)!.by === 'hand');
  await receive(m.pool, 'u1', sent({ data: drawing(4), edits: 3, by: 'ai' }), NOW + 3);
  ok('...and stays there, whatever changes it next', m.waiting.get(id)!.queue === 'studio');
  ok('another person cannot change someone\'s picture', waitingId('u2', 'a1b2c3d4e5f6a7b8') !== id);
  const refused: string[] = [];
  for (const d of ['<script>x</script>', 'x'.repeat(10), '<svg onload=x>']) refused.push(await receive(m.pool, 'u1', sent({ data: d }), NOW));
  ok('what is not a picture is refused', refused.every((r) => r === 'bad') && (await receive(m.pool, 'u1', sent({ kind: 'painted', data: 'AAAA' }), NOW)) === 'bad' && (await receive(m.pool, 'u1', sent({ id: 'nope' }), NOW)) === 'bad');

  // ---- the same kind of picture, from others
  m = memory();
  await receive(m.pool, 'u1', sent({ description: 'Panda' }), NOW);
  await receive(m.pool, 'u2', sent({ id: 'b'.repeat(16), description: 'Sleepy panda', data: drawing(5) }), NOW);
  await receive(m.pool, 'u2', sent({ id: 'c'.repeat(16), description: 'Sleepy panda', data: drawing(6) }), NOW);
  await receive(m.pool, 'u3', sent({ id: 'd'.repeat(16), description: 'Dragon', data: drawing(7) }), NOW);
  const panda = m.waiting.get(waitingId('u1', 'a1b2c3d4e5f6a7b8'))!;
  ok('one like it made for someone else counts, once a person; a dragon does not', panda.seen === 1 && panda.score === scoreOf(1, 0) && m.waiting.size === 4, panda);
  ok('a new picture always gets in, even one like another', m.waiting.has(waitingId('u2', 'b'.repeat(16))));

  // ---- room
  m = memory();
  for (let i = 0; i < LIMITS.perPerson; i++) m.waiting.set(`w${i}`, filler(i, { score: i === 7 ? 0 : 3 }));
  ok('a full share still takes a new picture', (await receive(m.pool, 'u1', sent({ data: drawing('z') }), NOW)) === 'ok' && m.waiting.size === LIMITS.perPerson);
  ok('...letting go the lowest scored that had its two weeks', !m.waiting.has('w7'));
  m = memory();
  for (let i = 0; i < LIMITS.perPerson; i++) m.waiting.set(`w${i}`, filler(i, { score: i === 3 ? 0 : 5, made: NOW - DAY + i }));
  await receive(m.pool, 'u1', sent({ data: drawing('y') }), NOW);
  ok('none had two weeks yet: the one waited longest goes, whatever its score', !m.waiting.has('w0') && m.waiting.has('w3'));
  m = memory();
  for (let i = 0; i < LIMITS.perPerson; i++) m.waiting.set(`w${i}`, filler(i, { uid: 'someone', score: i === 2 ? 0 : 9 }));
  await receive(m.pool, 'u1', sent({ data: drawing('x') }), NOW);
  ok('one person\'s full share is theirs to make room in', m.waiting.size === LIMITS.perPerson + 1);

  // ---- an admin decides
  m = memory();
  await receive(m.pool, 'u1', sent(), NOW);
  const w = m.waiting.get(id)!;
  ok('a decision on a version the admin did not see is refused', (await decide(m.pool, id, { approve: true, version: 'old' }, () => 'k0', NOW)).includes('newer version') && m.waiting.has(id));
  ok('approved: copied into the collection with its labels, its meaning, and linked to nobody', (await decide(m.pool, id, { approve: true, version: w.hash, labels: [' Panda ', 'panda', 'cute'], needsChange: true }, () => 'k1', NOW)) === '' && m.kept.get('k1')!.labels.join() === 'panda,cute' && m.kept.get('k1')!.needsChange && !!m.kept.get('k1')!.meaning && !('uid' in m.kept.get('k1')!) && m.waiting.size === 0 && !m.files.has(`waiting/${w.file}`), m.kept.get('k1'));
  ok('...and later versions of it are not taken, nor stored', (await receive(m.pool, 'u1', sent({ data: drawing(9), edits: 4 }), NOW + 1)) === 'decided' && m.waiting.size === 0 && ![...m.files.keys()].some((k) => k.startsWith('waiting/')));
  // a full pool: a decided picture coming again lets nothing go for it
  for (let i = 0; i < LIMITS.perPerson; i++) m.waiting.set(`w${i}`, filler(i));
  await receive(m.pool, 'u1', sent({ data: drawing(10), edits: 5 }), NOW + 2);
  ok('...and lets nothing go to make room for it', m.waiting.size === LIMITS.perPerson);
  for (let i = 0; i < LIMITS.perPerson; i++) m.waiting.delete(`w${i}`);
  await receive(m.pool, 'u1', sent({ id: 'cccccccccccccccc', data: drawing(7) }), NOW);
  const other = waitingId('u1', 'cccccccccccccccc');
  ok('an admin\'s own change is what is kept', (await decide(m.pool, other, { approve: true, version: m.waiting.get(other)!.hash, svg: drawing(8) }, () => 'k2', NOW)) === '' && new TextDecoder().decode(m.files.get('kept/k2')).includes('r="8"'));
  await receive(m.pool, 'u1', sent({ id: 'ffffffffffffffff', kind: 'painted', data: Buffer.from('RIFF0000WEBPVP8 0000').toString('base64'), description: 'Lantern' }), NOW);
  const painted = waitingId('u1', 'ffffffffffffffff');
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
  ok('a painting approved keeps the small picture the dashboard made of it', (await decide(m.pool, painted, { approve: true, version: m.waiting.get(painted)!.hash, thumb: jpeg }, () => 'k4', NOW)) === '' && m.files.has('kept/k4.thumb'));
  await receive(m.pool, 'u1', sent({ id: '9999999999999999', kind: 'painted', data: Buffer.from('RIFF0000WEBPVP8 0001').toString('base64') }), NOW);
  const another = waitingId('u1', '9999999999999999');
  ok('...and only a JPEG', (await decide(m.pool, another, { approve: true, version: m.waiting.get(another)!.hash, thumb: Buffer.from('<svg>').toString('base64') }, () => 'k5', NOW)) === '' && !m.files.has('kept/k5.thumb'));
  await receive(m.pool, 'u1', sent({ id: 'dddddddddddddddd', data: drawing(6) }), NOW);
  const third = waitingId('u1', 'dddddddddddddddd');
  ok('rejected: gone, and not taken again', (await decide(m.pool, third, { approve: false, version: m.waiting.get(third)!.hash }, () => 'k3', NOW)) === '' && !m.kept.has('k3') && (await receive(m.pool, 'u1', sent({ id: 'dddddddddddddddd', data: drawing(66) }), NOW)) === 'decided');
  await receive(m.pool, 'u9', sent({ id: 'eeeeeeeeeeeeeeee', description: 'Sleepy panda', data: drawing(77) }), NOW);
  ok('a kept picture keeps the count it came with (counting people there would link them)', m.kept.get('k1')!.seen === 0);

  // ---- what the AI finds
  const k = (id: string, description: string, labels: string[], meaning?: number[]): Kept => ({ id, kind: 'drawn', w: 1, h: 1, description, labels, needsChange: false, edits: 0, seen: 0, hash: id, ...(meaning ? { meaning } : {}) });
  m = memory();
  for (const x of [k('a', 'A sleepy panda holding a teacup', ['panda', 'tea'], [1, 0.05, 0]), k('b', 'A paper lantern glowing orange', ['lantern'], [0, 0, 1]), k('c', 'Pandas napping', [])]) m.kept.set(x.id, x);
  ok('the AI finds by meaning first, then by words', (await find(m.pool, 'sleepy panda')).map((x) => x.id).join() === 'a,c');
  ok('only a few plain words of what a picture shows are searched for', plainWords('Jane Doe 42 Elm St. sleepy-panda, jane@x.com') === 'jane doe elm st sleepy panda' && plainWords('a b ' + 'x'.repeat(30)) === '' && plainWords(5) === '');
  for (const x of [k('p1', 'A panda', [], [1, 0.02, 0]), k('p2', 'A panda too', [], [1, 0.03, 0])]) m.kept.set(x.id, x);
  m.kept.set('p2', { ...m.kept.get('p2')!, seen: 6, edits: 5 });
  const ranked = (await find(m.pool, 'panda')).map((x) => x.id);
  ok('of nearly as close, the most wanted and cared for comes first', ranked[0] === 'p2', ranked);
  ok('...and nothing for nothing', (await find(m.pool, 'rocket')).length === 0 && (await find(m.pool, '  ')).length === 0);

  // ---- the extension sends nothing (owner, 2026-12-24: the collection is not offered to the AI any more)
  const removed: string[] = [];
  let listeners = 0;
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: { id: 'x', getManifest: () => ({}), onMessage: { addListener: () => undefined } },
    storage: { local: { remove: async (k: string[]) => void removed.push(...k), get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => void listeners++ } },
  };
  const { watchPictures, SENDING } = await import('../src/background/remake');
  listeners = 0;
  watchPictures();
  await Promise.resolve();
  ok('the extension sends no pictures: nothing is watched, and what waited is let go', SENDING === false && listeners === 0 && removed.join() === 'remakeQueue,remakePausedUntil', [listeners, removed]);
  watchPictures(true);
  ok('...and turned on again, new pictures are watched as before', listeners === 1, listeners);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
