import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { AppError } from './validation';

/** What a form action returns to the page: a message to show, never a thrown stack trace. */
export type ActionState = { error?: string; ok?: string; field?: string } | null;

/**
 * Runs an action body and turns expected, user-facing failures (AppError) into a message. Anything
 * unexpected is logged on the server and shown generically, so internals are never leaked.
 */
export async function guard(fn: () => Promise<ActionState | void> | ActionState | void): Promise<ActionState> {
  try {
    return (await fn()) ?? null;
  } catch (e) {
    if (e instanceof AppError) return { error: e.message, field: e.field };
    // Next.js implements redirect() by throwing; let those through.
    if (e && typeof e === 'object' && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_')) throw e;
    console.error('[action error]', e);
    return { error: 'Something went wrong on our side. Please try again.' };
  }
}

/**
 * The visitor's address from X-Forwarded-For. Each proxy adds the address it was reached from at the END, so only
 * the last entries are written by our own proxies: the first ones are whatever the visitor sent, and could be made
 * up to get around a limit. TRUSTED_PROXY_HOPS is how many proxies are in front of the site (default 1).
 */
export function forwardedIp(forwardedFor: string | null, hopsSetting = process.env.TRUSTED_PROXY_HOPS): string {
  const hops = Math.max(1, Math.floor(Number(hopsSetting)) || 1);
  const entries = (forwardedFor ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return entries[entries.length - hops] ?? '';
}

/** The visitor's address. Not stored, unless what they upload has to be reported (safety/). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  // (Firebase Hosting says who asked)
  return (process.env.K_SERVICE && h.get('fastly-client-ip')) || forwardedIp(h.get('x-forwarded-for')) || h.get('x-real-ip') || '';
}

/** A stable, non-reversible key for rate limiting anonymous visitors. */
export async function clientKey(): Promise<string> {
  const ip = (await clientIp()) || 'unknown';
  return createHash('sha256').update(`${ip}|${process.env.AUTH_SECRET ?? 'dev'}`).digest('hex').slice(0, 24);
}

export const str = (fd: FormData, key: string): string => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};
