import { cropBox, MIN_SNIP_PX, type SnipResult } from '../shared/snip';

/**
 * Snipping: the page is frozen (a screenshot shown over it), the user drags out an area, may draw on it (pen,
 * highlighter, arrow) and takes it with Done or Enter. A timer waits 3 seconds first, so a menu or hover look can be
 * opened before the page freezes. The picture is put together here: the panel gets the finished image.
 */
let cancelActive: (() => void) | null = null;
const TIMEOUT_MS = 180_000;
const DELAY_S = 3;
/** The longest side of a snip (a bigger one is scaled down). */
const MAX_SIDE = 1568;

type Tool = 'pen' | 'mark' | 'arrow';
type Pt = { x: number; y: number };
type Stroke = { tool: Tool; pts: Pt[] };

const INK = '#ff2d55';
const HIGHLIGHT = 'rgba(255, 214, 0, 0.42)';
const ICONS: Record<Tool | 'undo', string> = {
  pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  mark: '<path d="M5 19h14"/><path d="M8 15l7-9 3 2-6 9H8z"/>',
  arrow: '<path d="M5 19L19 5"/><path d="M10 5h9v9"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
};
const icon = (k: keyof typeof ICONS) => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

/** Draws the strokes on a canvas whose units are the page's CSS pixels. */
function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]): void {
  for (const s of strokes) {
    if (!s.pts.length) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.tool === 'mark' ? HIGHLIGHT : INK;
    ctx.lineWidth = s.tool === 'mark' ? 18 : 3.5;
    ctx.beginPath();
    if (s.tool === 'arrow') {
      const a = s.pts[0];
      const b = s.pts[s.pts.length - 1];
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      for (const side of [-1, 1]) {
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - 14 * Math.cos(ang + side * 0.45), b.y - 14 * Math.sin(ang + side * 0.45));
      }
    } else {
      ctx.moveTo(s.pts[0].x, s.pts[0].y);
      for (const p of s.pts.slice(1)) ctx.lineTo(p.x, p.y);
      if (s.pts.length === 1) ctx.lineTo(s.pts[0].x + 0.1, s.pts[0].y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** The page as it looks now (the panel's capture of this tab), as an image. */
async function freeze(): Promise<HTMLImageElement> {
  const res = (await chrome.runtime.sendMessage({ type: 'ww:capture' })) as { ok: boolean; data?: string; error?: string } | undefined;
  if (!res?.ok || !res.data) throw new Error(res?.error ?? 'Could not take a picture of this page.');
  const img = new Image();
  img.src = `data:image/jpeg;base64,${res.data}`;
  await img.decode();
  return img;
}

const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));

/**
 * Lets the user snip part of the page. `hide` and `show` take the extension's own marks off the page while it is
 * photographed. Resolves with the picture, an error, or null when cancelled.
 */
export function snip(marks: { hide?: () => Promise<unknown> | void; show?: () => void } = {}): Promise<SnipResult | null> {
  cancelActive?.();
  return new Promise((resolve) => {
    const vw = innerWidth;
    const vh = innerHeight;
    let done = false;
    let phase: 'start' | 'wait' | 'select' | 'mark' = 'start';
    let img: HTMLImageElement | null = null;
    let sel: { x: number; y: number; w: number; h: number } | null = null;
    let tool: Tool = 'pen';
    const strokes: Stroke[] = [];
    let drawing: Stroke | null = null;
    let sx = 0;
    let sy = 0;
    let countdown: ReturnType<typeof setInterval> | undefined;

    // in a closed shadow root: the frozen screenshot (which can show other sites' frames) stays out of the page's reach
    const host = document.createElement('div');
    host.setAttribute('data-ww-snip', '');
    const root = document.createElement('div');
    host.attachShadow({ mode: 'closed' }).append(root);
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;user-select:none;touch-action:none;font:600 13px system-ui,sans-serif';
    const shot = document.createElement('img');
    shot.alt = '';
    shot.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none';
    const dim = document.createElement('div');
    dim.style.cssText = 'position:absolute;inset:0;background:rgba(10,8,16,0.28);pointer-events:none';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;display:none;border:2px solid #f5b75a;border-radius:4px;box-shadow:0 0 0 100vmax rgba(10,8,16,0.5);pointer-events:none';
    const ink = document.createElement('canvas');
    ink.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    const dpr = devicePixelRatio || 1;
    ink.width = Math.round(vw * dpr);
    ink.height = Math.round(vh * dpr);
    const tip = document.createElement('div');
    tip.style.cssText = 'position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:7px 8px 7px 16px;border-radius:999px;background:#2b1c0d;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,0.35);white-space:nowrap;cursor:default';
    const tipText = document.createElement('span');
    tipText.textContent = 'Drag over the part to snip · Esc cancels';
    const timerBtn = document.createElement('button');
    timerBtn.type = 'button';
    timerBtn.textContent = `Wait ${DELAY_S} s`;
    timerBtn.title = `Hides this for ${DELAY_S} seconds, so you can open a menu or point at something first`;
    const pill = 'border:0;border-radius:999px;padding:5px 11px;background:rgba(255,255,255,0.14);color:#fff;font:inherit;cursor:pointer';
    timerBtn.style.cssText = pill;
    tip.append(tipText, timerBtn);
    const bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;display:none;gap:2px;padding:4px;border-radius:999px;background:#2b1c0d;box-shadow:0 6px 20px rgba(0,0,0,0.35);cursor:default';
    const tools = new Map<Tool, HTMLButtonElement>();
    const toolBtn = (k: Tool | 'undo', title: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = title;
      b.innerHTML = icon(k);
      b.style.cssText = 'display:grid;place-items:center;width:30px;height:30px;border:0;border-radius:999px;background:transparent;color:#fff;cursor:pointer;padding:0';
      bar.append(b);
      return b;
    };
    for (const [k, t] of [['pen', 'Pen: circle or underline'], ['mark', 'Highlighter'], ['arrow', 'Arrow']] as const) tools.set(k, toolBtn(k, t));
    const undoBtn = toolBtn('undo', 'Undo (Ctrl+Z)');
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.textContent = 'Done';
    doneBtn.title = 'Take this snip (Enter)';
    doneBtn.style.cssText = `${pill};margin-left:4px;background:#f5b75a;color:#2b1c0d`;
    bar.append(doneBtn);
    const badge = document.createElement('div');
    badge.setAttribute('data-ww-snip', '');
    badge.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#2b1c0d;color:#fff;font:700 18px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.35);pointer-events:none';
    root.append(shot, dim, box, ink, tip, bar);

    const timer = setTimeout(() => finish(null), TIMEOUT_MS);
    const clampX = (v: number) => Math.max(0, Math.min(vw, v));
    const clampY = (v: number) => Math.max(0, Math.min(vh, v));

    const pickTool = (t: Tool) => {
      tool = t;
      tools.forEach((b, k) => (b.style.background = k === t ? 'rgba(255,255,255,0.22)' : 'transparent'));
    };
    const paint = () => {
      const ctx = ink.getContext('2d');
      if (!ctx || !sel) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(sel.x, sel.y, sel.w, sel.h);
      ctx.clip();
      drawStrokes(ctx, drawing ? [...strokes, drawing] : strokes);
      ctx.restore();
      undoBtn.style.opacity = strokes.length ? '1' : '0.4';
    };
    const showBox = (r: { x: number; y: number; w: number; h: number }) => {
      Object.assign(box.style, { display: 'block', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    };
    const placeBar = () => {
      if (!sel) return;
      bar.style.display = 'flex';
      const w = bar.offsetWidth;
      const h = bar.offsetHeight;
      const below = sel.y + sel.h + 10;
      const top = below + h <= vh - 6 ? below : sel.y - h - 10 >= 6 ? sel.y - h - 10 : vh - h - 12;
      bar.style.left = `${Math.max(6, Math.min(vw - w - 6, sel.x + sel.w - w))}px`;
      bar.style.top = `${top}px`;
    };

    /** The snipped area of the frozen page with the drawing on it, as base64 JPEG. */
    const compose = (): string | null => {
      if (!img || !sel) return null;
      const c = cropBox({ ...sel, vw, vh }, img.naturalWidth, img.naturalHeight);
      if (!c) return null;
      const scale = Math.min(1, MAX_SIDE / Math.max(c.sw, c.sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(c.sw * scale));
      canvas.height = Math.max(1, Math.round(c.sh * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, canvas.width, canvas.height);
      const kx = (img.naturalWidth / vw) * scale;
      const ky = (img.naturalHeight / vh) * scale;
      ctx.setTransform(kx, 0, 0, ky, -c.sx * scale, -c.sy * scale);
      drawStrokes(ctx, strokes);
      return canvas.toDataURL('image/jpeg', 0.88).split(',')[1] ?? null;
    };

    function finish(result: SnipResult | null) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(countdown);
      cancelActive = null;
      removeEventListener('keydown', onKey, true);
      host.remove();
      badge.remove();
      resolve(result);
    }
    const take = () => {
      const image = compose();
      finish(image ? { image, marked: strokes.length > 0 } : { error: 'That selection was too small. Drag a bigger area.' });
    };

    /** Photographs the page (without our marks) and shows it frozen under the overlay. */
    const freezeNow = async () => {
      root.style.display = 'none';
      await marks.hide?.();
      await nextPaint();
      try {
        img = await freeze();
      } catch (e) {
        finish({ error: e instanceof Error ? e.message : String(e) });
        return;
      } finally {
        marks.show?.();
      }
      if (done) return;
      shot.src = img.src;
      shot.style.display = 'block';
      root.style.display = '';
      phase = 'select';
    };

    const onKey = (e: KeyboardEvent) => {
      if (!e.isTrusted) return; // the page's own scripts can't take or cancel a snip
      if (e.key === 'Escape') finish(null);
      else if (e.key === 'Enter' && phase === 'mark') take();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && phase === 'mark') {
        strokes.pop();
        paint();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    cancelActive = () => finish(null);
    addEventListener('keydown', onKey, true);
    root.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    for (const el of [tip, bar]) el.addEventListener('pointerdown', (e) => e.stopPropagation());

    timerBtn.addEventListener('click', () => {
      if (phase !== 'select' || box.style.display === 'block') return; // only before an area is dragged
      phase = 'wait';
      root.style.display = 'none';
      let left = DELAY_S;
      badge.textContent = String(left);
      document.documentElement.append(badge);
      countdown = setInterval(() => {
        left -= 1;
        if (left > 0) {
          badge.textContent = String(left);
          return;
        }
        clearInterval(countdown);
        badge.remove();
        tip.style.display = 'none';
        void freezeNow().then(() => {
          if (done) return;
          tipText.textContent = 'Drag over the part to snip · Esc cancels';
          tip.style.display = '';
          timerBtn.style.display = 'none';
        });
      }, 1000);
    });
    tools.forEach((b, k) => b.addEventListener('click', () => pickTool(k)));
    undoBtn.addEventListener('click', () => {
      strokes.pop();
      paint();
    });
    doneBtn.addEventListener('click', take);

    root.addEventListener('pointerdown', (e) => {
      if (phase === 'start' || phase === 'wait' || e.button !== 0) return;
      e.preventDefault();
      root.setPointerCapture(e.pointerId);
      const p = { x: clampX(e.clientX), y: clampY(e.clientY) };
      if (phase === 'select') {
        sx = p.x;
        sy = p.y;
        tip.style.display = 'none';
        dim.style.display = 'none';
        showBox({ x: p.x, y: p.y, w: 0, h: 0 });
        return;
      }
      if (!sel || p.x < sel.x || p.x > sel.x + sel.w || p.y < sel.y || p.y > sel.y + sel.h) return root.releasePointerCapture(e.pointerId); // draws inside the snip only
      drawing = { tool, pts: [p] };
      paint();
    });
    root.addEventListener('pointermove', (e) => {
      if (!root.hasPointerCapture(e.pointerId)) return;
      const p = { x: clampX(e.clientX), y: clampY(e.clientY) };
      if (phase === 'select') showBox({ x: Math.min(sx, p.x), y: Math.min(sy, p.y), w: Math.abs(p.x - sx), h: Math.abs(p.y - sy) });
      else if (drawing) {
        if (drawing.tool === 'arrow') drawing.pts[1] = p;
        else drawing.pts.push(p);
        paint();
      }
    });
    root.addEventListener('pointerup', (e) => {
      if (!root.hasPointerCapture(e.pointerId)) return;
      root.releasePointerCapture(e.pointerId);
      const p = { x: clampX(e.clientX), y: clampY(e.clientY) };
      if (phase === 'select') {
        const r = { x: Math.min(sx, p.x), y: Math.min(sy, p.y), w: Math.abs(p.x - sx), h: Math.abs(p.y - sy) };
        if (r.w < MIN_SNIP_PX || r.h < MIN_SNIP_PX) {
          // a stray click: try again
          box.style.display = 'none';
          dim.style.display = '';
          tip.style.display = '';
          return;
        }
        sel = r;
        showBox(r);
        phase = 'mark';
        root.style.cursor = 'default';
        pickTool('pen');
        placeBar();
        paint();
        return;
      }
      if (drawing && (drawing.tool !== 'arrow' || drawing.pts.length > 1)) strokes.push(drawing);
      drawing = null;
      paint();
    });
    // drawing happens inside the snipped area; outside it the pointer is a plain arrow
    root.addEventListener('pointermove', (e) => {
      if (phase !== 'mark' || !sel || root.hasPointerCapture(e.pointerId)) return;
      const inside = e.clientX >= sel.x && e.clientX <= sel.x + sel.w && e.clientY >= sel.y && e.clientY <= sel.y + sel.h;
      root.style.cursor = inside ? 'crosshair' : 'default';
    });

    document.documentElement.append(host);
    void freezeNow();
  });
}

/** Closes the overlay if it is open (used when the panel's Esc or a tab change should abort the snip). */
export const cancelSnip = (): void => cancelActive?.();
