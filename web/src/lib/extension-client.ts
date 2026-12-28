import { PROTOCOL, isExtError, type ExtRequest, type ExtResponse, type InstalledTheme, type PingResponse } from '../../../theme-core/src';

/**
 * Browser-side helper for talking to the Web Whimsy extension. Runs only in the visitor's browser.
 * It never assumes success: every call has a timeout, and "no extension" is a normal, handled outcome.
 */

interface ChromeRuntime {
  sendMessage: (id: string, msg: unknown, cb: (r: unknown) => void) => void;
  lastError?: { message?: string };
}
const runtime = (): ChromeRuntime | null => {
  const c = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome;
  return c?.runtime && typeof c.runtime.sendMessage === 'function' ? c.runtime : null;
};

/**
 * True if a web page can talk to an extension here now. Chrome gives a page that way only once an extension that
 * names this website is installed, and only to pages loaded after that: without it, this is false in Chrome too.
 */
export const canMessageExtensions = (): boolean => runtime() !== null;

/** True in a Chromium-based browser (Chrome, Edge, Brave, Arc, Opera), with or without the extension. */
export function isChromium(): boolean {
  const nav = (globalThis as { navigator?: { userAgent?: string; userAgentData?: { brands?: { brand: string }[] } } }).navigator;
  if (nav?.userAgentData?.brands?.some((b) => /chromium/i.test(b.brand))) return true;
  const ua = nav?.userAgent ?? '';
  // (Chrome on an iPhone is "CriOS": Safari underneath, no extensions; Firefox and Safari never say "Chrome/")
  return /\b(Chrome|Chromium)\//.test(ua) && !/\b(CriOS|FxiOS|EdgiOS)\//.test(ua);
}

export async function sendToExtension(extensionId: string, msg: ExtRequest, timeoutMs = 4000): Promise<ExtResponse | { ok: false; code: 'timeout' | 'no-extension'; message: string }> {
  const rt = runtime();
  if (!rt) return { ok: false, code: 'no-extension', message: 'This browser cannot talk to extensions from a web page.' };
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, code: 'timeout', message: 'The extension did not answer in time.' }), timeoutMs);
    try {
      rt.sendMessage(extensionId, msg, (response) => {
        clearTimeout(timer);
        // lastError is set when the extension is not installed / not reachable from this origin.
        if (rt.lastError) {
          void rt.lastError.message; // reading it clears the "unchecked runtime.lastError" warning
          resolve({ ok: false, code: 'no-extension', message: 'The Web Whimsy extension was not found.' });
        } else if (response && typeof response === 'object') {
          resolve(response as ExtResponse);
        } else {
          resolve({ ok: false, code: 'timeout', message: 'The extension gave an empty answer.' });
        }
      });
    } catch (e) {
      clearTimeout(timer);
      resolve({ ok: false, code: 'no-extension', message: e instanceof Error ? e.message : 'Could not reach the extension.' });
    }
  });
}

/**
 * "I installed it: check again", pressed by the person: it is seen to look (a moment at least), and where the page
 * cannot talk to extensions yet it is loaded again, the only way a newly installed extension is ever found (see
 * canMessageExtensions). Gives false when the page is being loaded again.
 */
export async function lookAgain(): Promise<boolean> {
  await new Promise((r) => setTimeout(r, 800));
  if (canMessageExtensions() || !isChromium()) return true;
  (globalThis as { location?: { reload(): void } }).location?.reload();
  return false;
}

export type Detection =
  | { found: true; extensionId: string; ping: PingResponse }
  | { found: false; reason: 'unsupported-browser' | 'not-configured' | 'not-installed' | 'incompatible'; message: string };

/** Tries each configured extension id and returns the first that answers a valid ping. */
export async function detectExtension(extensionIds: string[]): Promise<Detection> {
  // (the owner, 2026-12-28: Chrome without the extension was told to use a Chromium-based browser)
  if (!canMessageExtensions()) {
    return isChromium()
      ? { found: false, reason: 'not-installed', message: 'The Web Whimsy extension was not found in this browser.' }
      : { found: false, reason: 'unsupported-browser', message: 'Use a Chromium-based browser (Chrome, Edge, Brave, Arc) to apply themes.' };
  }
  if (extensionIds.length === 0) return { found: false, reason: 'not-configured', message: 'This site is not configured with an extension id yet.' };
  for (const id of extensionIds) {
    const r = await sendToExtension(id, { type: 'whimsyweb:ping', protocol: PROTOCOL }, 2500);
    if (r.ok && 'extensionVersion' in r) {
      if (r.protocol !== PROTOCOL) return { found: false, reason: 'incompatible', message: 'Your extension speaks a different version. Please update it.' };
      return { found: true, extensionId: id, ping: r };
    }
  }
  return { found: false, reason: 'not-installed', message: 'The Web Whimsy extension was not detected in this browser.' };
}

export async function fetchInstalled(extensionId: string): Promise<InstalledTheme[]> {
  const r = await sendToExtension(extensionId, { type: 'whimsyweb:installed', protocol: PROTOCOL });
  return r.ok && 'themes' in r && !('state' in r) ? r.themes : [];
}

export { isExtError };
