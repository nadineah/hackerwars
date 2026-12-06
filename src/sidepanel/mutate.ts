import type { MutateMessage } from '../shared/types';

/** What a write can answer, depending on the action. */
export type MutateResult = {
  designId?: string;
  conversationId?: string;
  name?: string;
  token?: string;
  version?: number;
  conflict?: unknown;
  edits?: unknown;
  editsVersion?: number;
  preview?: string;
  reason?: string;
  cleared?: number;
};

/** All writes go through the background worker's serialized queue. Throws when it could not be done. */
export async function mutate(host: string, m: { action: string } & Record<string, unknown>): Promise<MutateResult> {
  const res = (await chrome.runtime.sendMessage({ type: 'ww:mutate', host, ...m } as MutateMessage)) as ({ ok: boolean; error?: string } & MutateResult) | undefined;
  if (!res?.ok) throw new Error(res?.error ?? 'Could not save the change.');
  return res;
}
