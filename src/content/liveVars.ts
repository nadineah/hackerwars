/**
 * A site's machine-named colour variables, found again (docs/engine/STURDY.md). A design may recolour a site by
 * setting one of its own variables ("--t3e41d7b": the page's background). When the site's next build gives that
 * variable another name, setting the old one does nothing. The design kept what the variable was for (the background
 * of this part); here the variable that does that job now is looked up the same way it was found the first time
 * (tokens.ts), and it gets the design's value too.
 *
 * Decided once per page, after it has loaded and while the browser is idle (reading a large site's stylesheets takes a
 * moment), and only for designs that set such a variable at all. When it is not clear which variable took over (none,
 * or more than one), nothing is set.
 */
import type { VisualEdit } from '../shared/edits';
import { siteUsesVar, tokensUsedBy } from './tokens';

/** `${edit id}|${name}` -> the name that does its job now (null: the old name still works, or nothing clear took over). */
const decided = new Map<string, string | null>();
let waiting = false;

function decide(edits: VisualEdit[]): boolean {
  let any = false;
  for (const e of edits) {
    for (const [name, was] of Object.entries(e.vars ?? {})) {
      const key = `${e.id}|${name}`;
      if (decided.has(key) || !(name in e.css)) continue;
      let now: string | null = null;
      if (!siteUsesVar(name)) {
        // the part it coloured, by the selector it went by or the first other way that still finds something showing
        let el: Element | undefined;
        for (const sel of [was.on, ...(was.alts ?? [])]) {
          try {
            el = [...document.querySelectorAll(sel)].slice(0, 40).find((x) => x.getClientRects().length > 0);
          } catch {
            el = undefined;
          }
          if (el) break;
        }
        const took = el ? tokensUsedBy(el, was.use).filter((t) => !(t.name in e.css)) : [];
        if (took.length === 1) now = took[0].name;
      }
      decided.set(key, now);
      if (now) any = true;
    }
  }
  return any;
}

/**
 * The edits with every renamed variable set under its new name as well. `again` is called when a name was found
 * after this returned (the edits are then to be drawn once more).
 */
export function withLiveVars(edits: VisualEdit[], again: () => void): VisualEdit[] {
  if (!edits.some((e) => e.vars)) return edits;
  const open = edits.some((e) => Object.keys(e.vars ?? {}).some((name) => name in e.css && !decided.has(`${e.id}|${name}`)));
  if (open && !waiting) {
    waiting = true;
    const run = () => {
      waiting = false;
      if (document.readyState !== 'complete') return void window.setTimeout(() => withLiveVars(edits, again), 1500);
      let found = false;
      try {
        found = decide(edits);
      } catch {
        found = false;
      }
      if (found) again();
    };
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (idle) idle(run, { timeout: 4000 });
    else window.setTimeout(run, 800);
  }
  return edits.map((e) => {
    if (!e.vars) return e;
    const more: Record<string, string> = {};
    for (const name of Object.keys(e.vars)) {
      const now = decided.get(`${e.id}|${name}`);
      if (now && name in e.css && !(now in e.css)) more[now] = e.css[name];
    }
    return Object.keys(more).length ? { ...e, css: { ...e.css, ...more } } : e;
  });
}

/** For tests: forget what was decided. */
export const forgetLiveVars = (): void => {
  decided.clear();
  waiting = false;
};
