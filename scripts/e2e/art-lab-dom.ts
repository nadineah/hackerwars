// The picture tool's cleaning, part naming and part edits for the art lab (they need a DOM: jsdom here).
import { JSDOM } from 'jsdom';
import { pictureWork as work, type PictureDone, type PictureWork } from '../../src/content/picture';

const dom = new JSDOM('<!doctype html><body></body>');
for (const k of ['window', 'document', 'Node', 'Element', 'DOMParser', 'XMLSerializer', 'getComputedStyle']) if (!(k in globalThis)) (globalThis as Record<string, unknown>)[k] = (dom.window as unknown as Record<string, unknown>)[k];

export const pictureWork = (w: PictureWork): PictureDone => work(w);
