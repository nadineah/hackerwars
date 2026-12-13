// Paint a collection's pictures with Codex, ONE at a time with a pause between, so Codex is never flooded.
// Resumable: a picture already saved is skipped. Usage: node run.mjs sunday-bloom [file ...]
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const name = process.argv[2];
const only = process.argv.slice(3);
const set = await import(`./${name}.mjs`);
const out = join(here, 'out', set.id);
mkdirSync(out, { recursive: true });
const log = (s) => { const line = `${new Date().toISOString()} ${s}`; console.log(line); appendFileSync(join(out, 'run.log'), line + '\n'); };
const PAUSE_MS = 12000;
const TIMEOUT_MS = 8 * 60 * 1000;
const panda = join(here, 'ref', 'panda.png');

function codex(prompt, images) {
  return new Promise((resolve) => {
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'workspace-write', '-C', `"${out}"`, ...images.flatMap((i) => ['-i', `"${i}"`]), '-'];
    const p = spawn('codex', args, { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.stderr.on('data', (d) => (text += d));
    const t = setTimeout(() => { p.kill(); text += '\n[timed out]'; }, TIMEOUT_MS);
    p.on('close', (code) => { clearTimeout(t); resolve({ code, text }); });
    p.stdin.end(prompt);
  });
}

const todo = set.pictures.filter((p) => !only.length || only.includes(p.file));
for (const pic of todo) {
  const target = join(out, `${pic.file}.png`);
  if (existsSync(target) && !only.length) { log(`skip ${pic.file} (exists)`); continue; }
  // a character's later poses are painted from its first picture (the set's `main`), so it stays the same character
  const main = set.pictures.find((p) => p.main)?.file ?? 'cat-sleep';
  const images = pic.ref === 'cat' || pic.ref === 'char' ? [join(out, `${main}.png`), panda] : [panda];
  if (images.some((i) => !existsSync(i))) { log(`skip ${pic.file}: reference missing`); continue; }
  const transparent = !/^(scene|cover)/.test(pic.file);
  const prompt = [
    `Use your image generation tool to create ONE image${transparent ? ' with a transparent background' : ''}, then save it in the current folder as ${pic.file}.png (overwrite if it exists). Attached: ${pic.ref === 'cat' || pic.ref === 'char' ? 'image 1 is the character to keep identical; image 2 is the style reference.' : 'a style reference.'}`,
    `The image prompt to use (pass it on as written):`,
    `${pic.subject}.\n\n${set.style}\n\n${pic.form}\n\n${set.restraint} No text, letters, numbers, logos or watermarks.`,
    `Do not do anything else: no checks, no other files. Reply with the file name only.`,
  ].join('\n\n');
  writeFileSync(join(out, `${pic.file}.prompt.txt`), prompt);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    log(`paint ${pic.file} (attempt ${attempt})`);
    const r = await codex(prompt, images);
    const okFile = existsSync(target) && statSync(target).mtimeMs >= started - 1000 && statSync(target).size > 30000;
    log(`${okFile ? 'done' : 'FAILED'} ${pic.file} in ${Math.round((Date.now() - started) / 1000)}s, exit ${r.code}${okFile ? '' : ': ' + r.text.slice(-400).replace(/\s+/g, ' ')}`);
    await new Promise((res) => setTimeout(res, PAUSE_MS));
    if (okFile) break;
  }
}
log('all done');
