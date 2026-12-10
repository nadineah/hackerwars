// The SVG studio keeps a drawing's own CSS to itself (site/src/svg-studio.ts).
import { scopeCss } from '../site/src/svg-studio';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const s = scopeCss('body{display:none} .a, svg .b{fill:red} @import url(x); @font-face{src:url(x)} @media (min-width:1px){html .c{fill:blue}} @keyframes k{to{opacity:0}}', '#st');
ok('every rule reaches only inside the drawing', s.includes('#st svg{display:none}') && s.includes('#st svg .a,#st svg .b{fill:red}') && s.includes('@media (min-width:1px){#st svg .c{fill:blue}}'), s);
ok('what could reach the page goes', !s.includes('@import') && !s.includes('@font-face') && !/(^|})\s*body/.test(s), s);
ok('...animations too (their names would be the page\'s)', !s.includes('@keyframes'), s);
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
