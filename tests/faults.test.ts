// A designer's closing words that admit something is still not right (src/background/faults.ts).
import { admitsFault } from '../src/background/faults';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 300));
  }
};

const admits = [
  'Docs now has the Storybook look. The balloon in the lower-left corner is barely visible, and I haven\'t added the glitter.',
  'Two things are still off. The document title also still looks slightly doubled.',
  'The look is applied. The scene itself is mostly hidden, though: the cards cover it, so it is hidden behind them. The banner is cut off by the tab row.',
  'I gave the page a sea look. The header still is blue in places.',
  'My last fix did not fully work, so the label is faint.',
];
const fine = [
  'Docs now has the Storybook Sunrise look: cream parchment bars with gold rules and a rust Share button. The paper page stays white for easy reading.',
  'The page has a cozy cottagecore look, with a meadow band across the top.',
  'One label is faint because Docs greys it out while it is unavailable; I left that disabled control as it is.',
  'Still waters and deep blues set the mood, and the article stays easy to read.',
];
for (const t of admits) ok(`admits: ${t.slice(0, 60)}`, admitsFault(t) !== '', admitsFault(t));
for (const t of fine) ok(`does not: ${t.slice(0, 60)}`, admitsFault(t) === '', admitsFault(t));
ok('the sentence that admits it is what is quoted back', /barely visible/.test(admitsFault(admits[0])) && !/Storybook look/.test(admitsFault(admits[0])), admitsFault(admits[0]));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
