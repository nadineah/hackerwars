// Edit Mode's side panel: a change that changes nothing is no step; the colour picker's Esc lets the caller put back
// exactly what was there; stored pictures an undo took out of a design survive the clean-up (fresh, or held by an
// open editor) (jsdom).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Event', 'KeyboardEvent', 'getComputedStyle', 'CSS', 'requestAnimationFrame', 'cancelAnimationFrame']) if (!(k in g)) g[k] = (dom.window as any)[k];
g.window = dom.window;

// chrome.storage as two plain maps (local and session)
const local: Record<string, unknown> = {};
const session: Record<string, unknown> = {};
const area = (m: Record<string, unknown>) => ({
  get: async (k: string | string[] | null) => (k === null ? { ...m } : Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in m).map((x) => [x, m[x]]))),
  set: async (o: Record<string, unknown>) => void Object.assign(m, o),
  remove: async (k: string | string[]) => void (Array.isArray(k) ? k : [k]).forEach((x) => delete m[x]),
});
g.chrome = { storage: { local: area(local), session: area(session), onChanged: { addListener: () => undefined } }, runtime: { sendMessage: async () => undefined, onMessage: { addListener: () => undefined } } };

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

(async () => {
  const { sameEdits } = await import('../src/sidepanel/Editor');
  const { colourPop } = await import('../src/shared/colourPop');
  const { gcArt, holdArt, markArtFresh } = await import('../src/shared/storage');
  const { artKey } = await import('../src/shared/art');

  // ---- no-op changes (apply returns early on them)
  const e1 = { id: 'a', target: { selector: 'h1' }, css: { color: 'red' }, label: 'Heading', updatedAt: 1 } as any;
  ok('the same list again is no change', sameEdits([e1], [{ ...e1 }]));
  ok('only a newer time is no change (a value set again)', sameEdits([e1], [{ ...e1, updatedAt: 99 }]));
  ok('a different value is a change', !sameEdits([e1], [{ ...e1, css: { color: 'blue' } }]));
  ok('an edit more is a change', !sameEdits([e1], [e1, { ...e1, id: 'b' }]));

  // ---- the colour picker's Esc
  const esc = (el: Element) => el.dispatchEvent(new (dom.window as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const anchor = document.createElement('button');
  document.body.append(anchor);
  {
    const inputs: string[] = [];
    const closes: (string | null)[] = [];
    let cancelled = 0;
    colourPop({ start: '#ffffff', anchor: () => anchor, ignore: anchor, host: document.body, label: 'Background', onInput: (h) => inputs.push(h), onClose: (h) => closes.push(h), onCancel: () => cancelled++ });
    esc(document.querySelector('.cp')!);
    ok('Esc with onCancel: the caller puts back what was there, no made-up colour is sent (none stays none)', cancelled === 1 && inputs.length === 0 && closes.length === 1 && closes[0] === null, { cancelled, inputs, closes });
    ok('the picker is gone', !document.querySelector('.cp'));
  }
  {
    const inputs: string[] = [];
    colourPop({ start: '#123456', anchor: () => anchor, ignore: anchor, host: document.body, label: 'Gradient colour', onInput: (h) => inputs.push(h), onClose: () => undefined });
    esc(document.querySelector('.cp')!);
    ok('Esc without onCancel sends the start colour back, as before (the gradient bar)', inputs.length === 1 && inputs[0] === '#123456', inputs);
  }

  // ---- a colour that is none (clear): the picker opens on white, but white is a real choice there
  const pickNone = (type?: string) => {
    const closes: (string | null)[] = [];
    colourPop({ start: '#ffffff', none: true, anchor: () => anchor, ignore: anchor, host: document.body, label: 'Background', onInput: () => undefined, onClose: (h) => closes.push(h), onCancel: () => undefined });
    const field = document.querySelector('.cp input') as HTMLInputElement;
    if (type) {
      field.value = type;
      field.dispatchEvent(new (dom.window as any).Event('input', { bubbles: true }));
    }
    (document.querySelector('.cp-done') as HTMLButtonElement).click();
    return closes;
  };
  ok('none, then white chosen: white is kept', pickNone('#ffffff')[0] === '#ffffff');
  ok('none, opened and closed without choosing: stays none', pickNone()[0] === null);

  // ---- stored pictures and the clean-up
  const pic = { data: `data:image/png;base64,${'A'.repeat(40)}`, w: 10, h: 10, prompt: 'p' };
  const A = 'ww-asset-art:aaaaaaaaaaaa';
  const B = 'ww-asset-art:bbbbbbbbbbbb';
  local[artKey(A)] = pic;
  await markArtFresh(artKey(A));
  local['site:b.com'] = [{ id: 'd1', css: `a{background:url("${A}")}` }];
  await gcArt();
  ok('a picture a design uses stays', artKey(A) in local);
  local['site:b.com'] = [{ id: 'd1', css: '' }]; // an undo took it out of the design again
  await gcArt();
  ok('a fresh picture stays fresh after a design used it (an undo took it out; a redo can bring it back)', artKey(A) in local);
  local[artKey(B)] = pic; // stored long ago (not fresh), used by no design now
  await holdArt('editor-1', [B]);
  await gcArt();
  ok('an older picture an open editor holds (its undo steps) stays', artKey(B) in local);
  (session['heldArt:editor-1'] as { at: number }).at = Date.now() - 11 * 60_000;
  await gcArt();
  ok('once the editor stopped renewing it (closed long ago), it goes', !(artKey(B) in local));
  await holdArt('editor-1', []);
  ok('an empty list takes the holder away', !('heldArt:editor-1' in session));

  // a worker that restarted knows only what it marked since: marking a new picture keeps the earlier run's marks
  const C = 'ww-asset-art:cccccccccccc';
  const D = 'ww-asset-art:dddddddddddd';
  session.freshArt = { ...(session.freshArt as object), [artKey(C)]: Date.now() }; // marked by the worker before it stopped
  await markArtFresh(artKey(D));
  const marks = session.freshArt as Record<string, number>;
  ok('after a restart, a new mark adds to the earlier ones (they stay protected)', artKey(C) in marks && artKey(D) in marks, Object.keys(marks));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.log('FAIL threw', e?.stack ?? e);
  process.exit(1);
});
