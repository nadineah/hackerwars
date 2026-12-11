/**
 * The API keys. They live in the extension's own IndexedDB, which only its pages and worker can open: content scripts
 * (one runs on every site) can read all of chrome.storage.local, so the keys are never kept there.
 * Without IndexedDB (the tests) they are kept in memory.
 */
export interface Keys {
  apiKey: string;
  openaiKey: string;
  /** Gemini (the design engine, development builds: docs/engine/GEMINI.md). */
  geminiKey: string;
}
export const KEY_FIELDS = ['apiKey', 'openaiKey', 'geminiKey'] as const;

const DB = 'whimsyweb';
const STORE = 'secrets';
const ID = 'keys';
const memory: Partial<Keys> = {};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function inStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
    });
  } finally {
    db.close();
  }
}

export async function readKeys(): Promise<Keys> {
  const got: Partial<Keys> = typeof indexedDB === 'undefined' ? memory : ((await inStore('readonly', (s) => s.get(ID))) ?? {});
  return { apiKey: got.apiKey ?? '', openaiKey: got.openaiKey ?? '', geminiKey: got.geminiKey ?? '' };
}

/**
 * Changes only the keys given, reading and writing in ONE transaction: two saves at once (the panel and the worker)
 * are done one after the other, and neither puts back a key the other just changed.
 */
export async function writeKeys(patch: Partial<Keys>, opts: { onlyUnset?: boolean } = {}): Promise<void> {
  // onlyUnset: a key moved in from old settings never replaces one saved since (whichever runs first, saving wins)
  const merge = (cur: Partial<Keys>): Partial<Keys> => (opts.onlyUnset ? { ...patch, ...cur } : { ...cur, ...patch });
  if (typeof indexedDB === 'undefined') {
    Object.assign(memory, merge({ ...memory }));
    return;
  }
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const req = store.get(ID);
      req.onsuccess = () => store.put(merge((req.result as Partial<Keys> | undefined) ?? {}), ID);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
