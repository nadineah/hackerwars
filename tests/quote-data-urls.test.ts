// Pictures embedded in CSS come out of the sanitiser in quotes, and are read whole (src/shared/validate.ts).
import { quoteDataUrls, sanitizeCss } from '../src/shared/validate';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 500));
  }
};
const svg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 34 26'%3E%3Cpath transform='translate(8 18) scale(0.3)' d='M0 -10Q1.4 -1.4 10 0'/%3E%3C/svg%3E";
const src = `body::after{content:"";background:url("${svg}") no-repeat}a{color:red}`;
const out = sanitizeCss(src);
ok('an SVG written into the CSS comes out of the sanitiser in quotes, exactly as it went in', out.includes(`url("${svg}")`) && !/\\/.test(out), out);
ok('...and sanitising it again changes nothing', sanitizeCss(out) === out);
const bare = "a{background:url(data:image/svg+xml,%3Csvg\\ xmlns=\\'http://www.w3.org/2000/svg\\'%3E%3Cpath\\ transform=\\'translate\\(8\\ 18\\)\\'/%3E%3C/svg%3E) no-repeat}b{c:d}";
ok('a bare, escaped data: URL (as designs saved before have it) is unescaped and quoted, to its real end', quoteDataUrls(bare) === `a{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cpath transform='translate(8 18)'/%3E%3C/svg%3E") no-repeat}b{c:d}`, quoteDataUrls(bare));
ok('other addresses, strings and comments are left alone', quoteDataUrls('a{background:url(https://x.test/a.png)}/* url(data:image/png;base64,AA) */b::before{content:"url(data:x)"}') === 'a{background:url(https://x.test/a.png)}/* url(data:image/png;base64,AA) */b::before{content:"url(data:x)"}');
ok('a base64 picture is quoted too', quoteDataUrls('a{background:url(data:image/png;base64,AAAA)}') === 'a{background:url("data:image/png;base64,AAAA")}');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
