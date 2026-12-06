/**
 * A small colour picker that opens right next to what it is for (a gradient's circle): a shade square, a hue bar, the
 * hex value and the eyedropper. The browser's own picker opens wherever the browser puts it (away from the circle, and
 * on the page itself for the Edit Bar), so this one is drawn here.
 *
 * Plain DOM with its styles in the caller's (the gradient bar's) stylesheet, so the side panel and the Edit Bar's
 * shadow root use the same one. A change shows while it is made (onInput); it is kept once, when the picker closes.
 */

export interface ColourPop {
  /** Closes it; `keep`: the colour as it is now is kept (else what it was is put back). */
  close(keep: boolean): void;
}

export interface ColourPopOptions {
  /** Where the picker opens (a colour that is none opens on white). */
  start: string;
  /** The colour is none (clear) now: choosing any colour, white too, is a change. */
  none?: boolean;
  /** What it opens under (it points at it); asked again when the window changes size. */
  anchor: () => Element | null;
  /** Presses here do not close it (the caller handles them: the gradient bar and its circles). */
  ignore: HTMLElement;
  /** Where it is put in the DOM (its look comes from there). */
  host: HTMLElement;
  label: string;
  /** Each step while the colour changes (not kept). */
  onInput: (hex: string) => void;
  /**
   * Cancelled (Esc): the caller puts back exactly what was there (a colour that was none or see-through has no hex to
   * send back). Without it, `start` is sent through onInput.
   */
  onCancel?: () => void;
  /** It closed: the colour to keep, or null for none (cancelled, or unchanged). */
  onClose: (hex: string | null) => void;
  /** Offer "transparent" too (a gradient's colour): picking it sends "transparent" and closes. */
  transparent?: boolean;
}

export const POP_STYLE = `
.cp { position: fixed; z-index: 2147483647; width: 216px; box-sizing: border-box; padding: 10px; display: flex; flex-direction: column; gap: 9px; border-radius: 12px; background: var(--cp-bg, #fffaf6); color: var(--cp-ink, #2b2631); border: 2px solid var(--cp-edge, #9d86c6); box-shadow: 0 10px 28px rgba(40,25,60,.3); font: 500 12px/1.2 'Figtree', system-ui, sans-serif; }
.cp::before { content: ''; position: absolute; top: -7px; left: var(--tip, 50%); width: 10px; height: 10px; margin-left: -6px; background: inherit; border: inherit; border-right: 0; border-bottom: 0; transform: rotate(45deg); }
.cp.up::before { top: auto; bottom: -7px; transform: rotate(225deg); }
.cp-sv { position: relative; height: 124px; border-radius: 8px; cursor: crosshair; touch-action: none; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(var(--h, 0) 100% 50%); }
.cp-hue { position: relative; height: 14px; border-radius: 999px; cursor: pointer; touch-action: none; background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.cp-sv i, .cp-hue i { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.45); pointer-events: none; }
.cp-hue i { top: 50%; }
.cp-row { display: flex; align-items: center; gap: 6px; }
.cp-row .cp-now { flex: none; width: 26px; height: 26px; border-radius: 7px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.18); }
.cp-row input { all: unset; flex: 1; min-width: 0; height: 28px; padding: 0 8px; box-sizing: border-box; border-radius: 8px; border: 1px solid var(--cp-line, #ddd2c7); background: var(--cp-field, #fff); color: inherit; font: 600 12.5px/28px ui-monospace, 'Cascadia Mono', monospace; }
.cp-row input:focus-visible { outline: 2px solid var(--cp-edge, #9d86c6); outline-offset: -1px; }
.cp-row button { all: unset; display: inline-flex; align-items: center; justify-content: center; height: 28px; min-width: 28px; padding: 0 8px; box-sizing: border-box; border-radius: 8px; cursor: pointer; font: 700 12px/1 'Figtree', system-ui, sans-serif; color: inherit; }
.cp-row button:hover { background: var(--cp-hover, #f0eaf8); }
.cp-row button:focus-visible { outline: 2px solid var(--cp-edge, #9d86c6); outline-offset: -1px; }
.cp-row button.cp-done { background: var(--cp-edge, #9d86c6); color: #fff; }
.cp-row button.cp-clear { width: 28px; padding: 0; border: 1px solid rgba(0,0,0,.18); background: repeating-conic-gradient(#d9d4de 0 25%, #fff 0 50%) 50% / 10px 10px; }
`;

// ---- colour maths (hue 0–360, saturation and value 0–1)

export function hexToHsv(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(((h * 60) + 360) % 360), max ? d / max : 0, max];
}

export function hsvToHex(h: number, s: number, v: number): string {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return '#' + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** "#abc", "abc" or "#aabbcc" as "#aabbcc"; null when it is not one. */
export function cleanHex(v: string): string | null {
  const m = HEX.exec(v.trim());
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${s.toLowerCase()}`;
}

const div = (cls: string) => {
  const d = document.createElement('div');
  d.className = cls;
  return d;
};

export function colourPop(o: ColourPopOptions): ColourPop {
  const start = cleanHex(o.start) ?? '#ffffff';
  let [h, s, v] = hexToHsv(start);
  let hex = start;
  /** A colour was chosen (dragged, typed or picked), not just looked at. */
  let touched = false;
  const pop = div('cp');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', o.label);
  const sv = div('cp-sv');
  const svDot = document.createElement('i');
  sv.append(svDot);
  sv.setAttribute('role', 'slider');
  sv.setAttribute('aria-label', 'Shade');
  sv.tabIndex = 0;
  const hue = div('cp-hue');
  const hueDot = document.createElement('i');
  hue.append(hueDot);
  hue.setAttribute('role', 'slider');
  hue.setAttribute('aria-label', 'Hue');
  hue.setAttribute('aria-valuemin', '0');
  hue.setAttribute('aria-valuemax', '360');
  hue.tabIndex = 0;
  const row = div('cp-row');
  const now = div('cp-now');
  const field = document.createElement('input');
  field.setAttribute('aria-label', 'Hex colour');
  field.spellcheck = false;
  field.maxLength = 7;
  row.append(now, field);
  // the eyedropper, where the browser has one (Chrome)
  const Dropper = (globalThis as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
  if (Dropper) {
    const drop = document.createElement('button');
    drop.type = 'button';
    drop.title = 'Pick a colour from the screen';
    drop.setAttribute('aria-label', drop.title);
    drop.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4l5 5M13.5 5.5l5 5L9 20H4v-5z"/></svg>';
    drop.addEventListener('click', () => {
      new Dropper()
        .open()
        .then((r) => {
          const c = cleanHex(r.sRGBHex);
          if (c) setHex(c);
        })
        .catch(() => undefined);
    });
    row.append(drop);
  }
  if (o.transparent) {
    // see-through: a checked square, like the gradient bar shows it
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'cp-clear';
    clear.title = 'Transparent';
    clear.setAttribute('aria-label', 'Transparent');
    clear.addEventListener('click', () => {
      hex = 'transparent';
      o.onInput(hex);
      close(true);
    });
    row.append(clear);
  }
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'cp-done';
  done.textContent = 'Done';
  done.addEventListener('click', () => close(true));
  row.append(done);
  pop.append(sv, hue, row);
  o.host.append(pop);

  const draw = (fromField = false) => {
    hex = hsvToHex(h, s, v);
    sv.style.setProperty('--h', String(h));
    svDot.style.left = `${s * 100}%`;
    svDot.style.top = `${(1 - v) * 100}%`;
    svDot.style.background = hex;
    hueDot.style.left = `${(h / 360) * 100}%`;
    hueDot.style.background = `hsl(${h} 100% 50%)`;
    hue.setAttribute('aria-valuenow', String(Math.round(h)));
    sv.setAttribute('aria-valuetext', hex);
    now.style.background = hex;
    if (!fromField) field.value = hex;
  };
  const changed = (fromField = false) => {
    touched = true;
    draw(fromField);
    o.onInput(hex);
  };
  const setHex = (c: string) => {
    [h, s, v] = hexToHsv(c);
    changed();
  };

  // dragging in the square or along the hue bar
  const drag = (area: HTMLElement, at: (x: number, y: number) => void) => {
    area.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      area.focus();
      area.setPointerCapture?.(e.pointerId);
      const step = (ev: PointerEvent) => {
        const r = area.getBoundingClientRect();
        at(Math.min(1, Math.max(0, (ev.clientX - r.left) / (r.width || 1))), Math.min(1, Math.max(0, (ev.clientY - r.top) / (r.height || 1))));
        changed();
      };
      const up = () => {
        area.removeEventListener('pointermove', step);
        area.removeEventListener('pointerup', up);
        area.removeEventListener('pointercancel', up);
      };
      step(e);
      area.addEventListener('pointermove', step);
      area.addEventListener('pointerup', up);
      area.addEventListener('pointercancel', up);
    });
  };
  drag(sv, (x, y) => {
    s = x;
    v = 1 - y;
  });
  drag(hue, (x) => {
    h = Math.round(x * 360) % 360;
  });
  // keys: arrows in the square (shade) and on the hue bar
  sv.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft') s = Math.max(0, s - d);
    else if (e.key === 'ArrowRight') s = Math.min(1, s + d);
    else if (e.key === 'ArrowUp') v = Math.min(1, v + d);
    else if (e.key === 'ArrowDown') v = Math.max(0, v - d);
    else return;
    e.preventDefault();
    changed();
  });
  hue.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 20 : 4;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') h = (h + 360 - d) % 360;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') h = (h + d) % 360;
    else return;
    e.preventDefault();
    changed();
  });
  field.addEventListener('input', () => {
    const c = cleanHex(field.value);
    if (!c) return;
    [h, s, v] = hexToHsv(c);
    changed(true);
  });
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      close(true);
    }
  });

  // Esc puts back what it was; a press anywhere else keeps it (and closes)
  pop.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation(); // not also the pop-out around it
    close(false);
  });
  const outside = (e: Event) => {
    const path = e.composedPath();
    if (!path.includes(pop) && !path.includes(o.ignore)) close(true);
  };
  const root = o.host.getRootNode();
  const places: EventTarget[] = [window, ...(root !== document && root instanceof EventTarget ? [root] : [])];
  for (const p of places) p.addEventListener('pointerdown', outside, true);
  const place = () => {
    const a = o.anchor();
    if (a) placeBy(pop, a);
  };
  window.addEventListener('resize', place);
  // it stays with what it is for while anything around it scrolls
  window.addEventListener('scroll', place, true);

  let open = true;
  function close(keep: boolean): void {
    if (!open) return;
    open = false;
    for (const p of places) p.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    pop.remove();
    if (!keep) {
      if (o.onCancel) o.onCancel();
      else o.onInput(start);
    }
    // from none, `start` is only where the picker opened: any colour chosen is new, even that one
    const kept = o.none ? touched : hex !== start;
    o.onClose(keep && kept ? hex : null);
  }

  draw();
  place();
  sv.focus();
  return { close };
}

/** Under the anchor, its tip pointing at it (above it when there is no room below), inside the window. */
export function placeBy(pop: HTMLElement, anchor: Element): void {
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth || 216;
  const h = pop.offsetHeight || 220;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const mid = a.left + a.width / 2;
  const left = Math.min(Math.max(6, mid - w / 2), Math.max(6, vw - w - 6));
  const below = a.bottom + 10;
  const up = below + h > vh - 6 && a.top - h - 10 >= 6;
  pop.classList.toggle('up', up);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(up ? a.top - h - 10 : below)}px`;
  pop.style.setProperty('--tip', `${Math.round(Math.min(w - 14, Math.max(14, mid - left)))}px`);
}
