/**
 * Checking a batch of operations (spec §7.3). A batch is data from a model or from the sandbox: nothing in it is
 * trusted. Each operation is checked against the request's capabilities, the page's groups, the session's pictures
 * and the limits; one that fails is left out and named (with a stable code), the rest are kept. A batch that is not a
 * batch at all is refused whole. What comes out is normalized: only known fields, clean values, real targets.
 */
import { cleanValue } from '../shared/edits';
import { ART_PREFIX, isArtToken } from '../shared/art';
import { classOf, mayStyle } from './scope';
import { checkLayout, type LayoutOp } from './layout';
import type { Asset, AttachOp, AssetEditOp, Batch, Capabilities, Limits, Look, Placement, Problem, SceneGroup, StyleOp, Theme } from './types';

export const PLACEMENTS: Placement[] = ['background', 'overlay', 'around', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'top', 'bottom', 'left', 'right', 'inline-before', 'inline-after'];
const LOOKS: Look[] = ['normal', 'hover', 'focus'];
const TARGET = /^(page|g\d{1,4})$/;
const ASSET = /^a\d{1,3}$/;
const DECOR = /^d\d{1,3}$/;
const LENGTH = /^-?\d{1,4}(\.\d{1,2})?(px|%|em|rem|vw|vh)$/;
const SIZE = /^\d{1,4}(\.\d{1,2})?(px|%|em|rem|vw|vh)$/;
const PROP = /^(?:--[A-Za-z0-9_-]{1,60}|-?[a-z][a-z-]{0,40})$/;
const COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\)|[a-z]{3,20})$/i;

export interface CheckContext {
  caps: Capabilities;
  limits: Limits;
  /** The groups of the scene the batch names, by id. */
  groups: ReadonlyMap<string, SceneGroup>;
  assets: ReadonlyMap<string, Asset>;
  /** Decorations the draft has now, by id, and how many targets it styles. */
  decorations: ReadonlySet<string>;
  /** The newest scene revision. */
  revision: number;
  /** Selectors the draft hides, has moved, and has layout work on now (for show, reset and the limits). */
  hidden?: ReadonlySet<string>;
  moved?: ReadonlySet<string>;
  laidOut?: ReadonlySet<string>;
  /** The site's own colour variables the scene lists: the only ones of the site's a style may set (absent: not known here). */
  variables?: ReadonlySet<string>;
}

export interface Checked {
  batch: Required<Pick<Batch, 'styles' | 'attach' | 'detach' | 'assetEdits'>> & Pick<Batch, 'css' | 'replaceCss' | 'theme'> & { layout: LayoutOp[] };
  problems: Problem[];
  /** Nothing usable was left. */
  empty: boolean;
}

/**
 * What a group is called by itself: its kind, its tag, the last part of its selector (not the parts around it, which
 * name its surroundings) and its label. This is what a permission given for a named thing is matched against.
 */
export const groupName = (g: SceneGroup): string => `${g.kind} ${g.tag} ${g.selector.split(/[ >+~]+/).pop() ?? ''} ${g.label ?? ''}`;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** "color: #111; background: url(a1) center" as {property: value}; a value of "null" takes the property off. Split only outside brackets and quotes. */
export function declarations(text: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  let depth = 0;
  let quote = '';
  let start = 0;
  const body = text.trim().replace(/^\{|\}$/g, '');
  const take = (piece: string) => {
    const colon = piece.indexOf(':');
    const prop = piece.slice(0, colon).trim();
    const value = piece.slice(colon + 1).trim();
    if (colon > 0 && prop && value) out[prop] = value === 'null' ? null : value;
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === quote && body[i - 1] !== '\\') quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && !depth) {
      take(body.slice(start, i));
      start = i + 1;
    }
  }
  take(body.slice(start));
  return out;
}
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** url(a3) in a value names one of the session's pictures: it becomes that picture's stored token. */
export function withAssetTokens(value: string, assets: ReadonlyMap<string, Asset>): string | null {
  let unknown = false;
  const out = value.replace(/url\(\s*["']?(a\d{1,3})["']?\s*\)/gi, (_m, id: string) => {
    const a = assets.get(id);
    if (!a) unknown = true;
    return a ? `url("${a.token}")` : 'none';
  });
  // a stored-picture token written out by hand must be one of this session's
  for (const m of out.matchAll(new RegExp(`${ART_PREFIX}[a-f0-9]+`, 'g'))) if (!isArtToken(m[0]) || ![...assets.values()].some((a) => a.token === m[0])) unknown = true;
  return unknown ? null : out;
}

function cleanTheme(raw: unknown): Theme | undefined {
  if (!isObject(raw)) return undefined;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F<>]/g, ' ').trim().slice(0, max) : '');
  const palette: Record<string, string> = {};
  for (const [k, v] of Object.entries(isObject(raw.palette) ? raw.palette : {}).slice(0, 16)) if (/^[a-zA-Z][\w-]{0,24}$/.test(k) && typeof v === 'string' && COLOUR.test(v.trim())) palette[k] = v.trim();
  const motifs = list(raw.motifs).map((m) => text(m, 40)).filter(Boolean).slice(0, 8);
  const seed = Number.isFinite(raw.seed) ? Math.abs(Math.floor(raw.seed as number)) % 1_000_000 : undefined;
  const concept = text(raw.concept, 240);
  return { ...(concept ? { concept } : {}), ...(Object.keys(palette).length ? { palette } : {}), ...(motifs.length ? { motifs } : {}), ...(seed !== undefined ? { seed } : {}) };
}

/** Checks a batch. Never throws. */
export function checkBatch(raw: unknown, ctx: CheckContext): Checked {
  const problems: Problem[] = [];
  const out: Checked['batch'] = { styles: [], attach: [], detach: [], assetEdits: [], layout: [] };
  const no = (code: Problem['code'], at: string, why: string) => void (problems.length < 20 && problems.push({ code, at, why: why.slice(0, 160) }));
  if (!isObject(raw)) return { batch: out, problems: [{ code: 'bad_shape', at: 'batch', why: 'A batch is an object: {styles, attach, detach, assetEdits, layout, css, theme}.' }], empty: true };
  let size = 0;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    return { batch: out, problems: [{ code: 'bad_shape', at: 'batch', why: 'The batch is not plain data.' }], empty: true };
  }
  if (size > 400_000) return { batch: out, problems: [{ code: 'too_large', at: 'batch', why: 'The batch is too large: send fewer operations.' }], empty: true };
  const known = new Set(['baseRevision', 'styles', 'attach', 'detach', 'assetEdits', 'layout', 'hide', 'css', 'replaceCss', 'theme']);
  for (const k of Object.keys(raw)) if (!known.has(k)) no('bad_shape', k, 'Not a field of a batch (it was left out).');
  // made for an older scene: its group names may mean other things now, so targets must still exist (checked below)
  const stale = typeof raw.baseRevision === 'number' && raw.baseRevision !== ctx.revision;

  const target = (v: unknown, at: string): string | null => {
    if (typeof v !== 'string' || !TARGET.test(v)) return no('bad_shape', at, 'A target is a group (g3) or "page".'), null;
    if (v !== 'page' && !ctx.groups.has(v)) return no(stale ? 'stale_revision' : 'unknown_target', at, `There is no group ${v} on the page now${stale ? ' (the page changed: read the scene again)' : ''}.`), null;
    return v;
  };

  // ---- styles
  const styles = list(raw.styles);
  if (styles.length > ctx.limits.maxStyleOps) no('limit', 'styles', `At most ${ctx.limits.maxStyleOps} style operations in a batch: the rest were left out.`);
  styles.slice(0, ctx.limits.maxStyleOps).forEach((s, i) => {
    const at = `styles[${i}]`;
    // (css as declarations in one string, "color: #111; background: #fff", is read as the same thing)
    if (isObject(s) && typeof s.css === 'string') s = { ...s, css: declarations(s.css) };
    if (!isObject(s) || !isObject(s.css)) return no('bad_shape', at, 'A style is {target, look?, css: "property: value; …"}.');
    if (!Object.keys(s.css).length) return no('bad_shape', at, 'This style has no declarations: give css as "property: value; property: value".');
    const t = target(s.target, at);
    if (!t) return;
    const look: Look = LOOKS.find((l) => l === s.look) ?? 'normal';
    const group = t === 'page' ? undefined : ctx.groups.get(t);
    const css: Record<string, string | null> = {};
    for (const [p0, v] of Object.entries(s.css).slice(0, 40)) {
      // backgroundColor and background-color are the same property
      // (some models put the name in quotes of its own inside the JSON string: "\"--color-link\"")
      const given = p0.replace(/^["'`\s]+|["'`\s]+$/g, '');
      // (a custom property's name keeps its case: it is the site's own variable)
      const prop = given.startsWith('--') ? given : (/[A-Z]/.test(given) ? given.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`) : given).toLowerCase();
      if (!PROP.test(prop)) {
        no('bad_shape', `${at}.${p0.slice(0, 30)}`, 'Not a property name.');
        continue;
      }
      if (v === null) {
        css[prop] = null;
        continue;
      }
      if (typeof v !== 'string' && typeof v !== 'number') {
        no('bad_shape', `${at}.${prop}`, 'A value is a string.');
        continue;
      }
      const withTokens = withAssetTokens(String(v), ctx.assets);
      if (withTokens === null) {
        no('unknown_asset', `${at}.${prop}`, 'It names a picture that is not one of this session\'s (a1, a2, …).');
        continue;
      }
      const clean = cleanValue(prop, withTokens);
      if (clean === null) {
        no('unsafe_css', `${at}.${prop}`, 'That value is not allowed (only embedded pictures and Google Fonts load; no scripts or other addresses).');
        continue;
      }
      // (text filled with a gradient is drawn see-through on purpose: allowed only together with the clip that shows it)
      const clipped = /^(color|-webkit-text-fill-color)$/.test(prop) && Object.entries(s.css).some(([k, x]) => /^(-webkit-)?background-?clip$/i.test(k.replace(/^Webkit/, '-webkit-')) && String(x).trim() === 'text') && Object.entries(s.css).some(([k, x]) => /^background(-?image)?$/i.test(k) && /gradient\(/.test(String(x)));
      if (prop.startsWith('--') && !/^--ww-popup-/.test(prop) && !mayStyle(prop, clean, ctx.variables)) {
        no('not_allowed', `${at}.${prop}`, ctx.variables && !ctx.variables.has(prop) ? 'Only the site\'s colour variables the scene lists can be set (and the pop-up colours --ww-popup-bg, -text, -border): what any other variable feeds is not known.' : 'A variable of the site\'s is set to a colour and nothing else (a hex, rgb(), hsl(), a colour name or a gradient; no var() or calc()).');
        continue;
      }
      if (!mayStyle(prop, clean, ctx.variables) && !clipped) {
        const kind = classOf(prop, clean, ctx.variables);
        no('not_allowed', `${at}.${prop}`, kind === 'never' ? 'That property changes what clicks reach, what is drawn or how the page stacks: it is never set by a design.' : `A style sets looks only. Moving, sizing, reflowing and hiding are done with the layout tools (layout: [{do, target, …}]: ${kind === 'hide' ? 'hide' : 'resize, arrange, item, space, pin, shift, clip, wrap, move, reorder'})${ctx.caps.layout || ctx.caps.hide ? '' : ', which this request did not ask for'}: that property was left out.`);
        continue;
      }
      // photos and video keep their own colours unless the person asked (filters and tints on media are left out)
      if (group?.kind === 'media' && /^(filter|mix-blend-mode|opacity|background(-color|-image)?)$/.test(prop) && !ctx.caps.layout && !ctx.caps.hide) {
        no('not_allowed', `${at}.${prop}`, 'Photos and video keep their own look: style what is around them.');
        continue;
      }
      css[prop] = clean;
    }
    if (Object.keys(css).length) out.styles.push({ target: t, look, css } satisfies StyleOp);
  });

  // ---- pictures put on the page
  const attach = list(raw.attach);
  if (attach.length > ctx.limits.maxAttachments) no('limit', 'attach', `At most ${ctx.limits.maxAttachments} decorations: the rest were left out.`);
  const seenIds = new Set<string>();
  attach.slice(0, ctx.limits.maxAttachments).forEach((a, i) => {
    const at = `attach[${i}]`;
    if (!isObject(a)) return no('bad_shape', at, 'An attachment is {asset, target, placement, size?, dx?, dy?, opacity?}.');
    const placement = PLACEMENTS.find((p) => p === a.placement);
    if (!placement) return no('bad_shape', at, `placement is one of: ${PLACEMENTS.join(', ')}.`);
    const inline = placement.startsWith('inline');
    if (inline ? !ctx.caps.addElements : !ctx.caps.decorate) return no('not_allowed', at, inline ? 'This request may not add elements that take room: use a placement that takes none.' : 'This request is about colours and type only: no pictures were asked for.');
    if (typeof a.asset !== 'string' || !ASSET.test(a.asset) || !ctx.assets.has(a.asset)) return no('unknown_asset', at, 'asset is one of this session\'s pictures (a1, a2, …).');
    const t = target(a.target, at);
    if (!t) return;
    const group = t === 'page' ? undefined : ctx.groups.get(t);
    if (group?.kind === 'media') return no('not_allowed', at, 'Not on photos or video: decorate what is around them.');
    if (inline && (t === 'page' || (group?.count ?? 0) !== 1)) return no('not_allowed', at, 'An inline picture goes next to ONE element: choose a group with one member.');
    if (!inline && placement !== 'background' && t !== 'page' && !(group?.free?.length)) return no('not_allowed', at, 'That part cannot carry an ornament (a field, an image, or both its slots are taken): use its container, or a background.');
    if (t === 'page' && (placement === 'overlay' || placement === 'around')) return no('not_allowed', at, 'On the page itself: a background, a corner (top-left …) or an edge (top …), all drawn behind the content. An overlay or a frame goes on a part of it.');
    const id = typeof a.id === 'string' && DECOR.test(a.id) && !seenIds.has(a.id) ? a.id : undefined;
    if (typeof a.id === 'string' && !id) no('duplicate', `${at}.id`, 'A decoration id is d1, d2, … and is used once per batch: one was given by the engine instead.');
    if (id) seenIds.add(id);
    const size = typeof a.size === 'string' && (SIZE.test(a.size.trim()) || (placement === 'background' && /^(cover|contain|auto)$/.test(a.size.trim()))) ? a.size.trim() : undefined;
    if (a.size !== undefined && !size) no('bad_shape', `${at}.size`, 'size is a length or percentage ("120px", "40%"); for a background also cover or contain. The usual size was used.');
    const len = (v: unknown, name: string): string | undefined => {
      if (v === undefined) return undefined;
      if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 2000) return `${Math.round(v)}px`;
      if (typeof v === 'string' && LENGTH.test(v.trim())) return v.trim();
      no('bad_shape', `${at}.${name}`, 'An offset is a length ("-12px", "5%"): it was left at none.');
      return undefined;
    };
    const opacity = typeof a.opacity === 'number' && a.opacity >= 0.05 && a.opacity <= 1 ? Math.round(a.opacity * 100) / 100 : undefined;
    out.attach.push({ ...(id ? { id } : {}), asset: a.asset, target: t, placement, ...(size ? { size } : {}), ...(len(a.dx, 'dx') ? { dx: len(a.dx, 'dx') } : {}), ...(len(a.dy, 'dy') ? { dy: len(a.dy, 'dy') } : {}), ...(opacity !== undefined ? { opacity } : {}), ...(a.repeat === true && placement === 'background' ? { repeat: true } : {}), ...(a.fixed === true && t === 'page' && !inline ? { fixed: true } : {}) } satisfies AttachOp);
  });

  // ---- decorations taken off
  for (const [i, d] of list(raw.detach).slice(0, 100).entries()) {
    if (typeof d === 'string' && DECOR.test(d) && ctx.decorations.has(d)) out.detach.push(d);
    else no('unknown_target', `detach[${i}]`, 'There is no decoration with that id.');
  }

  // ---- pictures changed in place
  list(raw.assetEdits).slice(0, 20).forEach((e, i) => {
    const at = `assetEdits[${i}]`;
    if (!isObject(e) || typeof e.asset !== 'string' || !Array.isArray(e.edits) || !e.edits.length) return no('bad_shape', at, 'An asset edit is {asset: "a2", edits: [{do: "recolor", …}, …]}.');
    const a = ctx.assets.get(e.asset);
    if (!a) return no('unknown_asset', at, 'There is no picture with that id.');
    if (a.kind !== 'drawn') return no('not_allowed', at, 'A painted picture cannot be changed part by part.');
    if (JSON.stringify(e.edits).length > ctx.limits.maxSvgChars) return no('too_large', at, 'Those edits are too large.');
    out.assetEdits.push({ asset: e.asset, edits: e.edits.slice(0, 60) } satisfies AssetEditOp);
  });

  // ---- the layout tools (layout.ts): moving, sizing, reordering, hiding, regrouping
  const laid = checkLayout(raw.layout, raw.hide, { caps: ctx.caps, limits: ctx.limits, groups: ctx.groups, nameOf: groupName, hidden: ctx.hidden ?? new Set(), moved: ctx.moved ?? new Set(), laidOut: ctx.laidOut ?? new Set() });
  out.layout = laid.ops;
  // (their reasons say what to do instead: kept whole)
  for (const p of laid.problems) if (problems.length < 24) problems.push(p);

  // ---- the stylesheet of its own (checked for what it holds in cssPolicy.ts)
  if (raw.css !== undefined) {
    if (!ctx.caps.customCss) no('not_allowed', 'css', 'No custom CSS in this request. Use "styles": site variables on "page" ({"target":"page","css":"--name: #…"}), a part\'s colours on its group.');
    else if (typeof raw.css !== 'string') no('bad_shape', 'css', 'css is a string.');
    else if (raw.css.length > ctx.limits.maxCssChars) no('too_large', 'css', `At most ${ctx.limits.maxCssChars} characters of custom CSS.`);
    else {
      const withTokens = withAssetTokens(raw.css, ctx.assets);
      if (withTokens === null) no('unknown_asset', 'css', 'It names a picture that is not one of this session\'s.');
      else {
        out.css = withTokens;
        if (raw.replaceCss === true) out.replaceCss = true;
      }
    }
  }
  const theme = cleanTheme(raw.theme);
  if (theme && Object.keys(theme).length) out.theme = theme;

  const empty = !out.styles.length && !out.attach.length && !out.detach.length && !out.assetEdits.length && !out.layout.length && out.css === undefined && !out.theme;
  return { batch: out, problems, empty };
}

/** Problems as the model reads them: one short line each. */
/** One line per reason: operations refused for the same reason are named together (twelve copies of a sentence cost tokens and say nothing more). */
export const problemLines = (problems: Problem[]): string => {
  const by = new Map<string, string[]>();
  for (const p of problems) by.set(`${p.code}\n${p.why}`, [...(by.get(`${p.code}\n${p.why}`) ?? []), p.at]);
  return [...by].map(([k, at]) => `${k.split('\n')[0]} ${at.join(', ')}: ${k.slice(k.indexOf('\n') + 1)}`).join('\n');
};
