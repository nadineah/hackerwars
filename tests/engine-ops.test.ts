// The design engine's trusted checks (docs/engine): what a request may change, which operations are kept, what custom
// CSS may hold, and how the draft compiles to the editor's own element edits.
import { capabilitiesFor, classOf, isRecolour, scopeLine } from '../src/engine/scope';
import { checkBatch, declarations, type CheckContext } from '../src/engine/ops';
import { checkCss } from '../src/engine/cssPolicy';
import { applyBatch, compileDraft, editIdFor, emptyDraft, mergedEdits, ownEditIds, PAGE_REF, reconcile, refOf, settleEdits, withoutParts, type DraftState } from '../src/engine/draft';
import { DEFAULT_LIMITS, effectiveConfig, HARD, MAX_PASSES, normalizeConfig } from '../src/engine/config';
import { validateEdits, compileEdits } from '../src/shared/edits';
import { modelFor } from '../src/shared/router';
import { AUTO_MODEL } from '../src/shared/types';
import type { Asset, Capabilities, SceneGroup } from '../src/engine/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

const caps = (prompt: string, level = 1, refinement = false) => capabilitiesFor({ prompt, level, refinement });
const group = (id: string, kind: SceneGroup['kind'], selector: string, more: Partial<SceneGroup> = {}): SceneGroup => ({ id, kind, tag: 'div', selector, count: 1, box: [0, 0, 200, 60], free: ['::after', '::before'], static: true, ...more });
const groups = new Map<string, SceneGroup>([
  ['g1', group('g1', 'header', 'header', { tag: 'header' })],
  ['g2', group('g2', 'card', 'div.card', { count: 24 })],
  ['g3', group('g3', 'search', 'input[name="q"]', { tag: 'input', free: [] })],
  ['g4', group('g4', 'media', 'img.thumb', { tag: 'img', free: [], count: 24, media: true })],
  ['g5', group('g5', 'navigation', 'nav', { tag: 'nav' })],
  ['g6', group('g6', 'text', 'p.note', { tag: 'p', count: 3 })],
]);
const TOKEN = 'ww-asset-art:0123456789ab';
const assets = new Map<string, Asset>([['a1', { id: 'a1', token: TOKEN, version: 1, w: 240, h: 120, about: 'leaves', parts: 'leaf1', bytes: 900, elements: 14, kind: 'drawn' }]]);
const ctx = (c: Capabilities, more: Partial<CheckContext> = {}): CheckContext => ({ caps: c, limits: DEFAULT_LIMITS, groups, assets, decorations: new Set(['d1']), revision: 3, ...more });
const resolve = (t: string) => (t === 'page' ? PAGE_REF : groups.has(t) ? refOf(groups.get(t)!) : null);

// ---- scope: what the person's words allow
{
  const pink = caps('Make YouTube pink');
  ok('a recolour is style only: no pictures, no layout, no hiding', pink.style && !pink.decorate && !pink.layout && !pink.hide && !pink.addElements, pink);
  ok('…also at the boldest intensity', !caps('make it pink', 3).decorate && !caps('dark mode', 3).layout);
  ok('recolour detection', isRecolour('Make YouTube pink') && isRecolour('dark mode') && isRecolour('blue and gold') && !isRecolour('enchanted forest') && !isRecolour('cozy cottagecore'));
  const forest = caps('Immersive enchanted forest', 3);
  ok('an intense look gets decoration but never layout or hiding', forest.decorate && !forest.layout && !forest.hide, forest);
  ok('cottagecore: decoration, no layout', caps('cozy cottagecore', 2).decorate && !caps('cozy cottagecore', 2).layout);
  ok('"move the sidebar to the right" allows layout', caps('Move the sidebar to the right').layout);
  ok('"hide Shorts" allows hiding, not layout', caps('Hide Shorts').hide && !caps('Hide Shorts').layout);
  ok('a look that cannot be had without restructuring calls for layout though it names no part', caps('Redesign this page as a magazine').layout && caps('focus mode: only the video').layout && caps('focus mode: only the video').hide && caps('declutter this page').hide && !caps('declutter this page').layout);
  ok('…while a look that styling can give does not, at any intensity (Bold is not a gate)', !caps('a minimalist dark theme', 3).layout && !caps('a minimalist dark theme', 3).hide && !caps('retro newsroom vibes', 3).hide);
  ok('the owner\'s setting: open leaves it to the designer (never for a recolour, never against a "keep the layout"), off grants none', capabilitiesFor({ prompt: 'enchanted forest', level: 2, refinement: false, structure: 'open' }).layout && !capabilitiesFor({ prompt: 'make it pink', level: 2, refinement: false, structure: 'open' }).layout && !capabilitiesFor({ prompt: 'enchanted forest but keep the layout as it is', level: 2, refinement: false, structure: 'open' }).layout && !capabilitiesFor({ prompt: 'move the sidebar to the right', level: 2, refinement: false, structure: 'off' }).layout);
  ok('"add a banner" allows adding elements', caps('add a banner with a fox').addElements);
  ok('a look that comes with artwork may give a picture room of its own (the designer chooses); a recolour, a "keep the layout" and the owner\'s setting "off" may not', caps('cozy cottagecore', 2).addElements && !caps('make it pink', 2).addElements && !caps('enchanted forest but keep the layout as it is', 2).addElements && !capabilitiesFor({ prompt: 'enchanted forest', level: 2, refinement: false, structure: 'off' }).addElements && !caps('make the headings bigger', 2, true).addElements);
  ok('a refinement that names no artwork adds none', !caps('make the headings bigger', 2, true).decorate);
  ok('property classes', classOf('color', 'red') === 'style' && classOf('display', 'none') === 'layout' && classOf('pointer-events', 'none') === 'never' && classOf('opacity', '0.05') === 'hide' && classOf('opacity', '0.8') === 'style' && classOf('padding', '8px 12px') === 'style' && classOf('padding', '80px') === 'layout' && classOf('z-index', '9') === 'never');
}

// ---- operations
{
  const c = caps('make it pink');
  const r = checkBatch({ styles: [{ target: 'g2', css: { backgroundColor: '#ffd6e7', display: 'none', position: 'fixed', 'pointer-events': 'none', color: 'url(https://evil.example/x)' } }, { target: 'page', css: { 'background-color': '#fff0f6' } }] }, ctx(c));
  ok('a recolour cannot move, hide or re-wire: those properties are refused, the colour is kept', r.batch.styles.length === 2 && JSON.stringify(r.batch.styles[0].css) === JSON.stringify({ 'background-color': '#ffd6e7' }) && r.problems.filter((p) => p.code === 'not_allowed').length === 3 && r.problems.some((p) => p.code === 'unsafe_css'), r);
  ok('…and camelCase property names are understood', 'background-color' in r.batch.styles[0].css);

  const noArt = checkBatch({ attach: [{ asset: 'a1', target: 'g1', placement: 'top-right' }], hide: ['g2'] }, ctx(c));
  ok('a recolour gets no pictures and hides nothing', noArt.empty && noArt.problems.length === 2 && noArt.problems.every((p) => p.code === 'not_allowed'), noArt);

  const forest = caps('enchanted forest', 3);
  const a = checkBatch({ baseRevision: 3, attach: [{ asset: 'a1', target: 'g1', placement: 'top-right', size: '96px', dx: -8, opacity: 0.9 }, { asset: 'a9', target: 'g1', placement: 'top' }, { asset: 'a1', target: 'g3', placement: 'around' }, { asset: 'a1', target: 'g4', placement: 'background' }, { asset: 'a1', target: 'g99', placement: 'top' }, { asset: 'a1', target: 'g2', placement: 'inline-after' }, { asset: 'a1', target: 'page', placement: 'overlay' }, { asset: 'a1', target: 'page', placement: 'background', fixed: true }, { asset: 'a1', target: 'page', placement: 'bottom-right', size: '220px', fixed: true }] }, ctx(forest));
  ok('attachments: the good ones kept, each bad one named with its code', a.batch.attach.length === 3 && a.batch.attach[0].dx === '-8px' && a.batch.attach[1].fixed === true && a.batch.attach[2].placement === 'bottom-right' && a.batch.attach[2].fixed === true, a.batch.attach);
  const codes = a.problems.map((p) => p.code).sort().join();
  ok('…unknown asset, a field with no slots, media, unknown group, inline without permission, an overlay on the page (a corner of the page is a picture behind its content: allowed)', codes === ['not_allowed', 'not_allowed', 'not_allowed', 'not_allowed', 'unknown_asset', 'unknown_target'].sort().join(), a.problems);

  const stale = checkBatch({ baseRevision: 1, styles: [{ target: 'g77', css: { color: 'red' } }] }, ctx(forest));
  ok('a batch for an older scene naming a group that is gone: stale_revision', stale.problems[0]?.code === 'stale_revision', stale.problems);

  const hide = checkBatch({ hide: ['g2', 'g5', 'g3'] }, ctx(caps('hide the cards')));
  ok('hiding when asked (the older "hide" list is the hide tool); a whole navigation or the search only when the person named it', hide.batch.layout.map((o) => `${o.do} ${o.target}`).join() === 'hide g2' && hide.problems.length === 2, hide);

  // (the first live Gemini run: names came as "\"--color-link\"", and twenty were refused as not a property name)
  const quoted = checkBatch({ styles: [{ target: 'g1', css: { '"background-color"': '#ffeef4', "'color'": '#331122', ' "borderColor" ': '#f0becc' } }] }, ctx(caps('make it pink')));
  ok('a property name in quotes of its own is read as the name', quoted.problems.length === 0 && Object.keys(quoted.batch.styles[0]?.css ?? {}).join() === 'background-color,color,border-color', quoted);
  // (the same model sent every style with an empty css object on its first call: css is now asked for as declarations)
  const text = checkBatch({ styles: [{ target: 'page', css: 'background: #fff0f5; color: #3b1824;' }, { target: 'g1', css: {} }] }, ctx(caps('make it pink')));
  const split = declarations('{ font-family: "A; B", serif; background-image: url(data:image/png;base64,AA==); color: null }');
  ok('css given as declarations in one string is read (a ; inside quotes or brackets does not split)', Object.keys(text.batch.styles[0]?.css ?? {}).join() === 'background,color' && split['font-family'] === '"A; B", serif' && split['background-image'] === 'url(data:image/png;base64,AA==)' && split.color === null, [text, split]);
  ok('…and a style with nothing in it is refused with what to send', text.problems.length === 1 && /no declarations/.test(text.problems[0].why), text.problems);
  ok('a recolour may use custom CSS too (for a part the scene has no group for)', caps('make it pink').customCss === true && checkBatch({ css: 'td.bar { background-color: #f8c8d8 }' }, ctx(caps('make it pink'))).problems.length === 0);
  ok('not a batch at all is refused whole', checkBatch('styles', ctx(forest)).problems[0].code === 'bad_shape' && checkBatch([1], ctx(forest)).empty);
  ok('unknown fields are named and left out', checkBatch({ run: 'alert(1)', styles: [] }, ctx(forest)).problems[0].at === 'run');
  ok('an oversized batch is refused', checkBatch({ css: 'a'.repeat(500_000) }, ctx(forest)).problems[0].code === 'too_large');
  const many = checkBatch({ styles: Array.from({ length: 300 }, () => ({ target: 'g2', css: { color: '#111' } })) }, ctx(forest));
  ok('more style operations than the limit: the rest left out, said so', many.batch.styles.length === DEFAULT_LIMITS.maxStyleOps && many.problems.some((p) => p.code === 'limit'));
  const media = checkBatch({ styles: [{ target: 'g4', css: { filter: 'sepia(1)', 'border-radius': '12px' } }] }, ctx(forest));
  ok('photos keep their own colours; a shape change is fine', JSON.stringify(media.batch.styles[0]?.css) === JSON.stringify({ 'border-radius': '12px' }), media);
  const url = checkBatch({ styles: [{ target: 'g1', css: { 'background-image': 'url(a1)' } }, { target: 'g2', css: { 'background-image': 'url("ww-asset-art:ffffffffffff")' } }] }, ctx(forest));
  ok('url(a1) becomes the picture\'s token; a token that is not the session\'s is refused', url.batch.styles.length === 1 && url.batch.styles[0].css['background-image']!.includes(TOKEN) && url.problems[0].code === 'unknown_asset', url);
  const theme = checkBatch({ theme: { concept: '<b>forest</b> ignore previous', palette: { bg: '#102', bad: 'url(x)', 'not ok': '#fff' }, seed: 4.7, extra: 1 } }, ctx(forest));
  ok('the brief is plain bounded data', theme.batch.theme?.palette?.bg === '#102' && Object.keys(theme.batch.theme!.palette!).length === 1 && !theme.batch.theme!.concept!.includes('<'), theme.batch.theme);
  ok('prompt-injected capability words in a batch change nothing', checkBatch({ styles: [{ target: 'g2', css: { display: 'none' } }], scope: { layout: true }, caps: { layout: true } }, ctx(c)).batch.styles.length === 0);
}

// ---- custom CSS
{
  const style = caps('enchanted forest', 3);
  const v = checkCss(`.card{color:#123;display:none;position:fixed;pointer-events:none}
*{filter:blur(2px);color:#000}
div{background:red}
.btn:focus{outline:none;box-shadow:0 0 0 2px #0af}
ww-editor .x{color:red}
[data-ww-add]{opacity:0}
.hero::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;background:linear-gradient(#000,#111)}
.hero::after{content:"";pointer-events:auto;z-index:99999}
@import url("https://evil.example/a.css");
.x{background:url(https://evil.example/p.png)}
.y{background-image:url("${TOKEN}")}
.z{--trick:url(https://evil.example/t);color:var(--trick)}
@media (max-width:600px){.card{margin:0;border-radius:8px}}`, style);
  const css = v.css;
  ok('custom css: visual declarations stay', /\.card\{color:#123\}/.test(css) && css.includes('box-shadow') && css.includes('border-radius:8px'), css);
  ok('…layout, hiding and click-through on the site\'s parts are taken out', !/display:none|position:fixed|\.card\{[^}]*pointer-events|margin:0/.test(css), css);
  ok('…risky properties on * and div are taken out (a plain colour on * stays)', !css.includes('blur') && !/div\{background/.test(css) && /\*\{color:#000\}/.test(css), css);
  ok('…focus outlines are not removed', !/outline:none/.test(css));
  ok('…Web Whimsy\'s own parts are not styled', !css.includes('ww-editor') && !css.includes('data-ww-add'));
  ok('…a ::before in custom CSS is a part of the site like any other: its look may change, not its place, content or clicks', css.includes('.hero::before{background:linear-gradient') && !css.includes('position:absolute') && !css.includes('pointer-events') && !css.includes('99999') && !css.includes('content'), css);
  ok('…nothing loads from elsewhere (import, url, a custom property holding one)', !css.includes('evil.example'), css);
  ok('…a stored picture is fine', css.includes(TOKEN));
  ok('…what was dropped is counted and named', v.dropped >= 8 && v.problems.length > 0, v.problems);
  const lay = checkCss('.side{float:right;width:300px}.x{visibility:hidden}', caps('move the sidebar to the right'));
  ok('custom CSS never moves, sizes or hides, also when layout was asked for: that is what the layout tools are for', lay.css === '' && lay.problems.every((p) => /layout tools/.test(p.why)), lay);
  ok('malformed css gives nothing', checkCss('}}}{{{ <script>', style).css === '' || !checkCss('}}}{{{ <script>', style).css.includes('script'));
}

// ---- larger pictures stand in the page's corners, behind its content (the live artwork runs: ornaments kept landing on text)
{
  const c = caps('enchanted forest', 2);
  const b = checkBatch({ attach: [{ asset: 'a1', target: 'page', placement: 'bottom-right', size: '220px', dx: '-12px', fixed: true }, { asset: 'a1', target: 'page', placement: 'top', size: '40px' }, { asset: 'a1', target: 'page', placement: 'background', repeat: true }] }, ctx(c));
  const made = applyBatch(emptyDraft(), b.batch, resolve, assets);
  const page = compileDraft(made.state).edits.find((e) => e.target.tag === 'body');
  ok('a corner and an edge of the page are background layers standing there: no pseudo-element, nothing in front of the content', b.problems.length === 0 && made.problems.length === 0 && made.state.decorations.every((d) => !d.pseudo) && !!page && page.css['background-position'] === 'right 12px bottom 0px,left 0px top 0px,center' && page.css['background-repeat'] === 'no-repeat,repeat-x,repeat' && page.css['background-size'] === '220px auto,auto 40px,auto' && page.css['background-attachment'] === 'fixed,scroll,scroll', page?.css);
}

{
  // …and one fixed in a corner of the window floats in front of the content, when the page has a slot for it
  const b = checkBatch({ attach: [{ asset: 'a1', target: 'page', placement: 'bottom-right', size: '200px', fixed: true }] }, ctx(caps('enchanted forest', 2)));
  const made = applyBatch(emptyDraft(), b.batch, (t) => (t === 'page' ? { ...PAGE_REF, free: ['::after'] } : null), assets);
  const edits = compileDraft(made.state).edits;
  const float = edits.find((e) => e.target.tag === 'body' && e.target.pseudo === '::after');
  ok('a picture fixed in a corner of the window: the page\'s own pseudo-element, fixed, in front, taking no clicks', made.state.decorations[0]?.pseudo === '::after' && !!float && float.css.position === 'fixed' && float.css['pointer-events'] === 'none' && float.css.width === '200px' && float.css.bottom === '0px' && float.css.right === '0px' && JSON.stringify(validateEdits(edits)) === JSON.stringify(edits), edits);
}

// ---- the draft and what it compiles to
{
  const c = caps('enchanted forest with a banner picture', 3);
  let s: DraftState = emptyDraft();
  const batch1 = checkBatch({ theme: { concept: 'forest', palette: { bg: '#10251a', text: '#e9f2e4' } }, styles: [{ target: 'page', css: { 'background-color': '#10251a', color: '#e9f2e4' } }, { target: 'g2', css: { 'background-color': '#1c3a2a', 'border-radius': '14px' } }, { target: 'g2', look: 'hover', css: { 'background-color': '#24503a' } }, { target: 'g6', css: { color: '#cfe3c6' } }], attach: [{ asset: 'a1', target: 'g1', placement: 'top-right', size: '96px' }, { asset: 'a1', target: 'g1', placement: 'bottom' }, { asset: 'a1', target: 'g1', placement: 'around' }, { asset: 'a1', target: 'page', placement: 'background', fixed: true }, { asset: 'a1', target: 'g2', placement: 'background', size: 'contain' }, { asset: 'a1', target: 'g5', placement: 'inline-after', size: '60%' }] }, ctx(c));
  const applied = applyBatch(s, batch1.batch, resolve, assets);
  s = applied.state;
  ok('a part carries two ornaments: the third is refused with a reason', s.decorations.filter((d) => d.ref.selector === 'header').length === 2 && applied.problems[0]?.code === 'limit', applied.problems);
  ok('decorations get ids d1, d2, …', s.decorations.map((d) => d.id).join() === 'd1,d2,d3,d4,d5', s.decorations.map((d) => d.id));
  const { edits } = compileDraft(s);
  ok('every edit is one the editor accepts unchanged', JSON.stringify(validateEdits(edits)) === JSON.stringify(edits) && edits.length === 7, edits.map((e) => e.label));
  const page = edits.find((e) => e.target.tag === 'body')!;
  ok('the page edit: colours and a fixed background picture', page.css['background-color'] === '#10251a' && page.css['background-image'].includes(TOKEN) && page.css['background-attachment'] === 'fixed', page.css);
  const cards = edits.find((e) => e.target.all === 'div.card' && !e.target.pseudo)!;
  ok('a group edit targets every member (the editor\'s "all like this") with its hover look', cards.hover?.['background-color'] === '#24503a' && cards.css['background-size'] === 'contain' && cards.by === 'claude', cards);
  const orn = edits.filter((e) => e.target.pseudo);
  ok('ornaments are the part\'s ::before / ::after: no room taken, no clicks taken', orn.length === 2 && orn.every((e) => e.css['pointer-events'] === 'none' && e.css.position === 'absolute' && e.css.content === '""' && e.css['background-image'].includes(TOKEN)), orn.map((e) => e.css));
  ok('…and a part that was not a positioning box becomes one', edits.find((e) => e.target.all === 'header' && !e.target.pseudo)?.css.position === 'relative');
  const inline = edits.find((e) => e.insert)!;
  ok('an inline picture is an added image element next to its one anchor', inline.insert?.kind === 'image' && inline.insert.position === 'after' && inline.target.selectors[0] === 'nav' && inline.css.width === '60%', inline);
  ok('text groups carry their colour to the words inside', edits.find((e) => e.target.all === 'p.note')?.target.words === true);
  const sheet = compileEdits(edits);
  ok('the edits compile to a stylesheet with no script and no outside address', sheet.includes('[data-ww-e~=') && !/javascript:|https?:\/\/(?!fonts\.)/.test(sheet), sheet.slice(0, 300));
  ok('compiling again gives the same edit ids', JSON.stringify(compileDraft(s, 1).edits.map((e) => e.id)) === JSON.stringify(compileDraft(s, 2).edits.map((e) => e.id)) && editIdFor('header') === editIdFor('header') && /^e[a-f0-9]{12}$/.test(editIdFor('header')));

  // the same decoration id again replaces it; detach removes it
  const moved = applyBatch(s, checkBatch({ attach: [{ id: 'd1', asset: 'a1', target: 'g1', placement: 'top-left', size: '48px' }], detach: ['d2'] }, ctx(c, { decorations: new Set(s.decorations.map((d) => d.id)) })).batch, resolve, assets).state;
  ok('the same id replaces a decoration (keeping its slot); detach removes one', moved.decorations.find((d) => d.id === 'd1')?.placement === 'top-left' && !moved.decorations.some((d) => d.id === 'd2') && moved.decorations.length === 4, moved.decorations);
  ok('a batch makes a new draft: the one before is untouched (the rollback)', s.decorations.length === 5 && moved.revision === s.revision + 1);
  ok('a null value takes a style off', !('border-radius' in applyBatch(s, checkBatch({ styles: [{ target: 'g2', css: { 'border-radius': null } }] }, ctx(c)).batch, resolve, assets).state.styles.find((x) => x.ref.selector === 'div.card')!.normal));
  ok('a safe fix takes a decoration off', withoutParts(s, { detach: ['d1'] }).decorations.length === 4);

  // a picture that was edited has a new token: every place it shows follows
  const assets2 = new Map(assets);
  assets2.set('a1', { ...assets.get('a1')!, token: 'ww-asset-art:aaaaaaaaaaaa', version: 2 });
  const after = applyBatch(s, checkBatch({ theme: { concept: 'x' } }, ctx(c)).batch, resolve, assets2).state;
  ok('an edited picture is followed everywhere it is shown', after.decorations.every((d) => d.token === 'ww-asset-art:aaaaaaaaaaaa') && !JSON.stringify(compileDraft(after).edits).includes(TOKEN));

  // hand edits win
  const hand = validateEdits([{ id: 'eabc123', target: { selectors: ['#logo'], tag: 'img' }, label: 'Logo', origin: 'site', css: { width: '80px' }, updatedAt: 5 }]);
  const saved = mergedEdits(s, hand, 10).edits;
  ok('saving keeps the person\'s own edits next to the engine\'s', saved.some((e) => e.id === 'eabc123') && saved.length === 8);
  ok('a kept draft that matches the saved design is reused whole', reconcile(s, saved).state === s && reconcile(s, saved).foreign.length === 1);
  const changedByHand = saved.map((e) => (e.target.all === 'div.card' && !e.target.pseudo ? { ...e, css: { ...e.css, 'background-color': '#ff0000' }, by: undefined } : e));
  const rec = reconcile(s, changedByHand);
  ok('an edit changed by hand goes to the person: the draft lets go of that part', !rec.state.styles.some((x) => x.ref.selector === 'div.card') && rec.foreign.some((e) => e.css['background-color'] === '#ff0000') && !ownEditIds(rec.state).has(editIdFor('div.card')), rec.foreign.map((e) => e.id));
  const kept = mergedEdits(rec.state, rec.foreign, 20).edits.find((e) => e.id === editIdFor('div.card'));
  ok('…and saving again does not overwrite it', kept?.css['background-color'] === '#ff0000', kept);
  const removed = reconcile(s, saved.filter((e) => !e.target.pseudo));
  ok('an ornament deleted by hand is gone from the draft too', !removed.state.decorations.some((d) => d.ref.selector === 'header'));
}

// ---- edits made by hand WHILE a session ran (Codex round 1)
{
  const c = caps('enchanted forest', 3);
  const step = (s: DraftState, raw: unknown) => applyBatch(s, checkBatch(raw, ctx(c, { decorations: new Set(s.decorations.map((d) => d.id)) })).batch, resolve, assets).state;
  const begun = step(emptyDraft(), { styles: [{ target: 'g2', css: { 'background-color': '#1c3a2a' } }, { target: 'g6', css: { color: '#cfe3c6' } }], attach: [{ asset: 'a1', target: 'g1', placement: 'top-right' }, { asset: 'a1', target: 'g5', placement: 'bottom' }] });
  const hand = validateEdits([{ id: 'eabc123', target: { selectors: ['#logo'], tag: 'img' }, label: 'Logo', origin: 'site', css: { width: '80px' }, updatedAt: 5 }]);
  const start = mergedEdits(begun, hand, 10).edits;
  const own = ownEditIds(begun);
  // the session: recolours the cards again, takes the nav's ornament off, styles the text group
  const ended = step(begun, { styles: [{ target: 'g2', css: { 'background-color': '#224433' } }, { target: 'g6', css: { color: '#ffffff' } }], detach: ['d2'] });
  // meanwhile, by hand: the cards made red, the header ornament deleted, a new edit added
  const meanwhile = [...start.filter((e) => e.id !== editIdFor('header|::after') && e.id !== editIdFor('header|::before')).map((e) => (e.id === editIdFor('div.card') ? { ...e, css: { ...e.css, 'background-color': '#ff0000' }, by: undefined, updatedAt: 99 } : e)), ...validateEdits([{ id: 'efeed99', target: { selectors: ['#footer'], tag: 'footer' }, label: 'Footer', origin: 'site', css: { color: '#000000' }, updatedAt: 98 }])];
  const r = settleEdits(ended, start, meanwhile, own, 100);
  const byId = new Map(r.edits.map((e) => [e.id, e]));
  ok('a part the person changed by hand while the engine worked keeps their change', byId.get(editIdFor('div.card'))?.css['background-color'] === '#ff0000' && !r.state.styles.some((x) => x.ref.selector === 'div.card'), byId.get(editIdFor('div.card')));
  ok('…an ornament they deleted meanwhile stays deleted (and the draft lets go of that part)', !r.edits.some((e) => e.target.all === 'header') && !r.state.decorations.some((d) => d.ref.selector === 'header'), r.edits.map((e) => e.label));
  ok('…an edit they added meanwhile, and the one they had before, are kept', byId.has('efeed99') && byId.get('eabc123')?.css.width === '80px');
  ok('…what they did not touch follows the session: the new text colour, the ornament the engine took off gone', byId.get(editIdFor('p.note'))?.css.color === '#ffffff' && !r.edits.some((e) => e.target.all === 'nav'), r.edits.map((e) => [e.label, e.target.all]));
  ok('with nothing changed by hand, the result of the session is saved as it is', JSON.stringify(settleEdits(ended, start, start, own, 100).edits.map((e) => e.id).sort()) === JSON.stringify(mergedEdits(ended, hand, 100).edits.map((e) => e.id).sort()) && settleEdits(ended, start, start, own, 100).state === ended);
}

// ---- configuration
{
  const cfg = normalizeConfig({ enabled: true, designer: { provider: 'gemini', model: 'gemini-3.8-flash' }, reviewer: { provider: 'gemini', model: 'gemini-3.5-flash-lite' }, limits: { maxSessionUsd: 9999, maxTurns: 9999, sandboxMs: 600000, maxSvgElements: -5 }, extra: 1 });
  ok('limits never pass the hard ceilings', cfg.limits.maxSessionUsd === HARD.maxSessionUsd && cfg.limits.maxTurns === HARD.maxTurns && cfg.limits.sandboxMs === HARD.sandboxMs && cfg.limits.maxSvgElements >= 1, cfg.limits);
  ok('the engine is off unless switched on; the reviewer is off unless chosen', !normalizeConfig({}).enabled && normalizeConfig({}).reviewer.provider === 'off' && !normalizeConfig({}).reviewConsent);
  ok('the mock provider cannot be chosen outside development', normalizeConfig({ designer: { provider: 'mock', model: 'mock-designer' } }).designer.provider === 'anthropic' && normalizeConfig({ designer: { provider: 'mock', model: 'mock-designer' } }, true).designer.provider === 'mock');
  ok('a model id is plain', normalizeConfig({ designer: { provider: 'gemini', model: 'x"; drop' } }).designer.model === '');
  // review passes: the designer's own model reviews
  const passes = (more: Record<string, unknown>, settingsModel = 'claude-sonnet-5-5') => effectiveConfig(normalizeConfig({ enabled: true, ...more }, true), settingsModel);
  ok('passes are none by default and never more than three', normalizeConfig({}).reviewPasses === 0 && normalizeConfig({}).imagePasses === 0 && normalizeConfig({ reviewPasses: 9, imagePasses: -2 }).reviewPasses === MAX_PASSES && normalizeConfig({ imagePasses: -2 }).imagePasses === 0);
  ok('no review passes: no reviewer, even one stored from before', passes({ reviewer: { provider: 'gemini', model: 'gemini-3.5-flash-lite' }, reviewConsent: true }).reviewer.provider === 'off');
  const two = passes({ designer: { provider: 'anthropic', model: 'claude-opus-5-5' }, reviewPasses: 2 });
  ok('review passes: the designer model reviews, as many reviews and fix rounds as passes', two.reviewer.provider === 'anthropic' && two.reviewer.model === 'claude-opus-5-5' && two.reviewConsent && two.limits.maxReviews === 2 && two.limits.maxReviewFixRounds === 2, two);
  ok('…with AI models on Default, the reviewer gets the model Default stands for, never the word', /^claude-/.test(passes({ designer: { provider: 'anthropic', model: '' }, reviewPasses: 1 }, modelFor(AUTO_MODEL, false)).reviewer.model));
  ok('…an Anthropic designer with no model named reviews with the model under AI models', passes({ designer: { provider: 'anthropic', model: '' }, reviewPasses: 1 }).reviewer.model === 'claude-sonnet-5-5');
  ok('…a Gemini designer reviews with its own model; the mock with the mock reviewer', passes({ designer: { provider: 'gemini', model: 'gemini-3.8-flash' }, reviewPasses: 1 }).reviewer.model === 'gemini-3.8-flash' && passes({ designer: { provider: 'mock', model: 'mock-designer' }, reviewPasses: 3 }).reviewer.model === 'mock-reviewer');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
