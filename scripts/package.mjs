// Makes the file to upload to the Chrome Web Store: npm run package
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const out = path.resolve('release/extension');
rmSync('release', { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run(process.execPath, ['build.mjs', '--release'], { env: { ...process.env, WW_OUTDIR: out } });
const { version } = JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8'));
const zip = path.resolve(`release/web-whimsy-${version}.zip`);
// (Windows' own tar makes zip files; elsewhere, zip does)
if (process.platform === 'win32') run(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-c', '-f', zip, '-C', out, ...readdirSync(out)]);
else run('zip', ['-qr', zip, '.'], { cwd: out });
console.log(`Upload ${zip}`);
