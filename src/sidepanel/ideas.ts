/**
 * Example prompts shown on an empty chat. A hand-written pool (no AI involved): a few are picked at random each time
 * the chat is opened or revisited, never repeating what was just shown.
 */
export const IDEAS: readonly string[] = [
  // storybook and nature
  'An enchanted forest with elegant serif type, tiny fairies and botanical decorations',
  'A dreamy fairy-tale scrapbook with washi tape, pressed flowers and handwritten fonts',
  'A lily pond at sunrise with tiny frogs, pink water lilies and gentle ripples',
  'A cozy mushroom cottage with warm lantern light, toadstools and mossy greens',
  'Wildflower meadow: soft greens, pressed-flower borders, hand-lettered headings',
  'A mermaid lagoon with pearly pinks, seashells and drifting bubbles',
  'A snowy cottage morning with frosted pastel cards and cocoa-warm accents',
  'Autumn leaves: rust, mustard and cream with a cozy sweater texture',
  'A tropical island getaway with peachy sunset gradients and hibiscus flowers',
  'A secret garden with climbing roses, ivy borders and old-world serif headings',
  'Cherry blossom spring with soft pinks and floating petals',
  'A desert at golden hour: terracotta, sand, blush skies and little cacti',
  'A strawberry patch with gingham, ladybugs and berry-red accents',
  'A butterfly garden with lilac, butter yellow and fluttering wings',
  'A lavender field in Provence with soft purples and handwritten labels',
  // retro and playful pop
  'Y2K cyber-pop with glitter gradients, chunky bubble buttons and butterfly clips',
  'Pastel pixel art with heart-shaped cursors and tiny sparkles',
  'A 70s groovy look with daisies, warm oranges and wavy rounded type',
  'A pastel vaporwave sunset with pink and lilac grids and chrome hearts',
  'A retro diner in mint and cherry pink with checkered floors',
  'Cassette-tape mixtape look with warm plastic colors and handwriting',
  'A vintage valentine with lace edges, cupids and red-and-pink hearts',
  'A 60s mod look with pink and orange flower-power circles',
  // elegant and calm
  'Light academia: cream parchment, pressed roses and soft gold accents',
  'Minimal and calm: lots of whitespace, soft blush and one gentle accent color',
  'An art nouveau look with flowing vines, peachy tones and gold lines',
  'Quiet Japanese paper look: off-white, ink lines and a single pink seal',
  'A Scandinavian living room: pale wood, oatmeal, dried flowers and soft shadows',
  'A fashion magazine editorial with elegant serif type and blush accents',
  'A French patisserie with macaron pastels, striped awnings and script type',
  'Soft pastel gradients with rounded cards and friendly type',
  'Paper notebook with ruled lines, margin doodles and pink gel-pen text',
  'A sunny café menu with cream paper, coffee stains and little hand-drawn cups',
  'A bridal look in ivory, pearls and delicate lace borders',
  'A ballet studio in soft pink satin with ribbon details and graceful type',
  // bold and playful
  'Candy shop colors with glossy buttons and bouncy rounded shapes',
  'Bubblegum pink everything, with sparkles on hover',
  'A kid’s sticker book with bright colors and wobbly outlines',
  'A carousel in pink and cream stripes with fancy poster type and gold trim',
  'Chunky clay-style 3D look with soft rounded shapes and pastel colors',
  'A playful neo-brutalist look with pastel blocks, thick outlines and soft shadows',
  'Rainbow gradient headings on a clean white page',
  'A cotton-candy sky with puffy pink clouds behind the content',
  'A unicorn dream with holographic shimmer, rainbows and stars',
  'A lemonade stand in sunny yellow and pink stripes with hand-painted signs',
  'Ice-cream parlour pastels with sprinkles and scalloped edges',
  // moods and themes
  'Make it feel like a slow Sunday morning with tea, flowers and sunlight',
  'A cozy winter holiday look with twinkle lights, peppermint and evergreen accents',
  'A sweet Halloween with pastel pumpkins, friendly ghosts and candy corn',
  'Make it feel like a sunny picnic with gingham and warm yellows',
  'A fairy-tale tea party with floral china, scalloped edges and gold rims',
  'A princess castle with blush towers, gold crowns and storybook type',
  'Pirate map: aged parchment, ink lines and a treasure-chest accent',
  'Medieval illuminated manuscript with ornate first letters, flowers and gold leaf',
  'A cozy bookshop with wood tones, warm lamps and serif type',
  'A garden wedding with eucalyptus, peonies and calligraphy',
  'A hot-air balloon festival with pastel balloons and fluffy clouds',
  'A cottagecore kitchen with jam jars, linen and wildflowers in a vase',
  // practical
  'Make the text larger and easier to read with higher contrast',
  'A distraction-free reading mode with a narrow column and warm paper color',
  'Declutter this page: hide the extras and keep the main content',
  'A gentle dark mode that is easy on the eyes at night',
  'Calmer colors with fewer bright banners and less visual noise',
  'Bigger buttons and clearer spacing so everything is easy to tap',
  'A sepia, old-book reading theme with generous line spacing',
  'Tidy up the layout: consistent spacing, aligned cards and a clean grid',
  'A focused work look: soft muted tones, small accents and no animations',
  // delightful details
  'Frogs everywhere. Magical and whimsical',
  'Add little stars that twinkle around the headings',
  'Make every button look like a candy',
  'Turn the headings into hand-painted signs with tiny flowers',
  'A glassy frosted look with blurred pastel backgrounds and soft glow',
  'Give the cards a polaroid-photo look with slight tilts and heart stickers',
  'A scrapbook of sticky notes, tape and doodles',
  'Make it look like a cozy handwritten letter with a wax seal',
  'Cute pastel kawaii look with tiny hearts and soft clouds',
  'Little bows and ribbons on every card',
  'A rose-gold and pearl look fit for a royal ball',
  'Ocean-liner postcard style with vintage travel poster colors',
  'Sprinkle tiny hearts that float up when you hover',
  'Soft watercolor washes behind every section',
];

/** Picks `n` different prompts at random, avoiding the ones in `avoid` (what was shown last time) when the pool allows it. */
export function pickIdeas(n: number, avoid: readonly string[] = [], rand: () => number = Math.random): string[] {
  const fresh = IDEAS.filter((i) => !avoid.includes(i));
  const pool = (fresh.length >= n ? fresh : IDEAS.slice()).slice();
  // Fisher-Yates shuffle, then take the first n.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}
