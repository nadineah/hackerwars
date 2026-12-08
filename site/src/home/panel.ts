import { $, all, calm, el, wait } from './dom';
import { editorView, editing, resetEdits, setUpEditor, startEditing } from './editor';
import { gleam, prepare, wear } from './mock';
import { THEMES, type Theme } from './themes';
import { settle, spill } from './world';

/** The extension's side panel, as a demonstration: everything in it works, on the pretend website, with prepared looks. */
type Tab = 'chat' | 'page' | 'library' | 'history';
interface Message {
  from: 'you' | 'whimsy' | 'busy';
  text: string;
}
const SPILL_AFTER = 1400;
const BUSY = ['Looking at the page…', 'Mixing colors…', 'Weaving magic…'];

let tab: Tab = 'chat';
let theme: Theme | null = null;
let on = false;
let pictures = true;
let chat: Message[] = [];
/** Which chat is open, and the ones made here. */
let chatTheme: Theme | null = null;
const made: Theme[] = [];
/** Whatever was started last is what counts: anything begun before it stops where it is. */
let turn = 0;

async function show(next: Theme, steps?: (mine: number) => Promise<void>): Promise<void> {
  const mine = ++turn;
  await Promise.all([prepare(next, pictures), steps?.(mine)]);
  if (mine !== turn) return;
  theme = next;
  on = true;
  wear(next, pictures);
  gleam();
  if (steps) answer(next);
  render();
  await wait(calm() ? 0 : SPILL_AFTER);
  if (mine === turn) void spill(next);
}

function answer(t: Theme): void {
  chat = [{ from: 'you', text: t.prompt }, { from: 'whimsy', text: pictures ? t.reply : `${t.reply} (Tick “Add images” and I’ll paint some pictures, too.)` }];
}

function ask(t: Theme): void {
  if (!made.includes(t)) made.unshift(t);
  chatTheme = t;
  chat = [{ from: 'you', text: t.prompt }, { from: 'busy', text: BUSY[0] }];
  render();
  void show(t, async (mine) => {
    for (const words of BUSY) {
      if (mine !== turn) return;
      chat = [chat[0], { from: 'busy', text: words }];
      if (tab === 'chat') renderChat();
      await wait(calm() ? 120 : 520);
    }
  });
}

export function choose(t: Theme): void {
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
  return chat.map((m) => el('div', { cls: `bubble ${m.from === 'you' ? 'user' : 'assistant'}${m.from === 'busy' ? ' busy' : ''}`, text: m.text }));
}
function renderChat(): void {
  $('p-body').replaceChildren(...chatView());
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
  return [check, el('p', { cls: 'p-fine', text: 'Pick an idea above. In the real extension, you can ask for anything.' })];
}

function pageView(): HTMLElement[] {
  if (!theme) return [el('div', { cls: 'p-empty' }, el('b', { text: 'Nothing here yet' }), el('span', { text: 'Designs for this page live here, and come back every time you visit.' }), el('button', { cls: 'p-soft', text: 'Pick a look', attrs: { type: 'button' }, on: () => go('chat') }))];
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

function historyView(): HTMLElement[] {
  const list = [...made, ...THEMES.filter((t) => !made.includes(t))];
  return [
    el('span', { cls: 'p-label', text: 'Your chats' }),
    ...list.map((t) => el('button', { cls: 'p-item', attrs: { type: 'button' }, on: () => {
      chatTheme = t;
      answer(t);
      go('chat');
    } }, thumb(t), el('span', { cls: 'p-item-words' }, el('b', { text: t.name }), el('small', { text: made.includes(t) ? 'Just now' : t.when })))),
  ];
}

const VIEWS: Record<Tab, () => HTMLElement[]> = { chat: chatView, page: pageView, library: libraryView, history: historyView };

function render(): void {
  // what had the keyboard's attention keeps it, though it is made anew
  const buttons = () => all<HTMLElement>('button, input', $('panel'));
  const at = buttons().indexOf(document.activeElement as HTMLElement);
  const edits = editing();
  for (const b of all<HTMLButtonElement>('[data-tab]')) b.setAttribute('aria-selected', String(!edits && b.dataset.tab === tab));
  const main = $('p-switch');
  main.setAttribute('aria-checked', String(on));
  main.toggleAttribute('disabled', !theme);
  $('p-state').textContent = !theme ? 'Pick a look to begin' : on ? `${theme.name} is on` : `${theme.name} is off`;
  $('p-edit').setAttribute('aria-pressed', String(edits));
  $('p-over').hidden = !theme && !edits;
  const body = $('p-body');
  body.dataset.view = edits ? 'edit' : tab;
  body.replaceChildren(...(edits ? editorView() : VIEWS[tab]()));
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
  setUpEditor(render);
  render();
}
