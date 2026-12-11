/**
 * The Worker a design run happens in (started by the sandbox page from text: build.mjs bundles this file and hands it
 * to src/sandbox/main.ts as a string, because the sandbox page may load nothing by address). It holds the QuickJS
 * interpreter (WebAssembly, embedded in this bundle: nothing is fetched) and runs each job in an interpreter runtime
 * of its own (src/engine/vm.ts). The model's code never runs in this Worker's own JavaScript, only inside the
 * interpreter, which has no access to anything here.
 */
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { kitSource } from '../engine/kit';
import { runInVm, type VmLimits, type VmResult } from '../engine/vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const scope = self as any;
const post: (m: unknown) => void = scope.postMessage.bind(scope);
const KIT = kitSource();
const loading: Promise<QuickJSWASMModule> = newQuickJSWASMModuleFromVariant(variant as never);
loading.then(
  () => post({ ready: true }),
  (e) => post({ ready: false, error: e instanceof Error ? e.message : String(e) }),
);

scope.onmessage = async (e: MessageEvent) => {
  const { id, job, limits } = (e.data ?? {}) as { id: number; job: unknown; limits?: Partial<VmLimits> };
  let r: VmResult;
  try {
    r = runInVm(await loading, KIT, JSON.stringify(job), limits);
  } catch (err) {
    r = { ok: false, error: `The code could not be run: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400), spent: true };
  }
  post({ id, ...r });
};
