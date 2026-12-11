// The running cost shown while the AI works: priced as the API bills, cache reads and writes included.
import { costOf, dollars } from '../src/shared/prices';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};
const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-9;

ok('Opus: $4 in and $20 out per million', near(costOf({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, 'claude-opus-5-5'), 24));
ok('Sonnet: $2 in and $10 out per million', near(costOf({ inputTokens: 1_000_000, outputTokens: 0 }, 'claude-sonnet-5-5'), 2));
ok('Opus cache reads cost $0.20 per million (its published price), cache writes 1.25 times input', near(costOf({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 }, 'claude-opus-5-5'), 0.2 + 5));
ok('Sonnet cache reads $0.10 per million', near(costOf({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000 }, 'claude-sonnet-5-5'), 0.1));
ok('Haiku: $0.10 in and $0.50 out per million', near(costOf({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, 'claude-haiku-5-5'), 0.6));
ok('a model without a known price has no cost', costOf({ inputTokens: 5, outputTokens: 5 }, 'claude-unknown') === null);
ok('dollars read simply', dollars(0.1449) === '$0.14' && dollars(0.004) === '<$0.01' && dollars(1.2) === '$1.20');

if (fails) process.exit(1);
