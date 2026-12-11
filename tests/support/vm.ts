// The design runtime for tests: the same interpreter (QuickJS in WebAssembly) and the same wrapper (src/engine/vm.ts)
// the sandbox Worker uses, in its Node build. Call loadVm() once before running jobs.
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import { kitSource, type DesignJob, type DesignJobResult } from '../../src/engine/kit';
import { runInVm, type VmLimits } from '../../src/engine/vm';

let mod: QuickJSWASMModule | undefined;
let reload: Promise<unknown> = Promise.resolve();
/** After a run that left the interpreter unusable: wait for the fresh one. */
export const vmSettled = (): Promise<unknown> => reload;
export async function loadVm(): Promise<QuickJSWASMModule> {
  return (mod ??= await newQuickJSWASMModuleFromVariant(variant as never));
}
const KIT = kitSource();
/** One run, as the sandbox does it. */
export function runJob(job: DesignJob, limits: Partial<VmLimits> = {}): DesignJobResult {
  if (!mod) throw new Error('loadVm() first');
  const r = runInVm(mod, KIT, JSON.stringify(job), { ms: 1500, ...limits });
  // (the sandbox Worker is replaced in this case; here the module is loaded again before the next run)
  if (r.spent) {
    mod = undefined;
    reload = newQuickJSWASMModuleFromVariant(variant as never).then((m) => (mod = m));
  }
  return r;
}
