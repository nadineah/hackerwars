/**
 * The offscreen document (public/offscreen.html): it holds the sandbox page in a frame, because the background cannot
 * hold a page. The background asks it to run a picture generator; it passes the script to the sandbox and the SVG back.
 * If the sandbox does not answer in time, the frame is made again.
 */
import { GENERATE_LIMITS } from '../sandbox/worker';

let frame: HTMLIFrameElement;
let ready: Promise<void>;
const makeFrame = () => {
  frame?.remove();
  frame = document.createElement('iframe');
  frame.src = 'sandbox.html';
  ready = new Promise((r) => frame.addEventListener('load', () => r(), { once: true }));
  document.body.append(frame);
};
makeFrame();

let next = 0;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const waiting = new Map<number, (r: any) => void>();
window.addEventListener('message', (e: MessageEvent) => {
  if (e.source !== frame.contentWindow) return;
  const r = e.data as { id: number; ok: boolean };
  waiting.get(r?.id)?.(r);
  waiting.delete(r?.id);
});

// one script at a time, so each one's time starts when it does (not while it waits behind another)
let chain: Promise<void> = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const isDesign = msg?.type === 'ww:sandbox:design';
  if ((msg?.type !== 'ww:sandbox:generate' && !isDesign) || sender.id !== chrome.runtime.id) return;
  // only the extension's own worker and pages ask: never a page's content script
  if (sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  // (a design run may be given a little longer; the sandbox holds it to its own ceiling)
  const ms = isDesign ? Math.min(8000, Math.max(500, Number(msg.ms) || 4000)) : GENERATE_LIMITS.ms;
  const id = ++next;
  chain = chain.then(async () => {
    await ready;
    await new Promise<void>((finished) => {
      // the sandbox stops a long script itself; this is the last resort if the sandbox itself stops answering
      const timer = setTimeout(() => {
        waiting.delete(id);
        makeFrame();
        sendResponse({ ok: false, error: 'The picture generator did not answer and was restarted.' });
        finished();
      }, ms + (isDesign ? 20_000 : 3000));
      waiting.set(id, (r) => {
        clearTimeout(timer);
        sendResponse(r);
        finished();
      });
      frame.contentWindow?.postMessage(isDesign ? { id, kind: 'design', job: msg.job, ms, memoryMb: Number(msg.memoryMb) || undefined } : { id, code: String(msg.code ?? '') }, '*');
    });
  });
  return true;
});

/**
 * A drawn picture (cleaned SVG) as a small JPEG on a colour, for the design engine's designer to look at. An SVG shown
 * as an image runs nothing and loads nothing; the background has no canvas that can draw one, so it is done here.
 */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'ww:render' || sender.id !== chrome.runtime.id) return;
  if (sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  const svg = String(msg.svg ?? '');
  const bg = /^#[0-9a-f]{3,8}$/i.test(String(msg.bg ?? '')) ? String(msg.bg) : '#ffffff';
  const img = new Image();
  const done = (data: string | null) => sendResponse({ data });
  const timer = setTimeout(() => done(null), 5000);
  img.onload = () => {
    clearTimeout(timer);
    try {
      const w0 = img.naturalWidth || 300, h0 = img.naturalHeight || 300;
      const k = 512 / Math.max(w0, h0);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w0 * k));
      canvas.height = Math.max(1, Math.round(h0 * k));
      const ctx = canvas.getContext('2d');
      if (!ctx) return done(null);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL('image/jpeg', 0.85).split(',')[1] ?? null);
    } catch {
      done(null);
    }
  };
  img.onerror = () => {
    clearTimeout(timer);
    done(null);
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return true;
});
