// Looks at a page as it is: node probe.mjs <url> <out.png> [dark] [--eval "<js>"] [--wait ms]
import { launch } from './cdp.mjs';

const [url, out, ...rest] = process.argv.slice(2);
const dark = rest.includes('dark');
const ev = rest.includes('--eval') ? rest[rest.indexOf('--eval') + 1] : null;
const wait = rest.includes('--wait') ? Number(rest[rest.indexOf('--wait') + 1]) : 6000;
const b = await launch({ width: 1280, height: 800 });
try {
  await b.page.scheme(dark);
  await b.page.goto(url, wait);
  console.log('at', await b.page.eval('location.href'), '|', await b.page.eval('document.title'));
  if (ev) console.log(JSON.stringify(await b.page.eval(ev), null, 1));
  await b.page.shot(out);
} finally {
  await b.close();
}
