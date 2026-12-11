/**
 * Running the design runtime (kit.ts) inside QuickJS, an interpreter compiled to WebAssembly (spec §8.2). Unlike a
 * browser Worker, the interpreter can be held to real limits from outside the code it runs:
 *
 *   memory  every allocation the code makes is counted; past the limit it fails with "out of memory" and nothing else
 *           in the browser is touched (the interpreter's whole heap lives inside the WebAssembly memory);
 *   stack   endless recursion ends with an error;
 *   time    the interpreter asks, every few thousand steps, whether to go on: past the deadline, or past a number of
 *           such checks (a step limit that does not depend on how fast the machine is), it stops.
 *
 * Each run gets a runtime and a context of its own, thrown away afterwards: nothing one run left behind reaches the
 * next. Only text crosses the boundary: the job goes in as one JSON string, the result comes out as one.
 *
 * The interpreter module is passed in, so the same code runs in the sandbox Worker (the browser build) and in the tests
 * (the Node build).
 */
import type { QuickJSWASMModule } from 'quickjs-emscripten-core';
import type { DesignJobResult } from './kit';

export interface VmLimits {
  /** Wall time for one run. */
  ms: number;
  /** The most memory the code and the runtime may hold. */
  memoryBytes: number;
  stackBytes: number;
  /** How many times the interpreter may ask to go on (each is some thousands of steps). */
  maxChecks: number;
  /** The longest result that is read back. */
  resultChars: number;
}

/** Ceilings no caller can raise (src/engine/config.ts HARD has the same numbers for the settings). */
export const VM_HARD: VmLimits = { ms: 8000, memoryBytes: 256 * 1024 * 1024, stackBytes: 1024 * 1024, maxChecks: 4_000_000, resultChars: 6_000_000 };
export const VM_DEFAULT: VmLimits = { ms: 4000, memoryBytes: 64 * 1024 * 1024, stackBytes: 512 * 1024, maxChecks: 1_000_000, resultChars: 6_000_000 };

export function clampVm(raw: Partial<VmLimits> | undefined): VmLimits {
  const n = (v: unknown, usual: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : usual);
  return {
    ms: n(raw?.ms, VM_DEFAULT.ms, 200, VM_HARD.ms),
    memoryBytes: n(raw?.memoryBytes, VM_DEFAULT.memoryBytes, 8 * 1024 * 1024, VM_HARD.memoryBytes),
    stackBytes: n(raw?.stackBytes, VM_DEFAULT.stackBytes, 64 * 1024, VM_HARD.stackBytes),
    maxChecks: n(raw?.maxChecks, VM_DEFAULT.maxChecks, 1000, VM_HARD.maxChecks),
    resultChars: n(raw?.resultChars, VM_DEFAULT.resultChars, 1000, VM_HARD.resultChars),
  };
}

export type VmResult = DesignJobResult & { spent?: boolean };

const fail = (error: string): DesignJobResult => ({ ok: false, error: error.slice(0, 400) });

/** Why a run ended, in the model's words, from what the interpreter threw. */
function reason(dumped: unknown, why: { time: boolean; steps: boolean }, limits: VmLimits): string {
  const o = (dumped && typeof dumped === 'object' ? dumped : {}) as { name?: unknown; message?: unknown };
  const message = typeof o.message === 'string' ? o.message : typeof dumped === 'string' ? dumped : '';
  if (why.time) return `The code ran for more than ${limits.ms / 1000} seconds and was stopped: do less in one run (fewer shapes, simpler loops).`;
  if (why.steps) return 'The code ran for too many steps and was stopped: do less in one run (fewer shapes, simpler loops).';
  if (/out of memory/i.test(message) || dumped === null || dumped === undefined) return `The code used more than ${Math.round(limits.memoryBytes / 1024 / 1024)} MB of memory and was stopped: build fewer or smaller things in one run.`;
  if (/stack overflow|too much recursion|Maximum call stack/i.test(message)) return 'The code called itself too deeply and was stopped.';
  return `The code failed: ${message || 'it could not be run'}`;
}

/**
 * One run. Never throws: whatever happens inside (an error, memory or time used up, a result that is not a result)
 * comes back as a failed result. A result marked `spent` means the interpreter module itself must not be used again
 * (it gave up while cleaning up after a run that was cut short): the caller loads a fresh one.
 */
export function runInVm(QuickJS: QuickJSWASMModule, kit: string, jobText: string, raw?: Partial<VmLimits>): VmResult {
  const limits = clampVm(raw);
  const why = { time: false, steps: false };
  const deadline = Date.now() + limits.ms;
  let checks = 0;
  let runtime: ReturnType<QuickJSWASMModule['newRuntime']>;
  try {
    runtime = QuickJS.newRuntime();
  } catch (e) {
    return { ...fail(`The code could not be run: ${e instanceof Error ? e.message : String(e)}`), spent: true };
  }
  let result: VmResult;
  try {
    result = inRuntime();
  } catch (e) {
    // the interpreter itself gave up (its own memory could not grow, a handle was left): the run failed, nothing more
    result = { ...fail(why.time || why.steps ? reason(null, why, limits) : `The code could not be run: ${e instanceof Error ? e.message : String(e)}`), spent: true };
  }
  try {
    runtime.dispose();
  } catch {
    // a run that was cut short can leave values the interpreter cannot account for: it stops itself for good
    result = { ...result, spent: true };
  }
  return result;

  function inRuntime(): VmResult {
    runtime.setMemoryLimit(limits.memoryBytes);
    runtime.setMaxStackSize(limits.stackBytes);
    runtime.setInterruptHandler(() => {
      if (++checks > limits.maxChecks) return (why.steps = true);
      if (Date.now() > deadline) return (why.time = true);
      return false;
    });
    const vm = runtime.newContext();
    try {
      // the runtime first (ours: helpers and the entry function), then the job as a string, then the one call
      const ready = vm.evalCode(kit, 'kit.js');
      if (ready.error) {
        const d = vm.dump(ready.error);
        ready.error.dispose();
        return fail(reason(d, why, limits));
      }
      ready.value.dispose();
      const job = vm.newString(jobText);
      vm.setProp(vm.global, '__job', job);
      job.dispose();
      const done = vm.evalCode('__run(__job)', 'run.js');
      if (done.error) {
        const d = vm.dump(done.error);
        done.error.dispose();
        return fail(reason(d, why, limits));
      }
      const kind = vm.typeof(done.value);
      const text = kind === 'string' ? vm.getString(done.value) : '';
      done.value.dispose();
      if (kind !== 'string') return fail('The code failed: it gave no result.');
      if (text.length > limits.resultChars) return fail('The result is too large: make fewer or smaller pictures in one run.');
      // a run cut short inside its own try/catch answers like a failure of the code: say what really ended it
      if (why.time || why.steps) return fail(reason(null, why, limits));
      let r: DesignJobResult;
      try {
        r = JSON.parse(text) as DesignJobResult;
      } catch {
        return fail('The result could not be read.');
      }
      if (!r || typeof r !== 'object') return fail('The result could not be read.');
      const logs = Array.isArray(r.logs) ? r.logs.filter((l): l is string => typeof l === 'string').slice(0, 20) : [];
      if (r.ok !== true) {
        const error = String(r.error ?? 'The code failed.');
        // memory that ran out inside the code's own run is reported by the interpreter as an error of the code
        return { ok: false, error: /out of memory/i.test(error) ? reason({ message: 'out of memory' }, why, limits) : /stack overflow/i.test(error) ? reason({ message: 'stack overflow' }, why, limits) : error.slice(0, 400), logs };
      }
      return { ok: true, assets: Array.isArray(r.assets) ? r.assets : [], batch: r.batch, value: typeof r.value === 'string' ? r.value : '', logs };
    } finally {
      vm.dispose();
    }
  }
}
