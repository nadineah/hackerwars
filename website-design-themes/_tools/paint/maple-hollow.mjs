// Maple Hollow: an autumn woodland, a sleepy red fox, mushrooms, acorns and a knitted blanket.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'maple-hollow';
export const style = styleIn('pumpkin orange #e59a5b, maple red #c4633f, mustard #dcb054, moss green #7f9364, warm oat cream #f7efe2');
export { restraint };

const FOX = 'a small round red fox cub with a cream chest, a fluffy white-tipped tail and soft dark paws, wearing a little mustard-yellow knitted scarf';
const SAME = 'the SAME fox cub as in the first attached image (same face, same markings, same scarf, same colours, same painting style)';

export const pictures = [
  { file: 'fox-sit', main: true, ref: 'style', form: cutout, subject: `${FOX}, sitting and facing us, tail curled around its paws, eyes open and gentle` },
  { file: 'fox-sleep', ref: 'char', form: cutout, subject: `${SAME}, now curled up asleep in a ball with its tail over its nose, eyes closed` },
  { file: 'fox-peek', ref: 'char', form: cutout, subject: `${SAME}, now peeking over a ledge: only its head, ears and two front paws are shown, paws resting flat on the very bottom edge of the image. The bottom edge is a clean straight cut.` },
  { file: 'mushrooms', ref: 'style', form: cutout, subject: 'a small cluster of three toadstools with soft red caps and white spots, a little moss at their base' },
  { file: 'acorns', ref: 'style', form: cutout, subject: 'two acorns with their caps and a single oak leaf. Wider than tall.' },
  { file: 'pumpkin', ref: 'style', form: cutout, subject: 'a small round orange pumpkin with a curly green vine' },
  { file: 'leaf', ref: 'style', form: cutout, subject: 'a single red-orange maple leaf' },
  { file: 'cider', ref: 'style', form: cutout, subject: 'a cream mug of warm apple cider with a cinnamon stick. NO steam above it.' },
  { file: 'basket', ref: 'style', form: cutout, subject: 'a small wicker basket of red apples' },
  { file: 'branch', ref: 'style', form: cutout, subject: 'a short branch of autumn maple leaves in red, orange and gold, the branch entering from the left. Wider than tall.' },
  { file: 'brush-pumpkin', ref: 'style', form: banner, subject: brush('pumpkin orange') },
  { file: 'brush-moss', ref: 'style', form: banner, subject: brush('moss green') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a quiet autumn woodland hollow in the afternoon: tall trees with orange and gold leaves at the far left and right edges, a little cottage door in a tree trunk at the lower right, toadstools and fallen leaves along the bottom, a pale warm oat-cream sky that fills the middle. The middle fades to warm cream #f7efe2.' },
  { file: 'scene-dusk', ref: 'style', form: scene, subject: 'the same autumn woodland hollow at dusk: deep plum-brown sky (#2e2226 to #46302c), dark tree trunks at the edges, a warmly lit round door in a tree at the lower right, a few fireflies near the bottom. The middle stays dark, calm and nearly empty.' },
];
