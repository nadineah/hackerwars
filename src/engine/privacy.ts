/**
 * When a screenshot may leave the device (spec §12.5). The answer is no unless everything says yes: the person agreed
 * to screenshots going to that provider, the tab is the session's own and is showing, the window is not private, and
 * the page is not one that plainly holds private things. Typed text is masked before any capture; masking is not
 * proof that nothing personal is in the picture, which is why sign-in, payment, mail and message pages are skipped
 * outright.
 */

const SENSITIVE_PATH = /(^|[/._-])(login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth|sso|password|passwd|2fa|mfa|verify|checkout|payment|payments|billing|pay|wallet|bank|banking|invoice|account|accounts|security|privacy|inbox|mail|messages?|dm|direct|chat|conversations?|compose|medical|health|patient|tax|admin)([/._-]|$)/i;
const SENSITIVE_HOST = /(^|\.)(mail\.|accounts\.|login\.|auth\.|id\.|secure\.|pay\.|checkout\.|banking\.|bank\.|webmail\.|outlook\.|messages\.|messenger\.|web\.whatsapp\.|teams\.|health\.|my\.)/i;

/** Is this address one a screenshot is never taken of? (Only the address is looked at here; the page checks its fields.) */
export function sensitiveAddress(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'not a web page';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'not a web page';
  if (SENSITIVE_HOST.test(`${u.hostname}.`)) return 'a sign-in, mail, message or payment site';
  if (SENSITIVE_PATH.test(u.pathname)) return 'a sign-in, account, message or payment page';
  return null;
}

export interface CaptureGate {
  consent: boolean;
  incognito: boolean;
  /** The tab is the one in front of its window. */
  active: boolean;
  /** The tab's address now, and the site the session is for. */
  url: string;
  sessionOrigin: string;
  /** What the page itself found (a password or card field showing, …), or null. */
  pageSays: string | null;
}

/** null: a screenshot may be taken and sent; otherwise why not. */
export function captureRefusal(g: CaptureGate): string | null {
  if (!g.consent) return 'screenshots for review are switched off';
  if (g.incognito) return 'private windows are never photographed';
  if (!g.active) return 'the tab is not showing';
  let origin = '';
  try {
    origin = new URL(g.url).origin;
  } catch {
    return 'the tab is not on a web page';
  }
  if (!g.sessionOrigin || origin !== g.sessionOrigin) return 'the tab is on another site now';
  const address = sensitiveAddress(g.url);
  if (address) return `this looks like ${address}`;
  if (g.pageSays) return g.pageSays;
  return null;
}
