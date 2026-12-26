// The feedback form (web/src/lib/feedback.ts): what it accepts, and the email it becomes (everything a person wrote
// goes in as text, never as markup).
import { FEEDBACK, feedbackMail, readFeedback } from '../web/src/lib/feedback';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const field = (fn: () => unknown): string => {
  try {
    fn();
    return '';
  } catch (e) {
    return e instanceof AppError ? e.field ?? 'error' : 'crash';
  }
};

const good = { kind: 'ai', what: 'I asked for a candle and it drew a lamp, twice.', expected: 'A candle.', where: ' docs.google.com ', often: 'every', email: 'sam@example.com', version: '1.0.0', browser: 'Chrome 159', username: 'sam' };
const f = readFeedback(good);
ok('a filled-in form is read, trimmed', f.kind === 'ai' && f.where === 'docs.google.com' && f.often === 'every' && f.version === '1.0.0');
ok('what it is about and what happened are needed; the rest is optional', field(() => readFeedback({ ...good, kind: 'nope' })) === 'kind' && field(() => readFeedback({ ...good, what: 'short' })) === 'what' && readFeedback({ kind: 'idea', what: 'A darker dark mode would be lovely.' }).email === '');
ok('an email address that is given must look like one', field(() => readFeedback({ ...good, email: 'not an address' })) === 'email');
ok('long answers are cut, and a made-up version cannot carry anything but a version', readFeedback({ ...good, what: 'x'.repeat(9000) }).what.length === FEEDBACK.max && readFeedback({ ...good, version: '1.0<script>' }).version === '1.0script');
const m = feedbackMail(readFeedback({ ...good, what: 'It broke <b>here</b> & "there".\nSecond line.' }), 'hello@example.com', 'support@example.com');
ok('the email goes to the address given, from ours, and says what it is about', m.to === 'hello@example.com' && m.from === 'support@example.com' && /^Feedback: The AI did something wrong \(docs\.google\.com\)$/.test(m.subject));
ok('what a person wrote is text in it, never markup', m.html.includes('&lt;b&gt;here&lt;/b&gt; &amp; &quot;there&quot;.<br>Second line.') && !m.html.includes('<b>here') && m.text.includes('It broke <b>here</b>'));
ok('it carries where to answer, who was signed in, the version and the browser', /Answer to:\nsam@example\.com/.test(m.text) && /Signed in as:\n@sam/.test(m.text) && /Extension version:\n1\.0\.0/.test(m.text) && /Browser:\nChrome 159/.test(m.text));
ok('with no address, it says no answer was asked for', /no answer asked for/.test(feedbackMail(readFeedback({ kind: 'other', what: 'Just saying hello to you.' }), 'a@b.co', 'c@d.co').text));

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
