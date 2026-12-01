// Add with Claude (docs/spec-add-with-claude.md): Claude's answer read as a plan, turned into items for the page,
// drawn pictures cleaned, and repeating elements placed next to each element like one (also ones loaded later).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Text', 'getComputedStyle', 'CSS', 'DOMParser', 'XMLSerializer']) g[k] = (dom.window as any)[k];
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
g.chrome = { storage: { local: { get: async () => ({}) } } };

import { MAX_ADD_ELEMENTS, placementFor, planChanges, planItems, readAddPlan, sessionSummary } from '../src/shared/addPlan';
import { cleanSvg, svgDataUrl } from '../src/shared/svgPicture';
import { addElement, detachCopy, validateEdits, type VisualEdit } from '../src/shared/edits';
import { buildTarget } from '../src/content/identity';
import { render, setAppliedEdits } from '../src/content/editLayer';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const read = (raw: unknown, painting = false, hasSelection = true) => readAddPlan(raw, { hasSelection, painting, behavior: (v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined) });
const el = (over: Record<string, unknown> = {}) => ({ kind: 'text', place: 'r1', position: 'after', text: 'Hi', declarations: 'color: red', ...over });
const SVG = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#c33"/></svg>';

// ---- the answer, read
const many = read({ elements: Array.from({ length: 20 }, () => el()), limits: '', reply: 'ok' });
ok(`at most ${MAX_ADD_ELEMENTS} elements`, many.elements.length === MAX_ADD_ELEMENTS);
const places = read({ elements: [el({ place: 'r7' }), el({ place: 'each:r3', every: 5 }), el({ place: 'each:selected' }), el({ place: 'nowhere' }), el({ place: 'r2', every: 5 })] });
ok('places: refs, each like one (with every), anything else floats', places.elements.map((e) => e.place).join() === 'r7,each:r3,each:selected,free,r2' && places.elements[1].every === 5 && places.elements[4].every === undefined, places.elements);
ok('"selected" needs a selection', read({ elements: [el({ place: 'each:selected' })] }, false, false).elements[0].place === 'free');
ok('no url() in its styles (a picture comes from "picture")', !('background' in read({ elements: [el({ declarations: 'background: url(https://x.y/a.png); color: red' })] }).elements[0].css));
const pics = read({ elements: [el({ kind: 'picture', picture: 'panda' }), el({ kind: 'picture', picture: 'ghost' })], pictures: [{ id: 'panda', svg: SVG, paint: { prompt: 'a panda' } }, { id: 'unused', svg: SVG }] });
ok('a picture element without its picture is left out; unused pictures too', pics.elements.length === 1 && pics.pictures.length === 1 && 'svg' in pics.pictures[0], pics);
const painted = read({ elements: [el({ kind: 'picture', picture: 'panda' })], pictures: [{ id: 'panda', svg: SVG, paint: { prompt: 'a panda', shape: 'wide' } }] }, true);
ok('with Paint pictures on, a described picture is painted', 'paint' in painted.pictures[0] && (painted.pictures[0] as any).paint.shape === 'wide' && (painted.pictures[0] as any).paint.transparent === true);
ok('a picture has no words', pics.elements[0].text === '');

// ---- what Claude is told about the chosen place
ok('the chosen place, in words', placementFor('auto') === undefined && /floating on top/.test(placementFor('free')!) && /^each:selected/.test(placementFor('each')!) && placementFor('inside') === 'inside the selected element');

// ---- the plan as items for the page
let ids = 0;
const newId = () => `ecccccc${++ids}`;
const refs = { r1: 't1', r3: 't3', r7: 't7' };
const plan = read({ elements: [el({ place: 'r7' }), el({ place: 'each:r3', every: 4 }), el({ place: 'free' }), el({ place: 'r9' }), el({ kind: 'picture', picture: 'p', place: 'r1' })], pictures: [{ id: 'p', svg: SVG }] });
const auto = planItems(plan, { where: 'auto', selectedId: 's1', refs, tokens: { p: 'ww-asset-art:0123456789ab' }, newId });
ok('Where it fits: Claude’s places (refs as tree ids, each repeats, free floats); an unknown ref is left out', auto.items.length === 4 && auto.skipped === 1 && JSON.stringify(auto.items[0].at) === '{"id":"t7"}' && JSON.stringify(auto.items[1].repeat) === '{"every":4}' && auto.items[2].at === 'free' && !auto.items[2].repeat, auto);
ok('a picture element shows its stored picture, fitted', auto.items[3].kind === 'image' && /ww-asset-art:0123456789ab/.test(auto.items[3].css!['background-image']) && auto.items[3].css!['background-size'] === 'contain');
ok('…and one whose picture could not be stored is left out', planItems(plan, { where: 'auto', selectedId: 's1', refs, tokens: {}, newId }).skipped === 2);
const kept = planItems(plan, { where: 'before', selectedId: 's1', refs, tokens: {}, newId });
ok('a chosen place is kept for every element; the request can still make one repeat', kept.items.every((i) => JSON.stringify(i.at) === '{"id":"s1"}' && i.position === 'before') && !!kept.items[1].repeat && !kept.items[0].repeat, kept.items);
const each = planItems(read({ elements: [el({ position: 'inside' }), el({ position: 'before' })] }), { where: 'each', selectedId: 's1', refs, tokens: {}, newId });
ok('Next to each one like it: every element repeats, after each (or inside each, when Claude chose that)', each.items.every((i) => !!i.repeat) && each.items[0].position === 'inside' && each.items[1].position === 'after');
ok('Floating on top: nothing repeats', planItems(plan, { where: 'free', selectedId: 's1', refs, tokens: {}, newId }).items.every((i) => i.at === 'free' && !i.repeat));

// ---- drawn pictures, cleaned
const dirty = cleanSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" onload="alert(1)"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><a href="https://x.y"><rect width="5" height="5"/></a><image href="https://x.y/a.png"/><use href="#c"/><circle id="c" r="3" fill="url(https://x.y/#g)" stroke="url(#g)"><animate attributeName="r" values="3;4;3" dur="2s" repeatCount="indefinite"/></circle><style>@import url(https://x.y/a.css); circle{animation:spin 2s infinite}</style></svg>`)!;
ok('scripts, event handlers, outside links and foreign content are taken out', !!dirty && !/script|onload|foreignObject|https:|<a\b|<image/i.test(dirty.svg), dirty?.svg);
ok('…references inside the picture, CSS and SMIL animation stay', /href="#c"/.test(dirty.svg) && /url\(#g\)/.test(dirty.svg) && /<animate/.test(dirty.svg) && /animation:spin/.test(dirty.svg), dirty.svg);
ok('people who ask for less motion: CSS animation stops, and a still version without SMIL is kept', /prefers-reduced-motion/.test(dirty.svg) && !!dirty.still && !/<animate/.test(dirty.still));
ok('its size comes from the viewBox', dirty.w === 20 && dirty.h === 10);
ok('a picture that draws nothing, or is not an SVG, is not used', cleanSvg('<svg viewBox="0 0 5 5"><script>x</script></svg>') === null && cleanSvg('<div>hi</div>') === null && cleanSvg('not svg') === null);
ok('…and is shown as a picture (a data address), never as markup', svgDataUrl(cleanSvg(SVG)!.svg).startsWith('data:image/svg+xml;base64,'));

// ---- repeating: one edit, a copy next to each element like one, also ones loaded later
document.body.innerHTML = '<main><div class="card">A</div><div class="card">B</div><div class="card">C</div></main>';
const first = document.querySelector('.card')!;
const { edits: rep, editId } = addElement([], buildTarget(first), 'image', 'after', { height: '40px' }, undefined, { each: 'div.card' });
const design = (edits: VisualEdit[]) => [{ id: 'd1', host: 'b.com', name: 'x', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: 1, edits } as any];
setAppliedEdits(design(rep));
const copies = () => [...document.querySelectorAll(`[data-ww-add="${editId}"]`)];
ok('a copy after each one, all one edit (marked alike)', copies().length === 3 && document.querySelectorAll('.card').length === 3 && copies().every((c) => c.previousElementSibling?.classList.contains('card') && c.getAttribute('data-ww-e') === editId));
document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div class="card">D</div>');
render();
ok('one the page loads later gets a copy too, without asking again', copies().length === 4 && copies()[3].previousElementSibling?.textContent === 'D');
render();
ok('placing again changes nothing (no extra copies)', copies().length === 4);
const every = addElement([], buildTarget(first), 'image', 'after', {}, undefined, { each: 'div.card', every: 2 });
setAppliedEdits(design(every.edits));
ok('every 2nd one', document.querySelectorAll(`[data-ww-add="${every.editId}"]`).length === 2 && document.querySelectorAll(`[data-ww-add="${every.editId}"]`)[0].previousElementSibling?.textContent === 'B');
ok('a repeating place survives loading (and a bad pattern does not)', validateEdits(rep)[0].insert?.each === 'div.card' && !validateEdits([{ ...rep[0], insert: { kind: 'image', position: 'after', each: 'div{}' } }])[0]?.insert?.each);

// ---- "Only this one"
const second = document.querySelectorAll('.card')[1];
const d = detachCopy(rep, editId, buildTarget(second))!;
setAppliedEdits(design(d.edits));
const own = document.querySelectorAll(`[data-ww-add="${d.editId}"]`);
ok('one copy becomes an element of its own; the others stay, that place left out', own.length === 1 && own[0].previousElementSibling === second && copies().length === 3 && !copies().some((c) => c.previousElementSibling === second), { own: own.length, copies: copies().length });
ok('…looking the same, and not repeating', d.edits.find((e) => e.id === d.editId)?.css.height === '40px' && !d.edits.find((e) => e.id === d.editId)?.insert?.each);
setAppliedEdits([]);

// ---- review fixes: two added after the same place stay put; "Only this one" never drops a place
document.body.innerHTML = '<main><div class="card">A</div><div class="card">B</div></main>';
const firstCard = document.querySelector('.card')!;
const one = addElement([], buildTarget(firstCard), 'text', 'after', {}, 'one', undefined, 'ed000001');
const two = addElement(one.edits, buildTarget(firstCard), 'text', 'after', {}, 'two', undefined, 'ed000002');
setAppliedEdits(design(two.edits));
const nodes = () => [...document.querySelectorAll('[data-ww-add]')];
const before1 = nodes();
render();
render();
ok('two added after the same place keep their nodes (no replacing each other every render)', before1.length === 2 && nodes().every((n, i) => n === before1[i]), nodes().map((n) => n.textContent));
setAppliedEdits([]);
let full = addElement([], buildTarget(firstCard), 'text', 'after', {}, 'x', { each: 'div.card' }, 'ed000003').edits;
full = full.map((e) => ({ ...e, insert: { ...e.insert!, skip: Array.from({ length: 200 }, (_, i) => ({ selectors: [`#s${i}`], tag: 'div' })) } }));
ok('"Only this one" stops at the limit instead of dropping an earlier place', detachCopy(full, 'ed000003', buildTarget(firstCard)) === null && validateEdits(full)[0].insert!.skip!.length === 200);

// ---- follow-ups: the session so far, and changes to what was added
const shownA = addElement([], buildTarget(first), 'image', 'after', { width: '40px', 'background-image': 'url("ww-asset-art:0123456789ab")' }, undefined, { each: 'div.card' }, 'eaaaaaa1');
const shownB = addElement(shownA.edits, buildTarget(first), 'text', 'before', { color: 'red' }, 'Hello there', undefined, 'eaaaaaa2');
ok('an added element keeps the id the panel chose', shownA.editId === 'eaaaaaa1' && shownB.editId === 'eaaaaaa2');
const turns = [
  { request: 'a panda after every card', reply: 'Drew a panda next to each card.', added: ['eaaaaaa1'] },
  { request: 'and a greeting', reply: 'Added a greeting.', added: ['eaaaaaa2', 'egone0001'] },
];
const sum = sessionSummary(turns, shownB.edits);
ok('the session: each request and reply, and what is still on the page by name', /1\. User: a panda after every card/.test(sum.text) && /You: Added a greeting/.test(sum.text) && sum.names.a1 === 'eaaaaaa1' && sum.names.a2 === 'eaaaaaa2' && !sum.names.a3, sum);
ok('…described in a few words (a picture, repeating; words and look)', /a1: picture, repeats next to each like it, look: .*width: 40px/.test(sum.text) && /a2: text, "Hello there", before its place, look: .*color: red/.test(sum.text), sum.text);
const follow = read({ elements: [], changes: [{ name: 'a1', declarations: 'width: 80px; background: url(https://x.y/a.png)' }, { name: 'a9', declarations: 'color: blue' }, { name: 'a2', picture: 'star' }], remove: ['a2', 'a7'], pictures: [{ id: 'star', svg: SVG }], limits: '', reply: 'Bigger.' });
ok('with no session, nothing earlier can be changed or removed', !follow.changes.length && !follow.remove.length, follow);
const follow2 = readAddPlan({ elements: [], changes: [{ name: 'a1', declarations: 'width: 80px; background: url(https://x.y/a.png)' }, { name: 'a9', declarations: 'color: blue' }, { name: 'a2', picture: 'star', text: 'Hi' }], remove: ['a3', 'a7'], pictures: [{ id: 'star', svg: SVG }], limits: '', reply: 'ok' }, { hasSelection: false, painting: false, behavior: () => undefined, names: ['a1', 'a2', 'a3'] });
ok('Claude changes or removes only what it was shown, by name (no url() in a change)', follow2.changes.map((c) => c.name).join() === 'a1,a2' && !('background' in follow2.changes[0].css) && follow2.remove.join() === 'a3' && follow2.pictures.length === 1, follow2);
const made = planChanges(follow2, { a1: 'eaaaaaa1', a2: 'eaaaaaa2', a3: 'eaaaaaa3' }, { star: 'ww-asset-art:aaaaaaaaaaaa' });
ok('the changes as edits: their ids, styles, a new picture and words', made.changes.length === 2 && made.changes[0].id === 'eaaaaaa1' && /ww-asset-art:aaaaaaaaaaaa/.test(made.changes[1].css['background-image']) && made.changes[1].text === 'Hi' && made.remove.join() === 'eaaaaaa3', made);
let n = 0;
ok('each new element gets an id from the panel', planItems(read({ elements: [el({ place: 'free' }), el({ place: 'free' })] }), { where: 'auto', selectedId: null, refs: {}, tokens: {}, newId: () => `ebbbbbb${++n}` }).items.map((i) => i.id).join() === 'ebbbbbb1,ebbbbbb2');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
