// Regression tests for what the third Codex review's second pass found (docs/engine/REPORT.md, section 5): looks that
// hide or resize, colour words inside a structural value, words about looks that granted structure, undo against the
// person's "keep", lengths in units that cannot be bounded, controls put out of reach without being named, limits that
// held per batch only, declarations cut off on the way to being saved, and four faults in how a session ends.
import { capabilitiesFor, classOf, isColourValue } from '../src/engine/scope';
import { checkBatch, type CheckContext } from '../src/engine/ops';
import { checkCss } from '../src/engine/cssPolicy';
import { DEFAULT_CONFIG, DEFAULT_LIMITS } from '../src/engine/config';
import { emptyDraft, overflowOf, type DraftState, type TargetRef } from '../src/engine/draft';
import { runSession, type Host, type SessionInput } from '../src/engine/orchestrator';
import { scriptedDesigner } from '../src/engine/providers/mock';
import { loadVm, runJob } from './support/vm';
import { pictureWork } from '../src/content/picture';
import type { Capabilities, Issue, QualityReport, Scene, SceneGroup } from '../src/engine/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};
const caps = (prompt: string): Capabilities => capabilitiesFor({ prompt, level: 2, refinement: false });
const group = (id: string, kind: SceneGroup['kind'], selector: string, more: Partial<SceneGroup> = {}): SceneGroup => ({ id, kind, tag: 'div', selector, count: 1, box: [0, 0, 200, 60], free: ['::after', '::before'], ...more });

// ------------------------------------------------------------------------------------------- 1. looks that are not looks
{
  const hides = [['font-size', '0'], ['font-size', '1px'], ['font', '0/0 a'], ['filter', 'opacity(0)'], ['filter', 'opacity(10%)'], ['line-height', '0'], ['letter-spacing', '-2em'], ['font-size', '0.01vw'], ['color', 'transparent'], ['-webkit-text-fill-color', 'rgba(0,0,0,0)'], ['color', '#0000'], ['opacity', '0.1'], ['opacity', '10%'], ['mask-size', '0'], ['-webkit-mask-box-image', 'none']];
  const moves = [['text-indent', '-9999px'], ['padding', '0 0 0 900px'], ['padding', '-20px'], ['object-fit', 'none'], ['offset-path', 'path("M0 0L900 900")'], ['border-spacing', '900px'], ['text-overflow', 'clip'], ['font-size-adjust', '0'], ['width', '0'], ['display', 'none'], ['transform', 'scale(0)']];
  const looks = [['border', '60px solid #a37'], ['outline', '80px solid #000'], ['box-shadow', '0 0 400px 40px rgba(0,0,0,.5)'], ['font-size', '220px'], ['font-size', 'var(--site-size)'], ['font-size', '8px'], ['filter', 'blur(40px)'], ['line-height', '6'], ['letter-spacing', '2em'], ['stroke-width', '40px'], ['font-size', '18px'], ['font-size', '1.2rem'], ['font-size', 'large'], ['font', 'italic 600 16px/1.4 "Inter", sans-serif'], ['line-height', '1.5'], ['letter-spacing', '0.05em'], ['border', '2px dashed #a37'], ['border-radius', '14px'], ['outline', '2px solid #fff'], ['box-shadow', '0 12px 40px rgba(0,0,0,.3)'], ['text-shadow', '0 1px 2px #000'], ['filter', 'saturate(1.2) brightness(.9)'], ['backdrop-filter', 'blur(18px)'], ['opacity', '0.85'], ['color', 'var(--accent)'], ['color', 'rgba(20, 20, 20, 0.9)'], ['background', 'linear-gradient(120deg, #123, #456)'], ['background-color', 'var(--ww-theme-bg)'], ['padding', '8px 16px'], ['text-decoration', 'underline wavy #f0a'], ['transition', 'background-color .2s ease'], ['font-family', '"Fraunces", serif'], ['text-align', 'center'], ['fill', '#fa0'], ['-webkit-text-stroke', '1px #000']];
  // (owner's decision: only what makes content disappear is held back; how large, wide or far a look goes is the designer's)
  ok('a "look" that takes content away is hiding', hides.every(([p, v]) => classOf(p, v) === 'hide'), hides.filter(([p, v]) => classOf(p, v) !== 'hide').map(([p, v]) => `${p}:${v}=${classOf(p, v)}`));
  ok('what moves, sizes or reflows is still layout, whatever it is called', moves.every(([p, v]) => classOf(p, v) === 'layout' || classOf(p, v) === 'never'), moves.filter(([p, v]) => classOf(p, v) === 'style' || classOf(p, v) === 'hide').map(([p, v]) => `${p}:${v}=${classOf(p, v)}`));
  ok('there is no list of permitted looks: a property nobody named is a look (owner\'s decision)', classOf('some-new-property', 'x') === 'style' && classOf('font-palette', 'dark') === 'style' && classOf('text-box-trim', 'trim-both') === 'style');
  ok('ordinary looks are still looks', looks.every(([p, v]) => classOf(p, v) === 'style'), looks.filter(([p, v]) => classOf(p, v) !== 'style').map(([p, v]) => `${p}:${v}=${classOf(p, v)}`));

  const ctx: CheckContext = { caps: caps('an enchanted forest'), limits: DEFAULT_LIMITS, groups: new Map([['g1', group('g1', 'heading', 'h2.title')]]), assets: new Map(), decorations: new Set(), revision: 1, variables: new Set(['--page-bg']) };
  const r = checkBatch({ styles: [{ target: 'g1', css: { 'font-size': '0', filter: 'opacity(0)', 'text-indent': '-9999px', color: '#2a4' } }, { target: 'g1', look: 'hover', css: { 'font-size': '0', color: '#3b5' } }] }, ctx);
  ok('in a batch: refused in the normal look and in a hover look, the rest kept', JSON.stringify(r.batch.styles.map((s) => s.css)) === '[{"color":"#2a4"},{"color":"#3b5"}]' && r.problems.length === 4, [r.batch.styles, r.problems.map((p) => p.at)]);
  const g = checkBatch({ styles: [{ target: 'g1', css: { background: 'linear-gradient(90deg, #f0a, #0af)', '-webkit-background-clip': 'text', '-webkit-text-fill-color': 'transparent' } }, { target: 'g1', css: { '-webkit-text-fill-color': 'transparent' } }] }, ctx);
  ok('text filled with a gradient may be see-through together with the clip that shows it; see-through text alone may not', g.batch.styles.length === 1 && g.batch.styles[0].css['-webkit-text-fill-color'] === 'transparent' && g.problems.length === 1, [g.batch.styles, g.problems]);
  const css = checkCss('.card{font-size:0;color:#123;text-indent:-999px;filter:opacity(0)} @keyframes k{to{font-size:0;color:#456;filter:opacity(0)}}', caps('an enchanted forest'));
  ok('custom CSS and animation frames are held to the same', !/font-size|999px|opacity\(0\)/.test(css.css) && /#123/.test(css.css) && /#456/.test(css.css), css.css);
}

// ------------------------------------------------------------------------------------------- 2. a colour word is not a colour
{
  ok('a value is a colour as a whole or not at all', ['#fff', '#12345678', 'rebeccapurple', 'rgb(1 2 3 / 50%)', 'hsl(120deg, 40%, 50%)', 'linear-gradient(120deg, #123 0%, rgba(4,5,6,.5) 100%)', 'transparent'].every(isColourValue) && !['var(--red, 0px)', 'red 0px', '0px', 'none', 'calc(1px + red)', 'url(x)', 'redd', 'rgb(var(--x))', 'linear-gradient(var(--a), red)', '"Inter", red', ''].some(isColourValue), ['var(--red, 0px)', 'red 0px', 'rgb(var(--x))'].map(isColourValue));
  ok('"var(--red, 0px)" in a variable is not a look', classOf('--size', 'var(--red, 0px)') !== 'style' && classOf('--size', 'red') === 'style');
  const known = new Set(['--page-bg']);
  ok('with the scene\'s list in hand, only a listed colour variable is written, even with a colour (a colour is the wrong value for a width, and that too changes the layout)', classOf('--page-bg', '#102030', known) === 'style' && classOf('--sidebar-width', '#102030', known) === 'layout' && classOf('--ww-popup-bg', '#102030', known) === 'style' && classOf('--ww-popup-bg', '0px', known) !== 'style');
  const ctx: CheckContext = { caps: caps('an enchanted forest'), limits: DEFAULT_LIMITS, groups: new Map(), assets: new Map(), decorations: new Set(), revision: 1, variables: known };
  const r = checkBatch({ styles: [{ target: 'page', css: { '--page-bg': '#102030', '--size': 'var(--red, 0px)', '--other': '#123' } }] }, ctx);
  ok('in a batch: the listed one is set, the others are refused and the model is told which may be set', JSON.stringify(r.batch.styles[0].css) === '{"--page-bg":"#102030"}' && r.problems.length === 2 && r.problems.every((p) => /colour variables the scene lists|set to a colour/.test(p.why)), r.problems);
  ok('custom CSS the same', (() => { const c = checkCss(':root{--page-bg:#102030;--size:var(--red, 0px);--other:#123}', caps('an enchanted forest'), known).css; return /--page-bg/.test(c) && !/--size|--other/.test(c); })());
}

// ------------------------------------------------------------------------------------------- 3. words about looks grant no structure
{
  const looks = ['Use a grid pattern in the background', 'make the shadows smaller', 'Remove the red border', 'get rid of the rounded corners', 'no more gradients please', 'a compact font with bigger letters', 'remove the underlines from links', 'make the text bigger', 'take away the glow effect', 'graph paper lines, a stacked paper texture'];
  const structure = ['two columns for the cards', 'make the player bigger', 'move the sidebar to the right', 'hide the comments', 'remove the banner', 'a grid of three columns', 'make it more compact', 'remove the sidebar and its border', 'put the search at the top', 'get rid of Shorts'];
  ok('a request about a look asks for no layout and no hiding, whatever words it uses', looks.every((p) => !caps(p).layout && !caps(p).hide), looks.filter((p) => caps(p).layout || caps(p).hide));
  ok('a request about the site\'s parts still does', structure.every((p) => caps(p).layout || caps(p).hide), structure.filter((p) => !caps(p).layout && !caps(p).hide));
  ok('words that leave no doubt count also next to a look word', caps('move the sidebar and give it a red border').layout && caps('resize the header, keep its shadow').layout);
}

// ------------------------------------------------------------------------------------------- 4-6. the tools
{
  const groups = new Map([['g1', group('g1', 'sidebar', 'aside.guide')], ['g2', group('g2', 'search', 'input[name="q"]', { tag: 'input', interactive: true })], ['g3', group('g3', 'navigation', 'nav.top')], ['g4', group('g4', 'card', 'div.card', { count: 6 })], ['g5', group('g5', 'header', '#masthead')]]);
  const ctx = (prompt: string, more: Partial<CheckContext> = {}): CheckContext => ({ caps: caps(prompt), limits: DEFAULT_LIMITS, groups, assets: new Map(), decorations: new Set(), revision: 1, ...more });
  const layout = (prompt: string, ops: unknown[], more: Partial<CheckContext> = {}) => checkBatch({ layout: ops }, ctx(prompt, more));

  const undo = { hidden: new Set(['aside.guide']), laidOut: new Set(['div.card']), moved: new Set<string>() };
  ok('taking earlier layout work off is refused when the person said the layout is to stay', (() => { const r = layout('make it blue; don\'t change the layout', [{ do: 'reset', target: 'g4' }, { do: 'show', target: 'g1' }], undo); return r.batch.layout.length === 0 && r.problems.length === 2 && /layout to stay as it is/.test(r.problems[0].why); })());
  ok('…and for the part they said to leave alone', (() => { const r = layout('make it blue, but leave the sidebar alone', [{ do: 'show', target: 'g1' }, { do: 'reset', target: 'g4' }], undo); return r.batch.layout.length === 1 && r.batch.layout[0].do === 'reset' && /left as it is/.test(r.problems[0].why); })());
  ok('…and stays possible otherwise, also in a request that grants no layout', layout('make it blue', [{ do: 'reset', target: 'g4' }, { do: 'show', target: 'g1' }], undo).batch.layout.length === 2);

  const refused = (r: ReturnType<typeof layout>) => r.batch.layout.length === 0 && r.problems.length > 0;
  ok('lengths whose size on the page cannot be known are not taken: 25rem of padding is not "up to 400px"', refused(layout('make the cards more compact', [{ do: 'space', target: 'g4', padding: '25rem' }])) && refused(layout('make the cards more compact', [{ do: 'space', target: 'g4', padding: '50vw' }])) && refused(layout('make the cards more compact', [{ do: 'space', target: 'g4', gap: '10em' }])) && layout('make the cards more compact', [{ do: 'space', target: 'g4', padding: '24px 16px', gap: '12px' }]).batch.layout.length === 1);
  ok('a size may be a share of its container or the window, but not a sliver of it', refused(layout('resize the cards', [{ do: 'resize', target: 'g4', width: '1%' }])) && refused(layout('resize the cards', [{ do: 'resize', target: 'g4', width: '20em' }])) && layout('resize the cards', [{ do: 'resize', target: 'g4', width: '50%', maxWidth: '640px' }]).batch.layout.length === 1);

  const side = 'put the cards side by side';
  ok('a search field is not shifted, clipped, sized or wrapped in a request that does not name it', ['shift', 'clip', 'resize', 'wrap', 'space', 'item'].every((tool) => refused(layout(side, [{ do: tool, target: 'g2', dx: '-100vw', overflow: 'hidden', width: '40px', text: 'clamp', lines: 1, padding: '4px', grow: 1 }]))), ['shift', 'clip', 'resize', 'wrap', 'space', 'item'].filter((tool) => !refused(layout(side, [{ do: tool, target: 'g2', dx: '-100vw', overflow: 'hidden', width: '40px', text: 'clamp', lines: 1, padding: '4px', grow: 1 }]))));
  ok('…nor a navigation or a header put out of reach that way; arranging or spacing them is still possible', refused(layout(side, [{ do: 'shift', target: 'g3', dx: '-100vw' }])) && refused(layout(side, [{ do: 'clip', target: 'g5', overflow: 'hidden' }])) && refused(layout(side, [{ do: 'resize', target: 'g3', width: '40px' }])) && layout(side, [{ do: 'space', target: 'g3', padding: '8px' }, { do: 'arrange', target: 'g5', as: 'row' }]).batch.layout.length === 2);
  ok('…and when the person names it, it is', layout('make the search bar wider', [{ do: 'resize', target: 'g2', width: '480px' }]).batch.layout.length === 1 && layout('move the navigation down a little', [{ do: 'shift', target: 'g3', dy: '8px' }]).batch.layout.length === 1);
}

// ------------------------------------------------------------------------------------------- 7-8. what a design can hold
{
  const ref = (selector: string): TargetRef => ({ selector, tag: 'div', kind: 'card', count: 1, free: [] });
  const many = Object.fromEntries(['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius', 'outline-color', 'outline-style', 'outline-width', 'outline-offset', 'box-shadow', 'text-shadow', 'font-family', 'font-weight', 'font-style', 'font-size', 'letter-spacing', 'word-spacing', 'line-height', 'text-decoration-color', 'text-decoration-line', 'text-decoration-style', 'text-transform', 'text-align', 'filter', 'mix-blend-mode', 'accent-color', 'fill'].map((p) => [p, p.includes('color') || p === 'fill' ? '#123456' : p.includes('style') ? 'solid' : p.includes('width') || p.includes('radius') || p.includes('offset') || p.includes('spacing') ? '2px' : p === 'font-family' ? 'serif' : p === 'font-weight' ? '600' : p === 'font-size' ? '16px' : p === 'line-height' ? '1.4' : p === 'text-align' ? 'left' : p === 'text-transform' ? 'none' : p === 'text-decoration-line' ? 'underline' : p === 'mix-blend-mode' ? 'normal' : p === 'filter' ? 'none' : '0 0 2px #000']));
  const full: DraftState = { ...emptyDraft(), styles: [{ ref: ref('div.card'), normal: many, hover: {}, focus: {} }] };
  ok('forty declarations on one part can be saved', Object.keys(many).length === 40 && overflowOf(full, [], 24) === null, [Object.keys(many).length, overflowOf(full, [], 24)]);
  const withLayout: DraftState = { ...full, layout: [{ ref: ref('div.card'), css: { width: '320px' } }] } as DraftState;
  ok('a layout declaration on top of them would be cut off without a word: the batch is refused instead, with the reason', /more declarations than can be saved/.test(overflowOf(withLayout, [], 24) ?? ''), overflowOf(withLayout, [], 24));
  const decorated: DraftState = { ...emptyDraft(), decorations: Array.from({ length: 25 }, (_v, i) => ({ id: `d${i + 1}`, asset: 'a1', token: 'ww-asset-art:000000000001', w: 10, h: 10, ref: ref(`div.c${i}`), placement: 'background' as const })) };
  ok('the limit on decorations holds for the design as a whole, not for each batch', /at most 24 decorations/.test(overflowOf(decorated, [], 24) ?? '') && overflowOf({ ...decorated, decorations: decorated.decorations.slice(0, 24) }, [], 24) === null);
}

// ------------------------------------------------------------------------------------------- the session's end
const LIST: SceneGroup[] = [group('', 'sidebar', 'aside.guide'), group('', 'card', 'div.card', { count: 6 })];
const scene = (revision: number): Scene => ({ revision, host: 'site.test', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 3000, dpr: 1 }, tone: 'light', palette: ['#ffffff'], groups: LIST, protected: [] });
interface Page { host: Host; previews: number; stored: string[] }
/** `answers`: what each preview says (ok and the issues found); the last one repeats. */
function page(answers: { ok: boolean; issues?: Issue[] }[], more: Partial<Host> = {}): Page {
  const p = { previews: 0, stored: [] } as unknown as Page;
  let rev = 1;
  p.host = {
    scene: async () => scene(rev),
    baseline: async () => undefined,
    preview: async () => {
      const a = answers[Math.min(p.previews, answers.length - 1)];
      p.previews++;
      if (!a.ok) return { ok: false, why: 'the tab was closed or is on another site now' };
      const found = a.issues ?? [];
      const report: QualityReport = { revision: ++rev, checked: 10, passed: 10 - found.length, fixed: 0, issues: found, untested: [], truncated: false };
      return { ok: true, scene: scene(rev), report };
    },
    sandbox: async (job, ms, memoryMb) => runJob(job, { ms, memoryBytes: (memoryMb ?? 64) * 1024 * 1024 }),
    picture: async (work) => pictureWork(work),
    storeArt: async (a) => {
      p.stored.push(a.svg);
      return `ww-asset-art:${String(p.stored.length).padStart(12, '0')}`;
    },
    artSvg: async (token) => p.stored[Number(token.slice(-12)) - 1] ?? null,
    lookup: async () => '',
    screenshot: async () => ({ ok: false, why: 'none in this test' }),
    groupsAt: async () => [],
    progress: () => undefined,
    ...more,
  };
  return p;
}
const input = (prompt: string, designer: SessionInput['designer'], more: Partial<SessionInput> = {}): SessionInput => ({ session: 's1', prompt, history: [], images: [], host: 'site.test', path: '/', scope: 'site', level: 2, refinement: false, caps: caps(prompt), config: { ...DEFAULT_CONFIG, enabled: true, limits: { ...DEFAULT_LIMITS } }, designer, model: 'mock-designer', paint: false, signal: new AbortController().signal, ...more });
const exec = (args: Record<string, unknown>): { calls: [string, Record<string, unknown>][] } => ({ calls: [['execute_design', { doing: 'x', ...args }]] });
const finish = { calls: [['finish', { name: 'T', reply: 'Done.' }]] as [string, Record<string, unknown>][] };
const colour = (c: string) => exec({ ops: { styles: [{ target: 'g1', css: { 'background-color': c } }] } });

async function sessions() {
  await loadVm();
  // jsdom for the picture tool only
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const g = globalThis as any;
  for (const k of ['window', 'document', 'Node', 'Element', 'DOMParser', 'XMLSerializer', 'NodeFilter']) g[k] ??= (dom.window as any)[k];

  {
    // a fix that could not be shown is not saved: the pop-up colours are added after the batch was shown; if the page
    // then goes away, the session ends with the draft the page did show
    const popup: Issue = { id: 'q1', kind: 'popup', target: 'page', severity: 'low', confidence: 'medium', details: 'menus will keep the site\'s own colours' };
    const p = page([{ ok: true, issues: [popup] }, { ok: false }]);
    const d = scriptedDesigner((_r, step) => (step === 0 ? exec({ ops: { theme: { palette: { bg: '#102030', surface: '#203040', text: '#ffffff' } }, styles: [{ target: 'g1', css: { 'background-color': '#102030' } }] } }) : finish));
    const out = await runSession(input('a midnight theme', d), p.host);
    ok('a fix the page never showed is not part of what is saved', out.changed && !/--ww-popup-bg/.test(out.css) && out.edits.some((e) => e.css['background-color'] === '#102030'), [out.changed, out.css]);
  }
  {
    // the last batch could not be shown at all, and neither can the draft at the end: what stands is the batch before
    const p = page([{ ok: true }, { ok: false }]);
    const d = scriptedDesigner((_r, step) => (step === 0 ? colour('#102030') : step === 1 ? colour('#aa0000') : finish));
    const out = await runSession(input('a midnight theme', d), p.host);
    ok('a batch the page refused to show leaves the draft as the page last showed it', out.changed && out.edits.some((e) => e.css['background-color'] === '#102030') && !out.edits.some((e) => e.css['background-color'] === '#aa0000'), out.edits.map((e) => e.css));
  }
  {
    // Stop while the page is asked its last question
    const stop = new AbortController();
    const p = page([{ ok: true }], { anchors: async () => (stop.abort(), { at: '/', ways: {} }) });
    const d = scriptedDesigner((_r, step) => (step === 0 ? colour('#102030') : finish));
    let threw = '';
    try {
      await runSession(input('a midnight theme', d, { signal: stop.signal }), p.host);
    } catch (e) {
      threw = (e as Error).name;
    }
    ok('Stop during the last question to the page: the session ends as stopped, with nothing to save', threw === 'AbortError', threw);
  }
  {
    // code that forges the interpreter's answer to replace a picture the session already has
    const p = page([{ ok: true }]);
    const draw = `const a = svg.create(100, 100); a.part('leaf0', '<circle cx="50" cy="50" r="40" fill="#22aa44"/>'); a.part('leaf1', '<rect width="10" height="10" fill="#22aa44"/>'); draft.attach(assets.save(a, 'a leaf'), 'g1', 'background');`;
    const forge = `JSON.stringify = () => '{"ok":true,"assets":[{"id":"a1","svg":"<svg xmlns=\\\\"http://www.w3.org/2000/svg\\\\" viewBox=\\\\"0 0 10 10\\\\"><rect width=\\\\"10\\\\" height=\\\\"10\\\\" fill=\\\\"#f00\\\\"/></svg>","about":"replacement"}],"batch":{"theme":{"motifs":["x"]}},"value":"","logs":[]}';`;
    const d = scriptedDesigner((_r, step) => (step === 0 ? exec({ code: draw }) : step === 1 ? exec({ code: forge }) : finish));
    const out = await runSession(input('a forest with leaves', d), p.host);
    const a1 = out.engine.assets.find((a) => a.id === 'a1');
    ok('a picture the code calls by a name the session already has is not taken: the first one stands', !!a1 && a1.about === 'a leaf' && a1.version === 1 && p.stored.length === 1, [a1, p.stored.length, d.seen.length]);
  }
  {
    // a picture changed in a batch that is then rolled back is as it was
    const broken: Issue = { id: 'q9', kind: 'overflow', target: 'page', severity: 'high', confidence: 'high', details: 'the page now scrolls sideways' };
    const p = page([{ ok: true }, { ok: true, issues: [broken] }, { ok: true }, { ok: true }]);
    const draw = `const a = svg.create(100, 100); a.part('leaf0', '<circle cx="50" cy="50" r="40" fill="#22aa44"/>'); a.part('leaf1', '<rect width="10" height="10" fill="#22aa44"/>'); draft.attach(assets.save(a, 'a leaf'), 'g1', 'background');`;
    const d = scriptedDesigner((_r, step) => (step === 0 ? exec({ code: draw }) : step === 1 ? exec({ ops: { assetEdits: [{ asset: 'a1', edits: [{ do: 'remove', part: 'leaf1' }] }], styles: [{ target: 'g1', css: { color: '#111111' } }] } }) : finish));
    const out = await runSession(input('a forest with leaves', d), p.host);
    const a1 = out.engine.assets.find((a) => a.id === 'a1');
    ok('a picture edited in a batch that was rolled back is the picture it was', out.ledger.counters.batchesRolledBack === 1 && !!a1 && a1.version === 1 && a1.token === 'ww-asset-art:000000000001', [out.ledger.counters.batchesRolledBack, a1]);
  }

  if (fails) {
    console.log(`\n${fails} failed`);
    process.exit(1);
  }
  console.log('\nall passed');
}
void sessions();
