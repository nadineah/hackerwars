/**
 * The picture tool's work that needs a DOM (docs/spec-picture-tool.md): the background asks, the page's content script
 * reads and writes the SVG (in its own isolated world: the page cannot touch it). Every picture that leaves is cleaned
 * (shared/svgPicture.ts) and has its parts named, so the AI can always name what it wants to change.
 */
import { applyPictureEdits, mapText, nameParts, partSource, pictureMap } from '../shared/pictureTool';
import { expandDrawing } from '../shared/drawingKit';
import { cleanSvg } from '../shared/svgPicture';

export interface PictureWork {
  /** named: the picture cleaned, its parts named, as it is sent to the illustrator to be changed. */
  action: 'draw' | 'look' | 'edit' | 'named';
  svg: string;
  /** look: a part's name for its own SVG (otherwise the map). */
  part?: string;
  edits?: unknown;
}
export interface PictureDone {
  ok: boolean;
  /** A new picture (draw and edit): cleaned, its parts named. */
  svg?: string;
  still?: string;
  w?: number;
  h?: number;
  /** The parts map, or the part's own SVG, as the AI reads it. */
  text?: string;
  done?: number;
  problems?: string[];
  error?: string;
}

/** The SVG namespace on the opening tag when it is left out (as written by hand, it often is). */
const withSvgNamespace = (svg: string): string => (/<svg\b[^>]*\sxmlns\s*=/.test(svg) ? svg : svg.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"'));

/** Cleaned and named (cleaned again after naming, so the still version, for less motion, has the names too). */
function ready(svg: string): ReturnType<typeof cleanSvg> {
  const first = cleanSvg(svg);
  return first ? cleanSvg(nameParts(first.svg)) : null;
}

export function pictureWork(w: PictureWork): PictureDone {
  if (typeof w?.svg !== 'string' || !w.svg.trim()) return { ok: false, error: 'There is no picture.' };
  // A picture not made here (an SVG written into a theme's CSS) has no named parts. It is cleaned and its parts named
  // first, the same way every time, so what a look says can be named in the edits that follow.
  if (w.action !== 'draw') w = { ...w, svg: ready(withSvgNamespace(w.svg))?.svg ?? w.svg };
  if (w.action === 'named') {
    const map = pictureMap(w.svg);
    return map ? { ok: true, svg: w.svg, text: mapText(map) } : { ok: false, error: 'The picture could not be read.' };
  }
  if (w.action === 'look') {
    if (typeof w.part === 'string') {
      const src = partSource(w.svg, w.part);
      if (src) return { ok: true, text: src };
      const map = pictureMap(w.svg);
      return { ok: false, error: `No part named "${w.part.slice(0, 40)}".${map ? ` Parts are: ${map.parts.map((p) => p.name).join(', ')}.` : ''}` };
    }
    const map = pictureMap(w.svg);
    return map ? { ok: true, text: mapText(map) } : { ok: false, error: 'The picture could not be read.' };
  }
  const r = w.action === 'edit' ? applyPictureEdits(w.svg, w.edits) : { svg: w.svg, done: 1, problems: [] as string[] };
  if (w.action === 'edit' && !r.done) return { ok: false, error: r.problems.join(' ') || 'Nothing was changed.' };
  // the drawing vocabulary (ww-scatter, ww-hills, …) worked out into plain SVG, in a drawing and in new parts
  const expanded = expandDrawing(withSvgNamespace(r.svg));
  r.problems.push(...expanded.problems);
  const clean = ready(expanded.svg);
  if (!clean) return { ok: false, error: w.action === 'draw' ? 'That is not a picture that can be used: a complete SVG that draws something, with a viewBox.' : 'After the edits nothing is left that draws.' };
  const map = pictureMap(clean.svg);
  return { ok: true, svg: clean.svg, ...(clean.still ? { still: clean.still } : {}), w: clean.w, h: clean.h, text: map ? mapText(map) : '', done: r.done, problems: r.problems };
}
