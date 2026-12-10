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
const waiting = new Map<number, (r: { ok: boolean; svg?: string; error?: string }) => void>();
window.addEventListener('message', (e: MessageEvent) => {
  if (e.source !== frame.contentWindow) return;
  const r = e.data as { id: number; ok: boolean; svg?: string; error?: string };
  waiting.get(r?.id)?.(r);
  waiting.delete(r?.id);
});

// one script at a time, so each one's time starts when it does (not while it waits behind another)
let chain: Promise<void> = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'ww:sandbox:generate' || sender.id !== chrome.runtime.id) return;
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
      }, GENERATE_LIMITS.ms + 3000);
      waiting.set(id, (r) => {
        clearTimeout(timer);
        sendResponse(r);
        finished();
      });
      frame.contentWindow?.postMessage({ id, code: String(msg.code ?? '') }, '*');
    });
  });
  return true;
});
