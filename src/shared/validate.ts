import type { CssNode, ListItem } from 'css-tree';
import generate from 'css-tree/generator';
import parse from 'css-tree/parser';
import { ident as cssIdent } from 'css-tree/utils';
import walk from 'css-tree/walker';
import { isArtToken } from './art';
import type { DomOp, Position } from './types';

export const MAX_CSS = 80_000;
export const MAX_OPS = 60;

const POSITIONS: Position[] = ['beforebegin', 'afterbegin', 'beforeend', 'afterend'];

const ALLOWED_TAGS = new Set([
  'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'section', 'aside', 'header',
  'footer', 'hr', 'img', 'em', 'strong', 'small', 'ul', 'li', 'marquee',
]);

const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;
const FONT_URL = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//i;
const FONT_IMPORT_URL = /^https:\/\/fonts\.googleapis\.com\//i;

/**
 * URLs a design's CSS may load: embedded images and Google Fonts only. Arbitrary https hosts are
 * NOT allowed: a request to an attacker's server could carry data out (e.g. a rule that fires only
 * when a DOM attribute matches), and a prompt-injected model could be steered into writing one.
 */
export const isAllowedCssUrl = (u: string): boolean => {
  const t = u.trim();
  // A stored-illustration token is not an address: it never loads anything by itself, and only the extension
  // resolves it (to an image it saved earlier), inside the page.
  return DATA_IMAGE.test(t) || FONT_URL.test(t) || isArtToken(t);
};

/** Inserted <img> elements may only use embedded data (no network request). */
export const isAllowedImgSrc = (u: string): boolean => DATA_IMAGE.test(u.trim()) || isArtToken(u);

// ---------------------------------------------------------------------------------------------
// CSS sanitizer. Built on a real CSS parser rather than text filters: identifiers can be spelled
// with escapes (`u\72l(`, `image\2d set(`, `@\69mport`, even escaped backslashes), which defeated
// every regex approach. Here names are decoded exactly once, the way a browser does, and anything
// the parser cannot make sense of, or that is not on the allowlist, is deleted.
// ---------------------------------------------------------------------------------------------

/** Functions that can make a network request or run code. Compared after decoding + prefix removal. */
const BLOCKED_FUNCTIONS = new Set(['url', 'image-set', 'cross-fade', 'element', 'paint', 'image', 'src', 'image-rect', 'expression']);
const BLOCKED_PROPERTIES = new Set(['behavior', 'binding']); // IE `behavior`, Firefox `-moz-binding`
const ALLOWED_AT_RULES = new Set(['media', 'supports', 'keyframes', 'font-face', 'layer', 'container', 'property', 'import']);

/** Decodes escapes once (as the CSS spec does), lowercases, and drops a vendor prefix. */
const canon = (raw: string): string =>
  cssIdent
    .decode(raw)
    .toLowerCase()
    .replace(/^-(?:webkit|moz|o|ms)-/, '');

/** Does this declaration (property or value) contain anything not allowed? */
function declarationIsUnsafe(decl: CssNode & { type: 'Declaration' }): boolean {
  if (BLOCKED_PROPERTIES.has(canon(decl.property))) return true;
  let bad = false;
  walk(decl.value, (node: CssNode) => {
    switch (node.type) {
      case 'Raw': // the parser gave up: cannot be validated
        bad = true;
        break;
      case 'Url':
        if (!isAllowedCssUrl(node.value) || node.value.includes('\\')) bad = true;
        break;
      case 'Function': {
        const name = canon(node.name);
        if (BLOCKED_FUNCTIONS.has(name)) bad = true;
        // attr() with a type (e.g. `attr(data-x url)`) can produce URLs; only the plain form is allowed.
        if (name === 'attr' && node.children.size > 1) bad = true;
        break;
      }
    }
  });
  return bad;
}

function atruleIsUnsafe(node: CssNode & { type: 'Atrule' }): boolean {
  const name = canon(node.name);
  if (!ALLOWED_AT_RULES.has(name)) return true;
  if (node.prelude?.type === 'Raw') return true;
  if (name === 'import') {
    // Only a Google Fonts stylesheet may be imported.
    let found = false;
    let bad = false;
    if (node.prelude) {
      walk(node.prelude, (n: CssNode) => {
        if (n.type === 'Url' || n.type === 'String') {
          found = true;
          if (!FONT_IMPORT_URL.test(n.value.trim())) bad = true;
        } else if (n.type === 'Function' && !['url', 'supports', 'layer'].includes(canon(n.name))) {
          bad = true; // layer(name) and supports(...) conditions are fine on a fonts import
        }
      });
    }
    return !found || bad;
  }
  return false;
}

/**
 * A rule whose selector could not be read and has markup in it ("</style><script>…"): never a selector (outside a
 * quoted string, which is read), only something an answer left in between its rules.
 */
const markupRule = (node: CssNode): boolean => node.type === 'Rule' && node.prelude.type === 'Raw' && node.prelude.value.includes('<');

/** Removes every unsafe node from the tree. Returns how many were removed. */
function clean(ast: CssNode): number {
  const doomed: Array<() => void> = [];
  walk(ast, {
    enter(node: CssNode, item: unknown, list: unknown) {
      const drop = () => {
        if (list && item) (list as { remove(i: unknown): void }).remove(item);
      };
      if (node.type === 'Declaration' && declarationIsUnsafe(node)) {
        doomed.push(drop);
        return walk.skip;
      }
      if ((node.type === 'Atrule' && atruleIsUnsafe(node)) || markupRule(node)) {
        doomed.push(drop);
        return walk.skip;
      }
      // Unparseable chunks sitting between rules/declarations (a Raw selector inside a Rule is fine).
      if (node.type === 'Raw' && list && item) {
        doomed.push(drop);
        return walk.skip;
      }
    },
  });
  doomed.forEach((fn) => fn());
  return doomed.length;
}

/** True if the tree still contains anything the cleaner would remove (used to re-check our output). */
function hasViolation(ast: CssNode): boolean {
  let bad = false;
  walk(ast, (node: CssNode, item: unknown, list: unknown) => {
    if (node.type === 'Declaration' && declarationIsUnsafe(node)) bad = true;
    if (node.type === 'Atrule' && atruleIsUnsafe(node)) bad = true;
    if (markupRule(node)) bad = true;
    if (node.type === 'Raw' && list && item) bad = true;
  });
  return bad;
}

/**
 * A picture embedded in CSS, written in quotes. The CSS library writes url(data:…) bare, with every space, quote and
 * bracket of an SVG escaped by a backslash: a third longer, and whoever reads the CSS afterwards (the picture tokens,
 * the SVG editor, a person) has to undo it. Here each bare data: URL is unescaped and quoted with whichever quote it
 * does not contain (one that contains both, or a line break, is left as it is). Strings and comments are stepped over.
 */
export function quoteDataUrls(css: string): string {
  if (!/url\(\s*data:/i.test(css)) return css;
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2);
      const end = e < 0 ? n : e + 2;
      out += css.slice(i, end);
      i = end;
    } else if (c === '"' || c === "'") {
      let k = i + 1;
      while (k < n && css[k] !== c) k += css[k] === '\\' ? 2 : 1;
      out += css.slice(i, Math.min(k + 1, n));
      i = Math.min(k + 1, n);
    } else if ((c === 'u' || c === 'U') && /^url\(\s*data:/i.test(css.slice(i, i + 24))) {
      const start = css.indexOf('(', i) + 1;
      let k = start;
      while (k < n && css[k] !== ')') k += css[k] === '\\' ? 2 : 1;
      if (k >= n) {
        out += css.slice(i);
        break;
      }
      const raw = css.slice(start, k).trim();
      const plain = raw.replace(/\\([\s\S])/g, '$1');
      const quote = /[\n\r\f]/.test(plain) ? '' : !plain.includes('"') ? '"' : !plain.includes("'") ? "'" : '';
      out += quote ? `url(${quote}${plain}${quote})` : css.slice(i, k + 1);
      i = k + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function sanitize(input: string, context: 'stylesheet' | 'declarationList', exclusion = '', ancestorExclusion = ''): string {
  let css = String(input ?? '').slice(0, MAX_CSS).replace(/\0/g, '');
  // Keep model output from breaking out of the <style> element it is injected into.
  css = css.replace(/<\/?\s*style[^>]*>/gi, '').replace(/<!--|-->/g, '');
  try {
    const opts = { context, parseCustomProperty: true, positions: false, onParseError: () => undefined } as const;
    const ast = parse(css, opts);
    clean(ast);
    if (exclusion) {
      const guard = parse(exclusion, { context: 'selector' });
      if (guard.type !== 'Selector' || !guard.children.first) return '';
      const condition = guard.children.first;
      const enclosing = ancestorExclusion ? parse(ancestorExclusion, { context: 'selector' }) : null;
      const ancestorCondition = enclosing?.type === 'Selector' ? enclosing.children.first : null;
      walk(ast, {
        visit: 'Rule',
        enter(rule) {
          if (rule.prelude.type !== 'SelectorList' || /keyframes$/i.test(this.atrule?.name ?? '')) return;
          // These properties are applied to the whole painted subtree, even when its own CSS is excluded.
          const affectsSubtree = ancestorCondition && rule.block.children.some((node) => {
            if (node.type !== 'Declaration') return false;
            const name = canon(node.property);
            return /^(opacity|(?:-webkit-)?filter|backdrop-filter|mix-blend-mode|clip-path|pointer-events|visibility)$/.test(name) ||
              (/^(display|content-visibility)$/.test(name) && /^(none|hidden)$/i.test(generate(node.value)));
          });
          rule.prelude.children.forEach((selector) => {
            if (selector.type !== 'Selector') return;
            let before: ListItem<CssNode> | null = null;
            selector.children.forEach((part, item) => {
              if (part.type === 'Combinator') before = null;
              else if (!before && (part.type === 'PseudoElementSelector' ||
                (part.type === 'PseudoClassSelector' && /^(before|after|first-line|first-letter)$/i.test(part.name)))) before = item;
            });
            if (before) {
              selector.children.insertData(condition, before);
              if (affectsSubtree && ancestorCondition) selector.children.insertData(ancestorCondition, before);
            } else {
              selector.children.appendData(condition);
              if (affectsSubtree && ancestorCondition) selector.children.appendData(ancestorCondition);
            }
          });
        },
      });
    }
    const out = quoteDataUrls(generate(ast));
    // Belt and braces: our own output must parse back to a tree with nothing left to remove.
    if (hasViolation(parse(out, opts))) return '';
    return out;
  } catch {
    return '';
  }
}

/** Sanitizes a stylesheet (what models generate). Runs at generation time and again before applying. */
export function sanitizeCss(input: string, exclusion = '', ancestorExclusion = ''): string {
  return sanitize(input, 'stylesheet', exclusion, ancestorExclusion);
}

/** Sanitizes an inline style attribute value (`color:red;background:...`). */
export function sanitizeDeclarations(input: string): string {
  return sanitize(input, 'declarationList');
}

/**
 * A selector comes from an untrusted model and is later pasted into a <style> element, so it must be a
 * real selector list and nothing else. A text blacklist is not enough: `@import url(x) /*` contains none
 * of the characters that look dangerous, yet the unterminated comment swallows the rest of the stylesheet
 * and leaves a valid block-less @import. So: no structure characters or comment markers, AND it must parse
 * as a selector list with no unparseable (Raw) parts.
 */
export function isSafeSelector(sel: unknown, maxLength = 240): sel is string {
  if (typeof sel !== 'string' || sel.length === 0 || sel.length > maxLength) return false;
  if (/[{};<]|\/\*|\*\//.test(sel)) return false;
  let bad = false;
  try {
    const ast = parse(sel, { context: 'selectorList', parseCustomProperty: false, positions: false, onParseError: () => (bad = true) });
    if (bad || ast.type !== 'SelectorList') return false;
    walk(ast, (n: CssNode) => {
      if (n.type === 'Raw') bad = true;
    });
  } catch {
    return false;
  }
  return !bad;
}

const str = (v: unknown, max: number): string => String(v ?? '').slice(0, max);

/** Validates and normalizes untrusted ops. Invalid ops are dropped. */
export function sanitizeOps(raw: unknown): DomOp[] {
  if (!Array.isArray(raw)) return [];
  const out: DomOp[] = [];
  for (const item of raw.slice(0, MAX_OPS)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    switch (o.op) {
      case 'hide':
        if (isSafeSelector(o.selector)) out.push({ op: 'hide', selector: o.selector });
        break;
      case 'setText':
        if (isSafeSelector(o.selector))
          out.push({ op: 'setText', selector: o.selector, text: str(o.text, 500) });
        break;
      case 'addClass': {
        const cls = str(o.className, 80);
        if (isSafeSelector(o.selector) && /^[\w\- ]+$/.test(cls))
          out.push({ op: 'addClass', selector: o.selector, className: cls });
        break;
      }
      case 'move':
        if (
          isSafeSelector(o.selector) &&
          isSafeSelector(o.target) &&
          POSITIONS.includes(o.position as Position)
        )
          out.push({ op: 'move', selector: o.selector, target: o.target, position: o.position as Position });
        break;
      case 'insert': {
        const tag = str(o.tag, 20).toLowerCase();
        if (!isSafeSelector(o.target) || !POSITIONS.includes(o.position as Position)) break;
        if (!ALLOWED_TAGS.has(tag)) break;
        const cls = o.className === undefined ? undefined : str(o.className, 120);
        if (cls !== undefined && !/^[\w\- ]*$/.test(cls)) break;
        let src: string | undefined;
        if (tag === 'img') {
          if (typeof o.src !== 'string' || !isAllowedImgSrc(o.src)) break;
          src = o.src.slice(0, 20_000);
        }
        // a drawn picture shown inline: only a stored picture's token, only in a div (cleaned again when shown)
        let svg: string | undefined;
        if (o.svg !== undefined) {
          if (tag !== 'div' || typeof o.svg !== 'string' || !isArtToken(o.svg)) break;
          svg = o.svg.trim();
        }
        out.push({
          op: 'insert',
          target: o.target,
          position: o.position as Position,
          tag,
          text: o.text === undefined ? undefined : str(o.text, 500),
          className: cls,
          style: o.style === undefined ? undefined : sanitizeDeclarations(str(o.style, 1000)),
          src,
          ...(svg ? { svg } : {}),
        });
        break;
      }
    }
  }
  return out;
}
