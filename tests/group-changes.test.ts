// "All like this": the latest change wins for exactly the elements it included. A group change takes over the own
// values it replaces on included elements, and keeps left-out elements as they are with values of their own.
import { compileEdits, settleGroupChange, upsertEdit, type EditBase, type GroupScope, type VisualEdit } from '../src/shared/edits';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

const cardBase = (n: number): EditBase => ({ target: { selectors: [`#card${n}`], tag: 'div' }, label: `Card ${n}`, origin: 'site' });
const groupBase: EditBase = { target: { selectors: [], tag: 'div', all: '.card' }, label: 'Card (all like this)', origin: 'site' };
const own = (edits: VisualEdit[], n: number) => edits.find((e) => e.target.selectors[0] === `#card${n}`);
const groupOf = (edits: VisualEdit[]) => edits.find((e) => e.target.all === '.card');
const idsOf = (edits: VisualEdit[], ns: number[]) => ns.flatMap((n) => own(edits, n)?.id ?? []);
const left = (edits: VisualEdit[], n: number, now: Record<string, string> = { color: 'rgb(0, 0, 0)' }) => {
  const e = own(edits, n);
  return { base: { ...cardBase(n), editId: e?.id, target: e?.target ?? cardBase(n).target }, now };
};

/** A change made with "All like this" on, cards `out` left out (as the panel and the page toolbar make it). */
function groupChange(edits: VisualEdit[], patch: Record<string, string | null>, out: number[] = [], slot?: 'hover'): VisualEdit[] {
  const before = groupOf(edits);
  const scope: GroupScope = { included: idsOf(edits, [1, 2, 3].filter((n) => !out.includes(n))), left: out.map((n) => left(edits, n)) };
  const next = upsertEdit(edits, { ...groupBase, editId: before?.id }, patch, slot ? { slot } : {}).edits;
  return settleGroupChange(next, before, patch, slot, scope);
}
/** The colour a card ends up with: its own value wins over the group's (the stylesheet's order of strength). */
const colourOf = (edits: VisualEdit[], n: number) => own(edits, n)?.css.color ?? groupOf(edits)?.css.color;

// 1. one card red, with rounded corners
let edits = upsertEdit([], cardBase(1), { color: 'red', 'border-radius': '12px' }).edits;
ok('1. one card is red', colourOf(edits, 1) === 'red');
// 2. all cards blue
edits = groupChange(edits, { color: 'blue' });
ok('2. all blue: the card made red on its own is blue too (it was selected)', [1, 2, 3].every((n) => colourOf(edits, n) === 'blue'), edits);
ok('   …only the changed property is taken over: its rounded corners stay', own(edits, 1)?.css['border-radius'] === '12px' && !('color' in (own(edits, 1)?.css ?? {})));
// 3. card 2 left out, the rest green
edits = groupChange(edits, { color: 'green' }, [2]);
ok('3. card 2 left out, the rest green: card 2 stays blue', colourOf(edits, 2) === 'blue' && colourOf(edits, 1) === 'green' && colourOf(edits, 3) === 'green', edits);
ok('   …kept with an ordinary edit of its own, labelled so Claude and the editor can tell why', own(edits, 2)?.label === 'Card 2 (kept when the others changed)' && own(edits, 2)?.css.color === 'blue');
// 4. card 2 alone, purple
edits = upsertEdit(edits, { ...cardBase(2), editId: own(edits, 2)?.id }, { color: 'purple' }).edits;
ok('4. card 2 on its own, purple: only card 2', colourOf(edits, 2) === 'purple' && colourOf(edits, 1) === 'green' && colourOf(edits, 3) === 'green');
// 5. all again, card 2 included: it changes too
edits = groupChange(edits, { color: 'orange' });
ok('5. all orange with card 2 selected again: it changes too', [1, 2, 3].every((n) => colourOf(edits, n) === 'orange'), edits);
ok('   …and the edit that kept it is gone once it holds nothing', !own(edits, 2));

// left-out elements the group had not styled for that property yet: kept with the value they show now
let fresh = groupChange([], { padding: '20px' }, [3]);
ok('a value the page did not report is not guessed (nothing is written)', own(fresh, 3)?.css.padding === undefined);
fresh = settleGroupChange(upsertEdit([], groupBase, { 'font-size': '20px' }).edits, undefined, { 'font-size': '20px' }, undefined, { included: [], left: [{ base: cardBase(3), now: { 'font-size': '16px' } }] });
ok('…its current value is written into an edit of its own', own(fresh, 3)?.css['font-size'] === '16px', fresh);
// a left-out card with its own value already keeps it (nothing added)
const mine = upsertEdit([], cardBase(2), { color: 'teal' }).edits;
const kept = groupChange(mine, { color: 'black' }, [2]);
ok('a left-out card with its own value: nothing to add, it already wins', own(kept, 2)?.css.color === 'teal' && own(kept, 2)?.label === 'Card 2');
// hover looks
let hover = groupChange([], { color: 'red' }, [], 'hover');
hover = groupChange(hover, { color: 'navy' }, [3], 'hover');
ok('a hover look: a left-out card keeps the group’s earlier hover value', own(hover, 3)?.hover?.color === 'red' && groupOf(hover)?.hover?.color === 'navy', hover);
const noHover = groupChange([], { color: 'navy' }, [3], 'hover');
ok('…a hover look the group did not have is not guessed (it cannot be read off the page)', !own(noHover, 3));

// a change made again before the page sent the left-out card's new edit id: still one edit for it
const twice = (() => {
  let e = groupChange([], { color: 'red' });
  const scope = { included: [], left: [{ base: cardBase(3), now: { 'font-size': '16px', color: 'red' } }] };
  for (const v of ['20px', '22px']) e = settleGroupChange(upsertEdit(e, { ...groupBase, editId: groupOf(e)?.id }, { 'font-size': v }).edits, groupOf(e), { 'font-size': v }, undefined, scope);
  return e;
})();
ok('…changed twice in a row with a stale scope: still one edit for the left-out card', twice.filter((e) => e.target.selectors[0] === '#card3').length === 1 && own(twice, 3)?.css['font-size'] === '16px', twice);

// while a slider or colour is dragged: the same look, but values are set (not removed), so the live preview stays fast
const own1 = upsertEdit([], cardBase(1), { color: 'red' }).edits;
const dragged = settleGroupChange(upsertEdit(own1, groupBase, { color: 'blue' }).edits, undefined, { color: 'blue' }, undefined, { included: idsOf(own1, [1]), left: [] }, { preview: true });
ok('dragging: a selected card’s own colour is set to the group’s new one (nothing is removed yet)', own(dragged, 1)?.css.color === 'blue' && groupOf(dragged)?.css.color === 'blue', dragged);
const letGo = settleGroupChange(upsertEdit(own1, groupBase, { color: 'blue' }).edits, undefined, { color: 'blue' }, undefined, { included: idsOf(own1, [1]), left: [] });
ok('…letting go: its own colour is removed and the group’s applies', !own(letGo, 1) && groupOf(letGo)?.css.color === 'blue');

// the stylesheet agrees: an element's own rule is stronger than the group's
const css = compileEdits(edits);
ok('the compiled stylesheet still makes an element’s own rule stronger than the group’s', /\]\[data-ww-e\]\[data-ww-e\]:is\(#ww-lift#ww-lift#ww-lift,\*\)\{/.test(css) && /\]\[data-ww-e\]:is\(#ww-lift#ww-lift#ww-lift,\*\)\{color:orange/.test(css), css);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
