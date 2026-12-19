// Whether an answer is a yes (src/background/consent.ts): what lets a painted picture be painted again.
import { saysYes } from '../src/background/consent';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};
const all = (texts: string[], want: boolean) => texts.filter((t) => saysYes(t) !== want);

const yes = ['Yes', 'yes, go ahead and paint it again in blue.', 'Yeah sure', 'ok', 'OK!', 'okay do it', 'Go ahead', 'sure, repaint it', 'please do', 'Paint it again', 'regenerate it', 'sounds good', 'Sí', 'oui', 'ja, gerne', 'Yes please.'];
const no = ['No', 'no thanks', 'No, leave it as it is', "don't", 'do not repaint it', 'not now', 'wait', 'cancel', 'never mind, keep it', 'nah', 'ok but not now', 'yes... actually no', 'nein', 'non merci'];
const other = ['make the heading bigger', 'what would that cost?', 'how long does it take', 'change the background to green', '', '   ', 'hmm', 'maybe later'];

ok('a clear yes counts', all(yes, true).length === 0, all(yes, true));
ok('a no does not, nor a yes with a no in it', all(no, false).length === 0, all(no, false));
ok('a question, another request or nothing at all is no consent', all(other, false).length === 0, all(other, false));
ok('a word that only contains a yes-word is no yes', !saysYes('book the table') && !saysYes('the sidebar is okayish') && !saysYes('jazz it up'), ['book', 'okayish', 'jazz'].filter((t) => saysYes(t)));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
