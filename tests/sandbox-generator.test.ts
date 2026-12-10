// The sandboxed picture generator's worker: the AI's script gets the kit and returns an SVG; anything else is said.
import { generatorWorker, GENERATE_LIMITS } from '../src/sandbox/worker';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

// the worker's surroundings: postMessage and onmessage on self
const g = globalThis as any;
const sent: any[] = [];
g.self = { postMessage: (m: unknown) => sent.push(m) };
generatorWorker();
const run = (code: string) => {
  sent.length = 0;
  g.self.onmessage({ data: { id: 1, code } });
  return sent[0];
};

let r = run('return kit.svg(kit.W, kit.H, kit.rect(0, 0, kit.W, kit.H, "#abc"));');
ok('a script returns its SVG', r.ok && r.id === 1 && r.svg === '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><defs></defs><rect x="0" y="0" width="1600" height="900" fill="#abc" /></svg>', r);
r = run('const d = kit.dice(4); let s = ""; for (let i = 0; i < 50; i++) s += kit.circle(d.between(0, 1600), d.between(0, 900), d.between(2, 6), d.pick(["#fff", "#ffe"])); return kit.svg(1600, 900, kit.group("stars", s));');
ok('loops and dice make many shapes', r.ok && (r.svg.match(/<circle/g) ?? []).length === 50 && r.svg.includes('<g id="stars"'), r);
const again = run('const d = kit.dice(4); let s = ""; for (let i = 0; i < 50; i++) s += kit.circle(d.between(0, 1600), d.between(0, 900), d.between(2, 6), d.pick(["#fff", "#ffe"])); return kit.svg(1600, 900, kit.group("stars", s));');
ok('the same seed draws the same picture', again.svg === r.svg);
r = run('return kit.svg(1600, 900, kit.hills(kit.dice(1), 700, 60, 5, "#9db77a"), kit.down("g", [[0, "#fff"], [1, "#000", 0.5]]));');
ok('hills and gradients from the kit', r.ok && /<path d="M0 900V[\d.]+C/.test(r.svg) && r.svg.includes('stop-opacity="0.5"'), r);
r = run('return 42;');
ok('a script that returns no SVG is told what to return', !r.ok && /must return the picture/.test(r.error));
r = run('throw new Error("oops")');
ok('a script that fails says why', !r.ok && /The script failed: oops/.test(r.error));
r = run('return (');
ok('a script that cannot be read says so', !r.ok && /The script failed/.test(r.error));
r = run('undeclared = 1; return "<svg></svg>";');
ok('scripts run in strict mode', !r.ok && /undeclared/.test(r.error));
ok('the limits are sensible', GENERATE_LIMITS.ms <= 10_000 && GENERATE_LIMITS.chars <= 2_000_000);

if (fails) process.exit(1);
