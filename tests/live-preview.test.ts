// Live preview while a slider or colour is dragged: only the changed edits are sent (one id per new edit for the
// whole drag), and the page updates them in a small preview sheet instead of rebuilding the full stylesheet, falling
// back to the full way whenever the preview sheet could not show the same result.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="a">A</div><div id="b">B</div></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'Text', 'getComputedStyle', 'CSS']) g[k] = (dom.window as any)[k];
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
g.chrome = { storage: { local: { get: async () => ({}) } } };

// jsdom has no constructable stylesheets: a small stand-in that records what the layer does with its sheet
let parses = 0;
let sets = 0;
class FakeStyle {
  props = new Map<string, [string, string]>();
  setProperty(p: string, v: string, prio = '') {
    sets++;
    this.props.set(p, [v, prio]);
  }
  getPropertyValue(p: string) {
    return this.props.get(p)?.[0] ?? '';
  }
}
class FakeSheet {
  cssRules: { selectorText: string; style: FakeStyle }[] = [];
  replaceSync(text: string) {
    parses++;
    this.cssRules = text
      .split('\n')
      .filter(Boolean)
      .map((r) => ({ selectorText: r.slice(0, r.lastIndexOf('{')), style: new FakeStyle() }));
  }
}
g.CSSStyleSheet = FakeSheet;
Object.defineProperty(document, 'adoptedStyleSheets', { value: [], writable: true, configurable: true });

import { previewDelta, upsertEdit, type EditBase, type VisualEdit } from '../src/shared/edits';
import { buildTarget } from '../src/content/identity';
import { previewChanged, setAppliedEdits, setWorkingEdits } from '../src/content/editLayer';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

/** Lets a full rebuild (it waits for pictures first) finish. */
const settle = () => new Promise((r) => setTimeout(r, 0));
const full = () => document.getElementById('ww-edits-style')?.textContent ?? '';
const sheet = () => (document as any).adoptedStyleSheets.at(-1) as FakeSheet | undefined;
const ruleFor = (id: string) => sheet()?.cssRules.find((r) => r.selectorText.includes(id));

(async () => {
  const baseA: EditBase = { target: buildTarget(document.getElementById('a')!), label: 'A', origin: 'site' };
  const baseB: EditBase = { target: buildTarget(document.getElementById('b')!), label: 'B', origin: 'site' };

  // ---------- previewDelta (the panel's side)
  const ids = new Map<string, string>();
  const step1 = previewDelta([], upsertEdit([], baseA, { padding: '4px' }).edits, ids);
  const step2 = previewDelta([], upsertEdit([], baseA, { padding: '5px' }).edits, ids);
  ok('a new edit keeps one id for the whole drag', step1.edits[0].id === step2.edits[0].id && step2.changed?.[0].id === step1.edits[0].id, [step1.edits, step2.edits]);
  const kept = upsertEdit(upsertEdit([], baseA, { color: 'red' }).edits, baseB, { color: 'blue' }).edits;
  const onlyB = upsertEdit(kept, { ...baseB, editId: kept[1].id }, { color: 'green' }).edits;
  const d = previewDelta(kept, onlyB, new Map());
  ok('only the edits that changed are sent', d.changed?.length === 1 && d.changed[0].id === kept[1].id, d.changed);
  const emptied = upsertEdit(kept, { ...baseB, editId: kept[1].id }, { color: null }).edits;
  ok('an edit removed: the full list is needed', previewDelta(kept, emptied, new Map()).changed === null);

  // ---------- the page's side
  const list: VisualEdit[] = upsertEdit([], baseA, { padding: '4px', color: 'red' }).edits;
  const e = list[0];
  await setWorkingEdits('d1', list);
  const before = full();
  ok('the full stylesheet has the kept value', before.includes('padding:4px'), before);

  parses = 0;
  sets = 0;
  previewChanged('d1', [{ ...e, css: { ...e.css, padding: '9px' } }]);
  ok('a step is shown in the preview sheet, the full stylesheet is left alone', full() === before && ruleFor(e.id)?.style.props.get('padding')?.[0] === '9px', sheet()?.cssRules);
  ok('its values are important, like the full stylesheet', ruleFor(e.id)?.style.props.get('padding')?.[1] === 'important');
  const parsed = parses;
  sets = 0;
  previewChanged('d1', [{ ...e, css: { ...e.css, padding: '10px' } }]);
  ok('the next step changes the value in place (no new rules, the unchanged value not set again)', parses === parsed && sets === 1 && ruleFor(e.id)?.style.props.get('padding')?.[0] === '10px', { parses, sets });
  ok('the preview sheet comes after every other one', sheet() instanceof FakeSheet);

  previewChanged('d1', [{ ...e, css: { padding: '10px' } }]);
  await settle();
  ok('a value taken away: the full stylesheet is rebuilt without it', !full().includes('color:red') && full().includes('padding:10px'), full());
  ok('…and the preview sheet is emptied', (sheet()?.cssRules.length ?? 0) === 0, sheet()?.cssRules);

  const now = upsertEdit([], baseA, { padding: '10px' }).edits;
  await setWorkingEdits('d1', now);
  const fresh = upsertEdit(now, baseB, { color: 'blue' }).edits[1];
  previewChanged('d1', [fresh]);
  await settle();
  ok('a new edit (its element not marked yet) takes the full way', full().includes(fresh.id) && document.getElementById('b')!.getAttribute('data-ww-e') === fresh.id, full());

  // another edit on the same element, later and just as specific, sets the same property: it must keep winning
  const one = upsertEdit([], baseA, { color: 'red' }).edits;
  const two = upsertEdit(one, { ...baseA, label: 'A again' }, { color: 'blue' }).edits;
  await setWorkingEdits('d1', two);
  const fullBefore = full();
  previewChanged('d1', [{ ...two[0], css: { color: 'pink' } }]);
  await settle();
  ok('an edit a later one overrides takes the full way, so the later one still wins', full() !== fullBefore && full().indexOf('pink') < full().indexOf('blue') && (sheet()?.cssRules.length ?? 0) === 0, full());

  await setWorkingEdits('d1', list);
  previewChanged('d1', [{ ...e, css: { ...e.css, padding: '20px' } }]);
  ok('(a step in the preview sheet)', !!ruleFor(e.id));
  await setWorkingEdits('d1', upsertEdit(list, { ...baseA, editId: e.id }, { padding: '20px' }).edits);
  ok('keeping the change: the full stylesheet has it and the preview sheet is emptied', full().includes('padding:20px') && (sheet()?.cssRules.length ?? 0) === 0);

  // text colour set by hand: its element is marked, so readability corrections (for Claude's changes) leave it alone
  const a = document.getElementById('a')!;
  ok('an element whose text colour was set by hand is marked', a.hasAttribute('data-ww-ec'));
  await setWorkingEdits('d1', upsertEdit([], baseA, { padding: '4px' }).edits);
  ok('…and unmarked when the colour is no longer set by hand', !a.hasAttribute('data-ww-ec'));
  const byClaude = upsertEdit([], baseA, { color: 'red' }, { by: 'claude' }).edits;
  await setWorkingEdits('d1', byClaude);
  ok('a colour Claude set is not marked (readability still applies to Claude’s changes)', !a.hasAttribute('data-ww-ec'));
  const picked = upsertEdit([], baseA, { color: 'teal' });
  const shadowByClaude = upsertEdit(picked.edits, { ...baseA, editId: picked.editId }, { 'box-shadow': '0 0 4px black' }, { by: 'claude' }).edits;
  await setWorkingEdits('d1', shadowByClaude);
  ok('a colour picked by hand stays protected when Claude later changes something else of it', a.hasAttribute('data-ww-ec') && shadowByClaude[0].by === 'claude' && !shadowByClaude[0].colourBy, shadowByClaude[0]);
  const recolouredByClaude = upsertEdit(shadowByClaude, { ...baseA, editId: picked.editId }, { color: 'navy' }, { by: 'claude' }).edits;
  await setWorkingEdits('d1', recolouredByClaude);
  ok('…until Claude changes the colour itself', !a.hasAttribute('data-ww-ec') && recolouredByClaude[0].colourBy === 'claude');
  const padOnly = upsertEdit([], baseA, { padding: '4px' }).edits;
  await setWorkingEdits('d1', padOnly);
  previewChanged('d1', [{ ...padOnly[0], css: { padding: '4px', color: 'red' } }]);
  await settle();
  ok('a live preview that sets a text colour by hand for the first time draws it the full way, so it is marked at once', a.hasAttribute('data-ww-ec') && full().includes('color:red'), full());

  // saves of the design being edited: its working copy is on the page, so nothing is drawn again
  const designOf = (edits: VisualEdit[], at: number) => ({ id: 'd1', host: 'b.com', name: 'x', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: 1, edits, editsUpdatedAt: at }) as any;
  setAppliedEdits([designOf(list, 1)]); // the page applied the design before Edit Mode started
  await setWorkingEdits('d1', list);
  previewChanged('d1', [{ ...e, css: { ...e.css, padding: '30px' } }]);
  setAppliedEdits([designOf(list, 2)]); // the editor saved meanwhile
  ok('a save of the design being edited does not redraw the page or clear a live preview in progress', ruleFor(e.id)?.style.props.get('padding')?.[0] === '30px', sheet()?.cssRules);
  await setWorkingEdits('d1', list); // the change is kept: the preview ends

  previewChanged('other', [{ ...e, css: { padding: '1px' } }]);
  ok('a step for a design not being edited is ignored', !full().includes('padding:1px') && (sheet()?.cssRules.length ?? 0) === 0);

  await setWorkingEdits(null);
  ok('leaving Edit Mode removes the preview sheet', !(document as any).adoptedStyleSheets.length);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
