// Which designs get the page tidying that costs time on every page (doubled borders, players' own colours), and the
// settings that switch it: themes installed from the website are left as drawn unless the AI changed them or the
// setting says to tidy them too.
import { needsTidying, normalizePrefs, websiteOrigin } from '../src/shared/storage';
import type { CommunityMeta } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

const community = { themeId: 't', versionId: 'v', version: 1, slug: 's', hash: 'h', creator: 'c', pathScope: { mode: 'all' }, displacedIds: [], origin: 'https://webwhimsy.com', installedAt: 1 } as unknown as CommunityMeta;

ok('a design the AI made is tidied', needsTidying({}));
ok('a theme from the website is left as drawn', !needsTidying({ community }));
ok('a theme from the website that the AI changed is tidied again', needsTidying({ community, aiTouched: true }));
ok('the setting tidies website themes too', needsTidying({ community }, { siteThemesToo: true }));
ok('the setting off leaves them as drawn', !needsTidying({ community }, { siteThemesToo: false }));

// the element AI changes a design through its edits (by Claude): after the theme came in, that counts as the AI changing it
const edit = (by: 'claude' | undefined, updatedAt: number) => ({ id: 'e', target: { selectors: ['p'] }, label: 'x', origin: 'site', css: {}, updatedAt, ...(by ? { by } : {}) }) as any;
ok('an element edit by the AI after install: tidied again', needsTidying({ community, edits: [edit('claude', 5)] }));
ok('an edit by hand after install: still left as drawn', !needsTidying({ community, edits: [edit(undefined, 5)] }));
ok('an AI edit the theme shipped with (before install): still left as drawn', !needsTidying({ community, edits: [edit('claude', 0)] }));

// a plain copy of a website theme stays one; a copy of one the AI changed does not
ok('a website theme the AI has not changed passes on when it came in', websiteOrigin({ community }) === 1);
ok('one the AI changed passes nothing on', websiteOrigin({ community, aiTouched: true }) === undefined && websiteOrigin({ community, edits: [edit('claude', 5)] }) === undefined);
ok('an AI design passes nothing on', websiteOrigin({}) === undefined);
ok('a plain copy of a website theme is left as drawn', !needsTidying({ fromWebsite: 1 }));
ok('a copy the AI then changed is tidied', needsTidying({ fromWebsite: 1, aiTouched: true }) && needsTidying({ fromWebsite: 1, edits: [edit('claude', 5)] }));

const fresh = normalizePrefs(undefined);
ok('defaults: contrast, borders and player colours on; website themes not tidied', fresh.contrastFix && fresh.borderFix && fresh.playerColours && !fresh.siteThemesToo, fresh);
const old = normalizePrefs({ contrastFix: false, borderFix: true });
ok('settings saved before the new switches keep their values and get the defaults', !old.contrastFix && old.borderFix && old.playerColours && !old.siteThemesToo, old);
const set = normalizePrefs({ playerColours: false, siteThemesToo: true });
ok('the new switches are read back', !set.playerColours && set.siteThemesToo, set);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
