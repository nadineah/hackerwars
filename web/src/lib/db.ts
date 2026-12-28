import { FieldValue, type Firestore, type Query } from 'firebase-admin/firestore';
import type { ClaimDoc, Collection, CollectionReport, GoneTheme, Account, AdminAction, AdminNote, Alert, CheckRun, ModerationCache, Notice, Privilege, ReviewAsset, Submission, Config, CopyrightCase, InboxMessage, InboxSync, Count, Customer, DayDoc, Hit, Incident, IncidentLog, JourneyDoc, Media, Person, Picture, RefusedPicture, Report, Save, ModLog, TakenDown, Task, Theme, Version, Pointer, RemakeWaiting, Waiting, EmailChange, WebSession } from './tables';

/**
 * What the library keeps: Firestore online (next to the accounts and the admin's settings, which it only reads), and
 * memory in the tests, which keeps to the same rules. Whole documents are read and written; the typing is by collection.
 */
export interface Tables {
  people: Person;
  emailChanges: EmailChange;
  /** username -> person, slug -> theme: so that each is only taken once. */
  names: Pointer;
  slugs: Pointer;
  themes: Theme;
  versions: Version;
  media: Media;
  pictures: Picture;
  refusedPictures: RefusedPicture;
  saves: Save;
  /** Themes bundled by their maker (repo/collections.ts); collectionSlugs: slug -> collection. */
  collections: Collection;
  collectionSlugs: Pointer;
  collectionReports: CollectionReport;
  reports: Report;
  modLog: ModLog;
  takenDown: TakenDown;
  /** Child safety (lib/safety). */
  incidents: Incident;
  incidentLog: IncidentLog;
  /** Copyright (DMCA) cases (repo/copyright.ts), and the owner's tasks and reminders (repo/tasks.ts). */
  copyrightCases: CopyrightCase;
  tasks: Task;
  /** Business email, read from Zoho (lib/inbox): viewing only. */
  inbox: InboxMessage;
  inboxSync: InboxSync;
  /** Theme review (lib/review): submissions and their checks, pictures made for review, and what admins did. */
  submissions: Submission;
  checkRuns: CheckRun;
  reviewAssets: ReviewAsset;
  moderationCache: ModerationCache;
  privileges: Privilege;
  adminActions: AdminAction;
  adminNotes: AdminNote;
  notices: Notice;
  /** "rev": changes whenever the gallery does. */
  gallery: Pointer;
  counts: Count;
  /** The server's own (server/src); written here only to suspend someone, or delete their account. */
  accounts: Account;
  claims: ClaimDoc;
  /** Themes that were public and are gone (repo/gone.ts). */
  goneThemes: GoneTheme;
  customers: Customer;
  waitlist: Waiting;
  remakeWaiting: RemakeWaiting;
  days: DayDoc;
  alerts: Alert;
  journeys: JourneyDoc;
  hits: Hit;
  config: Config;
  /** Signed-in browsers (lib/auth.ts). */
  webSessions: WebSession;
}
export type Table = keyof Tables;
/** One equality, membership or "later than" test. Several in one search need an index Firestore does not make by itself. */
export type Where<T> = [keyof T & string, '==' | 'array-contains' | '>', unknown];

export interface Reads {
  get<N extends Table>(table: N, id: string): Promise<Tables[N] | null>;
  many<N extends Table>(table: N, ids: string[]): Promise<Map<string, Tables[N]>>;
  find<N extends Table>(table: N, where: Where<Tables[N]> | null, opts?: { newest?: keyof Tables[N] & string; limit?: number }): Promise<Tables[N][]>;
}
/** All of it happens, or none. Everything is searched for first and written last; `fn` may run more than once. */
export interface Tx extends Reads {
  set<N extends Table>(table: N, doc: Tables[N]): void;
  remove(table: Table, id: string): void;
}
export interface Db extends Reads {
  tx<T>(fn: (t: Tx) => Promise<T>): Promise<T>;
  /** Deletes a document and everything kept under it. */
  wipe(table: Table, id: string): Promise<void>;
  /** Adds to a day's numbers (lib/stats.ts). */
  bump(day: string, by: { checks?: number; n?: Record<string, number> }): Promise<void>;
}

/** Goes through however many documents there are, some at a time, each some all or nothing. `fn` must change or remove them, so that they are not found again; what it gives back is done once they have been. */
export async function inParts<N extends Table>(db: Db, table: N, where: Where<Tables[N]>, fn: (t: Tx, docs: Tables[N][]) => Promise<void | (() => Promise<void>)>): Promise<void> {
  for (let more = true; more; ) {
    const then = await db.tx(async (t) => {
      const docs = await t.find(table, where, { limit: 100 });
      more = docs.length > 0;
      return more ? fn(t, docs) : undefined;
    });
    await then?.();
  }
}

export const newId = (): string => crypto.randomUUID();

type Write = { table: Table; id: string; doc: Tables[Table] | null };

/** Writes wait until the end; reading one document again gives what was written. */
function writer(reads: Reads): { t: Tx; writes: Map<string, Write> } {
  const writes = new Map<string, Write>();
  const key = (table: Table, id: string) => `${table}/${id}`;
  const t: Tx = {
    async get(table, id) {
      const w = writes.get(key(table, id));
      return w ? (w.doc as never) : reads.get(table, id);
    },
    async many(table, ids) {
      const found = new Map<string, never>();
      for (const id of new Set(ids)) {
        const doc = await t.get(table, id);
        if (doc) found.set(id, doc as never);
      }
      return found;
    },
    find(table, where, opts) {
      for (const w of writes.values()) if (w.table === table) throw new Error(`"${table}" is searched after it was written to`);
      return reads.find(table, where, opts);
    },
    set: (table, doc) => void writes.set(key(table, doc.id), { table, id: doc.id, doc }),
    remove: (table, id) => void writes.set(key(table, id), { table, id, doc: null }),
  };
  return { t, writes };
}

/** (ids come from visitors, and Firestore will not even look for these) */
const possible = (id: string): boolean => id.length > 0 && id.length < 500 && !/\/|^\.\.?$|^__.*__$/.test(id);

export function firestoreDb(fs: Firestore): Db {
  const search = (table: Table, where: Where<never> | null, opts: { newest?: string; limit?: number } = {}): Query => {
    let q: Query = fs.collection(table);
    if (where) q = q.where(where[0], where[1], where[2]);
    if (opts.newest) q = q.orderBy(opts.newest, 'desc');
    return opts.limit ? q.limit(opts.limit) : q;
  };
  const reads: Reads = {
    get: async (table, id) => {
      if (!possible(id)) return null;
      const d = await fs.collection(table).doc(id).get();
      return d.exists ? ({ ...d.data(), id } as never) : null;
    },
    many: async (table, ids) => {
      const want = [...new Set(ids)].filter(possible);
      const docs = want.length ? await fs.getAll(...want.map((id) => fs.collection(table).doc(id))) : [];
      return new Map(docs.filter((d) => d.exists).map((d) => [d.id, { ...d.data(), id: d.id } as never]));
    },
    find: async (table, where, opts) => (await search(table, where as Where<never> | null, opts).get()).docs.map((d) => ({ ...d.data(), id: d.id }) as never),
  };
  return {
    ...reads,
    wipe: (table, id) => fs.recursiveDelete(fs.collection(table).doc(id)),
    bump: async (day, { checks, n }) => {
      const more = { ...(checks ? { checks: FieldValue.increment(checks) } : {}), ...(n ? { n: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, FieldValue.increment(v)])) } : {}) };
      await fs.collection('days').doc(day).set(more, { merge: true });
    },
    tx: (fn) =>
      fs.runTransaction(async (ft) => {
        const { t, writes } = writer({
          get: async (table, id) => {
            if (!possible(id)) return null;
            const d = await ft.get(fs.collection(table).doc(id));
            return d.exists ? ({ ...d.data(), id } as never) : null;
          },
          many: reads.many, // (the writer asks one by one)
          find: async (table, where, opts) => (await ft.get(search(table, where as Where<never> | null, opts))).docs.map((d) => ({ ...d.data(), id: d.id }) as never),
        });
        const result = await fn(t);
        for (const w of writes.values()) {
          const ref = fs.collection(w.table).doc(w.id);
          if (w.doc) ft.set(ref, w.doc);
          else ft.delete(ref);
        }
        return result;
      }),
  };
}

/** For the tests, and for development without the emulator. */
export function memoryDb(): Db & { put<N extends Table>(table: N, doc: Tables[N]): void; drop(table: Table, id?: string): void } {
  const tables = new Map<string, Map<string, Tables[Table]>>();
  const of = (table: Table) => tables.get(table) ?? (tables.set(table, new Map()), tables.get(table)!);
  const copy = <T>(x: T): T => structuredClone(x);
  const reads: Reads = {
    get: async (table, id) => copy((of(table).get(id) ?? null) as never),
    many: async (table, ids) => new Map([...new Set(ids)].flatMap((id) => (of(table).has(id) ? [[id, copy(of(table).get(id)) as never] as const] : []))),
    find: async (table, where, opts = {}) => {
      let rows = [...of(table).values()] as unknown as Record<string, unknown>[];
      if (where) {
        const [field, op, value] = where;
        rows = rows.filter((r) => (op === '==' ? r[field] === value : op === '>' ? Number(r[field]) > Number(value) : Array.isArray(r[field]) && (r[field] as unknown[]).includes(value)));
      }
      const { newest } = opts;
      if (newest) rows = rows.map((r, i) => ({ r, i })).sort((a, b) => Number(b.r[newest]) - Number(a.r[newest]) || b.i - a.i).map((x) => x.r);
      return copy(rows.slice(0, opts.limit ?? Infinity)) as never;
    },
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    ...reads,
    wipe: async (table, id) => void of(table).delete(id),
    bump: async () => undefined,
    tx(fn) {
      const mine = last.then(async () => {
        const { t, writes } = writer(reads);
        const result = await fn(t);
        for (const w of writes.values()) {
          if (w.doc) of(w.table).set(w.id, copy(w.doc));
          else of(w.table).delete(w.id);
        }
        return result;
      });
      last = mine.catch(() => undefined);
      return mine;
    },
    put: (table, doc) => void of(table).set(doc.id, copy(doc)),
    drop: (table, id) => void (id ? of(table).delete(id) : of(table).clear()),
  };
}
