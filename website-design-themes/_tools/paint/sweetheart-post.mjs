// Sweetheart Post: Valentine's Day, a little hedgehog with a heart, love letters, roses, chocolates and pink tea.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'sweetheart-post';
export const style = styleIn('rose pink #e892a6, strawberry red #c94a5c, blush #f6d3d9, soft cocoa brown #8a5d4f, warm milk cream #fdf6f3');
export { restraint };

const HOG = 'a small round hedgehog with soft cocoa-brown spines, a cream face and tummy, rosy cheeks and a little pink bow on its head';
const SAME = 'the SAME hedgehog as in the first attached image (same face, same spines, same pink bow, same colours, same painting style)';

export const pictures = [
  { file: 'hog-sit', main: true, ref: 'style', form: cutout, subject: `${HOG}, sitting and facing us, hugging a small soft red heart to its chest, eyes open and happy` },
  { file: 'hog-sleep', ref: 'char', form: cutout, subject: `${SAME}, now curled up asleep in a little round ball with its bow showing, eyes closed, a tiny red heart beside it. Wider than tall.` },
  { file: 'letter', ref: 'style', form: cutout, subject: 'a cream envelope sealed with a little red heart-shaped wax seal. Wider than tall.' },
  { file: 'roses', ref: 'style', form: cutout, subject: 'a small bouquet of three pink and red roses tied with a cream ribbon' },
  { file: 'chocolates', ref: 'style', form: cutout, subject: 'a small open heart-shaped box of chocolates, red lid leaning behind it. Wider than tall.' },
  { file: 'cupcake', ref: 'style', form: cutout, subject: 'a small cupcake with swirled pink frosting and a tiny red heart on top' },
  { file: 'teacup', ref: 'style', form: cutout, subject: 'a cream porcelain teacup on its saucer with little pink hearts painted on it, filled with rosy tea. NO steam above it.' },
  { file: 'heart', ref: 'style', form: cutout, subject: 'a single soft red heart with a gentle watercolour wash, slightly lighter at the top' },
  { file: 'balloon', ref: 'style', form: cutout, subject: 'one pink heart-shaped balloon with a curly string hanging down. Taller than wide.' },
  { file: 'candle', ref: 'style', form: cutout, subject: 'a short pink glass jar candle with a little heart on the glass. The wick is NOT lit: no flame, no glow, no smoke.' },
  { file: 'bunting', ref: 'style', form: banner, subject: 'a short string of little hanging fabric hearts in pink, red and cream, drooping gently in the middle' },
  { file: 'brush-pink', ref: 'style', form: banner, subject: brush('rose pink') },
  { file: 'brush-red', ref: 'style', form: banner, subject: brush('strawberry red') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a little rose garden on a soft spring morning: a rose-covered arch at the far left edge, a small red post box and climbing roses at the lower right, a few pink petals on a path along the bottom, a pale blush-cream sky that fills the middle. The middle fades to warm cream #fdf6f3.' },
  { file: 'scene-night', ref: 'style', form: scene, subject: 'the same rose garden in the evening: deep plum-rose sky (#2c1d27 to #3a2633), dark rose bushes and the arch at the edges, a string of tiny warm lights along the bottom, a small crescent moon. The middle stays dark, calm and nearly empty.' },
];
