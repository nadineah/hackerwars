// Painted pictures get the house watercolour style unless they name a medium of their own (images.ts), and a design's
// never-ending animations that redraw the page every frame are found (validate.ts costlyLoops).
import { houseStyle } from '../src/background/images';
import { costlyLoops } from '../src/shared/validate';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 400));
  }
};

ok('a picture described without a medium gets the soft watercolour house style', /soft hand-painted watercolour storybook illustration, gentle pastel colours/.test(houseStyle('a quill and an inkwell on a writing desk')));
ok('...one that names its own medium keeps it (watercolour, digital, photo, pixel art)', ['a watercolor forest', 'a digital illustration of a neon city', 'a photo of a beach', 'pixel art castle'].every((p) => houseStyle(p) === ''));
ok('an inkwell is no medium (the word is matched whole)', houseStyle('an inkwell') !== '');

ok('a never-ending glow of box-shadow is found by its keyframes name', costlyLoops('@keyframes glow{50%{box-shadow:0 0 9px gold}}.a{animation:glow 3s infinite}').join() === 'glow');
ok('...and a filter or a drifting background, with the count given apart', costlyLoops('@keyframes drift{to{background-position:100px 0}}.a{animation-name:drift;animation-duration:9s;animation-iteration-count:infinite}').join() === 'drift');
ok('transform and opacity loops are fine, and so are costly ones that end', costlyLoops('@keyframes sway{to{transform:rotate(3deg)}}@keyframes glow{to{box-shadow:0 0 9px red}}.a{animation:sway 3s infinite}.b{animation:glow 1s 3}').length === 0);
ok('each layer of a shorthand on its own', costlyLoops('@keyframes glow{to{filter:blur(2px)}}@keyframes sway{to{transform:rotate(3deg)}}.a{animation:glow 4s 2, sway 6s infinite}').length === 0);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
