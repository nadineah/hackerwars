// Cover pictures for the focus timer's card (src/content/focusWidget.ts), one per look. Wide banners, opaque, soft
// watercolour like the rest. Painted by run.mjs; copied into public/focus/ as small WebP files.
export const id = 'focus-covers';

export const style =
  'Style: soft watercolour storybook illustration, gentle pastel colours, soft hand-painted edges, delicate warm-grey line work only where it helps. Match the painting style of the attached panda reference (its softness, its level of detail, its palette), never its subject.';

export const restraint =
  "Keep it restrained, like a skilled illustrator's work: a few clear shapes, little fine detail, nothing crowded. Not glossy, airbrushed, plastic or 3D-rendered; no glow, sparkles, lens flare or dramatic lighting.";

const cover = 'A wide, short banner (landscape, about 3:1). Opaque background that fills the whole image. The objects sit in the right half; the left half is a calm, plain wash of the background colour so a title can sit there. Shown about 280 pixels wide at the top of a small card, so keep the shapes simple and readable.';

export const pictures = [
  { file: 'cover-tomato', ref: 'style', form: cover, subject: 'a cozy desk corner: a red tomato-shaped kitchen timer, an open notebook with a pencil, a small potted succulent, on a warm peach wash background (#fbe3d6)' },
  { file: 'cover-teacup', ref: 'style', form: cover, subject: 'a quiet reading nook: a floral teacup of tea with gentle steam, a small stack of books, a sprig of lavender, on a warm cream wash background (#f6ead8)' },
  { file: 'cover-plant', ref: 'style', form: cover, subject: 'a sunny windowsill: a little sprouting seedling in a terracotta pot, a tiny watering can, two more pots with young leaves, on a soft sage-green wash background (#e6efdf)' },
  { file: 'cover-moon', ref: 'style', form: cover, subject: 'a calm night study: a crescent moon and a few soft stars over a small desk lamp and an open book, on a soft lavender-indigo wash background (#dcdaf1)' },
  { file: 'cover-plain', ref: 'style', form: cover, subject: 'a tidy minimal desk: an open notebook, a pen and a small round clock, on a soft cool grey-blue wash background (#e4e8ee)' },
];
