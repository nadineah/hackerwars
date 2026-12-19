import { AiFailure, redact, statusFailure } from '../shared/failure';
import { wordsFor } from './account';

/**
 * Asking a provider (or our server) so that it always ends: a passing fault is asked again a couple of times with a
 * wait in between, an answer that never comes is given up on, one that breaks off is said to have broken off, and an
 * error status becomes a failure in words (shared/failure.ts).
 */

/** How long to wait before each new try when the API says nothing (it may say, with retry-after). */
export const RETRY_WAITS_MS = [1_000, 4_000];
/** No first word of an answer within `headMs`, or nothing more of one for `idleMs`: given up on. */
export const TIMEOUTS = { headMs: 240_000, idleMs: 120_000 };

/** Answers that mean "busy, try again soon": rate limited, overloaded (529) or a passing server fault. */
const BUSY = new Set([429, 500, 502, 503, 504, 529]);

/** Waits, unless the request is stopped first. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stopped = () => reject(signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));
    if (signal?.aborted) return stopped();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), stopped()), { once: true });
  });
}

/** Our server passing on a provider's own error (which it does not charge for), not one of its own refusals or faults. */
const passedOn = (res: Response): Promise<boolean> =>
  typeof res.clone !== 'function' ? Promise.resolve(false) : res.clone().json().then((d: unknown) => !!d && typeof d === 'object' && (d as { code?: unknown }).code === undefined && typeof (d as { error?: unknown }).error === 'object', () => false);

/**
 * Asks, and again a couple of times when the answer is "busy" or (straight to a provider) there was no answer at all:
 * one brief overload or a moment without a connection does not throw away the work and tokens spent so far. Always
 * before anything of an answer has been read. Through our server (`viaServer`) only a provider's own busy answer that
 * it passed on is asked again: a request that got no answer may still have arrived and been paid for, and our server's
 * refusals and faults are final, so none of those is ever asked twice.
 */
export async function patiently(send: () => Promise<Response>, signal?: AbortSignal, opts: { viaServer?: boolean } = {}): Promise<Response> {
  for (let i = 0; ; i++) {
    let res: Response;
    try {
      res = await send();
    } catch (e) {
      const noAnswer = e instanceof TypeError || (e instanceof Error && e.name !== 'AbortError' && !(e instanceof AiFailure) && /fetch|network/i.test(e.message));
      if (signal?.aborted || opts.viaServer || !noAnswer || i >= RETRY_WAITS_MS.length) throw e;
      await wait(RETRY_WAITS_MS[i], signal);
      continue;
    }
    if (!BUSY.has(res.status) || i >= RETRY_WAITS_MS.length) return res;
    if (opts.viaServer && !(await passedOn(res))) return res;
    const asked = Number(res.headers?.get?.('retry-after'));
    await wait(asked > 0 ? Math.min(asked * 1000, 30_000) : RETRY_WAITS_MS[i], signal);
  }
}

/** An error status as a failure in words. Our server's own words for the person are used as they are; a provider's are only looked at. */
export async function failed(provider: string, res: Response, viaServer: boolean): Promise<AiFailure> {
  let ours = '';
  let detail = '';
  try {
    const body = (await res.json()) as { code?: unknown; resets?: unknown; message?: unknown; error?: { message?: unknown } } | null;
    ours = wordsFor(body?.code, body?.resets);
    detail = String(body?.error?.message ?? body?.message ?? '');
  } catch {
    /* no body that can be read */
  }
  if (viaServer && ours) return new AiFailure('refused', ours, res.status);
  if (detail) console.warn(`Web Whimsy: ${provider} answered ${res.status}: ${redact(detail).slice(0, 300)}`);
  // (through our server a refused key is never the person's: it is our server's trouble)
  const f = statusFailure(provider, res.status, detail, !viaServer);
  return viaServer && (f.kind === 'key' || f.kind === 'credit') ? new AiFailure('trouble', undefined, res.status) : f;
}

export interface Watch {
  /** Stops with the request, or when no answer comes in time. */
  signal: AbortSignal;
  /** The answer, read through the watch: every piece of it shows it is still coming. */
  wrap(res: Response): Response;
  done(): void;
}

/**
 * Watches one request: given up on (with a failure that says so) when the first word of an answer takes longer than
 * TIMEOUTS.headMs, or nothing more of it comes for TIMEOUTS.idleMs. An answer that breaks off part way is said to have
 * broken off. `parent`: the person's own Stop.
 */
export function watchdog(parent?: AbortSignal): Watch {
  const c = new AbortController();
  const stopped = () => c.abort(parent?.reason instanceof Error ? parent.reason : new DOMException('Aborted', 'AbortError'));
  if (parent?.aborted) stopped();
  else parent?.addEventListener('abort', stopped, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => c.abort(new AiFailure('slow')), ms);
  };
  arm(TIMEOUTS.headMs);
  return {
    signal: c.signal,
    wrap(res) {
      if (typeof res.body?.getReader !== 'function') {
        clearTimeout(timer);
        return res;
      }
      arm(TIMEOUTS.idleMs);
      const reader = res.body.getReader();
      // (stopped, or given up on: reading ends there and then, whether or not the connection notices)
      const over = new Promise<never>((_, reject) => {
        const end = () => reject(c.signal.reason);
        if (c.signal.aborted) end();
        else c.signal.addEventListener('abort', end, { once: true });
      });
      over.catch(() => undefined);
      const body = new ReadableStream<Uint8Array>({
        async pull(ctl) {
          try {
            const { done, value } = await Promise.race([reader.read(), over]);
            if (done) return ctl.close();
            arm(TIMEOUTS.idleMs);
            ctl.enqueue(value);
          } catch (e) {
            // stopped, or given up on: said as that; anything else is the connection
            ctl.error(c.signal.aborted ? c.signal.reason : e instanceof AiFailure ? e : new AiFailure('cut'));
            void reader.cancel().catch(() => undefined);
          }
        },
        cancel: (reason) => reader.cancel(reason),
      });
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    },
    done() {
      clearTimeout(timer);
      parent?.removeEventListener('abort', stopped);
    },
  };
}

/** Runs one request under a watch. */
export async function watched<T>(parent: AbortSignal | undefined, work: (watch: Watch) => Promise<T>): Promise<T> {
  const watch = watchdog(parent);
  try {
    return await work(watch);
  } catch (e) {
    // (given up on: the fetch rejects with whatever the watch stopped it with, or with a plain abort)
    if (watch.signal.aborted && !parent?.aborted && watch.signal.reason instanceof AiFailure) throw watch.signal.reason;
    throw e;
  } finally {
    watch.done();
  }
}
