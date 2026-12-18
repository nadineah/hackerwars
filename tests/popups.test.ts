// The site's pop-ups in the design's colours (src/content/popups.ts): real pop-ups only, one at a time, nothing saved.
import { JSDOM } from 'jsdom';
import { sanitizeCss } from '../src/shared/validate';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"><main><div class="card box">A card</div></main></div></body></html>', { url: 'https://b.com/', pretendToBeVisual: true });
const g = globalThis as any;
const w = dom.window as any;
for (const k of ['window', 'document', 'Node', 'Element', 'getComputedStyle', 'requestAnimationFrame']) g[k] = k === 'window' ? w : typeof w[k] === 'function' && /^(get|request)/.test(k) ? w[k].bind(w) : w[k];
w.Element.prototype.getBoundingClientRect = function (this: Element) {
  const [x, y] = (this.getAttribute('data-size') ?? '200x100').split('x').map(Number);
  return { x: 0, y: 0, left: 0, top: 0, right: x, bottom: y, width: x, height: y };
};

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra) ?? '');
};

(async () => {
  const { checkPopups, clearPopups, syncPopups } = await import('../src/content/popups');
  const WHITE = 'background-color:rgb(255,255,255);color:rgb(20,20,20)';
  const add = (html: string, into: Element = document.body): Element => {
    into.insertAdjacentHTML('beforeend', html);
    return into.lastElementChild!;
  };
  const added = (el: Element) => checkPopups([{ type: 'childList', addedNodes: [el] } as any]);
  const kind = (el: Element) => el.getAttribute('data-ww-popup');
  const act = () => document.dispatchEvent(new w.Event('pointerdown'));
  const tooltip = () => add(`<div role="tooltip" class="box" style="position:absolute;${WHITE}"><span>Tip</span></div>`);

  const css = ':root{--ww-popup-bg:#f6ecd6;--ww-popup-text:#142753;--ww-popup-border:#c9962b}';
  ok('the colours survive the safety filter', /--ww-popup-bg:\s*#f6ecd6/.test(sanitizeCss(css)), sanitizeCss(css));

  let tip = tooltip();
  syncPopups();
  added(tip);
  ok('a design that names no pop-up colours leaves pop-ups alone', kind(tip) === null && !document.getElementById('ww-popup-style'));

  const design = document.createElement('style');
  design.setAttribute('data-whimsyweb', 'd');
  design.textContent = css;
  document.documentElement.append(design);
  syncPopups();
  ok('a labelled tooltip gets them, and its text', kind(tip) === 'box' && kind(tip.firstElementChild!) === 'text');
  const ours = [...(document.getElementById('ww-popup-style') as HTMLStyleElement).sheet!.cssRules].map((r) => (r as CSSStyleRule).selectorText);
  ok('our rules win against the !important colours of a site, and reach marked elements only', ours.length === 3 && ours.every((s) => s.includes('#ww-popup-style') && s.startsWith('[data-ww-popup')), ours);
  design.textContent = css + '.mine{background-color:rgb(240,240,240)!important}';
  const mine = add('<div role="tooltip" class="mine" style="position:absolute;background-color:rgb(255,255,255)">Already coloured</div>');
  added(mine);
  ok('a pop-up the design coloured itself is left alone', kind(mine) === null);
  mine.remove();

  const twin = add(`<div class="box" style="${WHITE}">Same class, part of the page</div>`, document.querySelector('main')!);
  added(twin);
  ok('something with the same class is not touched', kind(twin) === null && kind(document.querySelector('.card')!) === null);

  const list = add(`<ul role="listbox" style="${WHITE}"><li>In the page</li></ul>`, document.querySelector('main')!);
  added(list);
  ok('a list that is part of the page is not a pop-up', kind(list) === null);
  const big = add(`<div role="dialog" data-size="1000x200" style="position:fixed;${WHITE}">Wide</div>`);
  const video = add(`<div role="dialog" style="position:fixed;${WHITE}"><video></video></div>`);
  const brand = add('<div role="tooltip" style="position:fixed;background-color:rgb(145,70,255)">Brand colour</div>');
  const clear = add('<div role="menu" style="position:fixed">See-through</div>');
  for (const el of [big, video, brand, clear]) added(el);
  ok('big ones, ones with a video, brand colours and see-through ones stay as they are', [big, video, brand, clear].every((el) => kind(el) === null), [big, video, brand, clear].map(kind));

  const modal = add(`<div role="dialog" data-size="1024x768" style="position:fixed;background-color:rgba(0,0,0,0.5)"><div id="panel" style="${WHITE}"><div id="layer" style="${WHITE}"><p>Text</p><button style="background-color:rgb(145,70,255);color:rgb(255,255,255)"><b>Go</b></button></div></div></div>`);
  added(modal);
  const q = (s: string) => modal.querySelector(s)!;
  ok('a dialog: its panel, not its backdrop', kind(modal) === null && kind(q('#panel')) === 'box');
  ok('...its inner layer matches the panel, its text is readable, its button is kept', kind(q('#layer')) === 'layer text' && kind(q('p')) === 'text' && kind(q('button')) === null && kind(q('b')) === null);
  const late = add('<p style="color:rgb(0,0,0)">Loaded later</p>', q('#layer'));
  added(late);
  ok('what loads into it later too', kind(late) === 'text' && kind(q('#panel')) === 'box');

  act();
  const portal = add(`<div><div style="position:fixed;z-index:50;${WHITE}">Menu</div></div>`);
  added(portal);
  ok('an unlabelled box floating over the page after a click', kind(portal.firstElementChild!) === 'box');
  const badge = add(`<div style="position:absolute;z-index:2;${WHITE}">LIVE</div>`, document.querySelector('.card')!);
  const bar = add(`<div data-size="50x768" style="position:fixed;z-index:5;${WHITE}">Sidebar</div>`);
  added(badge);
  added(bar);
  ok('a badge on a card and a side bar are not pop-ups', kind(badge) === null && kind(bar) === null);

  // Twitch's menu: a 1x0 dialog, the box a few layers in, almost as tall as the window
  const tall = add(`<div role="dialog" data-size="1x0"><div style="position:absolute"><div><div id="menu" data-size="200x720" style="${WHITE}">Menu</div></div></div></div>`);
  added(tall);
  ok('a tall menu the site labels', kind(tall.querySelector('#menu')!) === 'box');
  act();
  const deep = add(`<div><div><div><div id="deep"><div style="position:absolute"><div><div id="inner" style="${WHITE}">Card</div></div></div></div></div></div></div>`);
  added(deep.querySelector('#deep')!);
  ok('an unlabelled one deep in a layer apart from the page', kind(deep.querySelector('#inner')!) === 'box');
  const drop = add(`<div data-size="60x20"><div id="drop" style="position:absolute;z-index:9;${WHITE}">Dropdown</div></div>`, document.querySelector('main')!);
  added(drop.firstElementChild!);
  ok('a dropdown hanging out of its button, inside the page', kind(drop.firstElementChild!) === 'box');

  // (the whole page is looked over at most four times a second: popups.ts SCAN_GAP_MS)
  const quiet = () => new Promise((r) => setTimeout(r, 300));
  tip.setAttribute('data-size', '0x0');
  await quiet();
  checkPopups();
  ok('a pop-up that closes is let go', kind(tip) === null && kind(tip.firstElementChild!) === null);
  tip.setAttribute('data-size', '200x100');
  await quiet();
  checkPopups();
  ok('...and recognised again when it opens', kind(tip) === 'box');

  // a chat beside a video (Twitch): a tall plain column at the window's edge
  w.Element.prototype.getBoundingClientRect = function (this: Element) {
    const [x, y, l] = (this.getAttribute('data-size') ?? '200x100').split('x').map(Number);
    return { x: l ?? 0, y: 0, left: l ?? 0, top: 0, right: (l ?? 0) + x, bottom: y, width: x, height: y };
  };
  const side = (size: string, style: string, inner = '') => add(`<div data-size="${size}" style="${style}">${inner}</div>`);
  const chat = side('300x700x724', 'background-color:rgb(247,247,248)', `<div class="cream" style="background-color:rgb(251,243,200)"><section data-size="300x700x724" style="${WHITE}"><p style="color:rgb(20,20,20)">Hello</p><b style="color:rgb(255,0,130)">name</b></section></div>`);
  const middle = side('300x700x300', WHITE);
  const wide = side('900x700x124', WHITE);
  const clearSide = side('300x700x724', '');
  const film = side('300x700x724', 'background-color:rgb(0,0,0)', '<video data-size="300x600"></video>');
  const purple = side('300x700x0', 'background-color:rgb(60,20,120)');
  document.elementsFromPoint = () => [chat.querySelector('section')!, chat.querySelector('.cream')!, chat, middle, wide, clearSide, film, purple, document.body];
  await new Promise((r) => setTimeout(r, 600));
  checkPopups();
  const room = chat.querySelector('section')!;
  ok('a plain side panel gets the colours, with a plain one inside what the design already coloured', kind(chat) === 'box' && kind(room) === 'box' && kind(chat.querySelector('.cream')!) === null && kind(room.querySelector('p')!) === 'text' && kind(room.querySelector('b')!) === null, [kind(chat), kind(room)]);
  ok('not something in the middle, wide, see-through, holding a video, or in a colour', [middle, wide, clearSide, film, purple].every((e) => kind(e) === null), [middle, wide, clearSide, film, purple].map(kind));
  const message = add('<div><span style="color:rgb(30,30,30)">New message</span></div>', room);
  added(message);
  ok('a new message in it is read on its own', kind(message.firstElementChild!) === 'text' && kind(room) === 'box');
  const onCream = add('<i style="color:rgb(0,0,0)">On the design\u2019s colour</i>', chat.querySelector('.cream')!);
  added(onCream);
  ok('...one on a colour of its own is left alone', kind(onCream) === null);

  clearPopups();
  ok('turning the design off puts everything back', !document.querySelector('[data-ww-popup]') && !document.getElementById('ww-popup-style'));
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
