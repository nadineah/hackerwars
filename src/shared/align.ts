/**
 * Aligning an element's content. `text-align` alone often shows no change: a flex box (most buttons) places its
 * content with justify-content / align-items, a grid with justify-items, and an inline element is only as wide as its
 * own words, so there is nothing to align them in. These get what makes the alignment visible as well.
 */

export type Align = 'left' | 'center' | 'right' | 'justify';
export const ALIGNS: Align[] = ['left', 'center', 'right', 'justify'];

const FLEX: Record<Align, string> = { left: 'flex-start', center: 'center', right: 'flex-end', justify: 'space-between' };
const GRID: Record<Align, string> = { left: 'start', center: 'center', right: 'end', justify: 'stretch' };

/** The alignment a computed text-align shows ('start' and 'end' read left to right). */
export function alignOf(textAlign: string): Align {
  if (/center/.test(textAlign)) return 'center';
  if (/right|end/.test(textAlign)) return 'right';
  if (/justify/.test(textAlign)) return 'justify';
  return 'left';
}

/**
 * The declarations that align an element's content, from its computed `display` and `flex-direction`. own: the
 * element's edit (an inline element centred or put right before was made a block placed in its line: it is placed
 * again, or, back to the left, put back as it was).
 */
export function alignPatch(computed: Record<string, string>, a: Align, own: Record<string, string> = {}): Record<string, string | null> {
  const display = (computed.display ?? '').trim();
  const patch: Record<string, string | null> = { 'text-align': a };
  const inline = display.startsWith('inline');
  if (/flex$/.test(display)) {
    const column = /column/.test(computed['flex-direction'] ?? '');
    if (column) patch['align-items'] = a === 'justify' ? 'stretch' : FLEX[a];
    else patch['justify-content'] = FLEX[a];
  } else if (/grid$/.test(display)) {
    patch['justify-items'] = GRID[a];
  }
  const placed = own.width === 'fit-content';
  const toSide = a === 'center' || a === 'right';
  // back to the left (where an inline element sits anyway): the placement is taken away, its box as it was
  if (placed && !toSide) return { ...patch, display: null, width: null, 'margin-left': null, 'margin-right': null };
  if ((inline && toSide) || placed) {
    // as wide as its own content: it is placed in its line instead (as wide as it was, pushed to that side)
    if (inline) patch.display = display === 'inline' || display === 'inline-block' ? 'block' : display.replace('inline-', '');
    patch.width = 'fit-content';
    patch['margin-left'] = 'auto';
    patch['margin-right'] = a === 'right' ? '0' : 'auto';
  }
  return patch;
}
