// Builds the test build of the extension and runs the engine's three fixture browser tests (no AI, local pages only).
// Usage: npm run test:browser
import { spawnSync } from 'node:child_process';

const env = { ...process.env, WW_OUTDIR: 'dist-e2e', WHIMSYWEB_E2E: '1' };
for (const script of ['build.mjs', 'scripts/e2e/engine.mjs', 'scripts/e2e/layout.mjs', 'scripts/e2e/sturdy.mjs']) {
  const r = spawnSync(process.execPath, [script], { stdio: 'inherit', env });
  if (r.status) process.exit(r.status);
}
