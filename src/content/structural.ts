import { matchesOf, nameOf } from './designOff';

/**
 * For a follow-up edit about to give an element position, z-index, overflow, transform or the like: which of those
 * elements are containers whose change would move parts the user did not ask about. A large region, or a box that holds
 * positioned parts laid out against something outside it (position, transform, filter or contain on it would make it
 * their anchor, and overflow would clip them). Nothing is changed here; the background decides whether to ask.
 */
export function structuralRisks(selectors: string[], max = 3): string[] {
  const screen = innerWidth * innerHeight;
  const out: string[] = [];
  for (const sel of selectors.slice(0, 20)) {
    for (const el of matchesOf(sel, 10)) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const big = r.width * r.height >= screen * 0.2;
      // positioned parts inside it that are laid out against a box outside it now
      // (a header holds thousands of parts: the side panel was past the first 1500 in Google Docs')
      const held = Array.from(el.querySelectorAll('*'))
        .slice(0, 8000)
        .filter((d) => {
          const pos = getComputedStyle(d).position;
          if (pos !== 'absolute' && pos !== 'fixed') return false;
          const anchor = d instanceof HTMLElement ? d.offsetParent : null;
          return pos === 'fixed' || !anchor || !el.contains(anchor);
        })
        .filter((d) => {
          const q = d.getBoundingClientRect();
          return q.width > 8 && q.height > 8;
        });
      if (!big && !held.length) continue;
      const q = held[0]?.getBoundingClientRect();
      out.push(`${nameOf(el)} (${Math.round(r.width)}x${Math.round(r.height)}${big ? ', a large region' : ''}${held.length ? `; holds ${held.length} positioned part${held.length > 1 ? 's' : ''} laid out against the page, like ${nameOf(held[0])} ${Math.round(q!.width)}x${Math.round(q!.height)}` : ''})`);
      break;
    }
    if (out.length >= max) break;
  }
  return out;
}
