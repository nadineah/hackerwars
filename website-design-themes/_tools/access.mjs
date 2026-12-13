// The readability layer for the accessible collections (Clear View, Easy Read), added on top of a site kit at level 1.
//   access(site, A)  A = { zoom, focus, halo, link, underline, calm, spacing: { letter, word, line } }
// Everything grows through `zoom` on the page, the way the browser's own zoom does: sites are built to reflow at larger
// sizes, so text, buttons and gaps all grow together and grids drop to fewer, bigger columns, instead of words
// outgrowing boxes that were sized for them.

/** Text links inside writing (descriptions, comments, chat, about panels): the only links that get underlined, so that
 * menus and cards keep their look while a link in a sentence is told apart by more than its colour. */
const PROSE_LINKS = {
  youtube: '#description a,ytd-text-inline-expander a,#content-text a,yt-attributed-string a,ytd-comment-view-model a',
  twitch: '.link-fragment,.chat-line__message a,.about-section a,[data-a-target="about-panel"] a,.channel-panels a',
  spotify: '[data-testid="description"] a,[data-encore-id="text"] a[href*="/artist/"],.Type__TypeElement-sc-goli3j-0 a',
  roblox: '.game-description a,.text.game-description a,.rbx-body .text-link,.profile-about a',
  pinterest: '[data-test-id="truncated-description"] a,[data-test-id="pin-closeup-description"] a,[data-test-id="comment"] a',
  calendar: '[role="dialog"] a,[data-tooltip-id] a',
};

/** Where running text lives, for roomier lines (titles and lists keep their own height so nothing gets cut off). */
const PROSE = {
  youtube: '#description,ytd-text-inline-expander,#content-text,yt-attributed-string,#description-text',
  twitch: '.chat-line__message,.about-section,.channel-panels-container,.text-fragment',
  spotify: '[data-testid="description"],[data-testid="track-lyrics"]',
  roblox: '.game-description,.text.game-description,.profile-about-content-text,.game-about-container p',
  pinterest: '[data-test-id="truncated-description"],[data-test-id="pin-closeup-description"],[data-test-id="comment"]',
  calendar: '[role="dialog"] [role="textbox"],[data-tooltip-id] .Jmftzc',
};

/** What grows. The whole page where the site's menus cope with that (Spotify); elsewhere only the app's own
 * container, since those sites hang their menus outside it and place them by script: with the whole page zoomed they
 * land beside their button or off the screen, while outside the zoomed part they land right (at their usual size). */
const ZOOM = { calendar: 'body>div:has(header#gb)', twitch: 'body>#root', roblox: 'body>#wrap', youtube: 'ytd-app>#content' };

// (calm: the page's own animations stop: spinners, pulsing badges, sliding banners. Fades are left alone: giving every
// element a near-instant fade instead would start one on every element at once whenever the theme is switched on.)
export function access(site, A) {
  const s = A.spacing;
  return `
${A.zoom && A.zoom !== 1 ? `${ZOOM[site] ?? 'html'}{zoom:${A.zoom}}` : ''}
:focus-visible{outline:3px solid ${A.focus}!important;outline-offset:2px!important;box-shadow:0 0 0 6px ${A.halo}!important;border-radius:6px}
${A.underline ? `${PROSE_LINKS[site]}{text-decoration:underline!important;text-decoration-thickness:1.5px!important;text-underline-offset:3px!important;color:${A.link}!important}` : ''}
${s ? `body{letter-spacing:${s.letter};word-spacing:${s.word}}
${PROSE[site]}{line-height:${s.line}!important}` : ''}
${A.calm ? `*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;animation-delay:0s!important;scroll-behavior:auto!important}` : ''}
`;
}
