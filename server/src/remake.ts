import { applicationDefault } from 'firebase-admin/app';
import { FieldPath, FieldValue, Timestamp, type DocumentSnapshot, type Firestore, type Query } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { textCost } from './core/money';
import type { Cursor, Kept, Pool, Waiting } from './core/remake';
import { dayOf } from './core/stats';
import type { Store } from './core/store';

/**
 * Remake's pictures (core/remake.ts): what waits and what is kept in Firestore (remakeWaiting, remakeKept), the pictures
 * themselves in Cloud Storage (remake/...), and which were decided (remakeDecided, forgotten after a year by itself).
 * What a description means comes from Google's text embeddings (Vertex AI), on the project's own Google bill.
 */
const KEPT_STALE_MS = 5 * 60_000;
const YEAR = 365 * 24 * 3_600_000;
const EMBEDDING_MODEL = 'text-embedding-005';
const SORTS = { score: 'score', seen: 'seen', edits: 'edits', newest: 'at' } as const;

/** A document's own fields, with what it means as plain numbers. */
function read<T extends { id: string; meaning?: number[] }>(d: DocumentSnapshot): T | null {
  if (!d.exists) return null;
  const { meaning, ...data } = d.data() as Record<string, unknown>;
  // (a stored vector: firebase-admin does not name its class)
  const vector = meaning as { toArray?: () => number[] } | undefined;
  return { ...data, id: d.id, ...(typeof vector?.toArray === 'function' ? { meaning: vector.toArray() } : {}) } as T;
}
/** What is written: its id is the document's own; what it means, as a vector Firestore can search. */
function written(x: { id: string; meaning?: number[] }): Record<string, unknown> {
  const { id: _id, meaning, ...rest } = x;
  return { ...rest, ...(meaning?.length ? { meaning: FieldValue.vector(meaning) } : {}) };
}

export function firestorePool(db: Firestore, store: Store, warn: (m: string) => void): Pool & { setCollecting(on: boolean): Promise<void> } {
  const waiting = db.collection('remakeWaiting');
  const kept = db.collection('remakeKept');
  const decided = db.collection('remakeDecided');
  const bucket = () => getStorage().bucket();
  const path = (where: 'waiting' | 'kept', key: string) => `remake/${where}/${key}`;
  let all: { at: number; value: Promise<Kept[]> } | null = null;
  const fresh = () => void (all = null);
  let meaningWarned = false;
  const whose = (uid?: string): Query => (uid === undefined ? waiting : waiting.where('uid', '==', uid));

  return {
    collecting: async () => (await db.collection('config').doc('remake').get()).get('collect') === true,
    setCollecting: async (on) => void (await db.collection('config').doc('remake').set({ collect: on }, { merge: true })),
    tally: (what, from, length) => store.count(what, from, length),

    meaning: async (text) => {
      try {
        const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
        const token = (await applicationDefault().getAccessToken()).access_token;
        const r = await fetch(`https://us-central1-aiplatform.googleapis.com/v1/projects/${project}/locations/us-central1/publishers/google/models/${EMBEDDING_MODEL}:predict`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ instances: [{ content: text.slice(0, 2000), task_type: 'SEMANTIC_SIMILARITY' }] }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!r.ok) throw new Error(`Vertex AI answered ${r.status}`);
        const values = ((await r.json()) as { predictions?: { embeddings?: { values?: number[] } }[] }).predictions?.[0]?.embeddings?.values;
        return Array.isArray(values) && values.length ? values : null;
      } catch (e) {
        // (said once: until Vertex AI is turned on for the project, only words are matched)
        if (!meaningWarned) warn(`remake: no text embeddings (${e instanceof Error ? e.message : String(e)})`);
        meaningWarned = true;
        return null;
      }
    },

    waiting: async (id) => read<Waiting>(await waiting.doc(id).get()),
    isDecided: async (id) => (await decided.doc(id).get()).exists,
    update: (id, fn) =>
      db.runTransaction(async (t) => {
        const [now, was] = await Promise.all([t.get(waiting.doc(id)), t.get(decided.doc(id))]);
        const cur = read<Waiting>(now);
        const next = fn(cur, was.exists);
        if (next === 'keep') return cur;
        if (next === null) t.delete(waiting.doc(id));
        else t.set(waiting.doc(id), written(next));
        return next;
      }),
    count: async (uid) => (await whose(uid).count().get()).data().count,
    lowest: async (uid, most) => (await whose(uid).orderBy('score').orderBy('made').limit(most).get()).docs.map((d) => read<Waiting>(d)!),
    oldest: async (uid) => {
      const found = await whose(uid).orderBy('made').limit(1).get();
      return found.empty ? null : read<Waiting>(found.docs[0]);
    },
    nearest: async (meaning, where, most) => {
      const found = await (where === 'kept' ? kept : waiting).findNearest({ vectorField: 'meaning', queryVector: meaning, limit: most, distanceMeasure: 'COSINE', distanceResultField: 'distance' }).get();
      return found.docs.map((d) => ({ item: read<Waiting & Kept>(d)!, distance: Number(d.get('distance')) }));
    },

    saveFile: async (where, key, file, type) => void (await bucket().file(path(where, key)).save(Buffer.from(file), { contentType: type, resumable: false })),
    file: async (where, key) => {
      const [buf] = await bucket().file(path(where, key)).download().catch(() => [null]);
      return buf ? new Uint8Array(buf) : null;
    },
    deleteFile: async (where, key) => void (await bucket().file(path(where, key)).delete({ ignoreNotFound: true })),

    decide: (id, hash, now, keep) =>
      db
        .runTransaction(async (t) => {
          const cur = read<Waiting>(await t.get(waiting.doc(id)));
          if (!cur) return 'gone' as const;
          if (cur.hash !== hash) return 'changed' as const;
          t.set(decided.doc(id), { gone: Timestamp.fromMillis(now + YEAR) });
          t.delete(waiting.doc(id));
          if (keep) t.set(kept.doc(keep.id), written(keep));
          return '' as const;
        })
        .finally(fresh),

    kept: () => {
      if (!all || Date.now() - all.at > KEPT_STALE_MS) {
        const value = kept.get().then((s) => s.docs.map((d) => read<Kept>(d)!));
        all = { at: Date.now(), value };
        value.catch(fresh);
      }
      return all.value;
    },
    change: async (id, k) => {
      const { id: _id, meaning, ...rest } = k;
      await kept.doc(id).update({ ...rest, ...(meaning?.length ? { meaning: FieldValue.vector(meaning) } : {}) });
      fresh();
    },
    unkeep: async (id) => {
      await kept.doc(id).delete();
      await bucket().file(path('kept', id)).delete({ ignoreNotFound: true });
      await bucket().file(path('kept', `${id}.thumb`)).delete({ ignoreNotFound: true });
      fresh();
    },

    list: async (queue, sort, after) => {
      const field = SORTS[sort];
      let q: Query = waiting.where('queue', '==', queue).orderBy(field, 'desc').orderBy(FieldPath.documentId()).limit(60);
      // where the last page ended, as values: a picture that left meanwhile does not start it over
      if (after) q = q.startAfter(after.v, after.id);
      const items = (await q.get()).docs.map((d) => read<Waiting>(d)!);
      const last = items[items.length - 1];
      return { items, next: items.length === 60 && last ? ({ v: Number(last[field]), id: last.id } as Cursor) : null };
    },
  };
}

/**
 * The Studio's AI: an admin asks for a change to a drawing, Claude makes it. Paid by Web Whimsy (counted as the day's
 * spending, under "remake studio"), never by anyone's allowance.
 */
export async function studioEdit(key: string, store: Store, svg: unknown, ask: unknown, now: number): Promise<{ svg: string } | { error: string }> {
  if (typeof svg !== 'string' || !/^<svg[\s>]/i.test(svg.trim()) || svg.length > 300_000) return { error: 'That is not a drawing.' };
  if (typeof ask !== 'string' || !ask.trim() || ask.length > 2000) return { error: 'Say what to change.' };
  const model = 'claude-sonnet-5-5';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 20_000,
      system: 'You change SVG drawings as asked, keeping everything else exactly as it is (its size, viewBox, style and the parts not mentioned). Answer with the whole changed SVG only: no words, no code fences. Never add scripts, links, images or anything from outside the drawing.',
      messages: [{ role: 'user', content: `The drawing:\n${svg}\n\nThe change: ${ask.trim()}` }],
    }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!r.ok) return { error: `The AI could not do it just now (${r.status}).` };
  const body = (await r.json()) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
  const u = body.usage ?? {};
  await store.addSpend(dayOf(now), 'remake-studio', 'remake studio', textCost(model, { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: 0, cacheWrite: 0 }), { admin: true });
  const text = (body.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  const found = /<svg[\s>][\s\S]*<\/svg>/i.exec(text)?.[0];
  return found ? { svg: found } : { error: 'The AI did not answer with a drawing.' };
}
