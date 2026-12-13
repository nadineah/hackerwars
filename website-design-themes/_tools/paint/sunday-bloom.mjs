// The paintings of the Sunday in Bloom collection: soft watercolour, one set reused on every site.
// Painted by Codex (its image tool) through run.mjs, one at a time. Things that move (steam, a flame, rays) are
// painted WITHOUT them: the motion is an SVG layer laid over the painting in the theme.

export const id = 'sunday-bloom';

export const style =
  'Style: soft watercolour storybook illustration, gentle pastel colours (sage green #8daa7b, blush pink #efc3c4, peach #f4cfae, butter yellow #f3d78a, warm cream #faf4ea), soft hand-painted edges, delicate warm-grey line work only where it helps. Match the painting style of the attached panda reference (its softness, its level of detail, its palette), never its subject.';

export const restraint =
  "Keep it restrained, like a skilled illustrator's work: a few clear shapes, little fine detail, nothing crowded. Not glossy, airbrushed, plastic or 3D-rendered; no glow, sparkles, lens flare or dramatic lighting.";

const cutout = 'One subject only, centred with a little margin. Fully TRANSPARENT background: nothing behind it, no ground, no cast shadow, no paper texture. It is shown small on a web page (about 80 to 160 pixels), so its shapes must read at that size.';
const banner = 'A wide, short image (landscape, about 4:1 if possible). Fully TRANSPARENT background around the stroke. Empty: no text, no flowers, nothing else.';
const scene = 'A wide landscape background scene for a web page that text will lie on: soft, calm and low in contrast, simple large shapes, the detail kept to the edges and the lower part, the middle left quiet and nearly empty. Opaque (not transparent). No people.';

const CAT = 'a small cream-and-soft-grey tabby cat with a white chest, white paws and a pink nose';
const SAME_CAT = 'the SAME cat as in the first attached image (same face, same markings, same colours, same painting style)';

// ref: 'style' = the panda only; 'cat' = the first cat as the first image, the panda second.
export const pictures = [
  { file: 'cat-sleep', ref: 'style', form: cutout, subject: `${CAT}, curled up asleep in a round ball, eyes closed, a content little smile, tail wrapped around` },
  { file: 'cat-sit', ref: 'cat', form: cutout, subject: `${SAME_CAT}, now sitting upright and facing us, tail curled around its paws, eyes open and gentle` },
  { file: 'cat-peek', ref: 'cat', form: cutout, subject: `${SAME_CAT}, now peeking over a ledge: only its head, ears and two front paws are shown, paws resting flat on the very bottom edge of the image as if looking over a wall. The bottom edge is a clean straight cut.` },
  { file: 'cat-yarn', ref: 'cat', form: cutout, subject: `${SAME_CAT}, now lying on its side playfully batting at a small ball of blush-pink yarn` },
  { file: 'teacup', ref: 'style', form: cutout, subject: 'a cream porcelain teacup of tea on its saucer, a tiny pink flower and sage leaves painted on the cup. NO steam above it.' },
  { file: 'teapot', ref: 'style', form: cutout, subject: 'a round cream teapot with a sage-green lid and a tiny painted rose, spout to the right. NO steam.' },
  { file: 'candle', ref: 'style', form: cutout, subject: 'a short glass jar candle with cream wax and a dark wick. The wick is NOT lit: no flame, no glow, no smoke.' },
  { file: 'bread', ref: 'style', form: cutout, subject: 'a round rustic loaf of bread with a dusting of flour, resting on a small folded pink gingham cloth. NO steam.' },
  { file: 'strawberries', ref: 'style', form: cutout, subject: 'a small cream bowl of fresh strawberries with green leaves' },
  { file: 'books', ref: 'style', form: cutout, subject: 'a small stack of three closed books (sage, blush pink and cream covers) with a sprig of lavender lying on top' },
  { file: 'lily', ref: 'style', form: cutout, subject: 'a single sprig of lily of the valley: an arching stem with five small white bell flowers and two broad green leaves. Taller than wide.' },
  { file: 'blossom', ref: 'style', form: cutout, subject: 'a short branch of pale pink apple blossom with a few leaves, the branch entering from the left. Wider than tall.' },
  { file: 'wildflowers', ref: 'style', form: cutout, subject: 'a small loose bunch of meadow wildflowers (white daisies, pink cosmos, sage leaves) tied with a thin blush-pink ribbon' },
  { file: 'butterfly', ref: 'style', form: cutout, subject: 'a single small butterfly seen from directly above, wings fully open and symmetrical, pale peach and blush wings with soft sage markings' },
  { file: 'sun', ref: 'style', form: cutout, subject: 'a soft butter-yellow sun half hidden behind a small pink-tinged cloud. NO rays.' },
  { file: 'ivy', ref: 'style', form: cutout, subject: 'a trailing vine of small heart-shaped sage leaves and two tiny pink buds, hanging straight down from the top edge. Much taller than wide.' },
  { file: 'herbs', ref: 'style', form: cutout, subject: 'a small terracotta pot of basil and a tiny sage-green watering can beside it' },
  { file: 'brush-peach', ref: 'style', form: banner, subject: 'one horizontal watercolour brush stroke in soft peach, slightly wider at the left, ragged dry-brush ends, a little uneven in tone' },
  { file: 'brush-sage', ref: 'style', form: banner, subject: 'one horizontal watercolour brush stroke in soft sage green, slightly wider at the left, ragged dry-brush ends, a little uneven in tone' },
  { file: 'brush-blush', ref: 'style', form: banner, subject: 'one horizontal watercolour brush stroke in soft blush pink, slightly wider at the left, ragged dry-brush ends, a little uneven in tone' },
  { file: 'scene-day', ref: 'style', form: scene, subject: 'a quiet cottage garden on a spring morning: soft hedges and blossom along the bottom, a hint of a cottage window and climbing roses at the far right edge, lily of the valley at the lower left, a pale cream sky that fills the middle. The middle fades to warm cream #faf4ea.' },
  { file: 'scene-dusk', ref: 'style', form: scene, subject: 'the same kind of quiet cottage garden at dusk: deep plum and indigo sky (#2b2540 to #3d3458), dark sage hedges and blossom along the bottom, one warmly lit cottage window at the far right edge, a few soft fireflies near the bottom. The middle stays dark, calm and nearly empty.' },
];
