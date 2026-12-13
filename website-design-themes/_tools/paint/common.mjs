// What every painted collection shares: the watercolour style, the restraint line and the three forms a picture takes.
export const styleIn = (palette) =>
  `Style: soft watercolour storybook illustration, gentle pastel colours (${palette}), soft hand-painted edges, delicate warm-grey line work only where it helps. Match the painting style of the attached panda reference (its softness, its level of detail, its palette), never its subject.`;

export const restraint =
  "Keep it restrained, like a skilled illustrator's work: a few clear shapes, little fine detail, nothing crowded. Not glossy, airbrushed, plastic or 3D-rendered; no glow, sparkles, lens flare or dramatic lighting.";

export const cutout = 'One subject only, centred with a little margin. Fully TRANSPARENT background: nothing behind it, no ground, no cast shadow, no paper texture. It is shown small on a web page (about 80 to 160 pixels), so its shapes must read at that size.';
export const banner = 'A wide, short image (landscape, about 4:1 if possible). Fully TRANSPARENT background around the stroke. Empty: no text, no flowers, nothing else.';
export const scene = 'A wide landscape background scene for a web page that text will lie on: soft, calm and low in contrast, simple large shapes, the detail kept to the edges and the lower part, the middle left quiet and nearly empty. Opaque (not transparent). No people.';
export const brush = (colour) => `one horizontal watercolour brush stroke in soft ${colour}, slightly wider at the left, ragged dry-brush ends, a little uneven in tone`;
