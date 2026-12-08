import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import { dataDir, pictureBucket } from '../files';
import { adminApp } from '../firebase-admin';

/**
 * Where material is locked away: written once, never shown, and read only to send it to NCMEC. Nothing here makes an
 * address, a preview or a copy of it. It belongs in a storage bucket of its own that only the safety worker can read
 * (docs/child-safety.md); until there is one, it goes to a part of the ordinary bucket that no page or app can reach.
 */
export const hasOwnBucket = (): boolean => !!process.env.EVIDENCE_BUCKET;
const online = (): boolean => !!process.env.K_SERVICE;
const ID = /^[0-9a-f-]{8,64}$/;
const NAME = /^[a-z0-9.-]{1,100}$/;

function checked(incidentId: string, name: string): string {
  if (!ID.test(incidentId) || !NAME.test(name) || name.includes('..')) throw new Error('not an evidence name');
  return `${incidentId}/${name}`;
}
const remote = (p: string) => (process.env.EVIDENCE_BUCKET ? getStorage(adminApp()).bucket(process.env.EVIDENCE_BUCKET).file(p) : pictureBucket().file(`quarantine/${p}`));
const local = (p: string): string => path.join(dataDir(), 'quarantine', p);

/** Locks something away. What is there already is never overwritten. */
export async function lockAway(incidentId: string, name: string, data: Buffer): Promise<void> {
  const p = checked(incidentId, name);
  if (!online()) {
    mkdirSync(path.dirname(local(p)), { recursive: true });
    if (!existsSync(local(p))) writeFileSync(local(p), data);
    return;
  }
  try {
    // (no picture type: nothing makes a thumbnail of it)
    await remote(p).save(data, { contentType: 'application/octet-stream', resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
  } catch (e) {
    if ((e as { code?: unknown }).code !== 412) throw e; // (412: it is there already)
  }
}

/** For the report to NCMEC, and looking for known material. */
export async function takeOut(incidentId: string, name: string): Promise<Buffer> {
  const p = checked(incidentId, name);
  return online() ? (await remote(p).download())[0] : readFileSync(local(p));
}

/** For good, once it may be (incidents.ts decides that). */
export async function destroy(incidentId: string, names: string[]): Promise<void> {
  for (const p of names.map((n) => checked(incidentId, n))) {
    if (online()) await remote(p).delete({ ignoreNotFound: true });
    else rmSync(local(p), { force: true });
  }
}
