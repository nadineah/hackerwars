import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const watch = process.argv.includes('--watch');
// A release build (for the Chrome Web Store) must talk to the real website: it refuses localhost and http.
const release = process.argv.includes('--release');
// Normal builds go to dist/. The end-to-end tests build to another folder with a test hook switched on (never shipped).
const OUT = process.env.WW_OUTDIR || 'dist';
const E2E = process.env.WHIMSYWEB_E2E === '1';

// The community website this build talks to. Set WHIMSYWEB_SITE_URL for production (https only); extra allowed
// origins can be listed in WHIMSYWEB_SITE_ORIGINS (comma separated). Without it: local development (localhost:3000).
// --online, and any release: the real website and server (Stripe is in its sandbox until launch).
if (release || process.argv.includes('--online')) {
  process.env.WHIMSYWEB_SITE_URL ||= 'https://webwhimsy.com';
  process.env.WHIMSYWEB_SITE_ORIGINS ||= 'https://web-whimsy.web.app';
  process.env.WHIMSYWEB_API_URL ||= 'https://us-central1-web-whimsy.cloudfunctions.net/api';
  process.env.WHIMSYWEB_FIREBASE_KEY ||= 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design
}
const SITE_URL = (process.env.WHIMSYWEB_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
if (release && new URL(SITE_URL).protocol !== 'https:') {
  console.error(`A release build needs WHIMSYWEB_SITE_URL set to the website (https), not ${SITE_URL}.`);
  process.exit(1);
}
if (!process.env.WHIMSYWEB_SITE_URL && !watch && !E2E) console.warn('⚠ Development build: it trusts http://localhost:3000. Use npm run build:release to ship.');
const ORIGINS = [
  ...new Set([
    new URL(SITE_URL).origin,
    ...(process.env.WHIMSYWEB_SITE_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
      .map((o) => new URL(o).origin),
  ]),
];

// Accounts: our server (WHIMSYWEB_API_URL) and Firebase's public web key. WHIMSYWEB_EMULATOR=1 uses the local emulator.
const emulator = process.env.WHIMSYWEB_EMULATOR === '1';
if (release && emulator) throw new Error('A release build cannot use the emulator.');
const ACCOUNT = emulator
  ? { api: 'http://127.0.0.1:5001/demo-whimsyweb/us-central1/api', auth: 'http://127.0.0.1:9099/', key: 'demo' }
  : { api: (process.env.WHIMSYWEB_API_URL || '').replace(/\/+$/, ''), auth: 'https://', key: process.env.WHIMSYWEB_FIREBASE_KEY || '' };
if (release && ACCOUNT.api && !ACCOUNT.api.startsWith('https:')) throw new Error('WHIMSYWEB_API_URL must be https.');

// The design engine's Worker (QuickJS in WebAssembly) is bundled first and handed to the sandbox page as text: that page
// may load nothing by address, so it starts the Worker from a string.
const designVm = {
  name: 'design-vm',
  setup(b) {
    b.onResolve({ filter: /^virtual:design-vm$/ }, () => ({ path: 'design-vm', namespace: 'design-vm' }));
    b.onLoad({ filter: /.*/, namespace: 'design-vm' }, async () => {
      const r = await build({ entryPoints: ['src/sandbox/designVm.ts'], bundle: true, format: 'iife', target: 'chrome120', minify: !watch, write: false, logLevel: 'error', define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' } });
      return { contents: r.outputFiles[0].text, loader: 'text', watchFiles: ['src/sandbox/designVm.ts', 'src/engine/kit.ts', 'src/engine/vm.ts'].map((f) => path.resolve(f)) };
    });
  },
};

const options = {
  entryPoints: {
    background: 'src/background/index.ts',
    content: 'src/content/index.ts',
    sidepanel: 'src/sidepanel/main.tsx',
    confirm: 'src/community/confirm.ts',
    sandbox: 'src/sandbox/main.ts',
    offscreen: 'src/offscreen/main.ts',
  },
  outdir: OUT,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"', __WW_SITE_URL__: JSON.stringify(SITE_URL), __WW_ACCOUNT__: JSON.stringify(ACCOUNT), __WW_E2E__: E2E ? 'true' : 'false' },
  logLevel: 'info',
  plugins: [designVm],
};

async function copyStatic() {
  await mkdir(OUT, { recursive: true });
  await cp('public', OUT, { recursive: true });
  // Only exact https origins (or localhost, for development) may message the extension.
  for (const o of ORIGINS) {
    const u = new URL(o);
    if (u.protocol !== 'https:' && (release || u.hostname !== 'localhost')) throw new Error('Refusing non-https site origin ' + o);
  }
  const manifest = JSON.parse(await readFile(`${OUT}/manifest.json`, 'utf8'));
  manifest.externally_connectable = { matches: ORIGINS.map((o) => o + '/*') };
  // The install confirmation is shown over the website's own page (only there): see src/community/confirm.ts.
  manifest.web_accessible_resources = [{ resources: ['confirm.html', 'confirm.js', 'confirm.css'], matches: ORIGINS.map((o) => o + '/*') }];
  // (the store gives a published extension an id of its own)
  if (release) delete manifest.key;
  await writeFile(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
}

if (watch) {
  await copyStatic();
  const ctx = await context(options);
  await ctx.watch();
  console.log('Watching… reload the extension at chrome://extensions after changes to manifest/background.');
} else {
  await rm(OUT, { recursive: true, force: true });
  await copyStatic();
  await build(options);
}
