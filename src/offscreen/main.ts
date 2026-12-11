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
