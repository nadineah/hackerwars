/** The numbers on the admin dashboard, drawn. (What they are: server/src/core/stats.ts.) */
interface Conversion {
  of: number;
  became: number;
}
export interface Stats {
  days: { day: string; spent: number; revenue: number; visitors: number; joined: number }[];
  spent: number;
  spentEver: number;
  freeSpent: number;
  adminSpent: number;
  checks: number;
  revenue: number;
  owed: number;
  subscribers: number;
  themes: number;
  openReports: number;
  incidents: number;
  models: [string, number][];
  adminModels?: [string, number][];
  n: Record<string, number | undefined>;
  led: Record<string, Conversion>;
  accounts: { email: string; admin?: boolean; plan: string; suspended: boolean; month: number; ever: number; left: number }[];
  hits: { email: string; limit: string; at: number; times: number }[];
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const svg = (tag: string, attrs: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const dollars = (micros: number): string => `${micros < 0 ? '-' : ''}$${Math.abs(micros / 1_000_000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** A credit is a cent of AI. */
const credits = (micros: number): string => `${Math.round(micros / 10_000).toLocaleString()} credits`;
const whole = (n: number): string => n.toLocaleString();
const shortDay = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

const LIMITS: Record<string, string> = {
  noPlan: 'Free AI used up, no plan',
  ranOut: 'Subscriber ran out of credits',
  themeLimit: 'Used up their free themes',
  freeCap: 'The limit on everyone’s free AI was reached',
  plusOnly: 'Asked for something that comes with paying',
  tooMany: 'Too many requests at once',
  busyToday: 'Your daily spending limit was reached',
  aiOff: 'AI was switched off',
};

export function showStats(s: Stats): void {
  const n = (what: string): number => s.n[what] ?? 0;

  const tile = (label: string, value: string, note = ''): HTMLElement => {
    const t = el('div');
    t.append(el('span', label), el('b', value), ...(note ? [el('small', note)] : []));
    return t;
  };
  $('tiles').replaceChildren(
    tile('AI spending', dollars(s.spent), `${credits(s.spent)}; ${dollars(s.spentEver)} since the start`),
    tile('Income', dollars(s.revenue), 'before Stripe’s fees'),
    tile('Left after AI', dollars(s.revenue - s.spent - s.checks), 'before Stripe’s fees and hosting'),
    tile('Subscribers now', whole(s.subscribers), `${whole(n('subscribed'))} new, ${whole(n('cancelled'))} ended`),
    tile('Credits not used yet', dollars(s.owed), 'what people could still spend'),
    tile('Free AI', dollars(s.freeSpent), 'introductory credit used (inside AI spending)'),
    tile('Admins’ AI', dollars(s.adminSpent ?? 0), 'kept apart: not in AI spending'),
    tile('Checking shared themes', dollars(s.checks), 'AI you pay for'),
    tile('Visitors', whole(n('visitors')), `${whole(n('views'))} pages opened`),
    tile('New accounts', whole(n('joined')), `${whole(n('waitlist'))} joined the waitlist`),
    tile('Previews', whole(n('previews')), `${whole(n('downloads'))} downloads`),
    tile('Themes online', whole(s.themes), `${whole(n('shared'))} shared, ${whole(n('refused'))} refused`),
    tile('Child safety incidents', whole(s.incidents), s.incidents ? 'open: see Moderation' : 'none open'),
    tile('Open reports', whole(s.openReports), `${whole(n('reported'))} in this time`),
  );

  bars($('chart-spent'), s.days.map((d) => ({ day: d.day, value: d.spent })), dollars);
  bars($('chart-visitors'), s.days.map((d) => ({ day: d.day, value: d.visitors })), whole);

  const row = (label: string, c: Conversion, who: string): HTMLElement => {
    const share = c.of ? Math.min(1, c.became / c.of) : 0;
    const r = el('li', '', 'share');
    const bar = el('progress');
    bar.max = 1;
    bar.value = share;
    bar.setAttribute('aria-hidden', 'true');
    r.append(el('span', label), el('b', c.of ? `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%` : '–'), bar, el('small', c.of ? `${whole(c.became)} of ${whole(c.of)} ${who}` : 'Nobody yet'));
    return r;
  };
  $('shares').replaceChildren(
    row('Visited, then joined the waitlist', { of: n('visitors'), became: n('waitlist') }, 'visitors'),
    row('Visited, then made an account', { of: n('visitors'), became: n('joined') }, 'visitors'),
    row('Opened a theme, then previewed it', { of: n('themeViews'), became: n('previews') }, 'page views'),
    row('Previewed, then downloaded', s.led.previewedDownloaded, 'people'),
    row('Previewed, then subscribed', s.led.previewedPaid, 'people'),
    row('Used up their free themes, then subscribed', s.led.themeLimitPaid, 'people'),
    row('Used up their free AI, then subscribed', s.led.noPlanPaid, 'people'),
    row('Used free AI, then subscribed', s.led.freeAiPaid, 'people'),
    row('Made an account, then subscribed', s.led.joinedPaid, 'people'),
  );

  $('limits').replaceChildren(...table(['What happened', 'Times'], Object.entries(LIMITS).map(([k, label]) => [label, whole(n(k))])));
  $('hits').replaceChildren(...(s.hits.length ? table(['When', 'Who', 'What'], s.hits.map((h) => [new Date(h.at).toLocaleString(), h.email, `${LIMITS[h.limit] ?? h.limit}${h.times > 1 ? ` (${h.times} times)` : ''}`])) : [el('caption', 'Nobody yet.')]));
  $('models').replaceChildren(...(s.models.length ? table(['Model', 'Spent'], s.models.map(([m, cost]) => [m, dollars(cost)])) : [el('caption', 'Nothing yet.')]));
  $('admin-models').replaceChildren(...(s.adminModels?.length ? table(['Model', 'Spent'], s.adminModels.map(([m, cost]) => [m, dollars(cost)])) : [el('caption', 'Nothing yet.')]));
  $('spenders').replaceChildren(
    ...(s.accounts.length
      ? table(['Account', 'Plan', 'This month', 'Ever', 'Left'], s.accounts.map((a) => [a.email, `${a.admin ? 'Admin' : a.plan === 'plus' ? 'Subscriber' : 'Free'}${a.admin && a.plan === 'plus' ? ', subscriber' : ''}${a.suspended ? ', suspended' : ''}`, `${dollars(a.month)} (${credits(a.month)})`, `${dollars(a.ever)} (${credits(a.ever)})`, dollars(a.left)]))
      : [el('caption', 'Nobody has used the AI yet.')]),
  );
}

function table(heads: string[], rows: string[][]): HTMLElement[] {
  const head = el('thead');
  const tr = el('tr');
  tr.append(...heads.map((h) => el('th', h)));
  head.append(tr);
  const body = el('tbody');
  for (const r of rows) {
    const line = el('tr');
    line.append(...r.map((c) => el('td', c)));
    body.append(line);
  }
  return [head, body];
}

/** A round number at or above the highest bar. */
function ceiling(v: number): number {
  if (v <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map((m) => m * unit).find((m) => m >= v)!;
}

/** One bar a day. Pointing anywhere over a day says what it was; the same numbers are in a table below. */
function bars(box: HTMLElement, points: { day: string; value: number }[], say: (v: number) => string): void {
  const [W, H, LEFT, BOTTOM, TOP] = [720, 190, 62, 24, 10];
  const top = ceiling(Math.max(...points.map((p) => p.value)));
  const step = (W - LEFT) / points.length;
  const width = Math.max(2, Math.min(24, step - 2));
  const y = (v: number): number => TOP + (H - TOP - BOTTOM) * (1 - v / top);
  const pic = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': box.dataset.title ?? '' });
  const label = (x: number, at: number, text: string, anchor: string) => {
    const t = svg('text', { x, y: at, 'text-anchor': anchor, class: 'chart-label' });
    t.textContent = text;
    pic.append(t);
  };
  for (const v of [0, top / 2, top]) {
    pic.append(svg('line', { x1: LEFT, x2: W, y1: y(v), y2: y(v), class: v ? 'chart-grid' : 'chart-base' }));
    // (half of 1 visitor is nobody)
    if (say(v) !== say(0) || v === 0) label(LEFT - 8, y(v) + 4, Number.isInteger(v) || top >= 10 ? say(v) : '', 'end');
  }
  const tip = el('div', '', 'chart-tip');
  tip.hidden = true;
  points.forEach((p, i) => {
    const x = LEFT + i * step + (step - width) / 2;
    const h = Math.max(0, y(0) - y(p.value));
    const r = Math.min(4, width / 2, h);
    const bar = svg('path', { d: h ? `M${x} ${y(0)}V${y(p.value) + r}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z` : '', class: 'chart-bar' });
    const over = svg('rect', { x: LEFT + i * step, y: 0, width: step, height: H - BOTTOM, fill: 'transparent' });
    over.addEventListener('pointerenter', () => {
      bar.classList.add('on');
      tip.replaceChildren(el('b', say(p.value)), el('span', shortDay(p.day)));
      tip.hidden = false;
      tip.style.left = `${((LEFT + (i + 0.5) * step) / W) * 100}%`;
    });
    over.addEventListener('pointerleave', () => {
      bar.classList.remove('on');
      tip.hidden = true;
    });
    pic.append(bar, over);
    if (i === 0 || i === points.length - 1 || (points.length > 7 && i === Math.floor(points.length / 2)) || points.length === 7) label(LEFT + (i + 0.5) * step, H - 6, shortDay(p.day), i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle');
  });
  const plot = el('div', '', 'chart-plot');
  plot.append(pic, tip);
  const more = el('details');
  const t = el('table', '', 'desk-table');
  t.append(...table(['Day', box.dataset.title ?? ''], [...points].reverse().map((p) => [shortDay(p.day), say(p.value)])));
  more.append(el('summary', 'As a table'), t);
  box.replaceChildren(plot, more);
}
