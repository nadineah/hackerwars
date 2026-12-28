// Credits as people see them: the words for what a request used, and "Credits by AI model" in Settings.
import { renderToStaticMarkup } from 'react-dom/server';
import { CreditsByModel } from '../src/sidepanel/App';
import { CREDIT, creditWords } from '../src/shared/credits';
import { creditsAbout, modelName, PAINTER } from '../src/shared/creditEstimate';

const t = (i: number, o: number, cr = 0, cw = 0, req = 1) => ({ inputTokens: i, outputTokens: o, cacheReadTokens: cr, cacheWriteTokens: cw, requests: req });
let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : String(x).slice(0, 300)); };

ok('a credit is a cent: 10,000 millionths of a dollar, so $5 is 500 credits', (5 * 1_000_000) / CREDIT === 500);
ok('whole credits from ten up', creditWords(12.4) === '12 credits' && creditWords(1234.6) === '1,235 credits', creditWords(1234.6));
ok('one decimal below ten', creditWords(2.34) === '2.3 credits' && creditWords(0.42) === '0.4 credits', creditWords(2.34));
ok('exactly one is "1 credit"', creditWords(1) === '1 credit' && creditWords(0.96) === '1 credit', creditWords(0.96));
ok('next to nothing is said as such, never as 0', creditWords(0.01) === 'less than 0.1 credits');
ok('no word of tokens, dollars or cents', ![0.01, 0.4, 1, 2.3, 12, 1234].some((n) => /token|\$|cent/i.test(creditWords(n))));

// Helium: $1.50 in, $7.50 out a million. 1,000,000 in and 200,000 out: $1.50 + $1.50 = $3 = 300 credits
ok('a model\'s counted use comes to its credits', Math.round(creditsAbout('gemini-helium', t(1_000_000, 200_000)) ?? 0) === 300, creditsAbout('gemini-helium', t(1_000_000, 200_000)));
ok('a model with no known price has none (not a guess)', creditsAbout('some-unknown-model', t(1000, 1000)) === null);
ok('pictures are priced as pictures', Math.round(creditsAbout(PAINTER, t(100_000, 100_000)) ?? 0) === 380, creditsAbout(PAINTER, t(100_000, 100_000)));
ok('models are named as the pickers name them', modelName('gemini-helium') === 'Gemini Helium' && modelName(PAINTER) === 'Painted pictures' && modelName('x-1') === 'x-1');

ok('loading', renderToStaticMarkup(<CreditsByModel usage={null} month="m1" monthly />).includes('Loading'));
const empty = renderToStaticMarkup(<CreditsByModel usage={{ since: null, anthropic: t(0, 0, 0, 0, 0), openai: t(0, 0, 0, 0, 0), byModel: {} }} month="all" monthly={false} />);
ok('nothing used yet: said, with no button', empty.includes('Nothing used yet. This fills in') && !empty.includes('<button'), empty);

const usage = {
  since: Date.UTC(2026, 11, 3),
  anthropic: t(0, 0, 0, 0, 0),
  openai: t(0, 0, 0, 0, 0),
  byModel: { 'gemini-helium': { provider: 'anthropic' as const, ...t(9_000_000, 900_000, 0, 0, 400) } }, // (everything ever: not what is shown)
  month: 'm1',
  monthByModel: {
    'claude-haiku-5-5': { provider: 'anthropic' as const, ...t(1_000_000, 200_000, 0, 0, 9) }, // $0.10 + $0.10 = 20 credits
    'gemini-helium': { provider: 'anthropic' as const, ...t(1_000_000, 200_000, 0, 0, 48) }, // 300 credits
    [PAINTER]: { provider: 'openai' as const, ...t(100_000, 100_000, 0, 0, 1) }, // 380 credits
  },
};
const html = renderToStaticMarkup(<CreditsByModel usage={usage} month="m1" monthly />);
ok('each model has its name and its credits, with no "about" before the figure', html.includes('Gemini Helium') && html.includes('>300 credits<') && html.includes('Claude Haiku 5.5') && html.includes('>20 credits<') && html.includes('Painted pictures') && html.includes('>380 credits<') && !/about d/.test(html), html.slice(0, 400));
ok('the one that used most comes first', html.indexOf('Painted pictures') < html.indexOf('Gemini Helium') && html.indexOf('Gemini Helium') < html.indexOf('Claude Haiku'));
ok('bars compare the models: the most is full, the others in proportion', html.includes('width:100%') && html.includes('width:78.94') && html.includes('width:5.26'), (html.match(/width:[0-9.]+%/g) ?? []).join(' '));
ok('requests are counted; pictures are called pictures', html.includes('48 requests') && html.includes('9 requests') && html.includes('1 picture<'), html.match(/\d+ (requests?|pictures?)/g));
ok('no tokens and no dollars anywhere', !/token|\$/i.test(html.replace(/<[^>]+>/g, ' ')), html.replace(/<[^>]+>/g, ' ').slice(0, 300));
ok('it says it is an estimate and where the exact credits are', /An estimate from this browser/.test(html) && /under Account/.test(html));
ok('no date and no reset button', !/since /.test(html) && !html.includes('<button'));
ok('the counts of the month are shown, not everything ever', !html.includes('400 requests'));
const next = renderToStaticMarkup(<CreditsByModel usage={usage} month="m2" monthly />);
ok('a new month of the account: nothing used yet this month', next.includes('Nothing used yet this month') && !next.includes('Gemini Helium'), next);
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
