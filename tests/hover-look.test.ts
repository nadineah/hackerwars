// Hover looks: the latest change wins between the panel and Claude's rules, a normal change keeps a hover effect,
// and "No hover effect" pins what changes to its normal value.
import { compileEdits, upsertEdit, type EditBase, type VisualEdit } from '../src/shared/edits';
import { hoverChanges, keepHover, noHoverPatch, shiftedHover, withoutRuleProps, type Looks } from '../src/shared/hoverLook';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const base: EditBase = { target: { selectors: ['#b'], tag: 'button' }, label: 'Button', origin: 'site' };
const withRules = (rules: VisualEdit['rules']): VisualEdit => ({ id: 'eabcdef', target: base.target, label: 'Button', origin: 'site', css: {}, rules, updatedAt: 1, by: 'claude' });

// ---- the latest change wins
{
  const { edits } = upsertEdit([withRules([{ selector: '&:hover', css: { 'background-color': 'pink', color: 'white' } }])], { ...base, editId: 'eabcdef' }, { 'background-color': 'blue' }, { slot: 'hover' });
  ok('a hover change in the panel is saved', same(edits[0].hover, { 'background-color': 'blue' }), edits[0]);
  ok('and takes that property out of Claude’s &:hover rule', same(edits[0].rules, [{ selector: '&:hover', css: { color: 'white' } }]), edits[0].rules);
}
{
  const { edits } = upsertEdit([withRules([{ selector: '&:hover', css: { color: 'white' } }, { selector: '&', css: { color: 'red' } }])], { ...base, editId: 'eabcdef' }, { color: 'green' });
  ok('a normal change leaves Claude’s hover rule alone, and its emptied & rule goes', same(edits[0].rules, [{ selector: '&:hover', css: { color: 'white' } }]), edits[0].rules);
}
{
  const css = compileEdits([{ ...withRules([{ selector: '& .chip:hover', css: { color: 'red' } }, { selector: '&:hover', css: { color: 'white' } }]), hover: { color: 'blue' } }]);
  const own = css.indexOf('color:white');
  const panel = css.indexOf('color:blue');
  const inside = css.indexOf('color:red');
  ok('Claude’s own-look rules come before the panel’s (the panel’s later change wins), its other rules after', own > -1 && own < panel && panel < inside, css);
}
{
  const rules = [{ selector: '& .x', css: { color: 'red' } }];
  ok('nothing taken out: the same rules', withoutRuleProps(rules, 'normal', ['color']) === rules);
}

// ---- a normal change keeps the hover effect
const looks: Looks = {
  normal: { 'background-color': 'rgb(240, 240, 240)', color: 'rgb(0, 0, 0)', opacity: '0.6', 'box-shadow': 'none', 'border-top-color': 'rgb(0, 0, 0)' },
  hover: { 'background-color': 'rgb(220, 220, 220)', color: 'rgb(0, 0, 0)', opacity: '0.9', 'box-shadow': '0 2px 4px black', 'border-top-color': 'rgb(0, 0, 0)' },
};
ok('what changes when pointed at, by the edit’s names', same(hoverChanges(looks).sort(), ['background-color', 'box-shadow', 'opacity']), hoverChanges(looks));
{
  const keep = keepHover({ 'background-color': '#3366cc' }, looks, undefined);
  ok('a new background gets a hover background worked out from it', same(Object.keys(keep), ['background-color']) && /^rgb\(/.test(keep['background-color']) && keep['background-color'] !== 'rgb(220, 220, 220)', keep);
}
ok('opacity keeps its proportion', same(keepHover({ opacity: '0.4' }, looks, undefined), { opacity: '0.6' }), keepHover({ opacity: '0.4' }, looks, undefined));
ok('a shadow keeps the site’s hover value', same(keepHover({ 'box-shadow': '0 0 1px red' }, looks, undefined), { 'box-shadow': '0 2px 4px black' }));
ok('nothing for a property with no hover change, or a removal', same(keepHover({ color: '#ff0000', 'background-color': null }, looks, undefined), {}));
ok('nothing when the hover value is the edit’s own', same(keepHover({ 'background-color': '#ff0000' }, looks, { 'background-color': 'gold' }), {}));
ok('a hover value made to match (No hover effect) follows the new normal value', same(keepHover({ 'background-color': '#ff0000' }, looks, { 'background-color': 'rgb(240, 240, 240)' }), { 'background-color': '#ff0000' }));
ok('a hover colour over nothing becomes a small step from the new colour', shiftedHover('rgba(0, 0, 0, 0)', 'rgb(200, 200, 200)', '#ffffff') !== 'rgb(255, 255, 255)');
ok('a new colour that draws nothing keeps the site’s hover colour', shiftedHover('rgb(1, 1, 1)', 'rgb(2, 2, 2)', 'transparent') === 'rgb(2, 2, 2)');
{
  const dark = shiftedHover('rgb(240, 240, 240)', 'rgb(220, 220, 220)', '#ffffff');
  ok('a step past white goes the other way (still darker on hover)', dark !== 'rgb(255, 255, 255)' && /^rgb\(2[0-4]\d/.test(dark), dark);
}

// ---- No hover effect
ok('No hover effect pins each changing property to its normal value', same(noHoverPatch(looks), { 'background-color': 'rgb(240, 240, 240)', 'box-shadow': 'none', opacity: '0.6' }), noHoverPatch(looks));
ok('nothing measured: nothing pinned', same(noHoverPatch(undefined), {}));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
