/**
 * Everything about the looks the homepage's demonstration can put on: how each is asked for and answered, how it dresses
 * the pretend website with and without pictures, and how it spills out over the page. All of it is prepared: nothing here
 * asks any AI. The pictures are drawn by site/art; real screenshots go in site/public/showcase (see showcase.ts).
 */
export type Move = 'float' | 'sway' | 'grow' | 'breathe' | 'flutter' | 'peek' | 'fall' | 'still';
export interface Sprite {
  src: string;
  /** CSS lengths and places, within whatever it decorates. */
  at: Record<string, string>;
  move: Move;
  flip?: boolean;
  /** Fast asleep: z's float up from it. */
  asleep?: boolean;
  /** On the pretend website: behind its cards, not in front. */
  behind?: boolean;
}

/** On a phone: a simpler picture of it, wherever it is shown, and only a few decorations. */
type Phone = Pick<Theme, 'scene' | 'thumb' | 'focus' | 'mockSprites' | 'perch' | 'around'>;

export interface Theme {
  id: string;
  name: string;
  /** Its name in a word, on a phone. */
  short: string;
  /** Among the ideas in the chat. */
  featured: boolean;
  prompt: string;
  reply: string;
  scene: string;
  /** On the cards at the bottom of the page. */
  trim?: string;
  /** Round the page, when that is another picture. */
  outside?: string;
  thumb: string;
  /** How the pretend website is dressed: custom properties (landing.css, .mock). */
  mock: Record<string, string>;
  /** Behind it without pictures (CSS only). */
  backdrop: string;
  /** Where in the scene to look, in the pretend website. */
  focus: string;
  mockSprites: Sprite[];
  /** How the page around it is dressed: custom properties (the headline, the glow, the features). */
  page: Record<string, string>;
  /** Sitting on the demonstration, and around the page. */
  perch: Sprite[];
  around: Sprite[];
  phone: Pick<Phone, 'mockSprites' | 'perch' | 'around'>;
}

/** (landing.css changes at the same width) */
export const onPhone = matchMedia('(max-width: 640px)');
/** What of it to show, on this screen. */
export function fit(t: Theme): Theme {
  if (!onPhone.matches) return t;
  const picture = w(`${t.id}-phone`);
  const phone: Phone = { scene: picture, thumb: picture, focus: '50% 100%', ...t.phone };
  return { ...t, outside: undefined, ...phone };
}

const w = (file: string): string => `/worlds/${file}.webp`;
const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const ROUND = "ui-rounded, 'Hiragino Maru Gothic ProN', 'Arial Rounded MT Bold', Figtree, sans-serif";

/** The pretend website with no theme on, in light and in dark. */
const PLAIN: Record<string, string> = {
  '--m-page': '#fbf4ee', '--m-bar': '#f3e9e0', '--m-bar-ink': '#26262a', '--m-card': '#fffdfb', '--m-ink': '#26262a', '--m-soft': '#6c6c74', '--m-edge': '#e3d8cd', '--m-border': '1px', '--m-accent': '#4a4a52', '--m-on': '#ffffff', '--m-chip': '#f0e5db', '--m-round': '14px', '--m-pill': '999px', '--m-shadow': '0 0 0 rgba(0,0,0,0)', '--m-glow': 'rgba(60,60,70,.28)', '--m-font': 'Figtree, sans-serif', '--m-head': 'Figtree, sans-serif', '--m-a': '#ebe1d8', '--m-b': '#dccfc4', '--m-c': '#c9bbaf',
};

const PLAIN_DARK: Record<string, string> = {
  ...PLAIN, '--m-page': '#17171a', '--m-bar': '#202025', '--m-bar-ink': '#dcdce2', '--m-card': '#24242a', '--m-ink': '#d4d4db', '--m-soft': '#8d8d98', '--m-edge': '#383840', '--m-accent': '#c4c4ce', '--m-on': '#17171a', '--m-chip': '#2d2d34', '--m-glow': 'rgba(255,255,255,.22)', '--m-a': '#2f2f37', '--m-b': '#3a3a44', '--m-c': '#4b4b57',
};
export const plain = (): Record<string, string> => (document.documentElement.dataset.theme === 'dark' ? PLAIN_DARK : PLAIN);

/** Cherry blossom coming down on a phone, spread out from side to side. */
const petals = (n: number, from: Record<string, string>): Sprite[] => Array.from({ length: n }, (_, i) => ({ src: w('kawaii-petal'), at: { ...from, left: `${4 + ((i * 37) % 88)}%`, width: `${13 + (i % 3) * 3}px` }, move: 'fall' }));

export const THEMES: Theme[] = [
  {
    id: 'panda',
    name: 'Panda Tea House',
    short: 'Tea House',
    featured: true,
    prompt: 'A cozy panda tea house with bamboo, playful pandas, and warm lantern light.',
    reply: 'The kettle’s on! I wrapped everything in rice-paper cream and bamboo green, and lit a few lanterns.',
    scene: w('panda'),
    trim: w('panda-peek'),
    thumb: w('panda-small'),
    focus: '50% 100%',
    backdrop: 'repeating-linear-gradient(92deg, rgba(74,141,85,.13) 0 10px, transparent 10px 74px), radial-gradient(80% 60% at 80% 0%, #ffe6ad 0%, transparent 70%), linear-gradient(#fbf5e4, #dfecc9)',
    mock: { '--m-page': '#f7f3e1', '--m-bar': '#3f6b4c', '--m-bar-ink': '#fdf6e3', '--m-card': '#fffaf0', '--m-ink': '#2c3d30', '--m-soft': '#5f6e57', '--m-edge': '#a98a5f', '--m-border': '3px', '--m-accent': '#e07b3c', '--m-on': '#fffaf0', '--m-chip': '#e6efd4', '--m-round': '18px', '--m-pill': '999px', '--m-shadow': '0 10px 24px rgba(63,107,76,.24)', '--m-glow': 'rgba(86,176,120,.75)', '--m-font': 'Figtree, sans-serif', '--m-head': SERIF, '--m-a': '#dcebc6', '--m-b': '#8fbf82', '--m-c': '#f0a25a' },
    mockSprites: [
      { src: w('panda-lantern'), at: { top: '28px', right: '0.5%', width: '62px' }, move: 'sway' },
      { src: w('panda-lantern'), at: { top: '28px', left: '0.5%', width: '62px' }, move: 'sway' },
      { src: w('panda-sleep'), at: { bottom: '6px', left: '1%', width: '126px' }, move: 'breathe', asleep: true },
      { src: w('panda-sit'), at: { bottom: '6px', right: '0.5%', width: '84px' }, move: 'breathe' },
    ],
    page: { '--t-1': '#2f7d4f', '--t-2': '#6bb58a', '--t-mid': '#a9bf82', '--t-3': '#e0c37a', '--t-glow': 'rgba(86,176,120,.55)', '--t-sky': '#f3f3dc', '--t-ink': '#24402c', '--t-soft': '#4f6a52', '--t-frame': '#fff9ea', '--t-edge': '#a98a5f', '--t-accent': '#3f7d55', '--t-round': '26px', '--t-trim': 'none' },
    perch: [
      { src: w('panda-peek'), at: { left: '54%', width: '96px' }, move: 'peek' },
    ],
    around: [
      { src: w('panda-bamboo'), at: { left: '-128px', bottom: '-14px', height: 'calc(100% - 150px)' }, move: 'grow' },
      { src: w('panda-bamboo'), at: { right: '-128px', bottom: '-14px', height: 'calc(100% - 180px)' }, move: 'grow', flip: true },
      { src: w('panda-sit'), at: { right: '3%', bottom: '10px', width: '190px' }, move: 'breathe' },
      { src: w('panda-sleep'), at: { left: '3%', bottom: '10px', width: '220px' }, move: 'breathe', asleep: true },
    ],
    phone: {
      mockSprites: [{ src: w('panda-sit'), at: { bottom: '2px', right: '5%', width: '58px' }, move: 'breathe' }],
      perch: [{ src: w('panda-peek'), at: { right: '9%', width: '46px' }, move: 'peek' }],
      around: [{ src: w('panda-sleep'), at: { left: '6%', bottom: '8px', width: '120px' }, move: 'breathe', asleep: true }],
    },
  },
  {
    id: 'storybook',
    name: 'Storybook Sunrise',
    short: 'Sunrise',
    featured: true,
    prompt: 'A storybook at sunrise, with mountains and gold trim.',
    reply: 'Once upon a morning… I set everything in storybook type on warm paper, with gold trim and the sun just coming up.',
    scene: w('storybook'),
    trim: w('storybook-flourish'),
    thumb: w('storybook-small'),
    focus: '50% 62%',
    backdrop: 'radial-gradient(70% 70% at 50% 108%, #fff1bf 0%, #fbc988 34%, transparent 72%), linear-gradient(#8ea5d2, #d9b3bd 52%, #f9cf9c)',
    mock: { '--m-page': '#fbe9cb', '--m-bar': '#26335f', '--m-bar-ink': '#ffe7b0', '--m-card': '#fff8e8', '--m-ink': '#26305a', '--m-soft': '#615b7d', '--m-edge': '#d9a441', '--m-border': '2px', '--m-accent': '#b3462f', '--m-on': '#fff3d6', '--m-chip': '#f6e2b8', '--m-round': '10px', '--m-pill': '10px', '--m-shadow': '0 10px 26px rgba(60,50,90,.28), inset 0 0 0 4px #fff8e8, inset 0 0 0 5px rgba(217,164,65,.6)', '--m-glow': 'rgba(255,196,86,.9)', '--m-font': SERIF, '--m-head': SERIF, '--m-a': '#f8d79a', '--m-b': '#c98f9a', '--m-c': '#6b7bb4' },
    mockSprites: [
      { src: w('storybook-balloon'), at: { top: '74px', left: '46.5%', width: '70px' }, move: 'float', behind: true },
      { src: w('storybook-flourish'), at: { bottom: '10px', left: '10px', width: '62px', rotate: '-90deg' }, move: 'still' },
      { src: w('storybook-flourish'), at: { bottom: '10px', right: '10px', width: '62px', rotate: '180deg' }, move: 'still' },
    ],
    page: { '--t-1': '#d9822f', '--t-2': '#f2b04a', '--t-mid': '#e98f86', '--t-3': '#7d93d1', '--t-glow': 'rgba(255,190,80,.6)', '--t-sky': '#ffe3bd', '--t-ink': '#26305a', '--t-soft': '#5d5a7c', '--t-frame': '#fff6e2', '--t-edge': '#d9a441', '--t-accent': '#a3512c', '--t-round': '12px', '--t-trim': 'none' },
    perch: [{ src: w('storybook-balloon2'), at: { left: '56%', width: '58px', bottom: '22px' }, move: 'float' }],
    around: [
      { src: w('storybook-cloud'), at: { left: '-40px', top: '300px', width: '300px' }, move: 'float' },
      { src: w('storybook-cloud'), at: { right: '-60px', bottom: '760px', width: '340px' }, move: 'float' },
    ],
    phone: {
      mockSprites: [{ src: w('storybook-balloon'), at: { bottom: '37%', left: '7%', width: '42px' }, move: 'float', behind: true }],
      perch: [{ src: w('storybook-balloon2'), at: { right: '10%', width: '25px', bottom: '10px' }, move: 'float' }],
      around: [{ src: w('storybook-balloon2'), at: { left: '9%', bottom: '120px', width: '54px' }, move: 'float' }],
    },
  },
  {
    id: 'kawaii',
    name: 'Kawaii Dream',
    short: 'Kawaii',
    featured: true,
    prompt: 'A kawaii Japanese spring, with cherry blossoms, a lucky cat, rice ball friends, and pastel clouds.',
    reply: 'Irasshaimase! I painted the sky at sunset, shook out the cherry blossoms, and the lucky cat is already waving you in.',
    scene: w('kawaii'),
    outside: w('kawaii-outside'),
    thumb: w('kawaii-small'),
    focus: '50% 70%',
    // (without pictures: waves, as on a cotton tea towel)
    backdrop: 'radial-gradient(circle at 100% 150%, #ffe9ec 24%, #ffd3dc 24% 28%, #ffe9ec 28% 36%, #ffd3dc 36% 40%, transparent 40%) 0 0 / 100px 50px, radial-gradient(circle at 0 150%, #ffe9ec 24%, #ffd3dc 24% 28%, #ffe9ec 28% 36%, #ffd3dc 36% 40%, transparent 40%) 0 0 / 100px 50px, radial-gradient(circle at 50% 100%, #ffd3dc 10%, #ffe9ec 10% 23%, #ffd3dc 23% 30%, #ffe9ec 30% 43%, #ffd3dc 43% 50%, #ffe9ec 50% 63%, #ffd3dc 63% 71%, transparent 71%) 0 0 / 100px 50px, radial-gradient(circle at 100% 50%, #ffd3dc 5%, #ffe9ec 5% 15%, #ffd3dc 15% 20%, #ffe9ec 20% 29%, #ffd3dc 29% 34%, #ffe9ec 34% 44%, #ffd3dc 44% 49%, transparent 49%) 0 0 / 100px 50px, radial-gradient(circle at 0 50%, #ffd3dc 5%, #ffe9ec 5% 15%, #ffd3dc 15% 20%, #ffe9ec 20% 29%, #ffd3dc 29% 34%, #ffe9ec 34% 44%, #ffd3dc 44% 49%, transparent 49%) 0 0 / 100px 50px, #ffe9ec',
    mock: { '--m-page': '#ffe9ec', '--m-bar': '#f7a3b5', '--m-bar-ink': '#5a3a48', '--m-card': '#fffaf5', '--m-ink': '#5a3a48', '--m-soft': '#85606f', '--m-edge': '#c08f9b', '--m-border': '2px', '--m-accent': '#ea5f56', '--m-on': '#fffaf5', '--m-chip': '#ffe1e6', '--m-round': '18px', '--m-pill': '999px', '--m-shadow': '0 6px 0 rgba(236,140,160,.55)', '--m-glow': 'rgba(234,95,86,.6)', '--m-font': ROUND, '--m-head': ROUND, '--m-a': '#ffd5de', '--m-b': '#f9b4c5', '--m-c': '#c3dfe4' },
    mockSprites: [
      { src: w('kawaii-lantern'), at: { top: '28px', right: '0.8%', width: '66px' }, move: 'sway' },
      { src: w('kawaii-onigiri'), at: { bottom: '3px', left: '3.2%', width: '88px' }, move: 'breathe' },
      { src: w('kawaii-neko'), at: { bottom: '2px', right: '2.6%', width: '84px' }, move: 'breathe' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '6%', width: '16px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '38%', width: '13px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '47%', width: '18px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '56%', width: '14px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '70%', width: '12px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '50px', left: '95%', width: '17px' }, move: 'fall' },
    ],
    page: { '--t-1': '#ea5f6a', '--t-2': '#f58fae', '--t-mid': '#d7a0dd', '--t-3': '#9fb7ea', '--t-glow': 'rgba(240,130,155,.55)', '--t-sky': '#f9d3de', '--t-ink': '#5a3a48', '--t-soft': '#7d5868', '--t-frame': '#fffaf5', '--t-edge': '#d3a1ad', '--t-accent': '#cf464e', '--t-round': '26px', '--t-trim': 'none' },
    perch: [
      { src: w('kawaii-peek'), at: { left: '53%', width: '100px' }, move: 'peek' },
      { src: w('kawaii-star'), at: { right: '4.5%', width: '50px', bottom: '2px' }, move: 'sway' },
    ],
    around: [
      { src: w('kawaii-branch'), at: { left: '-50px', bottom: '690px', width: '380px' }, move: 'sway' },
      { src: w('kawaii-branch'), at: { right: '-50px', bottom: '690px', width: '380px' }, move: 'sway', flip: true },
      { src: w('kawaii-onigiri'), at: { left: '4%', bottom: '8px', width: '150px' }, move: 'breathe' },
      { src: w('kawaii-dango'), at: { left: '15%', bottom: '10px', width: '78px' }, move: 'sway' },
      { src: w('kawaii-neko'), at: { right: '4%', bottom: '4px', width: '180px' }, move: 'breathe' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '1%', width: '20px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '33%', width: '16px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '65.5%', width: '18px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '98%', width: '20px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '50%', width: '15px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '18%', width: '14px' }, move: 'fall' },
      { src: w('kawaii-petal'), at: { top: '640px', left: '82%', width: '16px' }, move: 'fall' },
    ],
    phone: {
      mockSprites: [
        { src: w('kawaii-neko'), at: { bottom: '2px', right: '5%', width: '58px' }, move: 'breathe' },
        ...petals(18, { top: '-10px' }),
      ],
      perch: [{ src: w('kawaii-peek'), at: { right: '9%', width: '46px' }, move: 'peek' }],
      around: [...petals(10, { bottom: '250px' }), { src: w('kawaii-onigiri'), at: { left: '8%', bottom: '8px', width: '84px' }, move: 'breathe' }],
    },
  },
  {
    id: 'night',
    name: 'Enchanted Night',
    short: 'Night',
    featured: true,
    prompt: 'A moonlit enchanted forest with glowing flowers, waterfalls, and luminous butterflies.',
    reply: 'Shh… the forest is awake. I dimmed the lights to moonlit violet, and the flowers started to glow.',
    scene: w('night'),
    trim: w('night-flowers'),
    thumb: w('night-small'),
    focus: '50% 100%',
    backdrop: 'radial-gradient(46% 56% at 82% 4%, rgba(190,170,255,.5), transparent 70%), radial-gradient(50% 50% at 10% 100%, rgba(69,214,214,.35), transparent 70%), radial-gradient(50% 50% at 92% 100%, rgba(255,127,208,.3), transparent 70%), linear-gradient(#120d3a, #2b1d66 55%, #155063)',
    mock: { '--m-page': '#1a1448', '--m-bar': '#120d38', '--m-bar-ink': '#e9e2ff', '--m-card': '#221b5cee', '--m-ink': '#f1ecff', '--m-soft': '#b6adde', '--m-edge': '#7c6bff', '--m-border': '1px', '--m-accent': '#58e0d8', '--m-on': '#0f1238', '--m-chip': '#312877', '--m-round': '16px', '--m-pill': '999px', '--m-shadow': '0 0 22px rgba(124,107,255,.45)', '--m-glow': 'rgba(150,120,255,.95)', '--m-font': 'Figtree, sans-serif', '--m-head': SERIF, '--m-a': '#3a2f8f', '--m-b': '#1c6f8c', '--m-c': '#b16bff' },
    mockSprites: [
      { src: w('night-vine'), at: { top: '54px', right: '-26px', width: '104px' }, move: 'sway', flip: true },
      { src: w('night-butterfly'), at: { top: '90px', left: '46%', width: '84px' }, move: 'flutter', behind: true },
      { src: w('night-flowers'), at: { bottom: '0', right: '0', width: '140px' }, move: 'breathe' },
    ],
    page: { '--t-1': '#9a6bff', '--t-2': '#35cfd0', '--t-mid': '#4fbce8', '--t-3': '#6aa8ff', '--t-glow': 'rgba(150,120,255,.7)', '--t-sky': '#2b1d66', '--t-ink': '#f4efff', '--t-soft': '#c9c0ee', '--t-frame': 'rgba(24,18,66,.9)', '--t-edge': '#7c6bff', '--t-accent': '#58e0d8', '--t-round': '22px', '--t-trim': 'linear-gradient(90deg, transparent, #58e0d8 20%, #b592ff 50%, #ff9fe0 80%, transparent)' },
    perch: [
      { src: w('night-owl'), at: { left: '63%', width: '58px', bottom: '-3px' }, move: 'breathe' },
    ],
    around: [
      { src: w('night-vine2'), at: { left: '-110px', top: '172px', width: '190px' }, move: 'sway' },
      { src: w('night-vine2'), at: { right: '-110px', top: '172px', width: '190px' }, move: 'sway', flip: true },
      { src: w('night-firefly'), at: { left: '12%', bottom: '520px', width: '46px' }, move: 'float' },
      { src: w('night-firefly'), at: { left: '46%', bottom: '360px', width: '60px' }, move: 'float' },
      { src: w('night-firefly'), at: { right: '22%', bottom: '250px', width: '50px' }, move: 'float' },
      { src: w('night-flowers'), at: { left: '-40px', bottom: '-6px', width: '340px' }, move: 'breathe' },
      { src: w('night-flowers'), at: { right: '-40px', bottom: '-6px', width: '340px' }, move: 'breathe', flip: true },
    ],
    phone: {
      mockSprites: [{ src: w('night-butterfly'), at: { bottom: '42%', left: '15%', width: '44px' }, move: 'flutter', behind: true }],
      perch: [{ src: w('night-owl'), at: { right: '9%', width: '34px', bottom: '-2px' }, move: 'breathe' }],
      around: [{ src: w('night-firefly'), at: { right: '20%', bottom: '150px', width: '34px' }, move: 'float' }],
    },
  },
];
