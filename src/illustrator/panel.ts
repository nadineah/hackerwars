import { MAX_ART_DATA_CHARS } from '../shared/art';
import { cleanSvg, svgDataUrl } from '../shared/svgPicture';
import type { RenderMessage, RenderResponse } from '../shared/types';
import type { Finished } from './studio';

/**
 * Turns the illustrator's code into pictures, in the side panel: the background has nothing to draw with. The code runs in
 * the studio (studio.ts), and what comes out is cleaned. A big drawing becomes a picture of itself (hundreds of leaves are
 * slow to draw again on every scroll); a small one that moves stays a drawing.
 */
const SCENE_EDGE = 2560;
const ORNAMENT_EDGE = 1000;
const LOOK_EDGE = { background: 1400, ornament: 700 };
const GREY = '#9a9a9a';
const MOST_MOVING = 400_000;
const moves = (svg: string): boolean => /<animate|@keyframes/i.test(svg);

// ---- the studio
let studio: Promise<Window> | null = null;
let jobs = 0;
const waiting = new Map<number, (r: Finished) => void>();

function openStudio(): Promise<Window> {
  studio ??= new Promise((ready) => {
    const frame = document.createElement('iframe');
    frame.src = 'studio.html';
    frame.hidden = true;
    window.addEventListener('message', (e: MessageEvent<Finished>) => {
      if (e.source !== frame.contentWindow) return;
      if (e.data?.job === 0) ready(frame.contentWindow!);
      waiting.get(e.data?.job)?.(e.data);
    });
    document.body.append(frame);
  });
  return studio;
}

async function draw(program: string, id: string): Promise<Finished> {
  const room = await openStudio();
  const job = ++jobs;
  return new Promise((done) => {
    waiting.set(job, (r) => {
      waiting.delete(job);
      done(r);
    });
    room.postMessage({ job, program, id }, '*');
  });
}

// ---- pictures
function onto(img: HTMLImageElement, w: number, h: number, behind?: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  if (behind) {
    ctx.fillStyle = behind;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/** A frame round a wide and a tall box, a band along an edge, or buttons of several widths: whether it stretches and repeats well only shows in use. */
function inUse(img: HTMLImageElement, kind: 'frame' | 'band' | 'button'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = kind === 'frame' ? [1000, 460] : [1000, 160];
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  if (kind === 'band') {
    const wide = (w * 100) / h;
    for (let x = 0; x < canvas.width; x += wide) ctx.drawImage(img, x, 30, wide, 100);
    return canvas;
  }
  if (kind === 'button') {
    ctx.font = '600 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [x, wide, words] of [[20, 210, 'OK'], [260, 290, 'Sign in'], [580, 400, 'Read the story']] as const) {
      const end = 90;
      for (const [sx, sw, dx, dw] of [[0, w / 3, x, end], [w / 3, w / 3, x + end, wide - 2 * end], [(2 * w) / 3, w / 3, x + wide - end, end]]) ctx.drawImage(img, sx, 0, sw, h, dx, 35, dw, end);
      ctx.fillStyle = '#222';
      ctx.fillText(words, x + wide / 2, 35 + end / 2);
    }
    return canvas;
  }
  for (const [x, y, bw, bh] of [[30, 30, 600, 250], [690, 30, 260, 400]]) {
    ctx.fillStyle = '#fff8ec';
    ctx.fillRect(x + 14, y + 14, bw - 28, bh - 28);
    const corner = 70;
    const across = [[0, w / 4, x, corner], [w / 4, w / 2, x + corner, bw - 2 * corner], [(3 * w) / 4, w / 4, x + bw - corner, corner]];
    const down = [[0, h / 4, y, corner], [h / 4, h / 2, y + corner, bh - 2 * corner], [(3 * h) / 4, h / 4, y + bh - corner, corner]];
    across.forEach(([sx, sw, dx, dw], i) => down.forEach(([sy, sh, dy, dh], j) => (i === 1 && j === 1 ? undefined : ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh))));
  }
  return canvas;
}

async function render(msg: RenderMessage): Promise<RenderResponse> {
  const { svg, error } = await draw(msg.program, msg.id);
  if (typeof svg !== 'string') return { ok: false, error: String(error ?? 'It could not be drawn.') };
  const clean = cleanSvg(svg);
  if (!clean) return { ok: false, error: 'What it returned is not a well-formed SVG with shapes in it.' };
  const img = new Image();
  img.src = svgDataUrl(clean.svg);
  await img.decode();
  const long = Math.max(clean.w, clean.h);
  const sized = (edge: number): [number, number] => [Math.max(1, Math.round((clean.w * edge) / long)), Math.max(1, Math.round((clean.h * edge) / long))];
  const background = msg.kind === 'background';
  const { kind } = msg;
  const seen = kind === 'frame' || kind === 'band' || kind === 'button' ? inUse(img, kind) : onto(img, ...sized(LOOK_EDGE[kind]), GREY);
  const look = seen.toDataURL('image/jpeg', 0.85).split(',')[1];

  if (kind === 'ornament' && moves(clean.svg)) {
    const data = svgDataUrl(clean.svg);
    const still = clean.still ? svgDataUrl(clean.still) : undefined;
    if (data.length <= MOST_MOVING) return { ok: true, data, ...(still ? { still } : {}), w: clean.w, h: clean.h, look };
  }
  const [w, h] = sized(background ? SCENE_EDGE : Math.min(ORNAMENT_EDGE, long * 2));
  const canvas = onto(img, w, h);
  for (const q of [0.92, 0.85, 0.7, 0.5]) {
    const data = canvas.toDataURL('image/webp', q);
    if (data.length <= MAX_ART_DATA_CHARS) return { ok: true, data, w, h, look };
  }
  return { ok: false, error: 'It is too detailed to keep: draw less in it.' };
}

/** Only the extension's own background asks. */
export function setUpDrawing(): void {
  chrome.runtime.onMessage.addListener((msg: RenderMessage, sender, sendResponse) => {
    if (msg?.type !== 'ww:render' || sender.id !== chrome.runtime.id || sender.tab) return;
    render(msg).then(sendResponse, (e: unknown) => sendResponse({ ok: false, error: `It could not be shown: ${e instanceof Error ? e.message : String(e)}` } satisfies RenderResponse));
    return true;
  });
}
