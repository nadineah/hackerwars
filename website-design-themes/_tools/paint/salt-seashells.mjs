// Salt & Seashells: a seaside cottage by the shore, a little grey seal pup, shells, a lighthouse and sailboats.
import { banner, brush, cutout, restraint, scene, styleIn } from './common.mjs';

export const id = 'salt-seashells';
export const style = styleIn('sea-foam aqua #a9d8d3, soft ocean blue #6f9fbd, sandy beige #efe2c8, coral pink #ee9f8f, white');
export { restraint };

const SEAL = 'a small round pale-grey seal pup with big dark eyes, soft whiskers and a few faint darker spots';
const SAME = 'the SAME seal pup as in the first attached image (same face, same spots, same colours, same painting style)';

export const pictures = [
  { file: 'seal-sit', main: true, ref: 'style', form: cutout, subject: `${SEAL}, resting upright on its belly and facing us, eyes open and gentle` },
  { file: 'seal-sleep', ref: 'char', form: cutout, subject: `${SEAL.replace('a small', 'the SAME small')} as in the first attached image, now lying on its side asleep, eyes closed, flippers tucked` },
  { file: 'seal-peek', ref: 'char', form: cutout, subject: `${SAME}, now peeking over a ledge: only its head and two front flippers are shown, resting flat on the very bottom edge of the image. The bottom edge is a clean straight cut.` },
  { file: 'lighthouse', ref: 'style', form: cutout, subject: 'a small white lighthouse with soft red stripes on a little rock. The light is NOT shining: no beam, no glow. Taller than wide.' },
  { file: 'sailboat', ref: 'style', form: cutout, subject: 'a small wooden sailboat with a cream sail, on no water' },
  { file: 'shells', ref: 'style', form: cutout, subject: 'a scallop shell, a spiral shell and a little starfish together. Wider than tall.' },
  { file: 'gull', ref: 'style', form: cutout, subject: 'a single small white seagull in flight, wings spread, seen from the side' },
  { file: 'lemonade', ref: 'style', form: cutout, subject: 'a glass of pink lemonade with a lemon slice and a striped paper straw' },
  { file: 'hut', ref: 'style', form: cutout, subject: 'a small striped beach hut in aqua and white with a little flag' },
  { file: 'kelp', ref: 'style', form: cutout, subject: 'a few soft sea-grass and kelp fronds growing up from the bottom edge. Taller than wide.' },
  { file: 'brush-aqua', ref: 'style', form: banner, subject: brush('sea-foam aqua') },
  { file: 'brush-coral', ref: 'style', form: banner, subject: brush('coral pink') },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a quiet seaside morning: a small lighthouse on rocks at the far right edge, dune grass and shells along the bottom, a gentle aqua sea along the lower part, a pale sandy-cream sky that fills the middle. The middle fades to soft cream #fbf6ec.' },
  { file: 'scene-night', ref: 'style', form: scene, subject: 'the same seaside at night: deep navy sky (#172a3a to #22405a), the lighthouse at the far right edge with its window softly lit, dark sea along the bottom with a faint moon reflection, a few soft stars at the top edge. The middle stays dark, calm and nearly empty.' },
];
