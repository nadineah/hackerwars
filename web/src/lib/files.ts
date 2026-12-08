import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import { adminApp, PROJECT } from './firebase-admin';

/** Where uploaded pictures are kept: Firebase Storage online, a folder in development and the tests. */
export const dataDir = (): string => path.resolve(process.env.DATA_DIR || './data');
const online = (): boolean => !!process.env.K_SERVICE;
export const pictureBucket = () => getStorage(adminApp()).bucket(process.env.PICTURES_BUCKET || `${PROJECT}.firebasestorage.app`);
const bucketFile = (id: string) => pictureBucket().file(`uploads/${id}.webp`);
const diskFile = (id: string): string => path.join(dataDir(), 'uploads', `${id}.webp`);
const ID = /^[0-9a-f-]{36}$/;

export async function putFile(id: string, data: Buffer): Promise<void> {
  if (!ID.test(id)) throw new Error('not a file id');
  if (online()) return bucketFile(id).save(data, { contentType: 'image/webp', resumable: false });
  mkdirSync(path.dirname(diskFile(id)), { recursive: true });
  writeFileSync(diskFile(id), data);
}

export async function getFile(id: string): Promise<Buffer | null> {
  if (!ID.test(id)) return null;
  try {
    return online() ? (await bucketFile(id).download())[0] : readFileSync(diskFile(id));
  } catch {
    return null;
  }
}

/** Best effort: what is left behind cannot be reached by anyone. */
export async function removeFiles(ids: string[]): Promise<void> {
  await Promise.all(
    ids.filter((id) => ID.test(id)).map(async (id) => {
      try {
        if (online()) await bucketFile(id).delete({ ignoreNotFound: true });
        else rmSync(diskFile(id), { force: true });
      } catch (e) {
        console.error('[files] could not delete', id, e instanceof Error ? e.message : e);
      }
    }),
  );
}
