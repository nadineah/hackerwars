import type { Theme } from './themes';

/**
 * The cards on the pretend website: well-known kinds of website, wearing the theme. Where there is a real screenshot of one
 * made with Web Whimsy (site/public/showcase/<theme>/<site>.webp; `plain` for the website as it usually is) it is shown,
 * under the website's own name. Until there is, a small drawing of that kind of website is, and is not called more than that.
 */
declare const __SHOWCASE__: string[];

interface Site {
  id: string;
  name: string;
  kind: string;
  about: string;
  draw: string;
}
const r = (x: number, y: number, w: number, h: number, c: string, round = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" class="${c}"/>`;
const dot = (x: number, y: number, size: number, c: string) => `<circle cx="${x}" cy="${y}" r="${size}" class="${c}"/>`;
/** Where the theme's own picture shows (mock.ts), a different part of it in each. */
const CROPS = ['xMidYMax', 'xMinYMid', 'xMaxYMax', 'xMaxYMid', 'xMinYMax', 'xMidYMid'];
const pic = (x: number, y: number, w: number, h: number, round: number, i: number) => `<svg x="${x}" y="${y}" width="${w}" height="${h}"><image class="v-pic${round > 6 ? ' v-round' : ''}" width="${w}" height="${h}" preserveAspectRatio="${CROPS[i % 6]} slice"/></svg>`;
const row = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
const bar = r(0, 0, 320, 20, 'v-bar', 0) + r(8, 6, 34, 8, 'v-on') + r(112, 5, 96, 10, 'v-field', 5) + dot(306, 10, 5, 'v-accent');
const svg = (body: string) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;

const videos = row(6, (i) => {
  const x = 62 + (i % 3) * 86;
  const y = 28 + Math.floor(i / 3) * 76;
  return r(x, y, 78, 46, i % 2 ? 'v-a' : 'v-b', 6) + pic(x, y, 78, 46, 6, i) + `<path d="M${x + 34} ${y + 15}l13 8l-13 8z" class="v-play"/>` + dot(x + 6, y + 56, 5, 'v-accent') + r(x + 15, y + 51, 52, 4, 'v-ink') + r(x + 15, y + 59, 32, 3, 'v-soft');
});
const chatter = row(7, (i) => dot(248, 34 + i * 18, 4, ['v-a', 'v-b', 'v-c'][i % 3]) + r(256, 30 + i * 18, 30 + ((i * 17) % 26), 4, 'v-ink') + r(256, 37 + i * 18, 20 + ((i * 11) % 24), 3, 'v-soft'));
const pins = row(6, (i) => {
  const x = 8 + i * 51.5;
  const h = [62, 88, 50, 76, 58, 92][i];
  return r(x, 28, 45, h, ['v-a', 'v-b', 'v-c'][i % 3], 8) + (i % 2 ? pic(x, 28, 45, h, 8, i) : '') + r(x + 4, 32 + h, 28, 3, 'v-soft') + r(x, 42 + h, 45, 150 - h, ['v-c', 'v-a', 'v-b'][i % 3], 8) + (i % 2 ? '' : pic(x, 42 + h, 45, 150 - h, 8, i + 1));
});
const channels = row(7, (i) => r(34, 30 + i * 16, 52, 11, i === 1 ? 'v-chip' : 'v-none', 4) + r(40, 33 + i * 16, 30 + ((i * 7) % 12), 4, 'v-soft'));
const messages = row(5, (i) => dot(108, 22 + i * 28, 8, ['v-a', 'v-c', 'v-b'][i % 3]) + r(122, 15 + i * 28, 34, 4, 'v-accent') + r(122, 23 + i * 28, 90 + ((i * 37) % 90), 4, 'v-ink') + r(122, 30 + i * 28, 60 + ((i * 23) % 70), 3, 'v-soft'));

export const SITES: Site[] = [
  { id: 'youtube', name: 'YouTube', kind: 'Video site', about: 'Videos', draw: svg(bar + row(6, (i) => r(8, 30 + i * 16, 8, 8, 'v-accent', 4) + r(20, 32 + i * 16, 28, 4, 'v-soft')) + videos) },
  { id: 'twitch', name: 'Twitch', kind: 'Livestream', about: 'Live', draw: svg(bar + r(0, 20, 22, 160, 'v-panel', 0) + row(6, (i) => dot(11, 34 + i * 20, 6, i % 2 ? 'v-a' : 'v-c')) + r(30, 28, 200, 108, 'v-b', 8) + pic(30, 28, 200, 108, 8, 5) + dot(130, 82, 18, 'v-chip') + '<path d="M124 72l16 10l-16 10z" class="v-accent"/>' + r(36, 34, 26, 10, 'v-accent', 4) + dot(42, 152, 9, 'v-c') + r(56, 146, 92, 5, 'v-ink') + r(56, 155, 56, 4, 'v-soft') + r(190, 145, 40, 14, 'v-accent', 7) + r(238, 20, 82, 160, 'v-panel', 0) + chatter + r(244, 160, 70, 12, 'v-field', 6)) },
  { id: 'pinterest', name: 'Pinterest', kind: 'Inspiration board', about: 'Ideas', draw: svg(bar + pins) },
  { id: 'discord', name: 'Discord', kind: 'Group chat', about: 'Friends', draw: svg(r(0, 0, 26, 180, 'v-bar', 0) + row(6, (i) => dot(13, 18 + i * 24, 8, ['v-accent', 'v-a', 'v-b', 'v-c'][i % 4])) + r(26, 0, 68, 180, 'v-panel', 0) + r(34, 10, 44, 6, 'v-ink') + channels + messages + r(102, 160, 210, 13, 'v-field', 7)) },
];

/** On a phone, where there is only room for a hint of a website. */
export const SIMPLE = [
  svg(bar + r(14, 34, 292, 100, 'v-b', 10) + pic(14, 34, 292, 100, 8, 5) + r(14, 146, 150, 8, 'v-ink', 4) + r(14, 162, 96, 6, 'v-soft', 3)),
  svg(bar + row(3, (i) => r(14 + i * 100, 34, 92, 134, ['v-a', 'v-b', 'v-c'][i], 10) + (i % 2 ? pic(14 + i * 100, 34, 92, 134, 8, 5) : ''))),
];

/**
 * What each card really shows, per look: the collection's own themes on their own websites (a look's themes are made for
 * different sites, so the cards differ between looks). site/public/showcase/<look>/<card>.webp, made from the themes'
 * screenshots by website-design-themes/_tools/showcase.mjs (which keeps the same list). `plain`: the websites as they
 * usually are (the themes' before pictures). The drawings above show only until a picture has loaded, or where there is none.
 */
export const CARDS: Record<string, { site: string; level?: string; note?: string }[]> = {
  // (`note`: a word on each, under its picture: what a look could do for it)
  plain: [
    { site: 'YouTube', note: "Black and white, and I don't just mean the pandas" },
    { site: 'Twitch', note: 'Functional, but not fun' },
    { site: 'Roblox', note: 'A world of imagination on a plain white page' },
    { site: 'Spotify', note: 'Sleek, dark, and the same as everyone else’s' },
  ],
  panda: [{ site: 'Google Calendar', level: 'Subtle' }, { site: 'YouTube', level: 'Bold' }, { site: 'Twitch', level: 'Bold' }, { site: 'YouTube', level: 'Ultra' }],
  night: [{ site: 'YouTube', level: 'Subtle' }, { site: 'Twitch', level: 'Themed' }, { site: 'Roblox', level: 'Bold' }, { site: 'Spotify', level: 'Ultra' }],
  kawaii: [{ site: 'YouTube', level: 'Bold' }, { site: 'Twitch', level: 'Themed' }, { site: 'Pinterest', level: 'Ultra' }, { site: 'Roblox', level: 'Subtle' }],
  storybook: [{ site: 'Google Calendar', level: 'Themed' }, { site: 'Twitch', level: 'Ultra' }, { site: 'Roblox', level: 'Bold' }, { site: 'Spotify', level: 'Subtle' }],
};

/** The word under a card's picture: only the websites as they usually are have one. */
export const note = (theme: Theme | null, card: number): string => (theme ? '' : (CARDS.plain[card]?.note ?? ''));

export const shot = (theme: Theme | null, card: number): string => {
  const file = `${theme?.id ?? 'plain'}/${card}.webp`;
  return __SHOWCASE__.includes(file) ? `/showcase/${file}` : '';
};
/** A website is only called by its name when it is really it that is shown (with the theme's intensity). */
export const labels = (theme: Theme | null, card: number): [string, string] => {
  const real = shot(theme, card) ? CARDS[theme?.id ?? 'plain']?.[card] : undefined;
  const site = SITES[card];
  return [real ? real.site : site.kind, theme ? (real?.level ? `${theme.name} · ${real.level}` : theme.name) : site.about];
};
