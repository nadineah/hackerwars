import { $, all, el } from './dom';
import { wearing } from './mock';
import { labels, note } from './showcase';

/** A card's picture, larger. */
export function enlarge(i: number): void {
  const box = $<HTMLDialogElement>('lightbox');
  const { theme } = wearing();
  const shot = all('.card .shot')[i].cloneNode(true) as HTMLElement;
  const frame = $('lightbox-shot');
  frame.replaceChildren(shot);
  // it wears what the pretend website wears
  frame.style.cssText = $('mock').style.cssText;
  frame.dataset.look = theme?.id ?? 'plain';
  frame.toggleAttribute('data-pictures', $('mock').hasAttribute('data-pictures'));
  const [name, about] = labels(theme, i);
  const title = $('lightbox-name');
  title.textContent = theme ? `${name}, in ${about}` : name;
  // the word under the card's picture, which a phone has no room for on the card itself
  const word = note(theme, i);
  if (word) title.append(' ', el('small', { cls: 'lightbox-note', text: word }));
  box.showModal();
}
export function setUpLightbox(): void {
  const box = $<HTMLDialogElement>('lightbox');
  box.addEventListener('click', (e) => {
    if (e.target === box) box.close();
  });
  $('lightbox-close').addEventListener('click', () => box.close());
}
