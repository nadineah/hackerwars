/**
 * The page's side of the design engine (src/engine/pageCalls.ts): its groups, a draft shown before it is saved, the
 * checks, and getting ready for a screenshot. Everything here reads the page or shows checked design data; nothing a
 * model wrote is run.
 */
import type { DraftAnswer, MaskAnswer, PageCall } from '../engine/pageCalls';
import { validateEdits } from '../shared/edits';
import { buildScene, groupsAt } from './scene';
import { anchorsFor } from './anchors';
import { colourOf } from './tokens';
import { captureBaseline, noteBefore, runQuality, type Baseline } from './quality';
import { endDraft, keepDraft, setDraft } from './drafting';

interface PageState {
  /** The person is looking at the untouched site (the before/after switch). */
  original: boolean;
  contrastOn: boolean;
  /** Applies what is to be shown now; resolves when it is on the page. */
  synced: () => Promise<void>;
}

let baseline: Baseline | null = null;

/** This document, as loaded now: a reload or another page is another document (a session never follows it there). */
const DOC = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
/**
 * Where the page is: its path and query, and its fragment when that is a route ("#/inbox", "#!/video/3"): a
 * single-page site changes these without loading anew. A fragment that only names a place on the page does not count.
 */
export const pageAt = (): string => `${location.pathname.replace(/[/]+$/, '') || '/'}${location.search}${/^#[!/]/.test(location.hash) ? location.hash : ''}`;

/** After the page has drawn and its own repairs (readability, borders) have had their turn. */
const settled = (ms: number): Promise<void> =>
  new Promise((res) => {
    const cap = window.setTimeout(res, ms + 600);
    requestAnimationFrame(() => requestAnimationFrame(() => window.setTimeout(() => (window.clearTimeout(cap), res()), ms)));
  });

const MASK_ID = 'ww-privacy-mask';
/** What people typed is not in a screenshot: fields and editable text are drawn blank while it is taken. */
const MASK_CSS = 'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]),textarea,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}';

/**
 * Frames whose content cannot be looked into (another site's: an advert, an embedded player) are not drawn while a
 * screenshot is taken, so nothing in them is photographed. Every frame is covered by this unless it was looked
 * through (a same-site frame, marked SEEN), so a frame that arrives a moment later is not drawn either.
 */
const SEEN = 'data-ww-seen';
/** (the mark carries a token made for this one screenshot: a frame the page marked itself is not taken for looked-through) */
const frameCss = (token: string): string => `iframe:not([${SEEN}="${token}"]),frame:not([${SEEN}="${token}"]),embed,object{visibility:hidden!important}`;
const TYPED = 'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]),textarea';
const EDITABLE = '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';
const SENSITIVE = 'input[type="password"],input[autocomplete^="cc-"],input[autocomplete="one-time-code"],input[autocomplete="current-password"],input[autocomplete="new-password"]';
const FIELDS = 'input,textarea,[contenteditable]';

/**
 * Everywhere on the page a field can be: the document, every open shadow root in it, and the documents of frames from
 * this same site (each with its own shadow roots). Bounded, so a huge page cannot stall a screenshot; when a bound is
 * reached, `whole.complete` says so, and then no screenshot is taken (what was not looked at cannot be vouched for).
 */
function rootsOf(doc: Document, whole: { complete: boolean }, depth = 0, out: (Document | ShadowRoot)[] = []): (Document | ShadowRoot)[] {
  out.push(doc);
  let seen = 0;
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll('*')) {
      // (component-heavy sites have hundreds of shadow roots: Etsy's search page had over 700)
      if (++seen > 60_000 || out.length > 3000) return void (whole.complete = false);
      if (el.shadowRoot) {
        out.push(el.shadowRoot);
        walk(el.shadowRoot);
      }
    }
  };
  walk(doc);
  for (const root of out.filter((r) => r === doc || (r as ShadowRoot).ownerDocument === doc)) {
    for (const f of root.querySelectorAll('iframe,frame')) {
      let inner: Document | null = null;
      try {
        inner = (f as HTMLIFrameElement).contentDocument;
      } catch {
        inner = null;
      }
      if (!inner || inner === doc || out.includes(inner)) continue;
      // frames within frames within frames: deeper than is looked into
      if (depth >= 2) whole.complete = false;
      else rootsOf(inner, whole, depth + 1, out);
    }
  }
  return out;
}

/**
 * Is it drawn in the window now? A field kept ready in a form that is not showing (off to the side, see-through,
 * hidden) is not in a screenshot.
 */
const shownInWindow = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return false;
  const check = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility;
  // (where the browser cannot say, it counts as showing)
  return typeof check === 'function' ? check.call(el, { checkOpacity: true, checkVisibilityCSS: true }) : true;
};

/**
 * Is something showing that must never be photographed? A password, card or one-time-code field anywhere a field can
 * be looked for. (Content from another site in a frame cannot be looked into: it is not drawn at all while the
 * screenshot is taken, see FRAME_CSS.) A closed shadow root cannot be looked into by anyone: what a site hides in one is
 * not seen here (docs/engine/SECURITY.md).
 */
function privateShowing(roots: (Document | ShadowRoot)[]): string | null {
  for (const root of roots) for (const el of root.querySelectorAll(SENSITIVE)) if (shownInWindow(el)) return 'a password, card or code field is showing';
  return null;
}

/**
 * The mask now on the page. A stylesheet alone is not enough: a site's own rule can be stronger than ours (more
 * specific, and also marked important), so every field and every frame found is ALSO set on the element itself,
 * which no stylesheet of the page can overrule; the stylesheets stay for whatever arrives a moment later. Before a
 * screenshot is taken, and again after it (`stillMasked`), the page is looked at once more: only a picture taken
 * between two looks that both found everything blank is used.
 */
interface Masked {
  token: string;
  styles: HTMLStyleElement[];
  /** The places that were looked through and blanked. */
  roots: Set<Document | ShadowRoot>;
  /** Frames that were looked through (their own fields blanked inside), with the document each held: they stay drawn. */
  frames: Map<Element, Document>;
  /** Puts every element's own style back as it was. */
  undo: (() => void)[];
}
let masked: Masked | null = null;
/** The most elements set one by one (a page with more fields and words in editable text than this is not photographed). */
const MAX_FORCED = 4000;

function unmask(): void {
  const m = masked;
  masked = null;
  document.getElementById(MASK_ID)?.remove();
  if (!m) return;
  for (const st of m.styles) st.remove();
  for (const f of m.frames.keys()) f.removeAttribute(SEEN);
  for (const u of m.undo.reverse()) {
    try {
      u();
    } catch {
      /* an element that is gone needs nothing put back */
    }
  }
}

/** Sets declarations on the element itself, as important (stronger than any stylesheet), and remembers what was there. */
function force(el: Element, decls: Record<string, string>, undo: (() => void)[]): void {
  const style = (el as HTMLElement).style;
  if (!style) return;
  const had = el.hasAttribute('style');
  for (const [p, v] of Object.entries(decls)) {
    const was = style.getPropertyValue(p);
    const wasImportant = style.getPropertyPriority(p);
    style.setProperty(p, v, 'important');
    undo.push(() => {
      if (was) style.setProperty(p, was, wasImportant);
      else style.removeProperty(p);
      if (!had && !style.length) el.removeAttribute('style');
    });
  }
}
const BLANK = { color: 'transparent', '-webkit-text-fill-color': 'transparent', 'text-shadow': 'none', 'caret-color': 'transparent', transition: 'none', animation: 'none' };
const UNSEEN = { visibility: 'hidden', transition: 'none', animation: 'none' };
const GONE = { opacity: '0', transition: 'none', animation: 'none' };

const clear = (c: string): boolean => c === 'transparent' || /^rgba\([^)]*,\s*0\)$/.test(c.trim());
/** Is this element's text drawn blank now: set so on the element itself, and (where the browser says) really so? */
function blank(el: Element): boolean {
  const style = (el as HTMLElement).style;
  if (!style || style.getPropertyValue('-webkit-text-fill-color') !== 'transparent' || style.getPropertyPriority('-webkit-text-fill-color') !== 'important') return false;
  const shown = getComputedStyle(el).getPropertyValue('-webkit-text-fill-color');
  return !shown || clear(shown);
}
const invisible = (el: Element, prop: 'opacity' | 'visibility', want: string): boolean => {
  const style = (el as HTMLElement).style;
  if (!style || style.getPropertyValue(prop) !== want || style.getPropertyPriority(prop) !== 'important') return false;
  const shown = getComputedStyle(el).getPropertyValue(prop);
  return !shown || shown === want;
};

/** The elements inside editable text whose words are blanked one by one (null: too many, the whole part is not drawn). */
const wordsIn = (root: Element): Element[] | null => {
  const all = root.querySelectorAll('*');
  return all.length > 400 ? null : [...all];
};

/** Blanks everything typed and hides every frame that was not looked through. False: the page has too much to set. */
function mask(roots: (Document | ShadowRoot)[], token: string): boolean {
  const m: Masked = { token, styles: [], roots: new Set(roots), frames: new Map(), undo: [] };
  masked = m;
  let forced = 0;
  for (const root of roots) {
    // a frame whose document is among the places looked through stays drawn; every other frame is not (a mark the
    // page put there itself counts for nothing)
    for (const fr of root.querySelectorAll('iframe,frame,embed,object')) {
      fr.removeAttribute(SEEN);
      let inner: Document | null = null;
      try {
        inner = (fr as HTMLIFrameElement).contentDocument ?? null;
      } catch {
        inner = null;
      }
      if (inner && /^i?frame$/i.test(fr.tagName) && roots.includes(inner)) {
        fr.setAttribute(SEEN, token);
        m.frames.set(fr, inner);
      } else {
        force(fr, UNSEEN, m.undo);
        forced++;
      }
    }
    for (const el of root.querySelectorAll(TYPED)) {
      force(el, BLANK, m.undo);
      forced++;
    }
    for (const el of root.querySelectorAll(EDITABLE)) {
      const inside = wordsIn(el);
      if (!inside) force(el, GONE, m.undo);
      else for (const x of [el, ...inside]) force(x, BLANK, m.undo);
      forced += 1 + (inside?.length ?? 0);
    }
    if (forced > MAX_FORCED) return false;
    // (the document always; a shadow root or frame only when it has something to blank)
    if (root !== document && !root.querySelector(`${FIELDS},iframe,frame,embed,object`)) continue;
    const isDocument = root.nodeType === 9;
    const owner = isDocument ? (root as Document) : (root as ShadowRoot).ownerDocument;
    const style = owner.createElement('style');
    if (root === document) style.id = MASK_ID;
    style.textContent = MASK_CSS + frameCss(token);
    (isDocument ? (root as Document).documentElement : root).append(style);
    m.styles.push(style);
  }
  return true;
}

/**
 * Is the page, as it is NOW, still blanked by the mask with this token? Looked at afresh: the mask is still on; nothing
 * private has come to show; no new place with fields or frames has appeared; every field's text is blank; every frame
 * is either one that was looked through (and still holds the document it held) or not drawn. Null: yes; else why not.
 */
function stillMasked(token: string): string | null {
  const m = masked;
  if (!m || m.token !== token || m.styles.some((st) => !st.isConnected)) return 'the screenshot took too long';
  const whole = { complete: true };
  const roots = rootsOf(document, whole);
  if (!whole.complete) return 'the page is too large or too deeply nested to check for private fields';
  const priv = privateShowing(roots);
  if (priv) return priv;
  for (const root of roots) {
    const isNew = !m.roots.has(root);
    for (const fr of root.querySelectorAll('iframe,frame,embed,object')) {
      if (fr.getAttribute(SEEN) === token) {
        let inner: Document | null = null;
        try {
          inner = (fr as HTMLIFrameElement).contentDocument ?? null;
        } catch {
          inner = null;
        }
        // (a frame that went to another address, or one that only carries the mark, was not looked through)
        if (!inner || m.frames.get(fr) !== inner) return 'a frame changed while the screenshot was taken';
      } else if (!invisible(fr, 'visibility', 'hidden') && shownInWindow(fr)) return 'a frame appeared while the screenshot was taken';
    }
    for (const el of root.querySelectorAll(TYPED)) if (!blank(el) && shownInWindow(el)) return isNew ? 'a field appeared while the screenshot was taken' : 'what is typed in a field could not be hidden';
    for (const el of root.querySelectorAll(EDITABLE)) {
      if (invisible(el, 'opacity', '0') || !shownInWindow(el)) continue;
      const inside = wordsIn(el);
      if (!inside || ![el, ...inside].every(blank)) return 'what is typed could not be hidden';
    }
  }
  return null;
}

export async function answerEngine(call: PageCall, page: PageState): Promise<unknown> {
  // a session is bound to the document it began on: after a reload or a change of address, it is told so and gets nothing
  if (call?.bind && (call.bind.doc !== DOC || call.bind.at !== pageAt())) {
    endDraft();
    void page.synced();
    return { ok: false, gone: true, why: 'the page was reloaded or went to another address' } satisfies DraftAnswer;
  }
  switch (call?.call) {
    case 'ping':
      return { ok: true };
    case 'scene':
      return { ...buildScene({ max: call.max, near: call.near }), doc: DOC, at: pageAt() };
    case 'baseline':
      baseline = captureBaseline(Array.isArray(call.selectors) ? call.selectors.filter((s): s is string => typeof s === 'string') : []);
      return { ok: true };
    case 'draft': {
      if (page.original) return { ok: false, why: 'The page is showing the site as it is (the before/after switch): nothing can be previewed.' } satisfies DraftAnswer;
      const d = call.design;
      if (!d || typeof d !== 'object' || typeof d.id !== 'string' || typeof d.css !== 'string') return { ok: false, why: 'Not a design.' } satisfies DraftAnswer;
      // checked here as everything stored is, whatever checked it before
      const design = { ...d, edits: validateEdits(d.edits), ops: Array.isArray(d.ops) ? d.ops : [], enabled: true };
      noteBefore(baseline, (call.quality?.layout ?? []).map((l) => l.selector).filter((s): s is string => typeof s === 'string'));
      if (!setDraft(design, String(call.session), call.ttlMs, () => void page.synced())) return { ok: false, why: 'This page belongs to another site or another session.' } satisfies DraftAnswer;
      await page.synced();
      await settled(650);
      return { ok: true, scene: { ...buildScene({ max: call.max }), doc: DOC, at: pageAt() }, report: runQuality({ ...call.quality, contrastOn: page.contrastOn }, baseline) } satisfies DraftAnswer;
    }
    case 'keep':
      return { ok: keepDraft(String(call.session), call.ttlMs, () => void page.synced()) };
    case 'end': {
      const had = endDraft(String(call.session));
      if (had) await page.synced();
      return { ok: had };
    }
    case 'quality':
      return runQuality({ ...call.input, contrastOn: page.contrastOn }, baseline);
    case 'at':
      return groupsAt(call.region, Array.isArray(call.selectors) ? call.selectors.filter((s): s is string => typeof s === 'string') : []);
    case 'colours': {
      // a variable whose value on the page is a colour now is one of the site's colour variables, listed or not
      const styles = [getComputedStyle(document.documentElement), ...(document.body ? [getComputedStyle(document.body)] : [])];
      const names = (Array.isArray(call.names) ? call.names : []).filter((n): n is string => typeof n === 'string' && /^--[A-Za-z0-9_-]{1,60}$/.test(n)).slice(0, 80);
      // (a value the canvas cannot read, light-dark(…) or color-mix(…), is still a colour when the browser takes it as one)
      const isColour = (raw: string): boolean => !!raw.trim() && (colourOf(raw) !== null || (raw.length <= 200 && !/url\(/i.test(raw) && typeof CSS !== 'undefined' && CSS.supports('color', raw.trim())));
      return names.filter((n) => styles.some((cs) => isColour(cs.getPropertyValue(n))));
    }
    case 'anchors':
      return anchorsFor(Array.isArray(call.selectors) ? call.selectors.filter((s): s is string => typeof s === 'string') : []);
    case 'mask': {
      unmask();
      if (!call.on) return { sensitive: null } satisfies MaskAnswer;
      const whole = { complete: true };
      const roots = rootsOf(document, whole);
      const sensitive = whole.complete ? privateShowing(roots) : 'the page is too large or too deeply nested to check for private fields';
      if (sensitive) return { sensitive } satisfies MaskAnswer;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
      const done = mask(roots, token);
      // what was just set is looked at: a page on which it did not take is not photographed
      const why = done ? stillMasked(token) : 'the page has too many fields to hide what is typed';
      if (why) {
        unmask();
        return { sensitive: why } satisfies MaskAnswer;
      }
      // (it takes itself off: a screenshot that never comes must not leave fields blank; a screenshot that comes after
      // that is thrown away, see 'masked')
      window.setTimeout(() => {
        if (masked?.token === token) unmask();
      }, 8000);
      await settled(30);
      return { sensitive: null, token } satisfies MaskAnswer;
    }
    case 'masked':
      // after the screenshot: was everything still blank? (the picture is only used when it was)
      return { ok: typeof call.token === 'string' && stillMasked(call.token) === null };
    default:
      return { ok: false, why: 'Not a call.' };
  }
}
