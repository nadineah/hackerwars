import { getFirestore } from 'firebase-admin/firestore';
import { DEV_EXTENSION_ID } from './extension-id';
import { firestoreDb, memoryDb, type Db } from './db';
import { adminApp } from './firebase-admin';

const KEY = Symbol.for('webwhimsy.db');
type G = typeof globalThis & { [KEY]?: Db };

function open(): Db {
  // in development without the emulator, everything is forgotten when the site stops
  if (process.env.NODE_ENV !== 'production' && !process.env.FIRESTORE_EMULATOR_HOST) return memoryDb();
  const fs = getFirestore(adminApp());
  fs.settings({ ignoreUndefinedProperties: true });
  return firestoreDb(fs);
}

/** The library's database (opened once per process, even across Next.js hot reloads). */
export const db = (): Db => ((globalThis as G)[KEY] ??= open());

export const siteUrl = (): string => (process.env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

const list = (v: string | undefined): string[] => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/**
 * Browser-extension ids allowed to talk to this site (and that this site tells visitors to talk to). The development
 * id only outside production: its key is public in the repo, so anyone could load an extension with that id.
 */
export const extensionIds = (): string[] => [...new Set([...list(process.env.EXTENSION_IDS), ...(process.env.NODE_ENV === 'production' ? [] : [DEV_EXTENSION_ID])])];
