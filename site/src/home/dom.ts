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

/** Pictures are fetched once, and only shown when they are ready. */
const fetched = new Map<string, Promise<void>>();
export function ready(srcs: string[], most = 1800): Promise<void> {
  const each = srcs.map((src) => {
    let p = fetched.get(src);
    if (!p) {
      const img = new Image();
      img.src = src;
      p = img.decode().catch(() => undefined);
      fetched.set(src, p);
    }
    return p;
  });
  return Promise.race([Promise.all(each).then(() => undefined), wait(most)]);
}
