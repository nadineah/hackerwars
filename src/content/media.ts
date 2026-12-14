/** Protect media itself, common player libraries and custom players recognised by their markup. */
const PLAYER_MARK = 'data-ww-player-controls';
export const MEDIA_BOUNDARY = [
  'video', 'audio', 'video-js', 'media-controller', 'mux-player', 'wistia-player',
  '.html5-video-player', '.video-js', '.vjs-control-bar', '.plyr', '.jwplayer', '.shaka-video-container',
  '.mejs__container', '.bitmovinplayer-container', '.dplayer', '.xgplayer',
  'iframe[allow*="autoplay"]', 'iframe[title*="video player" i]', `[${PLAYER_MARK}]`,
].join(',');
const MEDIA = 'video,audio';
const BUTTON = 'button,[role="button"]';
const TRACK = 'input[type="range"],[role="slider"]';
const SIGNAL = `${BUTTON},${TRACK}`;
const PLAYER_NAME = /(?:^|[-_\s])(?:(?:audio|video|media)[-_ ]?)?player(?:$|[-_\s])/i;

/** Find an anonymous player only around a media element and its nearby playback controls. */
export function recogniseMediaPlayers(added?: readonly Element[]): void {
  const media = new Set<Element>();
  if (!added) {
    for (const el of document.querySelectorAll(MEDIA)) media.add(el);
  } else {
    for (const root of added) {
      if (!root.isConnected) continue;
      if (root.matches(MEDIA)) media.add(root);
      for (const el of root.querySelectorAll(MEDIA)) media.add(el);
      if (!root.matches(SIGNAL) && !root.querySelector(TRACK)) continue;
      for (let n = root.parentElement, depth = 0; n && n !== document.body && depth < 3; n = n.parentElement, depth++) {
        const el = n.querySelector(MEDIA);
        if (el) {
          media.add(el);
          break;
        }
      }
    }
  }
  let checked = 0;
  for (const el of media) {
    if (++checked > 32) break;
    if (el.parentElement?.closest(MEDIA_BOUNDARY)) continue;
    for (let root = el.parentElement, depth = 0; root && depth < 4; root = root.parentElement, depth++) {
      if (root.matches('body,html,main,article,section[role="main"]')) break;
      if (root.querySelectorAll(MEDIA).length !== 1) break;
      const named = PLAYER_NAME.test(`${root.id} ${root.getAttribute('class') ?? ''}`);
      if ((named && root.querySelector(BUTTON)) || (root.querySelector(TRACK) && root.querySelectorAll(BUTTON).length >= 2)) {
        root.setAttribute(PLAYER_MARK, '');
        break;
      }
    }
  }
}

/**
 * Players are found here, in script, and marked once, so a design's CSS keeps clear of them with a plain attribute
 * test instead of matching MEDIA_BOUNDARY (19 selectors) against every element and its ancestors, and searching every
 * element's subtree with :has(), each time the page changes (which made every themed page restyle several times slower).
 * PLAYER_ATTR: a player (or the outermost of nested ones); HOLDS_ATTR: every element that contains one.
 */
export const PLAYER_ATTR = 'data-ww-player';
export const HOLDS_ATTR = 'data-ww-holds-player';
/** On every rule: nothing a design sets reaches a player or anything inside it. */
export const PLAYER_EXCLUSION = `:where(:not([${PLAYER_ATTR}],[${PLAYER_ATTR}] *))`;
/** On rules that could hide or block a player from outside it (opacity, display:none and the like). */
export const HOLDS_PLAYER_EXCLUSION = `:where(:not([${HOLDS_ATTR}]))`;

/** The attributes MEDIA_BOUNDARY reads: a change to one can make or unmake a player (the page observer watches them). */
export const PLAYER_DEFINING_ATTRIBUTES = ['class', 'allow', 'title', PLAYER_MARK];

const outermostPlayers = (): Set<Element> => {
  const players = new Set<Element>();
  for (const el of document.querySelectorAll(MEDIA_BOUNDARY)) if (!el.parentElement?.closest(MEDIA_BOUNDARY)) players.add(el);
  return players;
};

/**
 * Brings the marks in line with the page: every outermost player has PLAYER_ATTR and every element containing one has
 * HOLDS_ATTR, and marks left by players that were removed, moved or stopped being players are taken off. Run
 * recogniseMediaPlayers first for anonymous players. Cheap enough to run from the page observer, which does so only
 * when playersMayHaveChanged; it runs before the next paint.
 */
export function markMediaPlayers(): void {
  const players = outermostPlayers();
  const holds = new Set<Element>();
  for (const player of players) for (let n = player.parentElement; n && !holds.has(n); n = n.parentElement) holds.add(n);
  for (const el of document.querySelectorAll(`[${PLAYER_ATTR}]`)) if (!players.has(el)) el.removeAttribute(PLAYER_ATTR);
  for (const el of document.querySelectorAll(`[${HOLDS_ATTR}]`)) if (!holds.has(el)) el.removeAttribute(HOLDS_ATTR);
  for (const el of players) if (!el.hasAttribute(PLAYER_ATTR)) el.setAttribute(PLAYER_ATTR, '');
  for (const el of holds) if (!el.hasAttribute(HOLDS_ATTR)) el.setAttribute(HOLDS_ATTR, '');
}

const isMarked = (n: Node): boolean => n instanceof Element && (n.hasAttribute(PLAYER_ATTR) || n.hasAttribute(HOLDS_ATTR));

/** Whether these page changes can have added, removed, moved, made or unmade a player (then markMediaPlayers). */
export function playersMayHaveChanged(records: readonly MutationRecord[]): boolean {
  for (const r of records) {
    if (r.type === 'attributes') {
      const t = r.target;
      if (t instanceof Element && PLAYER_DEFINING_ATTRIBUTES.includes(r.attributeName ?? '') && t.matches(MEDIA_BOUNDARY) !== t.hasAttribute(PLAYER_ATTR) && !t.parentElement?.closest(MEDIA_BOUNDARY)) return true;
      continue;
    }
    for (const n of r.removedNodes) if (isMarked(n)) return true;
    for (const n of r.addedNodes) if (n instanceof Element && (isMarked(n) || n.matches(MEDIA_BOUNDARY) || !!n.querySelector(MEDIA_BOUNDARY))) return true;
  }
  return false;
}

export function mediaExclusion(boundary: string): string {
  return boundary ? PLAYER_EXCLUSION : '';
}

let repairBoundary = '';

/** The visible design decides where the browser's automatic colour repairs can run. */
export function setMediaRepairBoundary(boundary: string): void {
  repairBoundary = boundary;
}

export const mediaRepairExclusion = (): string => mediaExclusion(repairBoundary);
export const isProtectedMedia = (el: Element): boolean => !!repairBoundary && !!el.closest(repairBoundary);
