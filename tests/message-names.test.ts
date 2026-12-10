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
ok('the offscreen document answers one message type', own.length === 1, own);
const others = readdirSync('src', { recursive: true, withFileTypes: false } as never)
  .map(String)
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('offscreen') && !f.includes('background'))
  .map((f) => ({ f, text: readFileSync(`src/${f}`, 'utf8') }));
const clash = others.filter(({ text }) => text.includes(`'${own[0]}'`)).map(({ f }) => f);
ok(`no other part of the extension sends "${own[0]}"`, clash.length === 0, clash);
ok('it is not the side panel\'s design request', own[0] !== 'ww:generate');

if (fails) process.exit(1);
