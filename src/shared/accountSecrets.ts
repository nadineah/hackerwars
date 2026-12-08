/** Who is signed in to Web Whimsy, kept where only the extension can read it (see secrets.ts: content scripts can read chrome.storage). */
export interface SignedIn {
  uid: string;
  email: string;
  refreshToken: string;
}

const DB = 'whimsyweb-account';
const STORE = 'account';
const ID = 'me';
let memory: SignedIn | null = null;

async function inStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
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

export const readSignedIn = async (): Promise<SignedIn | null> => (typeof indexedDB === 'undefined' ? memory : ((await inStore<SignedIn | undefined>('readonly', (s) => s.get(ID))) ?? null));

export async function writeSignedIn(me: SignedIn | null): Promise<void> {
  if (typeof indexedDB === 'undefined') memory = me;
  else if (me) await inStore('readwrite', (s) => s.put(me, ID));
  else await inStore('readwrite', (s) => s.delete(ID));
}
