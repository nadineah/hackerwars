// Group edits (All like this; also any-tag groups on one rule): stored on a selector, and drawn weaker than one
// element's own edit, so the element's own change wins wherever both apply.
import { compileEdits, individualEdit, upsertEdit, validateEdits, type VisualEdit } from '../src/shared/edits';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const style = upsertEdit([], { target: { selectors: [], tag: '*', all: '.card-title, h2.title' }, label: 'Style · Card title', origin: 'site' }, { color: '#123456' }).edits;
ok('a shared style is a group edit on its rule, any tag', style[0].target.tag === '*' && style[0].target.all === '.card-title, h2.title');
ok('it survives validation (as saved and loaded)', validateEdits(style).length === 1);
ok('“any tag” needs a group selector', validateEdits([{ ...style[0], target: { selectors: ['#x'], tag: '*' } } as VisualEdit]).length === 0);
const own = upsertEdit([], { target: { selectors: ['#x'], tag: 'div' }, label: 'x', origin: 'site' }, { color: 'red' }).edits;
const css = compileEdits([...style, ...own]);
ok('a group edit is one attribute weaker than one element’s own', css.includes(`[data-ww-e~="${style[0].id}"][data-ww-e]:is(#ww-lift#ww-lift#ww-lift,*){`) && css.includes(`[data-ww-e~="${own[0].id}"][data-ww-e][data-ww-e]:is(#ww-lift#ww-lift#ww-lift,*){`), css);
const group = upsertEdit([], { target: { selectors: [], tag: 'div', all: '.card' }, label: 'Cards', origin: 'site' }, { color: 'blue' }).edits;
const marks = [group[0].id];
const found = individualEdit(group, marks);
ok('a group edit alone is never used as an individual edit', found === undefined);
const withOwn = upsertEdit(group, { editId: found?.id, target: { selectors: ['#x'], tag: 'div' }, label: 'Card', origin: 'site' }, { color: 'red' }).edits;
ok('editing one creates its own target and leaves the group unchanged', withOwn.length === 2 && withOwn[0].css.color === 'blue' && withOwn[1].target.all === undefined && withOwn[1].css.color === 'red');
ok('the individual edit is found even when both edits mark the element', individualEdit(withOwn, [group[0].id, withOwn[1].id])?.id === withOwn[1].id);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
