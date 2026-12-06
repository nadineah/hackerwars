/**
 * The gradient's colours on a bar, one circle each, placed where it sits: drag a circle to move its colour (a preview
 * each frame, one change when let go), click it to pick its colour, click the bar to add a colour there, drag a
 * circle off the bar to take it away. Keys: arrows move the focused circle (Shift: 10%), Delete takes it away,
 * Enter picks its colour. The colour is picked in a small picker right under its circle (shared/colourPop.ts).
 *
 * Plain DOM with its own styles, so the side panel (React) and the toolbar on the page (a shadow root) use the same one.
 */
import { MAX_STOPS, addStop, gradientCss, moveStop, positionsOf, removeStop, type Gradient } from './gradient';
import { POP_STYLE, colourPop, type ColourPop } from './colourPop';

export interface TrackHandlers {
  /** A step while a circle is dragged or a colour picked (not kept). */
  onPreview: (g: Gradient) => void;
  /** A change to keep: what changed ("moved", "colour", "colour added", "colour removed"). */
  onChange: (g: Gradient, what: string) => void;
}

/** How far below or above the bar (px) a dragged circle is taken away when let go. */
const OFF = 28;

const STYLE = `
.gt { display: flex; flex-direction: column; gap: 5px; position: relative; }
.gt .gt-track { position: relative; height: 16px; background-size: auto, 10px 10px; margin: 9px 9px 4px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); cursor: copy; touch-action: none; }
.gt .gt-track.full { cursor: default; }
.gt .gt-track button.gt-stop { all: unset; position: absolute; top: 50%; width: 20px; height: 20px; min-width: 0; padding: 0; margin: -10px 0 0 -10px; box-sizing: border-box; border-radius: 50%; border: 3px solid #fff; background: linear-gradient(var(--c), var(--c)), repeating-conic-gradient(#d9d4de 0 25%, #fff 0 50%) 50% / 8px 8px; box-shadow: 0 0 0 1px rgba(43,38,49,.35), 0 2px 5px rgba(43,38,49,.3); cursor: grab; touch-action: none; transition: transform .12s ease, opacity .12s ease; }
.gt .gt-track button.gt-stop:hover { background: linear-gradient(var(--c), var(--c)), repeating-conic-gradient(#d9d4de 0 25%, #fff 0 50%) 50% / 8px 8px; transform: scale(1.12); }
.gt .gt-track button.gt-stop:focus-visible { outline: 2px solid #7a5ea8; outline-offset: 2px; }
.gt .gt-track button.gt-stop.drag { cursor: grabbing; transform: scale(1.18); z-index: 1; }
.gt .gt-track button.gt-stop.off { opacity: .35; transform: scale(.8); }
.gt .gt-hint { font: 500 11px/1.3 'Figtree', system-ui, sans-serif; color: #8a8191; }
.gt .gt-track button.gt-stop.picking { transform: scale(1.18); box-shadow: 0 0 0 2px var(--cp-edge, #9d86c6), 0 2px 5px rgba(43,38,49,.3); }
${POP_STYLE}`;

const hexOf = (c: string): string => {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(c);
  return m ? '#' + [m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('') : '#ffffff';
};

/** The bar's picture: the gradient across it, over a checked ground (a transparent colour shows as see-through). */
const bar = (g: Gradient) => `${gradientCss({ ...g, kind: 'linear', angle: 90 })}, repeating-conic-gradient(#d9d4de 0 25%, #fff 0 50%)`;

export interface GradientTrack {
  el: HTMLElement;
  /** Shows another gradient (ignored while a circle is being dragged: the drag's own wins). */
  set(g: Gradient): void;
  /** New handlers (React passes fresh ones each render). */
  handle(h: TrackHandlers): void;
}

export function gradientTrack(start: Gradient, handlers: TrackHandlers, label = 'Gradient'): GradientTrack {
  let g = start;
  let h = handlers;
  let dragging = false;
  const el = document.createElement('div');
  el.className = 'gt';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', `${label} colours`);
  const style = document.createElement('style');
  style.textContent = STYLE;
  const track = document.createElement('div');
  track.className = 'gt-track';
  const hint = document.createElement('div');
  hint.className = 'gt-hint';
  el.append(style, track, hint);

  // ---- one preview a frame
  let pending: Gradient | null = null;
  let raf = 0;
  const preview = (n: Gradient) => {
    pending = n;
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        const p = pending;
        pending = null;
        if (p) h.onPreview(p);
      });
  };
  const keep = (n: Gradient, what: string) => {
    cancelAnimationFrame(raf);
    raf = 0;
    pending = null;
    h.onChange(n, what);
  };

  const pctAt = (clientX: number) => {
    const r = track.getBoundingClientRect();
    return r.width ? Math.round(((clientX - r.left) / r.width) * 1000) / 10 : 0;
  };

  // ---- the colour picker (one at a time, right under the circle it is for)
  let picking = -1;
  let pop: ColourPop | null = null;
  const withColour = (i: number, c: string): Gradient => ({ ...g, stops: g.stops.map((s, j) => (j === i ? c : s)) });
  const circle = (i: number) => (track.children[i] as HTMLElement | undefined) ?? null;
  const showPicking = () => [...track.children].forEach((b, j) => b.classList.toggle('picking', j === picking));
  const openPicker = (i: number) => {
    pop?.close(true);
    picking = i;
    showPicking();
    pop = colourPop({
      start: hexOf(g.stops[i]),
      // a see-through stop opens on white: picking white there is still a change
      ...(/^transparent$/i.test(g.stops[i].trim()) ? { none: true } : {}),
      anchor: () => circle(i),
      ignore: track,
      host: el,
      label: `${label} colour ${i + 1}`,
      transparent: true,
      onInput: (c) => {
        const n = withColour(i, c);
        paint(n); // the bar shows it as it is picked, as the page does
        preview(n);
      },
      onClose: (c) => {
        pop = null;
        picking = -1;
        showPicking();
        if (c) keep((g = withColour(i, c)), 'colour');
        else paint(g);
        circle(i)?.focus();
      },
    });
  };
  /** A press on the bar or a circle first keeps a colour being picked; true when it was this circle's. */
  const closePicker = (i = -2): boolean => {
    const was = picking === i;
    pop?.close(true);
    return was;
  };

  // ---- drawing
  /** The bar and its circles in another gradient's colours, without rebuilding them (a colour being picked). */
  const paint = (n: Gradient) => {
    track.style.backgroundImage = bar(n);
    [...track.children].forEach((b, i) => n.stops[i] && (b as HTMLElement).style.setProperty('--c', n.stops[i]));
  };
  const render = () => {
    // the focused circle keeps the focus (keys move it step by step)
    const active = (el.getRootNode() as Partial<DocumentOrShadowRoot>).activeElement;
    const focused = active ? [...track.children].indexOf(active) : -1;
    track.style.backgroundImage = bar(g);
    track.classList.toggle('full', g.stops.length >= MAX_STOPS);
    track.textContent = '';
    const at = positionsOf(g);
    g.stops.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gt-stop';
      b.style.left = `${at[i]}%`;
      b.style.setProperty('--c', c);
      b.setAttribute('role', 'slider');
      b.setAttribute('aria-label', `${label} colour ${i + 1}`);
      b.setAttribute('aria-valuemin', '0');
      b.setAttribute('aria-valuemax', '100');
      b.setAttribute('aria-valuenow', String(Math.round(at[i])));
      b.setAttribute('aria-valuetext', `${Math.round(at[i])}%`);
      b.title = `Colour ${i + 1} at ${Math.round(at[i])}%: drag to move, click to change${g.stops.length > 2 ? ', drag off to remove' : ''}`;
      b.addEventListener('pointerdown', (e) => grab(e, i, b));
      b.addEventListener('keydown', (e) => key(e, i));
      track.append(b);
    });
    hint.textContent = g.stops.length >= MAX_STOPS ? `Drag the circles to place each colour · up to ${MAX_STOPS} colours` : 'Drag the circles to place each colour · click the bar to add one';
    if (focused >= 0) (track.children[Math.min(focused, track.children.length - 1)] as HTMLElement | undefined)?.focus();
  };

  // ---- dragging a circle (a press without moving picks its colour)
  const grab = (e: PointerEvent, i: number, b: HTMLElement) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const wasOpen = closePicker(i);
    b = circle(i) ?? b; // closing may have redrawn the circles
    b.focus();
    b.setPointerCapture?.(e.pointerId);
    const base = g;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const trackBox = track.getBoundingClientRect();
    let moved = false;
    let off = false;
    let now = base;
    dragging = true;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      moved = true;
      b.classList.add('drag');
      off = base.stops.length > 2 && (ev.clientY < trackBox.top - OFF || ev.clientY > trackBox.bottom + OFF);
      b.classList.toggle('off', off);
      now = moveStop(base, i, pctAt(ev.clientX));
      b.style.left = `${positionsOf(now)[i]}%`;
      track.style.backgroundImage = bar(off ? removeStop(now, i)! : now);
      preview(off ? removeStop(now, i)! : now);
    };
    const up = (ev: PointerEvent) => {
      b.removeEventListener('pointermove', move);
      b.removeEventListener('pointerup', up);
      b.removeEventListener('pointercancel', up);
      dragging = false;
      if (ev.type === 'pointercancel') {
        // a step still waiting for its frame is dropped, so the cancelled place never shows after this
        cancelAnimationFrame(raf);
        raf = 0;
        pending = null;
        h.onPreview(base);
        g = base;
        return render();
      }
      if (!moved) return wasOpen ? undefined : openPicker(i);
      g = off ? removeStop(now, i)! : now;
      render();
      keep(g, off ? 'colour removed' : 'moved');
    };
    b.addEventListener('pointermove', move);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  };

  // ---- the bar: a click adds a colour there
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target !== track) return;
    e.preventDefault();
    closePicker();
    const n = addStop(g, pctAt(e.clientX));
    if (!n) return;
    g = n;
    render();
    keep(g, 'colour added');
  });

  const key = (e: KeyboardEvent, i: number) => {
    const step = e.shiftKey ? 10 : 1;
    let n: Gradient | null = null;
    let what = 'moved';
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') n = moveStop(g, i, positionsOf(g)[i] - step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') n = moveStop(g, i, positionsOf(g)[i] + step);
    else if (e.key === 'Home') n = moveStop(g, i, 0);
    else if (e.key === 'End') n = moveStop(g, i, 100);
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      n = removeStop(g, i);
      what = 'colour removed';
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      return picking === i ? closePicker() : openPicker(i);
    } else return;
    e.preventDefault();
    e.stopPropagation(); // never the page's or the editor's own arrow keys
    if (!n) return;
    g = n;
    render();
    keep(g, what);
  };

  render();
  return {
    el,
    set(next) {
      // a drag's own place wins, and so does the colour being picked (it is kept when the picker closes)
      if (dragging || pop) return;
      g = next;
      render();
    },
    handle(next) {
      h = next;
    },
  };
}
