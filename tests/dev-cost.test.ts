// The development cost readout: what a painted picture costs from its reported use, the line under a reply, and a
// design's total over replies made by different models and pipelines.
import { imageCost } from '../src/background/images';
import { costLine, costOf, DEV_MODELS } from '../src/sidepanel/DevBar';
import { priceOf } from '../src/engine/ledger';
import type { ChatMessage } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};

ok('a medium square picture as measured (439 image tokens out, 146 in) is a little over a cent', Math.abs(imageCost({ inputTokens: 146, outputTokens: 439 }) - 0.014338) < 1e-6, imageCost({ inputTokens: 146, outputTokens: 439 }));
ok('every model the bar offers has a price (none is counted at the cautious stand-in)', DEV_MODELS.every((m) => !!priceOf(m.id)), DEV_MODELS.filter((m) => !priceOf(m.id)).map((m) => m.id));
ok('the line under a reply: the total, its two parts, the model and the pipeline', costLine({ llm: 0.0512, image: 0.0143, model: 'gemini-3.8-flash', arch: 'engine' }) === '$0.0655 (AI $0.0512 + images $0.0143) · Gemini 3.8 · engine', costLine({ llm: 0.0512, image: 0.0143, model: 'gemini-3.8-flash', arch: 'engine' }));
const msg = (cost?: ChatMessage['cost']): ChatMessage => ({ id: 'm', role: 'assistant', text: '', createdAt: 0, ...(cost ? { cost } : {}) });
const total = costOf([msg({ llm: 0.4, image: 0, model: 'claude-opus-5-5', arch: 'legacy' }), msg(), msg({ llm: 0.05, image: 0.014, model: 'gemini-3.8-flash', arch: 'engine' })]);
ok('a design\'s total adds every reply with a recorded cost, whichever model and pipeline made it', Math.abs(total.llm - 0.45) < 1e-9 && Math.abs(total.image - 0.014) < 1e-9 && total.turns === 2, total);

if (fails) process.exit(1);
