import KIT from './kit.txt';

/**
 * Where the illustrator's code runs: a sandboxed page (public/manifest.json) inside the side panel, with no internet, no
 * extension, no page and no storage. Each program gets a worker of its own there, which is stopped once it has answered or
 * taken too long. All that ever comes out is one text, which is then cleaned like any drawn picture.
 */
const MOST_MS = 8000;
const MOST_CHARS = 8_000_000;

interface Job {
  job: number;
  program: string;
  id: string;
}
export interface Finished {
  job: number;
  svg?: string;
  error?: string;
}

// (in a block of its own, so that a name may be used again)
/** (The program is in a block of its own, so that it may use a name the tools have.) */
function run({ job, program, id }: Job): void {
  const source = `${KIT}\nconst pictures = {};\n{\n${program}\n}\ntry {\n const draw = pictures[${JSON.stringify(id)}];\n if (typeof draw !== 'function') throw new Error('There is no pictures[${JSON.stringify(id).replace(/'/g, '')}].');\n postMessage({ svg: String(draw()) });\n} catch (e) { postMessage({ error: String((e && e.message) || e) + ' ' + String((e && e.stack) || '').split('\\n')[1] }); }`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(url);
  let over = false;
  const done = (r: Omit<Finished, 'job'>) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    worker.terminate();
    URL.revokeObjectURL(url);
    window.parent.postMessage({ job, ...r } satisfies Finished, '*');
  };
  const timer = setTimeout(() => done({ error: 'It took too long to draw: is there a loop that never ends, or too much in it?' }), MOST_MS);
  worker.onmessage = (e: MessageEvent<{ svg?: unknown; error?: unknown }>) => {
    const { svg, error } = e.data ?? {};
    if (typeof svg === 'string' && svg.length <= MOST_CHARS) done({ svg });
    else done({ error: typeof error === 'string' ? error.slice(0, 400) : 'It comes out too big: draw less in it.' });
  };
  // (what is wrong with how it is written: it never starts)
  worker.onerror = (e) => {
    e.preventDefault();
    done({ error: `${e.message} (line ${e.lineno - KIT.split('\n').length - 2})`.slice(0, 400) });
  };
}

addEventListener('message', (e: MessageEvent<Job>) => {
  if (e.source === window.parent) run(e.data);
});
window.parent.postMessage({ job: 0 } satisfies Finished, '*'); // ready
