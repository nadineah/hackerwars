// The library's own files that never change are served by Firebase Hosting, without starting anything.
import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'web/.next/static');
// (a development build's would not match the pages that are online)
if (!existsSync(path.join(root, 'web/.next/BUILD_ID'))) throw new Error('Build the library first: npm --prefix web run build:online');
cpSync(from, path.join(root, 'site/dist/_next/static'), { recursive: true });
