import { JSDOM } from 'jsdom';
import { clearContrast, evenGradient, getContrastReviewTargets, remeasureContrast, restoreRememberedFixes, runContrast } from '../src/content/contrast';

const { window } = new JSDOM(`<!doctype html><body style="background-color:white">
  <div id="faded" style="opacity:.4"><span id="faint" style="color:black">Muted label</span></div>
  <p id="original" style="color:#aaa">Original card</p>
  <div data-ww-ec style="color:#aaa"><p id="handmade">Coloured by hand</p></div>
  <h1 id="large" style="color:#aaa;font-size:30px">Large title</h1>
  <input id="search" type="search" placeholder="Private search hint" style="background-color:white">
  <div style="background-image:linear-gradient(white, black)">
    <h1 id="cover" style="color:white">Title on artwork</h1>
    <p id="below" style="color:white">Artwork below the viewport</p>
    <div style="background-color:white"><p id="backed" style="color:#aaa">Title on a solid card</p></div>
  </div>
</body>`, { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, { window, document, Node: window.Node });
const pseudo = document.createElement('span');
pseudo.style.cssText = 'color:#aaa;font-size:14px';
let observed = new Set<Element>();
globalThis.getComputedStyle = (el, kind) => {
  observed.add(el);
  return kind === '::placeholder' ? pseudo.style : window.getComputedStyle(el);
};
window.Element.prototype.getBoundingClientRect = function () {
  const top = this.id === 'below' ? window.innerHeight + 10 : 10;
  if (this.tagName.toLowerCase() === 'svg') return new window.DOMRect(10, top, this.id === 'bigart' ? 300 : 24, this.id === 'bigart' ? 300 : 24);
  return new window.DOMRect(10, top, 100, 20);
};
const el = (id: string) => document.getElementById(id)!;
const mark = (id: string) => el(id).getAttribute('data-ww-fix');
const rules = () => [...((document.getElementById('ww-contrast-style') as HTMLStyleElement | null)?.sheet?.cssRules ?? [])];
let fails = 0;
function ok(name: string, passed: boolean): void {
  if (!passed) fails++;
  console.log(`${passed ? 'ok' : 'FAIL'} ${name}`);
}

void (async () => {
  const initial = await runContrast({ apply: true });
  ok('the same colours get separate corrections for different contrast targets', !!mark('large') && !!mark('original') && mark('large') !== mark('original'));
  ok('text coloured by hand (or inside an element coloured by hand) is never checked or corrected', !mark('handmade') && !initial.failures.some((f) => f.selector.includes('handmade')));
  ok('…and no correction rule can reach it', rules().length > 0 && rules().every((r) => r.cssText.includes(':not([data-ww-ec]')));
  const faint = initial.failures.find((failure) => failure.selector === 'span#faint');
  ok('ancestor opacity turns nominally black text into failing gray text', faint?.ratio === 2.85 && !faint.reached && mark('faint') === null);
  const placeholder = initial.failures.find((failure) => failure.selector === 'input#search::placeholder');
  ok('visible placeholders are measured and corrected separately without reporting field text', !!placeholder && placeholder.text === '' && !!mark('search') && rules().some((rule) => rule.cssText.includes('::placeholder')));
  const audit = getContrastReviewTargets();
  ok('the review gets the visible image-backed text and the source of unfixable fading', audit.some((item) => item.selector === 'h1#cover' && item.kind === 'background') && audit.some((item) => item.selector === 'span#faint' && item.source === 'div#faded'));
  ok('the review excludes offscreen text and text on an opaque card above the artwork', !audit.some((item) => /#below|#backed/.test(item.selector)) && !!mark('backed'));
  const old = mark('original');
  const originalRules = rules();
  const added = document.createElement('p');
  added.id = 'added';
  added.style.color = '#aaa';
  added.textContent = 'New card';
  document.body.append(added);
  observed = new Set();
  await runContrast({ apply: true, roots: [added] });
  ok('a local check corrects the new card and preserves the old correction without remeasuring it', !!old && mark('original') === old && !!mark('added') && !observed.has(el('original')));
  ok('another card with the same correction reuses the existing CSS rule', mark('added') === old && rules().length === originalRules.length && rules().every((rule, index) => rule === originalRules[index]));
  added.style.color = '#fbb';
  await runContrast({ apply: true, roots: [added] });
  ok('a new correction colour adds just one rule', mark('added') !== old && !!mark('added') && rules().length === originalRules.length + 1 && originalRules.every((rule) => rules().includes(rule)));
  added.remove();
  await runContrast({ apply: true, roots: [], removed: true });
  ok('a removed card retires only its unused rule', !added.hasAttribute('data-ww-fix') && rules().length === originalRules.length && rules().every((rule, index) => rule === originalRules[index]));
  document.getElementById('ww-contrast-style')?.remove();
  await runContrast({ apply: true, roots: [el('original')] });
  ok('the active rules are restored if the site removes the contrast stylesheet', rules().length === originalRules.length && mark('original') === old);
  clearContrast();
  ok('clearing removes corrections, rules and cached review clues', !mark('original') && !added.hasAttribute('data-ww-fix') && !rules().length && getContrastReviewTargets().length === 0);
  const makeCard = (background: string) => {
    const card = document.createElement('article');
    card.className = 'reply-card';
    card.style.backgroundColor = background;
    card.innerHTML = '<a class="reply-author" style="color:white">An author</a>';
    document.body.append(card);
    return card.firstElementChild!;
  };
  const author = makeCard('rgb(233, 222, 190)');
  await runContrast({ apply: true, roots: [author] });
  const group = (document.getElementById('ww-shared-contrast') as HTMLStyleElement | null)?.sheet?.cssRules[0] as CSSStyleRule | undefined;
  const nextAuthor = makeCard('rgb(233, 222, 190)');
  const differentCard = makeCard('rgb(10, 20, 30)');
  ok('a verified template rule immediately covers future text that has not been scanned', !!group && nextAuthor.matches(group.selectorText) && !nextAuthor.hasAttribute('data-ww-fix'));
  ok('a different card background is outside the learned selector', !!group && !differentCard.matches(group.selectorText));
  remeasureContrast();
  ok('a design or stylesheet change clears learned text rules', !document.getElementById('ww-shared-contrast'));
  clearContrast();
  // a dropdown: its fix stays while it is closed (hidden), and the same item built again gets it at once
  const menu = document.createElement('div');
  menu.innerHTML = '<p class="item" id="item1" style="color:#bbb">Menu choice</p>';
  document.body.append(menu);
  await runContrast({ apply: true, roots: [menu] });
  const fixed = mark('item1');
  menu.style.display = 'none';
  await runContrast({ apply: true, roots: [menu] });
  ok('a closed dropdown keeps its fix while hidden', !!fixed && mark('item1') === fixed);
  menu.style.display = '';
  menu.innerHTML = '<p class="item" id="item2" style="color:#bbb">Menu choice</p>';
  restoreRememberedFixes([menu.firstElementChild!]);
  ok('the same item built again gets its fix straight away (before any check)', mark('item2') === fixed);
  menu.remove();
  // icons: a faint single-colour icon is nudged to 3:1 (its drawn parts); a dark one, a multicolour logo and a big picture are left
  const box = document.createElement('div');
  box.innerHTML = '<svg id="faintIcon"><path id="fp" style="fill:#dddddd"></path><path id="none" style="fill:none"></path></svg><svg id="darkIcon"><path id="dp" style="fill:#222222"></path></svg><svg id="logo"><path id="l1" style="fill:#dddddd"></path><path id="l2" style="fill:#ff0000"></path></svg><svg id="bigart"><path id="bp" style="fill:#dddddd"></path></svg><svg id="paleIcon"><path id="pp" style="fill:#666666;opacity:0.5"></path></svg><svg id="groupIcon"><g style="opacity:0.5"><path id="gp" style="fill:#666666"></path></g></svg><svg id="lineIcon"><path id="sp" style="fill:none;stroke:#e0e0e0;stroke-width:2px"></path></svg>';
  document.body.append(box);
  const iconRun = await runContrast({ apply: true, roots: [box] });
  ok('a faint icon is reported and its drawn part gets a fill fix (its empty part is left)', iconRun.failures.some((x) => x.text === '(icon)' && x.selector.includes('faintIcon')) && /^if-/.test(mark('fp') ?? '') && !mark('none'));
  ok('a grey icon drawn at 50% opacity is judged as the paler grey it shows (and fixed)', /^if-/.test(mark('pp') ?? ''));
  ok('opacity on a group inside the icon counts too', /^if-/.test(mark('gp') ?? ''));
  ok('an outline icon gets a stroke fix', /^is-/.test(mark('sp') ?? '') && rules().some((r) => r.cssText.includes('stroke:')));
  ok('a readable icon, a multicolour logo and a big picture are left as they are', !mark('dp') && !mark('l1') && !mark('l2') && !mark('bp'));
  // a see-through panel over a layer it is not inside of (Twitch: black behind the channel's details)
  const stage = document.createElement('div');
  stage.innerHTML = '<div id="under" aria-hidden="true" style="background-color:rgb(0,0,0)"></div><section id="panel"><p id="onblack" style="color:rgb(27,26,46)">Dark words</p></section><div id="front" style="background-color:rgb(0,0,0)"></div><div id="solid" style="background-color:rgb(251,243,226)"><p id="oncard" style="color:rgb(27,26,46)">On a card</p></div><video id="film"></video>';
  document.body.append(stage);
  const stack = (...ids: string[]) => (document.elementsFromPoint = () => [...ids.map(el), document.body, document.documentElement]);
  stack('front', 'onblack', 'panel');
  await runContrast({ apply: true, roots: [el('panel')] });
  ok('what lies in front of text is not its background', !mark('onblack'));
  stack('onblack', 'panel', 'under');
  await runContrast({ apply: true, roots: [el('panel')] });
  ok('dark text over a black layer it is not inside of is made readable', /^t-/.test(mark('onblack') ?? ''));
  stack('onblack', 'panel', 'film');
  const film = await runContrast({ apply: true, roots: [el('panel')] });
  ok('text over a video cannot be judged, and is left alone', !mark('onblack') && film.unknown > 0);
  stack('oncard', 'solid', 'under');
  await runContrast({ apply: true, roots: [el('solid')] });
  ok('text on its own solid card is judged on the card', !mark('oncard'));
  // a gradient that is nearly one colour is judged as that colour; one from light to dark, a picture, or one that fades out is not
  const even = evenGradient('linear-gradient(rgb(11, 21, 16) 0%, rgb(18, 33, 24) 100%)');
  ok('a deep green to slightly deeper green gradient is one dark colour', !!even && even.r < 20 && even.g > 20 && even.g < 34 && even.a === 1, even);
  ok('light to dark, a picture and a fade-out stay unjudged', evenGradient('linear-gradient(rgb(255, 255, 255), rgb(0, 0, 0))') === null && evenGradient('linear-gradient(rgb(10, 10, 10), rgb(12, 12, 12)), url("x.png")') === null && evenGradient('linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0))') === null && evenGradient('none') === null);
  // text hidden from screen readers: corrected when the site shows its words (a caption, the page behind a dialog),
  // left alone when the site keeps it from the eye too (a copy in the colour of what is behind it)
  const veil = document.createElement('div');
  veil.innerHTML = '<span id="caption" aria-hidden="true" style="color:#aaa">168 words</span><div aria-hidden="true"><p id="behind" style="color:#aaa">Behind a dialog</p></div><span id="copy" aria-hidden="true" style="color:rgb(255,255,255)">Hidden copy</span>';
  document.body.append(veil);
  stack('caption');
  const veiled = await runContrast({ apply: true, roots: [veil] });
  ok('a faint caption hidden from screen readers is made readable, as is text inside such a part (2026-12-27: Docs’ word count chip stayed dark)', /^t-/.test(mark('caption') ?? '') && /^t-/.test(mark('behind') ?? ''));
  ok('a copy the site keeps unseen, in the colour of what is behind it, stays unseen and is not reported', !mark('copy') && !veiled.failures.some((x) => x.text === 'Hidden copy') && veiled.failing === 2);
  await runContrast({ apply: true });
  ok('...and a check of the whole page keeps both as they are', /^t-/.test(mark('caption') ?? '') && !mark('copy'));
  clearContrast();
  window.close();
  process.exit(fails ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
