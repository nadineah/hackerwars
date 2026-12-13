// Contrast of every palette's key pairs (WCAG ratio). Words need 4.5, large words and controls 3.
//   node check-palettes.mjs
import { contrast } from './color.mjs';
import { tokens } from './palette.mjs';
import { PALETTES } from './palettes.mjs';

let bad = 0;
for (const p of PALETTES) {
  for (const [mode, c] of [['light', p.light], ['dusk', p.dusk]]) {
    if (!c) continue;
    const T = tokens(c, mode === 'dusk');
    const pairs = [
      ['ink on page', T.ink, T.page, 7], ['ink on paper', T.ink, T.paper, 7], ['muted on page', T.muted, T.page, 4.5],
      ['link on page', T.link, T.page, 4.5], ['words on accent', T.accentInk, T.accent, 4.5], ['accent on page', T.accent, T.page, 3],
      ['ink on hover', T.ink, T.hover, 7], ['chip on', T.chipOnInk, T.chipOn, 4.5], ['tooltip', T.tooltipInk, T.tooltip, 4.5],
    ];
    const out = pairs.map(([n, a, b, need]) => { const r = contrast(a, b); if (r < need) bad++; return `${r < need ? '!!' : ''}${n} ${r.toFixed(1)}`; });
    console.log(`${p.slug.padEnd(15)} ${mode.padEnd(5)} ${out.join(' | ')}`);
  }
}
console.log(bad ? `${bad} pairs below their need` : 'all pairs pass');
