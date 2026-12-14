// Painted collections, built the same way on every site (learned from Sunday in Bloom, 2026-12-13): pictures sit in the
// page's own flow (beside a title, on a little shelf above the results) or in space that is really empty (the logo's
// side of a top bar, the foot of a channel list, the corner of a banner), never pinned to a corner of the window over
// whatever happens to be there. What moves is drawn and laid over a painting as one of its background layers
// (steam rising, a flame flickering) or is a slow layer behind everything (snow, leaves, sparkles).
// Subtle: one still picture, no motion. Themed: a few, with gentle motion. Bold: a painted scene behind the page.
// Ultra: the scene plus a slow layer drifting behind.
//
//   paintedCollection({ slug, name, tags, set, day, dusk, font?, serif?, pics, themes })
//   pics: { name: [file, widthPx] }            (files in paint/out/<set>/)
//   spotify bar: [lamp, pet?], barW? (box width), flameAt? [x, y], barRim? (a soft light edge for dark paintings)
//   day / dusk: { page, ink, accent, link }   (dusk: Spotify, and any theme with dark: true)
//   themes: [{ site, intensity, title, description, url, compatNotes, ...per-level choices below }]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { svgDoc } from './art.mjs';
import { hexa } from './color.mjs';
import { recolorPalette, tokens } from './palette.mjs';
import { roblox } from './kits/roblox.mjs';
import { spotify } from './kits/spotify.mjs';
import { sideNavFade, twitch } from './kits/twitch.mjs';
import { youtube } from './kits/youtube.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LEVEL = { subtle: 1, themed: 2, bold: 3, ultra: 4 };

/** Three soft wisps of steam, fading toward the top. */
export const steam = () => svgDoc(40, 60, `<g fill="none" stroke="url(#f)" stroke-linecap="round"><path d="M12 58C6 48 18 42 12 32S8 16 13 6" stroke-width="3.2"/><path d="M21 58C16 47 27 40 21 29S17 14 22 2" stroke-width="3.8"/><path d="M30 58C25 49 35 43 30 34S26 20 31 10" stroke-width="3"/></g>`, `<linearGradient id="f" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".55" stop-color="#fff8ee" stop-opacity=".55"/><stop offset="1" stop-color="#fff8ee" stop-opacity="0"/></linearGradient>`);
/** A small flame, warm at its heart, and its halo. */
export const flame = () => svgDoc(20, 30, `<path d="M10 1C14 9 18 13 18 19A8 8 0 0 1 2 19C2 13 6 9 10 1Z" fill="url(#o)"/><path d="M10 11C12 15 14 17 14 20A4 4 0 0 1 6 20C6 17 8 15 10 11Z" fill="#fff6d8"/>`, `<radialGradient id="o" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#ffd98a"/><stop offset=".7" stop-color="#f6a55a"/><stop offset="1" stop-color="#e9815a" stop-opacity=".9"/></radialGradient>`);
export const halo = () => svgDoc(60, 60, `<circle cx="30" cy="30" r="30" fill="url(#h)"/>`, `<radialGradient id="h"><stop offset="0" stop-color="#ffd98a" stop-opacity=".5"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>`);
/** A tile of small soft dots (snow, sparkles, fireflies). */
export const dots = (color, seed = 0, glow = false) => {
  const at = seed ? [[80, 90], [330, 60], [520, 210], [190, 300], [440, 390], [600, 120]] : [[150, 40], [400, 150], [60, 250], [300, 330], [560, 380], [660, 260]];
  return svgDoc(700, 440, at.map(([x, y], i) => (glow ? `<circle cx="${x}" cy="${y}" r="${7 + (i % 3)}" fill="url(#g)"/>` : '') + `<circle cx="${x}" cy="${y}" r="${glow ? 1.8 : 2.2 + (i % 3) * 0.8}" fill="${color}" opacity="${glow ? 1 : 0.85}"/>`).join(''), glow ? `<radialGradient id="g"><stop offset="0" stop-color="${color}" stop-opacity=".8"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>` : '');
};
/** A tile of a few leaf or petal shapes, far apart. */
export const leaves = (colors) => {
  const p = (x, y, r, c) => `<path transform="translate(${x} ${y}) rotate(${r})" d="M0 0C6-7 16-6 18 0C16 6 6 7 0 0Z" fill="${c}" opacity=".85"/>`;
  return svgDoc(640, 720, [[70, 80, 20], [420, 220, -35], [250, 470, 60], [560, 610, -10], [130, 660, 120]].map(([x, y, r], i) => p(x, y, r, colors[i % colors.length])).join(''));
};

const KEYFRAMES = `
@keyframes ww-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.012,1.04)}}
@keyframes ww-sway{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(2.5deg)}}
@keyframes ww-rise{from{background-position:var(--ww-steam-x,center) 16px,center bottom}to{background-position:var(--ww-steam-x,center) -24px,center bottom}}
@keyframes ww-drift{from{transform:translate3d(0,-720px,0)}to{transform:translate3d(-80px,0,0)}}
@keyframes ww-bglayer{from{background-position:0 0,center bottom}to{background-position:-700px 440px,center bottom}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

export function paintedCollection(c) {
  const dir = path.join(here, 'paint/out', c.set);
  const pictures = {};
  for (const [name, [file, width]] of Object.entries(c.pics)) {
    pictures[name] = file.startsWith('scene')
      ? (sharp) => sharp(fs.readFileSync(path.join(dir, `${file}.png`))).resize({ width: 1920 }).png().toBuffer()
      : (sharp) => sharp(fs.readFileSync(path.join(dir, `${file}.png`))).trim({ threshold: 1 }).resize({ width, withoutEnlargement: true }).png().toBuffer();
  }
  const FONT = c.font ?? `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif`;
  const SERIF = c.serif ?? `"Iowan Old Style","Palatino Linotype","Book Antiqua",Palatino,Georgia,serif`;
  const dayPal = recolorPalette(c.day, false);
  const duskPal = recolorPalette(c.dusk, true);
  const base = (col, dark) => ({ ...tokens(col, dark), font: FONT, titleFont: SERIF, titleWeight: 600, r: { card: 18, chip: 16, btn: 16, thumb: 14, menu: 16 } });
  const T = { ...base(c.day, false), chipOn: c.day.accent, header: { palette: dayPal, bg: `linear-gradient(${hexa(c.day.page, 1)},${c.day.page})`, ink: c.day.ink, edge: c.day.edge ?? hexa(c.day.accent, 0.35), search: '#ffffff', searchInk: c.day.ink, searchLine: hexa(c.day.ink, 0.18), searchBtn: hexa(c.day.accent, 0.14), searchBtnHover: hexa(c.day.accent, 0.22), logoFilter: 'none' } };
  const D = { ...base(c.dusk, true), paperAlpha: 0.6, mainGlow: `linear-gradient(${hexa(c.dusk.accent, 0.14)},transparent)` };

  const themes = c.themes.map((t) => {
    const level = LEVEL[t.intensity];
    const dark = t.site === 'spotify' || t.dark;
    return {
      ...t,
      palette: dark ? duskPal : undefined,
      tags: t.tags,
      css: (x) => {
        const tok = dark ? D : T;
        const scene = (fill) => `${t.layer ? `${x.svg(t.layer.name, t.layer.svg)} 0 0/700px 440px repeat,` : ''}${x.pic(t.scene)} center bottom/cover no-repeat fixed ${fill}`;
        const out = [];
        const steamLayer = (over) => `${x.svg('steam', steam())} var(--ww-steam-x,center) 16px/16px 22px no-repeat,${x.pic(over)} center bottom/auto 40px no-repeat`;
        if (t.site === 'youtube') {
          out.push(youtube(x, { ...tok, paperAlpha: 0.9 }, level, level >= 3 ? { scene: scene(c.day.page) } : {}));
          if (t.logo) out.push(`#masthead-container::before{content:"";position:absolute;left:186px;top:4px;width:96px;height:48px;background:${x.pic(t.logo)} left center/contain no-repeat;${level >= 2 ? 'transform-origin:0 50%;animation:ww-sway 8s ease-in-out infinite;' : ''}pointer-events:none;z-index:1}\n@media (max-width:1100px){#masthead-container::before{display:none}}`);
          if (level >= 2 && t.chip) out.push(`.ytChipShapeActive,.ytChipShapeActive:hover{background:${x.pic(t.chip)} center/112% 120% no-repeat!important;border-color:transparent!important;color:${c.day.ink}!important}`);
          if (level >= 2 && t.shelf) {
            const layers = t.shelf.map(([pic, left, h]) => `${x.pic(pic)} ${left}px bottom/auto ${h}px no-repeat`);
            const s = t.shelfSteam; // [x, picIndex]: steam rising over one of them
            const HOSTS = [':is(ytd-search,ytd-browse)[role="main"] ytd-section-list-renderer:not(ytd-section-list-renderer ytd-section-list-renderer)', 'ytd-browse[role="main"] ytd-rich-grid-renderer'];
            const SHELF = HOSTS.join(',');
            const on = (pseudo) => HOSTS.map((sel) => `${sel}::${pseudo}`).join(',');
            // the shelf is still (repainting a wide strip of paintings every frame is costly); the steam is its own small
            // element that rises and fades by transform and opacity, which the graphics card does
            out.push(`${on('before')}{content:"";display:block;flex:none;width:100%;box-sizing:border-box;height:84px;min-height:84px;margin:4px 0 6px;background:${layers.join(',')};border-bottom:2px dashed ${hexa(c.day.accent, 0.3)};pointer-events:none}`);
            if (s) out.push(`${SHELF}{position:relative}\n${on('after')}{content:"";position:absolute;left:${s}px;top:34px;width:16px;height:22px;background:${x.svg('steam', steam())} center/contain no-repeat;animation:ww-shelf 3.4s linear infinite;pointer-events:none}\n@keyframes ww-shelf{0%{transform:translate3d(0,0,0);opacity:0}15%{opacity:.95}75%{opacity:.7}100%{transform:translate3d(0,-34px,0);opacity:0}}`);
          }
          if (level >= 4 && t.drift) out.push(`ytd-app::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg(t.drift.name, t.drift.svg)} 0 0/640px 720px repeat;animation:ww-drift 46s linear infinite;z-index:-1}`);
        }
        if (t.site === 'twitch') {
          out.push(twitch(x, { ...tok, sideBg: t.sideBg ?? tok.paper }, Math.min(level, 3), level >= 3 ? { scene: scene(c.day.page) } : {}));
          out.push(`.directory-header-new__info h1{font-family:${SERIF}!important;font-style:italic}`);
          if (level === 1) out.push(`.top-nav a.navigation-link,.top-nav a.navigation-link p,.top-nav [data-a-target="browse-link"] p{color:${c.day.accent}!important}
.top-nav .navigation-link__active-indicator{background:${c.day.accent}!important}`);
          if (level === 1 && t.titlePic) out.push(`.directory-header-new__info h1::after{content:"";display:inline-block;width:1.1em;height:1.1em;margin-left:.3em;vertical-align:-.12em;background:${x.pic(t.titlePic)} center/contain no-repeat;pointer-events:none}`);
          if (level >= 2) {
            if (t.brush) out.push(`.directory-header-new__info h1{display:inline-block;background:${x.pic(t.brush)} center/100% 100% no-repeat;padding:2px 30px 6px 22px!important;margin-left:-12px}`);
            if (t.cup) out.push(`.directory-header-new__info h1::after{content:"";display:inline-block;width:40px;height:46px;margin-left:12px;vertical-align:-6px;background:${steamLayer(t.cup)};animation:ww-rise 3.4s steps(14) infinite;pointer-events:none}`);
            if (t.side) out.push(`.side-nav::after{content:"";position:absolute;left:50%;bottom:4px;width:96px;height:112px;margin-left:-48px;background:${x.pic(t.side)} center bottom/contain no-repeat;transform-origin:50% 100%;filter:drop-shadow(0 3px 4px rgba(60,40,30,.18));animation:ww-breathe 4.8s ease-in-out infinite;pointer-events:none;z-index:3}\n.side-nav--collapsed::after{width:44px;height:52px;margin-left:-22px}\n.side-nav .side-bar-contents{padding-bottom:120px}\n${sideNavFade(t.sideBg ?? tok.paper)}`);
            if (t.banner) out.push(`.directory-header-new__banner-cover{position:relative;overflow:hidden}\n.directory-header-new__banner-cover::after{content:"";position:absolute;right:${t.bannerAt === 'bottom' ? '16px' : '0'};${t.bannerAt === 'bottom' ? 'bottom:0' : 'top:0'};width:170px;height:${t.bannerAt === 'bottom' ? 130 : 96}px;background:${x.pic(t.banner)} ${t.bannerAt === 'bottom' ? 'right bottom' : 'left top'}/contain no-repeat;${t.bannerFlip !== false ? 'scale:-1 1;' : ''}transform-origin:50% ${t.bannerAt === 'bottom' ? '100%' : '0'};animation:ww-sway 9s ease-in-out infinite;pointer-events:none}`);
          }
          if (level >= 4 && t.drift) out.push(`body::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg(t.drift.name, t.drift.svg)} 0 0/640px 720px repeat;animation:ww-drift 46s linear infinite;z-index:0;pointer-events:none}\n#root{position:relative;z-index:1}`);
        }
        if (t.site === 'roblox') {
          out.push(roblox(x, tok, Math.min(level, 3), level >= 3 ? { scene: scene(c.day.page) } : {}));
          out.push(`.rbx-body h1,.rbx-body h2,.rbx-body .container-header h2{font-family:${SERIF}!important;font-style:italic;letter-spacing:.005em}`);
          if (t.titlePic) out.push(`.rbx-body h1:first-of-type::after{content:"";display:inline-block;width:1.1em;height:1.3em;margin-left:.3em;vertical-align:-.2em;background:${x.pic(t.titlePic)} center bottom/contain no-repeat;pointer-events:none}`);
          if (level >= 2 && t.shelf) {
            const layers = t.shelf.map(([pic, left, h]) => `${x.pic(pic)} ${left}px bottom/auto ${h}px no-repeat`);
            out.push(`.rbx-body h1:first-of-type::before{content:"";display:block;height:80px;margin:0 0 6px;background:${layers.join(',')};border-bottom:2px dashed ${hexa(c.day.accent, 0.3)};pointer-events:none}`);
          }
          if (level >= 4 && t.drift) out.push(`.rbx-body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg(t.drift.name, t.drift.svg)} 0 0/640px 720px repeat;animation:ww-drift 46s linear infinite;z-index:0;pointer-events:none}\n.rbx-body #wrap{position:relative;z-index:1}`);
        }
        if (t.site === 'spotify') {
          out.push(spotify(x, D, Math.min(level, 3), level >= 3 ? { scene: scene(c.dusk.page) } : {}));
          if (level >= 3 && t.layer) out.push(`[data-testid="root"]{animation:ww-bglayer 90s linear infinite}`);
          // the top bar's empty middle, on wide windows: one still picture at Subtle, a little scene with a flame above it
          if (t.bar) {
            const [lamp, pet] = t.bar;
            out.push(`#global-nav-bar{position:relative}\n#global-nav-bar::after{content:"";position:absolute;left:640px;top:50%;width:${t.barW ?? (pet ? 130 : 60)}px;height:60px;margin-top:-31px;background:${level >= 2 && t.flameAt ? `${x.svg('flame', flame())} ${t.flameAt[0]}px ${t.flameAt[1]}px/12px 18px no-repeat,${x.svg('halo', halo())} ${t.flameAt[0] - 19}px ${t.flameAt[1] - 15}px/50px 50px no-repeat,` : ''}${x.pic(lamp)} 4px bottom/auto 44px no-repeat${pet ? `,${x.pic(pet)} 56px bottom/auto 54px no-repeat` : ''};${level >= 2 && t.flameAt ? 'animation:ww-flicker-bar 1.8s ease-in-out infinite;' : ''}${t.barRim ? `filter:drop-shadow(0 0 1.5px ${hexa(c.dusk.ink, 0.55)}) drop-shadow(0 0 5px ${hexa(c.dusk.ink, 0.18)});` : ''}pointer-events:none;z-index:2}\n@media (max-width:1380px){#global-nav-bar::after{display:none}}`);
            if (level >= 2 && t.flameAt) {
              const rest = `auto 44px${pet ? ',auto 54px' : ''}`;
              out.push(`@keyframes ww-flicker-bar{0%,100%{background-size:12px 18px,50px 50px,${rest}}35%{background-size:11px 20px,54px 54px,${rest}}70%{background-size:13px 17px,48px 48px,${rest}}}`);
            }
          }
        }
        if (level >= 2) out.push(KEYFRAMES);
        return out.join('\n');
      },
    };
  });
  return { slug: c.slug, name: c.name, tags: c.tags, palette: dayPal, pictures, themes };
}
