// Runs first-reply-probe.ts (bundled first, as the unit tests are): see that file for what it sends and its options.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

const out = '.test-build/first-reply-probe.cjs';
await build({ entryPoints: ['scripts/e2e/first-reply-probe.ts'], outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty' }, logLevel: 'error' });
process.exit(spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
