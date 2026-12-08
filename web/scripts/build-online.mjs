// Builds the site for webwhimsy.com (Firebase settings are public by design). Run by `firebase deploy`.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'web-whimsy', NEXT_PUBLIC_FIREBASE_API_KEY: 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U', NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'web-whimsy.firebaseapp.com', FIREBASE_AUTH_EMULATOR_HOST: '', FIRESTORE_EMULATOR_HOST: '' };
rmSync(path.join(web, '.next'), { recursive: true, force: true });
const r = spawnSync(process.execPath, [path.join(web, 'node_modules/next/dist/bin/next'), 'build'], { cwd: web, env, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
rmSync(path.join(web, '.next/cache'), { recursive: true, force: true });
