// The picture tool on an SVG with no named parts (as the website's themes have them, written by hand into their CSS).
import { JSDOM } from 'jsdom';
import { pictureWork } from '../src/content/picture';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
// a balloon with no ids and no namespace-free shortcuts: an envelope, two stripes, ropes, a basket
const balloon = "<svg xmlns='http://www.w3.org/2000/svg' width='320' height='460' viewBox='0 0 320 460'><defs></defs><path d='M140 324L134 384M180 324L186 384' fill='none' stroke='#8a5a2b' stroke-width='3'/><ellipse cx='160' cy='170' rx='130' ry='160' fill='#f4b6b0'/><path d='M100 40Q60 170 120 320' fill='none' stroke='#e58f8a' stroke-width='14'/><path d='M220 40Q260 170 200 320' fill='none' stroke='#e58f8a' stroke-width='14'/><rect x='128' y='384' width='64' height='48' rx='8' fill='#b07a45'/></svg>";

const looked = pictureWork({ action: 'look', svg: balloon });
ok('a look names every part of a picture that had no names, with where it is and its colours', looked.ok && /ellipse-\d+/.test(looked.text ?? '') && /rect-\d+/.test(looked.text ?? '') && /#f4b6b0/i.test(looked.text ?? ''), looked.text);
const again = pictureWork({ action: 'look', svg: balloon });
ok('...the same names every time', again.text === looked.text);
const envelope = /(ellipse-\d+)/.exec(looked.text ?? '')?.[1] ?? '';
const one = pictureWork({ action: 'look', svg: balloon, part: envelope });
ok('a part can be looked at by the name it was given', one.ok && /<ellipse/.test(one.text ?? ''), one);
const blue = pictureWork({ action: 'edit', svg: balloon, edits: [{ do: 'recolor', from: '#f4b6b0', to: '#87ceeb' }, { do: 'recolor', from: '#e58f8a', to: '#5aa9d6' }] });
ok('its colours are changed in place: the new picture has the new colours, and everything else as it was', blue.ok && blue.done === 2 && /#87ceeb/i.test(blue.svg ?? '') && /#5aa9d6/i.test(blue.svg ?? '') && !/#f4b6b0/i.test(blue.svg ?? '') && /#b07a45/i.test(blue.svg ?? '') && /rx="130"/.test(blue.svg ?? ''), blue.svg);
const basket = /(rect-\d+)/.exec(looked.text ?? '')?.[1] ?? '';
const moved = pictureWork({ action: 'edit', svg: balloon, edits: [{ do: 'remove', part: basket }] });
ok('a part is taken off by the name the look gave it', moved.ok && moved.done === 1 && !/<rect/.test(moved.svg ?? '') && /<ellipse/.test(moved.svg ?? ''), [moved.error, moved.problems]);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
