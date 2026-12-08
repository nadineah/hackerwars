import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp } from 'firebase-admin/app';
import { firestoreDb, memoryDb, type Db, type Table, type Tables } from '../../web/src/lib/db';

/** The library's database for a test: in memory, or (FIRESTORE_EMULATOR_HOST set) the real thing on this computer. */
export interface TestDb extends Db {
  put<N extends Table>(table: N, doc: Tables[N]): unknown;
  drop(table: Table): unknown;
}
export function testDb(): TestDb {
  if (!process.env.FIRESTORE_EMULATOR_HOST) return memoryDb();
  const fs = getFirestore(initializeApp({ projectId: `demo-${process.pid}` }));
  return {
    ...firestoreDb(fs),
    put: (table, doc) => fs.collection(table).doc(doc.id).set(doc),
    drop: (table) => fs.recursiveDelete(fs.collection(table)),
  };
}
