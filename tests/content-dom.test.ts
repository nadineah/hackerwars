// DOM tests for src/content/apply.ts (jsdom).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'Text']) g[k] = (dom.window as any)[k];
g.window = dom.window;

import { activate, activeIds, appliedInDom, deactivate, outOfRows, pictureAt, refresh } from '../src/content/apply';
import { HOLDS_ATTR, MEDIA_BOUNDARY, PLAYER_ATTR, markMediaPlayers, playersMayHaveChanged, recogniseMediaPlayers } from '../src/content/media';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const design = (id: string, ops: any[], css = '', updatedAt = 1): any => ({ id, host: 'b.com', name: id, prompt: '', css, ops, enabled: true, createdAt: 1, updatedAt });
const reset = (html: string) => { for (const id of [...activeIds()].reverse()) deactivate(id); document.body.innerHTML = html; };

// count DOM mutations caused by refresh() calls
function countMutations(fn: () => void): number {
  const obs = new (dom.window as any).MutationObserver(() => {});
  obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
  fn();
  return obs.takeRecords().length;
}

// ---- #4 (Codex r4): two moves aimed at the same target must not thrash
reset('<div id="box"><i id="A"></i><i id="B"></i><i id="T"></i></div>');
activate(design('d1', [
  { op: 'move', selector: '#A', target: '#T', position: 'beforebegin' },
  { op: 'move', selector: '#B', target: '#T', position: 'beforebegin' },
]));
const after1 = $('#box').innerHTML;
const churn = countMutations(() => { for (let i = 0; i < 20; i++) refresh(); });
ok('two moves before the same target: zero DOM churn over 20 refreshes', churn === 0, churn);
ok('both stay before the target', $('#A').compareDocumentPosition($('#T')) & 4 && $('#B').compareDocumentPosition($('#T')) & 4, $('#box').innerHTML);
// the page moves A to AFTER the target: that is a real displacement and must be repaired
$('#T').after($('#A'));
refresh();
ok('a genuine displacement (A pushed past the target) is repaired', !!($('#A').compareDocumentPosition($('#T')) & 4), $('#box').innerHTML);
// the page re-orders siblings on the same side: tolerated, no fighting
$('#box').insertBefore($('#B'), $('#A'));
const churn2 = countMutations(() => refresh());
ok('reordering on the same side is tolerated (no extra moves)', churn2 === 0, churn2);
ok('move runner reports applied()', appliedInDom());
deactivate('d1');

// ---- layered text ownership (#3 r2): site + page edit the same heading
reset('<h1 id="h">Original</h1>');
activate(design('site', [{ op: 'setText', selector: '#h', text: 'Site text' }]), 0);
activate(design('page', [{ op: 'setText', selector: '#h', text: 'Page text' }]), 1);
const churn3 = countMutations(() => { for (let i = 0; i < 50; i++) refresh(); });
ok('layered setText: no rewriting over 50 refreshes', churn3 === 0 && $('#h').textContent === 'Page text', [churn3, $('#h').textContent]);
// the page re-renders the text: the TOP layer repairs it
$('#h').firstChild!.nodeValue = 'Original again';
refresh();
ok('top layer repairs after the site changes the text', $('#h').textContent === 'Page text', $('#h').textContent);
for (const id of [...activeIds()].reverse()) deactivate(id);
ok('reverse undo restores the very first text', $('#h').textContent === 'Original' || $('#h').textContent === 'Original again', $('#h').textContent);

// ---- #4 (r2): ops-only designs count as applied
reset('<p id="p">hello</p>');
ok('nothing applied yet', !appliedInDom());
activate(design('ops-only', [{ op: 'setText', selector: '#p', text: 'changed' }], ''));
ok('ops-only design (no CSS, no [data-ww]) reports applied', appliedInDom() && $('#p').textContent === 'changed');
deactivate('ops-only');
ok('...and not applied after deactivation', !appliedInDom());
reset('<p class="x" id="q">hi</p>');
activate(design('cls', [{ op: 'addClass', selector: '#q', className: 'fancy' }], ''));
ok('addClass-only design reports applied', appliedInDom() && $('#q').classList.contains('fancy'));
deactivate('cls');
ok('undo removes only the class we added', !$('#q').classList.contains('fancy') && $('#q').classList.contains('x'));

// ---- #3 (r1): setText must refuse <style>/<script>, including SVG <style> (lowercase localName)
reset('<svg id="s"><style id="svgstyle">.a{fill:red}</style></svg><style id="htmlstyle">p{color:red}</style><script id="sc">var x=1</script>');
activate(design('evil', [
  { op: 'setText', selector: '#svgstyle', text: '@import "https://evil.example/x.css";' },
  { op: 'setText', selector: '#htmlstyle', text: '@import "https://evil.example/x.css";' },
  { op: 'setText', selector: '#sc', text: 'alert(1)' },
  { op: 'setText', selector: 'svg style', text: 'x' },
]));
ok('SVG <style> text untouched', $('#svgstyle').textContent === '.a{fill:red}', $('#svgstyle').textContent);
ok('HTML <style> text untouched', $('#htmlstyle').textContent === 'p{color:red}');
ok('<script> text untouched', $('#sc').textContent === 'var x=1');
deactivate('evil');

// ---- H1 (fable review): even a design stuffed with hostile selectors must compile to harmless CSS
reset('<div id="ad">ad</div><p id="keep">keep</p>');
activate(design('smuggle', [
  { op: 'hide', selector: '@import url(https://evil.example/x.css) /*' },
  { op: 'hide', selector: '#ad' },
]), 0);
const smuggleStyle = document.querySelector('style[data-whimsyweb="smuggle"]')!.textContent ?? '';
ok('no @import and no attacker URL reach the <style> text', !/@import/i.test(smuggleStyle) && !smuggleStyle.includes('evil.example'), smuggleStyle);
ok('the legitimate hide rule in the same design still compiles', smuggleStyle.includes('#ad') && smuggleStyle.includes('display:none'), smuggleStyle);
deactivate('smuggle');
// the design's own CSS carrying an import is stripped too, and the hide rule is not swallowed by it
activate(design('css-import', [{ op: 'hide', selector: '#ad' }], '@import url(https://evil.example/y.css); #keep{color:red}'), 0);
const ciStyle = document.querySelector('style[data-whimsyweb="css-import"]')!.textContent ?? '';
ok('an @import in the design CSS is stripped and later rules survive', !ciStyle.includes('evil.example') && ciStyle.includes('#keep') && ciStyle.includes('#ad'), ciStyle);
deactivate('css-import');

// ---- hide-only design is CSS-based and counts as applied
reset('<div id="ad">ad</div>');
activate(design('hide', [{ op: 'hide', selector: '#ad' }], ''));
ok('hide-only design reports applied (its <style> is present)', appliedInDom());
deactivate('hide');

// The same generated selectors can dress the outer frame while keeping native player controls intact.
dom.reconfigure({ url: 'https://www.youtube.com/watch?v=example' });
reset('<main id="frame"><div class="html5-video-player"><button id="control">Original label</button></div><button id="outside">Outside</button></main>');
const mediaCss = '@keyframes wave{from{opacity:0}to{opacity:1}}#frame,button,video::-webkit-media-controls{color:red}';
const mediaOps = [{ op: 'setText', selector: '#control', text: 'Replaced label' }];
for (const intensity of [undefined, 1, 2, 3, 4, 5]) {
  activate({ ...design('media', mediaOps, mediaCss, intensity), intensity });
  const applied = $('style[data-whimsyweb="media"]').textContent ?? '';
  ok(`level ${intensity}: player CSS and DOM operations are excluded`, applied.includes('button:where(:not(') && applied.includes('))::-webkit-media-controls') && applied.includes('@keyframes wave{from{opacity:0}to{opacity:1}}') && $('#control').textContent === 'Original label', applied);
  deactivate('media');
}
ok('deactivation restores the original player label', $('#control').textContent === 'Original label');
dom.reconfigure({ url: 'https://another.example/video' });
reset('<main id="frame"><div id="unknown"><video></video><button id="play">Play</button><button>Mute</button><input type="range"></div><button id="outside">Outside</button></main>');
recogniseMediaPlayers();
ok('an unknown player is recognised without relying on the site name or on native controls', $('#unknown').matches(MEDIA_BOUNDARY) && !!$('#play').closest(MEDIA_BOUNDARY) && !$('#outside').closest(MEDIA_BOUNDARY));
activate({ ...design('custom', [{ op: 'setText', selector: '#play', text: 'Wrong' }], '#frame{opacity:.2} button{color:red}'), intensity: 5 });
markMediaPlayers();
ok('players are marked in script, and what holds one', $('#unknown').hasAttribute(PLAYER_ATTR) && $('#frame').hasAttribute(HOLDS_ATTR) && !$('#outside').hasAttribute(PLAYER_ATTR) && !$('#outside').hasAttribute(HOLDS_ATTR) && !$('#play').hasAttribute(PLAYER_ATTR));
const customCss = () => $('style[data-whimsyweb="custom"]').textContent ?? '';
ok('player controls and effects on their ancestors are protected on other sites, by the marks (no :has)', $('#play').textContent === 'Play' && customCss().includes(':not([' + HOLDS_ATTR + '])') && customCss().includes(':not([' + PLAYER_ATTR + '],[' + PLAYER_ATTR + '] *)') && !customCss().includes(':has('));
ok('the design does not reach into the player or dim what holds it', dom.window.getComputedStyle($('#play')).color !== 'rgb(255, 0, 0)' && dom.window.getComputedStyle($('#outside')).color === 'rgb(255, 0, 0)' && dom.window.getComputedStyle($('#frame')).opacity !== '0.2');
const later = document.createElement('div'); later.innerHTML = '<div class="video-js"><button id="late">x</button></div>'; $('#frame').append(later); recogniseMediaPlayers([later]); markMediaPlayers();
ok('a player added later is marked', later.querySelector('.video-js')!.hasAttribute(PLAYER_ATTR) && later.hasAttribute(HOLDS_ATTR));
// moved: its wrapper keeps no stale chain, the new parents are marked and the old ones cleared
const elsewhere = document.createElement('section'); elsewhere.id = 'elsewhere'; document.body.append(elsewhere);
const watch = new dom.window.MutationObserver(() => undefined); watch.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'allow', 'title'] });
elsewhere.append(later);
ok('moving a player is noticed', playersMayHaveChanged(watch.takeRecords()));
markMediaPlayers();
ok('a moved player marks its new parents', elsewhere.hasAttribute(HOLDS_ATTR) && later.hasAttribute(HOLDS_ATTR));
later.remove();
ok('removing a player is noticed', playersMayHaveChanged(watch.takeRecords()));
markMediaPlayers();
ok('marks left by a removed player are cleared', !elsewhere.hasAttribute(HOLDS_ATTR) && $('#frame').hasAttribute(HOLDS_ATTR));
const frame = document.createElement('iframe'); elsewhere.append(frame); markMediaPlayers(); watch.takeRecords();
frame.setAttribute('title', 'Embedded video player');
ok('an element made a player by an attribute is noticed', playersMayHaveChanged(watch.takeRecords()));
markMediaPlayers();
ok('an element made a player by an attribute is marked', frame.hasAttribute(PLAYER_ATTR) && elsewhere.hasAttribute(HOLDS_ATTR));
frame.removeAttribute('title');
ok('an element that stops being a player is noticed', playersMayHaveChanged(watch.takeRecords()));
markMediaPlayers();
ok('...and its marks are cleared', !frame.hasAttribute(PLAYER_ATTR) && !elsewhere.hasAttribute(HOLDS_ATTR));
const plain = document.createElement('p'); elsewhere.append(plain); plain.className = 'note';
ok('ordinary page changes do not trigger a re-mark', !playersMayHaveChanged(watch.takeRecords()));
watch.disconnect(); elsewhere.remove();
deactivate('custom');

// a picture a design inserts, made to ignore the mouse: still findable by Edit Mode (no inline !important)
reset('<header id="top"><h1>Title</h1></header>');
activate(design('art', [{ op: 'insert', target: '#top', position: 'afterbegin', tag: 'div', style: 'position:absolute;inset:0;pointer-events: none !important;background:red' }]));
const art = document.querySelector('[data-ww="art"]') as HTMLElement | null;
ok('an inserted element keeps ignoring the mouse, without the !important that hid it from Edit Mode', !!art && /pointer-events:s*none/.test(art.getAttribute('style') ?? '') && !/important/.test(art.getAttribute('style') ?? ''), art?.getAttribute('style'));
deactivate('art');

// a picture a design inserts is never one of a row's columns: asked for inside a row, it goes just before it
reset('<main><div id="row" style="display:flex"><div id="primary">results</div><div id="side">side</div></div><div id="col" style="display:flex;flex-direction:column"><p>a</p><p>b</p></div><div id="grid" style="display:grid;grid-template-columns:1fr 2fr"><p id="cell">a</p><p>b</p></div></main>');
const where = (sel: string, position: 'afterbegin' | 'beforeend' | 'beforebegin' | 'afterend') => {
  const at = outOfRows(document.querySelector(sel)!, position);
  return `${at.position} ${at.target.id || at.target.tagName.toLowerCase()}`;
};
ok('a picture asked for inside a row of columns goes just before the row', where('#row', 'afterbegin') === 'beforebegin row' && where('#row', 'beforeend') === 'beforebegin row', where('#row', 'afterbegin'));
ok('...and so does one asked for beside one of the columns (a flex row, a grid of columns)', where('#primary', 'afterend') === 'beforebegin row' && where('#cell', 'beforebegin') === 'beforebegin grid', [where('#primary', 'afterend'), where('#cell', 'beforebegin')]);
ok('...in a column, or beside the row, it stays where it was asked for', where('#col', 'afterbegin') === 'afterbegin col' && where('#row', 'afterend') === 'afterend row' && where('#primary', 'afterbegin') === 'afterbegin primary', [where('#col', 'afterbegin'), where('#row', 'afterend')]);

// Where the browser can place one element by another's box, a picture beside a row's item, or inside a bar that stays
// in place, keeps the place it was asked for, as a layer of its own (2026-12-24: pebbles asked for right after
// YouTube's logo were moved, unsaid, to above the whole header, which grew by their height)
(globalThis as any).CSS = { supports: () => true };
const placeOf = (sel: string, position: 'afterbegin' | 'beforeend' | 'beforebegin' | 'afterend') => {
  const at = pictureAt(document.querySelector(sel)!, position);
  return `${at.position} ${at.target.id || at.target.tagName.toLowerCase()}${at.layer ? ` layer:${at.layer.side}:${at.layer.anchor.id}` : ''}`;
};
ok('beside one of a row’s items a picture stays there, as a layer beside that item', placeOf('#primary', 'afterend') === 'afterend primary layer:after:primary' && placeOf('#cell', 'beforebegin') === 'beforebegin cell layer:before:cell', [placeOf('#primary', 'afterend'), placeOf('#cell', 'beforebegin')]);
ok('...first or last inside a row it is still a block before the row (a banner); in a column, or beside the row, where it was asked for', placeOf('#row', 'afterbegin') === 'beforebegin row' && placeOf('#col', 'afterbegin') === 'afterbegin col' && placeOf('#row', 'afterend') === 'afterend row', [placeOf('#row', 'afterbegin'), placeOf('#col', 'afterbegin'), placeOf('#row', 'afterend')]);
reset('<div id="bar" style="position:fixed"><div id="start" style="display:flex"><a id="logo">Logo</a><a id="skip">Skip</a></div></div><main id="page"><p id="first">Words</p><p>More</p></main>');
ok('inside a bar that stays in place it is always a layer: beside the part named, or at that end of the bar', placeOf('#logo', 'afterend') === 'afterend logo layer:after:logo' && placeOf('#bar', 'afterbegin') === 'afterbegin bar layer:start:bar' && placeOf('#start', 'beforeend') === 'beforeend start layer:end:start', [placeOf('#logo', 'afterend'), placeOf('#bar', 'afterbegin'), placeOf('#start', 'beforeend')]);
ok('...and in the flow of the page it is a block where it was asked for', placeOf('#first', 'beforebegin') === 'beforebegin first' && placeOf('#page', 'afterbegin') === 'afterbegin page');
activate(design('acc', [{ op: 'insert', target: '#logo', position: 'afterend', tag: 'div', className: 'acc', svg: 'ww-asset-art:000000000000' } as never]));
const acc = document.querySelector('[data-ww="acc"]') as HTMLElement | null;
const accStyle = acc?.getAttribute('style') ?? '';
ok('a picture a design asks for right after the header’s logo is put there (not above the header), laid beside the logo by position', !!acc && acc.previousElementSibling?.id === 'logo' && acc.parentElement?.id === 'start' && /position:absolute!important/.test(accStyle) && /position-anchor:--ww-by-\w+!important/.test(accStyle) && /left:anchor\(right, 0px\)!important/.test(accStyle) && /top:anchor\(center, 50%\)!important/.test(accStyle) && acc.getAttribute('data-ww-layer') === 'after', [acc?.parentElement?.id, accStyle]);
deactivate('acc');
ok('...and it goes with the design', !document.querySelector('[data-ww="acc"]'));
activate(design('own', [{ op: 'insert', target: '#logo', position: 'afterend', tag: 'div', style: 'position:fixed;top:4px;right:4px', svg: 'ww-asset-art:000000000000' } as never]));
const own = document.querySelector('[data-ww="own"]') as HTMLElement | null;
ok('one the design places by position itself is left as the design placed it', !!own && !/position-anchor/.test(own.getAttribute('style') ?? '') && !own.hasAttribute('data-ww-layer'), own?.getAttribute('style'));
deactivate('own');
// the part a picture is laid beside is given a name to place it by: a name the site gave that part itself is kept
// beside ours, and is all that is left when the design goes (Codex review)
const logo = document.querySelector('#logo') as HTMLElement;
logo.style.setProperty('anchor-name', '--site-logo');
const canName = logo.style.getPropertyValue('anchor-name') === '--site-logo';
activate(design('acc2', [{ op: 'insert', target: '#logo', position: 'afterend', tag: 'div', svg: 'ww-asset-art:000000000000' } as never]));
const named = logo.style.getPropertyValue('anchor-name');
ok('the part it is laid beside is named for it, with the name the site gave it itself kept beside ours', !canName || (/--site-logo/.test(named) && /--ww-by-\w+/.test(named) && logo.style.getPropertyPriority('anchor-name') === 'important'), named);
deactivate('acc2');
ok('...and when the design goes, the site’s own name is as it was', !canName || (logo.style.getPropertyValue('anchor-name') === '--site-logo' && logo.style.getPropertyPriority('anchor-name') === ''), logo.getAttribute('style'));
if (!canName) console.log('     (this page model does not keep anchor-name: the two checks above are made in the browser, scripts/e2e/placement.mjs)');
delete (globalThis as any).CSS;

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
