import { tokensIn, type ArtRecord } from '../shared/art';
import { withCode } from '../shared/script';
import { commitDesignAndConversation, getConversation, getDesignsForHost, putConversation } from '../shared/storage';
import type { ChatMessage, ContentState, Conversation, Design, DomOp, Usage } from '../shared/types';
import type { VisualEdit } from '../shared/edits';

/**
 * A chat turn's later versions (docs/spec-claude-agent.md): after a turn's design is saved, Claude may check it and
 * submit again; each submission becomes that turn's design and snapshot, never over something that changed meanwhile.
 */

/** The turn a version belongs to: its tab, design and chat message. */
export interface TurnContext {
  tabId: number;
  signal: AbortSignal;
  designId: string;
  designHost: string;
  conversationId: string;
  /** The assistant message of this turn; its snapshot follows each saved version. */
  botMessageId: string;
  /** Serialises storage writes with everything else in the background. */
  enqueue: <T>(job: () => Promise<T>) => Promise<T>;
  /** For tests: how long to let the page settle after a version is applied. */
  settleMs?: number;
}

export interface Version {
  css: string;
  ops: DomOp[];
  /** The element edits, when Claude changed them (rules for their selectors); absent: as they are. */
  edits?: VisualEdit[];
  /** The theme's own rule for the site's see-through boxes is in this CSS (a new theme, once: content/seeThrough.ts). */
  seeThroughSaved?: boolean;
  /** The design's script, when this save changes it: its text, or null to take it away; absent: as it is. */
  script?: { code: string; about: string; siteCode?: boolean } | null;
}

const addUsage = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0),
  cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
});

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('Aborted', 'AbortError'))), { once: true });
  });

/** How long the page is given to settle once a version shows (tests set it to 0). */
export const settle = { ms: 1800 };

/** Waits until the page shows this version of the design, then a moment longer for pictures, fonts and the colour checks. */
export async function waitForVersion(ctx: TurnContext, version: number): Promise<boolean> {
  const until = Date.now() + 10_000;
  while (Date.now() < until) {
    const state = (await chrome.tabs.sendMessage(ctx.tabId, { type: 'ww:getState' }).catch(() => null)) as ContentState | null;
    if (state && state.versions?.[ctx.designId] === version && state.applied) {
      await sleep(ctx.settleMs ?? settle.ms, ctx.signal);
      return true;
    }
    await sleep(250, ctx.signal);
  }
  return false;
}

/** Saves a version as the chat's design (and the turn's snapshot); returns its new version stamp, or null if the chat changed meanwhile. */
export async function saveVersion(ctx: TurnContext, v: Version, expectCss: string, art: Map<string, ArtRecord>, usage: Usage, reply?: string): Promise<number | null> {
  return ctx.enqueue(async () => {
    const design = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
    const convo = await getConversation(ctx.conversationId);
    const last = convo?.messages[convo.messages.length - 1];
    // something else changed the design or the chat while Claude was working: never overwrite it
    if (!design || !convo || design.css !== expectCss || last?.id !== ctx.botMessageId || convo.revisionIndex !== undefined) return null;
    const used = new Set(tokensIn(`${v.css}\n${JSON.stringify(v.ops)}`));
    const keep = new Map([...art].filter(([t]) => used.has(t)));
    const now = Date.now();
    const withEdits = v.edits ? { edits: v.edits.length ? v.edits : undefined, editsUpdatedAt: Math.max(now, (design.editsUpdatedAt ?? 0) + 1) } : {};
    // (a changed script keeps the design's approvals: a text approved before runs again, a new one waits for approval)
    const script = v.script === undefined ? design.script : v.script ? withCode(design.script, v.script.code, v.script.about, v.script.siteCode) : undefined;
    const next: Design = { ...design, script, css: v.css, ops: v.ops, ...withEdits, ...(v.seeThroughSaved ? { seeThroughSaved: true } : {}), updatedAt: now, usage: addUsage(design.usage ?? { inputTokens: 0, outputTokens: 0 }, usage) };
    const messages = convo.messages.map((m) => (m.id === ctx.botMessageId ? { ...m, snapshot: { ...m.snapshot, css: v.css, ops: v.ops, ...(v.edits ? { edits: v.edits } : {}), ...(v.script !== undefined ? { script: script ? { code: script.code, about: script.about, ...(script.siteCode ? { siteCode: true } : {}) } : undefined } : {}) }, ...(reply !== undefined ? { text: reply } : {}), usage: addUsage(m.usage ?? { inputTokens: 0, outputTokens: 0 }, usage) } : m));
    const nextConvo: Conversation = { ...convo, messages, updatedAt: now };
    const ok = await commitDesignAndConversation(next, nextConvo, { art: keep });
    if (!ok) return null;
    // the version stamp the design was actually saved with (the save sets its own time)
    return (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId)?.updatedAt ?? null;
  });
}

/** Changes the turn's reply (its text, what it cost), without touching the design. */
export async function updateReply(ctx: TurnContext, change: (m: ChatMessage) => Partial<ChatMessage>): Promise<void> {
  await ctx.enqueue(async () => {
    const convo = await getConversation(ctx.conversationId);
    if (!convo || convo.messages[convo.messages.length - 1]?.id !== ctx.botMessageId) return;
    await putConversation({ ...convo, messages: convo.messages.map((m) => (m.id === ctx.botMessageId ? { ...m, ...change(m) } : m)) });
  });
}

/** Sets the turn's reply text, without touching the design. */
export const setReply = (ctx: TurnContext, text: string): Promise<void> => updateReply(ctx, () => ({ text }));
