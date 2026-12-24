// Rules taken out of a design's CSS by their selectors (src/shared/dropRules.ts).
import { backgroundRules, dropRules, revertBackgrounds, supersede } from '../src/shared/dropRules';
import { newRules } from '../src/shared/cssRules';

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
const saved = '#docs-chrome{position:relative!important;z-index:10!important}::-webkit-scrollbar-track{background:transparent!important}.keep{color:red}';
const whole = dropRules(saved, ['#docs-chrome{position:relative!important;z-index:10!important}', '::-webkit-scrollbar-track{background:transparent!important}']);
ok('a rule named whole, as the AI writes it, goes by its selector (the fix the user turned down is taken out)', whole.removed === 2 && whole.css === '.keep{color:red}', whole);
ok('...and a list named as written ("a, b") takes each one out', dropRules('.a,.b{color:red}.c{color:blue}', ['.a, .b']).css === '.c{color:blue}');

// an edit's rules take the place of the saved design's for the same selector
const base = '#bar{background:#f3ead8!important;border:1px solid #cbb799}#bar .in{background:#f3ead8!important}@media (max-width:600px){#bar{background:#fff}}.other{color:red}';
const edit = '#bar{background:transparent!important}';
const over = supersede(base, edit);
ok('a property the edit sets again is taken out of the earlier rule for the same selector; its other properties stay', /#bar{border:1px solid #cbb799}/.test(over) && !/#bar{background:#f3ead8/.test(over), over);
ok('...but not from another selector, nor inside @media (another place)', over.includes('#bar .in{background:#f3ead8!important}') && over.includes('@media (max-width:600px){#bar{background:#fff}}') && over.includes('.other{color:red}'), over);
const nested = '@supports (display:grid){@media (max-width:600px){.a{color:red}}}@supports (display:flex){@media (max-width:600px){.a{color:blue}}}';
const nestedOver = supersede(nested, '@supports (display:grid){@media (max-width:600px){.a{color:green}}}');
ok('the whole chain of @supports and @media counts as the place (Codex review 2026-12-23): an @media under another @supports is left alone', !nestedOver.includes('color:red') && nestedOver.includes('color:blue'), nestedOver);
// a part's resting background comes out of the theme, nothing else (revertBackgrounds)
const strip = '#chrome,#bars{background-color:#efe5d5!important;position:static!important}#bars:hover{background-color:#ddd}@media (max-width:600px){#bars{background:#efe5d5;color:red}}';
const back = revertBackgrounds(strip, [{ selector: '#bars', place: '' }]);
ok('the background comes out for that selector only: the header keeps it, the strip keeps what else the rule set, its hover look stays', back.includes('#chrome{background-color:#efe5d5!important;position:static!important}') && back.includes('#bars{position:static!important}') && back.includes('#bars:hover{background-color:#ddd}'), back);
ok('...and only where it was measured: the same selector under an @media keeps its background (Codex review 2026-12-23)', back.includes('@media (max-width:600px){#bars{background:#efe5d5;color:red}}'), back);
ok('...which is taken out only when named in that place', revertBackgrounds(strip, [{ selector: '#bars', place: '@media (max-width:600px)' }]).includes('@media (max-width:600px){#bars{color:red}}'));
ok('backgroundRules lists each painting selector with its place', JSON.stringify(backgroundRules(strip).map((r) => `${r.place}|${r.selector}`)) === JSON.stringify(['|#chrome', '|#bars', '|#bars:hover', '@media (max-width:600px)|#bars']), backgroundRules(strip));
ok('...and nothing named, or nothing found: the CSS as it was', revertBackgrounds(strip, []) === strip && revertBackgrounds(strip, [{ selector: '#zzz', place: '' }]) === strip);
ok('a rule left empty goes', supersede('.a{color:red}.b{color:blue}', '.a{color:green}') === '.b{color:blue}', supersede('.a{color:red}.b{color:blue}', '.a{color:green}'));
ok('nothing in common, or CSS that cannot be read: back exactly as it was', supersede(base, '.zzz{color:red}') === base && supersede(base, '#bar{color:red') === base);
const fresh = newRules(base, `${over}\n\n${edit}`);
ok('the rule that only lost a property is not counted as new (its other properties did not change)', fresh.length === 1 && fresh[0].body === 'background:transparent!important', fresh);
ok('the same rules spaced another way are not new', newRules('#a { color: red; }', '#a{color:red}').length === 0);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
