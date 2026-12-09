import { $, all, calm, el, wait } from './dom';
import { editorView, editing, resetEdits, setUpEditor, startEditing } from './editor';
import { setUpLooks, showLook } from './looks';
import { gleam, prepare, wear } from './mock';
import { THEMES, type Theme } from './themes';
import { setTint } from './tint';
import { popOut, settle, spill } from './world';

/** The extension's side panel, as a demonstration: everything in it works, on the pretend website, with prepared looks. */
type Tab = 'chat' | 'page' | 'library' | 'history';
interface Message {
  from: 'you' | 'whimsy' | 'busy';
  text: string;
}
const SPILL_AFTER = 650;
/** The dots pulse three times (landing.css, .busy): when the last of them has landed, it answers. */
const THINKING_MS = 2 * 800 + 260 + 600 + 60;
const MELT_MS = 650;

let tab: Tab = 'chat';
let theme: Theme | null = null;
let on = false;
let pictures = true;
let chat: Message[] = [];
/** Which chat is open. */
let chatTheme: Theme | null = null;
/** The looks they picked, and when, the latest first. */
let past: { theme: Theme; at: number }[] = [];
const remember = (t: Theme): void => void (past = [{ theme: t, at: Date.now() }, ...past.filter((p) => p.theme !== t)]);
/** Whatever was started last is what counts: anything begun before it stops where it is. */
let turn = 0;

async function show(next: Theme, thinking?: () => Promise<void>): Promise<void> {
  const mine = ++turn;
  await Promise.all([prepare(next, pictures), thinking?.()]);
  if (mine !== turn) return;
  // first it answers; once its bubble is there in full, it happens
  let said: HTMLElement | null = null;
  if (thinking) {
    answer(next);
    said = tab === 'chat' && !editing() ? $('p-body').querySelector<HTMLElement>('.busy') : null;
    if (said) {
      melt(said, chat.at(-1)?.text ?? '');
      await wait(calm() ? 0 : MELT_MS - 75);
      if (mine !== turn) return;
    }
  }
  // (another theme starts in its own colours: features.ts)
  if (next !== theme) setTint(null);
  theme = next;
  on = true;
  wear(next, pictures);
  gleam();
  popOut(next);
  // (the bubble it just grew stays, if it is still there)
  render(!!said?.isConnected && tab === 'chat' && !editing());
  await wait(calm() ? 0 : SPILL_AFTER);
  if (mine === turn) void spill(next);
}

function answer(t: Theme): void {
  chat = [{ from: 'you', text: t.prompt }, { from: 'whimsy', text: pictures ? t.reply : `${t.reply} (Tick “Add images” and I’ll paint some pictures, too.)` }];
}

function ask(t: Theme): void {
  remember(t);
  chatTheme = t;
  chat = [{ from: 'you', text: t.prompt }, { from: 'busy', text: '' }];
  render();
  void show(t, () => wait(calm() ? 300 : THINKING_MS));
}

export function choose(t: Theme): void {
  remember(t);
  chatTheme = t;
  answer(t);
  void show(t);
}

function turnOn(yes: boolean): void {
  if (!theme) return;
  // (the switch moves at once, whatever is still being fetched)
  on = yes;
  if (yes) {
    render();
    return void show(theme);
  }
  turn++;
  setTint(null);
  wear(null, pictures);
  gleam();
  settle();
  render();
}

function usePictures(yes: boolean): void {
  pictures = yes;
  if (!theme || !on) return;
  const mine = turn;
  const t = theme;
  void prepare(t, yes).then(() => mine === turn && on && wear(t, pictures));
}

function startOver(): void {
  turn++;
  [theme, on, pictures, chat, chatTheme, tab] = [null, false, true, [], null, 'chat'];
  past = [];
  edit(false);
  resetEdits();
  wear(null, true);
  settle();
  render();
}

function edit(yes: boolean): void {
  startEditing(yes);
  render();
}

// ------------------------------------------------------------------------------------------ what it shows

const thumb = (t: Theme): HTMLElement => {
  const s = el('span', { cls: 'p-thumb' });
  s.style.backgroundImage = `url("${t.thumb}")`;
  return s;
};

function toggle(label: string): HTMLButtonElement {
  return el('button', { cls: 'p-switch', attrs: { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label }, on: () => turnOn(!on) }, el('i'));
}

function chatView(): HTMLElement[] {
  if (!chat.length) {
    const title = el('p', { cls: 'p-ask' });
    title.append('What should ', el('b', { text: 'this page' }), ' feel like?');
    return [title, ...THEMES.filter((t) => t.featured).map((t) => el('button', { cls: 'idea', attrs: { type: 'button' }, on: () => ask(t) }, thumb(t), el('span', { text: t.prompt })))];
  }
  if (chat.at(-1)?.from === 'busy') return [bubble(chat[0]), el('div', { cls: 'bubble assistant busy', attrs: { role: 'status', 'aria-label': 'Web Whimsy is working' } }, ...[0, 1, 2].map(() => el('i')))];
  return chat.map((m) => bubble(m));
}
const bubble = (m: Message): HTMLElement => el('div', { cls: `bubble ${m.from === 'you' ? 'user' : 'assistant'}`, text: m.text });

/** The dots melt into the answer: their bubble grows to fit it, as they fade out and it fades in. */
function melt(b: HTMLElement, text: string): void {
  const from = b.getBoundingClientRect();
  const dots = el('span', { cls: 'dots' }, ...b.children);
  const words = el('span', { cls: 'words', text });
  b.className = 'bubble assistant';
  b.removeAttribute('aria-label');
  b.replaceChildren(dots, words);
  const to = b.getBoundingClientRect();
  $('p-body').scrollTo({ top: 9999, behavior: calm() ? 'auto' : 'smooth' });
  if (calm()) return dots.remove();
  words.style.width = `${words.getBoundingClientRect().width}px`;
  b.style.overflow = 'hidden';
  const easing = 'cubic-bezier(.3, .8, .3, 1)';
  b.animate([{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${to.width}px`, height: `${to.height}px` }], { duration: MELT_MS, easing });
  dots.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MELT_MS * 0.7, easing: 'ease-out', fill: 'forwards' });
  words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MELT_MS, delay: MELT_MS * 0.5, easing: 'ease-out', fill: 'backwards' });
  void wait(MELT_MS * 1.5).then(() => {
    dots.remove();
    words.style.width = b.style.overflow = '';
  });
}

function composer(): HTMLElement[] {
  const box = el('input', { attrs: { type: 'checkbox', id: 'p-pictures' } });
  box.checked = pictures;
  box.addEventListener('change', () => usePictures(box.checked));
  const check = el('label', { cls: 'p-check' }, box, el('span', { text: 'Add images' }));
  if (chat.length) return [check, el('button', { cls: 'p-go', text: 'Try another idea ✦', attrs: { type: 'button' }, on: () => {
    chat = [];
    chatTheme = null;
    render();
  } })];
  return [check, el('p', { cls: 'p-fine', text: 'In the real thing, ask for anything.' })];
}

function pageView(): HTMLElement[] {
  if (!theme) return nothing('Nothing here yet', 'Designs for this page live here, and come back every time you visit.');
  return [
    el('span', { cls: 'p-label', text: 'On this page' }),
    el('div', { cls: 'p-item on' }, thumb(theme), el('span', { cls: 'p-item-words' }, el('b', { text: theme.name }), el('small', { text: on ? 'On' : 'Off' })), toggle(`${theme.name} on this page`)),
    el('p', { cls: 'p-note', text: on ? 'Switch it off to see the page as it usually is.' : 'It’s saved. Switch it back on any time.' }),
  ];
}

function libraryView(): HTMLElement[] {
  return [
    el('span', { cls: 'p-label', text: 'Your designs' }),
    el('div', { cls: 'p-grid' }, ...THEMES.map((t) => {
      const here = on && t === theme;
      return el('button', { cls: 'p-tile', attrs: { type: 'button', 'aria-pressed': String(here) }, on: () => choose(t) }, thumb(t), el('b', { text: t.name }), el('small', { text: here ? '✓ On now' : 'Use this one' }));
    })),
  ];
}

function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : 'A while ago';
}

const nothing = (title: string, text: string): HTMLElement[] => [el('div', { cls: 'p-empty' }, el('b', { text: title }), el('span', { text }), el('button', { cls: 'p-soft', text: 'Pick a look', attrs: { type: 'button' }, on: () => go('chat') }))];

function historyView(): HTMLElement[] {
  if (!past.length) return nothing('No chats yet', 'Pick a look, and it shows up here so you can come back to it.');
  return [
    el('span', { cls: 'p-label', text: 'Your chats' }),
    ...past.map(({ theme: t, at }) => el('button', { cls: 'p-item', attrs: { type: 'button' }, on: () => {
      chatTheme = t;
      answer(t);
      go('chat');
    } }, thumb(t), el('span', { cls: 'p-item-words' }, el('b', { text: t.name }), el('small', { text: ago(at) })))),
  ];
}

const VIEWS: Record<Tab, () => HTMLElement[]> = { chat: chatView, page: pageView, library: libraryView, history: historyView };

/** (keep: what is in the middle stays as it is) */
function render(keep = false): void {
  // what had the keyboard's attention keeps it, though it is made anew
  const buttons = () => all<HTMLElement>('button, input', $('panel'));
  const at = buttons().indexOf(document.activeElement as HTMLElement);
  const edits = editing();
  for (const b of all<HTMLButtonElement>('[data-tab]')) b.setAttribute('aria-selected', String(!edits && b.dataset.tab === tab));
  const main = $('p-switch');
  main.setAttribute('aria-checked', String(on));
  main.toggleAttribute('disabled', !theme);
  $('p-state').textContent = !theme ? 'Pick a look to begin' : on ? `${theme.name} is on` : `${theme.name} is off`;
  showLook(on ? theme : null);
  $('p-edit').setAttribute('aria-pressed', String(edits));
  $('p-over').hidden = !theme && !edits;
  const body = $('p-body');
  body.dataset.view = edits ? 'edit' : tab;
  if (!keep) body.replaceChildren(...(edits ? editorView() : VIEWS[tab]()));
  const foot: HTMLElement[] = edits ? [el('button', { cls: 'p-go', text: 'Done editing', attrs: { type: 'button' }, on: () => edit(false) })] : tab === 'chat' ? composer() : [];
  // a chat from before, whose look is not on the page now
  if (!edits && tab === 'chat' && chatTheme && chat.at(-1)?.from === 'whimsy' && !(on && theme === chatTheme)) {
    const t = chatTheme;
    foot.unshift(el('button', { cls: 'p-soft', text: 'Put this look on the page', attrs: { type: 'button' }, on: () => choose(t) }));
  }
  $('p-foot').replaceChildren(...foot);
  if (at >= 0 && !$('panel').contains(document.activeElement)) buttons()[at]?.focus({ preventScroll: true });
}

function go(to: Tab): void {
  tab = to;
  if (editing()) startEditing(false);
  render();
}

export function setUpPanel(): void {
  for (const b of all<HTMLButtonElement>('[data-tab]')) b.addEventListener('click', () => go(b.dataset.tab as Tab));
  $('p-switch').addEventListener('click', () => turnOn(!on));
  $('p-edit').addEventListener('click', () => edit(!editing()));
  $('p-over').addEventListener('click', startOver);
  setUpEditor(() => render());
  setUpLooks((t) => (t ? choose(t) : turnOn(false)));
  render();
}
