/**
 * The extension's sandbox page (public/sandbox.html, listed as a sandbox in the manifest): it runs the design engine's
 * code inside a QuickJS interpreter (designVm.ts, in a Worker), and the classic pipeline's picture
 * generator in a Worker (worker.ts) and answers its parent, the offscreen document, with the SVG. The sandbox's own
 * policy allows no network, no images and no styles, and the page has no extension APIs. Each script gets a Worker of its
 * own, ended as soon as it answers (or runs too long): a script that posts an answer itself and keeps running is stopped
 * all the same, and nothing it left behind reaches the next one.
 */
import { GENERATE_LIMITS, generatorWorker } from './worker';
import type { DesignJob, DesignJobResult } from '../engine/kit';
import { clampVm, VM_HARD } from '../engine/vm';
import designVmSource from 'virtual:design-vm';

interface Ask { id: number; code: string; kind?: 'design'; job?: DesignJob; ms?: number; memoryMb?: number }
const fresh = (body: () => void = generatorWorker): Worker => {
  const url = URL.createObjectURL(new Blob([`(${body.toString()})()`], { type: 'text/javascript' }));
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

/** Hard ceilings for a design run, whatever the caller asks (src/engine/config.ts HARD, src/engine/vm.ts VM_HARD). */
const DESIGN_HARD = { ms: VM_HARD.ms, codeChars: 64_000, resultChars: VM_HARD.resultChars, loadMs: 15_000, graceMs: 1500 };

/**
 * The Worker that holds the interpreter (designVm.ts). It is kept between runs (loading the interpreter takes a
 * moment); every run still gets an interpreter runtime of its own inside it. It is ended and made again when a run
 * does not answer in time, or when the interpreter says it must not be used again.
 */
interface VmWorker {
  w: Worker;
  ready: Promise<string | null>;
}
let vmWorker: VmWorker | null = null;
function designVm(): VmWorker {
  if (vmWorker) return vmWorker;
  const url = URL.createObjectURL(new Blob([designVmSource], { type: 'text/javascript' }));
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  const ready = new Promise<string | null>((res) => {
    const timer = setTimeout(() => res('The design runtime did not start.'), DESIGN_HARD.loadMs);
    const first = (e: MessageEvent) => {
      const m = (e.data ?? {}) as { ready?: boolean; error?: string };
      if (m.ready === undefined) return;
      clearTimeout(timer);
      w.removeEventListener('message', first);
      res(m.ready ? null : `The design runtime could not start: ${String(m.error ?? '').slice(0, 200)}`);
    };
    w.addEventListener('message', first);
    w.addEventListener('error', (e) => (e.preventDefault(), clearTimeout(timer), res(`The design runtime could not start: ${String(e.message).slice(0, 200)}`)), { once: true });
  });
  return (vmWorker = { w, ready });
}
function dropVm(v: VmWorker): void {
  v.w.terminate();
  if (vmWorker === v) vmWorker = null;
}

/**
 * A design run (src/engine/kit.ts): the same queue as the picture generator. The code runs inside the interpreter,
 * which stops it itself at its time, memory and step limits; the timer here is the last resort, should the
 * interpreter not answer at all. Only the answer to this run counts, and only its known fields are passed on.
 */
function design(ask: Ask): Promise<{ id: number } & DesignJobResult> {
  const turn = chain.then(
    () =>
      new Promise<{ id: number } & DesignJobResult>((done) => {
        const job = ask.job;
        if (!job || typeof job.code !== 'string' || !job.code.trim()) return done({ id: ask.id, ok: false, error: 'There is no code.' });
        if (job.code.length > DESIGN_HARD.codeChars) return done({ id: ask.id, ok: false, error: `The code is too long (at most ${DESIGN_HARD.codeChars} characters).` });
        const limits = clampVm({ ms: Number(ask.ms) || undefined, ...(Number(ask.memoryMb) > 0 ? { memoryBytes: Number(ask.memoryMb) * 1024 * 1024 } : {}) });
        const v = designVm();
        void v.ready.then((failed) => {
          if (failed) {
            dropVm(v);
            return done({ id: ask.id, ok: false, error: failed });
          }
          let settled = false;
          const finish = (r: DesignJobResult, drop: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            v.w.removeEventListener('message', onMessage);
            if (drop) dropVm(v);
            done({ id: ask.id, ...r });
          };
          const timer = setTimeout(() => finish({ ok: false, error: `The code ran for more than ${limits.ms / 1000} seconds and was stopped: do less in one run (fewer shapes, simpler loops).` }, true), limits.ms + DESIGN_HARD.graceMs);
          const onMessage = (e: MessageEvent) => {
            const r = (e.data ?? {}) as DesignJobResult & { id?: number; spent?: boolean };
            if (r.id !== ask.id) return;
            const logs = Array.isArray(r.logs) ? r.logs.filter((l) => typeof l === 'string').slice(0, 20) : [];
            finish(r.ok === true ? { ok: true, assets: Array.isArray(r.assets) ? r.assets : [], batch: r.batch, value: typeof r.value === 'string' ? r.value : '', logs } : { ok: false, error: String(r.error ?? 'The code failed.').slice(0, 400), logs }, r.spent === true);
          };
          v.w.addEventListener('message', onMessage);
          v.w.postMessage({ id: ask.id, job, limits });
        });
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
  void (ask.kind === 'design' ? design(ask) : generate(ask)).then((r) => window.parent.postMessage(r, '*'));
});
