import { KINDS, SUGGESTED_TAGS, kindOf, tagsIn, toggleTag } from '../web/src/lib/tags';
import { normalizeTags } from '../web/src/lib/validation';
import { LIMITS } from '../theme-core/src';

let failed = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) { failed++; if (extra !== undefined) console.log('     ', extra); }
};

const all = [...KINDS.map((k) => k.tag), ...SUGGESTED_TAGS.flatMap((g) => g.tags)];
ok('every suggested tag and kind survives the server’s tag cleaning unchanged', all.every((t) => normalizeTags(t)[0] === t), all.filter((t) => normalizeTags(t)[0] !== t));
ok('every suggested tag fits the length limit', all.every((t) => t.length <= LIMITS.tagChars));
ok('kinds are known by their tag; anything else is no kind', kindOf('accessibility')?.label === 'Accessibility' && kindOf('light') === undefined && kindOf(undefined) === undefined);
ok('toggling adds a tag after what was typed', toggleTag('cozy, Serif ', 'pink') === 'cozy, serif, pink');
ok('toggling again removes it and keeps the rest', toggleTag('cozy, pink, serif', 'pink') === 'cozy, serif');
ok('an empty field reads as no tags', tagsIn(' , ').length === 0);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
