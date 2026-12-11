// Extension pages all hear every runtime message: the offscreen document must answer only its own (a shared name once
// made it answer the side panel's design requests with "There is no script.").
import { readFileSync, readdirSync } from 'node:fs';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};
const offscreen = readFileSync('src/offscreen/main.ts', 'utf8');
const own = [...offscreen.matchAll(/msg\?\.type !== '([^']+)'/g)].map((m) => m[1]);
ok('the offscreen document answers its two message types and no other (a drawing script to run, a picture to draw for the design engine)', own.length === 2 && own.includes('ww:sandbox:generate') && own.includes('ww:render'), own);
const others = readdirSync('src', { recursive: true, withFileTypes: false } as never)
  .map(String)
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('offscreen') && !f.includes('background'))
  .map((f) => ({ f, text: readFileSync(`src/${f}`, 'utf8') }));
const clash = others.filter(({ text }) => own.some((t) => text.includes(`'${t}'`))).map(({ f }) => f);
ok(`no other part of the extension sends ${own.map((t) => `"${t}"`).join(' or ')}`, clash.length === 0, clash);
ok('neither is the side panel\'s design request', !own.includes('ww:generate'));

if (fails) process.exit(1);
