// The install dialog's style sheet (src/community/confirm.css): what its "wholly in view, nothing over it" check
// depends on. Over a page, Apply turns on only when the browser says the heading and the Apply button themselves are
// visible, and a browser calls nothing visible that is drawn even a little see-through. A switched-off Apply drawn at
// less than full strength therefore never turned on (found 2026-12-29 on the owner's Chrome: the rule had made every
// switched-off button see-through since 2026-12-17, and Apply starts switched off).
import fs from 'node:fs';
import path from 'node:path';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', String(extra).slice(0, 300));
  }
};

// (its comments left out: they name the very properties this looks for)
const css = fs.readFileSync(path.resolve('src/community/confirm.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const seeThrough = rules.filter((r) => /\b(button|h1|\.site|main|body|html|:root|\.head)\b/.test(r.sel) && /(^|[;{\s])(opacity|filter|transform|mix-blend-mode|mask|clip-path)\s*:/.test(r.body) && !/@keyframes/.test(r.sel));
ok('nothing the check watches (the heading, the website line, the buttons, what holds them) is drawn see-through, filtered or turned', seeThrough.length === 0, seeThrough.map((r) => `${r.sel} { ${r.body.trim()} }`).join(' | '));
ok('a switched-off button is still told apart (by its colours)', /button(\.primary)?:disabled\s*\{[^}]*(background|color)\s*:/.test(css));

if (fails) process.exit(1);
