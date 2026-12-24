/**
 * Default model ("auto"): a first design and a whole page are made by the best model, any other request by the balanced
 * one. (A request is no longer handed from one to the other part way: cut on 2026-12-24, the instructions had to be
 * said again to the new model, which cost more than it gained.)
 */
import { AUTO_MODEL } from './types';

const BALANCED = 'claude-sonnet-5-5';
const BEST = 'claude-opus-5-5';

/** The model for a request: the one chosen in Settings, always; when Web Whimsy chooses, the best for a whole design. */
export const modelFor = (chosen: string, best: boolean): string => (chosen !== AUTO_MODEL ? chosen : best ? BEST : BALANCED);
