// Snowberry Lane: a snowy village lane in winter, a little white bunny in a red scarf, cocoa and pine.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'snowberry-lane';
export const style = styleIn('snow white, pale icy blue #dbe8f2, berry red #c9535f, pine green #6f9a7e, warm cream #fbf6ee');
export { restraint };

const BUNNY = 'a small round white bunny with long soft ears, pink inner ears and a pink nose, wearing a little knitted berry-red scarf';
const SAME = 'the SAME bunny as in the first attached image (same face, same ears, same scarf, same colours, same painting style)';

export const pictures = [
  { file: 'bunny-sit', main: true, ref: 'style', form: cutout, subject: `${BUNNY}, sitting and facing us, eyes open and gentle` },
  { file: 'bunny-sleep', ref: 'char', form: cutout, subject: `${SAME}, now curled up asleep, eyes closed, ears folded down` },
  { file: 'bunny-peek', ref: 'char', form: cutout, subject: `${SAME}, now peeking over a ledge: only its head, ears and two front paws are shown, paws resting flat on the very bottom edge of the image. The bottom edge is a clean straight cut.` },
  { file: 'cocoa', ref: 'style', form: cutout, subject: 'a red mug of hot cocoa topped with two small marshmallows. NO steam above it.' },
  { file: 'lantern', ref: 'style', form: cutout, subject: 'a small old-fashioned brass street lantern with a little snow on its top. The lantern is NOT lit: no flame, no glow.' },
  { file: 'pine', ref: 'style', form: cutout, subject: 'a small snow-dusted pine tree' },
  { file: 'berries', ref: 'style', form: cutout, subject: 'a sprig of red snowberries with a few green holly leaves. Wider than tall.' },
  { file: 'mittens', ref: 'style', form: cutout, subject: 'a pair of knitted berry-red mittens joined by a string' },
  { file: 'snowman', ref: 'style', form: cutout, subject: 'a small friendly snowman with a carrot nose and a little red scarf' },
  { file: 'garland', ref: 'style', form: banner, subject: 'a short hanging garland of pine sprigs and red berries, drooping gently in the middle' },
  { file: 'brush-ice', ref: 'style', form: banner, subject: brush('icy blue') },
  { file: 'brush-berry', ref: 'style', form: banner, subject: brush('berry pink') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a quiet snowy village lane in the morning: snow-covered cottages with warm windows at the far right edge, snowy pines at the lower left, soft snowbanks along the bottom, a pale icy-blue sky that fills the middle. The middle fades to snow white #f7fafc.' },
  { file: 'scene-night', ref: 'style', form: scene, subject: 'the same snowy village lane at night: deep blue sky (#1f2a44 to #2c3a5c), snowy rooftops along the bottom, one warmly lit cottage window at the far right edge, a few soft falling snowflakes near the edges. The middle stays dark, calm and nearly empty.' },
];
