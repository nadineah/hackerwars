import type { VisualEdit } from './edits';
import type { ChatMessage, Conversation } from './types';

/**
 * Linear design history for one chat. Every version leaves a snapshot on an assistant entry: a reply with a change,
 * hand edits saved from Edit Mode (kind "edits"), or a replaced version brought back (kind "restore"). Those snapshots,
 * in order, are the chat's revisions. `revisionIndex` says which one is applied (none = the latest). Going back and
 * then making a new change discards the revisions after the active one (no branches).
 */

export interface RevisionEvent {
  id: string;
  kind: 'back' | 'forward';
  /** 0-based revision indexes. */
  from: number;
  to: number;
  createdAt: number;
}

/** The chat's revisions, oldest first: assistant replies that carry a design snapshot and were not discarded. */
export const revisionsOf = (c: Pick<Conversation, 'messages'>): ChatMessage[] => c.messages.filter((m) => m.role === 'assistant' && !!m.snapshot && !m.discarded);

/** The applied revision (0-based); the latest when none was chosen. -1 when the chat has none. */
export function activeIndex(c: Pick<Conversation, 'messages' | 'revisionIndex'>): number {
  const n = revisionsOf(c).length;
  if (!n) return -1;
  const i = c.revisionIndex;
  return typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < n ? i : n - 1;
}

/**
 * The chat's first version is its start when nothing was asked before it (a welcome entry: a theme begun by hand, a
 * first chat for a theme, a cleared chat, a copy). It can be gone back to, but has no number: numbers count changes.
 */
export function hasStart(c: Pick<Conversation, 'messages'>): boolean {
  const first = revisionsOf(c)[0];
  if (!first || first.kind) return false;
  const at = c.messages.indexOf(first);
  return !c.messages.slice(0, at).some((m) => m.role === 'user');
}

/** Revision `i`'s number as people (and the model) see it; null for the start. */
export function versionNumber(c: Pick<Conversation, 'messages'>, i: number): number | null {
  const n = hasStart(c) ? i : i + 1;
  return n > 0 ? n : null;
}

/** "version 3", or "the start". */
export function versionName(c: Pick<Conversation, 'messages'>, i: number): string {
  const n = versionNumber(c, i);
  return n === null ? 'the start' : `version ${n}`;
}

/**
 * None of the chat's versions has anything in it: the theme is still to be made. An empty first version is not a
 * theme made (the start of a new theme; a reply that tried something and took it back).
 */
export const nothingMade = (c: Pick<Conversation, 'messages'>): boolean => revisionsOf(c).every(({ snapshot: s }) => !s || (!s.css.trim() && !s.ops?.length && !s.edits?.length && !s.script?.code));

/** How many numbered versions the chat has (the start not counted). */
export const versionCount = (c: Pick<Conversation, 'messages'>): number => revisionsOf(c).length - (hasStart(c) ? 1 : 0);

/** The applied revision's element edits (null: a version saved before they were kept). */
export function activeEdits(c: Pick<Conversation, 'messages' | 'revisionIndex'>): VisualEdit[] | null {
  const snap = revisionsOf(c)[activeIndex(c)]?.snapshot;
  return snap?.edits ?? null;
}

/** The same value with every object's keys in order, so two equal edits always compare equal. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v;

/** Edits compared by what they do (not when or by whom they were saved). */
const editKey = (e: VisualEdit) => JSON.stringify(sorted({ ...e, updatedAt: 0, by: undefined, colourBy: undefined }));

/**
 * Whether these element edits differ from the applied version's (hand edits not yet in a version). A version saved
 * before edits were kept has no baseline: nothing counts as new until one is set (see captureHandEdits).
 */
export function editsSinceVersion(c: Pick<Conversation, 'messages' | 'revisionIndex'>, edits: VisualEdit[] | undefined): boolean {
  const kept = activeEdits(c);
  if (!kept) return false;
  const now = edits ?? [];
  return kept.length !== now.length || kept.some((e, i) => editKey(e) !== editKey(now[i]));
}

/** What changed between two lists of element edits, one line per element ("Heading “Welcome”: color, padding"). */
export function editChanges(before: VisualEdit[], after: VisualEdit[]): string[] {
  const old = new Map(before.map((e) => [e.id, e]));
  const out: string[] = [];
  for (const e of after) {
    const was = old.get(e.id);
    old.delete(e.id);
    if (was && editKey(was) === editKey(e)) continue;
    const props = new Set([...Object.keys(e.css), ...Object.keys(was?.css ?? {})].filter((p) => e.css[p] !== was?.css[p]));
    if (e.text !== was?.text) props.add('text');
    if (JSON.stringify(e.move) !== JSON.stringify(was?.move)) props.add('position');
    out.push(props.size ? `${e.label}: ${[...props].join(', ')}` : e.label);
  }
  for (const e of old.values()) out.push(`${e.label}: removed`);
  return out;
}

/** The request a reply answered (the user message just before it). */
export function requestOf(c: Conversation, reply: ChatMessage): string {
  const i = c.messages.indexOf(reply);
  for (let j = i - 1; j >= 0; j--) if (c.messages[j].role === 'user') return c.messages[j].text;
  return '';
}

/** For the model: which version is on the page and which earlier changes are not applied (application context). */
export function designHistoryNote(c: Conversation): string {
  const revs = revisionsOf(c);
  if (!revs.length) return '';
  const p = activeIndex(c);
  const n = revs.length;
  const num = (i: number) => versionNumber(c, i);
  const shown = num(p);
  const lines = [
    shown === null
      ? 'The page shows the start of this chat (before any change made in it); <current_design> is exactly that. Base your changes on it, not on what the conversation says was done later.'
      : `The page shows version ${shown} of ${versionCount(c)} of this design; <current_design> is exactly that version. Base your changes on it, not on what the conversation says was done later.`,
  ];
  const byHand = revs.flatMap((m, i) => (m.kind === 'edits' ? [num(i)] : []));
  if (byHand.length) lines.push(`Version${byHand.length > 1 ? 's' : ''} ${byHand.join(', ')} ${byHand.length > 1 ? 'are' : 'is'} hand edits made by the user in the editor.`);
  if (p < n - 1) lines.push(`The user went back: the changes of version${n - p > 2 ? 's' : ''} ${num(p + 1)}${n - p > 2 ? `-${num(n - 1)}` : ''} are undone and NOT applied now. A new change replaces them.`);
  // what was tried and taken back, so it is not suggested again (the replies themselves are left out of the chat)
  const undone = [...revs.slice(p + 1), ...c.messages.filter((m) => m.discarded)].filter((m) => !m.kind).map((m) => requestOf(c, m)).filter(Boolean);
  for (const r of undone.slice(-3)) lines.push(`Undone by the user: "${r.slice(0, 100)}"`);
  const lastAi = [...c.messages].reverse().find((m) => m.role === 'assistant')?.createdAt ?? 0;
  const recent = (c.events ?? []).filter((e) => e.createdAt > lastAi).slice(-4);
  if (recent.length) lines.push(`Since the last reply the user ${recent.map((e) => `went ${e.kind} from ${versionName(c, e.from)} to ${versionName(c, e.to)}`).join(', then ')}.`);
  return lines.join('\n');
}

/** How a reply is labelled in the conversation the model sees. */
export function historyLabel(c: Conversation, m: ChatMessage): string {
  if (m.role !== 'assistant') return '';
  if (m.discarded) return '[discarded: this change was undone and replaced; not applied]';
  const revs = revisionsOf(c);
  const i = revs.indexOf(m);
  if (i < 0) return '';
  const p = activeIndex(c);
  const name = versionName(c, i);
  return i > p ? `[${name}: undone by the user, not applied now]` : `[${name}${i === p ? ', the one applied now' : ''}]`;
}

/**
 * The messages that led to the version on the page: replies that were undone (after going Back) or discarded, and the
 * requests that produced them, are left out, so the model cannot pick their changes up again.
 */
export function appliedMessages(c: Conversation): ChatMessage[] {
  const revs = revisionsOf(c);
  const p = activeIndex(c);
  const undone = new Set(revs.slice(p + 1).map((m) => m.id));
  const out: ChatMessage[] = [];
  for (const m of c.messages) {
    if (m.kind) continue; // a version made by hand or brought back: not a message (the history note covers it)
    if (m.role === 'assistant' && (m.discarded || undone.has(m.id))) {
      if (out[out.length - 1]?.role === 'user') out.pop(); // the request that produced it
      continue;
    }
    out.push(m);
  }
  return out;
}

/** A targeted edit: the current design stays exactly as it is and the new rules (and ops) go on top. */
export function layerEdit<T>(base: { css: string; ops: T[] }, add: { css: string; ops: T[] }): { css: string; ops: T[] } {
  const extra = add.css.trim();
  return { css: extra ? `${base.css.trimEnd()}\n\n${extra}\n` : base.css, ops: [...base.ops, ...add.ops] };
}
