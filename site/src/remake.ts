import { cleanSvg } from '../../src/shared/svgPicture';
import { svgStudio, type Studio } from './svg-studio';

/**
 * The admin dashboard's Remake (docs/spec-remake.md): pictures our AI made wait in Review (as the AI left them) or the
 * Studio (someone changed them by hand). An admin approves them into the collection, changed or not, with labels, or
 * rejects them; and looks after the collection.
 */
interface Item {
  id: string;
  kind: 'drawn' | 'painted';
  by?: 'ai' | 'hand';
  edits: number;
  seen?: number;
  w: number;
  h: number;
  description: string;
  labels?: string[];
  needsChange?: boolean;
  at?: number;
  score?: number;
  /** The version shown (its fingerprint): a decision is only on what was seen. */
  version?: string;
  /** Whether what it means is known (to find ones like it). */
  alike?: boolean;
  /** In a list of ones alike: where it is, and how far from the one they are like (0: the same). */
  in?: 'waiting' | 'kept';
  distance?: number;
}
interface Answer {
  items: Item[];
  next: string | null;
  counts: { review: number; studio: number; kept: number };
  limits: { waiting: number; kept: number };
  collecting: boolean;
}
type Ask = <T>(method: string, path: string, body?: unknown) => Promise<T>;
type Act = (work: () => Promise<string | void>) => Promise<void>;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const labelsOf = (text: string): string[] => text.split(',').map((l) => l.trim()).filter(Boolean);

/** A painting's small picture (a JPEG, at most 384 pixels, on white), for the AI to see when it searches. */
async function smallJpeg(blob: Blob): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 384 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  } catch {
    return undefined;
  }
}

export function setUpRemake(ask: Ask, act: Act, token: () => Promise<string>): () => Promise<void> {
  let queue: 'review' | 'studio' | 'kept' = 'review';
  let sort: 'score' | 'seen' | 'edits' | 'newest' = 'score';
  let items: Item[] = [];
  let next: string | null = null;
  /** Showing the ones like a picture, instead of a list. */
  let alikeOf: Item | null = null;
  let studio: Studio | null = null;
  /** The pictures, fetched with the admin's sign-in (they are not public). */
  const shown = new Map<string, string>();
  async function picture(id: string, where: 'waiting' | 'kept', version?: string): Promise<Blob> {
    const r = await fetch(`/api/admin/remake/file?id=${encodeURIComponent(id)}&in=${where}${version ? `&v=${version}` : ''}`, { headers: { authorization: `Bearer ${await token()}` } });
    if (r.status === 409) throw new Error('A newer version of it came meanwhile: open the list again.');
    if (!r.ok) throw new Error('The picture could not be loaded.');
    return r.blob();
  }
  const where = (it?: Item) => (it?.in ?? (queue === 'kept' ? 'kept' : 'waiting')) as 'waiting' | 'kept';

  async function load(more = false): Promise<void> {
    alikeOf = null;
    const after = more && next ? `&after=${encodeURIComponent(next)}` : '';
    const a = await ask<Answer>('GET', `/remake?queue=${queue}&sort=${sort}${after}`);
    items = more ? [...items, ...a.items] : a.items;
    next = a.next;
    for (const b of document.querySelectorAll<HTMLElement>('[data-queue]')) {
      const q = b.dataset.queue as keyof Answer['counts'];
      b.textContent = `${{ review: 'Review', studio: 'Studio', kept: 'Collection' }[q]} (${a.counts[q]})`;
      b.setAttribute('aria-pressed', String(q === queue));
    }
    $('remake-collect').textContent = a.collecting ? 'Stop collecting' : 'Start collecting';
    $('remake-collect').dataset.on = String(a.collecting);
    $('remake-state').textContent = `${a.collecting ? 'Collecting pictures our AI makes.' : 'Not collecting: no pictures are sent. Turn this on only once the Terms and Privacy pages say so.'} ${a.counts.review + a.counts.studio} of ${a.limits.waiting} waiting; ${a.counts.kept} of ${a.limits.kept} in the collection.`;
    $('remake-more').hidden = !next;
    $('remake-alike-note').hidden = true;
    await grid();
  }

  async function grid(): Promise<void> {
    const cards = items.map((it) => {
      const card = el('article', 'remake-card');
      const img = el('img');
      img.alt = it.description;
      img.loading = 'lazy';
      const key = `${where(it)}/${it.id}/${it.version ?? ''}`;
      if (shown.has(key)) img.src = shown.get(key)!;
      else void picture(it.id, where(it), it.version).then((b) => {
        const url = URL.createObjectURL(b);
        shown.set(key, url);
        img.src = url;
      }, () => (img.alt = 'Could not be loaded'));
      const facts = [...(it.distance !== undefined ? [`${Math.round((1 - it.distance) * 100)}% alike`, it.in === 'kept' ? 'in the collection' : 'waiting'] : []), it.kind, `${it.edits} change${it.edits === 1 ? '' : 's'}`, ...(it.seen ? [`made ${it.seen} more time${it.seen === 1 ? '' : 's'} for others`] : []), ...(it.needsChange ? ['needs change'] : [])];
      const open = el('button', 'remake-open');
      open.type = 'button';
      open.append(img);
      open.addEventListener('click', () => void openOne(it));
      card.append(open, el('p', 'remake-desc', it.description), el('p', 'muted small', facts.join(' · ')));
      if (it.labels?.length) card.append(el('p', 'small', it.labels.join(', ')));
      return card;
    });
    $('remake-grid').replaceChildren(...(cards.length ? cards : [el('p', 'muted', alikeOf ? 'Nothing like it.' : queue === 'kept' ? 'Nothing in the collection yet.' : 'Nothing waiting.')]));
  }

  /** One picture, large: the studio for a drawing, and what to decide. */
  async function openOne(it: Item): Promise<void> {
    const dialog = $<HTMLDialogElement>('remake-dialog');
    const view = $('remake-view');
    const blob = await picture(it.id, where(it), it.version);
    const svgText = it.kind === 'drawn' ? await blob.text() : null;
    studio = null;
    if (svgText) {
      studio = svgStudio(view);
      if (!studio.load(svgText)) view.replaceChildren(el('p', 'muted', 'This drawing could not be opened.'));
    } else {
      const img = el('img', 'remake-big');
      img.src = URL.createObjectURL(blob);
      img.alt = it.description;
      view.replaceChildren(img);
    }
    $<HTMLInputElement>('remake-description').value = it.description;
    $<HTMLInputElement>('remake-labels').value = (it.labels ?? []).join(', ');
    $<HTMLInputElement>('remake-needs').checked = it.needsChange === true;
    $('remake-ai').hidden = !svgText;
    $('remake-facts').textContent = `${it.kind === 'drawn' ? 'Drawn' : 'Painted'}, ${it.w}×${it.h}, ${it.edits} change${it.edits === 1 ? '' : 's'}${it.by === 'hand' ? ', changed by hand' : ''}.`;
    $('remake-download').onclick = () => {
      const a = el('a');
      a.href = URL.createObjectURL(svgText ? new Blob([studio?.svg() ?? svgText], { type: 'image/svg+xml' }) : blob);
      a.download = `${it.description.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'picture'}.${svgText ? 'svg' : 'webp'}`;
      a.click();
    };
    const decide = (approve: boolean) => act(async () => {
      const drawing = studio?.svg();
      if (approve && svgText && !drawing) throw new Error('The drawing could not be cleaned.');
      const thumb = approve && !svgText ? await smallJpeg(blob) : undefined;
      await ask('POST', '/remake/decide', { id: it.id, version: it.version, thumb, approve, description: $<HTMLInputElement>('remake-description').value, labels: labelsOf($<HTMLInputElement>('remake-labels').value), needsChange: $<HTMLInputElement>('remake-needs').checked, ...(approve && drawing ? { svg: drawing } : {}) });
      dialog.close();
      await load();
      return approve ? 'Added to the collection.' : 'Rejected.';
    });
    const save = () => act(async () => {
      await ask('POST', '/remake/kept', { id: it.id, description: $<HTMLInputElement>('remake-description').value, labels: labelsOf($<HTMLInputElement>('remake-labels').value), needsChange: $<HTMLInputElement>('remake-needs').checked });
      dialog.close();
      await load();
      return 'Saved.';
    });
    const remove = () => act(async () => {
      if (!window.confirm('Remove this picture from the collection? It cannot be brought back.')) return;
      await ask('POST', '/remake/kept', { id: it.id, remove: true });
      dialog.close();
      await load();
      return 'Removed from the collection.';
    });
    const kept = where(it) === 'kept';
    $('remake-alike').hidden = !it.alike;
    $('remake-alike').onclick = () => void act(async () => {
      const a = await ask<{ items: Item[] }>('GET', `/remake/similar?id=${encodeURIComponent(it.id)}&in=${where(it)}`);
      dialog.close();
      alikeOf = it;
      items = a.items;
      next = null;
      $('remake-more').hidden = true;
      $('remake-alike-note').hidden = false;
      $('remake-alike-what').textContent = `Most like "${it.description}", the closest first.`;
      await grid();
    });
    $('remake-approve').hidden = $('remake-reject').hidden = kept;
    $('remake-save').hidden = $('remake-remove').hidden = !kept;
    $('remake-approve').onclick = () => void decide(true);
    $('remake-reject').onclick = () => void decide(false);
    $('remake-save').onclick = () => void save();
    $('remake-remove').onclick = () => void remove();
    // (a drawing in the collection is frozen: it is only looked at here)
    if (kept && studio) $('remake-ai').hidden = true;
    $('remake-ask').onclick = () => void act(async () => {
      const now = studio?.svg();
      const change = $<HTMLTextAreaElement>('remake-change').value.trim();
      if (!now || !change) throw new Error('Say what to change.');
      const r = await ask<{ svg: string }>('POST', '/remake/ai', { svg: now, ask: change });
      if (!cleanSvg(r.svg) || !studio?.load(r.svg, true)) throw new Error('The AI\'s drawing could not be used.');
      return 'Changed. Undo (Ctrl+Z) takes it back.';
    });
    dialog.showModal();
  }

  for (const b of document.querySelectorAll<HTMLElement>('[data-queue]'))
    b.addEventListener('click', () => {
      queue = b.dataset.queue as typeof queue;
      void act(() => load());
    });
  $('remake-alike-back').addEventListener('click', () => void act(() => load()));
  $<HTMLSelectElement>('remake-sort').addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    sort = v === 'seen' || v === 'edits' || v === 'newest' ? v : 'score';
    void act(() => load());
  });
  $('remake-more').addEventListener('click', () => void act(() => load(true)));
  $('remake-close').addEventListener('click', () => $<HTMLDialogElement>('remake-dialog').close());
  $('remake-collect').addEventListener('click', (e) => {
    const on = (e.currentTarget as HTMLElement).dataset.on !== 'true';
    if (on && !window.confirm('Start collecting the pictures our AI makes? Only do this once the Terms and Privacy pages say Web Whimsy keeps them.')) return;
    void act(async () => {
      await ask('POST', '/remake/collect', { on });
      await load();
      return on ? 'Collecting pictures.' : 'Stopped collecting.';
    });
  });
  return () => load();
}
