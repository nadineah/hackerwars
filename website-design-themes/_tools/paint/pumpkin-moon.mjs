// Pumpkin Moon: a cosy, not-scary Halloween, a little black kitten in a witch hat, pumpkins, a friendly ghost and a bubbling cauldron.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'pumpkin-moon';
export const style = styleIn('pumpkin orange #e38a45, dusty plum #6e4a72, soft lilac #c9b6d6, moss green #7f9364, warm candle cream #faf3e6');
export { restraint };

const KIT = 'a small round black kitten with big friendly amber eyes, a pale grey-pink nose and soft charcoal fur, wearing a little floppy plum-purple witch hat with an orange band';
const SAME = 'the SAME black kitten as in the first attached image (same face, same eyes, same witch hat, same colours, same painting style)';

export const pictures = [
  { file: 'kitten-sit', main: true, ref: 'style', form: cutout, subject: `${KIT}, sitting and facing us, tail curled around its paws, a sweet calm expression. Cute and cosy, not spooky.` },
  { file: 'kitten-sleep', ref: 'char', form: cutout, subject: `${SAME}, now curled up asleep in a ball, hat slipping over one ear, eyes closed. Wider than tall.` },
  { file: 'pumpkins', ref: 'style', form: cutout, subject: 'a small group of three round pumpkins in orange and pale cream with curly green vines. Wider than tall.' },
  { file: 'jack', ref: 'style', form: cutout, subject: 'a single small round orange jack-o-lantern with a sweet smiling carved face. It is NOT lit: the carved holes are dark, no flame, no glow.' },
  { file: 'ghost', ref: 'style', form: cutout, subject: 'a tiny friendly ghost made of a soft white sheet with two dark dot eyes and rosy cheeks, floating. Cute, not scary.' },
  { file: 'bats', ref: 'style', form: cutout, subject: 'two small cute plum-grey bats with round bodies and little smiles, flying side by side. Wider than tall.' },
  { file: 'cauldron', ref: 'style', form: cutout, subject: 'a small round black cauldron on three little feet, filled with lilac-green potion. NO steam, bubbles or smoke above it.' },
  { file: 'candy', ref: 'style', form: cutout, subject: 'a little orange pumpkin-shaped trick-or-treat pail filled with wrapped sweets and a few candy corns' },
  { file: 'mushrooms', ref: 'style', form: cutout, subject: 'a small cluster of three toadstools with soft plum-purple caps and cream spots, a little moss at their base' },
  { file: 'candle', ref: 'style', form: cutout, subject: 'a short cream candle in a little iron holder with a curly handle, a drip of wax down one side. The wick is NOT lit: no flame, no glow, no smoke.' },
  { file: 'branch', ref: 'style', form: banner, subject: 'a short gnarled bare branch, entering from the left, with two little cute bats hanging upside down from it, asleep' },
  { file: 'brush-orange', ref: 'style', form: banner, subject: brush('pumpkin orange') },
  { file: 'brush-plum', ref: 'style', form: banner, subject: brush('soft lilac plum') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a pumpkin patch in a golden late-October afternoon: a crooked little cottage and a bare tree at the far right edge, a wooden fence and pumpkins along the bottom, a few dry cornstalks at the far left, a pale lilac-cream sky that fills the middle. The middle fades to warm cream #faf3e6.' },
  { file: 'scene-night', ref: 'style', form: scene, subject: 'the same pumpkin patch on Halloween night: deep plum to indigo sky (#231a2c to #2f2340), a big soft pale full moon high at the upper left, the crooked cottage with warmly lit windows and a bare tree at the right edge, a few glowing jack-o-lanterns along the bottom. The middle stays dark, calm and nearly empty. Cosy, not scary.' },
];
