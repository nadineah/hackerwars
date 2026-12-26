import './confirm.css';
import type { ConfirmSummary } from './external';

/**
 * The install confirmation. It is an extension-owned page, so a website cannot fake or auto-click it. Everything shown
 * comes from the (already re-validated) theme and is set with textContent, never as HTML.
 *
 * It is shown over the website's page (in=page) or, when that cannot be done, in a small window of its own. Over a page,
 * the page could try to cover it or make it see-through so a click meant for something else lands on Apply: Apply then
 * only works while the whole dialog is plainly visible, and only a moment after it became so.
 */
const app = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
const requestId = params.get('r') ?? '';
const key = params.get('k') ?? '';
const inPage = params.get('in') === 'page';
if (inPage) document.documentElement.classList.add('in-page');

const send = <T,>(msg: Record<string, unknown>) => chrome.runtime.sendMessage({ ...msg, requestId, key }) as Promise<T>;

// Over a page: a line kept open to the extension; when this goes unanswered (closed, or the page moved on), that is a no.
if (inPage) {
  const connect = () => chrome.runtime.connect({ name: `ww-confirm:${requestId}:${key}` }).onDisconnect.addListener(() => setTimeout(connect, 200));
  connect();
}

const close = () => (inPage ? void send({ type: 'ww:community:close' }) : window.close());

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

function done(text: string, ok: boolean) {
  app.replaceChildren(el('h1', ok ? 'Done' : 'Nothing changed'), el('p', text, ok ? undefined : 'error'));
  const b = el('button', 'Close', 'primary');
  b.onclick = close;
  app.append(b);
  b.focus();
  if (ok && inPage) setTimeout(close, 2500);
}

interface Guard {
  hold: (on: boolean) => void;
  /** Whether a click made at `at` (performance.now()) was on a dialog plainly visible then; asked a little after it. */
  clickCounts: (at: number) => Promise<boolean>;
}

/**
 * Apply works only while every part of the dialog (what it says, and the button) is wholly in view with nothing over it, from a
 * moment after it became so. The browser reports changes a little late, so a click is also looked at again just after:
 * if the dialog was covered at all shortly before the click, it does not count.
 */
const STEADY_MS = 700;
function onlyWhenSeen(watched: HTMLElement[], button: HTMLButtonElement, hint: HTMLElement): Guard {
  const hidden = new Set<Element>(watched); // (nothing counts as seen until the browser says so)
  let lastHidden = performance.now();
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const seen = () => hidden.size === 0 && performance.now() - lastHidden >= STEADY_MS;
  let cannotTell = false;
  const set = () => {
    button.disabled = cannotTell || busy || !seen();
    hint.hidden = !cannotTell && hidden.size === 0;
  };
  /** This browser cannot say whether something lies over the dialog: Apply stays off, and the window is the way. */
  const unsure = () => {
    cannotTell = true;
    hint.textContent = 'This browser cannot confirm this box is fully visible. Please use “Confirm in a separate window” below.';
  };
  try {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries as (IntersectionObserverEntry & { isVisible?: boolean })[]) {
          // wholly on screen (not scrolled partly out of view) and with nothing over it: a browser that cannot tell (no
          // isVisible) never turns Apply on here, and the separate window is offered instead
          if (typeof e.isVisible !== 'boolean') unsure();
          else if (e.intersectionRatio >= 0.99 && e.isVisible) hidden.delete(e.target);
          else hidden.add(e.target);
        }
        if (hidden.size) lastHidden = performance.now();
        set();
        clearTimeout(timer);
        timer = setTimeout(set, STEADY_MS + 20);
      },
      { threshold: [0, 0.5, 0.99, 1], trackVisibility: true, delay: 100 } as IntersectionObserverInit,
    );
    for (const w of watched) io.observe(w);
  } catch {
    unsure();
  }
  set();
  return {
    hold: (on) => {
      busy = on;
      set();
    },
    clickCounts: async (at) => {
      await new Promise((r) => setTimeout(r, 250));
      return !cannotTell && hidden.size === 0 && lastHidden <= at - STEADY_MS;
    },
  };
}

async function main() {
  const s = await send<ConfirmSummary | null>({ type: 'ww:community:get' });
  if (!s) return done('This request is no longer waiting for an answer.', false);

  const h = el('h1', s.update ? 'Update this theme?' : s.reenable ? 'Turn this theme back on?' : 'Apply this theme?');
  const site = el('p', `This will change how ${s.siteName} (${s.hostname}) looks in this browser.`, 'site');
  const dl = el('dl');
  const row = (k: string, v: string) => dl.append(el('dt', k), el('dd', v));
  row('Theme', `${s.title} · v${s.version}`);
  row('Creator', s.creator);
  row('Website', s.hostname);
  row('Pages', s.scope);
  row('License', s.license);
  row('Size', `${(s.cssBytes / 1000).toFixed(1)} KB of CSS`);
  row('From', s.origin);
  if (s.update) row('Replaces', `Your installed version ${s.update.from}`);
  const note = el('p', 'Themes are style sheets only. They cannot run scripts, read the page, or leave this site. Any design you currently use on this website is switched off and comes back if you remove the theme. You can turn it off any time from the Web Whimsy panel.', 'note');
  // A theme with JavaScript says so here, shows every line of it, and asks for a tick: applying installs the look,
  // and the script stays off until the person approves it in the panel (where it is shown again). Its text is put
  // in as text, never as markup.
  let agree: HTMLInputElement | null = null;
  const js = el('div', undefined, 'script-note');
  if (s.script) {
    note.textContent = (note.textContent ?? '').replace('Themes are style sheets only. They cannot run scripts, read the page, or leave this site.', 'Applying it installs the look. Its script stays switched off until you approve it in the Web Whimsy panel, where you are shown it again: it never runs before that.');
    const lines = s.script.code.split('\n');
    js.append(el('strong', 'This theme includes JavaScript (Interactive Effects).'));
    js.append(el('p', `What its maker says it does: ${s.script.about || 'nothing was said.'}`));
    if (s.script.siteCode) js.append(el('p', 'It asks to run inside the website’s own code, where it can use everything the site itself can.'));
    js.append(el('p', 'A script can read what is on this website’s pages and change them. Web Whimsy’s reviewers read and approved this exact script; that is a check, not a guarantee that it is safe.'));
    const d = el('details');
    d.append(el('summary', `Read the script (${lines.length} line${lines.length === 1 ? '' : 's'})`), el('pre', lines.map((l, i) => `${String(i + 1).padStart(4)}  ${l}`).join('\n'), 'script-code'));
    const lab = el('label', undefined, 'script-agree');
    agree = el('input');
    agree.type = 'checkbox';
    lab.append(agree, el('span', 'I know this theme includes JavaScript. It stays off until I approve it in the Web Whimsy panel.'));
    js.append(d, lab);
  }
  const err = el('p', '', 'error');
  const buttons = el('div', undefined, 'row');
  const yes = el('button', s.update ? 'Update theme' : 'Apply theme', 'primary');
  const no = el('button', 'Cancel');
  buttons.append(yes, no);
  const parts: HTMLElement[] = [h, site, dl, ...(s.script ? [js] : []), note, err, buttons];
  let guard: Guard = { hold: (on) => void (yes.disabled = on), clickCounts: async () => true };
  if (inPage) {
    const hint = el('p', 'Apply turns on once this box is fully in view, with nothing over it.', 'hint');
    const out = el('button', 'Confirm in a separate window instead', 'link');
    out.onclick = async () => {
      out.disabled = true;
      if (!(await send<boolean>({ type: 'ww:community:popout' }))) out.disabled = false;
    };
    parts.splice(parts.indexOf(buttons) + 1, 0, hint, out);
    // (what it says, each part wholly in view, and the button)
    guard = onlyWhenSeen([h, site, dl, note, yes], yes, hint);
  }
  app.replaceChildren(...parts);
  no.focus();

  const answer = async (approve: boolean) => {
    if (approve && agree && !agree.checked) {
      err.textContent = 'Tick the box about JavaScript first, or press Cancel.';
      return;
    }
    guard.hold(true);
    no.disabled = true;
    const r = await send<{ ok: boolean; message?: string } | null>({ type: 'ww:community:decide', approve });
    // (a theme with JavaScript: its look is on now; where its script is read again and approved is said here)
    if (approve && r?.ok) done(`${r.message ?? 'The theme is installed.'}${s.script ? ` Its script is not running. To turn it on, open the Web Whimsy panel on ${s.hostname}: it shows you the script and asks before anything runs.` : ''}`, true);
    else if (!approve) close();
    else {
      err.textContent = r?.message ?? 'Something went wrong.';
      guard.hold(false);
      no.disabled = false;
    }
  };
  yes.onclick = async (e) => {
    if (!e.isTrusted) return;
    const at = performance.now();
    guard.hold(true);
    if (await guard.clickCounts(at)) return void answer(true);
    guard.hold(false);
  };
  no.onclick = () => void answer(false);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !no.disabled) void answer(false);
  });
}
void main();
