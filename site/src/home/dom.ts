export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const all = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] => [...root.querySelectorAll<T>(selector)];
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: { text?: string; cls?: string; attrs?: Record<string, string>; on?: () => void } = {}, ...children: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props.text !== undefined) e.textContent = props.text;
  if (props.cls) e.className = props.cls;
  for (const [k, v] of Object.entries(props.attrs ?? {})) e.setAttribute(k, v);
  if (props.on) e.addEventListener('click', props.on);
  e.append(...children);
  return e;
}
export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const dress = (e: HTMLElement, props: Record<string, string>): void => {
  for (const [k, v] of Object.entries(props)) e.style.setProperty(k, v);
};

/** A picture to show at once: wait for `drawn` before it covers anything, or what was there goes before it comes. */
export function picture(src: string, cls: string, shown = src): { img: HTMLImageElement; drawn: Promise<void> } {
  const img = el('img', { cls, attrs: { decoding: 'sync', src: shown, 'data-pic': src, alt: '', draggable: 'false' } });
  return { img, drawn: Promise.race([img.decode().catch(() => undefined), wait(2500)]) };
}

/** Pictures are fetched once, and only shown when they are ready. */
const fetched = new Map<string, Promise<void>>();
/** (held on to, or the browser may forget them, and have to fetch them again) */
const kept: HTMLImageElement[] = [];
export function ready(srcs: string[], most = 1800): Promise<void> {
  const each = srcs.map((src) => {
    let p = fetched.get(src);
    if (!p) {
      const img = new Image();
      img.src = src;
      kept.push(img);
      p = img.decode().catch(() => undefined);
      fetched.set(src, p);
    }
    return p;
  });
  return Promise.race([Promise.all(each).then(() => undefined), wait(most)]);
}
