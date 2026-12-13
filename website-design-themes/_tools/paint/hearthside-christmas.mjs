// Hearthside Christmas: a cosy cottage Christmas, a little reindeer fawn with a bell collar, a small tree, gifts and cocoa by the fire.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'hearthside-christmas';
export const style = styleIn('holly red #c0484a, pine green #4f7a5c, warm gold #dbb764, soft cream #fbf5ea, a little cinnamon brown');
export { restraint };

const FAWN = 'a small round reindeer fawn with soft caramel-brown fur, a cream tummy and muzzle, tiny rounded antler nubs, a little rosy nose, and a red ribbon collar with one small gold bell';
const SAME = 'the SAME reindeer fawn as in the first attached image (same face, same fur, same collar and bell, same colours, same painting style)';

export const pictures = [
  { file: 'fawn-sit', main: true, ref: 'style', form: cutout, subject: `${FAWN}, sitting with its legs tucked and facing us, eyes open and gentle` },
  { file: 'fawn-sleep', ref: 'char', form: cutout, subject: `${SAME}, now lying down asleep with its legs folded under it and its head resting, eyes closed. Wider than tall.` },
  { file: 'tree', ref: 'style', form: cutout, subject: 'a small Christmas tree in a little woven basket pot, a few round red and gold baubles, a soft garland and a small gold star on top. The star does NOT glow.' },
  { file: 'gifts', ref: 'style', form: cutout, subject: 'two small wrapped presents stacked, one red with a gold ribbon, one green with a cream ribbon. Wider than tall.' },
  { file: 'stocking', ref: 'style', form: cutout, subject: 'a single red knitted Christmas stocking with a cream cuff and a little sprig of holly' },
  { file: 'holly', ref: 'style', form: cutout, subject: 'a small sprig of holly: three soft matte green leaves and a cluster of red berries' },
  { file: 'gingerbread', ref: 'style', form: cutout, subject: 'a small gingerbread house with white icing on the roof edges and a few sweets' },
  { file: 'cookies', ref: 'style', form: cutout, subject: 'a small plate of star-shaped and round iced Christmas cookies beside a little glass of milk. Wider than tall.' },
  { file: 'cocoa', ref: 'style', form: cutout, subject: 'a red mug of hot cocoa with two small marshmallows on top. NO steam above it.' },
  { file: 'candle', ref: 'style', form: cutout, subject: 'a short red pillar candle in a little brass holder ringed with a holly sprig. The wick is NOT lit: no flame, no glow, no smoke.' },
  { file: 'wreath', ref: 'style', form: cutout, subject: 'a small round pine wreath with red berries and a red ribbon bow at the bottom' },
  { file: 'garland', ref: 'style', form: banner, subject: 'a short hanging garland of pine sprigs with a few red and gold baubles, drooping gently in the middle' },
  { file: 'brush-red', ref: 'style', form: banner, subject: brush('holly red') },
  { file: 'brush-pine', ref: 'style', form: banner, subject: brush('pine green') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a snowy Christmas morning outside a little cottage: snowy pine trees at the far left and right edges, a cottage at the lower right with a wreath on its red door and smoke-free chimney, a small sledge in the snow at the lower left, a pale cream sky that fills the middle. The middle fades to soft cream #fbf5ea.' },
  { file: 'scene-night', ref: 'style', form: scene, subject: 'the same snowy cottage on Christmas Eve night: deep pine-green to midnight-blue sky (#1c2a2b to #243238), dark snowy pines at the edges, warm lit windows and a wreath on the cottage at the lower right, a few soft stars. The middle stays dark, calm and nearly empty.' },
];
