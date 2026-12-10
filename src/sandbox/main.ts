/**
 * The extension's sandbox page (public/sandbox.html, listed as a sandbox in the manifest): it runs the AI's picture
 * generator in a Worker (worker.ts) and answers its parent, the offscreen document, with the SVG. The sandbox's own
 * policy allows no network, no images and no styles, and the page has no extension APIs. Each script gets a Worker of its
 * own, ended as soon as it answers (or runs too long): a script that posts an answer itself and keeps running is stopped
 * all the same, and nothing it left behind reaches the next one.
 */
import { GENERATE_LIMITS, generatorWorker } from './worker';

interface Ask { id: number; code: string }
const fresh = (): Worker => {
  const url = URL.createObjectURL(new Blob([`(${generatorWorker.toString()})()`], { type: 'text/javascript' }));
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
};

/** One script at a time: a queue, so each answer is for the script that asked. */
let chain: Promise<void> = Promise.resolve();
function generate(ask: Ask): Promise<{ id: number; ok: boolean; svg?: string; error?: string }> {
  const turn = chain.then(
    () =>
      new Promise<{ id: number; ok: boolean; svg?: string; error?: string }>((done) => {
        if (typeof ask.code !== 'string' || !ask.code.trim()) return done({ id: ask.id, ok: false, error: 'There is no script.' });
        if (ask.code.length > GENERATE_LIMITS.codeChars) return done({ id: ask.id, ok: false, error: `The script is too long (at most ${GENERATE_LIMITS.codeChars} characters).` });
        const w = fresh();
        const timer = setTimeout(() => {
          w.terminate();
          done({ id: ask.id, ok: false, error: `The script ran for more than ${GENERATE_LIMITS.ms / 1000} seconds and was stopped.` });
        }, GENERATE_LIMITS.ms);
        w.onmessage = (e: MessageEvent) => {
          clearTimeout(timer);
          w.terminate();
          const r = e.data as { ok: boolean; svg?: string; error?: string };
          if (r.ok && (r.svg?.length ?? 0) > GENERATE_LIMITS.chars) done({ id: ask.id, ok: false, error: `The picture is too large (${r.svg!.length} characters; at most ${GENERATE_LIMITS.chars}). Draw fewer shapes.` });
          else done({ id: ask.id, ...r });
        };
        w.onerror = (e: ErrorEvent) => {
          clearTimeout(timer);
          e.preventDefault();
          w.terminate();
          done({ id: ask.id, ok: false, error: `The script failed: ${e.message}`.slice(0, 400) });
        };
        w.postMessage({ id: ask.id, code: ask.code });
      }),
  );
  chain = turn.then(() => undefined);
  return turn;
}

window.addEventListener('message', (e: MessageEvent) => {
  // only the page that holds this sandbox asks
  if (e.source !== window.parent) return;
  const ask = e.data as Ask;
  if (!ask || typeof ask.id !== 'number') return;
  void generate(ask).then((r) => window.parent.postMessage(r, '*'));
});
