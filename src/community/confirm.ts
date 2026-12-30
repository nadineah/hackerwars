import './confirm.css';
import type { ConfirmCollection, ConfirmSummary } from './external';
import { scriptPageHtml } from '../shared/scriptPage';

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
/** The heading with a close button beside it (the same as Cancel), in a row of their own: nothing lies over the heading. */
function headed(h: HTMLElement, cancel: HTMLButtonElement): HTMLElement {
  const shut = el('button', '×', 'close');
  shut.type = 'button';
  shut.title = 'Close';
  shut.setAttribute('aria-label', 'Close');
  shut.onclick = () => cancel.click();
  const head = el('div', undefined, 'head');
  head.append(h, shut);
  return head;
}

const STEADY_MS = 700;
function onlyWhenSeen(watched: HTMLElement[], button: HTMLButtonElement, hint: HTMLElement, stuck?: () => void): Guard {
  const hidden = new Set<Element>(watched); // (nothing counts as seen until the browser says so)
  // Wholly in view, yet the browser does not confirm that nothing lies over it: after a moment of that, `stuck` (when
  // one is given) is called once. Not used now: what kept Apply off on 2026-12-29 was the switched-off button's own
  // see-through look (confirm.css), and moving to a separate window by itself confused.
  const inView = new Set<Element>();
  let stuckTimer: ReturnType<typeof setTimeout> | undefined;
  let saidStuck = false;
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
          if (e.intersectionRatio >= 0.99) inView.add(e.target);
          else inView.delete(e.target);
          if (typeof e.isVisible !== 'boolean') unsure();
          else if (e.intersectionRatio >= 0.99 && e.isVisible) hidden.delete(e.target);
          else hidden.add(e.target);
        }
        clearTimeout(stuckTimer);
        if (stuck && !saidStuck && hidden.size > 0 && inView.size === watched.length) {
          stuckTimer = setTimeout(() => {
            if (saidStuck || hidden.size === 0 || inView.size !== watched.length) return;
            saidStuck = true;
            stuck();
          }, 1500);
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

/**
 * A collection: every theme of it in a list, each ticked or not, and one Apply for the ticked ones. Ticked to begin
 * with: what is not installed and on already, one theme for each website (the first), and on a free account no more
 * new themes than it may still take.
 */
function collection(s: ConfirmCollection) {
  document.documentElement.classList.add('many');
  const h = el('h1', 'Apply this collection?');
  const intro = el('p', undefined, 'site');
  intro.append(el('strong', s.title), el('span', ` by ${s.creator} · ${s.items.length} ${s.items.length === 1 ? 'theme' : 'themes'}`, 'by'));
  const list = el('ul', undefined, 'themes');
  const boxes = new Map<string, HTMLInputElement>();
  const sites = new Set<string>();
  let free = s.left ?? Infinity;
  for (const item of s.items) {
    const li = el('li');
    const lab = el('label');
    const box = el('input');
    box.type = 'checkbox';
    if (item.state === 'had') {
      box.checked = true;
      box.disabled = true;
    } else {
      // (a theme had before, in any version, is not another theme: only new ones use up a free account's themes)
      const fits = item.state !== 'new' || free > 0;
      box.checked = !sites.has(item.hostname) && fits;
      if (box.checked && item.state === 'new') free--;
      boxes.set(item.themeId, box);
    }
    if (box.checked) sites.add(item.hostname);
    const words = el('span', undefined, 'words');
    words.append(el('strong', item.title), el('span', `${item.siteName} · ${item.scope}`, 'where'));
    const tags = el('span', undefined, 'tags');
    if (item.state !== 'new') tags.append(el('span', item.state === 'had' ? 'Installed' : item.state === 'update' ? 'Update' : 'Switched off', 'tag'));
    if (item.changed) tags.append(el('span', 'Replaces your changes', 'tag'));
    if (item.script) tags.append(el('span', 'JavaScript', 'tag js'));
    lab.append(box, words, tags);
    li.append(lab);
    if (item.script) {
      const lines = item.script.code.split('\n');
      const d = el('details');
      d.append(el('summary', `Read its script (${lines.length} line${lines.length === 1 ? '' : 's'})`), el('p', `What its maker says it does: ${item.script.about || 'nothing was said.'}${item.script.siteCode ? ' It asks to run inside the website’s own code.' : ''}`), el('pre', lines.map((l, i) => `${String(i + 1).padStart(4)}  ${l}`).join('\n'), 'script-code'));
      li.append(d);
    }
    list.append(li);
  }
  const limit = el('p', '', 'note');
  const twice = el('p', '', 'hint');
  // (said, not asked with a tick: the approval that counts is the panel's, beside the script. Owner, 2026-12-28)
  const scripted = s.items.some((i) => i.script && i.state !== 'had');
  const js = el('p', 'Some of these themes include JavaScript. Applying installs their look only: each script stays off until you approve it in the Web Whimsy panel.', 'script-note');
  const note = el('p', `Each theme changes its own website only.${s.dropped ? ` ${s.dropped} of its themes cannot be used by this version of the extension and ${s.dropped === 1 ? 'is' : 'are'} left out.` : ''}`, 'hint');
  const err = el('p', '', 'error');
  const buttons = el('div', undefined, 'row');
  const yes = el('button', 'Apply', 'primary');
  const no = el('button', 'Cancel');
  buttons.append(yes, no);

  const picked = () => s.items.filter((i) => boxes.get(i.themeId)?.checked);
  const count = () => {
    const now = picked();
    yes.textContent = now.length ? `Apply ${now.length} ${now.length === 1 ? 'theme' : 'themes'}` : 'Apply';
    yes.dataset.none = now.length ? '' : '1';
    // what a free account may still take, and what happens to the rest
    const fresh = now.filter((i) => i.state === 'new').length;
    limit.hidden = s.left === null;
    if (s.left !== null) limit.textContent = `Your free account can take ${s.left} more ${s.left === 1 ? 'theme' : 'themes'}${fresh > s.left ? `, and ${fresh} new ones are ticked: the first ${s.left} will be applied. Web Whimsy Plus has no such limit.` : '. Themes you had before do not count, nor do accessibility themes.'}`;
    // two for one website: both are installed, and the lower one is the one that is on
    const seen = new Set<string>();
    const doubled = new Set<string>();
    for (const i of now) (seen.has(i.hostname) ? doubled : seen).add(i.hostname);
    const names = s.items.filter((i) => doubled.has(i.hostname)).map((i) => i.siteName);
    twice.hidden = doubled.size === 0;
    twice.textContent = doubled.size ? `More than one ticked theme is for ${[...new Set(names)].join(' and ')}: the lower one in the list will be the one that is on.` : '';
    js.hidden = !now.some((i) => i.script);
  };
  for (const box of boxes.values()) box.addEventListener('change', () => (count(), settle()));

  const parts: HTMLElement[] = [headed(h, no), intro, list, limit, twice, ...(scripted ? [js] : []), note, err, buttons];
  let guard: Guard = { hold: (on) => void (yes.disabled = on), clickCounts: async () => true };
  let held = false;
  // (nothing ticked: Apply is off whatever else holds)
  const settle = () => {
    if (!held && !inPage) yes.disabled = !picked().length;
  };
  if (inPage) {
    const hint = el('p', 'Apply turns on when this whole box is in view.', 'hint');
    const out = el('button', 'Confirm in a separate window instead', 'link');
    out.onclick = async () => {
      out.disabled = true;
      if (!(await send<boolean>({ type: 'ww:community:popout' }))) out.disabled = false;
    };
    parts.push(hint, out);
    // (the heading at its top and the button at its bottom: both wholly in view means all of it is)
    guard = onlyWhenSeen([h, intro, list, yes], yes, hint);
  }
  app.replaceChildren(...parts);
  count();
  settle();
  no.focus();

  const answer = async (approve: boolean) => {
    const now = picked();
    const missing = approve && !now.length ? 'Tick at least one theme, or press Cancel.' : '';
    if (missing) {
      err.textContent = missing;
      guard.hold(false);
      return;
    }
    err.textContent = '';
    held = true;
    guard.hold(true);
    no.disabled = true;
    for (const box of boxes.values()) box.disabled = true;
    if (approve) yes.textContent = 'Applying…';
    const r = await send<{ ok: boolean; message?: string } | null>({ type: 'ww:community:decide', approve, picked: now.map((i) => i.themeId) });
    if (!approve) return close();
    // (some applied and some not is still done: what became of each is listed on the website's page)
    if (r?.ok) return done(`${r.message ?? 'Installed.'}${now.some((i) => i.script) ? ' Scripts are not running: open the Web Whimsy panel on a theme’s website to read and approve its script.' : ''}`, true);
    done(r?.message ?? 'Something went wrong.', false);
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

async function main() {
  const s = await send<ConfirmSummary | ConfirmCollection | null>({ type: 'ww:community:get' });
  if (!s) return done('This request is no longer waiting for an answer.', false);
  if ('kind' in s) return collection(s);

  const h = el('h1', s.update ? 'Update this theme?' : s.reenable ? 'Turn this theme back on?' : 'Apply this theme?');
  // (a website whose name is its address is named once)
  const site = el('p', `This will change how ${s.siteName === s.hostname ? s.hostname : `${s.siteName} (${s.hostname})`} looks in this browser.`, 'site');
  const dl = el('dl');
  const row = (k: string, v: string) => dl.append(el('dt', k), el('dd', v));
  // (only what a person decides by: the owner, 2026-12-28. The website is in the sentence above; the licence is the
  // same for every theme; the address the request came from is always our own)
  row('Theme', `${s.title} · v${s.version}`);
  row('Creator', s.creator);
  row('Pages', s.scope);
  row('Size', `${(s.cssBytes / 1000).toFixed(1)} KB of CSS`);
  if (s.update) row('Replaces', `Your installed version ${s.update.from}${s.changed ? ', and the changes you made to it' : ''}`);
  else if (s.changed) row('Replaces', 'The changes you made to this theme');
  // (said of this theme, not of all themes: a theme can have a script since 2026-12-26, and this one says so below when it has)
  const what = s.script
    ? 'The script doesn’t run until you approve it in the extension.'
    : '';
  // (that a design of the person's own is switched off is said when it happens, in the answer after applying)
  const note = el('p', what, 'note');
  // A theme with JavaScript says so here and shows every line of it: applying installs the look, and the script
  // stays off until the person approves it in the panel (where it is shown again). Its text is put in as text, never
  // as markup. (No tick is asked for: it granted nothing. Owner, 2026-12-28)
  const js = el('div', undefined, 'script-box');
  if (s.script) {
    const lines = s.script.code.split('\n');
    js.append(el('strong', 'This theme includes JavaScript (Interactive Effects).'));
    const says = el('p');
    says.append(el('strong', 'What its creator says: '), s.script.about || 'nothing was said.');
    js.append(says);
    if (s.script.siteCode) js.append(el('p', 'It asks to run inside the website’s own code, where it can use everything the site itself can.'));
    // (the warning, on its own light yellow ground, apart from what the script does)
    js.append(el('p', 'A script can read what is on this website’s pages and change them. Web Whimsy’s reviewers read and approved this exact script; that is a check, not a guarantee that it is safe.', 'script-note'));
    // (the whole script in a tab of its own, on Web Whimsy's page for reading one: in this narrow box nobody could
    // read it. Owner, 2026-12-28)
    const code = s.script.code;
    const read = el('button', `Read the script (${lines.length} line${lines.length === 1 ? '' : 's'}) in a new tab`, 'link');
    read.type = 'button';
    read.addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([scriptPageHtml({ code, title: s.title, about: s.script?.about, reviewed: true })], { type: 'text/html;charset=utf-8' }));
      void chrome.tabs.create({ url }).catch(() => window.open(url, '_blank', 'noopener'));
    });
    js.append(read);
  }
  const err = el('p', '', 'error');
  const buttons = el('div', undefined, 'row');
  const yes = el('button', s.update ? 'Update theme' : 'Apply theme', 'primary');
  const no = el('button', 'Cancel');
  buttons.append(yes, no);
  // The middle scrolls by itself: the heading, the website and the buttons stay in view however long it is. (Apply
  // stayed off for good when the dialog was taller than its frame: every part had to be in view at once. Owner,
  // 2026-12-29: "nothing should be over it".)
  const mid = el('div', undefined, 'mid');
  mid.append(dl, ...(s.script ? [js, note] : []));
  const parts: HTMLElement[] = [headed(h, no), site, mid, err, buttons];
  let guard: Guard = { hold: (on) => void (yes.disabled = on), clickCounts: async () => true };
  if (inPage) {
    const hint = el('p', 'Apply turns on when this whole box is in view.', 'hint');
    const out = el('button', 'Confirm in a separate window instead', 'link');
    out.onclick = async () => {
      out.disabled = true;
      if (!(await send<boolean>({ type: 'ww:community:popout' }))) out.disabled = false;
    };
    parts.splice(parts.indexOf(buttons) + 1, 0, hint, out);
    // (what it is and for which website, and the button, each wholly in view with nothing over it; the details
    // between them scroll)
    guard = onlyWhenSeen([h, site, yes], yes, hint);
  }
  app.replaceChildren(...parts);
  no.focus();

  const answer = async (approve: boolean) => {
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
