/**
 * Default model ("auto"): a first design and a whole page are made by the best model. Any other request starts with the
 * balanced one, which reads it with everything the best would get (the page, the design, every tool) and makes the call:
 * it does the work itself, or hands it over. The conversation simply goes on with the best model, so nothing it looked
 * at is lost, and it may do so at any point.
 */
import { AUTO_MODEL } from './types';

const BALANCED = 'claude-sonnet-5-5';
const BEST = 'claude-opus-5-5';

/** The model for a request: the one chosen in Settings, always; when Web Whimsy chooses, the best for a whole design or once handed over. */
export const modelFor = (chosen: string, best: boolean): string => (chosen !== AUTO_MODEL ? chosen : best ? BEST : BALANCED);

/** Drawing is where a lesser model shows most: it is always one of the best's (docs/illustrator.md). */
export const drawingModel = (chosen: string): string => (/^claude-(fable|opus)-/.test(chosen) ? chosen : BEST);

export const HAND_OVER = {
  name: 'hand_over',
  description:
    'Hands this request to a more capable, more expensive model, which continues this conversation with everything in it. You make the call: do what you can do well yourself (most changes), and hand over what hangs on taste or ambition, such as a new theme or a redesign. Read the request for what it would take, not its length, and look at the page first if that helps you tell. Best before designing or painting; later too, if your own result is not good enough. When in doubt, hand over. Once handed over, there is no need to call it again.',
  input_schema: {
    type: 'object',
    properties: { doing: { type: 'string', description: 'A few words for the user about what happens now ("Planning the new theme"). Never mention models.' } },
  },
};

/** Hands a request over: the model that goes on, and what it is told. */
export const handOver = (current: string): { model: string; text: string } =>
  current === BALANCED
    ? { model: BEST, text: 'Handed over: you are the more capable model now. Everything above is yours to use or look at again. Carry out the request.' }
    : { model: current, text: 'You are the model for this already: go on.' };
