// "Adapt to this site": how rich a theme is, read from the theme itself (src/background/adapt.ts).
import { adaptLevel, namedLevel, themeLook } from '../src/background/adapt';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 400));
  }
};

const svg = (n: number) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${n}' height='40'%3E%3Ccircle cx='20' cy='20' r='18'/%3E%3C/svg%3E")`;
const plain = 'body{background:#fcf6e6;color:#2b2118}a{color:#b5533c}';
const decorated = `${plain}.a{background:${svg(1)}}.b{background:${svg(2)}}.c::after{content:${svg(3)}}.d{background:${svg(1)}}`;
const moving = `${decorated}@keyframes drift{to{transform:translateX(10px)}}@keyframes glow{50%{opacity:.5}}.a{animation:drift 9s infinite}`;

const a = themeLook(plain);
ok('colours and type alone look Subtle', a.pictures === 0 && a.animations === 0 && a.level === 1, a);
const b = themeLook(decorated);
ok('pictures written into the CSS are counted, each once; with nothing moving it looks Themed', b.pictures === 3 && b.animations === 0 && b.level === 2, b);
const c = themeLook(moving);
ok('pictures and motion look Bold', c.animations === 2 && c.level === 3, c);
const bare = (n: number) => `url(data:image/svg+xml,%3Csvg\\ xmlns=\\'http://www.w3.org/2000/svg\\'\\ width=\\'${n}\\'%3E%3Ccircle\\ r=\\'9\\'/%3E%3C/svg%3E)`;
ok('pictures written bare with escapes (as the sanitiser writes them) are counted apart too', themeLook(`.a{background:${bare(1)}}.b{background:${bare(2)}}.c{background:${bare(1)}}`).pictures === 2, themeLook(`.a{background:${bare(1)}}.b{background:${bare(2)}}`));
ok('a stored picture (a token) counts as one, also in an inserted element', themeLook(plain, [{ op: 'insert', tag: 'div', svg: 'ww-asset-art:0123456789ab' }]).pictures === 1);

ok('the level a website theme is named with is read from its title', namedLevel('Storybook Sunrise for Google Calendar · Themed') === 2 && namedLevel('Panda Tea Time · Ultra') === 4 && namedLevel('Themed Garden') === undefined);
ok('a theme with no level of its own is adapted at what it looks like', adaptLevel({ name: 'My sea', css: decorated, ops: [] }) === 2 && adaptLevel({ name: 'Quiet', css: plain, ops: [] }) === 1);
ok('its own level stands when the look is near it (named in the title, or stored)', adaptLevel({ name: 'Storybook · Themed', css: decorated, ops: [] }) === 2 && adaptLevel({ name: 'X', css: decorated, ops: [], level: 3 }) === 3);
ok('...and gives way when the theme plainly looks two steps off (stored Bold, nothing but colours)', adaptLevel({ name: 'X', css: plain, ops: [], level: 3 }) === 1);
ok('Ultra is kept only for a theme that has something to show for it', adaptLevel({ name: 'X', css: moving, ops: [], level: 4 }) === 4 && adaptLevel({ name: 'X', css: plain, ops: [], level: 4 }) === 1);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
