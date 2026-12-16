import { $, all, el } from './dom';
import { wearing } from './mock';
import { labels, note } from './showcase';

/** Which card's picture is shown larger. */
let at = 0;

/** A card's picture, larger. */
export function enlarge(i: number): void {
  const box = $<HTMLDialogElement>('lightbox');
  const cards = all('.card .shot');
  at = (i + cards.length) % cards.length;
  const { theme } = wearing();
  const shot = cards[at].cloneNode(true) as HTMLElement;
  const frame = $('lightbox-shot');
  frame.replaceChildren(shot);
  // it wears what the pretend website wears
  frame.style.cssText = $('mock').style.cssText;
  frame.dataset.look = theme?.id ?? 'plain';
  frame.toggleAttribute('data-pictures', $('mock').hasAttribute('data-pictures'));
  const [name, about] = labels(theme, at);
  const title = $('lightbox-name');
  title.textContent = theme ? `${name}, in ${about}` : name;
  // the word under the card's picture, which a phone has no room for on the card itself
  const word = note(theme, at);
  if (word) title.append(' ', el('small', { cls: 'lightbox-note', text: word }));
  if (!box.open) box.showModal();
}
export function setUpLightbox(): void {
  const box = $<HTMLDialogElement>('lightbox');
  box.addEventListener('click', (e) => {
    if (e.target === box) box.close();
  });
  $('lightbox-close').addEventListener('click', () => box.close());
  // the chevrons (and the arrow keys) go through the cards' pictures, round and round
  $('lightbox-prev').addEventListener('click', () => enlarge(at - 1));
  $('lightbox-next').addEventListener('click', () => enlarge(at + 1));
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') enlarge(at - 1);
    else if (e.key === 'ArrowRight') enlarge(at + 1);
  });
}
