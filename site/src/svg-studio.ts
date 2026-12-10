import { cleanSvg } from '../../src/shared/svgPicture';
import { curve, handlesOf, moveHandles, parsePath, pointOf, removePoint, shapeToPath, splitSegment, straighten, toggleClosed, writePath, type Handle, type Seg } from '../../src/shared/pathData';

/**
 * The SVG studio (admin dashboard, for Remake; later the extension's advanced picture editor): a drawing as live shapes
 * to select, move, recolour, put in front or behind, duplicate and delete, and paths to edit point by point (move,
 * add and take away points, curve or straighten a segment, close or open a part). Zoom with the wheel; drag the
 * background to look around. Ctrl+Z / Ctrl+Y undo and redo. What comes out is cleaned like any drawing.
 */
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = 'path,rect,circle,ellipse,line,polyline,polygon,text,use,g';
const OVERLAY = 'data-studio';

export interface Studio {
  /** The drawing as it is now (cleaned); null when nothing is open. */
  svg(): string | null;
  /** Opens a drawing (one change: it can be undone). */
  load(svg: string, asChange?: boolean): boolean;
  /** Called after every change. */
  onChange?: () => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (label: string, title: string, on: () => void): HTMLButtonElement => {
  const b = el('button', 'btn secondary small', label);
  b.type = 'button';
  b.title = title;
  b.addEventListener('click', on);
  return b;
};
const hex = (v: string | null): string | null => {
  if (!v) return null;
  const t = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return null;
};

/**
 * A drawing's own CSS, made to reach only inside the drawing while it is shown here: every rule is put under the stage
 * (`scope`), and what could reach the page (imports, fonts, pages) goes. A drawing sent to us could otherwise restyle
 * the dashboard around it. What is written out is the drawing's CSS as it was (asWritten).
 */
export function scopeCss(css: string, scope: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    // the matching close, minding blocks inside it
    let depth = 1;
    let j = open + 1;
    for (; j < css.length && depth; j++) depth += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0;
    const body = css.slice(open + 1, j - 1);
    i = j;
    if (/^@(media|supports|container)\b/i.test(head)) out += `${head}{${scopeCss(body, scope)}}`;
    // (animations are not shown here: their names would be the whole page's)
    else if (head.startsWith('@') || /<\//.test(head)) continue;
    else {
      const sels = head.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
        const rest = s.replace(/^(:root|html|body|svg)(?![\w-])/i, '');
        return rest === s ? `${scope} svg ${s}` : `${scope} svg${rest}`;
      });
      if (sels.length) out += `${sels.join(',')}{${body}}`;
    }
  }
  return out;
}

export function svgStudio(host: HTMLElement): Studio {
  host.classList.add('studio');
  const bar = el('div', 'studio-bar');
  const stage = el('div', 'studio-stage');
  const side = el('div', 'studio-side');
  const inspector = el('div', 'studio-inspect');
  const layers = el('ol', 'studio-layers');
  const source = el('details', 'studio-source');
  const code = el('textarea');
  code.spellcheck = false;
  code.setAttribute('aria-label', 'The drawing, as SVG');
  source.append(el('summary', '', 'SVG source'), code, button('Use this source', 'Open the drawing as written here', () => load(code.value, true)));
  side.append(inspector, el('h3', '', 'Parts'), layers, source);
  host.replaceChildren(bar, el('div', 'studio-body'));
  host.lastElementChild!.append(stage, side);

  // the stage is where a drawing's CSS may reach, and nothing in it can draw outside it (.studio-stage: contain)
  stage.id = `studio-${Math.random().toString(36).slice(2, 10)}`;
  const scope = `#${stage.id}`;
  /** The drawing's own CSS kept to the stage; its own style on the whole drawing set aside (it could place it over the page). */
  function keepInside(svg: SVGSVGElement): void {
    for (const s of svg.querySelectorAll('style')) {
      s.setAttribute('data-studio-css', s.textContent ?? '');
      s.textContent = scopeCss(s.textContent ?? '', scope);
    }
    for (const a of ['style', 'class']) {
      const v = svg.getAttribute(a);
      if (v === null) continue;
      svg.setAttribute(`data-studio-${a}`, v);
      svg.removeAttribute(a);
    }
  }
  /** The same, as the drawing had it. */
  function asWritten(svg: SVGSVGElement): void {
    for (const s of svg.querySelectorAll('style[data-studio-css]')) {
      s.textContent = s.getAttribute('data-studio-css');
      s.removeAttribute('data-studio-css');
    }
    for (const a of ['style', 'class']) {
      const v = svg.getAttribute(`data-studio-${a}`);
      if (v === null) continue;
      svg.setAttribute(a, v);
      svg.removeAttribute(`data-studio-${a}`);
    }
  }
  let root: SVGSVGElement | null = null;
  /** The drawing's own frame, and what the stage shows of it now. */
  let frame = { x: 0, y: 0, w: 100, h: 100 };
  let view = { ...frame };
  let selected: SVGGraphicsElement | null = null;
  let mode: 'select' | 'points' = 'select';
  let picked = new Set<number>();
  const past: string[] = [];
  const future: string[] = [];
  const studio: Studio = { svg: () => out(), load: (s, asChange) => load(s, asChange) };

  // ---- the drawing in and out

  function load(text: string, asChange = false): boolean {
    const clean = cleanSvg(text);
    if (!clean) return false;
    if (asChange && root) remember();
    show(clean.svg);
    if (!asChange) past.length = future.length = 0;
    changed();
    return true;
  }
  function show(text: string, keepView = false): void {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const next = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
    const vb = next.viewBox?.baseVal;
    const w = Number.parseFloat(next.getAttribute('width') ?? '') || 100;
    const h = Number.parseFloat(next.getAttribute('height') ?? '') || 100;
    frame = vb && vb.width ? { x: vb.x, y: vb.y, w: vb.width, h: vb.height } : { x: 0, y: 0, w, h };
    if (!keepView) view = { ...frame };
    next.removeAttribute('width');
    next.removeAttribute('height');
    next.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    keepInside(next);
    const path = selected && root ? pathTo(selected) : null;
    stage.replaceChildren(next);
    root = next;
    setView();
    selected = path ? (at(path) as SVGGraphicsElement | null) : null;
    picked = new Set();
  }
  /** The drawing as it is (cleaned), in its own frame, without anything of the studio's. */
  function out(): string | null {
    if (!root) return null;
    const copy = root.cloneNode(true) as SVGSVGElement;
    copy.querySelectorAll(`[${OVERLAY}]`).forEach((e) => e.remove());
    asWritten(copy);
    copy.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
    copy.removeAttribute('preserveAspectRatio');
    copy.setAttribute('width', String(Math.round(frame.w)));
    copy.setAttribute('height', String(Math.round(frame.h)));
    return cleanSvg(new XMLSerializer().serializeToString(copy))?.svg ?? null;
  }
  /** Where an element is in the drawing (child numbers from the top), to find it again after the drawing is redrawn. */
  const pathTo = (e: Element): number[] => {
    const out: number[] = [];
    for (let n: Element | null = e; n && n !== root; n = n.parentElement) out.unshift([...(n.parentElement?.children ?? [])].indexOf(n));
    return out;
  };
  const at = (path: number[]): Element | null => path.reduce<Element | null>((n, i) => n?.children[i] ?? null, root);

  // ---- undo

  function remember(): void {
    const now = out();
    if (now && now !== past[past.length - 1]) past.push(now);
    if (past.length > 100) past.shift();
    future.length = 0;
  }
  function step(back: boolean): void {
    const from = back ? past : future;
    const to = back ? future : past;
    const s = from.pop();
    if (!s) return;
    const now = out();
    if (now) to.push(now);
    show(s, true);
    changed();
  }

  // ---- what the stage shows

  function setView(): void {
    root?.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    draw();
  }
  /** A point on the screen in the drawing's own units. */
  const toRoot = (x: number, y: number): DOMPoint => new DOMPoint(x, y).matrixTransform(root!.getScreenCTM()!.inverse());
  /** How many of the drawing's units one pixel of the screen is. */
  const unit = (): number => 1 / (root?.getScreenCTM()?.a || 1);

  stage.addEventListener('wheel', (e) => {
    if (!root) return;
    e.preventDefault();
    const p = toRoot(e.clientX, e.clientY);
    const k = Math.exp(e.deltaY * 0.0015);
    const w = Math.min(frame.w * 20, Math.max(frame.w / 50, view.w * k));
    const s = w / view.w;
    view = { x: p.x - (p.x - view.x) * s, y: p.y - (p.y - view.y) * s, w, h: view.h * s };
    setView();
  }, { passive: false });

  // ---- choosing and moving

  stage.addEventListener('pointerdown', (e) => {
    if (!root || e.button > 1) return;
    const target = e.target as Element;
    const handle = target.closest(`[${OVERLAY}="handle"]`);
    if (handle) return dragPoint(e, Number(handle.getAttribute('data-i')));
    const shape = target.closest(SHAPES);
    // the background, or the middle button: look around
    if (e.button === 1 || !shape || shape === root || !root.contains(shape) || shape.closest(`[${OVERLAY}]`)) {
      if (e.button === 0 && !e.shiftKey) select(null);
      return pan(e);
    }
    // a click picks the shape itself; Alt picks the group it is in
    const pick = (e.altKey ? shape.parentElement?.closest('g') ?? shape : shape) as SVGGraphicsElement;
    if (pick !== selected) select(pick);
    if (mode === 'select') dragShape(e);
  });

  function pan(e: PointerEvent): void {
    const start = { x: e.clientX, y: e.clientY, view: { ...view } };
    const u = unit();
    track(e, (m) => {
      view = { ...start.view, x: start.view.x - (m.clientX - start.x) * u, y: start.view.y - (m.clientY - start.y) * u };
      setView();
    });
  }
  function dragShape(e: PointerEvent): void {
    const s = selected;
    if (!s) return;
    const parent = (s.parentElement as unknown as SVGGraphicsElement) ?? root;
    const inv = parent.getScreenCTM()?.inverse();
    if (!inv) return;
    const from = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);
    const was = s.getAttribute('transform') ?? '';
    let moved = false;
    track(e, (m) => {
      const p = new DOMPoint(m.clientX, m.clientY).matrixTransform(inv);
      const [dx, dy] = [p.x - from.x, p.y - from.y];
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 3) return;
      if (!moved) remember();
      moved = true;
      s.setAttribute('transform', `translate(${Math.round(dx * 100) / 100} ${Math.round(dy * 100) / 100})${was ? ` ${was}` : ''}`);
      draw();
    }, () => moved && changed());
  }
  function track(e: PointerEvent, move: (m: PointerEvent) => void, up?: () => void): void {
    const t = e.currentTarget as HTMLElement;
    t.setPointerCapture(e.pointerId);
    const mv = (m: PointerEvent) => move(m);
    const done = () => {
      t.removeEventListener('pointermove', mv);
      t.removeEventListener('pointerup', done);
      t.removeEventListener('pointercancel', done);
      up?.();
    };
    t.addEventListener('pointermove', mv);
    t.addEventListener('pointerup', done);
    t.addEventListener('pointercancel', done);
  }

  function select(e: SVGGraphicsElement | null): void {
    selected = e;
    picked = new Set();
    if (e?.localName !== 'path' && mode === 'points') mode = 'select';
    draw();
    inspect();
    list();
  }

  // ---- path points

  const segsOf = (p: Element): Seg[] => parsePath(p.getAttribute('d') ?? '') ?? [];
  /** The selected path's points, and how its own units map to the drawing's. */
  function pointsNow(): { segs: Seg[]; handles: Handle[]; m: DOMMatrix } | null {
    if (!root || mode !== 'points' || selected?.localName !== 'path') return null;
    const m = root.getScreenCTM()!.inverse().multiply(selected.getScreenCTM()!);
    const segs = segsOf(selected);
    return { segs, handles: handlesOf(segs), m };
  }
  function dragPoint(e: PointerEvent, i: number): void {
    const now = pointsNow();
    if (!now || !selected) return;
    const path = selected;
    if (e.shiftKey) picked.has(i) ? picked.delete(i) : picked.add(i);
    else if (!picked.has(i)) picked = new Set([i]);
    const inv = path.getScreenCTM()!.inverse();
    const from = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);
    const start = now.segs;
    let moved = false;
    draw();
    inspect();
    track(e, (m) => {
      const p = new DOMPoint(m.clientX, m.clientY).matrixTransform(inv);
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 2) return;
      if (!moved) remember();
      moved = true;
      // every picked point moves together, each number of the path once
      path.setAttribute('d', writePath(moveHandles(start, [...picked].map((k) => now.handles[k]), p.x - from.x, p.y - from.y)));
      draw();
    }, () => moved && changed());
  }
  /** A change to the selected path's points. */
  function pathChange(fn: (segs: Seg[], h: Handle) => Seg[] | null, why = ''): void {
    const now = pointsNow();
    const h = [...picked].map((k) => now?.handles[k]).find(Boolean);
    if (!now || !selected || !h) return void say(why || 'Pick a point first.');
    const next = fn(now.segs, h);
    if (!next) return void say('That cannot be done to this segment (straighten or curve it first).');
    remember();
    selected.setAttribute('d', writePath(next));
    picked = new Set();
    changed();
  }
  function removePicked(): void {
    const now = pointsNow();
    if (!now || !selected || !picked.size) return;
    // the points that end segments, last first, so the others keep their places
    const segs = [...new Set([...picked].map((k) => now.handles[k]).filter((h) => h.kind === 'anchor').map((h) => h.seg))].sort((a, b) => b - a);
    if (!segs.length) return void say('Control points belong to their segment: straighten it to take them away.');
    remember();
    let next = now.segs;
    for (const s of segs) next = removePoint(next, s);
    selected.setAttribute('d', writePath(next));
    picked = new Set();
    changed();
  }

  // ---- drawing the studio's own marks over the drawing

  function draw(): void {
    if (!root) return;
    root.querySelectorAll(`[${OVERLAY}]`).forEach((e) => e.remove());
    if (!selected || !selected.isConnected) return;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute(OVERLAY, 'marks');
    g.setAttribute('pointer-events', 'none');
    const u = unit();
    const box = selected.getBBox();
    const m = root.getScreenCTM()!.inverse().multiply(selected.getScreenCTM()!);
    const corner = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(m);
    const cs = [corner(box.x, box.y), corner(box.x + box.width, box.y), corner(box.x + box.width, box.y + box.height), corner(box.x, box.y + box.height)];
    const outline = document.createElementNS(NS, 'polygon');
    outline.setAttribute('points', cs.map((p) => `${p.x},${p.y}`).join(' '));
    Object.entries({ fill: 'none', stroke: '#7a5ea8', 'stroke-width': String(1.5 * u), 'stroke-dasharray': `${4 * u} ${3 * u}` }).forEach(([k, v]) => outline.setAttribute(k, v));
    g.append(outline);
    root.append(g);
    const now = pointsNow();
    if (!now) return;
    const points = document.createElementNS(NS, 'g');
    points.setAttribute(OVERLAY, 'points');
    const mapped = (h: Handle) => new DOMPoint(pointOf(now.segs, h).x, pointOf(now.segs, h).y).matrixTransform(now.m);
    // the lines from each control point to the end it belongs to
    now.handles.forEach((h) => {
      if (h.kind !== 'control') return;
      const s = now.segs[h.seg];
      const end = h.at === 0 && s.c === 'C' ? prevEnd(now.segs, h.seg) : (() => {
        const p = s.p as number[];
        return { x: p[p.length - 2], y: p[p.length - 1] };
      })();
      const a = mapped(h);
      const b = new DOMPoint(end.x, end.y).matrixTransform(now.m);
      const l = document.createElementNS(NS, 'line');
      Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#7a5ea8', 'stroke-width': u, 'pointer-events': 'none' }).forEach(([k, v]) => l.setAttribute(k, String(v)));
      points.append(l);
    });
    now.handles.forEach((h, i) => {
      const p = mapped(h);
      const on = picked.has(i);
      const dot = document.createElementNS(NS, h.kind === 'anchor' ? 'rect' : 'circle');
      const r = (h.kind === 'anchor' ? 5 : 4.5) * u;
      if (h.kind === 'anchor') Object.entries({ x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r }).forEach(([k, v]) => dot.setAttribute(k, String(v)));
      else Object.entries({ cx: p.x, cy: p.y, r }).forEach(([k, v]) => dot.setAttribute(k, String(v)));
      Object.entries({ fill: on ? '#7a5ea8' : '#fff', stroke: '#7a5ea8', 'stroke-width': 1.5 * u, [OVERLAY]: 'handle', 'data-i': i, style: 'cursor:move' }).forEach(([k, v]) => dot.setAttribute(k, String(v)));
      points.append(dot);
    });
    root.append(points);
  }
  const prevEnd = (segs: Seg[], i: number): { x: number; y: number } => {
    for (let k = i - 1; k >= 0; k--) {
      const p = segs[k].p as number[];
      if (p.length) return { x: p[p.length - 2], y: p[p.length - 1] };
    }
    return { x: 0, y: 0 };
  };

  // ---- the inspector: what can be done to what is selected

  let note: HTMLElement | null = null;
  const say = (text: string) => {
    if (note) note.textContent = text;
  };
  function paintField(label: string, attr: 'fill' | 'stroke'): HTMLElement {
    const s = selected!;
    const now = s.getAttribute(attr) ?? (s.style.getPropertyValue(attr) || null);
    const wrap = el('label', 'studio-field');
    const pick = el('input');
    pick.type = 'color';
    pick.value = hex(now) ?? (attr === 'fill' ? '#000000' : '#000000');
    const none = el('input');
    none.type = 'checkbox';
    none.checked = now === 'none';
    const set = (v: string) => {
      remember();
      s.style.removeProperty(attr);
      s.setAttribute(attr, v);
      changed();
    };
    pick.addEventListener('change', () => set(pick.value));
    none.addEventListener('change', () => set(none.checked ? 'none' : pick.value));
    const noneLabel = el('span', 'muted small');
    noneLabel.append(none, ' none');
    wrap.append(el('span', '', label), pick, noneLabel, el('span', 'muted small', now && !hex(now) && now !== 'none' ? now : ''));
    return wrap;
  }
  function numberField(label: string, attr: string, step: number, fallback: string): HTMLElement {
    const s = selected!;
    const wrap = el('label', 'studio-field');
    const input = el('input');
    input.type = 'number';
    input.step = String(step);
    input.value = s.getAttribute(attr) ?? fallback;
    input.addEventListener('change', () => {
      remember();
      s.setAttribute(attr, input.value);
      changed();
    });
    wrap.append(el('span', '', label), input);
    return wrap;
  }
  function inspect(): void {
    if (!root) return void inspector.replaceChildren(el('p', 'muted', 'No drawing open.'));
    const tools = el('div', 'studio-row');
    tools.append(button('↶', 'Undo (Ctrl+Z)', () => step(true)), button('↷', 'Redo (Ctrl+Y)', () => step(false)), button('Fit', 'See the whole drawing', () => ((view = { ...frame }), setView())));
    note = el('p', 'muted small studio-note');
    if (!selected) {
      note.textContent = 'Click a shape to select it (Alt-click: its group). Drag the background to look around, scroll to zoom.';
      return void inspector.replaceChildren(tools, note);
    }
    const s = selected;
    const what = el('p', 'studio-what', `${s.localName}${s.id ? ` #${s.id}` : ''}`);
    const acts = el('div', 'studio-row');
    acts.append(
      button('Delete', 'Take it out of the drawing', () => {
        remember();
        s.remove();
        selected = null;
        changed();
      }),
      button('Duplicate', 'A copy of it, just in front', () => {
        remember();
        const c = s.cloneNode(true) as SVGGraphicsElement;
        s.after(c);
        selected = c;
        changed();
      }),
      button('Forward', 'One step in front', () => {
        if (!s.nextElementSibling) return;
        remember();
        s.nextElementSibling.after(s);
        changed();
      }),
      button('Back', 'One step behind', () => {
        if (!s.previousElementSibling) return;
        remember();
        s.previousElementSibling.before(s);
        changed();
      }),
      ...(s.parentElement && s.parentElement !== (root as unknown as Element) ? [button('Its group', 'Select the group it is in', () => select(s.parentElement as unknown as SVGGraphicsElement))] : []),
    );
    const paint = el('div', 'studio-fields');
    if (s.localName !== 'g' && s.localName !== 'use') paint.append(paintField('Fill', 'fill'), paintField('Line', 'stroke'), numberField('Line width', 'stroke-width', 0.5, '1'));
    paint.append(numberField('Opacity', 'opacity', 0.05, '1'));
    const parts: HTMLElement[] = [what, acts, paint];
    // a plain shape can become a path, to edit its points
    const asPath = shapeToPath(s.localName, (n) => Number.parseFloat(s.getAttribute(n) ?? '0') || 0, s.getAttribute('points') ?? undefined);
    if (s.localName === 'path') {
      const pts = el('div', 'studio-row');
      pts.append(
        button(mode === 'points' ? 'Done with points' : 'Edit points', 'Move the path\'s own points and curves', () => {
          mode = mode === 'points' ? 'select' : 'points';
          picked = new Set();
          draw();
          inspect();
        }),
      );
      parts.push(pts);
      if (mode === 'points') {
        const edits = el('div', 'studio-row');
        edits.append(
          button('Remove point', 'Take the picked points away (Delete)', removePicked),
          button('Add point', 'A point half way along the segment ending at the picked point', () => pathChange((segs, h) => splitSegment(segs, h.seg))),
          button('Curve', 'Make that segment a curve with two handles', () => pathChange((segs, h) => curve(segs, h.seg))),
          button('Straighten', 'Make that segment straight', () => pathChange((segs, h) => straighten(segs, h.seg))),
          button('Close / open', 'Join the part\'s ends, or open it', () => pathChange((segs, h) => toggleClosed(segs, h.seg))),
        );
        note.textContent = 'Drag points to move them; Shift-click to pick several. Squares end segments, circles shape their curves.';
        parts.push(edits);
      }
    } else if (asPath) {
      parts.push(button('Make it a path', 'Turn this shape into a path, to edit its points', () => {
        remember();
        const p = document.createElementNS(NS, 'path');
        for (const a of [...s.attributes]) if (!['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points'].includes(a.name)) p.setAttribute(a.name, a.value);
        p.setAttribute('d', asPath);
        s.replaceWith(p);
        selected = p;
        mode = 'points';
        changed();
      }));
    }
    inspector.replaceChildren(tools, ...parts, note);
  }

  /** Every part of the drawing, in order, to pick from (the frontmost last, as in the drawing). */
  function list(): void {
    if (!root) return void layers.replaceChildren();
    const rows: HTMLElement[] = [];
    const walk = (parent: Element, depth: number) => {
      for (const c of parent.children) {
        if (c.hasAttribute(OVERLAY) || !c.matches(SHAPES)) continue;
        const li = el('li');
        const b = el('button', c === selected ? 'on' : '', `${'  '.repeat(depth)}${c.localName}${c.id ? ` #${c.id}` : ''}`);
        b.type = 'button';
        const fill = hex(c.getAttribute('fill'));
        if (fill) {
          const sw = el('i');
          sw.style.background = fill;
          b.prepend(sw);
        }
        b.addEventListener('click', () => select(c as SVGGraphicsElement));
        li.append(b);
        rows.push(li);
        if (c.localName === 'g' && depth < 4) walk(c, depth + 1);
      }
    };
    walk(root, 0);
    layers.replaceChildren(...rows.slice(0, 400));
  }

  function changed(): void {
    if (selected && !selected.isConnected) selected = null;
    draw();
    inspect();
    list();
    code.value = out() ?? '';
    studio.onChange?.();
  }

  // ---- keys
  host.tabIndex = 0;
  host.addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement).closest('input, textarea');
    if (typing) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      step(k === 'z' && !e.shiftKey);
    } else if (k === 'delete' || k === 'backspace') {
      e.preventDefault();
      if (mode === 'points' && picked.size) removePicked();
      else if (selected) {
        remember();
        selected.remove();
        selected = null;
        changed();
      }
    } else if (k === 'escape') select(null);
  });

  bar.append(el('span', 'muted small', 'Scroll to zoom · drag the background to look around · Ctrl+Z to undo'));
  inspect();
  return studio;
}
