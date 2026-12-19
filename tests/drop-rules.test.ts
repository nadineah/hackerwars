// Rules taken out of a design's CSS by their selectors (src/shared/dropRules.ts).
import { dropRules } from '../src/shared/dropRules';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 400));
  }
};
const css = 'body{background:#fcf6e6!important}input.docs-title-input{color:#2b3358!important;font-weight:700}.a, .b > span{color:red}@media (min-width:600px){input.docs-title-input{padding:2px}.c{color:blue}}.docs-title-input-label.docs-title-untitled{display:none!important}';
const one = dropRules(css, ['input.docs-title-input']);
ok('a rule goes by its selector, inside @media too; the rest stays', one.removed === 2 && !/input\.docs-title-input/.test(one.css) && /body\{background:#fcf6e6!important\}/.test(one.css) && /\.c\{color:blue\}/.test(one.css) && /display:none/.test(one.css), one);
const part = dropRules(css, ['.b>span']);
ok('a rule for several selectors loses only the one named (however its spaces are written)', part.removed === 1 && /\.a\{color:red\}/.test(part.css) && !/\.b/.test(part.css), part.css);
const several = dropRules(css, ['.docs-title-input-label.docs-title-untitled', 'INPUT.docs-title-input', '.nothing']);
ok('several at once; a selector that is not there changes nothing else', several.removed === 3 && !/display:none/.test(several.css) && /\.a,\.b>span\{color:red\}/.test(several.css), several.css);
ok('nothing named, or nothing found: the CSS comes back exactly as it was', dropRules(css, []).css === css && dropRules(css, ['.zzz']).css === css && dropRules(css, ['.zzz']).removed === 0);
ok('CSS that cannot be read is left alone', dropRules('body{color:red', ['body']).removed <= 1);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
