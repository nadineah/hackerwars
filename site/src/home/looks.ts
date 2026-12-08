import { $, dress, el } from './dom';
import { prepare } from './mock';
import { fit, THEMES, type Theme } from './themes';

/** On a phone, instead of the side panel: the looks in a row, and the page as it usually is. */
const buttons = new Map<Theme | null, HTMLButtonElement>();

export function showLook(worn: Theme | null): void {
  for (const [t, b] of buttons) b.setAttribute('aria-pressed', String(t === worn));
}

export function setUpLooks(pick: (t: Theme | null) => void): void {
  for (const t of [null, ...THEMES]) {
    const face = el('i');
    if (t) dress(face, { 'background-image': `url("${fit(t).thumb}")` });
    const button = el('button', { attrs: { type: 'button' }, on: () => {
      showLook(t);
      pick(t);
    } }, face, el('span', { text: t?.short ?? 'Original' }));
    if (t) button.addEventListener('pointerdown', () => void prepare(t, true));
    buttons.set(t, button);
  }
  $('looks').replaceChildren(...buttons.values());
}
