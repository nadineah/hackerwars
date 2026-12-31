import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { interactiveOn, PermissionsMenu, ScriptApproval, ScriptSettings, ScriptSetup, siteCodeOn } from './Scripts';
import { Reveal } from './Reveal';
import { appliesOn, appliesTo, isAutoName, normalizePath, scopeOf, pageKind } from '../shared/scope';
import { OWN_KEYS, SITE_URL } from '../shared/site';
import { creditWords, FREE_CREDITS } from '../shared/credits';
import { creditsAbout, modelName, PAINTER } from '../shared/creditEstimate';
import { GuideCards, GuideFlow, type Answers } from './Guided';
import { emptyAnswers, guidePrompt, type GuideKind } from './guidePrompt';
import { readActiveTab, useActiveTab, type TabInfo } from './useActiveTab';
import { useAttachments, type Attachment } from './useAttachments';
import { chatForTab, chatTarget, themesOn, type Pin } from './chatForTab';
import { Notices, type Notice } from './Notices';
import { ABUSE_EMAIL, HELLO_EMAIL, HELP_EMAIL } from '../../server/src/core/contact';
import { AccountCard, Upgrade, useAccount } from './Account';
import { DESIGNER_MENU, ILLUSTRATOR_MENU, ModelSelect, Stepper } from './ModelPickers';
import { CheckIcon, ChatIcon, InfoIcon, LockIcon, GearIcon, HistoryIcon, LibraryIcon, PageIcon, EyeIcon, CameraIcon, ImageIcon, PlusIcon, StopIcon, PaperclipIcon, ScissorsIcon, ArrowLeftIcon, PencilIcon, UndoIcon, RedoIcon, SparkleIcon } from './Icons';
import { Editor } from './Editor';
import { GeminiKey } from './GeminiKey';
import { costLine, DevBar } from './DevBar';
import type { ClaudeTurn } from '../shared/claudePlan';
import { FileMenu } from './FileMenu';
import { activeIndex, editsSinceVersion, nothingMade, revisionsOf, versionCount, versionName, versionNumber, type RevisionEvent } from '../shared/revisions';
import { DesignRow, GroupHead, HistoryView, LibraryView, siteName, type LibCtx } from './Library';
import { applyTheme, cacheTheme, cachedTheme } from './theme';
import {
  getAllConversations,
  getAllDesigns,
  FAVICONS_KEY,
  getDesignsForHost,
  getFavicons,
  getSettings,
  getUsage,
  isConvoKey,
  isSiteKey,
  isUsageKey,
  getPrefs,
  savePrefs,
  saveModelSettings,
  saveArtModel,
  saveEditorAi,
  saveThinking,
  savePreviewsSetting,
  saveTheme,
  siteKey,
  simplified,
} from '../shared/storage';
import { readChatMode, saveChatMode, type ChatMode } from './chatMode';
import { ACT_KEY, applyActChange, type ActChange, type ActPrefs } from '../shared/act';
import { isPrivateHost } from '../shared/network';
import { mutate as sendMutate } from './mutate';
import {
  DEFAULT_MODEL,
  MAX_ATTACHMENTS,
  MODEL_OPTIONS,
  DESIGNER_MODELS,
  ART_MODELS,
  DEFAULT_ART_MODEL,
  DEFAULT_THINKING,
  DEFAULT_EDITOR_AI,
  EDITOR_DESIGNER_MODELS,
  EDITOR_ART_MODELS,
  type EditorAi,
  THINKING,
  choiceLabel,
  type Thinking,
  THEME_OPTIONS,
  providerOf,
  supportsImages,
  type BackgroundMessage,
  type Conversation,
  type ChatMessage,
  type Design,
  type DesignScope,
  type GenerateResponse,
  type Provider,
  type Settings,
  type UsageStats,
  type UsageTotals,
  totalTokens,
  usageMonth,
  INTENSITY_LEVELS,
  levelsIn,
  levelIn,
  DEFAULT_LEVEL,
  NEW_DESIGN_LEVEL,
  FREE_LEVELS,
  clampLevel,
  hasFull,
  levelOf,
} from '../shared/types';

/** The models a chat can use: the designers (types.ts DESIGNER_MODELS). */
const CHAT_MODELS: { id: string; label: string }[] = MODEL_OPTIONS;

type MutateAction =
  | { action: 'resetUsage' }
  | { action: 'activate'; id: string | null; enabled?: boolean }
  | { action: 'setScope'; id: string; scope: DesignScope; path: string }
  | { action: 'copyDesign'; sourceHost: string; sourceId: string; scope: DesignScope; path: string; asCopy?: boolean }
  | { action: 'chatFor'; id: string }
  | { action: 'clearChat'; id: string }
  | { action: 'undoClearChat'; id: string }
  /** Deletes a design and its chat. */
  | { action: 'delete'; id: string }
  | { action: 'exportDraft'; id: string }
  | { action: 'saveFavicon'; dataUrl: string }
  | { action: 'capturePreview'; id: string }
  | { action: 'clearThumbs' }
  | { action: 'rename'; id: string; name: string }
  | { action: 'deleteConversation'; id: string }
  | { action: 'restore'; conversationId: string; messageId: string }
  | { action: 'stepRevision'; conversationId?: string; designId?: string; dir: -1 | 1 }
  | { action: 'saveVersion'; id: string; baseline?: boolean }
  | { action: 'newTheme'; scope: 'site' | 'page'; path: string }
  | { action: 'dropIfEmpty'; id: string };

/** The panel's writes (see ./mutate), limited to the actions it makes. */
const mutate = (host: string, m: MutateAction) => sendMutate(host, m);
/** The host for writes that belong to no site (token counts, all previews). */
const NO_SITE = '';

/** Which chat was last open for each site, so coming back to a site (or reopening the panel) brings its chat back. */
const CHAT_MEMORY_KEY = 'ww.chatByHost';
function loadChatMemory(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(CHAT_MEMORY_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function saveChatMemory(m: Record<string, string>): void {
  try {
    localStorage.setItem(CHAT_MEMORY_KEY, JSON.stringify(m));
  } catch {
    /* not remembered */
  }
}

type View = 'chat' | 'page' | 'library' | 'history';

/** Is this tab Web Whimsy's upload page (where Share sends a design)? */
function onUploadPage(url: string | undefined): boolean {
  try {
    const u = new URL(url ?? '');
    const ours = u.origin === new URL(SITE_URL).origin || u.hostname === 'webwhimsy.com' || u.hostname === 'www.webwhimsy.com';
    return ours && u.pathname.replace(/\/+$/, '') === '/publish';
  } catch {
    return false;
  }
}

/** A message being worked on in the background. Several can run at once (one per chat), each tied to the tab it came from. */
interface Job {
  requestId: string;
  tabId: number;
  host: string;
  path: string;
  scope: DesignScope;
  /** The chat it continues; null while a new chat's first design is being made. */
  convoId: string | null;
  /** The draft slot it was sent from (to give the text back if it fails). */
  key: string;
  text: string;
  shot: number;
  images: number;
  stage: string;
  newSession: boolean;
  illustrations: boolean;
  /** When it was sent: what the chat saves for it meanwhile shows once it is done (one reply, not each step). */
  startedAt: number;
}

/** At most this many messages are worked on at once. */
const MAX_JOBS = 3;

/**
 * This site's cards: the designs on here right now first, then the rest by when they were last switched on or used
 * (most recent first). Designs saved before this was recorded fall back to when they were last changed.
 */
const byLastActive = (host: string) => (a: Design, b: Design) => {
  const onHere = (d: Design) => (d.enabled ? 1 : 0);
  const when = (d: Design) => d.lastActiveAt ?? d.updatedAt ?? d.createdAt ?? 0;
  return onHere(b) - onHere(a) || when(b) - when(a) || a.name.localeCompare(b.name);
};

/** "1 hand edit", "3 hand edits". */
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Messages and Back/Forward events in time order. */
function timeline(c: Conversation): ({ m: ChatMessage } | RevisionEvent)[] {
  const items: ({ m: ChatMessage; at: number } | (RevisionEvent & { at: number }))[] = [
    ...c.messages.map((m) => ({ m, at: m.createdAt })),
    ...(c.events ?? []).map((e) => ({ ...e, at: e.createdAt })),
  ];
  return items.sort((a, b) => a.at - b.at);
}

/** Animated ellipsis for loading states. */
function Dots() {
  return (
    <span className="dots" aria-hidden="true">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** e.g. "4.2k in (3.1k cached) · 1.8k out" */
function fmtUsage(u: NonNullable<Design['usage']>): string {
  const read = u.cacheReadTokens ?? 0;
  const total = u.inputTokens + read + (u.cacheWriteTokens ?? 0);
  return `${k(total)} in${read ? ` (${k(read)} cached)` : ''} · ${k(u.outputTokens)} out`;
}

const fmt = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** 1,234 -> "1.2k", 2,500,000 -> "2.50M". The exact figure goes in a tooltip. */
const fmtTokens = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

const CONTACTS = [
  ['Questions or problems', HELP_EMAIL],
  ['Report a theme or a person', ABUSE_EMAIL],
  ['Say hello', HELLO_EMAIL],
];
const NEEDS_FOR_IMAGES = 'Painting pictures uses OpenAI’s image model: add an OpenAI API key in Settings.';
const PROVIDER_LABEL: Record<Provider, string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI (GPT)' };

/** A proportional bar. Segments with no tokens are not drawn. */
function Bar({ parts, label }: { parts: { cls: string; value: number; title: string }[]; label: string }) {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="bar" role="img" aria-label={label}>
      {sum > 0 &&
        parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.cls} className={`bar-seg ${p.cls}`} style={{ width: `${(p.value / sum) * 100}%` }} title={p.title} />
          ))}
    </div>
  );
}

export function UsageSection({
  usage,
  selected,
  onReset,
}: {
  usage: UsageStats | null;
  selected: Provider;
  onReset: () => void;
}) {
  if (!usage) return <p className="hint">Loading usage…</p>;
  const providers: Provider[] = ['anthropic', 'openai'];
  const totals: Record<Provider, UsageTotals> = { anthropic: usage.anthropic, openai: usage.openai };
  const grand = providers.reduce((a, p) => a + totalTokens(totals[p]), 0);
  const models = Object.entries(usage.byModel);

  return (
    <div className="usage">
      <div className="usage-head">
        <span className="field-label">Total so far</span>
        <strong title={`${grand.toLocaleString()} tokens`}>{fmtTokens(grand)} total</strong>
      </div>

      {grand === 0 ? (
        <p className="hint">Nothing used yet. Your first request will appear here.</p>
      ) : (
        <Bar
          label={`Share of total tokens: ${providers.map((p) => `${PROVIDER_LABEL[p]} ${fmtTokens(totalTokens(totals[p]))}`).join(', ')}`}
          parts={providers.map((p) => ({
            cls: `series-${p}`,
            value: totalTokens(totals[p]),
            title: `${PROVIDER_LABEL[p]}: ${totalTokens(totals[p]).toLocaleString()} tokens`,
          }))}
        />
      )}

      {providers.map((p) => {
        const t = totals[p];
        const total = totalTokens(t);
        return (
          <div key={p} className={p === selected ? 'usage-card selected' : 'usage-card'}>
            <div className="usage-row">
              <span className="usage-name">
                <i className={`dot series-${p}`} aria-hidden="true" />
                {PROVIDER_LABEL[p]}
                {p === selected && <em className="badge">selected model</em>}
              </span>
              <strong title={`${total.toLocaleString()} tokens`}>{fmtTokens(total)}</strong>
            </div>
            <Bar
              label={`${PROVIDER_LABEL[p]}: ${t.inputTokens} new input, ${t.cacheReadTokens + t.cacheWriteTokens} cached, ${t.outputTokens} output`}
              parts={[
                { cls: 'part-in', value: t.inputTokens, title: `New input: ${t.inputTokens.toLocaleString()}` },
                { cls: 'part-cache', value: t.cacheReadTokens + t.cacheWriteTokens, title: `Cached input: ${(t.cacheReadTokens + t.cacheWriteTokens).toLocaleString()}` },
                { cls: 'part-out', value: t.outputTokens, title: `Output: ${t.outputTokens.toLocaleString()}` },
              ]}
            />
            <div className="usage-legend">
              <span><i className="dot part-in" aria-hidden="true" />Input {fmtTokens(t.inputTokens)}</span>
              <span><i className="dot part-cache" aria-hidden="true" />Cached {fmtTokens(t.cacheReadTokens + t.cacheWriteTokens)}</span>
              <span><i className="dot part-out" aria-hidden="true" />Output {fmtTokens(t.outputTokens)}</span>
              <span>{t.requests} {t.requests === 1 ? 'request' : 'requests'}</span>
            </div>
            {models
              .filter(([, m]) => m.provider === p)
              .map(([id, m]) => (
                <div key={id} className="usage-model">
                  <span>{id}</span>
                  <span title={`${totalTokens(m).toLocaleString()} tokens`}>{fmtTokens(totalTokens(m))}</span>
                </div>
              ))}
          </div>
        );
      })}

      <p className="hint">Token usage, not cost{usage.since ? `, since ${new Date(usage.since).toLocaleDateString()}` : ""}.</p>
      {grand > 0 && (
        <button className="ghost" onClick={onReset}>
          Reset counts
        </button>
      )}
    </div>
  );
}

/**
 * Which AI a person's credits go to: the credits each model has used in this browser, most first. An estimate from
 * this browser's own counts (creditEstimate.ts), said so in the words above and under the list and not before every
 * figure. No date and no reset (the owner, 2026-12-28: "extra confusion for no real benefit"). The account's exact
 * figures are in the Account card.
 * Credits, not tokens: a token of one model costs many times a token of another, so tokens do not say where credits went.
 */
export function CreditsByModel({ usage, month, monthly }: { usage: UsageStats | null; /** The account's running month (types.ts usageMonth). */ month: string; /** The account has monthly credits. */ monthly: boolean }) {
  if (!usage) return <p className="hint">Loading…</p>;
  // (counts of another month than the account's are over: the new month has used nothing here yet)
  const rows = Object.entries(usage.month === month ? usage.monthByModel ?? {} : {})
    .filter(([, m]) => m.requests > 0)
    .map(([id, m]) => ({ id, name: modelName(id), requests: m.requests, credits: creditsAbout(id, m) }))
    .sort((a, b) => (b.credits ?? 0) - (a.credits ?? 0));
  const most = Math.max(0, ...rows.map((r) => r.credits ?? 0));
  if (!rows.length) return <p className="hint">{monthly ? 'Nothing used yet this month.' : 'Nothing used yet. This fills in after your first request.'}</p>;
  return (
    <div className="usage">
      {rows.map((r) => (
        <div key={r.id} className="usage-card">
          <div className="usage-row">
            <span className="usage-name">{r.name}</span>
            <strong>{r.credits === null ? '' : creditWords(r.credits)}</strong>
          </div>
          <div className="bar" role="img" aria-label={r.credits === null ? r.name : `${r.name}: ${creditWords(r.credits)}`}>
            {most > 0 && (r.credits ?? 0) > 0 && <span className="bar-seg part-in" style={{ width: `${((r.credits ?? 0) / most) * 100}%` }} />}
          </div>
          <div className="usage-legend">
            <span>{r.requests.toLocaleString()} {r.id === PAINTER ? (r.requests === 1 ? 'picture' : 'pictures') : r.requests === 1 ? 'request' : 'requests'}</span>
          </div>
        </div>
      ))}
      <p className="hint">An estimate from this browser only. Find your exact balance under Account.</p>
    </div>
  );
}

/** A few levels as buttons side by side, one selected (Intensity): its description shows beside the label. */
function LevelChoice({ label, levels, value, onChange, disabled, lockedAbove, onLocked }: { label: string; levels: readonly { level: number; name: string; hint: string; warning?: string; extra?: boolean }[]; value: number; onChange: (level: number) => void; disabled?: boolean; /** Levels above this one come with a plan: shown with a padlock, and pressing one says so (onLocked) instead of choosing it. */ lockedAbove?: number; onLocked?: () => void }) {
  const cur = levels.find((l) => l.level === value) ?? levels[0];
  /** The extra level was just chosen: its burst plays once (the class goes when the button's pop ends). */
  const [burst, setBurst] = useState(false);
  const choice = (l: (typeof levels)[number], className: string) => {
    const locked = lockedAbove !== undefined && l.level > lockedAbove;
    const bursting = burst && l.extra && l.level === value;
    return (
      <button
        key={l.level}
        type="button"
        role="radio"
        aria-checked={l.level === value}
        aria-disabled={locked || undefined}
        className={`${className}${l.level === value ? ' on' : ''}${locked ? ' locked' : ''}${bursting ? ' burst' : ''}`.trim()}
        disabled={disabled}
        title={locked ? `${l.name} comes with Plus` : l.hint}
        onClick={() => {
          if (locked) return onLocked?.();
          if (l.extra && l.level !== value) setBurst(true);
          onChange(l.level);
        }}
        onAnimationEnd={(e) => e.target === e.currentTarget && setBurst(false)}
      >
        {locked && <LockIcon size={12} className="level-lock" />}
        {l.name}
        {locked && <span className="sr-only"> (comes with Plus)</span>}
        {bursting && <UltraBurst />}
      </button>
    );
  };
  return (
    <div className={disabled ? 'intensity disabled' : 'intensity'}>
      <div className="intensity-head">
        <span className="intensity-label">{label}</span>
        <span className={cur.extra ? 'intensity-hint extra' : 'intensity-hint'}>{cur.hint}</span>
      </div>
      <div className="level-row" role="radiogroup" aria-label={label}>
        <div className="level-seg">{levels.filter((l) => !l.extra).map((l) => choice(l, ''))}</div>
        {/* an extra level beside the others, with its warning under the row */}
        {levels.filter((l) => l.extra).map((l) => choice(l, 'level-extra'))}
      </div>
      {cur.warning && (
        <p className="intensity-warn">
          <InfoIcon size={14} />
          {cur.warning}
        </p>
      )}
    </div>
  );
}

/** Ultra's burst: thin golden lines out from around the button, once (only transforms and opacity, over what is beside it). */
const BURST_RAYS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
  // (around the pill, an ellipse: from just outside its edge, outwards)
  const [rx, ry] = [Math.sin(a), -Math.cos(a)];
  return { deg: (a * 180) / Math.PI, x0: rx * 38, y0: ry * 21, x1: rx * 54, y1: ry * 35 };
});
function UltraBurst() {
  return (
    <span className="ultra-burst" aria-hidden="true">
      {BURST_RAYS.map((r, i) => (
        <i key={i} style={{ '--deg': `${r.deg}deg`, '--x0': `${r.x0}px`, '--y0': `${r.y0}px`, '--x1': `${r.x1}px`, '--y1': `${r.y1}px` } as CSSProperties} />
      ))}
    </span>
  );
}

/** What "Polish this page" asks for. */
const FINISH_PAGE = 'Polish this page: apply the theme to anything here it missed, in the same look. Keep everything else as it is.';

const FINISH_TIP_KEY = 'ww.finishTip';
function finishTipSeen(): boolean {
  try {
    return localStorage.getItem(FINISH_TIP_KEY) === '1';
  } catch {
    return false;
  }
}
function rememberFinishTip(): void {
  try {
    localStorage.setItem(FINISH_TIP_KEY, '1');
  } catch {
    /* not remembered */
  }
}

export function App() {
  const { tab, host, page, reach, tabIdRef, hostRef, refreshApplied, setShowOriginal } = useActiveTab(() => setError((e) => (e && e.startsWith('Reload this tab') ? null : e)));
  const { applied, showOriginal, contrastFixed, bordersFixed } = page;
  const outdated = page.outdated ?? 0;
  const [designs, setDesigns] = useState<Design[]>([]);
  /** Saved designs across every site (for the All tab). */
  const [allDesigns, setAllDesigns] = useState<Design[]>([]);
  const [convos, setConvos] = useState<Conversation[]>([]);
  /** Chats chosen on purpose per tab (docs/spec-chat-follows-tab.md). Otherwise the tab's themes decide. */
  const [pins, setPins] = useState<Record<number, Pin>>({});
  const [jobs, setJobs] = useState<Job[]>([]);
  const jobsRef = useRef<Job[]>(jobs);
  /** The chats as they are now (for timers that run later). */
  const convosRef = useRef(convos);
  convosRef.current = convos;
  jobsRef.current = jobs;
  const [notices, setNotices] = useState<Notice[]>([]);
  const [view, setView] = useState<View>('chat');
  /** The name of the design last sent to Web Whimsy's upload page (Share), shown while that page is open. */
  const [sharingName, setSharingName] = useState<string | null>(null);
  const [favicons, setFavicons] = useState<Record<string, string>>({});
  const [libQuery, setLibQuery] = useState('');
  /** When each installed website theme was installed, as last seen: one that is new (or newly updated) is shown in the Library. */
  const installsSeen = useRef<Map<string, number> | null>(null);
  const [justInstalled, setJustInstalled] = useState<string | null>(null);
  useEffect(() => {
    const now = new Map(allDesigns.filter((d) => d.community).map((d) => [d.id, d.community!.installedAt]));
    const before = installsSeen.current;
    installsSeen.current = now;
    // (the first look: only what was installed in the last half minute, with the panel opened just after;
    // later: whatever came or changed since the look before)
    const fresh = [...now].filter(([id, at]) => (before ? before.get(id) !== at && Date.now() - at < 120_000 : allDesigns.length > 0 && Date.now() - at < 30_000));
    if (!fresh.length) return;
    setEditMode(false);
    setLibQuery('');
    setView('library');
    setJustInstalled(fresh.sort((a, b) => b[1] - a[1])[0][0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDesigns]);
  useEffect(() => {
    if (!justInstalled || view !== 'library') return;
    const frame = requestAnimationFrame(() => {
      const row = document.querySelector(`[data-design="${justInstalled}"]`);
      row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row?.classList.add('just-in');
    });
    const done = setTimeout(() => {
      document.querySelector(`[data-design="${justInstalled}"]`)?.classList.remove('just-in');
      setJustInstalled(null);
    }, 3200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [justInstalled, view]);
  const [histQuery, setHistQuery] = useState('');
  const faviconTried = useRef(new Set<string>());
  const [input, setInput] = useState('');
  // Intensity 1-3, and Allow Artwork (painting is up to Claude). Remembered between sessions; the panel works fine without storage.
  const [level, setLevel] = useState<number>(() => {
    try {
      // (once: Subtle kept from when it was the default gives way to the new default, Themed; a choice made since stays)
      if (localStorage.getItem('ww.levelSince') !== '2') {
        if (localStorage.getItem('ww.level') === '1') localStorage.removeItem('ww.level');
        localStorage.removeItem('ww.intensity');
        localStorage.setItem('ww.levelSince', '2');
      }
      const saved = localStorage.getItem('ww.level');
      return saved ? clampLevel(saved) : NEW_DESIGN_LEVEL;
    } catch {
      return NEW_DESIGN_LEVEL;
    }
  });
  /** What comes with a plan and was just asked for without one: said under the control, with the way to the plan. */
  const [upsell, setUpsell] = useState<string | null>(null);
  const chooseLevel = (n: number) => {
    setUpsell(null);
    setLevel(n);
    try {
      localStorage.setItem('ww.level', String(n));
    } catch {
      /* not remembered */
    }
  };
  const [allowImages, setAllowImages] = useState<boolean>(() => {
    try {
      // on unless turned off (painted pictures cost the most, and the box says so; drawn, vector ones are always allowed).
      // (once: a choice saved while the box was off by default is forgotten, so everyone starts ticked; later choices are kept)
      if (localStorage.getItem('ww.paintSince') !== '2') {
        localStorage.removeItem('ww.paint');
        localStorage.setItem('ww.paintSince', '2');
      }
      return localStorage.getItem('ww.paint') !== '0';
    } catch {
      return true;
    }
  });
  const chooseImages = useCallback((on: boolean) => {
    setAllowImages(on);
    try {
      localStorage.setItem('ww.paint', on ? '1' : '0');
    } catch {
      /* not remembered */
    }
  }, []);
  // Simplified or Advanced (chatMode.ts): read at once, so the panel never shows the other mode first.
  const [mode, setMode] = useState<ChatMode>(() => readChatMode());
  const simple = mode === 'simple';
  const chooseMode = (m: ChatMode) => {
    setMode(m);
    saveChatMode(m);
  };
  // What each job is doing right now (Claude's own few words, and the tokens so far), shown in its waiting bubble.
  useEffect(() => {
    const onMsg = (m: { type?: string; requestId?: string; text?: string }) => {
      if (m?.type !== 'ww:progress' || !m.requestId || typeof m.text !== 'string') return;
      const text = m.text.slice(0, 80);
      setJobs((js) => js.map((j) => (j.requestId === m.requestId ? { ...j, stage: text } : j)));
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, []);
  const [navBusy, setNavBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The request that just failed for a passing reason (no connection, a busy AI): "Try again" sends the same again. */
  const [retry, setRetry] = useState<{ of: string; /** What was typed (a ready-made request is sent again as it was; a typed one only while the box still holds exactly it). */ text: string; ready?: string; /** A ready-made request's own pictures (a guided request's photo). */ images?: Attachment[]; adapt?: { host: string; id: string; scope: DesignScope } } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Edit Mode: the visual editor replaces the tabs until Done (or the panel closes).
  const [editMode, setEditMode] = useState(false);
  /** The Claude box's conversation in Edit Mode: all of it shows until Edit Mode is left (across pages and tabs). */
  const [boxTurns, setBoxTurns] = useState<ClaudeTurn[]>([]);
  useEffect(() => {
    if (!editMode) setBoxTurns([]);
  }, [editMode]);
  /** Where Edit Mode pins its header and selection bar (inside the top bar, so they stay while the panel scrolls). */
  const [edPin, setEdPin] = useState<HTMLDivElement | null>(null);
  /** What is saved right now, to tell whether the keys/model have unsaved edits. */
  const [savedModels, setSavedModels] = useState<Pick<Settings, 'apiKey' | 'openaiKey' | 'model'> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /** The one-time tip about "Polish this page", after the first whole-site design. */
  const [finishTip, setFinishTip] = useState(false);
  const closeFinishTip = () => {
    setFinishTip(false);
    rememberFinishTip();
  };
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Replies whose setup card (Chrome's switch for scripts) the user answered with No thanks. */
  const [setupDismissed, setSetupDismissed] = useState<Set<string>>(() => new Set());
  const flash = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);
  const [settings, setSettings] = useState<Settings>({ apiKey: '', openaiKey: '', model: DEFAULT_MODEL, artModel: DEFAULT_ART_MODEL, thinking: DEFAULT_THINKING, editor: DEFAULT_EDITOR_AI, theme: cachedTheme(), previews: true });
  const account = useAccount();
  // Without a plan (the server said so): Bold, Ultra and the thinking settings are shown locked. A level chosen before
  // (while paying) is kept for later, and Themed is used meanwhile.
  const locked = !OWN_KEYS && !!account?.email && !hasFull(account);
  // (Ultra is Advanced's: in Simplified a level kept from there is Bold, and is Ultra again back in Advanced)
  const levelNow = levelIn(locked ? Math.min(level, FREE_LEVELS) : level, simple);
  // (with accounts it is always allowed: signed out nothing is sent anyway, and the main button says to sign in)
  const imageKeyOn = OWN_KEYS ? !!(savedModels?.openaiKey ?? settings.openaiKey).trim() : true;
  // (the choice Advanced's Permissions menu shows and sets; what a request may use is settled when it is sent: bothAllowed)
  const artChosen = allowImages && imageKeyOn;
  /** The chat's models: in Simplified mode the defaults, whatever Advanced has chosen. */
  const chatSettings = simple ? simplified(settings) : settings;
  const [dragOver, setDragOver] = useState(false);
  const [newScope, setNewScope] = useState<DesignScope>('site');
  /** Where a new design applies: Simplified always makes it for the whole site. */
  const scopeForNew: DesignScope = simple ? 'site' : newScope;
  const [contrastFix, setContrastFix] = useState(true);
  const [borderFix, setBorderFix] = useState(true);
  const [playerColours, setPlayerColours] = useState(true);
  const [siteThemesToo, setSiteThemesToo] = useState(false);
  /** Clicking and typing on the page to test a design: on or off, and the sites always allowed. */
  const [act, setAct] = useState<ActPrefs>({});
  useEffect(() => {
    void getPrefs().then((p) => {
      setContrastFix(p.contrastFix);
      setBorderFix(p.borderFix);
      setPlayerColours(p.playerColours);
      setSiteThemesToo(p.siteThemesToo);
    });
    const readAct = () => void chrome.storage.local.get(ACT_KEY).then((r) => setAct((r[ACT_KEY] as ActPrefs | undefined) ?? {}));
    readAct();
    // the page asks, and may add a site: the switch and the count follow
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && ACT_KEY in changes) readAct();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);
  /** Shown at once; stored by the background, one change at a time (a page may be adding its site meanwhile). */
  const saveAct = async (change: ActChange) => {
    setAct((cur) => applyActChange(cur, change));
    await chrome.runtime.sendMessage({ type: 'ww:act', change }).catch(() => undefined);
  };
  const chatByHost = useRef<Record<string, string>>(loadChatMemory());
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!error) return;
    // after the chat's own scrolling (it follows the message box), so the message is what you see
    const t = window.setTimeout(() => errorRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120);
    return () => window.clearTimeout(t);
  }, [error]);
  const fileInput = useRef<HTMLInputElement>(null);
  const designsSeq = useRef(0);

  useEffect(() => {
    setError(null);
  }, [tab?.id, tab?.path]);
  // ---- which chat this tab shows (docs/spec-chat-follows-tab.md): a chat opened on purpose here, else the most
  // specific theme on the page, else a fresh chat.
  const tabChat = chatForTab({ tab, pin: tab ? pins[tab.id] ?? null : null, convos, designs: allDesigns, memory: chatByHost.current });
  const currentId = tabChat.kind === 'convo' ? tabChat.id : null;
  /** Shows a chat (or, with null, a fresh chat) on a tab until that tab moves to another page. */
  const pinTab = useCallback((tabId: number, convoId: string | null, at?: { host: string | null; path: string; loading?: boolean }) => {
    setPins((p) => ({ ...p, [tabId]: { convoId, host: at && !at.loading ? at.host : null, path: at && !at.loading ? at.path : null } }));
  }, []);
  // A pin made while its tab was loading is confirmed once the tab shows its page; a tab that moved on drops its pin.
  useEffect(() => {
    if (!tab) return;
    setPins((p) => {
      const pin = p[tab.id];
      if (!pin) return p;
      if (pin.host === null) {
        if (tab.loading || !tab.host) return p;
        return { ...p, [tab.id]: { ...pin, host: tab.host, path: tab.path } };
      }
      if (pin.host === tab.host && pin.path === tab.path) return p;
      const next = { ...p };
      delete next[tab.id];
      return next;
    });
  }, [tab]);
  const current = convos.find((c) => c.id === currentId) ?? null;
  /** The job behind what this tab shows: its chat's, or the new chat being made from this tab. */
  // a new chat's request is still its job once the chat exists (the chat is made with its first save)
  const viewJob = jobs.find((j) => (current ? j.convoId === current.id || (j.convoId === null && !!tab && j.tabId === tab.id && current.createdAt >= j.startedAt) : tabChat.kind === 'fresh' && tabChat.why === 'pinned' && !!tab && j.convoId === null && j.tabId === tab.id));
  const busy = !!viewJob;
  const pending = viewJob ? { text: viewJob.text, shot: viewJob.shot, images: viewJob.images } : null;
  const stage = viewJob?.stage ?? '';
  const workingConvos = new Set(jobs.map((j) => j.convoId).filter((id): id is string => !!id));

  // Drafts (text and images) are kept per chat, so switching tabs never loses what you were writing.
  const viewKey = current ? `c:${current.id}` : `t:${tab?.id ?? 0}`;
  const drafts = useRef<Record<string, { input: string; attachments: Attachment[] }>>({});
  const prevViewKey = useRef(viewKey);
  /**
   * Guided creation (docs/spec-guided-creation.md). `guideOpen`: the card whose screens show, and the chat it was
   * opened in. `guides`: what was answered, for each card of each chat (`<chat>|<card>`). Answers stay when a card
   * is closed, and when another chat or card is looked at meanwhile: opening the card again shows them, so a request
   * that failed can be changed and sent once more. A chat's answers go when its theme is made.
   */
  const [guideOpen, setGuideOpen] = useState<{ key: string; kind: GuideKind } | null>(null);
  const [guides, setGuides] = useState<Record<string, { step: 0 | 1; answers: Answers }>>({});
  const guideId = (key: string, kind: GuideKind) => `${key}|${kind}`;

  const hostConvos = convos.filter((c) => c.host === host);
  const pageDesigns = designs;
  const visionOk = supportsImages(chatSettings.model);
  const currentDesign = current?.designId ? allDesigns.find((d) => d.id === current.designId) : undefined;
  // ---- the File: the one design this page is working on, the same in the chat and in Edit Mode: the open chat's
  // design, else the most specific design switched on here, else (so it can be turned back on) one switched off here
  const [offFile, setOffFile] = useState<Record<string, string>>({});
  const onHere = (d: Design) => !!host && !!tab && d.enabled && d.host === host && appliesTo(d, tab.path);
  const autoFile = currentDesign ?? (tab && host ? themesOn(allDesigns, host, tab.path)[0] : undefined);
  const file = autoFile ?? (host ? allDesigns.find((d) => d.id === offFile[host]) : undefined) ?? null;
  const fileOn = !!file && onHere(file);
  /**
   * A theme is this page's theme and no chat is open: one installed from the website (it has no chat until something
   * is asked of it), or one of the person's own whose chat is not there. The Chat view is about it then: it can be
   * turned off and on there, and a request changes the theme itself (the owner, 2026-12-29: once installed it belongs
   * to the person who installed it), in a chat made for it. It is a theme they already have, switched on or off: the
   * cards a new theme starts from are not shown for it (docs/spec-guided-creation.md, section 3).
   */
  const themeHere = !current && file ? file : null;
  /** A request made there, held while its chat is made: it is sent in that chat as soon as it has opened. */
  const tweak = useRef<{ at: number; design: string; text: string; images: Attachment[] } | null>(null);
  /** A new design nothing has happened to yet: its chat shows the cards to start from, not its opening note. */
  const blankNew = !!current && !!currentDesign && !current.messages.some((m) => m.role === 'user') && isAutoName(currentDesign.name) && !currentDesign.css.trim() && !currentDesign.ops?.length && !currentDesign.edits?.length;
  /**
   * The open chat's theme has nothing in it, and neither has any version of it: told from the theme and its versions,
   * not from what was said in the chat. So a first request that failed, was stopped, or ended with nothing changed
   * (the AI tried something and took it back) leaves the theme as new as it was.
   */
  const unmade = !!current && !!currentDesign && !currentDesign.css.trim() && !currentDesign.ops?.length && !currentDesign.edits?.length && !currentDesign.script?.code && nothingMade(current);
  /**
   * A theme is still to be made here (no theme yet, or a new one nothing was made of): the guided cards are offered.
   * (Not for a theme that was changed by hand and then taken back to its empty start: it has a version to go forward
   * to, so it is a theme the person has, however empty it is now.)
   */
  const startHere = !!host && (current ? unmade : !themeHere);
  /** ...that one: empty now, with its versions behind it. Its chat invites a change, as a theme changed by hand does. */
  const takenBack = blankNew && !unmade;
  /** Changed by hand in Edit Mode, nothing asked in its chat yet: the chat invites you to carry on with AI. */
  const handStarted = !!current && !!currentDesign && !blankNew && !current.messages.some((m) => m.role === 'user') && !!currentDesign.edits?.length;
  const leftFile = useRef<{ id: string; host: string; timer: number } | null>(null);
  useEffect(() => {
    const prev = leftFile.current;
    if (prev && prev.id === file?.id) {
      window.clearTimeout(prev.timer);
      leftFile.current = null;
    }
    return () => {
      if (!file) return;
      const id = file.id;
      const h = file.host;
      if (leftFile.current) window.clearTimeout(leftFile.current.timer);
      leftFile.current = {
        id,
        host: h,
        timer: window.setTimeout(() => {
          leftFile.current = null;
          // a design whose first request is still being made is not empty, whatever is saved yet
          const working = jobsRef.current.some((j) => j.convoId && convosRef.current.some((c) => c.id === j.convoId && c.designId === id));
          if (working) return;
          void mutate(h, { action: 'dropIfEmpty', id }).catch(() => undefined);
        }, 4000),
      };
    };
  }, [file?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The design Edit Mode saved on last (the chat opens it when Edit Mode closes). */
  const editorDesign = useRef<string | null>(null);
  /** The same, for the editor's undo and redo (they go on through that design's versions). */
  const [editorDesignId, setEditorDesignId] = useState<string | null>(null);
  /** A chat for the File's design, shown on this tab. */
  const showChatOf = (designId: string | null) => {
    if (!tab || !designId) return;
    const c = convos.filter((x) => x.designId === designId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (c) pinTab(tab.id, c.id, tab);
    else {
      // no chat of its own yet: let go of the chat that was open, so the File follows the design that is on
      const id = tab.id;
      setPins((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
    }
  };
  const newFile = async () => {
    if (!host || !tab) return;
    try {
      const res = await mutate(host, { action: 'newTheme', scope: 'site', path: tab.path });
      if (res.conversationId) pinTab(tab.id, res.conversationId, tab);
      flash(`Started “${res.name ?? 'My edits'}”`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  /** Library → Make a copy: "Name 2" where the original is, switched on instead of it, with its own chat. */
  const duplicate = async (d: Design) => {
    try {
      const res = await mutate(d.host, { action: 'copyDesign', sourceHost: d.host, sourceId: d.id, scope: scopeOf(d), path: d.path ?? '/', asCopy: true });
      // the chat follows when the copy shows on the tab you are on
      if (res.conversationId && tab && d.host === host && appliesTo(d, tab.path)) pinTab(tab.id, res.conversationId, tab);
      flash(`Made “${res.name ?? 'a copy'}”`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  /** File → Open recent: this site's designs used lately (that can show on this page), newest first. */
  const recentFiles =
    !host || !tab
      ? []
      : allDesigns
          .filter((d) => d.id !== file?.id && d.host === host && !d.community && appliesTo(d, tab.path))
          .sort((a, b) => (b.lastActiveAt ?? b.updatedAt ?? 0) - (a.lastActiveAt ?? a.updatedAt ?? 0))
          .slice(0, 4);
  /** Opens a recent design: switched on here (the one that was on is switched off), its chat shown. */
  const openRecent = async (d: Design) => {
    await run(d.host, { action: 'activate', id: d.id, enabled: true });
    showChatOf(d.id);
    setView('chat');
  };
  /** Clear chat (File menu, or a design in the Library): the design stays; its chat starts over. */
  const clearChatOf = async (d: Design) => {
    if (!window.confirm(`Clear the chat of “${d.name}”? The theme stays exactly as it is, but you can no longer go back to its earlier versions.`)) return;
    try {
      const res = await mutate(d.host, { action: 'clearChat', id: d.id });
      // the chat on this tab shows it again if it was this design's
      if (res.conversationId && tab && file?.id === d.id) pinTab(tab.id, res.conversationId, tab);
      setClearedChats((m) => ({ ...m, [d.id]: d.host }));
      flash('Chat cleared');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  /** Designs whose chat was cleared this session (design id -> where it is stored): Undo is offered for them. */
  const [clearedChats, setClearedChats] = useState<Record<string, string>>({});
  /** Undo is offered until something new is asked in the cleared chat. */
  const canUndoClear = (d: Design) => !!clearedChats[d.id] && !convos.some((c) => c.designId === d.id && c.messages.some((m) => m.role === 'user'));
  const undoClearChat = async (d: Design) => {
    try {
      const res = await mutate(d.host, { action: 'undoClearChat', id: d.id });
      if (res.conversationId && tab && file?.id === d.id) pinTab(tab.id, res.conversationId, tab);
      flash('Chat brought back');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setClearedChats((m) => {
      const n = { ...m };
      delete n[d.id];
      return n;
    });
  };
  const toggleFile = async () => {
    if (!file || !host) return;
    if (fileOn) setOffFile((m) => ({ ...m, [host]: file.id }));
    await run(file.host, { action: 'activate', id: file.id, enabled: !fileOn });
  };
  /** A new design session: no chat yet. Only then is Intensity offered (Allow Artwork is per message). */
  // a chat with nothing asked in it yet (a new design from the File menu or Edit Mode) still starts its session
  const newSession = !current || (!current.session && !current.messages.some((m) => m.role === 'user'));
  // ---- linear design history of this chat (Back / Forward)
  const revisions = current ? revisionsOf(current) : [];
  const activeRev = current ? activeIndex(current) : -1;
  const revIds = new Map(revisions.map((m, i) => [m.id, i]));
  // Once a chat exists, where it applies is fixed by where it was SENT: it comes from the chat itself, not from the tab you are on now.
  // (a design nothing was asked of the AI about yet can still be moved, this page or the whole site: a new one nothing
  // has happened to, and one changed only by hand in Edit Mode: owner, 2026-12-24)
  const movable = blankNew || handStarted;
  const chatLocked = !!current && !movable;
  const chatScope: DesignScope = current ? ((movable && currentDesign ? scopeOf(currentDesign) : current.scope ?? (currentDesign ? scopeOf(currentDesign) : 'site')) as DesignScope) : newScope;
  // while a new chat's first design is being made, the note stays on where it was sent from
  const sentFrom = viewJob && !current ? { host: viewJob.host, scope: viewJob.scope, path: viewJob.path } : null;
  const scopeValue: DesignScope = chatLocked || movable ? chatScope : sentFrom ? sentFrom.scope : newScope;
  // A page-scoped design can only be edited from its own page (the model needs to see that page).
  const wrongPage =
    !!currentDesign &&
    scopeOf(currentDesign) === 'page' &&
    !!tab &&
    normalizePath(currentDesign.path ?? '/') !== tab.path;
  // A chat about an ALL-SITES design can be continued from any site; others only from their own.
  // A saved design that is switched on for this page counts as applied straight away, without waiting for the page to report back.
  // A tab the page script cannot reach (until reloaded) or may never reach (Chrome's own pages) cannot be sent from.
  const unreachable = reach === 'reload' || reach === 'never';
  const canType = !!tab && !!host && !unreachable && (!current || current.host === host) && !wrongPage;
  // Still checking whether the page script answers (a tab just switched to, or still loading): a draft can be typed,
  // but nothing is sent until the page is known to be reachable, so a request never starts on a tab that then needs a reload.
  const checking = !!host && reach === 'pending';
  // (signed out, in a build with accounts: nothing can be made until there is one; said above Transform)
  const signedOut = !OWN_KEYS && !!account?.available && !account.email;
  const canSend = canType && !checking && !signedOut;
  const { attachments, setAttachments, addFiles, addScreenshot, snipping } = useAttachments({ tab, tabIdRef, hostRef, visionOk, canSend, setError });

  // A closed tab's pinned chat and unsent draft go with it.
  useEffect(() => {
    const onRemoved = (id: number) => {
      setPins((p) => {
        if (!(id in p)) return p;
        const n = { ...p };
        delete n[id];
        return n;
      });
      delete drafts.current[`t:${id}`];
    };
    chrome.tabs.onRemoved.addListener(onRemoved);
    return () => chrome.tabs.onRemoved.removeListener(onRemoved);
  }, []);

  // Switching chats (another tab, another chat opened): put the old draft away and bring this chat's back.
  useLayoutEffect(() => {
    const prev = prevViewKey.current;
    if (prev === viewKey) return;
    prevViewKey.current = viewKey;
    drafts.current[prev] = { input, attachments };
    const d = drafts.current[viewKey];
    setInput(d?.input ?? '');
    setAttachments(d?.attachments ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  const chooseScope = (s: DesignScope) => {
    if (!tab || !host) return;
    if (currentDesign) {
      if (s !== scopeOf(currentDesign) || (s === 'page' && wrongPage)) {
        run(host, { action: 'setScope', id: currentDesign.id, scope: s, path: tab.path });
      }
    } else {
      // For a new chat nothing changes until you send; the warning comes when you send (once per panel session).
      setNewScope(s);
    }
  };

  // ---- data loading ------------------------------------------------------

  const refreshDesigns = useCallback(async (h: string | null) => {
    const seq = ++designsSeq.current;
    const list = h ? await getDesignsForHost(h) : [];
    if (seq !== designsSeq.current) return; // an older read finishing late must not overwrite a newer one
    setDesigns(list);
  }, []);

  const convosSeq = useRef(0);
  const refreshConvos = useCallback(async () => {
    const seq = ++convosSeq.current;
    const list = await getAllConversations();
    if (seq === convosSeq.current) setConvos(list); // an older read finishing late is thrown away
  }, []);

  const allDesignsSeq = useRef(0);
  const refreshAllDesigns = useCallback(async () => {
    const seq = ++allDesignsSeq.current;
    const list = await getAllDesigns();
    if (seq === allDesignsSeq.current) setAllDesigns(list); // an older read finishing late is thrown away
  }, []);

  useEffect(() => {
    refreshConvos();
    refreshAllDesigns();
    getSettings().then((s) => {
      // only Claude models write designs now (and Gemini, in development builds): a GPT (or other) model chosen
      // before becomes the default
      if (!OWN_KEYS && !CHAT_MODELS.some((m) => m.id === s.model)) {
        s = { ...s, model: DEFAULT_MODEL };
        void saveModelSettings({
          apiKey: s.apiKey,
          openaiKey: s.openaiKey,
          model: s.model,
        });
      }
      setSettings(s);
      setSavedModels({
        apiKey: s.apiKey,
        openaiKey: s.openaiKey,
        model: s.model,
      });
      cacheTheme(s.theme);
      // first run with one's own keys (development builds): no key yet, so Settings opens to take one. With accounts a
      // newcomer stays on the chat screen, which says what this is and has the sign-in button (the welcome card below).
      if (OWN_KEYS && !s.apiKey) setSettingsOpen(true);
    });
  }, [refreshConvos, refreshAllDesigns]);

  // The model can be changed outside this page's form (the development bar over the chat box): follow it, unless the
  // form holds an unsaved choice of its own, so a later Save never writes the old model back.
  useEffect(() => {
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !changes.settings) return;
      const was = String((changes.settings.oldValue as { model?: string } | undefined)?.model || DEFAULT_MODEL);
      const now = String((changes.settings.newValue as { model?: string } | undefined)?.model || DEFAULT_MODEL);
      if (was === now) return;
      setSettings((cur) => (cur.model === was ? { ...cur, model: now } : cur));
      setSavedModels((cur) => (cur && cur.model === was ? { ...cur, model: now } : cur));
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  useEffect(() => {
    refreshDesigns(host);
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (host && changes[siteKey(host)]) refreshDesigns(host);
      if (Object.keys(changes).some(isConvoKey)) refreshConvos();
      if (Object.keys(changes).some(isSiteKey)) refreshAllDesigns();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, [host, refreshDesigns, refreshConvos, refreshAllDesigns]);

  // Token usage: load when Settings opens and keep it live while open (counts change as requests finish).
  useEffect(() => {
    if (!settingsOpen) return;
    let alive = true;
    const load = () => getUsage().then((u) => alive && setUsage(u));
    load();
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && Object.keys(changes).some(isUsageKey)) load();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, [settingsOpen]);

  // Theme previews live while you pick it in Settings; Cancel/Back reloads the saved one.
  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  // Site icons: load the saved ones, and save the current site's icon once (only for sites that have a design or chat).
  useEffect(() => {
    getFavicons().then(setFavicons);
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[FAVICONS_KEY]) getFavicons().then(setFavicons);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);
  useEffect(() => {
    const id = tab?.id;
    const h = tab?.host;
    if (!id || !h || favicons[h] || faviconTried.current.has(h)) return;
    if (!allDesigns.some((d) => d.host === h) && !convos.some((c) => c.host === h)) return;
    faviconTried.current.add(h);
    (async () => {
      try {
        const url = (await chrome.tabs.get(id)).favIconUrl;
        if (!url || !/^(https?:|data:image\/)/.test(url)) return;
        // the page names its icon: never one on a private network (this panel can reach those), unless the page is there too
        if (url.startsWith('http') && isPrivateHost(new URL(url).hostname) && new URL(url).hostname !== h) return;
        const blob = await (await fetch(url, { credentials: 'omit' })).blob();
        if (blob.size > 300_000 || !blob.type.startsWith('image/')) return;
        const objectUrl = URL.createObjectURL(blob);
        const c = document.createElement('canvas');
        try {
          const img = new Image();
          img.src = objectUrl;
          await img.decode();
          c.width = c.height = 32;
          c.getContext('2d')!.drawImage(img, 0, 0, 32, 32);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
        await mutate(h, { action: 'saveFavicon', dataUrl: c.toDataURL('image/png') });
      } catch {
        /* no icon available: the library shows a ✦ */
      }
    })();
  }, [tab?.id, tab?.host, favicons, allDesigns, convos]);

  // Remember the open chat for its site.
  useEffect(() => {
    if (!currentId) return;
    const c = convos.find((x) => x.id === currentId);
    const h = c ? c.host : null;
    if (h && chatByHost.current[h] !== currentId) {
      chatByHost.current[h] = currentId;
      saveChatMemory(chatByHost.current);
    }
  }, [currentId, convos, host]);

  // ---- notices: what happened in jobs on OTHER tabs (the tab on screen shows its own chat already)
  const addNotice = useCallback((n: Notice) => setNotices((list) => [...list.filter((x) => x.id !== n.id), n]), []);
  const dropNotice = useCallback((id: string) => setNotices((list) => list.filter((x) => x.id !== id)), []);
  // Arriving on a tab settles its "done" notices.
  useEffect(() => {
    if (tab) setNotices((list) => (list.some((n) => n.kind === 'done' && n.tabId === tab.id) ? list.filter((n) => !(n.kind === 'done' && n.tabId === tab.id)) : list));
  }, [tab?.id]);

  /** Brings up a tab (and its window). If it was closed, its page is opened again. Returns the tab id. */
  const goToTab = async (tabId: number, fallback: { host: string; path: string; exact: boolean }): Promise<number | null> => {
    const t = await chrome.tabs.get(tabId).catch(() => undefined);
    if (t?.id !== undefined) {
      await chrome.tabs.update(t.id, { active: true }).catch(() => undefined);
      await chrome.windows.update(t.windowId, { focused: true }).catch(() => undefined);
      return t.id;
    }
    return openTarget(fallback.host, fallback.path, fallback.exact);
  };

  // ---- chat scrolling ------------------------------------------------------
  // The chat follows the latest message while you are at the latest message ("pinned"), including when it grows
  // later (a review updates the reply, pictures load). If you scrolled up to read, it leaves you there. Leaving the
  // Chat tab and coming back puts you where you were in that conversation.
  const chatOn = view === 'chat' && !settingsOpen;
  const pinned = useRef(true);
  /** Where you were in each conversation (and its message count then), kept while you are in Edit Mode or on another tab. */
  const chatScroll = useRef<Record<string, { y: number; pinned: boolean; count: number }>>({});
  /** A place to go back to once the conversation has drawn enough to reach it (it may still be loading). */
  const restoreTo = useRef<number | null>(null);
  /** The open conversation's message count now (read by the scroll listener, which outlives a render). */
  const msgCount = useRef(0);
  msgCount.current = current?.messages.length ?? 0;
  const restore = () => {
    const y = restoreTo.current;
    if (y === null) return;
    window.scrollTo({ top: y, behavior: 'auto' });
    if (Math.abs(window.scrollY - y) < 2) restoreTo.current = null;
  };
  // Set before a version request: storage can update the conversation before the request resolves.
  const versionScroll = useRef<{ id: string; events: Set<string>; messages: Set<string> } | null>(null);
  /** Where the page should scroll to show the latest message: the bottom of the page, unless that would push the latest message's top out of view. */
  const latestY = (): number | null => {
    const thread = threadRef.current;
    if (!thread) return null;
    const entries = thread.querySelectorAll('.bubble, .activity');
    const last = entries[entries.length - 1] as HTMLElement | undefined;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    // (nothing said yet: the page starts at its top, where the welcome and the ideas are; the box to type in stays in
    // sight by itself)
    if (!last) return 0;
    const header = document.querySelector<HTMLElement>('.topbar');
    const lastTop = last.getBoundingClientRect().top + window.scrollY - (header?.getBoundingClientRect().height ?? 0) - 12;
    return Math.max(0, Math.min(maxY, lastTop));
  };
  /** follow: staying with the chat as it grows, so you are not moved up when you read below the latest message's top. */
  const toLatest = (follow = false) => {
    const y = latestY();
    if (y === null) return;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: follow ? Math.max(y, Math.min(window.scrollY, maxY)) : y, behavior: 'auto' });
  };
  // you scroll yourself (wheel, touch, keys) while it is still going back: where you go wins
  useEffect(() => {
    const mine = () => (restoreTo.current = null);
    window.addEventListener('wheel', mine, { passive: true });
    window.addEventListener('touchmove', mine, { passive: true });
    window.addEventListener('keydown', mine);
    window.addEventListener('pointerdown', mine); // the scrollbar
    return () => {
      window.removeEventListener('wheel', mine);
      window.removeEventListener('touchmove', mine);
      window.removeEventListener('keydown', mine);
      window.removeEventListener('pointerdown', mine);
    };
  }, []);
  // remember where you are in this conversation, and whether you are at the latest message
  useEffect(() => {
    if (!chatOn) return;
    const onScroll = () => {
      // the chat is not on screen (another view is being drawn), or it shows another conversation already (a tab
      // switch draws the new one before this listener goes): nothing is saved for this one
      if (!threadRef.current || threadRef.current.dataset.conv !== (currentId ?? '')) return;
      if (restoreTo.current !== null) return; // still going back to where you were
      const y = latestY();
      pinned.current = y === null || window.scrollY >= y - 60;
      if (currentId) chatScroll.current[currentId] = { y: window.scrollY, pinned: pinned.current, count: msgCount.current };
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatOn, currentId]);
  // back on the chat (from another tab of the panel, Edit Mode, Settings, or after it was drawn again while the page
  // connected), or another conversation opened: where you were in it, or its latest message. Told by the chat itself
  // appearing, whatever was shown in its place
  const shownChat = useRef<{ el: HTMLElement | null; id: string | null }>({ el: null, id: null });
  useLayoutEffect(() => {
    const el = chatOn ? threadRef.current : null;
    const was = shownChat.current;
    shownChat.current = { el, id: currentId ?? null };
    if (el !== was.el) watchGrowth(el);
    if (!el || (el === was.el && (currentId ?? null) === was.id)) return;
    const saved = currentId ? chatScroll.current[currentId] : undefined;
    // where you were, also at the bottom; at the latest message with new messages since: the latest one
    if (saved && (!saved.pinned || saved.count === (current?.messages.length ?? 0))) {
      pinned.current = saved.pinned;
      restoreTo.current = saved.y;
      restore();
    } else {
      restoreTo.current = null;
      pinned.current = true;
      toLatest();
    }
  });
  // you sent something: always show it
  useLayoutEffect(() => {
    if (!chatOn || !pending) return;
    restoreTo.current = null;
    pinned.current = true;
    toLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  // A version action should show its resulting activity, even when the user was reading an earlier message.
  useLayoutEffect(() => {
    const want = versionScroll.current;
    if (!want) return;
    if (!chatOn || currentId !== want.id) {
      versionScroll.current = null;
      return;
    }
    if (!current || !(current.events?.some((e) => !want.events.has(e.id)) || current.messages.some((m) => m.kind === 'restore' && !want.messages.has(m.id)))) return;
    versionScroll.current = null;
    pinned.current = true;
    toLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatOn, currentId, current?.updatedAt, current?.events, current?.messages]);
  // a new message arrived: follow it if you were at the latest one
  useLayoutEffect(() => {
    if (!chatOn) return;
    if (restoreTo.current !== null) restore();
    else if (pinned.current) toLatest(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.messages.length, current?.updatedAt]);
  // the chat grows after drawing (pictures, a longer reply, the waiting bubble's text): stay with it while pinned, or
  // go on to where you were once it can be reached (watched on the chat shown now: it is a new one after Edit Mode)
  const grows = useRef<ResizeObserver | null>(null);
  useEffect(() => () => grows.current?.disconnect(), []);
  const watchGrowth = (el: HTMLElement | null) => {
    grows.current?.disconnect();
    grows.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    grows.current = new ResizeObserver(() => {
      if (restoreTo.current !== null) restore();
      else if (pinned.current) toLatest(true);
    });
    grows.current.observe(el);
  };

  // ---- actions -----------------------------------------------------------

  const run = async (h: string, m: MutateAction) => {
    try {
      await mutate(h, m);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stop = () => {
    const id = viewJob?.requestId;
    if (id) chrome.runtime.sendMessage({ type: 'ww:cancel', requestId: id }).catch(() => undefined);
  };

  /** Turns the open chat's theme back on here: its current version. */
  const turnThemeOn = async (d: Design) => {
    if (!host) return;
    try {
      if (!d.enabled) await mutate(d.host, { action: 'activate', id: d.id, enabled: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    if (tab) await chrome.tabs.sendMessage(tab.id, { type: 'ww:setOriginal', original: false }).catch(() => undefined);
    setShowOriginal(false);
    window.setTimeout(refreshApplied, 300);
  };

  /**
   * Turns the open chat's theme off here (it really stops applying, nothing is hidden). The chat stays on screen
   * (pinned) and shows "This theme is off".
   */
  const turnThemeOff = async (d: Design) => {
    if (!host || !tab) return;
    if (current) pinTab(tab.id, current.id, tab);
    try {
      await mutate(d.host, { action: 'activate', id: d.id, enabled: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    await chrome.tabs.sendMessage(tab.id, { type: 'ww:setOriginal', original: false }).catch(() => undefined);
    setShowOriginal(false);
    window.setTimeout(refreshApplied, 300);
  };

  // A fast double click could start two requests (two API charges, and Stop could only cancel one) before the job
  // shows up in state. This lock closes that window synchronously. It is per chat (or per tab for a fresh chat):
  // one chat runs one job at a time anyway, and other chats must stay free to send (up to MAX_JOBS at once).
  const sendLocks = useRef(new Set<string>());
  /** Sends the message box, or a ready-made message (what is in the box then stays there). */
  const send = async (ready?: string, adapt?: { host: string; id: string; scope: DesignScope }, images?: Attachment[]) => {
    if (!adapt && themeHere) {
      const text = ready ?? input.trim();
      const held = ready ? [] : attachments;
      if (busy || !canSend || (!text && !held.length)) return;
      tweak.current = { at: Date.now(), design: themeHere.id, text, images: held };
      setInput('');
      setAttachments([]);
      // (its chat did not open: the request is put back where it was typed)
      if (!(await chatFor(themeHere))) {
        tweak.current = null;
        if (!ready) (setInput(text), setAttachments(held));
      }
      return;
    }
    const key = adapt ? `t:${tab?.id ?? 0}` : viewKey;
    if (sendLocks.current.has(key) || navBusy) return;
    sendLocks.current.add(key);
    try {
      await sendOnce(ready, adapt, images);
    } finally {
      sendLocks.current.delete(key);
    }
  };

  // A request made of an installed website theme: the theme's chat has opened, and the request is sent there. (Only
  // within half a minute of asking: a chat opened later by hand is sent nothing.)
  useEffect(() => {
    const t = tweak.current;
    if (!t || !current || !currentDesign || busy || !canSend) return;
    tweak.current = null;
    // (too late, or another theme's chat: nothing is sent, and the request is put back in the box)
    if (Date.now() - t.at > 30_000 || currentDesign.id !== t.design) return void (setInput(t.text), setAttachments(t.images));
    void send(t.text, undefined, t.images);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, currentDesign?.id, busy, canSend]);
  const openGuide = (kind: GuideKind) => {
    setError(null);
    const id = guideId(viewKey, kind);
    setGuides((all) => ({ ...all, [id]: { step: 0, answers: all[id]?.answers ?? emptyAnswers<Attachment>() } }));
    setGuideOpen({ key: viewKey, kind });
  };
  /** The guided screens show in place of the chat: only where a theme is still to be made, and never over a request under way. */
  const guideNow = guideOpen && guideOpen.key === viewKey && startHere && !pending && !busy ? guides[guideId(guideOpen.key, guideOpen.kind)] : undefined;
  const guideShown = guideOpen && guideNow ? { ...guideNow, kind: guideOpen.kind, id: guideId(guideOpen.key, guideOpen.kind) } : null;
  /**
   * Whether a card's request may paint: in Simple mode a new theme always may (sendOnce, bothAllowed); in Advanced mode
   * it is the Allow Artwork switch. The photo and pet cards wait for it (Guided.tsx).
   */
  const guideArt = (simple || allowImages) && imageKeyOn;
  /** "Create my theme": the answers become one request, written here in the panel, and it is sent as a typed one would be. */
  const createFromGuide = () => {
    const g = guideShown;
    if (!g || busy || !canSend) return;
    const text = guidePrompt(g.kind, g.answers, host);
    const picture = (g.kind === 'photo' || g.kind === 'pet') && g.answers.picture;
    // (the screen's button is off then, and says why)
    if (picture && !visionOk) return;
    if ((g.kind === 'photo' || g.kind === 'pet') && !guideArt) return;
    setGuideOpen(null);
    void send(text, undefined, picture ? [picture] : []);
  };
  /** `adapt`: "Adapt to this page", always a new chat on the tab that is open (whatever chat is showing). */
  const sendOnce = async (ready?: string, adapt?: { host: string; id: string; scope: DesignScope }, images?: Attachment[]) => {
    if (adapt ? !tab || !host || unreachable || checking || jobsRef.current.some((j) => j.key === `t:${tab.id}`) : !tab || !canSend || busy) return;
    if (!tab) return;
    const text = ready ?? input.trim();
    const sentImages = images ?? (ready ? [] : attachments);
    if (!text && !sentImages.length) return;
    if (jobsRef.current.length >= MAX_JOBS) {
      setError(`${MAX_JOBS} themes are already being made. Send this when one of them is done.`);
      return;
    }

    // Never send a screenshot taken on a different tab or site (it could show another site's private
    // content). Re-read the LIVE tab: panel state can lag a navigation by a moment.
    if (sentImages.some((a) => a.label === 'screenshot')) {
      const live = await readActiveTab();
      const mismatch = sentImages.some(
        (a) => a.label === 'screenshot' && (a.tabId !== live?.id || a.host !== (live?.host ?? null)),
      );
      if (mismatch) {
        setAttachments((a) => a.filter((x) => x.label !== 'screenshot'));
        setError('That screenshot was taken on a different tab or site, so I removed it. Add a new one for this page.');
        return;
      }
    }

    setError(null);
    if (jobsRef.current.length >= MAX_JOBS) {
      setError(`${MAX_JOBS} themes are already being made. Send this when one of them is done.`);
      return;
    }
    const requestId = crypto.randomUUID();
    const startTab: TabInfo = tab;
    const continuing = adapt ? null : current?.id ?? null;
    // Simplified shows neither Allow Artwork nor Interactive Effects: a new theme begun there may use both. A theme
    // there already keeps what Advanced's Permissions menu says, in either mode (docs/spec-guided-creation.md, section 4).
    // (Nothing about approving a script changes: one that is written still runs only once the person has agreed to it.)
    // (a new theme: none yet, or one nothing was made of. A theme there already whose chat is new, such as an installed
    // one asked for its first change, is not new.)
    const bothAllowed = simple && (!!adapt || !current || unmade);
    const illustrations = (bothAllowed || allowImages) && imageKeyOn;
    const job: Job = {
      requestId,
      tabId: tab.id,
      host: host ?? '',
      path: tab.path,
      scope: adapt?.scope ?? scopeForNew,
      convoId: continuing,
      key: continuing ? `c:${continuing}` : `t:${tab.id}`,
      text,
      shot: sentImages.filter((a) => a.label === 'screenshot').length,
      images: sentImages.filter((a) => a.label !== 'screenshot').length,
      stage: '',
      newSession: adapt ? true : newSession,
      illustrations,
      startedAt: Date.now(),
    };
    jobsRef.current = [...jobsRef.current, job];
    setJobs((js) => [...js, job]);
    // This tab now shows the chat being worked on (a new chat: its waiting bubble) until the tab moves on.
    pinTab(tab.id, continuing, tab);
    if (!ready) delete drafts.current[job.key]; // an older draft of this chat must not come back while it is being worked on
    const sentInput = input;
    // Clear the box as soon as the message is on its way (the waiting bubble shows what was sent). If the request
    // fails or is stopped, the text and images come back, unless you have already started typing something new.
    const sentIds = new Set(sentImages.map((a) => a.id));
    if (!ready) {
      setInput('');
      setAttachments((a) => a.filter((x) => !sentIds.has(x.id)));
    }
    let restore = !ready;
    let failure: string | null = null;
    let again = false;
    setRetry(null);
    try {
      const msg: BackgroundMessage = {
        type: 'ww:generate',
        tabId: tab.id,
        prompt: text,
        conversationId: continuing ?? undefined,
        scope: adapt?.scope ?? scopeForNew,
        requestId,
        ...(simple ? { simple: true } : {}),
        // the session settings go with the first design only; later messages are refinements
        ...(newSession || adapt ? { level: levelNow } : {}),
        ...(adapt ? { adapt: { host: adapt.host, id: adapt.id } } : {}),
        ...(ready === FINISH_PAGE ? { whole: true } : {}),
        // Allow Artwork (and an OpenAI key): the model may have pictures painted
        illustrations,
        // Interactive Effects: unticked for this website, no script is written
        ...(bothAllowed || interactiveOn(host ?? undefined) ? {} : { javascript: false }),
        // "Use site's own code" (Advanced): a script may ask to run inside the site's own JavaScript
        ...(!simple && siteCodeOn(host ?? undefined) ? { siteCode: true } : {}),
        images: sentImages.map(({ mediaType, data, label }) => ({
          mediaType,
          data,
          label,
        })),
      };
      const res: GenerateResponse = await chrome.runtime.sendMessage(msg);
      if (!res.ok) {
        if (!res.cancelled) {
          failure = res.error;
          again = res.retry === true;
        }
      } else {
        restore = false;
        // A guided request that made its theme is done with: its answers go. One that ended with nothing made (the AI
        // took its change back) keeps them, with the chat it began, so the card can be changed and sent again.
        const made = !!(res.design.css.trim() || res.design.ops?.length || res.design.edits?.length || res.design.script?.code);
        setGuides((all) => {
          const mine = Object.keys(all).filter((id) => id.startsWith(`${job.key}|`));
          if (!mine.length) return all;
          const next = { ...all };
          for (const id of mine) {
            if (!made) next[`c:${res.conversation.id}|${id.slice(job.key.length + 1)}`] = next[id];
            if (made || job.key !== `c:${res.conversation.id}`) delete next[id];
          }
          return next;
        });
        chatByHost.current[res.conversation.host] = res.conversation.id;
        saveChatMemory(chatByHost.current);
        // The tab it came from now shows this chat (unless another chat was opened there meanwhile).
        setPins((p) => {
          const pin = p[startTab.id];
          if (pin && pin.convoId !== continuing) return p;
          return { ...p, [startTab.id]: { convoId: res.conversation.id, host: pin ? pin.host : startTab.host, path: pin ? pin.path : startTab.path } };
        });
        await chrome.tabs.sendMessage(startTab.id, { type: 'ww:setOriginal', original: false }).catch(() => undefined);
        // Give the page a moment to show the new design, then make its blurred preview (only if you are still on that tab).
        window.setTimeout(() => {
          if (tabIdRef.current === startTab.id) void refreshPreview(res.design, true);
        }, 1400);
        if (tabIdRef.current === startTab.id) {
          setShowOriginal(false);
          if (newSession && scopeOf(res.design) === 'site') setFinishTip(!finishTipSeen());
        } else {
          const reply = [...res.conversation.messages].reverse().find((m) => m.role === 'assistant')?.text ?? '';
          addNotice({ id: `done:${requestId}`, kind: 'done', host: job.host, path: job.path, tabId: startTab.id, convoId: res.conversation.id, title: `Done on ${siteName(job.host)}`, detail: reply });
        }
      }
    } catch (e) {
      // (the background itself did not answer: it was restarted, or the extension updated, while this was being made)
      console.warn('Web Whimsy: the request did not come back', e);
      failure = 'Web Whimsy was interrupted before this was finished. Nothing was changed; try again.';
    } finally {
      jobsRef.current = jobsRef.current.filter((j) => j.requestId !== requestId);
      setJobs((js) => js.filter((j) => j.requestId !== requestId));
      if (failure) {
        // Said where you are looking at it, or as a notice if you have moved on.
        if (tabIdRef.current === startTab.id && prevViewKey.current === job.key) {
          setError(failure);
          // (what was typed is back in the box, so the same is sent again; a ready-made request is sent as it was)
          if (again) setRetry({ of: failure, text, ready, adapt, ...(ready !== undefined && images ? { images } : {}) });
        }
        else addNotice({ id: `problem:${requestId}`, kind: 'problem', host: job.host, path: job.path, tabId: startTab.id, convoId: continuing, title: `Couldn’t finish on ${siteName(job.host)}`, detail: failure });
      }
      if (restore) {
        if (prevViewKey.current === job.key) {
          setInput((cur) => (cur === '' ? sentInput : cur));
          setAttachments((a) => {
            const back = sentImages.filter((x) => !a.some((y) => y.id === x.id));
            return [...back, ...a].slice(0, MAX_ATTACHMENTS);
          });
        } else {
          const d = drafts.current[job.key];
          if (!d?.input) drafts.current[job.key] = { input: sentInput, attachments: [...sentImages, ...(d?.attachments ?? [])].slice(0, MAX_ATTACHMENTS) };
        }
      }
    }
  };

  const toggleOriginal = async () => {
    if (!tab) return;
    const next = !showOriginal;
    setError(null);
    try {
      const send = () => chrome.tabs.sendMessage(tab.id, { type: 'ww:setOriginal', original: next });
      await send().catch(async () => {
        await new Promise((r) => setTimeout(r, 400));
        return send();
      });
      setShowOriginal(next);
      window.setTimeout(refreshApplied, 250);
    } catch {
      setError('Reload this tab so Web Whimsy can attach to it.');
    }
  };

  /** Shows a chat on the tab on screen (the "Also on this page" chips). */
  const showHere = (convoId: string) => {
    if (!tab) return;
    pinTab(tab.id, convoId, tab);
    setView('chat');
    setError(null);
  };

  /**
   * Opening a chat from History or the Library brings up its tab: a tab already on its page (This page) or site
   * (Whole site), or the page in a new tab. Its theme is NOT switched on; the chat says so if it is off.
   */
  const openConvo = async (c: Conversation) => {
    setView('chat');
    setError(null);
    const target = chatTarget(c, c.designId ? allDesigns.find((d) => d.id === c.designId) : undefined);
    const live = await readActiveTab();
    const here = !!live?.host && live.host === target.host && (!target.exact || live.path === target.path);
    if (here && live) {
      pinTab(live.id, c.id, live);
      return;
    }
    if (!target.host) {
      setError('Open a website to see this chat beside its theme.');
      return;
    }
    const id = await openTarget(target.host, target.path, target.exact);
    if (id === null) return;
    const t = await chrome.tabs.get(id).catch(() => undefined);
    let info: TabInfo | null = null;
    try {
      const u = new URL(t?.url ?? '');
      info = { id, host: u.hostname, path: normalizePath(u.pathname), url: t?.url ?? '', loading: t?.status === 'loading' };
    } catch {
      /* still loading: confirmed when it shows its page */
    }
    pinTab(id, c.id, info && info.host === target.host ? info : undefined);
  };

  /** New design: the same as File → New design (an empty design with its own chat), shown in the chat. */
  const newChat = () => {
    setView('chat');
    setError(null);
    void newFile();
  };

  const removeConvo = async (c: Conversation) => {
    if (!window.confirm(`Delete the conversation "${c.title}"? Its theme stays in your saved themes.`)) return;
    await run(c.host, { action: 'deleteConversation', id: c.id });
  };

  const rename = async (d: Design) => {
    const name = window.prompt('Name this theme', d.name)?.trim();
    if (name && name !== d.name) await run(d.host, { action: 'rename', id: d.id, name });
  };

  const removeDesign = async (d: Design) => {
    if (window.confirm(`Delete "${d.name}" and its chat?`)) await run(d.host, { action: 'delete', id: d.id });
  };

  // ---- views -------------------------------------------------------------

  // Why this chat can't be edited from here, and where to go to edit it.
  const blocked = (() => {
    if (!current || canType || unreachable) return null;
    const path = current.scope === 'page' ? normalizePath(current.path ?? '/') : '/';
    const label = current.scope === 'page' ? `${current.host}${path}` : current.host;
    let text: string;
    if (!host) text = `You’re not on a website right now. This chat is about ${label}.`;
    else if (current.host !== host) text = `This chat is about ${current.host}, but you’re on ${host}, so edits are turned off.`;
    else text = `This chat’s theme is for the page ${path}, and you’re on ${tab?.path ?? '/'}. Open that page to keep editing, or start a new chat here.`;
    return { text, label, host: current.host, path, exact: current.scope === 'page' };
  })();

  /** Switch to a tab already on that site/page, or open it. */
  /** `exact`: a page-scoped design needs that exact page (even "/"); a site-wide one accepts any page. */
  const openTarget = async (targetHost: string, path: string, exact: boolean): Promise<number | null> => {
    try {
      const tabs = await chrome.tabs.query({ url: `*://${targetHost}/*` });
      const match = tabs.find((t) => {
        if (!exact) return true;
        try {
          return normalizePath(new URL(t.url ?? '').pathname) === path;
        } catch {
          return false;
        }
      });
      if (match?.id) {
        await chrome.tabs.update(match.id, { active: true });
        if (match.windowId) await chrome.windows.update(match.windowId, { focused: true });
        return match.id;
      }
      const created = await chrome.tabs.create({ url: `https://${targetHost}${path}` });
      return created.id ?? null;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  };

  const blockedNote = blocked && (
    <div className="blocked-note" role="status">
      <span>{blocked.text}</span>
      <button className="link-btn" onClick={() => openTarget(blocked.host, blocked.path, blocked.exact)} title={`Go to ${blocked.label}`}>
        ↗ <span className="link-text">{blocked.label}</span>
      </button>
    </div>
  );

  /** Back/Forward/"go to this version": the background applies and saves it; the chat list refreshes from storage. */
  const onThisSite = !!current && current.host === host;
  /** The chat's design is switched on here (it may have been turned off, or another design took its place). */
  /** A whole-site design that is on here: the AI can be asked to finish the page that is open. */
  const canFinish = !!currentDesign?.css.trim() && scopeOf(currentDesign) === 'site' && !newSession;
  /**
   * ...and it is offered only on a kind of page that is neither the one this chat began on (the theme was made there)
   * nor one that was polished already. An ordinary message sent from a page does not take the offer away: the user may
   * still want it after a first change there, and a row must not vanish because they typed.
   */
  const workedOn = useMemo(() => new Set([current?.pageContext?.path, ...(current?.messages ?? []).filter((m) => m.role === 'user' && m.polish).map((m) => m.path)].filter((p): p is string => !!p).map(pageKind)), [current]);
  const pageIsNew = !!tab && !workedOn.has(pageKind(tab.path));
  const designOnHere = !!currentDesign && !!host && !!tab && currentDesign.enabled && appliesOn(currentDesign, host, tab.path);
  /** The open chat's theme is not on this page (switched off, skipped here, or replaced); sending turns it back on. */
  const themeOff = !!current && !!currentDesign && canSend && !busy && !designOnHere;
  const canNavigate = !!current && !!currentDesign && onThisSite && !busy && !navBusy;
  /** Hand edits since the applied version: undo first saves them as a version, and takes them back. */
  const editsPending = !!current && !!currentDesign && editsSinceVersion(current, currentDesign.edits);
  const canGoBack = canNavigate && (activeRev > 0 || editsPending);
  // new hand edits replace the versions that had been undone, so there is nothing to redo
  const canGoForward = canNavigate && !editsPending && activeRev >= 0 && activeRev < revisions.length - 1;
  /**
   * Undo and Redo are shown once there is a version to go to, in either direction, and both then stay where they are
   * (the one that cannot be used is greyed). A request under way greys them; it does not take them away.
   */
  const hasVersions = !!current && !!currentDesign && onThisSite && (activeRev > 0 || editsPending || (activeRev >= 0 && activeRev < revisions.length - 1));
  /** Turn off / Turn on is shown once there is something to turn off: a theme that has something in it. */
  const canToggle = !!themeHere || (!!currentDesign && !unmade);
  /** Undo, redo, "go back to this version": the background saves hand edits first, applies it and saves the design. */
  const navigate = async (action: { action: 'stepRevision'; dir: -1 | 1 } | { action: 'restore'; messageId: string }) => {
    if (!current || navBusy) return;
    const scroll = { id: current.id, events: new Set((current.events ?? []).map((e) => e.id)), messages: new Set(current.messages.map((m) => m.id)) };
    versionScroll.current = scroll;
    setNavBusy(true);
    try {
      await mutate(current.host, { ...action, conversationId: current.id });
      setError(null);
    } catch (e) {
      if (versionScroll.current === scroll) versionScroll.current = null;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setNavBusy(false);
    }
  };

  // ---- the chat's entries (docs/spec-version-history.md): small version numbers, going back only on hover or focus
  // the start (a welcome entry) has no number; going back to it says "the start"
  const versionTag = (m: ChatMessage) => {
    if (m.discarded) return 'replaced';
    const n = revIds.has(m.id) && current ? versionNumber(current, revIds.get(m.id)!) : null;
    return n === null ? '' : `v${n}`;
  };
  const versionOf = (i: number) => (current ? versionName(current, i) : '');
  const goBackButton = (m: ChatMessage) => {
    const i = revIds.get(m.id);
    // (Simplified: versions are gone through with Undo and Redo only)
    if (simple || !canNavigate || !m.snapshot || (i === activeRev && !editsPending) || (i === undefined && !m.discarded)) return null;
    const label = i === undefined ? 'Bring this version back' : `Go back to ${versionOf(i)}`;
    return (
      <button className="ver-go" onClick={() => void navigate({ action: 'restore', messageId: m.id })} aria-label={label} title={label}>
        ↺
      </button>
    );
  };
  const entry = (m: ChatMessage) => {
    const tag = versionTag(m);
    if (m.kind) {
      // a version made by hand, or a replaced one brought back: one quiet row, not a message
      const what = m.kind === 'edits' ? `✋ ${m.changes?.length ? count(m.changes.length, 'hand edit') : 'Hand edits'}` : '↺ Brought back a replaced version';
      return (
        <div key={m.id} className="activity version-row" role="note" title={m.changes?.join('\n') || undefined}>
          {what}
          {tag && <span className="ver"> · {tag}</span>}
          {goBackButton(m)}
        </div>
      );
    }
    return (
      <div key={m.id} className={`bubble ${m.role}`}>
        <div>{m.text}</div>
        {m.screenshot || m.imageCount ? (
          <div className="attach-note">
            {m.screenshot ? <><CameraIcon size={14} /> {m.screenshotCount && m.screenshotCount > 1 ? `${m.screenshotCount} screenshots` : 'screenshot'}</> : ''}
            {m.screenshot && m.imageCount ? ' · ' : ''}
            {m.imageCount ? <><PaperclipIcon size={14} /> {m.imageCount} image{m.imageCount > 1 ? 's' : ''}</> : ''}
          </div>
        ) : null}
        {m.changes?.length ? (
          <div className="edit-note" title={m.changes.join('\n')}>
            ✦ Updated {count(m.changes.length, 'element edit')}
          </div>
        ) : null}
        <div className="bubble-foot">
          <span>{fmt(m.createdAt)}</span>
          {/* what the request used: credits for people with an account; tokens only with one's own keys (development builds) */}
          {!OWN_KEYS && typeof m.credits === 'number' && m.credits > 0 && <span title="AI credits this request used. What you have left is in Settings, under Account.">{creditWords(m.credits)}</span>}
          {OWN_KEYS && m.usage && <span title="Input tokens (cached portion) and output tokens">{fmtUsage(m.usage)}</span>}
          {OWN_KEYS && m.cost && <span className="dev-cost" title="What this reply cost: every model request of the turn, and the pictures painted for it">{costLine(m.cost)}</span>}
          {tag && <span className="ver">{tag}</span>}
          {goBackButton(m)}
        </div>
      </div>
    );
  };

  // Other themes on this page with a chat of their own (the less specific ones the rule did not pick).
  const convoOf = (designId: string) => convos.filter((c) => c.designId === designId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const alsoHere = tab && host
    ? themesOn(allDesigns, host, tab.path)
        .map((d) => ({ d, c: convoOf(d.id) }))
        .filter((x): x is { d: Design; c: Conversation } => !!x.c && x.c.id !== currentId)
    : [];
  const levelName = (d: Design) => (scopeOf(d) === 'page' ? 'This page' : 'Whole site');

  const reachBar =
    reach === 'reload' && tab ? (
      <div className="reach-bar" role="status">
        <span className="reach-icon" aria-hidden="true">⟳</span>
        <span className="reach-text"><strong>Can’t connect to this tab.</strong> Try reloading it.</span>
        <button className="reach-btn" onClick={() => void chrome.tabs.reload(tab.id)}>Reload tab</button>
      </div>
    ) : reach === 'never' && host ? (
      <div className="reach-bar" role="status">
        <span className="reach-text"><strong>Open a website to get started.</strong> Web Whimsy can’t change Chrome’s own pages.</span>
      </div>
    ) : null;

  const chatView = (
    <>
      {reachBar}
      {alsoHere.length > 0 && (
        <div className="also-here" role="group" aria-label="Other themes on this page">
          <span className="also-label">Also on this page:</span>
          {alsoHere.map(({ d, c }) => (
            <button key={c.id} className="also-chip" onClick={() => showHere(c.id)} title={`Open the chat for “${d.name}”`}>
              {workingConvos.has(c.id) && <span className="mini-spin" aria-label="working" />}
              <span className="also-level">{levelName(d)}</span>
              <span className="also-name">{d.name}</span>
            </button>
          ))}
        </div>
      )}
      {/* at the top of the chat, above the suggestions, so it is seen without scrolling */}
      {error && (
        <p className="error chat-error" role="alert" ref={errorRef}>
          {error}
          {retry?.of === error && !busy && (retry.ready !== undefined || input.trim() === retry.text) && (
            <button
              className="retry-btn"
              onClick={() => {
                const what = retry!;
                setRetry(null);
                setError(null);
                void send(what.ready, what.adapt, what.images);
              }}
            >
              Try again
            </button>
          )}
        </p>
      )}
      <div className="thread" ref={threadRef} data-conv={currentId ?? ''}>
        {(!current || blankNew || handStarted || unmade) && !pending && (
          <div className="intro">
            <p>
              {(handStarted || takenBack) && currentDesign ? (
                <>
                  Continue <strong>{currentDesign.name}</strong> here with AI
                  <br />
                  <span className="hint">{takenBack ? 'Tell me what to change.' : 'Your edits are still here. What else would you like to change?'}</span>
                </>
              ) : themeHere ? (
                <>
                  Tweak <strong>{themeHere.name}</strong>
                  <br />
                  <span className="hint">{themeHere.community ? 'This theme from the Web Whimsy library' : 'This theme'} is {fileOn ? 'on' : 'off'} here. Tell me what to change.</span>
                </>
              ) : host ? (
                <>
                  Make <strong>{host.replace(/^www[.]/, '')}</strong> yours
                </>
              ) : (
                <>
                  Open a website to give it a new look.
                  {/* Chrome hides the address of its own pages from extensions, so this shows for any page that is not a normal website. */}
                  <br />
                  <span className="hint">Chrome doesn’t allow changes on this page.</span>
                </>
              )}
            </p>
            {/* (the four ways to start a theme; typing an idea of one's own in the box below is as good) */}
            {startHere && <GuideCards onOpen={openGuide} />}
          </div>
        )}

        {current && !blankNew && timeline(current)
          // while a request runs, what it saved so far waits: its turn shows once, finished
          .filter((item) => !viewJob || ('kind' in item ? item.createdAt : item.m.createdAt) < viewJob.startedAt)
          // a theme only edited by hand so far: the intro above stands for its welcome message, its versions still show
          .filter((item) => !handStarted || 'kind' in item || !!item.m.kind)
          .map((item) =>
          'kind' in item ? (
            <div key={item.id} className="activity" role="note">
              {item.kind === 'back' ? '↶' : '↷'} {item.kind === 'back' ? 'Went back' : 'Went forward'} to {versionOf(item.to)}
            </div>
          ) : (
            entry(item.m)
          ),
        )}

          {/* (in the conversation, after its last message: a suggestion about this page. Always there while the theme is on here, so it opens and closes smoothly; closed while a request is under way) */}
          {canFinish && designOnHere && (
            <div className={pageIsNew && !busy && !pending ? 'finish-wrap open' : 'finish-wrap'} aria-hidden={!(pageIsNew && !busy && !pending)}>
            <div className="finish-clip">
            <div className="finish">
              {finishTip && (
                <div className="finish-tip" role="status">
                  <p>Your theme covers the whole site. If another page looks unfinished, open it and click <strong>Polish this page</strong>.</p>
                  <button className="small-btn" onClick={closeFinishTip}>Got it</button>
                </div>
              )}
              <button
                className="finish-btn"
                disabled={!canSend || busy || navBusy}
                title="Applies the theme to anything on this page it missed"
                onClick={() => {
                  if (finishTip) closeFinishTip();
                  void send(FINISH_PAGE);
                }}
              >
                <SparkleIcon size={16} />
                Polish this page
              </button>
            </div>
            </div>
            </div>
          )}

        {!busy && !pending && current?.messages.at(-1)?.needsJavascript && !setupDismissed.has(current.messages.at(-1)!.id) && (
          <ScriptSetup
            onReady={() => void send('Interactive Effects are turned on now. Please add what was waiting for it.')}
            onDismiss={() => setSetupDismissed((d) => new Set(d).add(current.messages.at(-1)!.id))}
          />
        )}

        {pending && (
          <div className="bubble user">
            {pending.text && <div>{pending.text}</div>}
            {(pending.shot > 0 || pending.images > 0) && (
              <div className="attach-note">
                {pending.shot > 0 && <><CameraIcon size={14} /> {pending.shot > 1 ? `${pending.shot} screenshots` : 'screenshot'}</>}
                {pending.shot > 0 && pending.images > 0 && ' · '}
                {pending.images > 0 && <><PaperclipIcon size={14} /> {pending.images} image{pending.images > 1 ? 's' : ''}</>}
              </div>
            )}
          </div>
        )}
        {busy && (
          <div className="bubble assistant thinking">
            {stage || 'Weaving magic'}
            <Dots />
          </div>
        )}
        <div ref={threadEnd} />
      </div>



      {host && (
        <div
          className={dragOver ? 'composer drag' : 'composer'}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            addFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {/* (a chat stays with where it started: once that is fixed there is nothing to choose, so it is not shown) */}
          <Reveal open={!simple && !chatLocked}>
          {!simple && !chatLocked && (
          <div className="scope" role="group" aria-label="Apply to" title={chatLocked ? 'This chat stays with where it started. Start a new chat to apply a theme somewhere else.' : undefined}>
            <span className="hint">Apply to</span>
            <button className={scopeValue === 'page' ? 'seg active' : 'seg'} disabled={busy || !host || chatLocked} onClick={() => chooseScope('page')}>
              This page
            </button>
            <button className={scopeValue === 'site' ? 'seg active' : 'seg'} disabled={busy || !host || chatLocked} onClick={() => chooseScope('site')}>
              Whole site
            </button>
            {/* (the line spelling out the address was taken away, 2026-12-26: the two buttons say enough) */}
          </div>
          )}
          </Reveal>
          <Reveal open={newSession}>
          {newSession && <LevelChoice label="Intensity" levels={levelsIn(simple)} value={levelNow} onChange={chooseLevel} disabled={busy} lockedAbove={locked ? FREE_LEVELS : undefined} onLocked={() => setUpsell(simple ? 'Bold' : 'Bold and Ultra')} />}
          </Reveal>
          {newSession && locked && upsell && <Upgrade what={upsell} many={upsell !== 'Bold'} account={account} flash={flash} onClose={() => setUpsell(null)} />}
          {/* (Simplified shows no permissions: a new theme may use artwork and effects. Advanced: one Permissions menu) */}
          {!simple && <PermissionsMenu host={host ?? undefined} disabled={busy} artwork={artChosen} artworkCan={imageKeyOn} artworkWhy={NEEDS_FOR_IMAGES} setArtwork={chooseImages} design={currentDesign} flash={flash} />}
          {/* which models design and draw, beside the box (how hard they think is in Settings) */}
          {!simple && (
          <div className="model-row">
            <ModelSelect {...DESIGNER_MENU} value={settings.model} options={DESIGNER_MODELS} onChange={(id) => void chooseModel(id)} disabled={busy} />
            <ModelSelect {...ILLUSTRATOR_MENU} value={settings.artModel} options={ART_MODELS} onChange={(id) => void chooseArtModel(id)} disabled={busy} />
          </div>
          )}
          <Reveal open={attachments.length > 0}>
          {attachments.length > 0 && (
            <div className="thumbs">
              {attachments.map((a) => (
                <div key={a.id} className={a.label === 'screenshot' ? 'thumb shot' : 'thumb'} title={a.label === 'screenshot' ? 'Screenshot of this tab' : 'Reference image'}>
                  <img src={a.preview} alt="attachment" />
                  {a.label === 'screenshot' && <span className="shot-badge"><CameraIcon size={13} /></span>}
                  <button aria-label="Remove image" onClick={() => setAttachments((x) => x.filter((y) => y.id !== a.id))}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
          </Reveal>
          <Reveal open={snipping}>
          {snipping && <p className="hint shot-note">On the page: drag over what you want to show, draw on it if you like, then Done. Esc cancels.</p>}
          </Reveal>
          <div className="toolbar">
            {showOriginal ? (
              // left over from the old "Show original" (the page is still hiding its themes): let it be undone
              <button className="ghost" onClick={toggleOriginal} title="Web Whimsy is hidden on this page. Show it again.">
                <EyeIcon size={19} />
                Show themes
              </button>
            ) : canToggle ? (
              <button
                className="ghost"
                disabled={themeHere ? busy || !host : !currentDesign || busy || !host || (!designOnHere && current?.host !== host)}
                onClick={() => (themeHere ? void toggleFile() : currentDesign && void (designOnHere ? turnThemeOff(currentDesign) : turnThemeOn(currentDesign)))}
                title={
                  themeHere
                    ? `Turn ${themeHere.name} ${fileOn ? 'off' : 'on'} here`
                    : !currentDesign
                    ? 'This chat has no theme yet'
                    : designOnHere
                      ? scopeOf(currentDesign) === 'page'
                        ? 'Turn this theme off on this page'
                        : `Turn this theme off on ${host}`
                      : 'Turn this theme on here'
                }
              >
                <EyeIcon size={19} />
                {themeHere ? (fileOn ? 'Turn off' : 'Turn on') : designOnHere || !currentDesign ? 'Turn off' : 'Turn on'}
              </button>
            ) : null}
            <button
              className="ghost"
              disabled={!canSend || !visionOk || attachments.length >= MAX_ATTACHMENTS}
              onClick={() => void addScreenshot()}
              title={
                visionOk
                  ? 'Capture this tab and send it with your next message (uses more credits)'
                  : 'The selected model can’t read images. Choose another Designer model.'
              }
            >
              <CameraIcon size={19} />
              Screenshot
            </button>
            <button
              className="ghost"
              disabled={!canSend || !visionOk || snipping || attachments.length >= MAX_ATTACHMENTS}
              onClick={() => void addScreenshot(true)}
              title={
                visionOk
                  ? 'Drag over just the part of the page you want to show (uses more credits)'
                  : 'The selected model can’t read images. Choose another Designer model.'
              }
            >
              <ScissorsIcon size={19} />
              Snip
            </button>
            <button
              className="ghost"
              disabled={!canSend || !visionOk || attachments.length >= MAX_ATTACHMENTS}
              onClick={() => fileInput.current?.click()}
              title={
                visionOk
                  ? 'Attach inspiration images (or paste / drag them in)'
                  : 'The selected model can’t read images. Choose another Designer model.'
              }
            >
              <ImageIcon size={19} />
              Attach image
            </button>
            {hasVersions && (
            <>
            <button
              className="ghost icon-only"
              disabled={!canGoBack}
              onClick={() => void navigate({ action: 'stepRevision', dir: -1 })}
              aria-label="Undo"
              title={!canGoBack ? 'No earlier version to go back to' : editsPending ? `Undo your hand edits (back to ${versionOf(activeRev)})` : `Undo to ${versionOf(activeRev - 1)}${versionNumber(current!, activeRev - 1) ? ` of ${versionCount(current!)}` : ''}`}
            >
              <UndoIcon size={19} />
            </button>
            <button
              className="ghost icon-only"
              disabled={!canGoForward}
              onClick={() => void navigate({ action: 'stepRevision', dir: 1 })}
              aria-label="Redo"
              title={canGoForward ? `Redo to ${versionOf(activeRev + 1)} of ${versionCount(current!)}` : 'No later version to go forward to'}
            >
              <RedoIcon size={19} />
            </button>
            </>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              hidden
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </div>
          <Reveal open={!!(themeOff && currentDesign)}>
          {themeOff && currentDesign && (
            <div className="calm-note" role="status">
              <span>This theme is off on this page. Sending a message turns it back on.</span>
              <button className="calm-btn" onClick={() => void turnThemeOn(currentDesign)}>Turn it on</button>
            </div>
          )}
          </Reveal>
          {OWN_KEYS && <DevBar messages={current?.messages ?? []} />}
          <textarea
            rows={3}
            value={input}
            disabled={!canType}
            // (the cards above are one way to start; the box is the other, and is how a theme there already is changed)
            placeholder={startHere ? 'Or describe your own idea...' : 'What would you like to change about your theme?'}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.some((f) => f.type.startsWith('image/'))) {
                e.preventDefault();
                addFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && busy) {
                e.preventDefault();
                stop();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          {busy ? (
            <button className="primary stop" onClick={stop} title="Stop this request (Esc)">
              <StopIcon size={16} />
              Stop
            </button>
          ) : signedOut ? (
            // (nothing can be made without an account: the button starts signing in; what was typed stays in the box)
            <button className="primary" onClick={() => void chrome.runtime.sendMessage({ type: 'ww:account:signIn' }).catch(() => undefined)}>
              Sign in to start
            </button>
          ) : (
            <button className="primary" disabled={!canSend || navBusy || (!input.trim() && !attachments.length)} onClick={() => void send()} title={checking ? 'Connecting to this page…' : undefined}>
              {current ? 'Send ✦' : 'Transform ✦'}
            </button>
          )}
          <button className="new-chat" onClick={newChat} disabled={busy || !host || unreachable} title="An empty theme for this site with its own chat. The one that is on now stays in the Library.">
            <PlusIcon size={18} />
            New theme
          </button>
          <button
            className={simple ? 'mode-switch' : 'mode-switch on'}
            role="switch"
            aria-checked={!simple}
            onClick={() => chooseMode(simple ? 'advanced' : 'simple')}
            title={simple ? 'Off: Web Whimsy picks the models and the theme covers the whole site. Turn on for every option: where the theme applies, models, going back to any version.' : 'On: every option is shown. Turn off for fewer options.'}
          >
            <span className="ed-switch" aria-hidden="true" />
            Advanced mode
          </button>
          {blockedNote}
        </div>
      )}
      {!host && blockedNote}
    </>
  );

  /** A guided card's screens, in the chat's place until they are closed or the theme is asked for. */
  const guideView = guideShown && (
    <>
      {reachBar}
      <GuideFlow
        kind={guideShown.kind}
        step={guideShown.step}
        answers={guideShown.answers}
        canRead={visionOk}
        artwork={{ on: guideArt, ...(imageKeyOn ? { turnOn: () => chooseImages(true) } : { why: NEEDS_FOR_IMAGES }) }}
        blocked={signedOut || canSend ? null : checking ? 'Connecting to this page…' : 'Web Whimsy can’t reach this page. Reload the tab and try again.'}
        signedOut={signedOut}
        onStep={(step) => setGuides((all) => (all[guideShown.id] ? { ...all, [guideShown.id]: { ...all[guideShown.id], step } } : all))}
        onChange={(change) => setGuides((all) => (all[guideShown.id] ? { ...all, [guideShown.id]: { ...all[guideShown.id], answers: { ...all[guideShown.id].answers, ...change } } } : all))}
        onClose={() => setGuideOpen(null)}
        onCreate={createFromGuide}
        onSignIn={() => void chrome.runtime.sendMessage({ type: 'ww:account:signIn' }).catch(() => undefined)}
      />
    </>
  );

  // ---- saved designs -------------------------------------------------------

  /** Applies a saved design somewhere new with NO AI call, then opens a chat about it. */
  const copyTo = async (d: Design, scope: DesignScope): Promise<boolean> => {
    if (!tab || !host || busy) return false;
    setError(null);
    try {
      const res = await mutate(host, {
        action: 'copyDesign',
        sourceHost: d.host,
        sourceId: d.id,
        scope,
        path: tab.path,
      });
      // You may have switched sites while this ran: the copy still happened, but only open its chat
      // if you are still looking at the site it belongs to.
      if (res.conversationId && hostRef.current === host && tabIdRef.current === tab.id) {
        await refreshConvos();
        if (hostRef.current !== host || tabIdRef.current !== tab.id) return false; // switched while reloading the list
        pinTab(tab.id, res.conversationId, tab);
        setView('chat');
        await chrome.tabs.sendMessage(tab.id, { type: 'ww:setOriginal', original: false }).catch(() => undefined);
        window.setTimeout(refreshApplied, 400);
        return true;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return false;
  };

  const copyHere = (d: Design) => copyTo(d, scopeOf(d));

  /** The chat of a design that has none yet (an installed theme), made and shown on this tab. */
  const chatFor = async (d: Design): Promise<boolean> => {
    if (!tab || !host || d.host !== host) return false;
    setError(null);
    try {
      const res = await mutate(host, { action: 'chatFor', id: d.id });
      if (!res.conversationId) return false;
      await refreshConvos();
      if (hostRef.current !== host || tabIdRef.current !== tab.id) return false; // switched meanwhile
      pinTab(tab.id, res.conversationId, tab);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return false;
  };
  /** Library → Customize with AI (an installed theme nothing was asked of yet): switched on, its chat shown. */
  const customize = async (d: Design) => {
    await run(d.host, { action: 'activate', id: d.id, enabled: true });
    if (await chatFor(d)) setView('chat');
  };

  /**
   * "Adapt to this site" (a theme from another site: the new design is this whole site's) or "Adapt to this page" (one
   * of this site, made for another page: the new design is this page's). The AI makes it, in a chat of its own.
   */
  const adaptHere = (d: Design) => {
    if (!tab || !host) return;
    const scope: DesignScope = d.host === host ? 'page' : 'site';
    setError(null);
    setView('chat');
    // (the theme's own intensity is used; without a plan that is Themed at most, and it is said)
    if (locked && (levelOf(d) ?? DEFAULT_LEVEL) > FREE_LEVELS) flash('Using Themed for this site. Bold and Ultra are part of Plus.');
    void send(`Give this ${scope} the look of “${d.name}”.`, { host: d.host, id: d.id, scope });
  };

  /** Turns off everything on this site. */
  const turnAllOffHere = async () => {
    if (host) await run(host, { action: 'activate', id: null });
  };

  const convoByDesign = new Map(convos.filter((c) => c.designId).map((c) => [c.designId as string, c]));
  const designsById = new Map(allDesigns.map((d) => [d.id, d]));
  const libCtx: LibCtx = {
    host,
    fits: (d) => !!host && d.host === host && !!tab && appliesTo(d, tab.path),
    busy,
    favicons,
    convoByDesign,
    working: workingConvos,
    designerName: DESIGNER_MODELS.find((m) => m.id === chatSettings.model)?.name,
    fallbackSrc: chrome.runtime.getURL(`fallback-${settings.theme}.webp`), // one per panel theme: light, dark, afterhours
    act: {
      activate: (d, enabled) =>
        void run(d.host, { action: 'activate', id: d.id, enabled }).then(() => {
          // switched on here from the Library: the File (and the chat) move to it
          if (enabled && tab && host && d.host === host && appliesTo(d, tab.path)) showChatOf(d.id);
          if (enabled && !d.thumb) window.setTimeout(() => void refreshPreview(d, true), 1100);
        }),
      refreshPreview: (d) => void refreshPreview(d),
      copyHere: (d) => void copyHere(d),
      customize: (d) => void customize(d),
      adapt: (d) => adaptHere(d),
      duplicate: (d) => void duplicate(d),
      clearChat: (d) => void clearChatOf(d),
      undoClearChat: (d) => void undoClearChat(d),
      canUndoClear,
      share: (d) => (setSharingName(d.name), void run(d.host, { action: 'exportDraft', id: d.id })),
      rename: (d) => void rename(d),
      remove: (d) => void removeDesign(d),
      openChat: (c) => void openConvo(c),
      openSite: (h) => { if (/^[a-z0-9.-]+$/i.test(h)) void chrome.tabs.create({ url: `https://${h}/` }); },
      viewTheme: (d) => void (d.community && chrome.tabs.create({ url: `${SITE_URL}/themes/${encodeURIComponent(d.community.slug)}` })),
      // a collection's themes, one after another (each as its own switch does it)
      switchAll: (themes, enabled) =>
        void (async () => {
          for (const d of themes) await run(d.host, { action: 'activate', id: d.id, enabled });
        })(),
      removeAll: (title, themes) =>
        void (async () => {
          if (!window.confirm(`Remove the ${themes.length} themes of “${title}”?`)) return;
          for (const d of themes) await run(d.host, { action: 'delete', id: d.id });
        })(),
      viewCollection: (slug) => void chrome.tabs.create({ url: `${SITE_URL}/collections/${encodeURIComponent(slug)}` }),
      reportTheme: (d) => void (d.community && chrome.tabs.create({ url: `${SITE_URL}/themes/${encodeURIComponent(d.community.slug)}#report` })),
    },
  };

  const pageView = (
    <div className="lib">
      {!host ? (
        <div className="empty-note">
          <strong>No website open</strong>Open a website to see its themes here.
        </div>
      ) : onUploadPage(tab?.url) ? (
        <div className="empty-note">
          {sharingName ? (
            <>
              <strong>Sharing “{sharingName}” to Web Whimsy</strong>Finish sharing on the website. Your theme stays private until it’s approved.
            </>
          ) : (
            <>
              <strong>Web Whimsy’s sharing page</strong>To share a theme, open the website you restyled and press Share next to it.
            </>
          )}
        </div>
      ) : (
        <section className="group">
          <GroupHead host={host} count={pageDesigns.length} favicons={favicons} />
          {(contrastFixed > 0 || bordersFixed > 0) && (
            <p className="hint">
              {[bordersFixed > 0 ? `${bordersFixed} doubled border${bordersFixed === 1 ? '' : 's'} removed` : '', contrastFixed > 0 ? `${contrastFixed} text color${contrastFixed === 1 ? '' : 's'} made readable` : '']
                .filter(Boolean)
                .join(' · ')}{' '}
              on this page.
            </p>
          )}
          {outdated > 0 && applied && (
            <p className="hint">
              {outdated === 1 ? 'One part of the theme here no longer matches' : `${outdated} parts of the theme here no longer match`} this page: the website seems to have changed since it was made. Ask in the chat to redo
              what looks off.
            </p>
          )}
          {pageDesigns.length === 0 ? (
            <div className="empty-note">
              <strong>Nothing for {siteName(host)} yet</strong>Your themes turn on when you come back.
            </div>
          ) : (
            <ul className="rows">
              {[...pageDesigns].sort(byLastActive(host)).map((d) => (
                <DesignRow key={d.id} d={d} ctx={libCtx} />
              ))}
            </ul>
          )}
          {pageDesigns.some((d) => d.enabled) && (
            <button className="ghost block" onClick={turnAllOffHere}>
              Something broke? Turn everything off on this site
            </button>
          )}
          {hostConvos.length > 0 && (
            <button
              className="ghost block"
              onClick={() => {
                setHistQuery(siteName(host));
                setView('history');
              }}
            >
              See {hostConvos.length} {hostConvos.length === 1 ? 'chat' : 'chats'} about {siteName(host)} in Chat list
            </button>
          )}
        </section>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );

  const libraryView = (
    <>
      <LibraryView designs={allDesigns} ctx={libCtx} query={libQuery} setQuery={setLibQuery} onExplore={() => void chrome.tabs.create({ url: `${SITE_URL}/explore` })} />
      {error && <p className="error">{error}</p>}
    </>
  );

  const historyView = (
    <>
      <HistoryView convos={convos} designsById={designsById} favicons={favicons} currentId={currentId} working={workingConvos} query={histQuery} setQuery={setHistQuery} onOpen={(c) => void openConvo(c)} onRemove={(c) => void removeConvo(c)} onNew={newChat} />
      {error && <p className="error">{error}</p>}
    </>
  );

  const resetUsageCounts = async () => {
    if (!window.confirm('Reset all token counts to zero?')) return;
    await run(NO_SITE, { action: 'resetUsage' });
  };

  const modelsDirty = !!savedModels && (settings.apiKey !== savedModels.apiKey || settings.openaiKey !== savedModels.openaiKey || settings.model !== savedModels.model);

  // The editor's props stay the same object from render to render (it is big: it redraws only when they change)
  const editModeRef = useRef(editMode);
  editModeRef.current = editMode;
  const showChatRef = useRef(showChatOf);
  showChatRef.current = showChatOf;
  const editorImages = useMemo(() => ({ allowed: allowImages, can: imageKeyOn, set: chooseImages }), [allowImages, imageKeyOn, chooseImages]);
  const editorTarget = useCallback((id: string | null) => {
    editorDesign.current = id;
    setEditorDesignId(id);
  }, []);
  const editorExit = useCallback(
    (why?: string) => {
      setEditMode(false);
      showChatRef.current(editorDesign.current);
      if (why) flash(why);
    },
    [flash],
  );
  const editorExiting = useCallback(() => !editModeRef.current, []);

  /** The theme is its own setting: choosing one saves it straight away. */
  const chooseTheme = async (theme: Settings['theme']) => {
    setSettings((cur) => ({ ...cur, theme }));
    cacheTheme(theme);
    await saveTheme(theme);
  };

  /** The previews switch saves straight away, like the theme. */
  const setBorderPref = async (on: boolean) => {
    setBorderFix(on);
    await savePrefs({ borderFix: on });
    flash(on ? 'Border cleanup on' : 'Border cleanup off');
  };
  const setContrastPref = async (on: boolean) => {
    setContrastFix(on);
    await savePrefs({ contrastFix: on });
    flash(on ? 'Readability fixes on' : 'Readability fixes off');
  };
  const setPlayerColoursPref = async (on: boolean) => {
    setPlayerColours(on);
    await savePrefs({ playerColours: on });
    flash(on ? 'Video players keep their colors' : 'Video player colors off');
  };
  const setSiteThemesTooPref = async (on: boolean) => {
    setSiteThemesToo(on);
    await savePrefs({ siteThemesToo: on });
    flash(on ? 'Website themes tidied too' : 'Website themes left as drawn');
  };
  const setPreviews = async (on: boolean) => {
    setSettings((cur) => ({ ...cur, previews: on }));
    await savePreviewsSetting(on);
    flash(on ? 'Previews on' : 'Previews off');
  };
  const clearPreviews = async () => {
    if (!window.confirm('Delete every saved theme preview? They are made again when you apply a theme.')) return;
    const r = await mutate(NO_SITE, { action: 'clearThumbs' });
    flash(`Cleared ${r.cleared ?? 0} ${r.cleared === 1 ? 'preview' : 'previews'}`);
  };

  /** Asks the worker for a blurred preview of a design; it only succeeds when the design is on screen and switched on. */
  const refreshPreview = async (d: Design, quiet = false) => {
    if (!settings.previews) return;
    try {
      const r = await mutate(d.host, { action: 'capturePreview', id: d.id });
      if (!quiet) flash(r.preview === 'saved' ? 'Preview updated' : r.reason === 'not-here' || r.reason === 'not-on' ? 'Open the site with the theme on to update its preview' : r.reason === 'incognito' ? 'Previews are not made in private windows' : 'Could not update the preview');
    } catch {
      if (!quiet) flash('Could not update the preview');
    }
  };

  /** Saves the API keys and model only, and stays on this page. */
  const saveModels = async () => {
    const model = settings.model.trim() || DEFAULT_MODEL;
    // (the model only when it was changed here: saving a key never writes back a model the bar has changed meanwhile)
    const changed = model !== savedModels?.model;
    await saveModelSettings({ apiKey: settings.apiKey, openaiKey: settings.openaiKey, ...(changed ? { model } : {}) });
    const stored = changed ? model : (await getSettings()).model;
    setSettings((cur) => ({ ...cur, model: stored }));
    setSavedModels({ apiKey: settings.apiKey, openaiKey: settings.openaiKey, model: stored });
    flash('Saved');
  };

  /** With an account, the model is the only thing to choose, and saves straight away. */
  const chooseModel = async (model: string) => {
    const next = { apiKey: savedModels?.apiKey ?? settings.apiKey, openaiKey: savedModels?.openaiKey ?? settings.openaiKey, model };
    setSettings((cur) => ({ ...cur, model }));
    setSavedModels(next);
    await saveModelSettings(next);
  };

  /** The illustrator, and how hard the models think: each saves as it is picked. */
  const chooseArtModel = async (artModel: string) => {
    setSettings((cur) => ({ ...cur, artModel }));
    await saveArtModel(artModel);
  };
  /** Edit Mode's AI: its own designer, illustrator and effort, each saved as it is picked. */
  const chooseEditorAi = async (patch: Partial<EditorAi>) => {
    setSettings((cur) => ({ ...cur, editor: { ...cur.editor, ...patch } }));
    await saveEditorAi(patch);
    flash('Saved');
  };
  const chooseThinking = async (who: 'designer' | 'art', level: number, value: Thinking) => {
    const thinking = { ...settings.thinking, [who]: settings.thinking[who].map((v, i) => (i === level ? value : v)) };
    setSettings((cur) => ({ ...cur, thinking }));
    await saveThinking(thinking);
  };

  const discardModels = () => {
    if (savedModels) setSettings((cur) => ({ ...cur, ...savedModels }));
  };

  const closeSettings = async () => {
    if (modelsDirty && !window.confirm('You have unsaved changes to your API keys or model. Leave without saving?')) return;
    const fresh = await getSettings();
    setSettings(fresh);
    setSavedModels({ apiKey: fresh.apiKey, openaiKey: fresh.openaiKey, model: fresh.model });
    setSettingsOpen(false);
  };

  const settingsScreen = (
    <div className="settings-page">
      <AccountCard account={account} flash={flash} />
      <section className="set-card" aria-labelledby="set-appearance">
        <div className="set-head">
          <h2 id="set-appearance">Appearance</h2>
          <p className="set-sub">Pick a color palette for this panel.</p>
        </div>
        <div className="theme-tiles" role="radiogroup" aria-label="Theme">
          {THEME_OPTIONS.map((t) => (
            <button key={t.id} role="radio" aria-checked={settings.theme === t.id} className={settings.theme === t.id ? 'theme-tile active' : 'theme-tile'} onClick={() => void chooseTheme(t.id)}>
              <span className="swatch" aria-hidden="true">
                {t.swatch.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <details className="set-card set-fold">
        <summary className="set-head">
          <h2 id="set-thinking">
            AI thinking levels
            {locked && (
              <span className="plan-badge">
                <LockIcon size={12} /> Plus
              </span>
            )}
          </h2>
          <p className="set-sub">Higher settings take longer and may improve results.</p>
        </summary>
        {locked && <Upgrade what="Choosing a thinking level" account={account} flash={flash} />}
        {locked && <p className="set-sub">Both models use Low on the free plan.</p>}
        <div className={locked ? 'advanced locked' : 'advanced'}>
          {(['designer', 'art'] as const).map((who) => (
            <div key={who} className="think-group" role="group" aria-label={`${who === 'designer' ? 'Designer' : 'Illustrator'} thinking at each intensity`}>
              <span className="think-head">{who === 'designer' ? 'Designer' : 'Illustrator'}</span>
              <div className="think-grid">
                {INTENSITY_LEVELS.map((l, i) => (
                  <Fragment key={l.level}>
                    <span className="think-level">{l.name}</span>
                    <Stepper label={`${who === 'designer' ? 'Designer' : 'Illustrator'} thinking at ${l.name}`} value={locked ? 'low' : settings.thinking[who][i]} options={THINKING} disabled={locked} onChange={(t) => void chooseThinking(who, i, t)} />
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
          <div className="editor-effort">
            <span className="think-head">Editor AI effort</span>
            <Stepper label="Editor AI effort" value={locked ? 'low' : settings.editor.effort} options={THINKING} disabled={locked} onChange={(t) => void chooseEditorAi({ effort: t })} />
            <span className="hint">How hard the AI thinks in Edit Mode.</span>
          </div>
        </div>
      </details>

      {OWN_KEYS && (
        <details className="set-card set-fold">
          <summary className="set-head">
            <h2 id="set-keys">API keys</h2>
            <p className="set-sub">This development build uses your own keys. Press Save to apply them.</p>
          </summary>
          <label>
            Anthropic API key
            <input type="password" value={settings.apiKey} placeholder="sk-ant-…" onChange={(e) => setSettings({ ...settings, apiKey: e.target.value })} />
          </label>
          <label>
            OpenAI API key for illustrations
            <input type="password" value={settings.openaiKey} placeholder="sk-… (optional)" onChange={(e) => setSettings({ ...settings, openaiKey: e.target.value })} />
            <span className="hint">Used for generated images, when Allow Artwork is on.</span>
          </label>
          <GeminiKey flash={flash} />
          <div className="set-actions">
            <button className="primary save-btn" onClick={() => void saveModels()} disabled={!modelsDirty}>
              Save
            </button>
            {modelsDirty && (
              <button className="ghost" onClick={discardModels}>
                Discard changes
              </button>
            )}
            {!modelsDirty && <span className="hint set-clean">Nothing to save</span>}
          </div>
        </details>
      )}

      <details className="set-card set-fold">
        <summary className="set-head">
          <h2 id="set-readability">Readability and borders</h2>
          <p className="set-sub">Changes apply right away.</p>
        </summary>
        <label className="check-row">
          <input type="checkbox" checked={contrastFix} onChange={(e) => void setContrastPref(e.target.checked)} />
          <span>Improve text contrast</span>
        </label>
        <p className="hint">Adjust text and icons without changing backgrounds.</p>
        <label className="check-row">
          <input type="checkbox" checked={borderFix} onChange={(e) => void setBorderPref(e.target.checked)} />
          <span>Remove doubled borders</span>
        </label>
        <p className="hint">Show one border where two overlap.</p>
        <label className="check-row">
          <input type="checkbox" checked={playerColours} onChange={(e) => void setPlayerColoursPref(e.target.checked)} />
          <span>Keep original video controls</span>
        </label>
        <p className="hint">Keep the site’s colors and fonts inside video players.</p>
        <label className="check-row">
          <input type="checkbox" checked={siteThemesToo} onChange={(e) => void setSiteThemesTooPref(e.target.checked)} />
          <span>Also tidy installed themes</span>
        </label>
        <p className="hint">Also apply the border and video fixes to themes you installed. Leave this off for faster pages.</p>
      </details>

      <details className="set-card set-fold">
        <summary className="set-head">
          <h2 id="set-act">Clicking and typing</h2>
          <p className="set-sub">Web Whimsy asks before testing a site for the first time. Tests can include clicks and typing in fields like search boxes.</p>
        </summary>
        <label className="check-row">
          <input
            type="checkbox"
            checked={!act.off}
            onChange={(e) => {
              void saveAct({ off: !e.target.checked });
              flash(e.target.checked ? 'Clicking and typing on' : 'Clicking and typing off');
            }}
          />
          <span>Let Web Whimsy click and type to test themes</span>
        </label>
        <p className="hint">It never submits forms, follows links away, buys, posts or deletes, and it never types into password, email or payment fields.</p>
        {!!act.sites?.length && (
          <div className="set-actions">
            <button
              onClick={() => {
                void saveAct({ clearSites: true });
                flash('Sites forgotten');
              }}
            >
              Forget allowed sites ({act.sites.length})
            </button>
          </div>
        )}
      </details>

      <details className="set-card set-fold">
        <summary className="set-head">
          <h2 id="set-previews">Theme previews</h2>
          <p className="set-sub">Choose whether to save thumbnails in your Library.</p>
        </summary>
        <label className="check-row">
          <input type="checkbox" checked={settings.previews} onChange={(e) => void setPreviews(e.target.checked)} />
          <span>Save a blurred preview of each theme</span>
        </label>
        <p className="hint">Previews stay on this device and are never uploaded.</p>
        <div className="set-actions">
          <button onClick={() => void clearPreviews()}>Clear all previews</button>
        </div>
      </details>


      <ScriptSettings />

      {/* where the credits went, last of the settings (the owner, 2026-12-28): by AI model, in credits. With one's own
          keys (development builds) there are no credits: the providers' token counts stay, here too. */}
      {OWN_KEYS ? (
        <details className="set-card set-fold">
          <summary className="set-head">
            <h2 id="set-usage">Token usage</h2>
            <p className="set-sub">What your requests have used so far, from the providers' own counts.</p>
          </summary>
          <UsageSection usage={usage} selected={providerOf(settings.model)} onReset={resetUsageCounts} />
        </details>
      ) : (
        <details className="set-card set-fold">
          <summary className="set-head">
            <h2 id="set-usage">Credits by AI model</h2>
            <p className="set-sub">About how many of your credits each AI has used in this browser{account?.plan === 'plus' || account?.renews ? ' this month' : ''}.</p>
          </summary>
          <CreditsByModel usage={usage} month={usageMonth(account ?? {})} monthly={account?.plan === 'plus' || !!account?.renews} />
        </details>
      )}

      <section className="set-card" aria-labelledby="set-contact">
        <div className="set-head">
          <h2 id="set-contact">Help and contact</h2>
        </div>
        <p className="hint">Found a bug, or something the AI keeps getting wrong?</p>
        <p>
          <button onClick={() => void chrome.tabs.create({ url: `${SITE_URL}/feedback?v=${encodeURIComponent(chrome.runtime.getManifest().version)}` })}>Report a bug or send feedback</button>
        </p>
        <dl className="contact-list">
          {CONTACTS.map(([why, email]) => (
            <div key={email}>
              <dt>{why}</dt>
              <dd><a href={`mailto:${email}`} target="_blank" rel="noreferrer">{email}</a></dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );

  return (
    <div className="app">
      <ScriptApproval designs={designs} host={host ?? undefined} flash={flash} hold={busy} />
      {/* Pinned to the top so navigation is always reachable while the chat scrolls. */}
      <div className="topbar">
        <header className={editMode && !settingsOpen ? 'editing' : undefined}>
          {settingsOpen ? (
            <>
              <button className="icon-btn back" onClick={closeSettings} aria-label="Back" title="Back">
                <ArrowLeftIcon size={22} />
              </button>
              <h1>Settings</h1>
              <span className="icon-spacer" />
            </>
          ) : (
            <>
              <div className="brand-row">
                <img className="brand-logo" src={chrome.runtime.getURL('icons/icon48.png')} alt="" width={42} height={42} />
                {/* (in Edit Mode the heading says so: the way back is the Exit button) */}
                <h1 className="brand-name">{editMode ? 'Edit Mode' : 'Web Whimsy'}</h1>
              </div>
              <span className="header-actions">
                {host && (
                  <FileMenu
                    file={file}
                    on={fileOn}
                    disabled={reach === 'never'}
                    onNew={newChat}
                    onRename={(name) => file && void run(file.host, { action: 'rename', id: file.id, name })}
                    onToggle={() => void toggleFile()}
                    onClearChat={() => file && void clearChatOf(file)}
                    recent={recentFiles}
                    onOpenRecent={(d) => void openRecent(d)}
                    onUndoClearChat={file && canUndoClear(file) ? () => void undoClearChat(file) : undefined}
                    onCopy={() => file && void duplicate(file)}
                    onOpen={() => {
                      setEditMode(false);
                      setView('library');
                    }}
                  />
                )}
                {editMode ? (
                  <button className="exit-btn" onClick={() => setEditMode(false)} aria-label="Exit Edit Mode" title="Return to chat">
                    Exit
                  </button>
                ) : (
                  <button
                    className="icon-btn edit-toggle"
                    onClick={() => (!tab?.host ? flash('Open a website to edit it') : reach === 'reload' ? flash('Reload this tab first') : reach === 'never' ? flash('This page can’t be changed') : reach === 'pending' ? flash('Still connecting to this page…') : setEditMode(true))}
                    aria-label="Edit Mode"
                    title="Edit Mode: select and change elements on the page"
                  >
                    <PencilIcon size={22} />
                  </button>
                )}
                <button className="icon-btn" onClick={() => (setEditMode(false), setSettingsOpen(true))} aria-label="Settings" title="Settings">
                  <GearIcon size={24} />
                </button>
              </span>
            </>
          )}
        </header>

        {!settingsOpen && !editMode && (
          <nav className="tabs" aria-label="Sections">
            {(
              [
                ['chat', 'Chat', <ChatIcon key="c" size={20} />],
                ['page', 'This site', <PageIcon key="p" size={20} />],
                ['library', 'Library', <LibraryIcon key="l" size={20} />],
                ['history', 'Chat list', <HistoryIcon key="h" size={20} />],
              ] as [View, string, JSX.Element][]
            ).map(([v, label, icon]) => (
              <button key={v} className={view === v ? 'tab active' : 'tab'} aria-current={view === v ? 'page' : undefined} aria-label={label} title={label} onClick={() => setView(v)}>
                {icon}
                <span className="tab-label">{label}</span>
              </button>
            ))}
          </nav>
        )}
        {editMode && !settingsOpen && <div className="ed-pin-slot" ref={setEdPin} />}
        {/* notices hang just below the pinned top bar, in its corner */}
        <Notices
          notices={notices}
          favicons={favicons}
          onDismiss={dropNotice}
          onGo={(n) => {
            dropNotice(n.id);
            void goToTab(n.tabId, { host: n.host, path: n.path, exact: true }).then((id) => {
              // the chat goes with it: the tab shows the chat this notice is about
              if (id !== null && n.convoId) pinTab(id, n.convoId, id === n.tabId ? { host: n.host, path: n.path } : undefined);
              setView('chat');
            });
          }}
        />
        </div>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckIcon size={16} /> {toast}
        </div>
      )}
      {settingsOpen ? settingsScreen : editMode && tab?.host ? (
        <Editor key={`${tab.id}|${tab.host}|${tab.path}`} images={editorImages} claudeTurns={boxTurns} setClaudeTurns={setBoxTurns} tabId={tab.id} host={tab.host} path={tab.path} flash={flash} pinTo={edPin} fileId={file && fileOn ? file.id : undefined} chat={editorDesignId ? convoOf(editorDesignId) : undefined} onTarget={editorTarget} onExit={editorExit} exiting={editorExiting} />
      ) : view === 'chat' ? (guideShown ? guideView : chatView) : view === 'page' ? pageView : view === 'library' ? libraryView : historyView}
    </div>
  );
}
