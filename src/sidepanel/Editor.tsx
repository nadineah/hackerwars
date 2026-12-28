import { OWN_KEYS } from '../shared/site';
import { creditWords } from '../shared/credits';
import { Fragment, createContext, memo, useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TREE_BATCH } from '../shared/treeRange';
import { cleanKeyframes, newEditId, previewDelta, settleGroupChange, upsertEdit, validateEdits, type EditBase, type EditTarget, type ScopedRule, type Slot, type VisualEdit, type InsertKind, type InsertPosition, type MovePosition } from '../shared/edits';
import { luminance, parseColor } from '../shared/contrast';
import { hoverChanges, keepHover, noHoverPatch, ownRuleFor, ruleInState } from '../shared/hoverLook';
import type { EditState, ElementView, Kind, FromPage, MoveMode, MoveStep, PartInfo, SelectionInfo, ToPage, TreeNode } from '../shared/editorProtocol';
import { ICON_GROUPS, ICON_SET, canFill, iconInMask, iconMatches, iconUrl } from '../shared/iconSet';
import { ALIGNS, alignOf, alignPatch, type Align } from '../shared/align';
import { BEHAVIOR_FIELDS, BEHAVIOR_NAMES, LIVE_TYPES, cleanBehavior, fieldValue, withField, type Behavior, type BehaviorField } from '../shared/behaviors';
import { FONT_CATALOGUE, FONT_GROUPS, SYSTEM_FONTS, fontStack, matchFont } from '../shared/fonts';
import { GRADIENT_DIRECTIONS, borderFill, currentGradient, gradientCss, gradientLayers, gradientPatch, pictureLayers, parseGradient, partnerOf, reverseGradient, type Gradient, type GradientUse } from '../shared/gradient';
import { gradientTrack, type GradientTrack } from '../shared/gradientTrack';
import { POP_STYLE, colourPop, type ColourPop } from '../shared/colourPop';
import { appliesOn, layerOf } from '../shared/scope';
import { getDesignsForHost, getSettings, holdArt, saveEditorAi } from '../shared/storage';
import { DESIGNER_MENU, ILLUSTRATOR_MENU, ModelSelect } from './ModelPickers';
import { LONG_SESSION, acts, addedFor, followUpLook, conversationText, decorationCss, decorationPseudo, planItems, planRules, planUpdates, type ClaudePlan, type ClaudeTurn, type Picture, type SelectionPlan } from '../shared/claudePlan';
import { cleanSvg, svgDataUrl } from '../shared/svgPicture';
import { applySvgEdits, colorsOf, hasLines, NO_EDITS, PART_MARK, partColorsOf, partsOf, svgFromDataUrl, type SvgEdits } from '../shared/svgEdit';
import { artKey, isArtRecord, tokensIn } from '../shared/art';
import { DEFAULT_EDITOR_AI, EDITOR_ART_MODELS, EDITOR_DESIGNER_MODELS, type EditorAi } from '../shared/types';
import type { AiContextKind, CaptureResponse, ClaudeResponse, Conversation, Design, PaintResponse } from '../shared/types';
import { mutate } from './mutate';
import { InteractiveCheck, ScriptSetup, interactiveOn, siteCodeOn } from './Scripts';
import { readChatMode } from './chatMode';
import type { ScriptSaid } from '../shared/script';
import type { SnipResult } from '../shared/snip';
import { activeIndex, editsSinceVersion, requestOf, revisionsOf, versionName, versionNumber } from '../shared/revisions';
import { CameraIcon, ChevronIcon, StopIcon, CrosshairIcon, PointerIcon, EyeIcon, EyeOffIcon, ImageIcon, KindIcon, RedoIcon, ScissorsIcon, SparkleIcon, TrashIcon, UndoIcon } from './Icons';

/**
 * Edit Mode in the side panel: the element tree, Options for the selected element, "ask Claude about this
 * element", and undo/redo/reset. The page (content/editor.ts) does the selecting, outlining and dragging; this view is
 * the single owner of the edits and their history: every change, from wherever it starts, becomes one step here, is
 * sent to the page and saved on the design (as its manual layer, above the AI's CSS).
 */

interface Entry {
  before: VisualEdit[];
  after: VisualEdit[];
  label: string;
  at: number;
}

interface Target {
  /** The design the edits are saved on; null until the first edit creates "My edits". */
  designId: string | null;
  /** Where that design is stored (its host). */
  bucket: string;
  name: string;
  create?: { scope: 'site' | 'page'; path: string };
  /** The edits' saved version this editor builds on (another tab saving first is detected, not overwritten). */
  version?: number;
}

const ask = async <T,>(m: unknown): Promise<T> => chrome.runtime.sendMessage(m) as Promise<T>;

/** Which design the edits belong to: the page's or the site's own design here; otherwise a new "My edits" one. */
async function pickTarget(host: string, path: string, prefer?: string): Promise<{ target: Target; edits: VisualEdit[] }> {
  const site = await getDesignsForHost(host);
  // the File the panel is working on (the same design as the chat's)
  const chosen = prefer ? site.find((d) => d.id === prefer) : undefined;
  if (chosen) return { target: { designId: chosen.id, bucket: chosen.host, name: chosen.name, version: chosen.editsUpdatedAt ?? 0 }, edits: validateEdits(chosen.edits) };
  const own = site.filter((d) => d.enabled && appliesOn(d, host, path)).sort((a, b) => layerOf(b) - layerOf(a))[0];
  if (own) return { target: { designId: own.id, bucket: own.host, name: own.name, version: own.editsUpdatedAt ?? 0 }, edits: validateEdits(own.edits) };
  return { target: { designId: null, bucket: host, name: 'My edits', create: { scope: 'site', path } }, edits: [] };
}

/** Which elements the tree lists and page clicks pick (remembered for this browser). */
const VIEW_KEY = 'ww-editor-view';
const readView = (): ElementView => {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (v === 'smart' || v === 'all') return v;
    if (v === 'visual') return 'smart'; // Drawn only is gone: Smart shows all it did, and the cards around them
    // from before Smart existed: someone who chose All elements keeps it
    return localStorage.getItem('ww-editor-visual') === 'all' ? 'all' : 'smart';
  } catch {
    return 'smart';
  }
};
const VIEWS: [ElementView, string, string][] = [
  ['smart', 'Smart', 'What you see, plus the cards, rows and sections it sits in. Wrappers and spacers are skipped.'],
  ['all', 'Everything', 'Every element, as the page is built (for spacing and layout).'],
];

const px = (v: string | undefined) => (v === undefined || v === '' ? '' : String(Math.round(parseFloat(v) * 10) / 10));
const SHADOWS: [string, string][] = [
  ['none', 'None'],
  ['0 1px 3px rgba(0,0,0,.18)', 'Subtle'],
  ['0 6px 18px rgba(0,0,0,.18)', 'Soft'],
  ['0 14px 40px rgba(0,0,0,.28)', 'Deep'],
  ['0 0 18px rgba(212,175,55,.65)', 'Golden glow'],
];

/** pinTo: the panel's pinned top bar; the editor's header and the selection's bar are shown there, so they never scroll away. */
/** Where the pinned top bar ends (the panel's content scrolls under it). */
const pinnedBottom = () => document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
/** Scrolls the panel so an element starts just below the pinned top bar (scrollIntoView would put it under the bar). */
/** "just now", "5 min ago", "3 h ago", else the date. */
function ago(t: number): string {
  const min = Math.round((Date.now() - t) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(t).toLocaleDateString();
}

function scrollBelowBar(el: HTMLElement, behavior: ScrollBehavior = 'auto'): void {
  window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - pinnedBottom() - 8, behavior });
}

/**
 * pinTo: the panel's pinned top bar; the editor's header and the selection's bar are shown there, so they never scroll away.
 * fileId: the design the panel's File is on (the chat's too): edits go there. onTarget: the design edits are saved on.
 * chat: that design's chat, whose versions undo and redo go on through when this session has no steps left.
 */
export const Editor = memo(EditorView);

function EditorView({ tabId, host, path, onExit, exiting, flash, pinTo, fileId, onTarget, chat, claudeTurns, setClaudeTurns, images }: { tabId: number; host: string; path: string; onExit: (why?: string) => void; /** Whether Edit Mode is being left (not just moving to another tab or page). */ exiting: () => boolean; flash: (t: string) => void; pinTo?: HTMLElement | null; fileId?: string; onTarget?: (designId: string | null) => void; chat?: Conversation; /** The Claude box's conversation: kept by the panel for the whole Edit Mode session (other pages and tabs too). */ claudeTurns: ClaudeTurn[]; setClaudeTurns: React.Dispatch<React.SetStateAction<ClaudeTurn[]>>; /** Allow Artwork: the same setting as the chat's (and whether there is an OpenAI key for it). */ images: ImagesSetting }) {
  const fileRef = useRef(fileId);
  fileRef.current = fileId;
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);
  const [edits, setEdits] = useState<VisualEdit[]>([]);
  const editsRef = useRef<VisualEdit[]>([]);
  // the Claude box's conversation (one, whatever is selected), kept while Edit Mode is open on this page
  /** Paint pictures (the Claude box's switch). */
  const painting = { can: images.can, on: images.can && images.allowed, checked: images.allowed, set: images.set };
  const [past, setPast] = useState<Entry[]>([]);
  const [future, setFuture] = useState<Entry[]>([]);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  /**
   * How the design was when Edit Mode opened it: its edits and the version it was on (Revert goes back to this,
   * also past a reply from Claude that came in meanwhile).
   */
  const [start, setStart] = useState<{ designId: string | null; edits: VisualEdit[]; versionId?: string; at: number } | null>(null);
  const markStart = (designId: string | null, list: VisualEdit[]) => setStart({ designId, edits: list, versionId: chatRef.current?.designId === designId ? activeVersionId(chatRef.current) : undefined, at: Date.now() });
  // the design's chat came in after the design was opened (it loads on its own): the start is the version it was on
  // then, never one made since (a reply from Claude that came in meanwhile)
  const lateVersion = start && !start.versionId && start.designId && chat?.designId === start.designId ? versionAt(chat, start.at) : undefined;
  useEffect(() => {
    if (lateVersion) setStart((s) => (s && !s.versionId ? { ...s, versionId: lateVersion } : s));
  }, [lateVersion]);
  const [tree, setTree] = useState<Record<string, TreeLevelData>>({});
  /** The loaded part of each long list, so refreshes and page picks keep it (src/shared/treeRange.ts). */
  const rangesRef = useRef<Record<string, { start: number; end: number }>>({});
  /** The page's row was opened when the tree first loaded (once: opening it asks for the top level again). */
  const rootOpenedRef = useRef(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['root']));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [info, setInfo] = useState<SelectionInfo | null>(null);
  /** The selected element is hidden or gone for now (shown only on hover); the selection and its changes are kept. */
  const [hoverOnly, setHoverOnly] = useState(false);
  const [view, setView] = useState(readView);
  /** Move mode for the selection is on (the Position card's button). */
  const [moveOn, setMoveOn] = useState(false);
  /** A move asked for in the Position card that could not be made (said there, in red; out: moving it out helps). */
  const [moveProblem, setMoveProblem] = useState<{ text: string; out?: boolean } | null>(null);
  /**
   * The pointer's mode on the page: Pick (clicks select elements) or Use page (the normal mouse; the page works as
   * usual). Edit Mode always opens on Pick, with what was selected before selected again (the page keeps it).
   */
  const [picking, setPickingState] = useState(true);
  const pickingRef = useRef(picking);
  pickingRef.current = picking;
  const setPicking = (on: boolean, tellPage = true) => {
    setPickingState(on);
    if (tellPage) send({ t: 'picking', on });
  };
  // one button showing what a click switches to: the mouse (use the page as usual), or the target (pick again)
  const pickTitle = picking ? 'Use your normal mouse: the page works as usual (a selection stays)' : 'Pick elements on the page again';
  const pickMode = (
    <button className="icon-btn" onClick={() => setPicking(!picking)} aria-label={pickTitle} title={pickTitle}>
      {picking ? <PointerIcon size={19} /> : <CrosshairIcon size={19} />}
    </button>
  );
  const viewRef = useRef(view);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  /** Something the page says about the last action (it cannot go in front, it could not be moved): goes by itself. */
  const [notice, setNotice] = useState<{ text: string; select?: { id: string; label: string } } | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const showNotice = (n: { text: string; select?: { id: string; label: string } } | null) => {
    window.clearTimeout(noticeTimer.current);
    setNotice(n);
    if (n) noticeTimer.current = window.setTimeout(() => setNotice(null), 8000);
  };
  /** After a save conflict: this editor's own list (including changes made while that save was on its way), so
   * "Keep my version" can bring it back. Only for the design it came from; any other change drops it. */
  const [conflictMine, setConflictMine] = useState<{ designId: Target["designId"]; edits: VisualEdit[] } | null>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  const post = useCallback((m: ToPage) => {
    try {
      portRef.current?.postMessage(m);
    } catch {
      /* the page went away */
    }
  }, []);
  // ---- live previews (a slider or colour being dragged): at most one step per frame, and only what it changes
  /** The step waiting for the next frame; a newer one replaces it. */
  const pendingPreview = useRef<ToPage | null>(null);
  const previewFrame = useRef(0);
  /** The ids new edits keep during one drag (see previewDelta). */
  const previewIds = useRef(new Map<string, string>());
  const dropPreview = useCallback(() => {
    cancelAnimationFrame(previewFrame.current);
    previewFrame.current = 0;
    pendingPreview.current = null;
  }, []);
  const flushPreview = useCallback(() => {
    const m = pendingPreview.current;
    dropPreview();
    if (m) post(m);
  }, [dropPreview, post]);
  const send = useCallback(
    (m: ToPage) => {
      if (m.t === 'setEdits') {
        // the kept list replaces whatever was being previewed
        dropPreview();
        previewIds.current.clear();
      } else flushPreview(); // anything else comes after the step made before it
      post(m);
    },
    [dropPreview, flushPreview, post],
  );
  // Move mode ends when the side panel is used (its own Move button toggles it)
  useEffect(() => {
    if (!moveOn) return;
    // on the click itself, not the press: the panel's layout changes once Move ends (its instructions go), and a press
    // ending it first moved the button being clicked out from under the pointer (Revert Position did nothing)
    const end = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.('.ed-move-btn')) send({ t: 'moveArm', on: false });
    };
    document.addEventListener('click', end, true);
    return () => document.removeEventListener('click', end, true);
  }, [moveOn, send]);
  const sendPreview = useCallback(
    (next: VisualEdit[]) => {
      const step = previewDelta(editsRef.current, next, previewIds.current);
      pendingPreview.current = step.changed ? { t: 'previewChanged', edits: step.changed } : { t: 'preview', edits: step.edits };
      if (!previewFrame.current) previewFrame.current = requestAnimationFrame(flushPreview);
    },
    [flushPreview],
  );
  /** A preview that is not kept (Esc in a picker, a value left unconfirmed): the page shows the kept edits again. */
  const cancelPreview = useCallback(() => send({ t: 'setEdits', edits: editsRef.current }), [send]);

  // the panel's callbacks as they are now, for what outlives a render (the page's connection, the last save)
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const flashRef = useRef(flash);
  flashRef.current = flash;
  const exitingRef = useRef(exiting);
  exitingRef.current = exiting;
  /** Whether this editor is still shown: a save that fails after it closed is told with a flash instead. */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  // ---- saving: one chain, so a design is created at most once and saves land in order
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const saveTimer = useRef<number | undefined>(undefined);
  /** Opening another design (the File switched): changes wait until it is open. */
  const switchingRef = useRef(false);
  /** Counts design switches: only the latest one ends the pause on changes. */
  const switchTurn = useRef(0);
  /** Moving to another version (undo past this session, Revert): changes wait until it is there. */
  const movingRef = useRef(false);
  /** Bumped to try a switch again (after a save that had failed goes through). */
  const [switchRetry, setSwitchRetry] = useState(0);
  /** Whether the last save went through (the Save button says so). */
  const lastSaveOk = useRef(true);
  /** Queues one save of the current edits. Every save (also the last one on exit) runs in this one chain, after the
   * previous one: a design is created at most once (later saves see its id) and an older list can never land last. */
  const queueSave = useCallback(() => {
    saveChain.current = saveChain.current.then(async () => {
      const t = targetRef.current;
      if (!t) return;
      setSaving('saving');
      try {
        const res = await mutate(t.bucket, { action: 'setEdits', ...(t.designId ? { id: t.designId, expectVersion: t.version } : { create: t.create }), edits: editsRef.current });
        if (res.conflict) {
          // edited in another tab meanwhile: show what is saved (never overwrite it silently); this editor's history
          // starts over, and its own latest list (also changes made after this save was sent) is kept for "Keep my version"
          const mine = editsRef.current;
          if (mine.length || t.designId) setConflictMine({ designId: t.designId, edits: mine });
          const saved = validateEdits(res.conflict);
          editsRef.current = saved;
          setEdits(saved);
          setSteps([], []);
          targetRef.current = { ...t, version: res.version };
          setTarget(targetRef.current);
          send({ t: 'setEdits', edits: saved });
          const why = 'These edits were changed in another tab, so that version is shown now. Your changes here were not saved.';
          if (mounted.current) setError(why);
          else flashRef.current(why);
          setSaving('error');
          lastSaveOk.current = false;
          return;
        }
        const next = { ...t, ...(res.designId ? { designId: res.designId } : {}), ...(t.designId ? {} : { name: res.name ?? t.name, create: undefined }), version: res.version ?? t.version };
        targetRef.current = next;
        setTarget(next);
        if (!t.designId && res.designId) send({ t: 'retarget', designId: res.designId });
        setSaving('saved');
        lastSaveOk.current = true;
      } catch (e) {
        setSaving('error');
        lastSaveOk.current = false;
        const why = e instanceof Error ? e.message : String(e);
        if (mounted.current) setError(why);
        else flashRef.current(`Your last edits could not be saved: ${why}`);
      }
    });
  }, [send]);
  const save = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      queueSave();
    }, 300);
  }, [queueSave]);
  /** Save and leaving Edit Mode: once saved, the hand edits since the design's last version become a version. */
  const keepAsVersion = () => {
    void saveChain.current.then(() => {
      const t = targetRef.current;
      if (lastSaveOk.current && t?.designId) return mutate(t.bucket, { action: 'saveVersion', id: t.designId }).catch(() => undefined);
    });
  };
  const flushSave = () => {
    if (saveTimer.current === undefined) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    queueSave();
  };
  /**
   * The theme's script from Edit Mode's AI (written, changed, or null: removed). It is saved after the edits of the same
   * answer, in the same chain, so its version holds both; with no theme here yet, one is made for it. Nothing runs
   * until the approval dialog is answered. Returns why it was not saved, or ''.
   */
  const saveScript = (script: ScriptSaid): Promise<string> => {
    flushSave();
    const done = saveChain.current.then(async (): Promise<string> => {
      const t = targetRef.current;
      if (!t) return 'The script was not saved: Edit Mode is not open on a theme.';
      if (!lastSaveOk.current) return 'The script was not saved, because your latest edits could not be saved.';
      try {
        const res = await mutate(t.bucket, { action: 'setScript', ...(t.designId ? { id: t.designId } : { create: t.create }), script });
        if (!t.designId && res.designId) {
          const next = { ...t, designId: res.designId, name: res.name ?? t.name, create: undefined, version: res.version ?? t.version };
          targetRef.current = next;
          setTarget(next);
          send({ t: 'retarget', designId: res.designId });
        }
        return '';
      } catch (e) {
        return `The script could not be saved: ${e instanceof Error ? e.message : String(e)}`;
      }
    });
    saveChain.current = done.then(() => undefined);
    return done;
  };

  /** One change from anywhere: history, the page, storage. */
  // the undo steps are read here and changed at once (so a step made a moment ago is seen), never inside a state
  // updater, which React may run twice (the page would get a step twice, and the step be pushed twice)
  const pastRef = useRef(past);
  const futureRef = useRef(future);
  pastRef.current = past;
  futureRef.current = future;
  const setSteps = useCallback((nextPast: Entry[], nextFuture: Entry[]) => {
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    setPast(nextPast);
    setFuture(nextFuture);
  }, []);
  const apply = useCallback(
    (next: VisualEdit[], label: string, fromPage = false) => {
      if (switchingRef.current || movingRef.current) {
        // the page already shows the change: it is shown as the kept list again, so it is not lost silently
        flashRef.current(switchingRef.current ? 'One moment: opening the other theme…' : 'One moment: changing the version…');
        send({ t: 'setEdits', edits: editsRef.current });
        return;
      }
      // nothing changed (a slider clicked, a value typed again): no undo step, no save; a preview goes
      if (sameEdits(next, editsRef.current)) {
        if (!fromPage) send({ t: 'setEdits', edits: editsRef.current });
        return;
      }
      const before = editsRef.current;
      editsRef.current = next;
      setEdits(next);
      setConflictMine(null);
      const p = pastRef.current;
      const last = p[p.length - 1];
      const now = Date.now();
      // a run of nudges is one step
      const nudging = last && last.label === label && label.startsWith('Nudge') && now - last.at < 1200;
      setSteps(nudging ? [...p.slice(0, -1), { ...last, after: next, at: now }] : [...p.slice(-99), { before, after: next, label, at: now }], []);
      if (!fromPage) send({ t: 'setEdits', edits: next });
      save();
    },
    [save, send, setSteps],
  );
  const stepTo = useCallback(
    (to: VisualEdit[], nextPast: Entry[], nextFuture: Entry[]) => {
      if (switchingRef.current || movingRef.current) return; // the steps are about to be replaced
      setSteps(nextPast, nextFuture);
      editsRef.current = to;
      setEdits(to);
      send({ t: 'setEdits', edits: to });
      save();
    },
    [save, send, setSteps],
  );
  // the pictures this session's edits used: undo and redo may bring them back after a design stopped using them, so
  // the clean-up of stored pictures keeps them while this is open (renewed; they count a while longer after it closes)
  const [artHolder] = useState(() => crypto.randomUUID());
  const heldArt = useRef(new Set<string>());
  const seenEdits = useRef(new WeakSet<VisualEdit>());
  useEffect(() => {
    let grew = false;
    for (const e of edits) {
      if (seenEdits.current.has(e)) continue;
      seenEdits.current.add(e);
      for (const t of tokensIn(JSON.stringify(e)))
        if (!heldArt.current.has(t)) {
          heldArt.current.add(t);
          grew = true;
        }
    }
    if (grew) void holdArt(artHolder, [...heldArt.current]);
  }, [edits, artHolder]);
  useEffect(() => {
    const renew = window.setInterval(() => heldArt.current.size && void holdArt(artHolder, [...heldArt.current]), 4 * 60_000);
    return () => window.clearInterval(renew);
  }, [artHolder]);
  const undo = useCallback(() => {
    const p = pastRef.current;
    const e = p[p.length - 1];
    if (e) stepTo(e.before, p.slice(0, -1), [...futureRef.current, e]);
  }, [stepTo]);
  const redo = useCallback(() => {
    const f = futureRef.current;
    const e = f[f.length - 1];
    if (e) stepTo(e.after, [...pastRef.current, e], f.slice(0, -1));
  }, [stepTo]);

  // ---- versions (docs/spec-version-history.md): when this session has no steps left, undo and redo go on through the
  // design's versions, exactly like the chat's buttons
  // worked out once per chat and edits, not on every render (each goes through all the edits)
  const versions = useMemo(() => (chat ? revisionsOf(chat) : []), [chat]);
  const at = useMemo(() => (chat ? activeIndex(chat) : -1), [chat]);
  /** Hand edits since the applied version (undo saves them as a version first, and takes them back). */
  const handPending = useMemo(() => !!chat && editsSinceVersion(chat, edits), [chat, edits]);
  const versionBack = !!chat && !!target?.designId && (at > 0 || handPending);
  const versionForward = !!chat && !!target?.designId && !handPending && at >= 0 && at < versions.length - 1;
  const whatVersion = (m: (typeof versions)[number]) => (m.kind === 'edits' ? 'hand edits' : m.kind === 'restore' ? 'a version brought back' : `Web Whimsy’s change: “${requestOf(chat!, m).slice(0, 60)}”`);
  const undoTitle = past.length ? `Undo: ${past[past.length - 1].label}` : !versionBack ? 'Nothing to undo' : handPending ? `Undo your hand edits (back to ${versionName(chat!, at)})` : `Undo ${whatVersion(versions[at])} (v${versionNumber(chat!, at)})`;
  const redoTitle = future.length ? `Redo: ${future[future.length - 1].label}` : versionForward ? `Redo ${whatVersion(versions[at + 1])} (v${versionNumber(chat!, at + 1)})` : 'Nothing to redo';
  /** What undo and redo can do now, for callers that outlive a render (the page's Ctrl+Z, kept since the start). */
  const steps = useRef({ past: 0, future: 0, back: false, forward: false });
  steps.current = { past: past.length, future: future.length, back: versionBack, forward: versionForward };
  /** Moves through the design's versions (one step, or back to one of them). Returns whether it moved. */
  const goToVersion = useCallback(
    async (to: { dir: -1 | 1 } | { messageId: string }): Promise<boolean> => {
      const t = targetRef.current;
      const c = chatRef.current;
      if (!t?.designId || ('messageId' in to && !c)) return false;
      if (movingRef.current || switchingRef.current) return false; // one move at a time
      // the latest hand edits are saved first, so the background saves them as a version before moving away. Changes
      // wait meanwhile (one made now would be replaced by the version, or its save land on the wrong list), and the
      // move is one step of the save chain, so no save of the old list can land after it
      movingRef.current = true;
      flushSave();
      const move = saveChain.current.then(async (): Promise<boolean> => {
        const now = targetRef.current;
        if (!now?.designId || now.designId !== t.designId) return false;
        if (!lastSaveOk.current) {
          // never move away from changes that are not saved: they and their undo steps stay for another try
          setError('Your latest changes could not be saved, so the version was not changed. Try Save again first.');
          return false;
        }
        try {
          const r = await mutate(now.bucket, 'dir' in to ? { action: 'stepRevision', designId: now.designId, dir: to.dir } : { action: 'restore', conversationId: c!.id, messageId: to.messageId });
          if (!r.edits) return false;
          const next = validateEdits(r.edits);
          editsRef.current = next;
          setEdits(next);
          setSteps([], []);
          targetRef.current = { ...now, version: r.editsVersion ?? now.version };
          setTarget(targetRef.current);
          send({ t: 'setEdits', edits: next });
          return true;
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          return false;
        }
      });
      saveChain.current = move.then(() => undefined);
      try {
        return await move;
      } finally {
        movingRef.current = false;
      }
    },
    [send], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const stepVersion = useCallback((dir: -1 | 1) => goToVersion({ dir }), [goToVersion]);
  const undoAny = useCallback(() => {
    if (steps.current.past) undo();
    else if (steps.current.back) void stepVersion(-1);
  }, [undo, stepVersion]);
  const redoAny = useCallback(() => {
    if (steps.current.future) redo();
    else if (steps.current.forward) void stepVersion(1);
  }, [redo, stepVersion]);

  // ---- tree
  const fetchChildren = useCallback(
    (id: string, want: { start?: number; end?: number; reveal?: string } = {}) => send({ t: 'children', id, ...rangesRef.current[id], ...want }),
    [send],
  );
  const loadMore = useCallback(
    (id: string, dir: 'earlier' | 'later') => {
      const r = rangesRef.current[id];
      if (!r) return;
      fetchChildren(id, dir === 'later' ? { start: r.start, end: r.end + TREE_BATCH } : { start: Math.max(0, r.start - TREE_BATCH), end: r.end });
    },
    [fetchChildren],
  );
  // the open rows, read here and changed once (asking the page is not done inside a state updater)
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const setOpenRows = useCallback(
    (next: Set<string>) => {
      expandedRef.current = next;
      setExpanded(next);
      send({ t: 'expanded', ids: [...next] });
    },
    [send],
  );
  const expandPath = useCallback(
    (ids: string[]) => {
      const next = new Set(expandedRef.current);
      // each level is asked to include the next element on the path, even far down a long list
      ['root', ...ids.slice(0, -1)].forEach((id, i) => {
        next.add(id);
        fetchChildren(id, { reveal: ids[i] });
      });
      setOpenRows(next);
    },
    [fetchChildren, setOpenRows],
  );
  const toggle = (id: string) => {
    const next = new Set(expandedRef.current);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      fetchChildren(id);
    }
    setOpenRows(next);
  };

  // ---- connect to the page
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const picked = await pickTarget(host, path, fileRef.current);
      if (cancelled) return;
      targetRef.current = picked.target;
      setTarget(picked.target);
      editsRef.current = picked.edits;
      setEdits(picked.edits);
      markStart(picked.target.designId ?? null, picked.edits);
      // a step still waiting was for the page before
      dropPreview();
      previewIds.current.clear();
      let port: chrome.runtime.Port;
      try {
        port = chrome.tabs.connect(tabId, { name: 'ww-editor' });
      } catch {
        onExitRef.current('Reload this tab so Web Whimsy can edit it.');
        return;
      }
      portRef.current = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        portRef.current = null;
        if (!closing.current) onExitRef.current(readyRef.current ? 'Edit Mode ended because the page changed or reloaded.' : 'Reload this tab so Web Whimsy can edit it.');
      });
      port.onMessage.addListener((m: FromPage) => {
        switch (m.t) {
          case 'ready':
            readyRef.current = true;
            setReady(true);
            port.postMessage({ t: 'moveMode', mode: readMoveMode() } satisfies ToPage);
            port.postMessage({ t: 'picking', on: pickingRef.current } satisfies ToPage);
            rootOpenedRef.current = false; // a page (re)loaded: its rows are new, open the page's row again
            fetchChildren('root');
            return;
          case 'children':
            if (m.view !== viewRef.current) return; // an answer from before the view was switched
            rangesRef.current[m.id] = { start: m.start, end: m.end };
            setTree((t) => ({ ...t, [m.id]: { nodes: m.nodes, start: m.start, end: m.end, total: m.total } }));
            // the first time only: opening it asks for the top level again, and each answer opened it again (an endless
            // back and forth with the page, the panel redrawing all the time)
            if (m.id === 'root' && m.nodes[0] && !rootOpenedRef.current) {
              rootOpenedRef.current = true;
              expandPath([m.nodes[0].id, '_']);
            }
            return;
          case 'selected':
            showNotice(null); // about the last one picked
            revealRef.current = { id: m.info.id, until: Date.now() + 4000 };
            setInfo(m.info);
            setHoverOnly(false);
            setSelectedId(m.info.id);
            expandPath(m.path);
            return;
          case 'info':
            setInfo(m.info);
            return;
          case 'cleared':
            setHoverOnly(false);
            setInfo(null);
            setSelectedId(null);
            return;
          case 'moveArm':
            setMoveOn(m.on);
            return;
          case 'outline':
            outlineWaitRef.current?.({ text: m.text, refs: m.refs, bases: m.bases, look: m.look, lang: m.lang });
            outlineWaitRef.current = null;
            return;
          case 'aiContext':
            aiWaitRef.current?.({ text: m.text, refs: m.refs });
            aiWaitRef.current = null;
            return;
          case 'lookup':
            lookWaits.current.get(m.req)?.({ text: m.text, refs: m.refs, shot: m.shot });
            lookWaits.current.delete(m.req);
            return;
          case 'hoverOnly':
            setHoverOnly(m.on);
            return;
          case 'gone':
            setHoverOnly(false);
            setInfo(null);
            setSelectedId(null);
            flash('That element is no longer on the page');
            return;
          case 'treeChanged':
            for (const id of m.ids) fetchChildren(id);
            return;
          case 'commit':
            apply(m.edits, m.label, true);
            return;
          case 'undo':
            undoAny();
            return;
          case 'redo':
            redoAny();
            return;
          case 'notice':
            showNotice({ text: m.text, select: m.select });
            return;
          case 'moveProblem':
            setMoveProblem({ text: m.text, ...(m.out ? { out: true } : {}) });
            return;
          case 'picking':
            setPicking(m.on, false);
            return;
          case 'openOptions':
            if (optionsRef.current) scrollBelowBar(optionsRef.current, 'smooth');
            return;
        }
      });
      port.postMessage({ t: 'start', designId: picked.target.designId ?? 'new', edits: picked.edits, view: viewRef.current } satisfies ToPage);
    })();
    return () => {
      cancelled = true;
      closing.current = true;
      dropPreview();
      flushSave();
      // leaving Edit Mode: the hand edits since the last version become one (not when it only moves to another tab or page)
      if (exitingRef.current()) keepAsVersion();
      try {
        portRef.current?.postMessage({ t: 'stop' } satisfies ToPage);
        portRef.current?.disconnect();
      } catch {
        /* gone */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId]);

  // The selected row is brought into view once it exists: the tree may still be loading the levels above it, so this
  // waits for them (each one re-renders) and gives up after a few seconds. Only the tree box scrolls, never the panel,
  // and a row that is already fully visible (e.g. just clicked in the tree) does not move.
  const revealRef = useRef<{ id: string; until: number } | null>(null);
  useEffect(() => {
    const want = revealRef.current;
    const box = treeRef.current;
    if (!want || !box) return;
    if (Date.now() > want.until || want.id !== selectedId) {
      revealRef.current = null;
      return;
    }
    const row = box.querySelector<HTMLElement>(`[data-node="${CSS.escape(want.id)}"]`);
    if (!row) return;
    revealRef.current = null;
    const b = box.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < b.top + 4 || r.bottom > b.bottom - 4) box.scrollTop += r.top - b.top - (box.clientHeight - r.height) / 2;
    // deep rows are indented: keep the start of the row (arrow, icon, name) in view
    const start = (row.querySelector(".ed-twisty, .ed-twisty-space") ?? row).getBoundingClientRect().left;
    if (start < b.left + 4 || start > b.left + box.clientWidth * 0.6) box.scrollLeft += start - b.left - 16;
  }, [selectedId, tree, expanded]);

  // Ctrl+Z / Ctrl+Shift+Z in the panel too (not while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoAny();
        else undoAny();
      } else if (e.key === 'Escape' && info) send({ t: 'clear' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoAny, redoAny, info, send]);

  // ---- changes to the selected element
  const alsoSelected = useMemo(() => new Set(info?.multi?.ids ?? []), [info]);
  const base = useMemo(() => (info ? { editId: info.editId, target: info.target, label: info.label, origin: info.origin } : null), [info]);
  /** What a change is written to: every selected element (or the one group edit of Select similar), else the one. */
  const targets = useMemo(() => (info?.multi ? info.multi.bases : base ? [base] : []), [info, base]);
  const applyAll = (patch: Record<string, string | null>, opts: ChangeOpts = {}, preview = false) => {
    let next = editsRef.current;
    for (const b of targets) next = upsertEdit(next, b, patch, info?.multi ? { slot: opts.slot } : opts).edits;
    // "All like this": what the group's change replaces is settled, so it reaches exactly the elements it includes
    const scope = info?.multi?.group ? info.multi.scope : undefined;
    if (scope) next = settleGroupChange(next, editsRef.current.find((e) => e.id === targets[0]?.editId), patch, opts.slot, scope, { preview });
    return next;
  };
  const change: Change = (patch, label, opts = {}) => {
    if (!targets.length) return;
    // a change to the normal look reaches its hover look too (it is set above the site's rules): a hover effect the
    // site or a design gave that property is kept, worked out for the new value
    const keep = Object.keys(opts).length === 0 ? keepHover(patch, info?.looks, info?.editSlots.hover) : {};
    if (Object.keys(keep).length) return changeSets([{ patch }, { patch: keep, slot: 'hover' }], label);
    apply(applyAll(patch, opts), info?.multi ? `${label} (${info.multi.count})` : label);
  };
  const preview: Preview = (patch, slot) => {
    if (!targets.length) return;
    sendPreview(applyAll(patch, { slot }, true));
  };
  /** A change to a part (the icon, the hover overlay): its own edit, possibly in several style sets at once. */
  const partEdits = (part: PartInfo, sets: PartPatch[]) => {
    let next = editsRef.current;
    let b: EditBase = part.base;
    for (const s of sets) {
      if (s.drop?.length) next = next.filter((e) => !s.drop!.includes(e.id));
      const r = upsertEdit(next, b, s.patch, { slot: s.slot });
      next = r.edits;
      b = { ...b, editId: r.editId };
    }
    return next;
  };
  const changePart: ChangePart = (part, sets, label) => apply(partEdits(part, sets), label);
  /** Several style sets of the selection's own edit(s) as one change (a picture over an SVG, its shapes hidden). */
  const changeSets: ChangeSets = (sets, label) => {
    if (!targets.length) return;
    const before = editsRef.current;
    let next = before;
    for (const t of targets) {
      let b: EditBase = t;
      for (const s of sets) {
        const own = s.rules ? (next.find((e) => e.id === b.editId)?.rules ?? []) : [];
        const r = upsertEdit(next, b, s.patch, { slot: s.slot, ...(s.rules ? { rules: s.rules(own) } : {}) });
        next = r.edits;
        b = { ...b, editId: r.editId };
      }
    }
    const scope = info?.multi?.group ? info.multi.scope : undefined;
    if (scope) for (const s of sets) next = settleGroupChange(next, before.find((e) => e.id === targets[0]?.editId), s.patch, s.slot, scope);
    apply(next, info?.multi ? `${label} (${info.multi.count})` : label);
  };

  /** The Claude box: the page's main parts (from the page), each ref's tree id, and what a change to it keeps. */
  const outlineWaitRef = useRef<((o: PageOutline | null) => void) | null>(null);
  const getOutline = (): Promise<PageOutline | null> =>
    new Promise((resolve) => {
      outlineWaitRef.current?.(null); // an earlier question nobody answered
      outlineWaitRef.current = resolve;
      send({ t: 'outline' });
      window.setTimeout(() => {
        if (outlineWaitRef.current === resolve) {
          outlineWaitRef.current = null;
          resolve(null); // the page did not answer: Claude places it without the outline (free)
        }
      }, 3000);
    });

  /** The Claude box: what Claude asks to see (the page answers each by its number), screenshots, holding the selection. */
  const lookWaits = useRef(new Map<number, (r: Awaited<ReturnType<PageLook['lookup']>>) => void>());
  const lookNo = useRef(0);
  const pageLook: PageLook = {
    lookup: (name, input) =>
      new Promise((resolve) => {
        const req = ++lookNo.current;
        lookWaits.current.set(req, resolve);
        send({ t: 'lookup', req, name, input });
        window.setTimeout(() => {
          if (!lookWaits.current.has(req)) return;
          lookWaits.current.delete(req);
          resolve({ text: 'The page did not answer in time.' });
        }, 8000);
      }),
    shoot: async (input) => {
      const r = await pageLook.lookup('screenshot', input);
      if (!r.shot) return { text: r.text };
      try {
        const cap = await ask<CaptureResponse>({ type: 'ww:capture', tabId, crop: r.shot });
        return cap?.ok ? { text: r.text, image: cap.data } : { text: `${r.text} (it could not be taken: ${cap?.error ?? 'no answer'})` };
      } finally {
        send({ t: 'shotDone' });
      }
    },
    snip: async () => {
      // the page freezes (the editor's marks hidden), you drag out an area and may draw on it: the finished picture
      let r: SnipResult | null;
      try {
        r = await chrome.tabs.sendMessage(tabId, { type: 'ww:snip' });
      } catch {
        return { text: 'Could not reach this page. Reload the tab and try again.' };
      }
      if (!r) return null;
      return 'error' in r ? { text: r.error } : { text: '', image: r.image };
    },
    hold: (on) => send({ t: 'hold', on }),
    cancelSnip: () => void chrome.tabs.sendMessage(tabId, { type: 'ww:snipCancel' }).catch(() => undefined),
  };

  /** The Claude box: more of the page around the selection (from the page), and what each ref in it changes. */
  const aiWaitRef = useRef<((c: AiContext) => void) | null>(null);
  const askContext = (want: AiContextKind[], ids: string[] = []): Promise<AiContext> =>
    new Promise((resolve) => {
      aiWaitRef.current?.({ text: '', refs: {} }); // an earlier question nobody answered
      aiWaitRef.current = resolve;
      send({ t: 'aiContext', want, ...(ids.length ? { ids } : {}) });
      window.setTimeout(() => {
        if (aiWaitRef.current === resolve) {
          aiWaitRef.current = null;
          resolve({ text: '', refs: {} });
        }
      }, 4000);
    });
  /**
   * The Claude box's answer for the selection as edits (docs/spec-claude-box.md): its style changes, and the
   * selection's picture, words, move and behaviour. Nothing is applied here: returns the edits, and what could not be
   * done (and why). It works on the selection this render saw: the one the request was about.
   */
  const aiEdits = (plan: ClaudePlan, refs: Record<string, EditBase>, tokens: Record<string, string>): { next: VisualEdit[]; refused: string[] } => {
    let next = editsRef.current;
    const bases: Record<string, EditBase> = { ...refs };
    // each selected element's own edit as it is now (an earlier answer of the same request may have made it)
    const same = (x: EditTarget, y: EditTarget) => JSON.stringify(x) === JSON.stringify(y);
    let selBases: EditBase[] = targets.map((b) => ({ ...b, editId: b.editId && next.some((e) => e.id === b.editId) ? b.editId : next.find((e) => !e.insert && same(e.target, b.target))?.id }));
    for (const c of plan.changes) {
      const slot = c.state === 'normal' ? undefined : (c.state as Slot);
      if (c.target === 'selection') {
        let patch: Record<string, string | null> = c.css;
        // its normal look comes as the complete set: what it leaves out of its manual declarations goes (not for a
        // style: Claude is asked only for what to change there)
        if (!slot && !info?.multi && info) {
          patch = {};
          for (const k of Object.keys(info.editCss)) if (!(k in c.css)) patch[k] = null;
          Object.assign(patch, c.css);
        }
        const before = next;
        selBases = selBases.map((b) => {
          const u = upsertEdit(next, b, patch, slot ? { slot } : {});
          next = u.edits;
          return { ...b, editId: u.editId };
        });
        // "All like this": the same rule as a change made by hand (the latest change wins for what it includes)
        const scope = info?.multi?.group ? info.multi.scope : undefined;
        if (scope) next = settleGroupChange(next, before.find((e) => e.id === targets[0]?.editId), patch, slot, scope);
      } else {
        const b = bases[c.target];
        if (!b) continue;
        const u = upsertEdit(next, b, c.css, slot ? { slot } : {});
        next = u.edits;
        bases[c.target] = { ...b, editId: u.editId };
      }
    }
    const refused: string[] = [];
    const s = plan.selection;
    // rules and animations, for the selection or any other target (the page, all like it, a ref)
    if (plan.rules || plan.keyframes) {
      const r = withRules(next, plan, tokens, selBases, bases, !!info?.pseudo, refused);
      next = r.next;
      selBases = r.selBases;
    }
    if (!info) return { next, refused };
    /** A change to every selected element's own edit. */
    const onSelection = (patch: Record<string, string | null>, opts: Parameters<typeof upsertEdit>[3] = {}) => {
      selBases = selBases.map((b) => {
        const u = upsertEdit(next, b, patch, opts);
        next = u.edits;
        return { ...b, editId: u.editId };
      });
    };
    if (s.behavior) {
      // its parts of the page: refs (or the selection) become targets; then everything is checked
      const part = (v: unknown) => (v === 'top' ? 'top' : v === 'selection' ? info.target : typeof v === 'string' ? refs[v]?.target ?? null : null);
      const raw = { ...s.behavior, ...(typeof s.behavior.to === 'string' ? { to: part(s.behavior.to) } : {}), ...('target' in s.behavior ? { target: part(s.behavior.target) } : {}) };
      const b = cleanBehavior(raw, !!info.added, (t) => (t && typeof t === 'object' ? (t as EditBase['target']) : null));
      if (info.multi) refused.push('A behaviour goes on one element: select just one.');
      else if (['link', 'button', 'field'].includes(info.kind) && !info.added) refused.push('It already does something when clicked, so a second action was not added.');
      else if (!b) refused.push('What it should do could not be set up.');
      else onSelection({}, { behavior: b });
    }
    if (s.text !== undefined) {
      if (info.caps.text && !info.multi) onSelection({}, { text: s.text });
      else refused.push('Its words cannot be rewritten here.');
    }
    if (s.move) {
      const to = refs[s.move.to]?.target;
      const added = info.added && info.editId ? next.find((e) => e.id === info.editId && e.insert) : undefined;
      if (info.multi || info.pseudo || !to) refused.push('Only one element at a time can be moved in the layout.');
      else if (added) next = moveAdded(next, added, to, s.move.position, refused);
      else onSelection({}, { move: { to, position: s.move.position } });
    }
    // last: it builds on the edits the changes above made
    const token = s.picture ? tokens[s.picture.id] : undefined;
    if (s.picture && token) next = withPicture(next, { ...s.picture, token }, selBases, refused);
    return { next, refused };
  };
  /**
   * A picture Claude made, on the selection: its background, a decoration it draws (in a ::before/::after it does not
   * use; the CSS is built here), or the picture an image (or SVG graphic) shows.
   */
  const withPicture = (list: VisualEdit[], p: NonNullable<SelectionPlan['picture']> & { token: string }, bases: EditBase[], refused: string[]): VisualEdit[] => {
    if (!info) return list;
    let next = list;
    /** Changes for each selected element: its own edit (its id learned as it goes, so it stays one) or another (a decoration). */
    const each = (patch: (b: EditBase) => [EditBase, Record<string, string | null>, Slot?][]) => {
      for (const b of bases) {
        let own = b;
        for (const [base, css, slot] of patch(b)) {
          const u = upsertEdit(next, base === b ? own : base, css, slot ? { slot } : {});
          next = u.edits;
          if (base === b) own = { ...own, editId: u.editId };
        }
      }
    };
    const asBackground = () => each((b) => [[b, { 'background-image': `url("${p.token}")`, 'background-size': 'cover', 'background-position': 'center', 'background-repeat': 'no-repeat' }]]);
    if (p.as === 'image') {
      if (info.caps.image) each((b) => [[b, { content: `url("${p.token}")`, 'object-fit': val('object-fit') === 'fill' ? 'cover' : val('object-fit') }]]);
      else if (info.tag === 'svg' && !info.parts.icon) each((b) => svgPicture(p.token).map((s) => [b, s.patch, s.slot] as [EditBase, Record<string, string | null>, Slot?]));
      else {
        asBackground();
        refused.push('It is not a picture, so the picture became its background.');
      }
      return next;
    }
    if (p.as === 'background') {
      asBackground();
      return next;
    }
    const pseudo = decorationPseudo(p.spot, info.freeDecorations ?? []);
    if (!pseudo) {
      refused.push('It already draws its own decorations there, so the picture could not be added as one. Ask for it as its background instead.');
      return next;
    }
    const { pseudo: css, element } = decorationCss(p.spot, p.size, p.token, val('position') === 'static');
    each((b) => {
      const target = { ...b.target, pseudo };
      const own = next.find((e) => JSON.stringify(e.target) === JSON.stringify(target));
      const sets: [EditBase, Record<string, string | null>, Slot?][] = [[{ editId: own?.id, target, label: 'Decoration', origin: b.origin }, css]];
      if (Object.keys(element).length) sets.push([b, element]);
      return sets;
    });
    return next;
  };
  /**
   * Applies a Claude box answer as one undo step: the selection's edits (above), new elements, and changes to and
   * removals of what it added. New elements go through the page (it places them), carrying the other edits along.
   * Returns what could not be done (and why), what was added, and what was changed (in words, and by tree id).
   */
  const applyClaude = (plan: ClaudePlan, ctx: { refs: Record<string, EditBase>; places: Record<string, string>; names: Record<string, string>; tokens: Record<string, string>; label: string }): ClaudeDone => {
    const { next, refused } = aiEdits(plan, ctx.refs, ctx.tokens);
    // the selection left the page while Web Whimsy worked (the page said it is gone): what was for it is said, not
    // dropped silently
    const forSelection = plan.changes.some((c) => c.target === 'selection') || [...(plan.rules ?? []), ...(plan.keyframes ?? [])].some((r) => r.target === 'selection') || Object.values(plan.selection).some((v) => v !== undefined && v !== false);
    if (!targets.length && forSelection) refused.push('The selected element is no longer on the page, so the changes to it were not made.');
    const { items, skipped } = planItems(plan, { selectedId: canPlaceNext(info) ? info!.id : null, refs: ctx.places, tokens: ctx.tokens, newId: newEditId });
    if (skipped) refused.push(skipped === 1 ? 'One element could not be added.' : `${skipped} elements could not be added.`);
    const follow = planUpdates(plan, ctx.names, ctx.tokens);
    const isAdded = (id: string | undefined): id is string => !!id && next.some((e) => e.id === id && !!e.insert);
    const remove = [...follow.remove];
    for (const r of plan.removeRefs) {
      const id = ctx.refs[r]?.editId;
      if (isAdded(id)) remove.push(id);
      else refused.push(`${ctx.refs[r]?.label ?? r} is part of the website, so it cannot be removed. Ask to hide it instead.`);
    }
    if (plan.selection.remove && info) {
      // only what was added with Web Whimsy goes; a site's element can be hidden instead
      const ids = targets.map((b) => b.editId).filter(isAdded);
      if (ids.length) remove.push(...ids);
      else refused.push('It is part of the website, so it cannot be removed. Ask to hide it instead.');
    }
    if (items.length || follow.changes.length || remove.length) send({ t: 'add', items, changes: follow.changes, remove, ...(next !== editsRef.current ? { base: next } : {}), label: ctx.label });
    else if (next !== editsRef.current) apply(next, ctx.label);
    return { refused, added: items.map((i) => i.id), ...changedBy(plan, ctx) };
  };
  const previewPart: PreviewPart = (part, sets) => sendPreview(partEdits(part, sets));
  const val = (prop: string) => info?.editCss[prop] ?? info?.computed[prop] ?? '';
  /** Which option cards are open (remembered for this browser): Appearance by default, the others closed. */
  const [cards, setCards] = useState<Record<string, boolean>>(readCards);
  const toggleCard = (id: string) =>
    setCards((c) => {
      const next = { ...c, [id]: !(c[id] ?? OPEN_FIRST.has(id)) };
      try {
        localStorage.setItem(CARDS_KEY, JSON.stringify(next));
      } catch {
        /* not remembered */
      }
      return next;
    });
  const cardOpen = (id: string) => cards[id] ?? OPEN_FIRST.has(id);
  /**
   * The path shown in the pinned bar: what the selection sits in, the selection, and (after going up with Select
   * parent or a second click) the elements it came from, so one click goes back down.
   */
  const [trail, setTrail] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    if (!info || info.multi) return;
    const path = [...(info.crumbs ?? []), { id: info.id, label: info.label }];
    setTrail((old) => {
      const i = old.findIndex((c) => c.id === info.id);
      return i >= 0 ? [...path, ...old.slice(i + 1)] : path;
    });
  }, [info?.id, info?.label, info?.crumbs, info?.multi]);
  /** Select child: back down to where Select parent came from, else the first thing inside it (its list is fetched). */
  const below = info && !info.multi ? trail[trail.findIndex((c) => c.id === info.id) + 1] : undefined;
  const firstInside = info ? tree[info.id]?.nodes.find((n) => n.kind !== 'decoration') : undefined;
  const child = below ?? (firstInside ? { id: firstInside.id, label: firstInside.label } : undefined);
  useEffect(() => {
    if (info && !info.multi && !info.pseudo && !below && !tree[info.id]) fetchChildren(info.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id, below]);
  /** Normal, or the hover / focus look being edited (shown on the page while its tab is open). */
  const [look, setLook] = useState<EditState>('normal');
  /**
   * The Hover and Focus boxes by the selection's name: while ticked, the page shows that look (the site's own effects,
   * faked, and the ones made here) for as long as it is selected. They go with the Appearance tabs: picking a tab
   * ticks its box, ticking a box opens its tab. A new selection starts on Normal with both off; one that only shows on
   * hover opens on Hover with Hover ticked (so it stays on the page).
   */
  const [shown, setShown] = useState({ hover: false, focus: false });
  /** The Hover overlay group shows the hover look while the pointer is over it. */
  const [peek, setPeek] = useState(false);
  // the same selection keeps its look when the page rebuilds the element (a hover card made again)
  const selKey = info ? `${info.target.selectors.join('|')}${info.pseudo ?? ''}` || info.id : null;
  /** The selection before was something that appears on hover; "Select what's underneath" asked for Normal next. */
  const wasHoverOnly = useRef(false);
  const toNormal = useRef(false);
  /** It only appears while something is pointed at (or sits in such a thing): one look, kept shown on the page. */
  const hoverOnlyEl = !!info?.appearsOnHover || !!info?.showsOnHover || hoverOnly;
  useEffect(() => {
    if (hoverOnlyEl) {
      setLook('normal');
      setShown({ hover: true, focus: false });
    } else {
      // Hover (or Focus) mode stays on from one selection to the next, when the new one has that look. Coming from
      // something that appears on hover, the next one opens in Hover too (hover effects are being worked on); only
      // "Select what's underneath" goes back to Normal
      const want: EditState = wasHoverOnly.current && !toNormal.current ? 'hover' : look;
      const keep = want !== 'normal' && !!info?.states.includes(want);
      setLook(keep ? want : 'normal');
      setShown({ hover: keep && want === 'hover', focus: keep && want === 'focus' });
    }
    wasHoverOnly.current = hoverOnlyEl;
    toNormal.current = false;
    setPeek(false);
    closePops(); // a picker or gradient popup was for the selection before
    setMoveProblem(null);
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // it turned out to appear only on hover (it just went away, or the page says so): its one look, kept shown
  useEffect(() => {
    if (!hoverOnlyEl) return;
    wasHoverOnly.current = true; // the next selection opens in Hover
    setShown({ hover: true, focus: false });
    setLook('normal');
  }, [hoverOnlyEl]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (info) send({ t: 'looks', hover: shown.hover || peek, focus: shown.focus });
    // again when more are selected with it (all like this, ctrl-click): they show the look too
  }, [shown.hover, shown.focus, peek, info?.id, info?.multi?.count]); // eslint-disable-line react-hooks/exhaustive-deps
  const showLook = (s: EditState) => setPeek(s === 'hover');
  const pickLookRef = useRef<(s: EditState) => void>(() => {});
  const pickLook = (s: EditState) => {
    setLook(s);
    setPeek(false);
    // the tabs and the Show boxes go together: the page shows the look being edited. Normal shows neither, except for
    // something that only exists while pointed at (a tooltip): it stays shown, or it would vanish
    if (s === 'hover' || s === 'focus') setShown({ hover: s === 'hover', focus: s === 'focus' });
    else setShown({ hover: hoverOnlyEl, focus: false });
  };
  pickLookRef.current = pickLook;
  const tickLook = (s: 'hover' | 'focus', on: boolean) => {
    // the box and its tab go together: ticking one unticks the other; unticking goes back to Normal
    setShown(on ? { hover: s === 'hover', focus: s === 'focus' } : (v) => ({ ...v, [s]: false }));
    setPeek(false);
    setLook(on ? s : 'normal');
  };
  /** Hover (or Focus) is on: only the Select and Appearance cards show, the look being edited is what they change. */
  const lookMode = !!info && !hoverOnlyEl && look !== 'normal';

  /**
   * A drawing was changed (the AI's picture tool): the new one takes the old one's place wherever this page's edits
   * show it, as one undo step. False: the edits do not show it (the design's own stylesheet does).
   */
  const swapPicture = (from: string, to: string): boolean => {
    if (!/^ww-asset-art:[0-9a-f]{12}$/.test(from) || !/^ww-asset-art:[0-9a-f]{12}$/.test(to)) return false;
    // with something selected: only where the selection shows it (the same picture elsewhere on the page stays as it
    // is); with nothing selected, the request was about the picture itself: everywhere
    const ids = new Set(targets.map((b) => b.editId).filter(Boolean));
    if (info && !info.multi) for (const p of [info.parts.icon, info.parts.overlay, ...(info.parts.overlays ?? [])]) if (p?.base.editId) ids.add(p.base.editId);
    const swapIn = (e: VisualEdit): VisualEdit => (JSON.stringify(e).includes(from) ? (JSON.parse(JSON.stringify(e).split(from).join(to)) as VisualEdit) : e);
    // (its own edits, its decorations (::before, ::after on the same element) and what was added next to it)
    const first = (t: EditTarget): string => t.selectors[0] ?? '';
    const mine = new Set(targets.map((b) => first(b.target)).filter(Boolean));
    const ofSelection = (e: VisualEdit): boolean => ids.has(e.id) || mine.has(first(e.target));
    const next = editsRef.current.map((e) => (!info || ofSelection(e) ? swapIn(e) : e));
    if (JSON.stringify(next) === JSON.stringify(editsRef.current)) return false;
    apply(next, 'Web Whimsy: picture changed');
    return true;
  };
  const resetElement = () => {
    const ids = new Set(targets.map((b) => b.editId).filter(Boolean));
    if (!info?.multi) for (const p of [info?.parts.icon, info?.parts.overlay, ...(info?.parts.overlays ?? [])]) if (p?.base.editId) ids.add(p.base.editId);
    if (ids.size) apply(editsRef.current.filter((e) => !ids.has(e.id)), info?.multi ? 'Reset selection' : 'Reset element');
  };
  /**
   * Revert: the design as it was when Edit Mode opened it. When its version changed meanwhile (Claude replied in
   * the chat, or undo went through versions), it goes back to that version first; the background keeps what was
   * there as a version, so redo (or the chat) brings it back. Then the edits are put back as they were, one undo step.
   */
  const versionMoved = !!start?.versionId && start.designId === (target?.designId ?? null) && activeVersionId(chat) !== start.versionId;
  const workDone = !!start && (versionMoved || !sameEdits(edits, start.edits));
  const resetWork = async () => {
    if (!start || !workDone) return;
    if (!window.confirm('Undo everything since you opened Edit Mode? This includes changes Web Whimsy made in the chat meanwhile. You can undo this.')) return;
    if (versionMoved && !(await goToVersion({ messageId: start.versionId! }))) return;
    if (!sameEdits(editsRef.current, start.edits)) apply(start.edits, 'Revert');
  };

  /** Switch which elements the tree lists: it is built again, open to the selection. */
  const switchView = (next: ElementView) => {
    if (next === viewRef.current) return;
    viewRef.current = next;
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* not remembered */
    }
    rangesRef.current = {};
    rootOpenedRef.current = false;
    setTree({});
    const start = new Set(['root']);
    setExpanded(start);
    send({ t: 'mode', view: next });
    send({ t: 'expanded', ids: [...start] });
    fetchChildren('root');
  };

  // the File switched to another design while editing (New design, or another opened): save what is pending to the
  // old one, then carry on with the new one (its own edits and history)
  useEffect(() => {
    if (!fileId || !ready || fileId === targetRef.current?.designId) {
      switchingRef.current = false; // nothing to open (or back on the design already open)
      return;
    }
    let stop = false;
    // only the latest switch may say it is done: an earlier one cancelled on the way must not let changes through
    const turn = ++switchTurn.current;
    switchingRef.current = true;
    void (async () => {
      try {
        if (saveTimer.current !== undefined) {
          window.clearTimeout(saveTimer.current);
          saveTimer.current = undefined;
          queueSave();
        }
        await saveChain.current;
        if (stop) return;
        if (!lastSaveOk.current) {
          // never drop changes that did not save: stay on the design they belong to
          setError(`Your last changes to “${targetRef.current?.name ?? 'this theme'}” could not be saved, so Edit Mode stays on it. Try Save again before opening another theme.`);
          return;
        }
        const picked = await pickTarget(host, path, fileId);
        if (stop || picked.target.designId !== fileId) return;
        targetRef.current = picked.target;
        setTarget(picked.target);
        editsRef.current = picked.edits;
        setEdits(picked.edits);
        markStart(picked.target.designId ?? null, picked.edits);
        setConflictMine(null);
        setSteps([], []);
        send({ t: 'retarget', designId: fileId });
        send({ t: 'setEdits', edits: picked.edits });
      } finally {
        if (switchTurn.current === turn) switchingRef.current = false;
      }
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, ready, switchRetry]);
  useEffect(() => {
    onTarget?.(target?.designId ?? null);
    // a design whose version was saved before element edits were kept gets them as its baseline now, so the edits
    // made in this session become a version of their own
    const t = targetRef.current;
    if (t?.designId) void mutate(t.bucket, { action: 'saveVersion', id: t.designId, baseline: true }).catch(() => undefined);
  }, [target?.designId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Save: saves now (edits are also saved by themselves as they are made) and stays in Edit Mode. */
  const saveNow = () => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    if (!targetRef.current?.designId && !editsRef.current.length) return flash('Nothing to save yet');
    queueSave();
    keepAsVersion();
    void saveChain.current.then(() => {
      if (!lastSaveOk.current) return;
      flash('Saved');
      // a design switch held back by a failed save goes ahead now
      if (fileRef.current && fileRef.current !== targetRef.current?.designId) {
        setError('');
        setSwitchRetry((n) => n + 1);
      }
    });
  };

  const partEdited = !info?.multi && [info?.parts.icon, info?.parts.overlay].some((p) => !!p?.base.editId);
  const canReset = !!info && (info.multi ? targets.some((b) => !!b.editId) : !!info.editId || partEdited);
  const pinned = (
    <div className="ed-pinned">
      <div className="ed-head">
        <div className="ed-title">
          <strong>Editing {host.replace(/^www\./, '')}</strong>
          <span className="hint" title="Your edits are a theme for this site. Find it under This site or in the Library, where you can turn it off, rename or delete it.">
            {saving === 'saving' ? 'Saving…' : saving === 'error' ? 'Not saved' : edits.length ? `${edits.length} edit${edits.length === 1 ? '' : 's'}${saving === 'saved' ? ' · saved' : ''}` : 'No edits yet'}
          </span>
        </div>
        <div className="ed-actions">
          <button className="icon-btn" onClick={undoAny} disabled={!past.length && !versionBack} aria-label={undoTitle} title={undoTitle}>
            <UndoIcon size={19} />
          </button>
          <button className="icon-btn" onClick={redoAny} disabled={!future.length && !versionForward} aria-label={redoTitle} title={redoTitle}>
            <RedoIcon size={19} />
          </button>
          {pickMode}
          <button className="ghost small-btn" onClick={() => void resetWork()} disabled={!workDone} title={workDone ? 'Undo everything since you opened Edit Mode' : 'Nothing changed since you opened Edit Mode'}>
            Revert
          </button>
          <button className="primary small-btn" onClick={saveNow} disabled={saving === 'saving'} title="Save now. Changes are also saved by themselves as you make them.">
            {saving === 'saving' ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {error && (
        <p className="ed-error" role="alert">
          {error}
          {conflictMine && conflictMine.designId === target?.designId && (
            <>
              {' '}
              <button
                type="button"
                className="ed-error-action"
                onClick={() => {
                  const mine = conflictMine.edits;
                  setError('');
                  // one undoable step on top of the other tab's version; saving it replaces that version
                  apply(mine, 'Keep my version');
                }}
              >
                Keep my version
              </button>
            </>
          )}
          <button type="button" className="ed-msg-close" onClick={() => setError('')} aria-label="Dismiss" title="Dismiss">
            ×
          </button>
        </p>
      )}
      {notice && (
        <p className="ed-notice" role="status" aria-live="polite">
          <span>{noticeText(notice, (id) => send({ t: 'select', id }))}</span>
          <button type="button" className="ed-msg-close" onClick={() => showNotice(null)} aria-label="Dismiss" title="Dismiss">
            ×
          </button>
        </p>
      )}
      {info && (
        <div className="ed-selbar" role="group" aria-label="Selected element">
          <div className="ed-sel">
            {/* only what it is; one Web Whimsy made has a small ✦, as on the page */}
            {info.origin === 'webloom' && (
              <span className="ed-sel-ww" title="Created by Web Whimsy" aria-label="Created by Web Whimsy">
                <SparkleIcon size={13} />
              </span>
            )}
            <strong className="ed-sel-name">{info.label}</strong>
            {info.multi && <span className="ed-sel-count">{info.multi.group ? `all ${info.multi.count}${info.multi.left ? ` · ${info.multi.left} left out` : ''}` : `+ ${info.multi.count - 1} more`}</span>}
            {!info.multi && (
              <span className="hint">
                {info.box.w}×{info.box.h}
              </span>
            )}
          </div>
          {info.claudeAt && <div className="hint ed-by">Changed by Web Whimsy · {ago(info.claudeAt)}</div>}
          <div className="ed-selbar-actions">
            {info.multi?.group || (info.similar && !info.multi) ? (
              <button
                className={info.multi?.group ? 'ed-all on' : 'ed-all'}
                role="switch"
                aria-checked={!!info.multi?.group}
                onClick={() => send({ t: info.multi?.group ? 'selectOnly' : 'selectSimilar' })}
                title={info.multi?.group ? 'On: every change below goes to all of them, also ones that load later. Turn off to change this one only.' : 'Off: changes go to this one only. Turn on to select every element like it and change them all together.'}
              >
                <span className="ed-switch" aria-hidden="true" />
                All {info.multi?.group ? info.multi.count : info.similar!.count} like this
              </button>
            ) : info.multi ? (
              <button className="ghost small-btn" onClick={() => send({ t: 'selectOnly' })} title="Changes apply to each selected element. Ctrl/Shift-click adds or takes one out.">
                Only this one
              </button>
            ) : null}
            {!info.added && (
              <button className="ghost small-btn" onClick={resetElement} disabled={!canReset} title={canReset ? 'Take away the changes made to it' : 'Nothing changed on it yet'}>
                {info.multi ? 'Reset these' : 'Reset element'}
              </button>
            )}
            {/* hide and delete, as in the card below (Position): here they are at hand whatever card is open */}
            {info.caps.hide && (
              <span className="ed-sel-tools" role="group" aria-label="Hide or delete">
                <button className="ghost small-btn ed-icon-btn" aria-pressed={isHidden(info)} aria-label={isHidden(info) ? 'Show it again' : 'Hide it'} title={isHidden(info) ? 'Hidden: show it again' : 'Hide it (its space stays)'} onClick={() => change(hidePatch(info), isHidden(info) ? 'Show' : 'Hide')}>
                  {isHidden(info) ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                </button>
                <button className="ghost small-btn ed-icon-btn danger-btn" aria-label="Delete" title={info.added ? 'Remove this added element' : 'Take it off the page (no empty space left). You can undo this.'} onClick={() => send({ t: 'delete' })}>
                  <TrashIcon size={16} />
                </button>
              </span>
            )}
            {/* also for several selected (all like this): each shows the look */}
            {hoverOnlyEl && (
              <span className="ed-look-checks" role="group" aria-label="Show on the page">
                <span className="ed-look-checks-label">Show</span>
                <label className="ed-hover-check fixed" title="It only exists while something is pointed at, so it is always shown as on hover">
                  <input type="checkbox" checked disabled />
                  <span>Hover</span>
                </label>
              </span>
            )}
            {!hoverOnlyEl && info.states.length > 0 && (
              <span className="ed-look-checks" role="group" aria-label="Show on the page">
                <span className="ed-look-checks-label">Show</span>
                {info.states.includes('hover') && (
                  <label className="ed-hover-check" title="Edit its hover look: the page shows it as if pointed at (the site’s own hover effects and yours)">
                    <input type="checkbox" checked={shown.hover} onChange={(e) => tickLook('hover', e.target.checked)} />
                    <span>Hover</span>
                  </label>
                )}
                {info.states.includes('focus') && (
                  <label className="ed-hover-check" title="Show it on the page as if focused (clicked into, or reached with Tab): the site’s own focus effects and yours">
                    <input type="checkbox" checked={shown.focus} onChange={(e) => tickLook('focus', e.target.checked)} />
                    <span>Focus</span>
                  </label>
                )}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <CancelPreview.Provider value={cancelPreview}>
    <div className="editor">
      {pinTo ? createPortal(pinned, pinTo) : pinned}
      <Card id="select" title="Select" hint={ready ? undefined : 'Connecting…'} open={cardOpen('select')} onToggle={toggleCard}>
            {info && !info.multi && (
              <div className="ed-path">
                <button className="ghost small-btn" disabled={!info.crumbs?.length} onClick={() => info.crumbs?.length && send({ t: 'select', id: info.crumbs[info.crumbs.length - 1].id })} title={info.crumbs?.length ? `Select ${info.crumbs[info.crumbs.length - 1].label}` : 'Nothing above it to select'}>
                  ↑ Select parent
                </button>
                <button className="ghost small-btn" disabled={!child} onClick={() => child && send({ t: 'select', id: child.id })} title={child ? `Select ${child.label}` : 'Nothing inside it to select'}>
                  ↓ Select child
                </button>
                <nav className="ed-crumbs" aria-label="Where it is">
                  {trail.map((c, i) => {
                    const here = trail.findIndex((x) => x.id === info.id);
                    return (
                      <span key={c.id} className="ed-crumb">
                        {i > 0 && (
                          <span className="ed-crumb-sep" aria-hidden="true">
                            ›
                          </span>
                        )}
                        {c.id === info.id ? (
                          <span className="ed-crumb-here" aria-current="true">
                            {c.label}
                          </span>
                        ) : (
                          <button className={i > here ? 'ed-crumb-btn below' : 'ed-crumb-btn'} onClick={() => send({ t: 'select', id: c.id })} title={i > here ? `Back to ${c.label}` : `Select ${c.label}`}>
                            {c.label}
                          </button>
                        )}
                      </span>
                    );
                  })}
                </nav>
              </div>
            )}
        <div className="ed-view">
          <div className="seg-row ed-seg" role="radiogroup" aria-label="Which elements to show">
            {VIEWS.map(([v, name, title]) => (
              <button key={v} role="radio" aria-checked={view === v} className={view === v ? 'seg active' : 'seg'} onClick={() => switchView(v)} title={title}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="ed-tree" ref={treeRef} role="tree" aria-label="Page elements">
          <TreeLevel id="root" depth={0} tree={tree} expanded={expanded} selectedId={selectedId} alsoSelected={alsoSelected} onToggle={toggle} onMore={loadMore} onSelect={(id, add) => send({ t: 'select', id, add })} onHide={(id) => send({ t: 'toggleHidden', id })} />
        </div>
      </Card>

      {info ? (
        <div className="ed-panel" ref={optionsRef}>
          {info.multi && <p className="hint ed-multi-note">{info.multi.group ? `Changes below go to all ${info.multi.count} like this, also ones that load later${info.multi.left ? `; the ${info.multi.left} left out stay as they are` : ''}. Shift-click one to leave it out or take it back.` : `Changes below go to each of the ${info.multi.count} selected.`}</p>}
          <Card id="appearance" title={`${cardTitle(info, 'appearance')}${lookMode ? (look === 'hover' ? ' · Hover' : ' · Focus') : ''}`} hint={hoverOnlyEl ? 'Appears on hover' : undefined} open={cardOpen('appearance')} onToggle={toggleCard}>
            {info.coveredBy && !hoverOnlyEl && !info.invisible && <p className="hint ed-covered">Something is drawn over it on the page ({info.coveredBy}), so your changes may be hidden under it.</p>}
            {info.invisible && !hoverOnlyEl && (
              <div className="ed-looks ed-appears">
                <p className="hint">It’s an invisible layer: nothing of it shows on the page.</p>
                <button className="ed-chip" title="Select what it lies over" onClick={() => send({ t: 'selectBeneath' })}>
                  Select what’s underneath
                </button>
              </div>
            )}
            {hoverOnlyEl && (
              <div className="ed-looks ed-appears">
                <p className="hint">{hoverOnly ? 'Bringing it back… If it stays gone, point at it on the page.' : 'It appears on hover, and stays shown while selected.'}</p>
                <button className="ed-chip" title="Select what it covers (the hover lets go)" onClick={() => {
                    toNormal.current = true;
                    send({ t: 'selectBeneath' });
                  }}>
                  Select what’s underneath
                </button>
              </div>
            )}
            {!hoverOnlyEl && info.states.length > 0 && (
              <div className="ed-looks">
                <div className="seg-row ed-seg" role="radiogroup" aria-label="Which look to edit">
                  {(['normal', ...info.states] as EditState[]).map((st) => (
                    <button key={st} role="radio" aria-checked={look === st} className={look === st ? 'seg active' : 'seg'} onClick={() => pickLook(st)}>
                      {st === 'normal' ? 'Normal' : st === 'hover' ? 'Hover' : 'Focus'}
                      {st !== 'normal' && (Object.keys(info.editSlots[st] ?? {}).length > 0 || (info.editRules ?? []).some((r) => ruleInState(r.selector, st)) || (st === 'hover' && [info.parts.icon, info.parts.overlay, ...(info.parts.overlays ?? [])].some((p) => Object.keys(p?.editSlots.hover ?? {}).length))) && <span className="ed-dot" aria-label="(changed)" />}
                    </button>
                  ))}
                </div>
                {look !== 'normal' && <p className="hint">{look === 'hover' ? 'Editing its hover look.' : 'Editing its focus look.'}</p>}

              </div>
            )}
            {look === 'normal' ? (
              <OptionsPane info={info} val={val} change={change} changeSets={changeSets} preview={preview} changePart={changePart} previewPart={previewPart} host={host} setError={setError} send={send} showLook={showLook} look={look} onHoverTab={() => pickLook('hover')} appears={hoverOnlyEl} />
            ) : (
              <StatePane info={info} state={look} val={val} change={change} changeSets={changeSets} preview={preview} changePart={changePart} previewPart={previewPart} showLook={showLook} send={send} host={host} setError={setError} />
            )}
          </Card>
          {/* not for something that only appears on hover: it is not moved (the site places it each time it shows) */}
          {!lookMode && !hoverOnlyEl && (info.caps.move || info.caps.hide) && (
            <Card id="position" title={cardTitle(info, 'position')} hint={!info.multi && info.repeated ? `One of ${info.repeated} alike` : info.move.moved ? 'Moved' : undefined} open={cardOpen('position')} onToggle={toggleCard}>
              <PositionPane info={info} val={val} change={change} send={send} moveOn={moveOn} problem={moveProblem} clearProblem={() => setMoveProblem(null)} />
            </Card>
          )}
        </div>
      ) : (
        <div className="ed-empty">
          <strong>Nothing selected</strong>
          <span>Click an element on the page, or pick one in the list above.</span>
        </div>
      )}
      {ready && !lookMode && (
        <Card id="claude" title="Add or modify with AI" icon={<SparkleIcon size={15} />} hint={claudeHint(info)} open={cardOpen('claude')} onToggle={toggleCard}>
          <ClaudeBox tabId={tabId} swapPicture={swapPicture} info={info} host={host} page={`${host}${path}`} turns={claudeTurns} setTurns={setClaudeTurns} painting={painting} askContext={askContext} getOutline={getOutline} getEdits={() => editsRef.current} onPlan={applyClaude} onScript={saveScript} theme={target?.designId ? { host: target.bucket, id: target.designId } : null} look={pageLook} />
        </Card>
      )}
    </div>
    </CancelPreview.Provider>
  );
}

/** Takes back a preview that was not kept (see EditorView's cancelPreview); controls outside an editor do nothing. */
const CancelPreview = createContext<() => void>(() => {});

// ------------------------------------------------------------------------------------------- tree

interface TreeLevelData {
  nodes: TreeNode[];
  /** Which of the `total` child elements are loaded. */
  start: number;
  end: number;
  total: number;
}

const count = (n: number) => n.toLocaleString();

function TreeLevel({ id, depth, tree, expanded, selectedId, alsoSelected, onToggle, onMore, onSelect, onHide }: { id: string; depth: number; tree: Record<string, TreeLevelData>; expanded: Set<string>; selectedId: string | null; alsoSelected: Set<string>; onToggle: (id: string) => void; onMore: (id: string, dir: 'earlier' | 'later') => void; onSelect: (id: string, add?: boolean) => void; onHide: (id: string) => void }) {
  const level = tree[id];
  if (!level) return depth ? <div className="ed-row muted" style={{ paddingLeft: 10 + depth * 14 }}>Loading…</div> : null;
  return (
    <>
      {level.start > 0 && (
        <button className="ed-more" style={{ marginLeft: 26 + depth * 14 }} onClick={() => onMore(id, 'earlier')}>
          Show earlier · {count(level.start)} above
        </button>
      )}
      {level.nodes.map((n) => {
        const open = expanded.has(n.id);
        return (
          <div key={n.id} role="none">
            <div
              role="treeitem"
              aria-selected={selectedId === n.id || alsoSelected.has(n.id)}
              aria-expanded={n.hasChildren ? open : undefined}
              data-node={n.id}
              className={['ed-row', selectedId === n.id ? 'selected' : alsoSelected.has(n.id) ? 'also' : '', n.hidden ? 'dim' : '', n.gone ? 'gone' : '', n.layout ? 'layout' : '', n.origin === 'webloom' ? 'ww' : ''].filter(Boolean).join(' ')}
              title={n.layout ? 'A layout element: it draws nothing itself. Shown here while it is selected.' : undefined}
              style={{ paddingLeft: 6 + depth * 14 }}
              tabIndex={selectedId === n.id ? 0 : -1}
              onClick={(e) => onSelect(n.id, e.ctrlKey || e.metaKey || e.shiftKey)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(n.id);
                } else if (e.key === 'ArrowRight' && n.hasChildren && !open) onToggle(n.id);
                else if (e.key === 'ArrowLeft' && open) onToggle(n.id);
              }}
            >
              {n.hasChildren ? (
                <button
                  className={open ? 'ed-twisty open' : 'ed-twisty'}
                  aria-label={open ? 'Collapse' : 'Expand'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(n.id);
                  }}
                >
                  <ChevronIcon size={13} />
                </button>
              ) : (
                <span className="ed-twisty-space" />
              )}
              <span className="ed-kind">{n.origin === 'webloom' ? <SparkleIcon size={14} /> : <KindIcon kind={n.kind} />}</span>
              <span className="ed-label">{n.label}</span>
              {n.gone ? <span className="ed-gone" title="The site takes it off the page while nothing points at it; it comes back here when it shows again">Shows on hover</span> : n.detail && <span className="ed-detail">{n.detail}</span>}
              {n.layout && <span className="ed-layout">layout</span>}
              <span className="ed-row-end">
              <span className="ed-mark-slot">{n.edited && (n.byClaude ? <span className="ed-by-claude" title="Edited by Web Whimsy" aria-label="(edited by Web Whimsy)">✦</span> : <span className="ed-dot" title="Edited by you" />)}</span>
              <span className="ed-swatch-slot">
              {n.bg?.text ? (
                // text: an "A" in its text colour, on its background colour if it has one
                <span className={!n.bg.color ? 'ed-swatch text clear' : seeThrough(n.bg.color) ? 'ed-swatch text alpha' : 'ed-swatch text'} style={{ color: n.bg.text, ...(n.bg.color ? (seeThrough(n.bg.color) ? { '--c': markerColor(n.bg.color) } : { background: n.bg.color }) : {}) } as React.CSSProperties} title={`Text colour ${n.bg.text}${n.bg.color ? ` on ${n.bg.color}` : ''}`} aria-hidden="true">
                  A
                </span>
              ) : n.bg && (
                // its background at a glance, at the row's right end: the colour (or gradient), a picture / video, what
                // it shows inside, or see-through
                <span
                  className={n.bg.color ? ((seeThrough(n.bg.color) ? 'ed-swatch alpha' : 'ed-swatch') + (n.bg.image ? ' pic' : '')) : n.bg.transparent ? (n.bg.through ? 'ed-swatch through' : 'ed-swatch clear') : n.bg.inner ? 'ed-swatch media inner' : 'ed-swatch media'}
                  style={n.bg.color ? (seeThrough(n.bg.color) ? ({ '--c': markerColor(n.bg.color) } as React.CSSProperties) : { background: n.bg.color }) : n.bg.through ? { background: n.bg.through } : undefined}
                  title={n.bg.video ? 'Video' : n.bg.image ? (n.bg.color ? `A picture, on ${/gradient/.test(n.bg.color) ? 'a gradient' : n.bg.color}` : 'Background picture') : n.bg.inner === 'video' ? 'No background; shows a video' : n.bg.inner ? 'No background; shows a picture' : n.bg.transparent ? `No background of its own: ${n.bg.through ?? 'see-through'} shows from behind` : `Background ${n.bg.color}`}
                  aria-hidden="true"
                >
                  {n.bg.video || n.bg.inner === 'video' ? <KindIcon kind="video" size={18} /> : n.bg.image || n.bg.inner ? <KindIcon kind="image" size={18} /> : null}
                </span>
              )}
              </span>
              {/* like the browser's developer tools: hide it on the page, or show it again, without selecting it (not the page itself) */}
              {n.kind !== 'page' && <button
                className={n.hidden ? 'ed-eye off' : 'ed-eye'}
                disabled={!!n.hidden && !n.hiddenByYou}
                aria-label={n.hidden ? (n.hiddenByYou ? `Show ${n.label}` : `${n.label} is hidden by the site`) : `Hide ${n.label}`}
                title={n.hidden ? (n.hiddenByYou ? 'Show it again' : 'Hidden by the site (or inside something hidden)') : 'Hide it (its space stays)'}
                onClick={(e) => {
                  e.stopPropagation();
                  onHide(n.id);
                }}
                onKeyDown={(e) => e.stopPropagation()}
              >
                {n.hidden ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
              </button>}
              {n.kind === 'page' && <span className="ed-eye-space" />}
              </span>
            </div>
            {open && n.hasChildren && <TreeLevel id={n.id} depth={depth + 1} tree={tree} expanded={expanded} selectedId={selectedId} alsoSelected={alsoSelected} onToggle={onToggle} onMore={onMore} onSelect={onSelect} onHide={onHide} />}
          </div>
        );
      })}
      {level.end < level.total && (
        <button className="ed-more" style={{ marginLeft: 26 + depth * 14 }} onClick={() => onMore(id, 'later')}>
          Show {count(Math.min(TREE_BATCH, level.total - level.end))} more · {count(level.total - level.end)} left
        </button>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------------------- Options

type Patch = Record<string, string | null>;
type ChangeOpts = { text?: string | null; all?: string | null; slot?: Slot; behavior?: Behavior | null; move?: null };
type Change = (patch: Patch, label: string, opts?: ChangeOpts) => void;
type Preview = (patch: Patch, slot?: Slot) => void;
/** rules (the selection's own changes only): Claude's rules for it, as they become (from what it has now). */
type PartPatch = { patch: Patch; slot?: Slot; rules?: (own: ScopedRule[]) => ScopedRule[]; /** Edits taken away whole (by id). */ drop?: string[] };
type ChangePart = (part: PartInfo, sets: PartPatch[], label: string) => void;
type ChangeSets = (sets: PartPatch[], label: string) => void;
type PreviewPart = (part: PartInfo, sets: PartPatch[]) => void;

function OptionsPane({ info, val, change, changeSets, preview, changePart, previewPart, host, setError, send, showLook, look, onHoverTab, appears }: { info: SelectionInfo; val: (p: string) => string; change: Change; changeSets: ChangeSets; preview: Preview; changePart: ChangePart; previewPart: PreviewPart; host: string; setError: (s: string) => void; send: (m: ToPage) => void; showLook: (s: EditState) => void; look: EditState; onHoverTab?: () => void; /** It only appears on hover: its one look has everything, its hover overlay too. */ appears?: boolean }) {
  const borderGrad = currentGradient('border', val);
  const bordered = parseFloat(val('border-top-width')) > 0 && val('border-top-style') !== 'none';
  const k = info.kind;
  // only an icon (by itself, or a button or link with no words): its colour is in the Icon card, not Typography
  const iconOnly = !!info.parts.icon && info.words === false;
  // text options only once there are words (an empty button gets them when its text is added)
  const textish = (k === 'text' || k === 'heading' || k === 'link' || k === 'button') && info.words !== false && info.colorReaches !== false;
  // what it does (one element): its settings come first; a live one or a show/hide button writes its own words
  const did = !info.multi ? info.editBehavior : undefined;
  const ownWords = !!did && !!info.added && (LIVE_TYPES.includes(did.type) || did.type === 'toggle');
  const container = k === 'box' || k === 'section' || k === 'list' || k === 'page' || k === 'field' || k === 'video';
  const deco = k === 'decoration' || !!info.pseudo;
  // a background picture: its icon sits in the Background row (the kinds that can show one behind their content)
  const canBgImage = ['box', 'section', 'list', 'page', 'decoration', 'text', 'heading', 'button', 'link'].includes(k);
  const bgImage = useBackgroundImage(host, info, change, setError);
  const pictureFirst = canBgImage && bgImage.picture && wordless(info);
  const typography = (textish || (k === 'field' && info.words !== false)) && !deco && (
    <Group title="Typography">
      <Row label="Font">
        <select aria-label="Font" value={matchFont(val('font-family'))} onChange={(e) => change({ 'font-family': e.target.value === '' ? null : e.target.value }, 'Font')}>
          <option value="">As the theme has it</option>
          {FONT_GROUPS.map(([cat, name]) => (
            <optgroup key={cat} label={name}>
              {FONT_CATALOGUE.filter((f) => f.category === cat).map((f) => (
                <option key={f.name} value={fontStack(f.name)}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="System">
            {SYSTEM_FONTS.map(([css, name]) => (
              <option key={css} value={css}>
                {name}
              </option>
            ))}
          </optgroup>
        </select>
      </Row>
      <NumRow label="Size" unit="px" prop="font-size" val={val} change={change} preview={preview} min={6} max={160} />
      <Row label="Weight">
        <select aria-label="Weight" value={String(Math.round(Number(val('font-weight')) / 100) * 100 || 400)} onChange={(e) => change({ 'font-weight': e.target.value }, 'Weight')}>
          {[300, 400, 500, 600, 700, 800, 900].map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </Row>
      <ColorRow label="Text colour" prop="color" val={val} change={change} preview={preview} gradient="text" fit={textFit(info, val)} note="The text shows the gradient through itself, so a background of its own is not shown." />
      <NumRow label="Line height" prop="line-height" val={val} change={change} preview={preview} min={0.6} max={4} step={0.05} unitless />
      <NumRow label="Letter spacing" unit="px" prop="letter-spacing" val={(p) => (val(p) === 'normal' ? '0' : val(p))} change={change} preview={preview} min={-5} max={30} step={0.5} />
      <Row label="Align">
        <Seg value={alignOf(val('text-align'))} options={ALIGNS} onPick={(v) => change(alignPatch(info.computed, v as Align, info.editCss), 'Alignment')} />
      </Row>
      <Row label="Style">
        <span className="ed-inline">
          <label className="art-check">
            <input type="checkbox" checked={val('font-style') === 'italic'} onChange={(e) => change({ 'font-style': e.target.checked ? 'italic' : 'normal' }, 'Italic')} />
            <span>Italic</span>
          </label>
          <select aria-label="Text decoration" value={val('text-decoration-line') || 'none'} onChange={(e) => change({ 'text-decoration': e.target.value }, 'Decoration')}>
            <option value="none">No line</option>
            <option value="underline">Underline</option>
            <option value="line-through">Strike through</option>
          </select>
          <select aria-label="Text case" value={val('text-transform') || 'none'} onChange={(e) => change({ 'text-transform': e.target.value }, 'Case')}>
            <option value="none">Aa</option>
            <option value="uppercase">AA</option>
            <option value="lowercase">aa</option>
            <option value="capitalize">Aa Bb</option>
          </select>
        </span>
      </Row>
    </Group>
  );
  const placeImage = (token: string, label: string) => change({ content: `url("${token}")`, 'object-fit': val('object-fit') === 'fill' ? 'cover' : val('object-fit') }, label);
  const replaceImage = info.caps.image ? (
    <ReplaceImage host={host} title={info.art?.svg ? 'SVG image' : 'Image'} lead={info.art?.svg && <SvgEditButton owner={info.id} host={host} source={info.art} place={(token) => placeImage(token, 'Edit SVG image')} setError={setError} />} onToken={(token) => placeImage(token, 'Replace image')} hasReplacement={!!info.editCss.content} onRestore={() => change({ content: null }, 'Original image')} setError={setError} />
  ) : info.tag === 'svg' && !info.pseudo && !info.parts.icon ? (
    // an SVG graphic (a logo drawn as SVG; icons have their own group): the picture is shown on it, its shapes hidden
    <ReplaceImage host={host} onToken={(token) => changeSets(svgPicture(token), 'Replace image')} hasReplacement={/url\(/.test(info.editCss['background-image'] ?? '')} onRestore={() => changeSets(svgPicture(null), 'Original image')} setError={setError} />
  ) : null;
  const appearance = (
    <>
        <Group title={pictureFirst ? 'Box around the image' : 'Background and border'}>
          {currentGradient('text', val) ? (
            <p className="hint">The background shows through the text gradient. Make the text one colour to give it a background.</p>
          ) : (
            <ColorRow label="Background" prop="background-color" val={val} change={change} preview={preview} clear gradient="background" keepPicture={() => pictureToKeep(host, info)} extra={canBgImage && !pictureFirst ? bgImage.button : undefined} />
          )}
          {canBgImage && !pictureFirst && bgImage.details}
          <SliderRow label="Opacity" prop="opacity" val={val} change={change} preview={preview} min={0} max={100} toCss={(v) => String(v / 100)} fromCss={(s) => Math.round((parseFloat(s) || (s === '0' ? 0 : 1)) * 100)} suffix="%" revert={{ can: info.editCss.opacity !== undefined, onClick: () => change({ opacity: null }, 'Opacity as the site has it') }} />
          <SliderRow label="Corners" prop="border-radius" val={(p) => (p === 'border-radius' ? val('border-top-left-radius') : val(p))} change={change} preview={preview} min={0} max={80} toCss={(v) => `${v}px`} fromCss={(s) => parseFloat(s) || 0} suffix="px" onActive={(on) => send({ t: 'corners', on })} />
          <Row label="Border">
            <span className="ed-inline">
              <input className="ed-num" type="number" min={0} max={40} value={px(info.editCss['border-width'] ?? val('border-top-width'))} aria-label="Border width" onChange={(e) => change({ 'border-width': `${e.target.value || 0}px`, 'border-style': val('border-top-style') === 'none' ? 'solid' : val('border-top-style') }, 'Border width')} />
              <select value={val('border-top-style') || 'none'} aria-label="Border style" onChange={(e) => change({ 'border-style': e.target.value }, 'Border style')}>
                {['none', 'solid', 'dashed', 'dotted', 'double'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <Paint
                label="Border colour"
                colour={val('border-top-color')}
                g={borderGrad}
                // no border yet (no width, or no line): nothing to colour; it shows none
                disabled={!bordered}
                none={!bordered}
                onPreview={(v) => preview({ 'border-color': v })}
                onCommit={(v) => change({ 'border-color': v }, 'Border colour')}
                grad={{
                  disabled: !bordered,
                  // a gradient border is drawn under the background: a picture the design shows there is carried into
                  // the change, so it stays on top
                  toGradient: () =>
                    void pictureToKeep(host, info).then((under) =>
                      change({ ...gradientPatch('border', startGradient(toHex(val('border-top-color'))), borderFill(val)), ...(under && !info.editCss['background-image'] ? { 'background-image': under } : {}) }, 'Border gradient'),
                    ),
                  toSolid: () => change({ ...gradientPatch('border', null, borderFill(val)), 'border-color': firstColour(borderGrad) ?? val('border-top-color') }, 'Border: solid colour'),
                  onPreview: (n) => preview(gradientPatch('border', n, borderFill(val))),
                  onChange: (n, what) => change(gradientPatch('border', n, borderFill(val)), `Border gradient ${what}`),
                }}
              />
            </span>
          </Row>
          <Row label="Shadow">
            <select aria-label="Shadow" value={SHADOWS.find(([v]) => v === info.editCss['box-shadow'])?.[0] ?? ''} onChange={(e) => change({ 'box-shadow': e.target.value || null }, 'Shadow')}>
              <option value="">As the theme has it</option>
              {SHADOWS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Row>
          {deco && <SliderRow label="Scale" prop="scale" val={val} change={change} preview={preview} min={20} max={300} toCss={(v) => String(v / 100)} fromCss={(s) => Math.round((s === 'none' || !s ? 1 : parseFloat(s)) * 100)} suffix="%" />}
        </Group>
    </>
  );
  const textGroup = (
    <>
        {info.caps.text && !iconOnly && !ownWords && (
          <Group title="Text">
            <TextField value={info.editText ?? info.text ?? ''} onCommit={(t) => change({}, 'Edit text', { text: t === (info.text ?? '') && info.editText === undefined ? undefined : t })} />
            {info.editText !== undefined && !info.added && (
              <button className="ed-chip ed-act" onClick={() => change({}, 'Original text', { text: null })}>
                Use the site’s original text
              </button>
            )}
          </Group>
        )}
    </>
  );
  return (
    <div className="ed-options">
      {did && <BehaviorGroup b={did} added={!!info.added} change={change} setError={setError} />}
      {/* a picture: replacing it first; text: how it reads (Typography, then its words); then the rest */}
      {replaceImage ?? (pictureFirst && bgImage.group)}
      {typography}
      {typography && textGroup}
      {/* Normal edits only what shows normally: an overlay over it all the time (a tint). One that shows on hover is edited in Hover only */}
      {info.parts.overlay && alwaysOn(info.parts.overlay) && <OverlayGroup part={info.parts.overlay} changePart={changePart} previewPart={previewPart} showLook={showLook} look={look} send={send} slot={null} />}
      {/* something that appears on hover is always pointed at while it shows: its hover overlay is edited right here */}
      {info.parts.overlay && !alwaysOn(info.parts.overlay) && appears && (info.parts.overlays ?? [info.parts.overlay]).map((p, i, all) => <OverlayGroup key={p.id} part={p} changePart={changePart} previewPart={previewPart} showLook={showLook} look={look} send={send} n={all.length > 1 ? i + 1 : undefined} />)}
      {info.parts.overlay && !alwaysOn(info.parts.overlay) && !appears && info.states.includes('hover') && onHoverTab && (
        <div className="ed-note-row">
          <span className="hint">It has a hover overlay.</span>
          <button className="ed-chip" onClick={onHoverTab}>
            Edit it in Hover
          </button>
        </div>
      )}
      {appearance}
      {!typography && textGroup}
      {info.parts.icon && <IconGroup key={info.parts.icon.id} part={info.parts.icon} isSelf={info.parts.icon.id === info.id} changePart={changePart} previewPart={previewPart} host={host} setError={setError} send={send} />}
      <FieldExtras info={info} val={val} change={change} preview={preview} />
      <ListBullets info={info} val={val} change={change} preview={preview} />
      {(k === 'image' || k === 'video') && !(info.parts.icon && info.parts.icon.id === info.id) && <ImageLook val={val} change={change} />}
      {info.caps.resize && (
        <Group title="Size">
          <NumRow label="Width" unit="px" prop="width" val={val} change={(p, l) => change({ ...p, 'max-width': 'none' }, l)} preview={(p) => preview({ ...p, 'max-width': 'none' })} min={1} max={4000} />
          <NumRow label="Height" unit="px" prop="height" val={val} change={change} preview={preview} min={1} max={4000} />
          {k === 'image' && (
            <>
              <Row label="Fit">
                <select aria-label="Fit" value={val('object-fit') || 'fill'} onChange={(e) => change({ 'object-fit': e.target.value }, 'Fit')}>
                  <option value="cover">Fill and crop</option>
                  <option value="contain">Show it all</option>
                  <option value="fill">Stretch</option>
                  <option value="none">Original size</option>
                  <option value="scale-down">Shrink only</option>
                </select>
              </Row>
              <Row label="Focus">
                <select aria-label="Crop focus" value={val('object-position')} onChange={(e) => change({ 'object-position': e.target.value }, 'Crop focus')}>
                  {['50% 50%', '50% 0%', '50% 100%', '0% 50%', '100% 50%'].map((v, i) => (
                    <option key={v} value={v}>
                      {['Centre', 'Top', 'Bottom', 'Left', 'Right'][i]}
                    </option>
                  ))}
                </select>
              </Row>
            </>
          )}
          {(info.editCss.width || info.editCss.height) && (
            <button className="ed-chip ed-act" onClick={() => change({ width: null, height: null, 'max-width': null }, 'Original size')}>
              Original size
            </button>
          )}
        </Group>
      )}
      {/* every element can take room inside and around it (buttons, links, text, pictures too), not only boxes */}
      {!deco && (
        <Group title="Spacing">
          <BoxRow label="Padding" prop="padding" val={val} change={change} />
          <BoxRow label="Margin" prop="margin" val={val} change={change} />
        </Group>
      )}
      {container && !deco && k !== 'video' && k !== 'field' && (
        <Group title="Layout">
          <Row label="Display">
            <select aria-label="Display" value={val('display')} onChange={(e) => change({ display: e.target.value }, 'Display')}>
              {['block', 'flex', 'grid', 'inline-block', 'inline-flex', 'inline'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Row>
          {/flex/.test(val('display')) && (
            <>
              <Row label="Direction">
                <Seg value={val('flex-direction')} options={['row', 'column']} onPick={(v) => change({ 'flex-direction': v }, 'Direction')} />
              </Row>
              <Row label="Wrap">
                <Seg value={val('flex-wrap')} options={['nowrap', 'wrap']} onPick={(v) => change({ 'flex-wrap': v }, 'Wrap')} />
              </Row>
              <Row label="Justify">
                <select aria-label="Justify" value={val('justify-content')} onChange={(e) => change({ 'justify-content': e.target.value }, 'Justify')}>
                  {['normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label="Align">
                <select aria-label="Align" value={val('align-items')} onChange={(e) => change({ 'align-items': e.target.value }, 'Align')}>
                  {['normal', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </Row>
            </>
          )}
          {/grid/.test(val('display')) && (
            <Row label="Columns">
              <select aria-label="Columns" value={/^repeat\((\d)/.exec(info.editCss['grid-template-columns'] ?? '')?.[1] ?? ''} onChange={(e) => change({ 'grid-template-columns': e.target.value ? `repeat(${e.target.value}, minmax(0, 1fr))` : null }, 'Columns')}>
                <option value="">As the site has it</option>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Row>
          )}
          {/flex|grid/.test(val('display')) && <NumRow label="Gap" unit="px" prop="gap" val={(p) => (val(p) === 'normal' ? '0' : val(p))} change={change} preview={preview} min={0} max={200} />}
          <Row label="Overflow">
            <select aria-label="Overflow" value={val('overflow')} onChange={(e) => change({ overflow: e.target.value }, 'Overflow')}>
              {['visible', 'hidden', 'auto', 'clip'].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Row>
        </Group>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- hover / focus looks

/** What the Hover and Focus options show themselves; anything else a look sets is listed under "Also changes". */
const STATE_SHOWN = /^(color|background(-.*)?|border(-.*)?|outline(-.*)?|-webkit-.*|text-decoration(-.*)?|box-shadow|opacity|scale)$/;
/** What Smoothness eases (the things hover and focus looks are made of), and how fast. */
const EASED = ['background-color', 'color', 'border-color', 'box-shadow', 'opacity', 'scale', 'translate', 'transform', 'filter', 'outline-color', 'text-decoration-color'];
const transitionFor = (d: string) => (d === 'none' ? 'none' : EASED.map((p) => `${p} ${d} ease`).join(', '));
const SMOOTH: [string, string, string][] = [
  ['none', 'Instant', 'none'],
  ['quick', 'Quick', '0.15s'],
  ['gentle', 'Gentle', '0.35s'],
];
const smoothOf = (v: string | undefined) => (!v ? '' : v === 'none' ? 'none' : /(^|\s)0?\.15s/.test(v) ? 'quick' : /(^|\s)0?\.35s/.test(v) ? 'gentle' : 'custom');
/** A colour as rgba with another alpha (computed colours are rgb() or rgba()). */
const rgbaOf = (c: string, a: number) => {
  const p = /rgba?\(([^)]+)\)/.exec(c)?.[1].split(/[\s,/]+/).filter(Boolean);
  return p && p.length >= 3 ? `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${a})` : `rgba(0, 0, 0, ${a})`;
};
/** A Claude rule's selector for people: "&" is the element. */
const ruleName = (selector: string) => (ownRuleFor(selector) ? 'It' : selector.replace(/&/g, 'it').trim());

function StatePane({ info, state, val, change, changeSets, preview, changePart, previewPart, showLook, send }: { info: SelectionInfo; state: EditState; val: (p: string) => string; change: Change; changeSets: ChangeSets; preview: Preview; changePart: ChangePart; previewPart: PreviewPart; showLook: (s: EditState) => void; send: (m: ToPage) => void; host: string; setError: (s: string) => void }) {
  const slot = state as Slot;
  const mine = info.editSlots[slot] ?? {};
  const sv = (p: string) => mine[p] ?? val(p);
  const ch: Change = (patch, label) => change(patch, `${label} (${state})`, { slot });
  const pv: Preview = (patch) => preview(patch, slot);
  const k = info.kind;
  // (and none when a colour on it would reach none of its words: each sets its own, a video's title and channel lines)
  const textish = ['text', 'heading', 'link', 'button', 'field', 'box'].includes(k) && info.words !== false && info.colorReaches !== false; // no words (or only an icon, whose hover colour is in the Icon group): no text colour
  const bordered = parseFloat(val('border-top-width')) > 0 && val('border-top-style') !== 'none';
  const hover = state === 'hover';
  // Claude's rules for this look (the element's own, and for what is inside it), and what else the look sets
  const aiRules = (info.editRules ?? []).filter((r) => ruleInState(r.selector, slot as 'hover' | 'focus'));
  const extra = Object.entries(mine).filter(([p]) => !STATE_SHOWN.test(p));
  const dropRuleProp = (selector: string, prop: string) =>
    changeSets([{ patch: {}, rules: (own) => own.map((r) => (r.selector === selector ? { ...r, css: Object.fromEntries(Object.entries(r.css).filter(([p]) => p !== prop)) } : r)).filter((r) => Object.keys(r.css).length) }], `Take out ${prop} (${state})`);
  const clearAll = (label: string, pin: Record<string, string> = {}) =>
    changeSets([{ patch: { ...Object.fromEntries(Object.keys(mine).map((p) => [p, null])), ...pin }, slot, rules: (own) => own.filter((r) => !ruleInState(r.selector, slot as 'hover' | 'focus')) }], label);
  // the look eases in when nothing sets how yet (a preset on an element with no transition would snap)
  const smooth = smoothOf(info.editCss.transition);
  const eased = (): PartPatch[] => (info.editCss.transition ? [] : [{ patch: { transition: transitionFor('0.15s') } }]);
  // Shade: darker on a light background, lighter on a dark one (by the background, else by the text colour)
  const bg = parseColor(val('background-color'));
  const fg = parseColor(val('color'));
  const darkGround = bg && bg.a > 0.1 ? luminance(bg) < 0.3 : fg ? luminance(fg) > 0.5 : false;
  const accent = bordered ? val('border-top-color') : val('color');
  /** The quick effects, each what it sets in the hover look. */
  const effects: { name: string; title: string; css: Record<string, string> }[] = [
    { name: 'Lift', title: 'Rises a little, with a soft shadow', css: { translate: '0 -2px', 'box-shadow': '0 6px 18px rgba(0,0,0,.18)' } },
    { name: 'Glow', title: 'A glow in its own colour', css: { 'box-shadow': `0 0 0 3px ${rgbaOf(accent, 0.25)}, 0 0 16px ${rgbaOf(accent, 0.45)}` } },
    { name: 'Shade', title: darkGround ? 'A little lighter' : 'A little darker', css: { filter: darkGround ? 'brightness(1.15)' : 'brightness(0.92)' } },
    { name: 'Grow', title: 'A little bigger', css: { scale: '1.05' } },
    ...(textish ? [{ name: 'Underline', title: 'Its words underlined', css: { 'text-decoration-line': 'underline' } }] : []),
  ];
  // the one on now: all it sets is set so in the hover look (by name; a colour written another way still counts)
  const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();
  const effectOn = effects.find((fx) => Object.entries(fx.css).every(([p, v]) => mine[p] !== undefined && (p === 'box-shadow' && fx.name === 'Glow' ? /0px?0px?0px?3px/.test(norm(mine[p])) : norm(mine[p]) === norm(v))))?.name ?? null;
  /** Picking one takes the one before off (what any of them set goes), then sets it; the one on again: taken off. */
  const pickEffect = (name: string) => {
    const off = Object.fromEntries([...new Set(effects.flatMap((fx) => Object.keys(fx.css)))].filter((p) => mine[p] !== undefined).map((p) => [p, null]));
    const fx = effects.find((x) => x.name === name);
    if (!fx || effectOn === name) return changeSets([{ patch: off, slot }], `Hover: no ${name.toLowerCase()}`);
    changeSets([{ patch: { ...off, ...fx.css }, slot }, ...eased()], `Hover: ${name}`);
  };
  const changesOnHover = hover && hoverChanges(info.looks).length > 0;
  const shadowNow = mine['box-shadow'] ?? '';
  const underlineNow = mine['text-decoration-line'] ?? '';
  return (
    <div className="ed-options">
      {state === 'hover' && info.parts.overlay && (info.parts.overlays ?? [info.parts.overlay]).map((p, i, all) => <OverlayGroup key={p.id} part={p} changePart={changePart} previewPart={previewPart} showLook={showLook} look={state} send={send} n={all.length > 1 ? i + 1 : undefined} />)}
      {/* with an overlay, two cards change the hover look: the overlay (a layer on top) and the element itself (under it) */}
      <Group title={state === 'hover' ? (info.parts.overlay ? `${itselfName(k)}, while pointed at` : 'While pointed at') : 'While focused'}>
        {hover && (
          <Row label="Quick effects">
            <span className="seg-row ed-seg ed-effects" role="radiogroup" aria-label="Quick effects">
              {effects.map((fx) => (
                <button key={fx.name} type="button" role="radio" aria-checked={effectOn === fx.name} className={effectOn === fx.name ? 'seg active' : 'seg'} title={effectOn === fx.name ? `${fx.title}. Click again to take it off` : fx.title} onClick={() => pickEffect(fx.name)}>
                  {fx.name}
                </button>
              ))}
            </span>
          </Row>
        )}
        {textish && <ColorRow label="Text colour" prop="color" val={sv} change={ch} preview={pv} gradient="text" fit={textFit(info, sv)} />}
        {currentGradient('text', sv) ? (
          <p className="hint">The background shows through the text gradient.</p>
        ) : (
          <ColorRow label="Background" prop="background-color" val={sv} change={ch} preview={pv} clear gradient="background" />
        )}
        {bordered ? (
          <ColorRow label="Border colour" prop="border-color" val={(p) => mine[p] ?? (p === 'border-color' ? val('border-top-color') : val(p))} change={ch} preview={pv} gradient="border" />
        ) : (
          <ColorRow label={state === 'focus' ? 'Focus ring' : 'Outline'} prop="outline-color" val={(p) => mine[p] ?? ''} change={(patch, l) => ch({ ...patch, 'outline-style': 'solid', 'outline-width': state === 'focus' ? '3px' : '2px', 'outline-offset': '2px' }, l)} preview={(patch) => pv({ ...patch, 'outline-style': 'solid', 'outline-width': state === 'focus' ? '3px' : '2px', 'outline-offset': '2px' })} />
        )}
        {(k === 'link' || k === 'text' || k === 'heading' || k === 'button') && (
          <Row label="Underline">
            <select aria-label="Underline" value={underlineNow} onChange={(e) => ch({ 'text-decoration-line': e.target.value || null }, 'Underline')}>
              <option value="">As normal</option>
              {underlineNow && !['underline', 'none'].includes(underlineNow) && <option value={underlineNow}>Custom ({underlineNow})</option>}
              <option value="underline">Underline</option>
              <option value="none">No underline</option>
            </select>
          </Row>
        )}
        <Row label="Shadow">
          <select aria-label="Shadow" value={shadowNow} onChange={(e) => ch({ 'box-shadow': e.target.value || null }, 'Shadow')}>
            <option value="">As normal</option>
            {shadowNow && !SHADOWS.some(([v]) => v === shadowNow) && (
              <option value={shadowNow} title={shadowNow}>
                Custom
              </option>
            )}
            {SHADOWS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Row>
        <SliderRow label="Opacity" prop="opacity" val={sv} change={ch} preview={pv} min={0} max={100} toCss={(v) => String(v / 100)} fromCss={(s) => Math.round((parseFloat(s) || (s === '0' ? 0 : 1)) * 100)} suffix="%" revert={{ can: mine.opacity !== undefined, onClick: () => ch({ opacity: null }, 'Opacity as the site has it') }} />
        <SliderRow label="Grow" prop="scale" val={sv} change={ch} preview={pv} min={80} max={130} toCss={(v) => String(v / 100)} fromCss={(s) => Math.round((s === 'none' || !s ? 1 : parseFloat(s)) * 100)} suffix="%" />
        <Row label="Smoothness">
          <select aria-label="Smoothness" title="How quickly it changes into this look and back" value={smooth} onChange={(e) => change({ transition: e.target.value ? transitionFor(SMOOTH.find(([v]) => v === e.target.value)?.[2] ?? 'none') : null }, 'Smoothness')}>
            <option value="">As the site has it</option>
            {smooth === 'custom' && <option value="custom">Custom</option>}
            {SMOOTH.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Row>
        <div className="ed-state-actions">
          {hover && (changesOnHover || aiRules.length > 0) && (
            <button className="ed-chip" title="Nothing about it changes while pointed at: the site’s hover effect, Web Whimsy’s and yours are switched off" onClick={() => clearAll('Remove hover effect', noHoverPatch(info.looks))}>
              Remove Hover Effect
            </button>
          )}
          {(Object.keys(mine).length > 0 || aiRules.length > 0) && (
            <button className="ed-chip" title={`Its ${state} look as the site has it: the changes made to it are taken away`} onClick={() => clearAll(`Revert ${state} look`)}>
              Revert to Site’s
            </button>
          )}
        </div>
      </Group>
      {state === 'hover' && info.parts.icon && <IconColour part={info.parts.icon} slot="hover" changePart={changePart} previewPart={previewPart} />}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- icons

const keepable = (p: PartInfo) => p.base.target.selectors.length > 0 || !!p.base.target.all;
const MASK_KEYS = ['mask-image', '-webkit-mask-image', 'mask-size', '-webkit-mask-size', 'mask-position', '-webkit-mask-position', 'mask-repeat', '-webkit-mask-repeat'];
const REPLACE_KEYS = [...MASK_KEYS, 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'content', 'object-position', '-webkit-text-fill-color'];
const clearReplace = (): Patch => Object.fromEntries(REPLACE_KEYS.map((k) => [k, null]));

/** The changes that give an icon a colour (normal, or on hover). An SVG's shapes are made to follow `color`. */
function colourSets(part: PartInfo, c: string, slot?: Slot): PartPatch[] {
  const sets: PartPatch[] = [];
  if (part.iconType === 'svg') {
    const root: Patch = {};
    for (const p of part.paint?.root ?? []) if (p !== 'color') root[p] = 'currentColor';
    if (!slot) root.color = c;
    sets.push({ patch: root });
    const shapes: Patch = {};
    for (const p of part.paint?.shapes ?? []) shapes[p] = 'currentColor';
    if (Object.keys(shapes).length) sets.push({ patch: shapes, slot: 'shapes' });
  } else if (!slot) sets.push({ patch: { color: c } });
  if (slot) sets.push({ patch: { color: c }, slot });
  return sets;
}

function IconColour({ part, slot, changePart, previewPart }: { part: PartInfo; slot?: Slot; changePart: ChangePart; previewPart: PreviewPart }) {
  const cur = slot ? part.editSlots[slot]?.color : part.editCss.color;
  const colourable = part.iconType !== 'img' || !!part.editCss['mask-image'];
  const label = slot ? 'Icon on hover' : 'Colour';
  if (!colourable) return slot ? null : <p className="hint">This icon is a picture, so it has its own colours. Pick a new icon below to colour it.</p>;
  // a gradient paints an icon drawn as a mask (a picked icon) or as text (an icon font). A site's SVG draws its own
  // shapes: for a gradient its shape is made a mask (its own picture), and its shapes are hidden under it
  const maskNow = part.editCss['mask-image'] || part.editCss['-webkit-mask-image'];
  const masked = !!maskNow;
  const ownShape = part.iconType === 'svg' && masked && !iconInMask(maskNow);
  const canMask = part.iconType === 'svg' && !masked && !!part.svgMask;
  const canGrad = masked || part.iconType === 'font' || canMask;
  const mineSet = (slot ? part.editSlots[slot] : part.editCss) ?? {};
  const g = canGrad ? parseGradient(mineSet['background-image']) : null;
  const gradSets = (n: Gradient | null): PartPatch[] => {
    if (canMask && n) {
      const mask: Patch = {};
      for (const pre of ['', '-webkit-']) Object.assign(mask, { [`${pre}mask-image`]: `url("${part.svgMask}")`, [`${pre}mask-size`]: 'contain', [`${pre}mask-position`]: 'center', [`${pre}mask-repeat`]: 'no-repeat' });
      if (!slot) return [{ patch: { ...mask, 'background-color': 'transparent', 'background-image': gradientCss(n) } }, { patch: { visibility: 'hidden' }, slot: 'shapes' }];
      // a gradient on hover only: the icon becomes its shape filled with its colour as it is now (the text colour, so
      // colour changes, also on hover, still reach it), and the gradient shows while pointed at
      const fill = part.computed.fill;
      const now = part.editCss.color ?? (fill && fill !== 'none' && !fill.startsWith('url') && !/,\s*0\)$/.test(fill) ? fill : part.computed.color);
      return [{ patch: { ...mask, color: now, 'background-color': 'currentColor' } }, { patch: { visibility: 'hidden' }, slot: 'shapes' }, { patch: { 'background-image': gradientCss(n) }, slot }];
    }
    // back to solid: the site's own shapes again (the mask was only there for the gradient), unless the normal look
    // still has a gradient of its own
    if (ownShape && !n && !slot) return [{ patch: clearReplace() }, { patch: { visibility: null }, slot: 'shapes' }];
    if (ownShape && !n && slot && !parseGradient(part.editCss['background-image'])) return [{ patch: clearReplace() }, { patch: { visibility: null }, slot: 'shapes' }, { patch: { 'background-image': null }, slot }];
    return [{ patch: masked ? { 'background-image': n ? gradientCss(n) : null } : gradientPatch('text', n), slot }];
  };
  const field = (
    <>
    <Row label={label}>
      <span className="ed-inline">
        <Paint
          label={slot ? 'Icon colour on hover' : 'Icon colour'}
          colour={cur ?? part.computed.color}
          g={g}
          disabled={!keepable(part)}
          onPreview={(v) => previewPart(part, colourSets(part, v, slot))}
          onCommit={(v) => changePart(part, colourSets(part, v, slot), slot ? 'Icon colour on hover' : 'Icon colour')}
          grad={
            canGrad
              ? {
                  toGradient: () => changePart(part, gradSets(startGradient(toHex(cur ?? part.computed.color))), 'Icon gradient'),
                  toSolid: () => changePart(part, gradSets(null), 'Icon: solid colour'),
                  onPreview: (n) => previewPart(part, gradSets(n)),
                  onChange: (n, what) => changePart(part, gradSets(n), `Icon gradient ${what}`),
                }
              : undefined
          }
        />
        {cur && !g && (
          <button className="ed-chip" onClick={(e) => (e.preventDefault(), changePart(part, [{ patch: { color: null }, slot }], slot ? 'Icon hover colour off' : 'Original icon colour'))} title={slot ? 'No hover colour of its own' : 'Its original colour'}>
            Clear
          </button>
        )}
      </span>
    </Row>
    {!canGrad && !slot && <p className="hint">This icon is drawn from elsewhere on the page, so it cannot take a gradient. Pick one of the icons below for a gradient.</p>}
    </>
  );
  return slot ? <Group title="Icon">{field}</Group> : field;
}

function IconGroup({ part, isSelf, changePart, previewPart, host, setError, send }: { part: PartInfo; isSelf: boolean; changePart: ChangePart; previewPart: PreviewPart; host: string; setError: (s: string) => void; send: (m: ToPage) => void }) {
  const t = part.iconType ?? 'svg';
  const css = part.editCss;
  const replaced = REPLACE_KEYS.some((k) => k !== 'background-color' && css[k]);
  const current = iconInMask(css['mask-image']);
  const [open, setOpen] = useState(false);
  const [filled, setFilled] = useState(current?.filled ?? false);
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const keep = keepable(part);
  const sizeNow = Math.round(parseFloat(t === 'font' ? part.computed['font-size'] : part.computed.width) || 24);
  const ratio = (parseFloat(part.computed.height) || 1) / (parseFloat(part.computed.width) || 1);
  const useIcon = (name: string, fill = filled) => {
    const u = iconUrl(name, fill);
    if (!u) return;
    // longhands: the shorthand with an embedded picture is longer than one declaration may be
    const mask: Patch = {};
    for (const pre of ['', '-webkit-']) Object.assign(mask, { [`${pre}mask-image`]: `url("${u}")`, [`${pre}mask-size`]: 'contain', [`${pre}mask-position`]: 'center', [`${pre}mask-repeat`]: 'no-repeat' });
    const self: Patch = { ...clearReplace(), ...mask, 'background-color': 'currentColor', ...(t === 'font' ? { '-webkit-text-fill-color': 'transparent' } : t === 'img' ? { 'object-position': '-99999px 0' } : {}) };
    changePart(part, [{ patch: self }, ...(t === 'svg' ? [{ patch: { visibility: 'hidden' }, slot: 'shapes' as Slot }] : [])], 'Change icon');
  };
  const usePicture = async (file: File) => {
    setBusy(true);
    try {
      const token = await storePicture(host, file);
      if (!token) return;
      const self: Patch = t === 'img' ? { ...clearReplace(), content: `url("${token}")` } : { ...clearReplace(), 'background-image': `url("${token}")`, 'background-size': 'contain', 'background-position': 'center', 'background-repeat': 'no-repeat', ...(t === 'font' ? { '-webkit-text-fill-color': 'transparent' } : {}) };
      changePart(part, [{ patch: self }, ...(t === 'svg' ? [{ patch: { visibility: 'hidden' }, slot: 'shapes' as Slot }] : [])], 'Icon picture');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That image could not be used.');
    } finally {
      setBusy(false);
    }
  };
  const original = () => changePart(part, [{ patch: clearReplace() }, ...(t === 'svg' ? [{ patch: { visibility: null }, slot: 'shapes' as Slot }] : [])], 'Original icon');
  return (
    <Group title={isSelf ? 'Icon' : 'Icon inside it'}>
      {!keep && <p className="hint">This icon cannot be found again after a reload, so changes to it cannot be kept. Try selecting the icon itself.</p>}
      <IconColour part={part} changePart={changePart} previewPart={previewPart} />
      <Row label="Size">
        <span className="ed-inline">
          <SideInput side="Icon size (px)" value={String(sizeNow)} onCommit={(n) => keep && n > 0 && changePart(part, [{ patch: t === 'font' ? { 'font-size': `${Math.min(200, n)}px` } : { width: `${Math.min(400, n)}px`, height: `${Math.round(Math.min(400, n) * ratio)}px`, 'min-width': `${Math.min(400, n)}px` } }], 'Icon size')} />
          <span className="hint">px</span>
        </span>
      </Row>
      <div className="ed-inline">
        <button className="ghost small-btn" aria-expanded={open} disabled={!keep} onClick={() => setOpen((o) => !o)}>
          {open ? 'Close icons' : replaced ? 'Change icon…' : 'Pick a new icon…'}
        </button>
        <button className="ghost small-btn" disabled={!keep || busy} onClick={() => input.current?.click()}>
          {busy ? 'Adding…' : 'Your picture…'}
        </button>
        {replaced && (
          <button className="ed-chip" onClick={original}>
            Use the original
          </button>
        )}
      </div>
      {open && (
        <div className="ed-icons">
          <label className="art-check">
            <input type="checkbox" checked={filled} onChange={(e) => { setFilled(e.target.checked); if (current) useIcon(current.name, e.target.checked); }} />
            <span>Filled in</span>
          </label>
          <input type="search" className="ed-icon-find" placeholder="Find an icon (cart, arrow, heart…)" aria-label="Find an icon" value={find} onChange={(e) => setFind(e.target.value)} />
          {(() => {
            const hits = iconMatches(find);
            const label = (n: string) => ICON_SET.find(([m]) => m === n)?.[1] ?? n;
            const groups = ICON_GROUPS.map((g) => ({ ...g, names: hits ? g.names.filter((n) => hits.has(n)) : g.names })).filter((g) => g.names.length);
            if (!groups.length) return <p className="hint">No icon matches. Try another word, or use your own picture.</p>;
            return groups.map((g) => (
              <div key={g.title} className="ed-icon-group">
                {!hits && <span className="ed-icon-head">{g.title}</span>}
                <div className="ed-icon-grid" role="listbox" aria-label={`${g.title} icons`}>
                  {g.names.map((name) => (
                    <button key={name} role="option" aria-selected={current?.name === name} className={current?.name === name ? 'ed-icon on' : 'ed-icon'} title={filled && !canFill(name) ? `${label(name)} (stays as lines)` : label(name)} aria-label={label(name)} onClick={() => useIcon(name)}>
                      <span className="ed-icon-shape" style={{ WebkitMaskImage: `url("${iconUrl(name, filled)}")`, maskImage: `url("${iconUrl(name, filled)}")` }} />
                    </button>
                  ))}
                </div>
              </div>
            ));
          })()}
          <p className="hint">The new icon takes the icon’s colour, also on hover.</p>
        </div>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void usePicture(f); }} />
    </Group>
  );
}

// ------------------------------------------------------------------------------------------- hover overlay

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(a * 100) / 100})`;
};
/** How opaque a colour is (0 to 1). Only a fourth value is its opacity: rgb(204, 136, 68) is solid, not 68. */
const alphaOf = (css: string) => {
  const c = (css || '').trim().toLowerCase();
  if (!c) return 1; // not known: as before, solid
  if (c === 'transparent') return 0;
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(c);
  if (slash) return slash[2] ? Number(slash[1]) / 100 : Number(slash[1]);
  const rgba = /^rgba?\(([^)]*)\)$/.exec(c);
  if (rgba) {
    const parts = rgba[1].split(',');
    if (parts.length === 4) return Math.min(1, Math.max(0, Number(parts[3]) || 0));
  }
  return 1;
};
const OVERLAY_SHAPES: [string, string][] = [['', 'As is'], ['0px', 'Square'], ['10px', 'Rounded'], ['999px', 'Pill'], ['50%', 'Circle']];

/** "The button itself": the card for the element's own hover look, told apart from its overlay's. */
/** What the selection is, in a word (the cards are named after what they change: "Decoration appearance"). */
const KIND_NAMES: Record<Kind, string> = { image: 'Image', video: 'Video', link: 'Link', button: 'Button', field: 'Field', heading: 'Heading', text: 'Text', list: 'List', section: 'Section', decoration: 'Decoration', box: 'Box', page: 'Page' };
/** A card's title: the kind of thing it changes ("Button appearance"); several selected: how many. */
const cardTitle = (info: SelectionInfo, what: 'appearance' | 'position') => {
  const name = what === 'appearance' ? 'Appearance' : 'Position';
  if (info.multi) return `${name} (${info.multi.count} selected)`;
  return `${KIND_NAMES[info.pseudo ? 'decoration' : info.kind] ?? 'Element'} ${name}`;
};

const itselfName = (k: string) => (k === 'button' ? 'The button itself' : k === 'link' ? 'The link itself' : 'The element itself');

/** Does the layer draw anything as the page shows it now (a colour, a gradient or picture, a border, a shadow)? */
const paintsNow = (part: PartInfo): boolean => {
  const c = part.computed;
  if ((parseFloat(c.opacity || '1') || 0) <= 0.02) return false;
  const bg = alphaOf(c['background-color'] || 'transparent') > 0.02 || /gradient\(|url\(/.test(c['background-image'] || '');
  const border = (parseFloat(c['border-top-width'] || '0') || 0) > 0 && c['border-top-style'] !== 'none' && alphaOf(c['border-top-color'] || 'transparent') > 0.02;
  const shadow = !!c['box-shadow'] && c['box-shadow'] !== 'none';
  return bg || border || shadow;
};

/** An overlay over it all the time (edited in the Normal look), measured by the page with nothing pointed at. */
const alwaysOn = (part: PartInfo) => part.showsNormally === true;

/** Does the overlay show right now, without pointing at it (a dark layer always over a button)? */
const overlayShowsNow = (part: PartInfo) => (parseFloat(part.computed.opacity || '1') || 0) > 0.02 && alphaOf(part.computed['background-color'] || 'transparent') > 0.02;

/**
 * The layer a button draws over itself. slot "hover": the Hover overlay (the Hover tab). No slot: an overlay that shows
 * all the time (the Normal tab), with its colour and strength as the page has them now.
 */
function OverlayGroup({ part, changePart, previewPart, showLook, look, send, slot = 'hover', n }: { part: PartInfo; changePart: ChangePart; previewPart: PreviewPart; showLook: (s: EditState) => void; look: EditState; send: (m: ToPage) => void; slot?: Slot | null; /** Its number, when the control has several hover layers. */ n?: number }) {
  const hoverOnly = slot === 'hover';
  const hov = (hoverOnly ? part.editSlots.hover : part.editCss) ?? {};
  // the always-shown overlay starts from what the page shows (its colour and how strong it is)
  // (the hover one too, when it was measured while pointed at: then the page showed the site's hover look)
  const siteNow = !hoverOnly || (part.hovered && overlayShowsNow(part)) ? rgba(toHex(part.computed['background-color'] || '#000000'), alphaOf(part.computed['background-color'] || 'transparent') * (parseFloat(part.computed.opacity || '1') || 0)) : '';
  // hidden right now (YouTube's layer shows only when pressed or focused): as the site's own rules show it, its colour
  // at the strength they give it, so the site's overlay is what is edited, not a new one
  const stLook = part.stateLook;
  const lookColour = stLook?.color ?? part.computed['background-color'] ?? '';
  const siteShown = !siteNow && hoverOnly && stLook && alphaOf(lookColour || 'transparent') > 0 ? rgba(toHex(lookColour), alphaOf(lookColour) * (stLook.opacity ?? (parseFloat(part.computed.opacity || '1') || 1))) : '';
  const now = !hov['background-color'] ? siteNow || siteShown : '';
  const cur = hov['background-color'] ?? now;
  const [hex, setHex] = useState(toHex(cur || '#000000'));
  const firstStop = parseGradient(hov['background-image'])?.stops[0];
  const alphaNow = firstStop ? alphaOf(firstStop) : cur && !transparent(cur) ? alphaOf(cur) : 0.15;
  const [alpha, setAlpha] = useState(alphaNow);
  useEffect(() => {
    setHex(toHex(firstStop || cur || '#000000'));
    setAlpha(alphaNow);
  }, [cur, firstStop]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancelPreview = useContext(CancelPreview);
  const keep = keepable(part);
  const grad = parseGradient(hov['background-image']);
  // a gradient overlay keeps the strength in each colour, like the solid one
  const tint = (g: Gradient, a: number): Gradient => ({ ...g, stops: g.stops.map((c) => (c === 'transparent' ? c : rgba(toHex(c), a))) });
  const into = hoverOnly ? 'hover' : undefined;
  // the element around it (its own background is the hover look): its opacity is left alone, it would fade the button
  const op: Patch = part.around ? {} : { opacity: '1' };
  const sets = (h: string, a: number): PartPatch[] => [{ patch: grad ? { 'background-image': gradientCss(tint(grad, a)), 'background-color': 'transparent', ...op } : { 'background-color': rgba(h, a), 'background-image': null, ...op }, slot: into }];
  const gradSets = (g: Gradient | null): PartPatch[] => [{ patch: g ? { 'background-image': gradientCss(tint(g, alpha)), 'background-color': 'transparent', ...op } : { 'background-image': null, 'background-color': rgba(hex, alpha), ...op }, slot: into }];
  const radius = part.editCss['border-radius'] ?? '';
  const spread = part.editCss.inset ? -Math.round(parseFloat(part.editCss.inset)) : 0;
  const [sp, setSp] = useState(spread);
  useEffect(() => setSp(spread), [spread]);
  const changed = Object.keys(hov).length > 0 || !!radius || !!part.editCss.inset;
  // the sliders are kept only when moved (a click or a Tab onto one is no change: no layer is made by it)
  const keepAlpha = () => (Math.round(alpha * 100) !== Math.round(alphaNow * 100) ? changePart(part, sets(hex, alpha), 'Overlay opacity') : cancelPreview());
  const keepSize = () => (sp !== spread ? changePart(part, [{ patch: { inset: sp ? `${-sp}px` : null } }], 'Overlay size') : cancelPreview());
  // shown on the Hover tab only, where the page already shows the hover look: no peeking (it stayed on after leaving
  // the tab, so the hover look stayed on the page in Normal)
  const peek = {};
  return (
    <section className="ed-group" {...peek}>
      <h3>
        {hoverOnly ? 'Hover overlay' : 'Overlay'}
        {n ? ` ${n}` : ''}
      </h3>
      <p className="hint">{hoverOnly ? 'A layer over it while pointed at.' : 'A layer over it all the time.'}</p>
      {!keep && <p className="hint">This overlay cannot be found again after a reload, so changes to it cannot be kept.</p>}
      {/* the Hover look: a layer the site does not show on hover (only when pressed or focused) cannot be seen while edited */}
      {hoverOnly && !paintsNow(part) && (
        <div className="ed-warn" role="status">
          <span>{part.stateLook ? 'Not shown on hover: the site only shows it when pressed or focused.' : 'Not shown on hover right now.'}</span>
          <button className="ed-chip" disabled={!keep} title="Show it while pointed at, so your changes to it can be seen" onClick={() => changePart(part, sets(hex, alpha > 0.02 ? alpha : 0.15), 'Show overlay on hover')}>
            Show it on hover
          </button>
        </div>
      )}
      <Row label="Colour">
        <span className="ed-inline">
          <Paint
            label="Overlay colour"
            colour={cur ? hex : ''}
            none={!cur}
            g={grad ? { ...grad, stops: grad.stops.map((c) => (/^transparent$|^rgba\([^)]*,\s*0\)$/.test(c) ? 'transparent' : toHex(c))) } : null}
            disabled={!keep}
            onPreview={(v) => {
              setHex(v);
              previewPart(part, sets(v, alpha));
            }}
            onCommit={(v) => changePart(part, sets(v, alpha), 'Overlay colour')}
            restore={() => {
              setHex(toHex(firstStop || cur || '#000000'));
              cancelPreview();
            }}
            grad={{
              toGradient: () => changePart(part, gradSets(startGradient(hex === '#000000' ? '' : hex)), 'Overlay gradient'),
              toSolid: () => changePart(part, gradSets(null), 'Overlay: solid colour'),
              onPreview: (n) => previewPart(part, gradSets(n)),
              onChange: (n, what) => changePart(part, gradSets(n), `Overlay gradient ${what}`),
            }}
          />
        </span>
      </Row>
      <Row label="Opacity">
        <span className="ed-inline ed-slider">
          <input type="range" min={0} max={100} value={Math.round(alpha * 100)} aria-label="Overlay opacity" disabled={!keep} onChange={(e) => { const a = Number(e.target.value) / 100; setAlpha(a); previewPart(part, sets(hex, a)); }} onPointerUp={keepAlpha} onKeyUp={keepAlpha} />
          <span className="hint ed-val">{Math.round(alpha * 100)}%</span>
          <RevertBtn
            disabled={!keep || !(siteNow || siteShown) || Math.abs(alpha - alphaOf(siteNow || siteShown || 'transparent')) < 0.01}
            onClick={() => {
              const a = alphaOf(siteNow || siteShown);
              setAlpha(a);
              changePart(part, sets(hex, a), 'Overlay opacity as the site has it');
            }}
          />
        </span>
      </Row>
      <Row label="Shape">
        <Choice value={OVERLAY_SHAPES.some(([v]) => v === radius) ? radius : ''} options={OVERLAY_SHAPES} onPick={(v) => keep && changePart(part, [{ patch: { 'border-radius': v || null } }], 'Overlay shape')} />
      </Row>
      {!part.around && <Row label="Size">
        <span className="ed-inline ed-slider">
          <input type="range" min={-12} max={16} value={sp} aria-label="Overlay size (grow or shrink around it)" disabled={!keep} onChange={(e) => { const v = Number(e.target.value); setSp(v); previewPart(part, [{ patch: { inset: v ? `${-v}px` : null } }]); }} onPointerUp={keepSize} onKeyUp={keepSize} />
          <span className="hint ed-val">{sp > 0 ? `+${sp}` : sp}px</span>
        </span>
      </Row>}
      <div className="ed-state-actions">
        <button className="ed-chip" disabled={!keep} title="No layer over it" onClick={() => changePart(part, [{ patch: part.around ? { 'background-color': 'transparent', 'background-image': 'none' } : { 'background-color': 'transparent', opacity: '0' }, slot: into }], hoverOnly ? 'Remove hover overlay' : 'Remove overlay')}>
          Remove Overlay
        </button>
        {changed && (
          <button className="ed-chip" title="The overlay as the site has it: the changes made to it are taken away" onClick={() => changePart(part, [{ patch: Object.fromEntries(Object.keys(hov).map((p) => [p, null])), slot: into }, { patch: { 'border-radius': null, inset: null } }], hoverOnly ? 'Revert hover overlay' : 'Revert overlay')}>
            Revert to Site’s
          </button>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------- fields, lists, pictures

const NOT_TEXT_INPUT = ['checkbox', 'radio', 'range', 'color', 'file', 'submit', 'button', 'image', 'reset', 'hidden'];

function FieldExtras({ info, val, change, preview }: { info: SelectionInfo; val: (p: string) => string; change: Change; preview: Preview }) {
  const tag = info.tag;
  const type = (/\stype="([^"]+)"/i.exec(info.html)?.[1] ?? (tag === 'input' ? 'text' : '')).toLowerCase();
  const texty = tag === 'textarea' || (tag === 'input' && !NOT_TEXT_INPUT.includes(type));
  const accent = (tag === 'input' && ['checkbox', 'radio', 'range'].includes(type)) || tag === 'progress';
  if (!texty && !accent) return null;
  return (
    <Group title={texty ? 'Field' : 'Control colour'}>
      {texty && <ColorRow label="Placeholder" prop="color" val={() => info.editSlots.placeholder?.color ?? info.computed['placeholder-color']} change={(patch) => change(patch, 'Placeholder colour', { slot: 'placeholder' })} preview={(patch) => preview(patch, 'placeholder')} />}
      {texty && <ColorRow label="Typing cursor" prop="caret-color" val={(p) => (val(p) === 'auto' ? val('color') : val(p))} change={change} preview={preview} />}
      {accent && <ColorRow label="Accent" prop="accent-color" val={(p) => (val(p) === 'auto' ? '' : val(p))} change={change} preview={preview} />}
    </Group>
  );
}

const BULLETS: [string, string][] = [['disc', '• Dot'], ['circle', '◦ Circle'], ['square', '▪ Square'], ['decimal', '1. Numbers'], ['lower-alpha', 'a. Letters'], ['upper-roman', 'I. Roman'], ['none', 'None']];

function ListBullets({ info, val, change, preview }: { info: SelectionInfo; val: (p: string) => string; change: Change; preview: Preview }) {
  const now = info.editCss['list-style-type'] ?? val('list-style-type');
  const symbol = /^["']/.test(now) ? now.slice(1, -1).trim() : '';
  const [sym, setSym] = useState(symbol);
  useEffect(() => setSym(symbol), [symbol]);
  if (!['ul', 'ol', 'li'].includes(info.tag)) return null;
  const setSymbol = (s: string) => {
    const clean = s.replace(/["\\]/g, '').trim().slice(0, 3);
    if (clean) change({ 'list-style-type': `"${clean} "` }, 'Bullet symbol');
  };
  return (
    <Group title="Bullets">
      <Row label="Style">
        <select aria-label="Bullet style" value={symbol ? 'symbol' : BULLETS.some(([v]) => v === now) ? now : ''} onChange={(e) => (e.target.value === 'symbol' ? setSymbol(sym || '★') : change({ 'list-style-type': e.target.value || null }, 'Bullet style'))}>
          {!BULLETS.some(([v]) => v === now) && !symbol && <option value="">As the site has it</option>}
          {BULLETS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
          <option value="symbol">A symbol of your own…</option>
        </select>
      </Row>
      {symbol && (
        <Row label="Symbol">
          <input type="text" className="ed-num" value={sym} maxLength={3} aria-label="Bullet symbol" onChange={(e) => setSym(e.target.value)} onBlur={() => sym !== symbol && setSymbol(sym)} onKeyDown={(e) => e.key === 'Enter' && setSymbol(sym)} />
        </Row>
      )}
      <ColorRow label="Bullet colour" prop="color" val={() => info.editSlots.marker?.color ?? val('color')} change={(patch) => change(patch, 'Bullet colour', { slot: 'marker' })} preview={(patch) => preview(patch, 'marker')} />
    </Group>
  );
}

const FILTERS: [string, string][] = [['', 'As it is'], ['grayscale(1)', 'Black and white'], ['sepia(0.75)', 'Sepia'], ['saturate(1.7)', 'Vivid'], ['saturate(0.45)', 'Muted'], ['brightness(0.75)', 'Darker'], ['brightness(1.2)', 'Brighter'], ['blur(3px)', 'Soft blur'], ['invert(1)', 'Inverted']];

function ImageLook({ val, change }: { val: (p: string) => string; change: Change }) {
  const now = val('filter');
  return (
    <Group title="Look">
      <Row label="Filter">
        <select aria-label="Picture look" value={FILTERS.some(([v]) => v === now) ? now : ''} onChange={(e) => change({ filter: e.target.value || null }, 'Picture look')}>
          {FILTERS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Row>
    </Group>
  );
}

// ------------------------------------------------------------------------------------------- moving

const MOVE_KEY = 'ww-editor-move';

const readMoveMode = (): MoveMode => {
  try {
    return localStorage.getItem(MOVE_KEY) === 'free' ? 'free' : 'layout';
  } catch {
    return 'layout';
  }
};
const SITS: Record<string, Patch> = {
  '': { display: null, float: null, 'vertical-align': null },
  line: { display: 'block', float: 'none', 'vertical-align': null },
  inline: { display: 'inline-block', float: 'none', 'vertical-align': 'middle' },
  left: { float: 'left', display: null, 'vertical-align': null, 'margin-right': '16px' },
  right: { float: 'right', display: null, 'vertical-align': null, 'margin-left': '16px' },
};
const sitsOf = (css: Record<string, string>) => (css.float === 'left' ? 'left' : css.float === 'right' ? 'right' : css.display === 'block' ? 'line' : css.display === 'inline-block' ? 'inline' : '');

function MoveGroup({ info, val, change, send, moveOn, problem, clearProblem }: { info: SelectionInfo; val: (p: string) => string; change: Change; send: (m: ToPage) => void; moveOn: boolean; problem: { text: string; out?: boolean } | null; clearProblem: () => void }) {
  const m = info.move;
  const layout = m.mode === 'layout' && m.canLayout;
  const setMode = (mode: MoveMode) => {
    try {
      localStorage.setItem(MOVE_KEY, mode);
    } catch {
      /* not remembered */
    }
    send({ t: 'moveMode', mode });
  };
  const sits = sitsOf(info.editCss);
  const offset = !!info.editCss.translate;
  const pickSits = (v: string) => {
    const patch: Patch = { ...SITS[v] };
    // the space a float kept beside it goes when it no longer floats
    if (v !== 'left' && info.editCss['margin-right'] === '16px' && info.editCss.float === 'left') patch['margin-right'] = null;
    if (v !== 'right' && info.editCss['margin-left'] === '16px' && info.editCss.float === 'right') patch['margin-left'] = null;
    change(patch, 'How it sits');
  };
  const step = (dir: MoveStep) => {
    clearProblem();
    send({ t: 'moveStep', dir });
  };
  // where it was put (moved in the layout, shifted, stacked): all taken back at once
  const placed = m.moved || offset || !!info.editCss['z-index'] || info.editCss.position === 'relative';
  const revert = () => {
    clearProblem();
    change({ translate: null, 'z-index': null, ...(info.editCss.position === 'relative' ? { position: null } : {}) }, 'Revert position', { move: null });
  };
  return (
    <Group title="Move">
      <button className={moveOn ? 'primary small-btn ed-move-btn' : 'ghost small-btn ed-move-btn'} aria-pressed={moveOn} onClick={() => send({ t: 'moveArm', on: !moveOn })} title={moveOn ? 'Stop moving it' : 'Drag the element itself on the page'}>
        {moveOn ? 'Exit Move Mode' : 'Enter Move Mode'}
      </button>
      {m.canLayout && (
        <Row label="Dragging">
          <Choice value={layout ? 'layout' : 'free'} options={[['layout', 'In the layout'], ['free', 'Free']]} onPick={(v) => setMode(v as MoveMode)} />
        </Row>
      )}
      {moveOn && <p className="hint ed-move-how">{layout ? 'Drag it, and drop it where the green line shows.' : 'Drag it on the page to place it. Arrow keys nudge it.'}</p>}
      {!info.multi && info.repeated && <p className="hint">One of {info.repeated} alike here: Earlier and Later move it among the others.</p>}
      {m.canLayout && (
        <div className="ed-move-steps" role="group" aria-label="Move it in the layout">
          <button className="ed-chip" title="Before the element before it (Alt+↑)" onClick={() => step('earlier')}>
            ↑ Earlier
          </button>
          <button className="ed-chip" title="After the element after it (Alt+↓)" onClick={() => step('later')}>
            ↓ Later
          </button>
          <button className="ed-chip" title="Out of the box it is in, just after it (Alt+Shift+←)" onClick={() => step('out')}>
            Out of its box
          </button>
          <button className="ed-chip" title="Into the box just before it, at its end (Alt+Shift+→)" onClick={() => step('in')}>
            Into the box before
          </button>
        </div>
      )}
      {problem && (
        <div className="ed-move-problem" role="alert">
          <span>{problem.text}</span>
          <span className="ed-move-problem-acts">
            {problem.out && (
              <button className="ed-chip" onClick={() => step('out')}>
                Move out of its box
              </button>
            )}
            <button className="ed-move-problem-x" aria-label="Dismiss" title="Dismiss" onClick={clearProblem}>
              ✕
            </button>
          </span>
        </div>
      )}
      {m.gaveUp && <p className="hint">This page keeps putting it back, so it shows in its old place here.</p>}
      {m.canLayout && (
        <Row label="Sits">
          <select aria-label="Sits" value={sits} onChange={(e) => pickSits(e.target.value)}>
            <option value="">As the site has it</option>
            <option value="line">On its own line</option>
            <option value="inline">In line with its neighbours</option>
            <option value="left">Left, text wraps around it</option>
            <option value="right">Right, text wraps around it</option>
          </select>
        </Row>
      )}
      {m.canLayout && m.parent !== 'flow' && <p className="hint">Its box lines up what is inside it {m.parent === 'grid' ? 'in a grid' : m.parent === 'row' ? 'in a row' : 'in a stack'}: that decides where it sits.</p>}
      {(!layout || offset) && <TranslateRow val={val} change={change} />}
      {placed && (
        <button className="ed-chip ed-revert-pos" title="Back where it was: its move, its offset and its stacking taken back" onClick={revert}>
          Revert Position
        </button>
      )}
    </Group>
  );
}

function Choice({ value, options, onPick }: { value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return (
    <span className="seg-row ed-seg">
      {options.map(([v, l]) => (
        <button key={v || 'none'} type="button" aria-pressed={value === v} className={value === v ? 'seg active' : 'seg'} onClick={(e) => (e.preventDefault(), onPick(v))}>
          {l}
        </button>
      ))}
    </span>
  );
}

/** A plain colour that is partly see-through (a gradient is shown as itself). */
const seeThrough = (c: string) => !c.includes('gradient') && alphaOf(c) < 0.995;
/**
 * A see-through colour as the tree's marker shows it: 10 points stronger than it is, so a faint one (5% black) is
 * still seen on the checkerboard. The Background slider shows the real strength.
 */
function markerColor(c: string): string {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c.trim());
  if (!m) return c;
  return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${Math.min(1, alphaOf(c) + 0.1).toFixed(3)})`;
}

const CARDS_KEY = 'ww-editor-cards';
/** The cards open until someone closes them. */
const OPEN_FIRST = new Set(['select', 'appearance']);
const readCards = (): Record<string, boolean> => {
  try {
    const v = JSON.parse(localStorage.getItem(CARDS_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

/** One card of options: a heading that opens and closes it. */
function Card({ id, title, icon, hint, open, onToggle, children }: { id: string; title: string; /** Shown before the title. */ icon?: React.ReactNode; hint?: string; open: boolean; onToggle: (id: string) => void; children: React.ReactNode }) {
  return (
    <section className={open ? 'ed-card open' : 'ed-card'}>
      <button className="ed-card-head" aria-expanded={open} aria-controls={`ed-card-${id}`} onClick={() => onToggle(id)}>
        <span className="ed-chev" aria-hidden="true">
          <ChevronIcon size={15} />
        </span>
        <span className="ed-card-title">
          {icon}
          {title}
        </span>
        {hint && <span className="ed-card-hint">{hint}</span>}
      </button>
      {open && (
        <div className="ed-card-body" id={`ed-card-${id}`}>
          {children}
        </div>
      )}
    </section>
  );
}

/** Where it is: moving it (also among the ones alike), and hiding or deleting it. */
/** Hidden by an edit (its space kept, or for a decoration or one Web Whimsy drew, gone). */
const isHidden = (info: SelectionInfo): boolean => info.editCss.visibility === 'hidden' || info.editCss.display === 'none';
/** The change that hides it, or shows it again. */
const hidePatch = (info: SelectionInfo): Record<string, string | null> => (isHidden(info) ? { visibility: null, display: null } : info.origin === 'webloom' || info.pseudo ? { display: 'none' } : { visibility: 'hidden' });

function PositionPane({ info, val, change, send, moveOn, problem, clearProblem }: { info: SelectionInfo; val: (p: string) => string; change: Change; send: (m: ToPage) => void; moveOn: boolean; problem: { text: string; out?: boolean } | null; clearProblem: () => void }) {
  const hidden = isHidden(info);
  return (
    <div className="ed-options ed-position">
      {info.caps.move && <MoveGroup info={info} val={val} change={change} send={send} moveOn={moveOn} problem={problem} clearProblem={clearProblem} />}
      {info.caps.move && <StackGroup info={info} send={send} />}
      {info.caps.hide && (
        <Group title="Show or remove">
          <div className="ed-add">
            <button className="ghost small-btn with-icon" onClick={() => change(hidePatch(info), hidden ? 'Show' : 'Hide')} title={hidden ? 'Show it again' : 'Make it invisible; its space stays'}>
              {hidden ? <EyeIcon size={15} /> : <EyeOffIcon size={15} />}
              {hidden ? 'Show it again' : 'Hide it'}
            </button>
            <button className="ghost small-btn danger-btn with-icon" onClick={() => send({ t: 'delete' })} title={info.added ? 'Remove this added element' : 'Take it off the page (no empty space left). You can undo this.'}>
              <TrashIcon size={15} />
              Delete
            </button>
          </div>
          <p className="hint">Hide keeps the element’s space.</p>
        </Group>
      )}
    </div>
  );
}

/**
 * Stacking: a step forward or back, to the front or back of what it overlaps, and each thing it overlaps by name,
 * with it in front of or behind that one (as the page draws it now).
 */
function StackGroup({ info, send }: { info: SelectionInfo; send: (m: ToPage) => void }) {
  const st = (dir: 'above' | 'behind' | 'forward' | 'backward' | 'front' | 'back', id?: string) => send({ t: 'stack', dir, ...(id ? { id } : {}) });
  const over = info.overlaps ?? [];
  return (
    <Group title="Stacking">
      <div className="ed-stack-steps" role="group" aria-label="Stacking">
        <button className="ed-chip" disabled={!over.length} title="In front of everything it overlaps" onClick={() => st('front')}>
          To front
        </button>
        <button className="ed-chip" title="One layer forward" onClick={() => st('forward')}>
          Forward
        </button>
        <button className="ed-chip" title="One layer back" onClick={() => st('backward')}>
          Backward
        </button>
        <button className="ed-chip" disabled={!over.length} title="Behind everything it overlaps" onClick={() => st('back')}>
          To back
        </button>
      </div>
      {over.length ? (
        <div className="ed-overlaps">
          <span className="ed-overlaps-head">Overlapping elements</span>
          {over.map((o) => (
            <div key={o.id} className="ed-overlap">
              <span className="ed-overlap-name" title={o.label}>
                {o.label}
              </span>
              <span className="seg-row ed-seg" role="radiogroup" aria-label={`In front of or behind ${o.label}`}>
                <button role="radio" aria-checked={o.front === true} className={o.front === true ? 'seg active' : 'seg'} onClick={() => st('above', o.id)}>
                  In front
                </button>
                <button role="radio" aria-checked={o.front === false} className={o.front === false ? 'seg active' : 'seg'} onClick={() => st('behind', o.id)}>
                  Behind
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </Group>
  );
}

/** What the element does (docs/spec-behaviours.md): its settings as fields, and taking it off (the element stays). */
function BehaviorGroup({ b, added, change, setError }: { b: Behavior; added: boolean; change: Change; setError: (s: string) => void }) {
  const name = BEHAVIOR_NAMES[b.type];
  const save = (f: BehaviorField, input: string | boolean) => {
    const next = cleanBehavior(withField(b, f, input), added, (t) => (t && typeof t === 'object' ? (t as EditBase['target']) : null));
    if (!next) return setError('That setting could not be used, so it was left as it was.');
    change({}, name, { behavior: next });
  };
  const fields = BEHAVIOR_FIELDS[b.type];
  return (
    <Group title={`What it does: ${name}`}>
      {fields.map((f) => (
        <BehaviorInput key={`${b.type}-${f.key}`} f={f} value={fieldValue(b, f)} save={(v) => save(f, v)} />
      ))}
      {!fields.length && <p className="hint">Nothing to set; how it looks is in its styles.</p>}
      <button className="ed-chip ed-act" title="It stops doing this; the element stays" onClick={() => change({}, `${name} off`, { behavior: null })}>
        Take it off
      </button>
    </Group>
  );
}

function BehaviorInput({ f, value, save }: { f: BehaviorField; value: string | boolean; save: (v: string | boolean) => void }) {
  const [d, setD] = useState(String(value));
  useEffect(() => setD(String(value)), [value]);
  if (f.kind === 'bool')
    return (
      <label className="art-check">
        <input type="checkbox" checked={value === true} onChange={(e) => save(e.target.checked)} />
        <span>{f.label}</span>
      </label>
    );
  if (f.kind === 'part')
    return (
      <Row label={f.label}>
        <span className="ed-part">{String(value) || 'Not found'}</span>
      </Row>
    );
  if (f.kind === 'choice')
    return (
      <Row label={f.label}>
        <select aria-label={f.label} value={String(value)} onChange={(e) => save(e.target.value)}>
          {(f.options ?? []).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Row>
    );
  const commit = () => d !== String(value) && save(d);
  if (f.kind === 'long' || f.kind === 'lines')
    return (
      <div className="ed-bfield">
        <span className="ed-field-label">{f.label}</span>
        <textarea className="ed-text" rows={3} value={d} aria-label={f.label} onChange={(e) => setD(e.target.value)} onBlur={commit} />
      </div>
    );
  const type = f.kind === 'url' ? 'url' : f.kind === 'number' ? 'number' : f.kind === 'moment' ? 'datetime-local' : 'text';
  return (
    <div className="ed-bfield">
      <span className="ed-field-label">{f.label}</span>
      <input type={type} value={d} min={f.min} max={f.max} aria-label={f.label} onChange={(e) => setD(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="ed-group">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ed-field" role="group" aria-label={label}>
      <span className="ed-field-label">{label}</span>
      {children}
    </div>
  );
}
/**
 * A number field. With `preview`, the page shows each value as it is typed or stepped (live); it is kept (one undo
 * step) on Enter or when the field is left.
 */
function NumRow({ label, prop, val, change, preview, unit = '', min, max, step = 1, unitless }: { label: string; prop: string; val: (p: string) => string; change: Change; preview?: Preview; unit?: string; min: number; max: number; step?: number; unitless?: boolean }) {
  const cur = px(val(prop));
  const [draft, setDraft] = useState(cur);
  useEffect(() => setDraft(cur), [cur]);
  const cancelPreview = useContext(CancelPreview);
  /** A value typed is shown on the page but not kept yet (taken back when it is not kept). */
  const previewed = useRef(false);
  const dropPreview = () => {
    if (previewed.current) cancelPreview();
    previewed.current = false;
  };
  // the row going away (another selection) with a value not kept: the page shows the kept one again
  const dropRef = useRef(dropPreview);
  dropRef.current = dropPreview;
  useEffect(() => () => dropRef.current(), []);
  const valueOf = (d: string): string | null | undefined => {
    if (d === '') return null;
    const n = Math.min(max, Math.max(min, Number(d)));
    return Number.isFinite(n) ? (unitless ? String(n) : `${n}${unit}`) : undefined;
  };
  const commit = () => {
    const v = draft === cur ? undefined : valueOf(draft);
    if (v === undefined) return dropPreview();
    previewed.current = false;
    change({ [prop]: v }, label);
  };
  const live = (d: string) => {
    setDraft(d);
    const v = valueOf(d);
    if (preview && typeof v === 'string') {
      previewed.current = true;
      preview({ [prop]: v });
    }
  };
  const escape = () => {
    setDraft(cur);
    dropPreview();
  };
  return (
    <Row label={label}>
      <span className="ed-inline">
        <input className="ed-num" type="number" aria-label={label} min={min} max={max} step={step} value={draft} placeholder="auto" onChange={(e) => live(e.target.value)} onBlur={commit} onKeyDown={(e) => (e.key === 'Enter' ? commit() : e.key === 'Escape' && escape())} />
        {unit && <span className="hint">{unit}</span>}
      </span>
    </Row>
  );
}
/** A slider row's revert: back to the site's own value (greyed out when it already is). */
function RevertBtn({ onClick, disabled, title = 'Back to the site’s' }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button type="button" className="ed-revert" disabled={disabled} title={title} aria-label={title} onClick={(e) => (e.preventDefault(), onClick())}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12a8 8 0 1 0 2.4-5.7" />
        <path d="M4 4v4.5h4.5" />
      </svg>
    </button>
  );
}

/** onActive: told while the slider is in use (pointed at, focused or dragged), and when that ends. */
function SliderRow({ label, prop, val, change, preview, min, max, toCss, fromCss, suffix, onActive, revert }: { label: string; prop: string; val: (p: string) => string; change: Change; preview: Preview; min: number; max: number; toCss: (v: number) => string; fromCss: (s: string) => number; suffix: string; onActive?: (on: boolean) => void; /** A revert button: what it does, and whether there is anything to revert. */ revert?: { onClick: () => void; can: boolean } }) {
  const cur = fromCss(val(prop));
  const [v, setV] = useState(cur);
  useEffect(() => setV(cur), [cur]);
  // in use: the pointer over it, the focus on it, or a drag going on (which may leave it)
  const use = useRef({ over: false, focus: false, drag: false, on: false });
  const tell = () => {
    const u = use.current;
    const on = u.over || u.focus || u.drag;
    if (on !== u.on) {
      u.on = on;
      onActive?.(on);
    }
  };
  const set = (k: 'over' | 'focus' | 'drag', on: boolean) => {
    use.current[k] = on;
    tell();
  };
  useEffect(
    () => () => {
      if (use.current.on) onActive?.(false);
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const cancelPreview = useContext(CancelPreview);
  /** Values shown on the page while sliding, not kept yet. */
  const previewed = useRef(false);
  // kept only when it changed: a click or a Tab onto it is no change (no undo step, no value pinned)
  const commit = () => {
    if (v !== cur) change({ [prop]: toCss(v) }, label);
    else if (previewed.current) cancelPreview();
    previewed.current = false;
  };
  return (
    <Row label={label}>
      <span className="ed-inline ed-slider" {...(onActive ? { onPointerEnter: () => set('over', true), onPointerLeave: () => set('over', false), onFocus: () => set('focus', true), onBlur: () => set('focus', false), onPointerDown: () => set('drag', true) } : {})}>
        <input
          type="range"
          min={min}
          max={max}
          value={v}
          aria-label={label}
          onChange={(e) => {
            setV(Number(e.target.value));
            previewed.current = true;
            preview({ [prop]: toCss(Number(e.target.value)) });
          }}
          onPointerUp={() => {
            commit();
            if (use.current.drag) set('drag', false);
          }}
          onLostPointerCapture={() => {
            // a drag that ended without a release (taken away by the browser): its values are not kept
            if (previewed.current) {
              previewed.current = false;
              setV(cur);
              cancelPreview();
            }
            if (use.current.drag) set('drag', false);
          }}
          onKeyUp={commit}
        />
        <span className="hint ed-val">
          {v}
          {suffix}
        </span>
        {revert && <RevertBtn onClick={revert.onClick} disabled={!revert.can} />}
      </span>
    </Row>
  );
}
/**
 * A colour, or (with `gradient`: where CSS can paint one there) a gradient of two or three colours. Picking a solid
 * colour again takes the gradient away.
 */
function ColorRow({ label, prop, val, change, preview, clear, gradient, note, fit, extra, keepPicture }: { label: string; prop: string; val: (p: string) => string; change: Change; preview: Preview; clear?: boolean; gradient?: GradientUse; note?: string; fit?: Patch; extra?: JSX.Element; /** A background: its picture, as the layer kept on top of a new gradient (stored first when it has to be). */ keepPicture?: () => Promise<string | undefined> }) {
  const hex = toHex(val(prop));
  const none = transparent(val(prop));
  // how strong the colour is (a 60% black over a green button reads as dark green, not black)
  const g = gradient ? currentGradient(gradient, val) : null;
  // a gradient's strength: its strongest colour (the opacity slider fades all its colours together)
  const gStrength = g ? Math.max(0, ...g.stops.map((c) => (transparent(c) ? 0 : hexOf(c).alpha))) || 1 : 1;
  const strength = g ? gStrength : none ? 1 : alphaOf(val(prop));
  const [a, setA] = useState(strength);
  useEffect(() => setA(strength), [strength]);
  // a text gradient spans the words, not a box far wider than them (fit: sized to the words)
  const gp = (n: Gradient | null, under?: string): Patch => ({ ...gradientPatch(gradient!, n, gradient === 'border' ? borderFill(val) : undefined, gradient === 'background' ? (under ?? val('background-image')) : undefined),...(gradient === 'text' ? (n && fit ? fit : NO_FIT) : {}) });
  // a colour picked keeps the strength it had (a fresh colour where there was none is solid)
  const solid = (v: string): Patch => ({ [prop]: strength < 1 ? rgba(v, strength) : v, ...(g && gradient ? gp(null) : {}) });
  // a gradient: each colour faded in proportion (the ones that differ in strength keep differing; see-through stays so)
  const withStrength = (s: number): Patch =>
    g
      ? gp({ ...g, stops: g.stops.map((c) => (transparent(c) ? c : withAlpha(hexOf(c).hex, Math.round(Math.min(1, (hexOf(c).alpha / gStrength) * s) * 1000) / 1000))) })
      : { [prop]: s >= 0.995 ? hex : rgba(hex, s) };
  const cancelPreview = useContext(CancelPreview);
  // the strength is kept only when it changed (a click or a Tab onto the slider is no change)
  const keepStrength = () => {
    if (Math.round(a * 100) !== Math.round(strength * 100)) change(withStrength(a), `${label} opacity`);
    else cancelPreview();
  };
  return (
    <>
      <Row label={label}>
        <span className="ed-inline">
          <Paint
            label={label}
            colour={val(prop)}
            none={none}
            g={g}
            onPreview={(v) => preview(solid(v))}
            onCommit={(v) => change(solid(v), label)}
            grad={
              gradient
                ? {
                    note,
                    // a picture there stays on top: the gradient is only the box's background behind it
                    toGradient: () => void (keepPicture ? keepPicture() : Promise.resolve(undefined)).then((under) => change(gp(startGradient(none ? '' : hex), under), `${label} gradient`)),
                    // back to one colour: the gradient's first
                    toSolid: () => change({ ...gp(null), [prop]: firstColour(g) ?? hex }, `${label}: solid colour`),
                    onPreview: (n) => preview(gp(n)),
                    onChange: (n, what) => change(gp(n), `${label} gradient ${what}`),
                  }
                : undefined
            }
          />
          {extra}
          {clear && (g || !none) && (
            // a gradient goes too (Clear: nothing drawn there at all)
            <button className="ed-chip" onClick={(e) => (e.preventDefault(), change({ [prop]: 'transparent', ...(g && gradient ? gp(null) : {}) }, `No ${label.toLowerCase()}`))} title={`No ${label.toLowerCase()}`}>
              Clear
            </button>
          )}
        </span>
      </Row>
      {/* a background's strength: shown (and changed) so a see-through colour is not mistaken for a solid one */}
      {clear && (g || !none) && (
        <Row label={g ? 'Gradient opacity' : 'Colour opacity'}>
          <span className="ed-inline ed-slider">
            <input type="range" min={0} max={100} value={Math.round(a * 100)} aria-label={`${label} opacity`} onChange={(e) => { const s = Number(e.target.value) / 100; setA(s); preview(withStrength(s)); }} onPointerUp={keepStrength} onKeyUp={keepStrength} />
            <span className="hint ed-val">{Math.round(a * 100)}%</span>
            <RevertBtn
              title="Back to 100%"
              disabled={a >= 0.995}
              onClick={() => {
                setA(1);
                change(withStrength(1), `${label} opacity 100%`);
              }}
            />
          </span>
        </Row>
      )}
    </>
  );
}

const NO_FIT: Patch = { 'background-size': null, 'background-repeat': null, 'background-position': null };
/** Sizes a text gradient to the words when they are much narrower than the box (where they sit in it: its alignment). */
const textFit = (info: SelectionInfo, val: (p: string) => string): Patch | undefined => {
  if (!info.textWidth) return undefined;
  const a = val('text-align');
  return { 'background-size': `${info.textWidth}px 100%`, 'background-repeat': 'no-repeat', 'background-position': /center/.test(a) ? 'center' : /right|end/.test(a) ? 'right' : 'left' };
};

/** A gradient to start from one colour (or a pleasant default when there is none). */
const startGradient = (hex: string): Gradient => {
  const a = hex && hex !== '#ffffff' ? hex : '#7a5ea8';
  return { kind: 'linear', angle: 135, stops: [a, partnerOf(a)] };
};

/** A gradient's first colour that draws something (going back to one colour starts from it). */
const firstColour = (g: Gradient | null | undefined): string | undefined => g?.stops.find((c) => !transparent(c)) ?? undefined;

/** Says "close any picker or gradient popup" (a new selection: what was open was for the one before). */
const CLOSE_POPS = 'ww-close-pops';
const closePops = () => window.dispatchEvent(new Event(CLOSE_POPS));

/** The colour picker's look in the side panel: once, in the panel's own document (themed by styles.css). */
let popStyled = false;
const stylePops = () => {
  if (popStyled) return;
  popStyled = true;
  const st = document.createElement('style');
  st.textContent = POP_STYLE;
  document.head.append(st);
};

/** What the swatch shows: the colour or the gradient over a checked ground (a see-through part shows as such). */
const swatchFill = (colour: string, none: boolean | undefined, g: Gradient | null | undefined) => (g ? `${gradientCss(g)}, ${CHECKED}` : none || !colour ? CHECKED : `linear-gradient(${colour}, ${colour}), ${CHECKED}`);

interface PaintGradient {
  toGradient: () => void;
  toSolid: () => void;
  onPreview: (g: Gradient) => void;
  onChange: (g: Gradient, what: string) => void;
  disabled?: boolean;
  note?: string;
  /** The gradient popup's title (else worked out from the label). */
  title?: string;
}

/**
 * One colour control: a swatch showing what is there (a colour, a gradient, or nothing), which opens Web Whimsy's own
 * colour picker right under it (its hex on the line under the picker), or for a gradient the gradient popup; and the
 * switch between the two ("Gradient" / "Solid colour"). A picked colour shows while it is picked and is kept once,
 * when the picker closes; a gradient's changes are kept as they are made.
 */
function Paint({ label, colour, none, g, disabled, onPreview, onCommit, grad, allowNone, restore }: { label: string; colour: string; none?: boolean; g?: Gradient | null; disabled?: boolean; onPreview: (hex: string) => void; onCommit: (hex: string) => void; grad?: PaintGradient; /** The picker offers see-through ("transparent") too. */ allowNone?: boolean; /** Puts back what was there before the picker opened, for previews that are not the page's (else the page shows its kept edits again). */ restore?: () => void }) {
  const swatch = useRef<HTMLButtonElement>(null);
  const pop = useRef<ColourPop | null>(null);
  const [picking, setPicking] = useState(false);
  const [gOpen, setGOpen] = useState(false);
  /** The colour being picked, then the one picked until the page's own value comes back (no jump to the old one). */
  const [held, setHeld] = useState<string | null>(null);
  useEffect(() => setHeld(null), [colour, g ? gradientCss(g) : '']); // eslint-disable-line react-hooks/exhaustive-deps
  const cancelPreview = useContext(CancelPreview);
  const putBack = restore ?? cancelPreview;
  /** Colours picked are shown (on the page), not kept yet. */
  const previewed = useRef(false);
  const dropShown = () => {
    if (previewed.current) putBack();
    previewed.current = false;
  };
  // a new selection, or this row going away: an open picker keeps its colour (for the element it was opened for).
  // Before the editor's own clean-up when Edit Mode closes (a layout effect's runs first), so the colour is saved with
  // the rest and is in the version made on leaving
  useLayoutEffect(() => {
    const close = () => {
      pop.current?.close(true);
      setGOpen(false);
    };
    window.addEventListener(CLOSE_POPS, close);
    return () => {
      window.removeEventListener(CLOSE_POPS, close);
      pop.current?.close(true);
    };
  }, []);
  const openPicker = () => {
    const el = swatch.current;
    if (!el) return;
    stylePops();
    setPicking(true);
    pop.current = colourPop({
      start: toHex(none ? '#ffffff' : colour),
      ...(none ? { none: true } : {}),
      anchor: () => swatch.current,
      ignore: el,
      host: document.body,
      label,
      ...(allowNone ? { transparent: true } : {}),
      onInput: (hex) => {
        previewed.current = true;
        setHeld(hex);
        onPreview(hex);
      },
      // Esc: the page shows the kept value again, exactly (also none or see-through, which have no hex)
      onCancel: dropShown,
      onClose: (hex) => {
        pop.current = null;
        setPicking(false);
        if (hex) {
          previewed.current = false;
          onCommit(hex);
        } else {
          setHeld(null);
          dropShown(); // also a colour changed and changed back
        }
      },
    });
  };
  const click = () => {
    if (g) return setGOpen((o) => !o);
    if (pop.current) return pop.current.close(true);
    openPicker();
  };
  const name = g ? `${label}: gradient. Edit it` : none ? `${label}: none. Pick a colour` : `${label}: pick a colour`;
  return (
    <>
      <button ref={swatch} type="button" className={picking || (g && gOpen) ? 'ed-paint-sw open' : 'ed-paint-sw'} style={{ background: held && !g ? swatchFill(held, false, null) : swatchFill(colour, none, g) }} disabled={disabled} aria-label={name} title={name} aria-expanded={picking || (!!g && gOpen)} onClick={(e) => (e.preventDefault(), click())} />
      {grad && (
        <GradientToggle
          on={!!g}
          label={label}
          dot={firstColour(g)}
          disabled={disabled || grad.disabled}
          onToggle={() => {
            pop.current?.close(false);
            if (g) {
              setGOpen(false);
              grad.toSolid();
            } else {
              setGOpen(true); // the gradient popup opens as soon as the gradient is there
              grad.toGradient();
            }
          }}
        />
      )}
      {g && gOpen && grad && swatch.current && <GradientPop anchor={swatch.current} g={g} label={label} title={grad.title} note={grad.note} onPreview={grad.onPreview} onChange={grad.onChange} onClose={() => setGOpen(false)} />}
    </>
  );
}

/** How wide the gradient popup gets at most (it spans the editor in a narrow panel). */
const GPOP_MAX = 520;

/**
 * The gradient editor in a popup under its swatch: the colour bar, reverse and direction. It sits in the editor's own
 * layout (absolutely placed under its row), so it scrolls with the row it belongs to and nothing in the panel moves.
 * A press outside it, Esc, Done, or the swatch again closes it.
 */
function GradientPop({ anchor, g, label, title, note, onPreview, onChange, onClose }: { anchor: HTMLElement; g: Gradient; label: string; title?: string; note?: string; onPreview: (g: Gradient) => void; onChange: (g: Gradient, what: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // where it lives: the nearest place marked for it (the SVG dialog's scrolling body), else the editor
  const host = (anchor.closest('[data-pop-host]') as HTMLElement | null) ?? (anchor.closest('.editor') as HTMLElement | null) ?? document.body;
  /** Under its row, as wide as the editor allows, its tip pointing at the swatch. */
  const place = () => {
    const el = box.current;
    if (!el) return;
    const h = host.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const w = Math.min(h.width, GPOP_MAX);
    const mid = a.left + a.width / 2 - h.left;
    const left = Math.min(Math.max(0, mid - 48), Math.max(0, h.width - w));
    el.style.width = `${Math.round(w)}px`;
    el.style.left = `${Math.round(left + host.scrollLeft)}px`;
    el.style.top = `${Math.round(a.bottom - h.top + host.scrollTop + 10)}px`;
    el.style.setProperty('--tip', `${Math.round(Math.min(w - 16, Math.max(16, mid - left)))}px`);
  };
  // again after every render (a row above it may have come or gone)
  useLayoutEffect(place);
  useLayoutEffect(() => {
    // the editor changing size (the panel resized, a card opened above) moves its row
    const seen = new ResizeObserver(() => place());
    seen.observe(host);
    window.addEventListener('resize', place);
    const outside = (e: Event) => {
      const path = e.composedPath();
      if (!box.current || path.includes(box.current) || path.includes(anchor)) return;
      // a press on a scrollbar scrolls; it does not close it
      const t = e.target as HTMLElement;
      if (t instanceof HTMLElement && (e as PointerEvent).offsetX > t.clientWidth && t.scrollHeight > t.clientHeight) return;
      closeRef.current();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      closeRef.current();
      anchor.focus();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', esc);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', esc);
    };
  }, [anchor]); // eslint-disable-line react-hooks/exhaustive-deps
  // in the editor (its styles reach the popup's controls, and it scrolls with it)
  return createPortal(
    <div ref={box} className="ed-gpop" role="dialog" aria-label={`${label} gradient`}>
      <div className="ed-gpop-head">
        <strong>{title ?? (/gradient/i.test(label) ? label : `${label.replace(/ colour$/i, '')} gradient`)}</strong>
        <button className="ed-chip" onClick={() => (closeRef.current(), anchor.focus())}>
          Done
        </button>
      </div>
      <GradientEditor g={g} label={label} note={note} onPreview={onPreview} onChange={onChange} />
    </div>,
    host,
  );
}

function GradientToggle({ on, label, onToggle, disabled, dot }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean; dot?: string }) {
  return (
    <button className={on ? 'ed-chip ed-grad-toggle on' : 'ed-chip ed-grad-toggle'} aria-pressed={on} disabled={disabled} title={on ? `Make the ${label.toLowerCase()} one colour again` : `Use a gradient for the ${label.toLowerCase()}`} onClick={(e) => (e.preventDefault(), onToggle())}>
      {/* Gradient: a little gradient; Solid colour: the colour it would become */}
      <span className="ed-grad-swatch" aria-hidden="true" style={on && dot ? { background: dot } : undefined} />
      {on ? 'Solid colour' : 'Gradient'}
    </button>
  );
}

/** The shared colour bar (src/shared/gradientTrack.ts): circles to place, pick, add and take away colours. */
function GradientTrackView({ g, label, onPreview, onChange }: { g: Gradient; label: string; onPreview: (g: Gradient) => void; onChange: (g: Gradient, what: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<GradientTrack | null>(null);
  const handlers = { onPreview, onChange };
  useEffect(() => {
    track.current = gradientTrack(g, handlers, label);
    box.current?.append(track.current.el);
    return () => {
      track.current?.el.remove();
      track.current = null;
    };
  }, [label]); // eslint-disable-line react-hooks/exhaustive-deps
  track.current?.handle(handlers);
  const key = gradientCss(g);
  useEffect(() => track.current?.set(g), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} />;
}

/** A gradient's colours (2 to 4, each placed along it) and its direction. */
function GradientEditor({ g, label, note, onPreview, onChange }: { g: Gradient; label: string; note?: string; onPreview: (g: Gradient) => void; onChange: (g: Gradient, what: string) => void }) {
  const dir = g.kind === 'radial' ? 'radial' : String(Math.round(g.angle));
  const known = dir === 'radial' || GRADIENT_DIRECTIONS.some(([a]) => String(a) === dir);
  return (
    <div className="ed-grad" role="group" aria-label={`${label} gradient`}>
      <GradientTrackView g={g} label={`${label} gradient`} onPreview={onPreview} onChange={onChange} />
      <div className="ed-grad-row">
        <button className="ed-grad-btn" title="Swap the colours around" aria-label="Reverse the gradient" onClick={() => onChange(reverseGradient(g), 'reversed')}>
          ⇄
        </button>
        <select aria-label={`${label} gradient direction`} value={known ? dir : ''} onChange={(e) => onChange(e.target.value === 'radial' ? { ...g, kind: 'radial' } : { ...g, kind: 'linear', angle: Number(e.target.value) }, 'direction')}>
          {!known && <option value="">{dir}°</option>}
          {GRADIENT_DIRECTIONS.map(([a, n]) => (
            <option key={a} value={String(a)}>
              {n}
            </option>
          ))}
          <option value="radial">From the centre</option>
        </select>
      </div>
      {note && <p className="hint">{note}</p>}
    </div>
  );
}
/** Padding or margin: a box for each side; connected (the chain), a value typed in any one sets all four. */
function BoxRow({ label, prop, val, change }: { label: string; prop: 'padding' | 'margin'; val: (p: string) => string; change: Change }) {
  // in the order people read them, each with its small label
  const sides = ['left', 'right', 'top', 'bottom'];
  const key = `ww.box-link.${prop}`;
  const [linked, setLinked] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const on = !linked;
    setLinked(on);
    try {
      localStorage.setItem(key, on ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  const set = (side: string, n: number) =>
    linked ? change(Object.fromEntries(sides.map((x) => [`${prop}-${x}`, `${n}px`])), `${label} (all sides)`) : change({ [`${prop}-${side}`]: `${n}px` }, `${label} ${side}`);
  return (
    <Row label={label}>
      <span className="ed-inline ed-box4">
        {sides.map((x) => (
          <label key={x} className="ed-side">
            <span className="ed-side-label">{x[0].toUpperCase() + x.slice(1)}</span>
            <SideInput side={linked ? `${label} ${x} (all sides together)` : `${label} ${x}`} value={px(val(`${prop}-${x}`))} onCommit={(n) => set(x, n)} />
          </label>
        ))}
        <button type="button" className={linked ? 'ed-link-btn on' : 'ed-link-btn'} aria-pressed={linked} aria-label={`${label}: all sides together`} title={linked ? 'Connected: a value typed in any side sets all four. Click to set each side on its own' : 'Connect the sides: a value typed in any one sets all four'} onClick={toggle}>
          {/* a sideways chain: its two links joined (connected), or apart (each side on its own) */}
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={linked ? 'M9 17H7A5 5 0 0 1 7 7h2' : 'M8 17H7A5 5 0 0 1 7 7h1'} />
            <path d={linked ? 'M15 7h2a5 5 0 1 1 0 10h-2' : 'M16 7h1a5 5 0 1 1 0 10h-1'} />
            {linked && <path d="M8 12h8" />}
          </svg>
        </button>
      </span>
    </Row>
  );
}
function SideInput({ side, value, onCommit }: { side: string; value: string; onCommit: (n: number) => void }) {
  const [d, setD] = useState(value);
  useEffect(() => setD(value), [value]);
  const commit = () => d !== value && d !== '' && Number.isFinite(Number(d)) && onCommit(Number(d));
  return <input className="ed-num small" type="number" title={side} aria-label={side} value={d} onChange={(e) => setD(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}
function TranslateRow({ val, change }: { val: (p: string) => string; change: Change }) {
  const t = val('translate');
  const [x, y] = !t || t === 'none' ? [0, 0] : t.split(/\s+/).map((n) => parseFloat(n) || 0);
  return (
    <Row label="Offset">
      <span className="ed-inline">
        <SideInput side="Left / right (px)" value={String(Math.round(x ?? 0))} onCommit={(n) => change({ translate: `${n}px ${Math.round(y ?? 0)}px` }, 'Move')} />
        <SideInput side="Up / down (px)" value={String(Math.round(y ?? 0))} onCommit={(n) => change({ translate: `${Math.round(x ?? 0)}px ${n}px` }, 'Move')} />
      </span>
    </Row>
  );
}
function Seg({ value, options, onPick }: { value: string; options: string[]; onPick: (v: string) => void }) {
  return (
    <span className="seg-row ed-seg">
      {options.map((o) => (
        <button key={o} type="button" className={value === o ? 'seg active' : 'seg'} onClick={(e) => (e.preventDefault(), onPick(o))}>
          {o}
        </button>
      ))}
    </span>
  );
}
function TextField({ value, onCommit }: { value: string; onCommit: (t: string) => void }) {
  const [d, setD] = useState(value);
  useEffect(() => setD(value), [value]);
  return <textarea className="ed-text" rows={2} value={d} onChange={(e) => setD(e.target.value)} onBlur={() => d !== value && onCommit(d)} aria-label="Text" />;
}

/** Shrinks a chosen picture, stores it with the extension (this device only) and returns its token. */
async function storePicture(host: string, file: File): Promise<string | undefined> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  let data = '';
  for (const q of [0.85, 0.7, 0.5, 0.35]) {
    data = c.toDataURL('image/webp', q);
    if (data.length < 650_000) break;
  }
  return (await mutate(host, { action: 'saveArt', dataUrl: data, w: c.width, h: c.height })).token;
}

/** The page for the Claude box: its main parts (refs to tree ids, and what a change to each keeps), its look and language. */
type PageOutline = { text: string; refs: Record<string, string>; bases: Record<string, EditBase>; look: string; lang: string };

/** Allow Artwork, shared with the chat: the image model may paint pictures (whether to is the AI's call); without it, it draws them. */
export type ImagesSetting = { allowed: boolean; can: boolean; set: (on: boolean) => void };
type Painting = { can: boolean; on: boolean; checked: boolean; set: (on: boolean) => void };

/** Allow Artwork, as in the chat (the same setting). */
function PaintSwitch({ painting }: { painting: Painting }) {
  return (
    <label className="art-check ed-paint" title={painting.can ? 'Allows the generation of raster artwork, such as detailed illustrations and background images. May use additional credits. Vector graphics remain available when disabled.' : 'Painting pictures uses OpenAI’s image model: add an OpenAI API key in Settings.'}>
      <input type="checkbox" checked={painting.can && painting.checked} disabled={!painting.can} onChange={(e) => painting.set(e.target.checked)} />
      <span>Allow Artwork{!painting.can && <span className="muted-inline"> (needs an OpenAI key in Settings)</span>}</span>
    </label>
  );
}

/** What the box can make an element do, by kind (built-in behaviours: a site's own link, button or field gets none). */
const BEHAVIOUR_IDEAS: Partial<Record<SelectionInfo['kind'], string[]>> = {
  box: ['e.g. make it closable, and keep it closed next time', 'e.g. add a button above it that shows and hides it'],
  section: ['e.g. add a button above it that shows and hides it', 'e.g. make it closable, and keep it closed next time'],
  list: ['e.g. add a button that shows and hides this list', 'e.g. add a checklist under it that remembers what I tick'],
  heading: ['e.g. add a countdown to Friday under it', 'e.g. a greeting under it that changes with the time of day'],
  text: ['e.g. add a button under it that copies this text', 'e.g. add a little note under it I can write in'],
};

/**
 * Now and then (about one selection in three, the same each time for the same one), the box's example is something it
 * can make the selection do instead of a new look: so people find out it can, without anything new in the panel.
 */
function behaviourIdea(info: SelectionInfo): string | undefined {
  const ideas = info.multi ? undefined : BEHAVIOUR_IDEAS[info.kind];
  if (!ideas) return undefined;
  const h = [...info.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return h % 3 === 0 ? ideas[(h >>> 2) % ideas.length] : undefined;
}

/** What applying an answer did: what could not be done, what was added (edit ids), and what was changed. */
type ClaudeDone = { refused: string[]; added: string[]; changed: string; touched: string[] };

/**
 * What an answer changed, for the conversation: in words for Claude (each target, by ref and name, with its
 * declarations), and the elements by tree id, to show Claude again on a follow-up.
 */
function changedBy(plan: ClaudePlan, ctx: { refs: Record<string, EditBase>; places: Record<string, string> }): { changed: string; touched: string[] } {
  const parts: string[] = [];
  const touched = new Set<string>();
  for (const c of plan.changes) {
    const css = Object.entries(c.css).map(([k, v]) => `${k}: ${v.slice(0, 60)}`).join('; ');
    const name = c.target === 'selection' ? 'the selection' : `${c.target} (${ctx.refs[c.target]?.label ?? c.target})`;
    parts.push(`${name}${c.state === 'normal' ? '' : ` while ${c.state === 'hover' ? 'pointed at' : 'focused'}`}: ${css || 'its manual styles cleared'}`);
    const id = /^e(\d+)$/.exec(c.target)?.[1] ?? ctx.places[c.target];
    if (id) touched.add(id);
  }
  const s = plan.selection;
  if (s.picture) parts.push(`the selection: a picture as its ${s.picture.as}`);
  if (s.text) parts.push(`the selection's words: "${s.text.slice(0, 80)}"`);
  if (s.move) parts.push(`the selection: moved ${s.move.position} ${s.move.to}`);
  if (s.behavior) parts.push(`the selection: a ${String(s.behavior.type)} behaviour`);
  return { changed: parts.join(' | ').slice(0, 1500), touched: [...touched] };
}

/** Something can be added next to the selection: one element (or all like it), not the page or a decoration. */
function canPlaceNext(info: SelectionInfo | null): boolean {
  if (!info || info.pseudo || info.kind === 'page') return false;
  return info.multi ? !!info.multi.group : info.caps.add;
}

/** What a message was about, kept with it ("Button "Sign in"", "all 21 like "Tab"", "the page"). */
function aboutOf(info: SelectionInfo | null): string {
  if (!info) return 'the page';
  if (info.multi?.group) return `all ${info.multi.count} like "${info.label}"`;
  return info.multi ? `${info.multi.count} picked together` : info.label;
}

/** What the Claude box's card says it is about. */
/** What the box works on, in the card's corner: the selection (nothing when none is selected: it then works on whatever is asked). */
function claudeHint(info: SelectionInfo | null): string | undefined {
  if (!info) return 'select something first';
  if (info.multi?.group) return `all ${info.multi.count} like this`;
  return info.multi ? `${info.multi.count} selected` : 'this element';
}

/**
 * Claude's rules and animations, merged into each target's own edit: a rule replaces the one with the same selector
 * (no declarations: it goes), an animation the one with the same name (no frames: it goes). Targets: the selection
 * (each selected element), the page, every one like it, a ref. Returns the edits and the selection's bases (their ids
 * learned as they go).
 */
function withRules(list: VisualEdit[], plan: ClaudePlan, tokens: Record<string, string>, selBases: EditBase[], bases: Record<string, EditBase>, pseudo: boolean, refused: string[]): { next: VisualEdit[]; selBases: EditBase[] } {
  let next = list;
  const targets = [...new Set([...(plan.rules ?? []).map((r) => r.target), ...(plan.keyframes ?? []).map((k) => k.target)])];
  const merge = (b: EditBase, target: string): EditBase => {
    const old = b.editId ? next.find((e) => e.id === b.editId) : undefined;
    let rules = [...(old?.rules ?? [])];
    for (const r of planRules((plan.rules ?? []).filter((x) => x.target === target), tokens)) {
      rules = rules.filter((x) => x.selector !== r.selector);
      if (!r.drop) rules.push({ selector: r.selector, css: r.css });
    }
    let frames = [...(old?.keyframes ?? [])];
    for (const k of (plan.keyframes ?? []).filter((x) => x.target === target)) {
      frames = frames.filter((x) => x.name !== k.name);
      const made = k.frames.trim() ? cleanKeyframes([{ name: k.name, frames: k.frames }]) : [];
      if (made.length) frames.push(made[0]);
      else if (k.frames.trim()) refused.push(`The animation "${k.name}" could not be used.`);
    }
    const u = upsertEdit(next, b, {}, { rules: rules.length ? rules : null, keyframes: frames.length ? frames : null, by: 'claude' });
    next = u.edits;
    // the latest change wins: what Claude's rule for the element in a look sets is taken out of the panel's changes
    // for that look (a shorthand takes its parts: background takes background-color)
    let id = u.editId;
    const made = next.find((e) => e.id === id);
    for (const r of planRules((plan.rules ?? []).filter((x) => x.target === target), tokens)) {
      const look = r.drop ? null : ownRuleFor(r.selector);
      if (!look || !made) continue;
      const set = (look === 'normal' ? made.css : made[look]) ?? {};
      const covered = Object.keys(set).filter((k) => Object.keys(r.css).some((q) => k === q || k.startsWith(`${q}-`) || q.startsWith(`${k}-`)));
      if (!covered.length) continue;
      const v = upsertEdit(next, { ...b, editId: id }, Object.fromEntries(covered.map((k) => [k, null])), { ...(look === 'normal' ? {} : { slot: look }), by: 'claude' });
      next = v.edits;
      id = v.editId;
    }
    return { ...b, editId: id };
  };
  let sel = selBases;
  for (const t of targets) {
    if (t === 'selection') {
      if (pseudo) refused.push('A decoration cannot have rules of its own: select the element that draws it.');
      else sel = sel.map((b) => merge(b, t));
    } else if (bases[t]) bases[t] = merge(bases[t], t);
    else refused.push(`${t} is not on the page now, so its rules were not added.`);
  }
  return { next, selBases: sel };
}

/** What the page answers for the Claude box: lookups, screenshots, and holding the selection while Claude works. */
export interface PageLook {
  lookup: (name: string, input: Record<string, unknown>) => Promise<{ text: string; refs?: Record<string, EditBase>; shot?: ShotArea }>;
  /** A screenshot of what the page got ready (the editor's marks hidden meanwhile): base64 JPEG, or why not. */
  shoot: (input: Record<string, unknown>) => Promise<{ text: string; image?: string }>;
  /** The user drags over part of the page: that part, as base64 JPEG (null: cancelled), or why not. */
  snip: () => Promise<{ text: string; image?: string } | null>;
  hold: (on: boolean) => void;
  /** Ends a snip in progress (Esc pressed in the panel). */
  cancelSnip: () => void;
}
type ShotArea = { x: number; y: number; w: number; h: number; dpr: number; fine: boolean };

/** "12.3k" for a token count. */
const kTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));

/**
 * The Claude box (docs/spec-claude-box.md): one request changes what is selected, adds new elements, or both; Claude
 * decides from the words. Claude looks at the page as much as it needs (lookups and screenshots the page answers),
 * answers, sees the result and may fix it; the selection stays as it is meanwhile. One conversation while Edit Mode is
 * open on this page, whatever is selected (each message keeps what it was about and the tokens it used); it is always
 * shown, and each request sends it along. Nothing is stored.
 */
function ClaudeBox({ tabId, swapPicture, info, host, page, turns, setTurns, painting, askContext, getOutline, getEdits, onPlan, onScript, theme, look }: {
  /** The tab Edit Mode is on (pictures are drawn and changed with its page open). */
  tabId: number;
  /** Puts a changed drawing in the old one's place wherever the edits show it; false when they do not. */
  swapPicture: (from: string, to: string) => boolean;
  info: SelectionInfo | null;
  host: string;
  /** The page Edit Mode is on: an answer for another page (or after Edit Mode closed) is not applied. */
  page: string;
  /** The conversation on this page. */
  turns: ClaudeTurn[];
  setTurns: React.Dispatch<React.SetStateAction<ClaudeTurn[]>>;
  painting: Painting;
  askContext: (want: AiContextKind[], ids?: string[]) => Promise<AiContext>;
  getOutline: () => Promise<PageOutline | null>;
  getEdits: () => VisualEdit[];
  /** Applies an answer to the selection; returns what could not be done, was added, was changed. */
  onPlan: (plan: ClaudePlan, ctx: { refs: Record<string, EditBase>; places: Record<string, string>; names: Record<string, string>; tokens: Record<string, string>; label: string }) => ClaudeDone;
  /** Saves the theme's script as the answer gave it (null: removed); returns why not, or ''. */
  onScript: (script: ScriptSaid) => Promise<string>;
  /** The theme the edits are saved on (its script is shown to the AI); null until the first change makes one. */
  theme: { host: string; id: string } | null;
  look: PageLook;
}) {
  const mine = turns;
  const [text, setText] = useState('');
  // Edit Mode's own designer and illustrator (Settings has them too): shown here, and changed here
  const [ai, setAi] = useState<EditorAi>(DEFAULT_EDITOR_AI);
  useEffect(() => {
    const read = () => void getSettings().then((s) => setAi(s.editor), () => undefined);
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, []);
  const chooseAi = (patch: Partial<EditorAi>) => {
    setAi((cur) => ({ ...cur, ...patch }));
    void saveEditorAi(patch);
  };
  const box = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState('');
  /** Tokens the request in progress used so far. */
  const [spent, setSpent] = useState(0);
  /** What Claude is doing right now, in its own few words (shown in its bubble while it works), and the request. */
  const [doing, setDoing] = useState('');
  const [asking, setAsking] = useState<{ request: string; about: string } | null>(null);
  const stopRef = useRef(false);
  /** A request is under way from its first moment (state follows a render later: a second press must not start another). */
  const going = useRef(false);
  /** The request in progress (each of its steps): Stop and closing Edit Mode cancel it in the background. */
  const requestRef = useRef('');
  const cancelRequest = () => {
    if (requestRef.current) void chrome.runtime.sendMessage({ type: 'ww:cancel', requestId: requestRef.current }).catch(() => undefined);
  };
  const pageRef = useRef(page);
  pageRef.current = page;
  // an answer after the first is applied with what the panel knows then (the edits the first one made)
  const planRef = useRef(onPlan);
  planRef.current = onPlan;
  const scriptRef = useRef(onScript);
  scriptRef.current = onScript;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  /** The turn whose "This needs Interactive Effects" card was closed with No thanks. */
  const [setupGone, setSetupGone] = useState(-1);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelRequest(); // nothing it answers would be applied: it stops costing at once
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** A request that failed (not kept in the conversation). */
  const [error, setError] = useState('');
  /** Screenshots and snips for the next message (base64 JPEG), and one being taken. */
  const [shots, setShots] = useState<{ id: number; image: string }[]>([]);
  const [taking, setTaking] = useState<'' | 'shot' | 'snip'>('');
  const stop = () => {
    stopRef.current = true;
    setBusy('Stopping');
    setDoing('Stopping');
    cancelRequest();
    // the page stops at once: what was tried goes back, and a permission box still open closes as "Don't allow"
    void look.lookup('interactDone', {}).catch(() => undefined);
  };
  // Claude's own words as it writes them (the background streams its answer)
  useEffect(() => {
    if (!busy) return;
    const onMsg = (m: { type?: string; text?: unknown }) => {
      if (m?.type === 'ww:boxDoing' && typeof m.text === 'string' && !stopRef.current) setDoing(m.text.slice(0, 60));
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, [busy]);
  // Esc in the panel also cancels a snip in progress (the page only hears Esc once it has the focus), as in the chat
  useEffect(() => {
    if (taking !== 'snip') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') look.cancelSnip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [taking]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = async (how: 'shot' | 'snip') => {
    if (taking || shots.length >= MAX_BOX_SHOTS) return;
    setTaking(how);
    setError('');
    try {
      const r = how === 'snip' ? await look.snip() : await look.shoot({ view: true });
      if (!r) return; // cancelled
      if (!r.image) return setError(r.text || 'The screenshot could not be taken.');
      setShots((s) => [...s, { id: Date.now(), image: r.image! }].slice(0, MAX_BOX_SHOTS));
    } finally {
      setTaking('');
    }
  };
  // a new message, an answer or an error: the newest message shows, and the panel stays at the box (applying an answer
  // can change what is above it, so the page would otherwise jump)
  const sent = useRef(false);
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    if (!sent.current || !box.current) return;
    const el = box.current;
    const keep = () => el.scrollIntoView({ block: 'end' });
    keep();
    const f = requestAnimationFrame(() => requestAnimationFrame(keep)); // once the page's answer has changed the panel
    return () => cancelAnimationFrame(f);
  }, [mine.length, error, busy, doing, asking]);
  /** The selection's own rules now, for Claude (it answers with the complete set). */
  const rulesNow = (): string => {
    const own = getEdits().find((e) => e.id === info?.editId);
    const rules = (own?.rules ?? []).map((r) => `${r.selector} { ${Object.entries(r.css).map(([k, v]) => `${k}: ${v}`).join('; ')} }`);
    const frames = (own?.keyframes ?? []).map((k) => `@keyframes ${k.name} { ${k.frames.map((f) => `${f.at} { ${Object.entries(f.css).map(([p, v]) => `${p}: ${v}`).join('; ')} }`).join(' ')} }`);
    return [...rules, ...frames].join('\n');
  };
  const go = async (carryOn?: string) => {
    const prompt = (carryOn ?? text).trim();
    if (!prompt || busy || going.current || (!info && carryOn === undefined)) return;
    going.current = true;
    // 3. (the turn's own name: what it used is written on this turn, whichever is the latest by then)
    const turnId = crypto.randomUUID();
    let meter: { id?: string } | null = null;
    setBusy('Looking');
    setDoing('Looking at the selection');
    setSpent(0);
    setError('');
    if (carryOn === undefined) setText('');
    const attached = shots.map((s) => s.image);
    setShots([]);
    setAsking({ request: prompt, about: aboutOf(info) });
    sent.current = true;
    stopRef.current = false;
    const askedOn = page;
    const about = aboutOf(info);
    if (info) look.hold(true);
    const tokens = { in: 0, out: 0 };
    const all: ClaudeDone = { refused: [], added: [], changed: '', touched: [] };
    let reply = '';
    let notes: string[] = [];
    let applied = 0;
    let needsJavascript = false;
    /** The turn as it went (failed: after some of it was applied, so what was done is kept with why it ended). */
    const record = (failed = '') => {
      setTurns((list) => [
        ...list,
        {
          id: turnId,
          request: prompt,
          about,
          reply: failed ? `${reply ? `${reply} ` : ''}It could not finish: ${failed}` : (stopRef.current ? `Stopped. ${reply}`.trim() : reply) || (applied ? 'Done.' : 'Nothing was changed.'),
          limits: notes.join(' '),
          added: all.added,
          changed: all.changed,
          touched: all.touched,
          tokens,
          ...(needsJavascript ? { needsJavascript: true } : {}),
        },
      ]);
    };
    try {
      // (what this request uses, read from the account's own count as a chat request's is: background, creditMeter.
      // Read before anything is asked of the AI)
      meter = OWN_KEYS ? null : await ask<{ id?: string }>({ type: 'ww:credits:begin' }).catch(() => null);
      // the page's parts (to place new elements and name parts to change); the selection's outline and a picture of
      // it; and what this conversation changed before, as it looks now ("they still do not match"). Stop is heard
      // after each (this can take a while): nothing is asked then
      const earlier = followUpLook(mine);
      const outline = await getOutline();
      if (stopRef.current) return record();
      const around = earlier.ids.length ? await askContext([], earlier.ids) : ({ text: '', refs: {} } as AiContext);
      if (stopRef.current) return record();
      const selOutline = info ? await look.lookup('outline', {}) : null;
      if (stopRef.current) return record();
      const first = info ? await look.shoot({}) : null;
      if (stopRef.current) return record();
      let refs: Record<string, EditBase> = { ...(outline?.bases ?? {}), ...around.refs, ...(selOutline?.refs ?? {}) };
      const places = outline?.refs ?? {};
      let conversation = mine.length ? conversationText(mine, getEdits()) : null;
      requestRef.current = crypto.randomUUID();
      const request = {
        type: 'ww:claude' as const,
        requestId: requestRef.current,
        prompt,
        ...(info
          ? {
              el: { ...info, similarCount: info.similar?.count ?? 0, parents: (info.crumbs ?? []).slice(-3).reverse().map((c) => c.label) },
              added: !!info.added,
              canRewrite: info.caps.text && !info.multi,
              canDecorate: !!info.freeDecorations?.length,
              canPlaceNext: canPlaceNext(info),
              selOutline: selOutline?.text,
              selRules: rulesNow(),
              ...(first?.image ? { shot: first.image } : {}),
            }
          : {}),
        ...(outline ? { outline: outline.text, look: outline.look, lang: outline.lang } : {}),
        today: new Date().toString(),
        paint: painting.on,
        // Interactive Effects, as in the chat: unticked for this website, no script is written; "Use site's own code" is Advanced mode's
        ...(interactiveOn(host) ? {} : { javascript: false }),
        ...(readChatMode() === 'advanced' && siteCodeOn(host) ? { siteCode: true } : {}),
        ...(attached.length ? { attached } : {}),
        ...(conversation ? { conversation: conversation.text, names: Object.keys(conversation.names) } : {}),
        ...(info?.added ? { addedFor: addedFor(info.editId, turns) } : {}),
        ...(around.text ? { context: around.text } : {}),
      };
      /** What Claude looked at already: the same look again is answered without asking the page (it would loop). */
      const seen = new Set<string>();
      /** Every call since its last change, whatever happened between, and every change it made: only something not
       * in here is progress (two steps without any, or a change it already made, end the request). */
      const made = new Set<string>();
      const plans = new Set<string>();
      let repeats = 0;
      /** Pictures painted in this request (Claude saw them), by id: their stored tokens. */
      const painted: Record<string, string> = {};
      setBusy('Thinking');
      setDoing('Thinking');
      /** The theme now (a first change in this request may have made it): its script is shown to the AI. */
      const themeNow = () => (themeRef.current ? { host: themeRef.current.host, designId: themeRef.current.id } : {});
      let res = await ask<ClaudeResponse>({ ...request, ...themeNow(), targets: Object.keys(refs) });
      for (;;) {
        if (res && !res.ok && res.cancelled) break; // stopped: what was applied stays, the reply says it stopped
        if (!res?.ok) throw new Error(res?.error ?? 'Web Whimsy could not do it.');
        tokens.in += res.tokens.in;
        tokens.out += res.tokens.out;
        setSpent(tokens.in + tokens.out);
        const said = [res.plan?.plan, ...res.calls.map((c) => c.input)].map((x) => (x && typeof (x as { doing?: unknown }).doing === 'string' ? String((x as { doing: string }).doing) : '')).find(Boolean);
        if (said) setDoing(said.slice(0, 60));
        if (!alive.current || pageRef.current !== askedOn) return; // Edit Mode closed, or another page: nothing is applied
        if (stopRef.current) break; // stopped while it answered: what it says now is not applied
        const results: { id: string; text: string; image?: string; error?: boolean }[] = [];
        const planKey = res.plan ? JSON.stringify({ ...res.plan.plan, doing: undefined, reply: undefined }) : '';
        if (planKey && plans.has(planKey)) break; // the same change again: it is going round in circles
        if (res.plan) {
          const { plan } = res.plan;
          plans.add(planKey);
          made.clear();
          const found = [plan.limits];
          const drawn = { ...painted, ...(await storeDrawn(host, plan.pictures, found)) };
          if (!alive.current || pageRef.current !== askedOn) return; // closed or moved on while its pictures were stored
          const label = `Web Whimsy: ${prompt.slice(0, 40)}${applied ? ' (fix)' : ''}`;
          const done: ClaudeDone = acts(plan) ? planRef.current(plan, { refs, places, names: conversation?.names ?? {}, tokens: drawn, label }) : { refused: [], added: [], changed: '', touched: [] };
          applied++;
          // the theme's script: saved on the theme, after the edits above (it runs once the user approved it)
          let scriptNote = '';
          if (plan.script !== undefined) {
            const why = await scriptRef.current(plan.script);
            if (!alive.current || pageRef.current !== askedOn) return;
            if (why) done.refused.push(why);
            else done.changed = [done.changed, plan.script ? 'the theme’s script written' : 'the theme’s script removed'].filter(Boolean).join('; ');
            scriptNote = why ? '' : plan.script ? 'The script is saved. It runs once the user approves it, so it does not show in the screenshot yet.' : 'The script was removed.';
          }
          if (plan.needsJavascript) needsJavascript = true;
          all.refused.push(...done.refused);
          all.added.push(...done.added);
          all.touched.push(...done.touched);
          all.changed = [all.changed, done.changed].filter(Boolean).join('; ');
          if (plan.reply) reply = plan.reply;
          notes = [...found, ...done.refused].filter(Boolean);
          if (res.more) {
            // Claude sees what it did: a picture of the selection now, and the names of what it added
            setBusy('Checking');
            await new Promise((r) => setTimeout(r, 250)); // the page applies it
            conversation = conversationText([...mine, { request: prompt, about, reply, limits: '', added: all.added }], getEdits());
            const added = Object.entries(conversation.names).filter(([, id]) => all.added.includes(id)).map(([n]) => n);
            const after = info ? await look.shoot({}) : null;
            results.push({
              id: res.plan.id,
              text: [
                acts(plan) ? 'Applied.' : scriptNote ? '' : 'Nothing was changed.',
                scriptNote,
                done.refused.length ? `Not done: ${done.refused.join(' ')}` : '',
                added.length ? `What you added is named ${added.join(', ')} (change it with update).` : '',
                after?.image ? 'The selection now:' : '',
              ]
                .filter(Boolean)
                .join(' '),
              ...(after?.image ? { image: after.image } : {}),
            });
          }
        }
        let fresh = 0;
        for (const c of res.calls) {
          if (stopRef.current) break; // nothing more is looked at or painted
          const key = `${c.name}|${JSON.stringify({ ...c.input, doing: undefined })}`;
          if (!made.has(key)) {
            made.add(key);
            fresh++;
          }
          // trying the page (hover, focus, scroll, leave) changes what it shows: what was seen before is not current
          if (c.name === 'interact') seen.clear();
          else if (seen.has(key) && !applied) {
            results.push({ id: c.id, text: 'You looked at exactly this already, and nothing has changed since.' });
            continue;
          }
          seen.add(key);
          setBusy(c.name === 'screenshot' ? 'Looking' : 'Reading the page');
          if (c.name === 'paint_picture') {
            setBusy('Painting');
            results.push(await paintCall(c, painted));
            continue;
          }
          if (c.name === 'picture') {
            setBusy(typeof c.input.describe === 'string' ? 'Drawing' : 'Working on the picture');
            const { swapped, ...answer } = await pictureCall(c, painted);
            // (a drawing changed in place is a change that was applied: the turn records it, also if a later step fails)
            if (swapped) {
              applied++;
              all.changed = [all.changed, 'a picture changed'].filter(Boolean).join('; ');
            }
            results.push(answer);
            continue;
          }
          results.push(await runCall(c, places, (r) => (refs = { ...refs, ...r })));
        }
        repeats = res.calls.length && !fresh && !res.plan ? repeats + 1 : 0;
        // done: Claude ended (its last words are the reply), cannot go on, was stopped, or keeps asking the same
        if (!res.more || (!res.calls.length && !res.plan) || stopRef.current || repeats >= 2) {
          if (res.text && (applied || !res.plan)) reply = res.text;
          break;
        }
        setBusy(res.plan ? 'Checking' : 'Thinking');
        res = await ask<ClaudeResponse>({ ...request, ...themeNow(), ...(conversation ? { names: Object.keys(conversation.names) } : {}), targets: Object.keys(refs), transcript: res.transcript, results, known: Object.keys(painted), spent: tokens.in + tokens.out });
      }
      record();
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      // a later step failed after earlier ones changed the page: the turn is kept (what it did can be followed up)
      if (applied) record(why);
      else {
        setError(why);
        setText((t) => t || prompt); // the request comes back to try again
      }
    } finally {
      // done: what Claude tried on the page goes back, and its "pointing here" box goes
      await look.lookup('interactDone', {}).catch(() => undefined);
      look.hold(false);
      setBusy('');
      setDoing('');
      setAsking(null);
      requestRef.current = '';
      going.current = false;
      if (meter?.id) {
        void ask<{ credits?: number | null }>({ type: 'ww:credits:end', id: meter.id })
          .then((r) => {
            const credits = r?.credits;
            if (typeof credits === 'number') setTurns((list) => list.map((t) => (t.id === turnId ? { ...t, credits } : t)));
          })
          .catch(() => undefined);
      }
    }
  };
  /** One lookup Claude asked for, answered by the page (a ref becomes the part's id). */
  const runCall = async (c: { id: string; name: string; input: Record<string, unknown> }, places: Record<string, string>, addRefs: (r: Record<string, EditBase>) => void) => {
    try {
      const ref = typeof c.input.ref === 'string' ? c.input.ref.trim() : '';
      const id = /^r\d+$/.test(ref) ? places[ref] : /^e\d+$/.test(ref) ? ref.slice(1) : undefined;
      if (ref && ref !== 'view' && !id) return { id: c.id, text: `There is no ${ref} on the page now.`, error: true };
      const input = { ...c.input, ...(ref === 'view' ? { view: true } : {}), ...(id ? { id } : {}) };
      if (c.name === 'screenshot') {
        const s = await look.shoot(input);
        return { id: c.id, text: s.text, ...(s.image ? { image: s.image } : {}) };
      }
      const r = await look.lookup(c.name, input);
      if (r.refs) addRefs(r.refs);
      return { id: c.id, text: r.text };
    } catch (e) {
      return { id: c.id, text: `It could not be looked at: ${e instanceof Error ? e.message : String(e)}`, error: true };
    }
  };
  /** picture: the illustrator draws what is described, or a drawing that exists is looked at or changed; the new one is used by its id or its token. */
  const pictureCall = async (c: { id: string; input: Record<string, unknown> }, painted: Record<string, string>): Promise<{ id: string; text: string; error?: boolean; swapped?: boolean }> => {
    const r = await ask<{ id: string; text: string; error?: boolean; token?: string; swap?: { from: string; to: string } } | null>({ type: 'ww:boxPicture', tabId, call: { id: c.id, input: c.input }, ...(interactiveOn(host) ? {} : { javascript: false }) }).catch(() => null);
    if (!r) return { id: c.id, text: 'The picture could not be made: no answer.', error: true };
    // a drawing that was changed: the new one is shown where the old one was, at once
    if (r.swap && r.token) {
      const shown = swapPicture(r.swap.from, r.swap.to);
      for (const [k, v] of Object.entries(painted)) if (v === r.swap.from) painted[k] = r.swap.to;
      return { id: c.id, swapped: shown, text: `${r.text}\n${shown ? 'It is already shown in the old one’s place on what is selected: nothing more is needed for that (no rule, no filter).' : 'The old one is not shown by an edit of the selection (the design’s own stylesheet, or another element, shows it): show the new one with a rule that wins there (the same property, url("' + r.token + '")).'}` };
    }
    const id = typeof c.input.id === 'string' ? c.input.id.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) : '';
    if (r.token && id) painted[id] = r.token;
    return { id: c.id, text: r.token && id ? `${r.text}\nIt is also "${id}": url("picture:${id}") in rules, or by that id for selection.picture or a picture element.` : r.text, ...(r.error ? { error: true } : {}) };
  };
  /** paint_picture: the image model paints it; Claude sees it, and uses it by its id. */
  const paintCall = async (c: { id: string; input: Record<string, unknown> }, painted: Record<string, string>) => {
    const id = String(c.input.id ?? '');
    const r = await ask<PaintResponse>({ type: 'ww:paint', id, prompt: String(c.input.prompt ?? ''), shape: c.input.shape, transparent: c.input.transparent, quality: c.input.quality });
    if (!r?.ok) return { id: c.id, text: `It could not be painted: ${r?.error ?? 'no answer'}`, error: true };
    painted[id] = r.token;
    return { id: c.id, text: `Painted "${id}" (${r.w}x${r.h}; transparent parts show grey here). Use it as url("picture:${id}") in rules, or by id for selection.picture or a picture element.`, image: r.image };
  };
  // (it works once something is selected: what is asked is about that, though it may change other parts too. The
  // whole look is the Chat's. Owner, 2026-12-28)
  const placeholder = !info
    ? 'Select something on the page first'
    : mine.length
      ? 'e.g. a bit less, add one more, or make this match'
      : behaviourIdea(info) ?? 'e.g. make it look like parchment, put a little star in its corner, or add a matching button under it';
  return (
    <section className="ed-ask ed-claude" ref={box}>
      {(mine.length > 0 || asking) && (
        <div className="thread ed-thread" ref={log} role="log" aria-label="Conversation with Web Whimsy">
          {mine.map((t, i) => (
            <Fragment key={i}>
              <div className="bubble user">
                {t.about && <div className="ed-chat-about">{t.about}</div>}
                <div>{t.request}</div>
              </div>
              <div className="bubble assistant">
                <div>{t.reply}</div>
                {t.limits && <p className="hint ed-limits">{t.limits}</p>}
                {OWN_KEYS
                  ? t.tokens && (
                      <div className="bubble-foot">
                        <span title="Tokens this request used: read (with the cached ones) and written">{kTokens(t.tokens.in)} in · {kTokens(t.tokens.out)} out</span>
                      </div>
                    )
                  : typeof t.credits === 'number' && (
                      <div className="bubble-foot">
                        <span title="AI credits this request used. What you have left is in Settings, under Account.">{creditWords(t.credits)}</span>
                      </div>
                    )}
              </div>
            </Fragment>
          ))}
          {asking && (
            <>
              <div className="bubble user">
                {asking.about && <div className="ed-chat-about">{asking.about}</div>}
                <div>{asking.request}</div>
              </div>
              <div className="bubble assistant thinking" aria-live="polite">
                <span>
                  {doing || busy}
                  <Dots />
                </span>
                {OWN_KEYS && spent > 0 && <span className="ed-chat-spent">{kTokens(spent)}</span>}
              </div>
            </>
          )}
        </div>
      )}
      {/* as in the chat: part of the last request waits for a script, and Chrome's switch for user scripts is off */}
      {!busy && mine.at(-1)?.needsJavascript && setupGone !== mine.length - 1 && (
        <ScriptSetup onReady={() => void go('Interactive Effects are turned on now. Please add what was waiting for it.')} onDismiss={() => setSetupGone(mine.length - 1)} />
      )}
      {error && <p className="hint ed-reply" role="alert">{error}</p>}
      <SessionLine count={mine.length} onClear={() => { setTurns([]); setError(''); }} />
      {/* Edit Mode's own models (how hard it thinks is in Settings); no intensity here: it works on the design as it is */}
      <div className="model-row ed-model-row">
        <ModelSelect {...DESIGNER_MENU} value={ai.model} options={EDITOR_DESIGNER_MODELS} onChange={(id) => chooseAi({ model: id })} disabled={!!busy} />
        <ModelSelect {...ILLUSTRATOR_MENU} value={ai.artModel} options={EDITOR_ART_MODELS} onChange={(id) => chooseAi({ artModel: id })} disabled={!!busy} />
      </div>
      {/* as in the chat: Allow Artwork and Interactive Effects first, then what goes with the message, then Screenshot | Snip */}
      <div className="check-pair ed-checks">
        <PaintSwitch painting={painting} />
        <InteractiveCheck host={host} disabled={!!busy} />
      </div>
      {shots.length > 0 && (
        <div className="thumbs ed-shots">
          {shots.map((s) => (
            <div key={s.id} className="thumb shot" title="Sent with your next message">
              <img src={`data:image/jpeg;base64,${s.image}`} alt="Screenshot of the page" />
              <span className="shot-badge"><CameraIcon size={13} /></span>
              <button aria-label="Remove screenshot" onClick={() => setShots((x) => x.filter((y) => y.id !== s.id))}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {taking === 'snip' && <p className="hint shot-note">On the page: drag over what you want to show, draw on it if you like, then Done. Esc cancels.</p>}
      {!info && <p className="hint ed-pick-first">Select something on the page to change it with AI. For the whole look, use Chat.</p>}
      <div className="ed-shot-tools">
        <button className="ghost small-btn" disabled={!info || !!taking || shots.length >= MAX_BOX_SHOTS} onClick={() => void take('shot')} title={`Capture what the page shows now and send it with your next message (uses more ${OWN_KEYS ? 'tokens' : 'credits'})`}>
          <CameraIcon size={16} />
          Screenshot
        </button>
        <span className="ed-shot-sep" aria-hidden="true" />
        <button className="ghost small-btn" disabled={!info || !!taking || shots.length >= MAX_BOX_SHOTS} onClick={() => void take('snip')} title={`Drag over just the part of the page you want to show (uses more ${OWN_KEYS ? 'tokens' : 'credits'})`}>
          <ScissorsIcon size={16} />
          Snip
        </button>
      </div>
      <div className="composer ed-composer">
        {/* as in the chat: you can write your next message while Claude works (it is sent once Claude is done) */}
        <textarea
          rows={3}
          value={text}
          placeholder={placeholder}
          disabled={!info}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && busy) return void (e.preventDefault(), stop());
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!busy) void go();
            }
          }}
          aria-label="What Web Whimsy should change or add"
        />
        {busy ? (
          <button className="primary stop" disabled={stopRef.current} onClick={stop} title="Stop after this step (Esc; what was applied stays, Undo takes it back)">
            <StopIcon size={16} />
            Stop
          </button>
        ) : (
          <button className="primary" onClick={() => void go()} disabled={!text.trim() || !info}>
            Send
          </button>
        )}
      </div>
    </section>
  );
}

/** Screenshots and snips one message to the Claude box can carry. */
const MAX_BOX_SHOTS = 4;

/** Animated dots for Claude's working bubble (the chat's). */
function Dots() {
  return (
    <span className="dots" aria-hidden="true">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

/** What a drawing shows, in its own words (its title and description) or its name: "candy-village" says "candy village". */
function describe(svg: string, name = ''): string {
  const own = [...svg.matchAll(/<(title|desc)[^>]*>([^<]{2,200})<\/\1>/g)].map((m) => m[2].trim()).join('. ');
  const words = own || name.replace(/[-_]+/g, ' ').trim();
  return words ? words.slice(0, 300) : 'A picture Web Whimsy drew';
}

/**
 * The pictures Claude drew, cleaned (shared/svgPicture.ts) and stored like any picture; painted ones come stored
 * already. Returns each picture's token by id; ones that could not be used are said in `notes`.
 */
async function storeDrawn(host: string, pictures: Picture[], notes: string[]): Promise<Record<string, string>> {
  const tokens: Record<string, string> = {};
  for (const p of pictures) {
    if ('token' in p) tokens[p.id] = p.token;
    if (!('svg' in p)) continue;
    const clean = cleanSvg(p.svg);
    if (!clean) {
      notes.push('A picture Web Whimsy drew could not be used.');
      continue;
    }
    try {
      const saved = await mutate(host, { action: 'saveArt', dataUrl: svgDataUrl(clean.svg), ...(clean.still ? { still: svgDataUrl(clean.still) } : {}), w: clean.w, h: clean.h, prompt: describe(clean.svg, p.id), made: 'ai' });
      if (saved.token) tokens[p.id] = saved.token;
    } catch {
      notes.push('A picture Web Whimsy drew was too large to keep.');
    }
  }
  return tokens;
}

const BG_FITS: [string, string, Record<string, string>][] = [
  ['cover', 'Fill and crop', { 'background-size': 'cover', 'background-repeat': 'no-repeat' }],
  ['contain', 'Show it all', { 'background-size': 'contain', 'background-repeat': 'no-repeat' }],
  ['tile', 'Tile', { 'background-size': 'auto', 'background-repeat': 'repeat' }],
];

/**
 * The picture an element's background shows, as a layer a new gradient goes under: its own (a stored one, short), a
 * stored one the design shows, or a drawing written into the design's CSS, stored now (the page only sends the start
 * of a long value, and a whole drawing is too long for a change). None: nothing to keep.
 */
async function pictureToKeep(host: string, info: SelectionInfo): Promise<string | undefined> {
  const own = pictureLayers(info.editCss['background-image']);
  if (own.length) return own.join(', ');
  if (info.editCss['background-image'] === 'none') return undefined; // taken away here
  if (info.art?.token) return `url("${info.art.token}")`;
  if (info.art?.data) {
    const svg = svgFromDataUrl(info.art.data);
    const clean = svg ? cleanSvg(svg) : null;
    if (clean) {
      try {
        const saved = await mutate(host, { action: 'saveArt', dataUrl: svgDataUrl(clean.svg), ...(clean.still ? { still: svgDataUrl(clean.still) } : {}), w: clean.w, h: clean.h, prompt: describe(clean.svg) });
        if (saved.token) return `url("${saved.token}")`;
      } catch {
        /* too large to keep: the gradient goes on without it */
      }
    }
  }
  const page = pictureLayers(info.computed['background-image']);
  return page.length ? page.join(', ') : undefined;
}

/** The stored picture taken away by Remove (its token's id, as a CSS string), so Bring Image Back can restore it. */
const IMAGE_WAS = '--ww-image-was';

/** A picture of your own as the element's background (stored on this device; the site is not changed). */
/**
 * A background picture: an icon in the Background row picks one (stored on this device), and, when there is one,
 * its fit, position and a way to take it away below that row. A picture the site or design draws there can be taken
 * away, and brought back.
 */
function useBackgroundImage(host: string, info: SelectionInfo, change: Change, setError: (s: string) => void): { button: JSX.Element; details: JSX.Element; group: JSX.Element; picture: boolean } {
  // Remove takes the picture away (`none`): clearing the edit's own would show the design's picture under it again. Its
  // own picture is remembered (by its stored token, with its fit and position kept), so Bring Image Back restores it
  // (its id only: a whole token in the page's CSS would be swapped for the picture itself)
  // a gradient behind the picture (the box's background) stays whatever happens to the picture
  const bgNow = info.editCss['background-image'] ?? info.computed['background-image'] ?? '';
  const grads = gradientLayers(bgNow.endsWith('…') ? '' : bgNow);
  const withGrads = (picture: string | null): string => [...(picture ? [picture] : []), ...grads].join(', ') || 'none';
  const ownId = /ww-asset-art:([0-9a-f]+)/.exec(info.editCss['background-image'] ?? '')?.[1];
  const rememberedId = /^"([0-9a-f]+)"$/.exec(info.editCss[IMAGE_WAS] ?? '')?.[1];
  const remove = () => change({ 'background-image': withGrads(null), [IMAGE_WAS]: ownId ? `"${ownId}"` : '"site"' }, 'Remove image');
  // (the site's or design's own picture comes back by taking the edit's away: a gradient set here goes with it)
  const bringBack = () => change({ 'background-image': rememberedId ? withGrads(`url("ww-asset-art:${rememberedId}")`) : null, [IMAGE_WAS]: null }, 'Bring image back');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = /ww-asset-art:/.test(info.editCss['background-image'] ?? '');
  // a picture the site or design draws there (not a gradient: the Background row edits those), and one taken away here
  const removed = info.editCss['background-image'] === 'none' || (!!info.editCss[IMAGE_WAS] && !/url\(/.test(info.editCss['background-image'] ?? ''));
  const theirs = !mine && !removed && /url\(/.test(info.computed['background-image'] ?? '');
  const fit = info.editCss['background-repeat'] === 'repeat' ? 'tile' : info.editCss['background-size'] === 'contain' ? 'contain' : 'cover';
  const pos = info.editCss['background-position'] ?? 'center';
  // a picture of its own keeps its fit and position; one from the site or design keeps theirs, only the picture changes
  const place = (token: string, label: string) => change(mine ? { 'background-image': withGrads(`url("${token}")`), 'background-position': pos, ...(BG_FITS.find(([k]) => k === fit)![2]), [IMAGE_WAS]: null } : { 'background-image': withGrads(`url("${token}")`), [IMAGE_WAS]: null }, label);
  const pick = async (file: File) => {
    setBusy(true);
    try {
      const token = await storePicture(host, file);
      if (token) place(token, 'Replace image');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That image could not be used.');
    } finally {
      setBusy(false);
    }
  };
  const title = busy ? 'Adding the image…' : mine ? 'Change the background image' : 'Add a background image (check the text on top stays readable)';
  const field = <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f); }} />;
  const button = (
    <>
      <button type="button" className={mine ? 'ed-img-btn on' : 'ed-img-btn'} aria-pressed={mine} onClick={(e) => (e.preventDefault(), input.current?.click())} disabled={busy} title={title} aria-label={title}>
        <ImageIcon size={16} />
      </button>
      {field}
    </>
  );
  /** inRow: the Image group, whose row of buttons has Remove (the links below are left out). */
  const detailsFor = (inRow: boolean) => (
    <>
      {mine && (
        <>
          {!inRow && (
            <p className="hint">
              <button className="ghost small-btn" onClick={remove}>
                Remove
              </button>
            </p>
          )}
        </>
      )}
      {theirs && !inRow && (
        <div className="ed-note-row">
          <span className="hint">{wordless(info) ? 'The picture comes from the site or the theme.' : 'It has a picture or pattern behind it (from the site or the theme).'}</span>
          <button className="ed-chip" onClick={remove}>
            Remove it
          </button>
        </div>
      )}
      {removed && !inRow && (
        <p className="hint">
          <button className="ghost small-btn" onClick={bringBack}>
            Bring Image Back
          </button>
        </p>
      )}
    </>
  );
  const details = detailsFor(false);
  // a picture with no words of its own (one the design added, a decoration): its own Image group, before Appearance;
  // its actions in one row: Edit SVG image, Replace image, Remove
  const group = (
    <Group title={info.art?.svg ? 'SVG image' : 'Image'}>
      <span className="ed-inline">
        {/* taken away: the only thing to do is bring it back */}
        {removed ? (
          <button className="ghost small-btn" onClick={bringBack}>
            Bring Image Back
          </button>
        ) : (
          <>
            {info.art?.svg && <SvgEditButton owner={info.id} host={host} source={info.art} place={(token) => place(token, 'Edit SVG image')} setError={setError} />}
            <button className="ghost small-btn" onClick={() => input.current?.click()} disabled={busy}>
              {busy ? 'Adding the image…' : 'Replace image'}
            </button>
            {(mine || theirs) && (
              <button className="ghost small-btn" onClick={remove} title="Take the image away">
                Remove
              </button>
            )}
          </>
        )}
      </span>
      {field}
      {detailsFor(true)}
    </Group>
  );
  return { button, details, group, picture: mine || theirs || removed };
}

/** Shows no words of its own: a decoration, or an element with none (its picture is what it is). */
const wordless = (info: SelectionInfo) => info.words === false || !!info.pseudo || info.kind === 'decoration';

/** A picture shown on an SVG graphic in place of its own shapes (null: its own shapes again). */
const svgPicture = (token: string | null): PartPatch[] => [
  { patch: { 'background-image': token ? `url("${token}")` : null, 'background-size': token ? 'contain' : null, 'background-position': token ? 'center' : null, 'background-repeat': token ? 'no-repeat' : null } },
  { patch: { visibility: token ? 'hidden' : null }, slot: 'shapes' },
];

function ReplaceImage({ host, title = 'Image', lead, onToken, hasReplacement, onRestore, setError, children }: { host: string; title?: string; lead?: React.ReactNode; onToken: (t: string) => void; hasReplacement: boolean; onRestore: () => void; setError: (s: string) => void; children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File) => {
    try {
      const token = await storePicture(host, file);
      if (token) onToken(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That image could not be used.');
    }
  };
  return (
    <Group title={title}>
      <span className="ed-inline">
        {lead}
        <button className="ghost small-btn" onClick={() => input.current?.click()}>
          Replace image
        </button>
        {hasReplacement && (
          <button className="ghost small-btn" onClick={onRestore}>
            Use the original
          </button>
        )}
      </span>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
      {children}
    </Group>
  );
}

/** A colour as the colour field takes it (#rrggbb), and its see-through part. */
function hexOf(c: string): { hex: string; alpha: number } {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return { hex: '#000000', alpha: 1 };
  ctx.fillStyle = '#000000';
  ctx.fillStyle = c;
  const v = String(ctx.fillStyle);
  if (v.startsWith('#')) return { hex: v, alpha: 1 };
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(v);
  if (!m) return { hex: '#000000', alpha: 1 };
  const hex = '#' + [m[1], m[2], m[3]].map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
  return { hex, alpha: m[4] === undefined ? 1 : Number(m[4]) };
}
/** A picked colour, keeping how see-through the original was. */
function withAlpha(hex: string, alpha: number): string {
  if (alpha >= 1) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** How a colour of the drawing is used now: a colour, a gradient, or none (see-through). */
const paintKind = (v: string): 'Colour' | 'Gradient' | 'None' => (v === 'transparent' ? 'None' : parseGradient(v) ? 'Gradient' : 'Colour');
const CHECKED = 'repeating-conic-gradient(#d9d4de 0 25%, #fff 0 50%) 50% / 10px 10px';

/** Edit SVG image: opens the editor for a drawing (a stored picture by its token, or one drawn into the design's CSS). */
/**
 * owner: the selection it is for. The dialog keeps the picture and the place it was opened for; the page stays
 * clickable, so another selection closes it, saying so (its changes would otherwise go to the wrong element, or vanish).
 */
function SvgEditButton({ owner, host, source, place, setError }: { owner: string; host: string; source: { token?: string; data?: string }; place: (token: string) => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState<{ owner: string; source: { token?: string; data?: string }; place: (token: string) => void } | null>(null);
  const LEFT = 'The SVG editor closed because another element was selected. Its changes were not saved.';
  useEffect(() => {
    if (open && open.owner !== owner) {
      setOpen(null);
      setError(LEFT);
    }
  }, [owner]); // eslint-disable-line react-hooks/exhaustive-deps
  // this button going away (the new selection has no SVG) closes it too
  const openRef = useRef(open);
  openRef.current = open;
  const errorRef = useRef(setError);
  errorRef.current = setError;
  useEffect(() => () => void (openRef.current && errorRef.current(LEFT)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button className="ghost small-btn" onClick={() => setOpen({ owner, source, place })}>
        Edit SVG image
      </button>
      {open && (
        <SvgDialog
          host={host}
          source={open.source}
          setError={setError}
          onClose={() => setOpen(null)}
          onSave={(token) => {
            open.place(token);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

/** One colour of the drawing (or of a part): its swatch, and when picked, a colour, a gradient or none. */
function PaintSwatches({ colours, now, set, name = (c) => c }: { colours: string[]; now: (c: string) => string; set: (c: string, v: string) => void; /** What a colour is called (its id may be a place in a list). */ name?: (c: string) => string }) {
  if (!colours.length) return <p className="hint">It has no colours of its own to change.</p>;
  // each colour of the drawing: the panel's own control (a swatch with the picker, Gradient / Solid colour)
  return (
    <span className="ed-svg-paints">
      {colours.map((c) => {
        const v = now(c);
        const g = parseGradient(v);
        const none = v === 'transparent';
        const label = `Colour ${name(c)}`;
        return (
          <span key={c} className="ed-svg-paint-item">
            <Paint
              label={label}
              colour={g || none ? '' : v}
              none={none}
              g={g}
              allowNone
              onPreview={(hex) => set(c, hex)}
              onCommit={(hex) => set(c, hex)}
              restore={() => set(c, v)}
              grad={{
                title: 'Gradient',
                toGradient: () => set(c, gradientCss(startGradient(none ? '' : hexOf(v).hex))),
                // back to one colour: the gradient's first
                toSolid: () => set(c, firstColour(g) ?? hexOf(v).hex),
                onPreview: (n) => set(c, gradientCss(n)),
                onChange: (n) => set(c, gradientCss(n)),
              }}
            />
          </span>
        );
      })}
    </span>
  );
}

/**
 * The SVG editor: the drawing large; click a part (or pick it in the list) to select it, drag it to move it, and size,
 * stack, hide or recolour it; with nothing selected the colours are the whole drawing's. Lines, flips and turns are
 * the whole drawing's. Everything is worked out from the drawing as it was made. Save SVG stores the new drawing and
 * puts it where the old one was (one undo step); Cancel (or Esc) leaves it as it was.
 */
/** A rectangle in a drawing's own units. */
type Box = { x: number; y: number; w: number; h: number };

function SvgDialog({ host, source, setError: tellPanel, onClose, onSave }: { host: string; source: { token?: string; data?: string }; setError: (s: string) => void; onClose: () => void; onSave: (token: string) => void }) {
  // a problem shows in the dialog too (the panel's own message sits behind it)
  const [problem, setProblem] = useState('');
  const setError = (m: string) => {
    setProblem(m);
    tellPanel(m);
  };
  const [base, setBase] = useState<{ svg: string; prompt: string } | null>(null);
  const [e, setE] = useState<SvgEdits>(NO_EDITS);
  /** The selected shapes (Shift adds or takes away one); the options and the handles reach them all. */
  const [sels, setSels] = useState<number[]>([]);
  const sel = sels.length === 1 ? sels[0] : null;
  const setSel = (i: number | null) => setSels(i === null ? [] : [i]);
  const toggleSel = (i: number) => setSels((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
  const selKey = sels.join(',');
  const [saving, setSaving] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  /** Undo and redo in the dialog: the edits before each step. A run of quick steps (a slider, a colour) is one. */
  const past = useRef<SvgEdits[]>([]);
  const future = useRef<SvgEdits[]>([]);
  const lastStep = useRef(0);
  const eNow = useRef(e);
  eNow.current = e;
  const [, setSteps] = useState(0); // redraws the Revert button's state
  const remember = (run = false) => {
    const now = Date.now();
    const joins = run && now - lastStep.current < 600;
    lastStep.current = run ? now : 0;
    if (joins) return;
    past.current.push(eNow.current);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    setSteps((n) => n + 1);
  };
  /** A change made here: one step to undo (run: part of a run of quick steps). */
  const edit = (next: SvgEdits, run = false) => {
    remember(run);
    setE(next);
  };
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(eNow.current);
    lastStep.current = 0;
    setE(prev);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(eNow.current);
    lastStep.current = 0;
    setE(next);
  };
  const undoRef = useRef({ undo, redo });
  undoRef.current = { undo, redo };
  useEffect(() => {
    // before the editor's own Ctrl+Z (that one undoes the page's changes), and not while typing in a field
    const key = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      const k = ev.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (k === 'y' || ev.shiftKey) undoRef.current.redo();
      else undoRef.current.undo();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  useEffect(() => {
    let live = true;
    // cleaned first: only shapes, paint and animation are ever drawn here
    const take = (svg: string | null, prompt: string) => {
      const clean = svg ? cleanSvg(svg) : null;
      if (!live) return;
      if (clean) setBase({ svg: clean.svg, prompt });
      else setError('This picture could not be opened for editing.');
    };
    if (source.token) {
      void chrome.storage.local.get(artKey(source.token)).then((got) => {
        const rec = got[artKey(source.token!)];
        take(isArtRecord(rec) ? svgFromDataUrl(rec.data) : null, isArtRecord(rec) && rec.prompt ? rec.prompt : 'A picture Web Whimsy drew');
      });
    } else take(source.data ? svgFromDataUrl(source.data) : null, 'A picture Web Whimsy drew');
    // Esc closes it, unless a colour picker or gradient popup is open in it (Esc closes that first)
    // (before the editor's own Esc, which would also clear the page's selection)
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || document.querySelector('.ed-gpop, .cp')) return;
      ev.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', esc, true);
    // the panel behind it stays still (only the dialog scrolls)
    document.documentElement.classList.add('ww-modal-open');
    return () => {
      live = false;
      window.removeEventListener('keydown', esc, true);
      document.documentElement.classList.remove('ww-modal-open');
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const drawing = useMemo(() => (base ? { colors: colorsOf(base.svg), lines: hasLines(base.svg), parts: partsOf(base.svg) } : null), [base]);
  /**
   * The colours the whole picture uses now: each of its own as it is now (changed for the whole picture, or not), and
   * the ones given to single shapes. One that shows in several places is one swatch: changing it changes it in each.
   * Kept in the order they come in the drawing (a swatch stays put while its colour is picked).
   */
  /** The colours each shape uses (as drawn). */
  const shapeColours = useMemo(() => (base && drawing ? drawing.parts.map((_, i) => partColorsOf(base.svg, i)) : []), [base, drawing]);
  const wholePaints = useMemo(() => {
    const list: { v: string; slots: { part?: number; c: string }[] }[] = [];
    const add = (v: string, slot: { part?: number; c: string }) => {
      const hit = list.find((x) => x.v.toLowerCase() === v.toLowerCase());
      if (hit) hit.slots.push(slot);
      else list.push({ v, slots: [slot] });
    };
    for (const c of drawing?.colors ?? []) {
      // gone from the picture: every shape that used it has a colour of its own there now
      const users = shapeColours.map((cs, i) => (cs.includes(c) ? i : -1)).filter((i) => i >= 0);
      if (users.length && users.every((i) => e.partColors?.[i]?.[c] !== undefined)) continue;
      add(e.colors[c] ?? c, { c });
    }
    for (const [i, own] of Object.entries(e.partColors ?? {})) for (const [c, v] of Object.entries(own)) add(v, { part: Number(i), c });
    return list;
  }, [drawing, shapeColours, e.colors, e.partColors]);
  /** A whole-picture colour changed: everywhere it is used now (the picture's own, and each shape's). */
  const setWhole = (n: number, v: string) => {
    const paint = wholePaints[n];
    if (!paint) return;
    const colors = { ...e.colors };
    const partColors = { ...e.partColors };
    for (const sl of paint.slots) {
      if (sl.part === undefined) colors[sl.c] = v;
      else partColors[sl.part] = { ...partColors[sl.part], [sl.c]: v };
    }
    edit({ ...e, colors, partColors }, true);
  };
  // each selected shape's colours, and all of them together (a colour changed reaches every selected shape using it)
  const selColours = useMemo(() => (base ? sels.map((i) => partColorsOf(base.svg, i)) : []), [base, selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const partColours = useMemo(() => [...new Set(selColours.flat())].slice(0, 12), [selColours]);
  const shown = useMemo(() => (base ? applySvgEdits(base.svg, e, true) : ''), [base, e]);
  /**
   * What the stage shows of the drawing: its own frame and everything drawn outside it, a little room around, so the
   * whole picture sits in the middle. Worked out again only when the picture is turned or flipped (not while a part is
   * dragged: the drawing would move under the pointer).
   */
  const frame = useRef<{ key: string; box: Box } | null>(null);
  /** Zoomed in or out: the part of the drawing the stage shows (null: the whole frame, 100%). */
  const [view, setView] = useState<Box | null>(null);
  const viewNow = useRef<Box | null>(null);
  viewNow.current = view;
  // turned or flipped: the frame is new, the zoom starts again
  const frameKey = `${base?.svg.length ?? 0}|${e.turns}|${e.flipH}|${e.flipV}`;
  useEffect(() => setView(null), [frameKey]);
  /** The box around all the selected shapes, and each one's own, in the drawing's units as shown (for resizing). */
  const pickedBox = useRef<Box | null>(null);
  const pickedBoxes = useRef<Map<number, Box>>(new Map());

  // the drawing, large, as it is now; the selected part outlined, with a handle at each corner
  useEffect(() => {
    const box = stage.current;
    if (!box || !shown) return;
    const doc = new DOMParser().parseFromString(shown, 'image/svg+xml');
    const svg = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.classList.add('ed-svg-stage-art');
    box.replaceChildren(svg);
    if (frame.current?.key !== frameKey) {
      try {
        const vb = svg.viewBox.baseVal;
        const c = svg.getBBox();
        const own = vb && vb.width > 0 && vb.height > 0 ? vb : c;
        const x0 = Math.min(own.x, c.x);
        const y0 = Math.min(own.y, c.y);
        const x1 = Math.max(own.x + own.width, c.x + c.width);
        const y1 = Math.max(own.y + own.height, c.y + c.height);
        const pad = Math.max(x1 - x0, y1 - y0) * 0.03;
        frame.current = { key: frameKey, box: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
      } catch {
        frame.current = null; // not measurable yet: its own frame
      }
    }
    const shownBox = view ?? frame.current?.box;
    if (shownBox) svg.setAttribute('viewBox', `${shownBox.x} ${shownBox.y} ${shownBox.w} ${shownBox.h}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    pickedBox.current = null;
    pickedBoxes.current = new Map();
    const root = svg.getCTM();
    const rect = (b: Box, cls: string) => {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', String(b.x));
      r.setAttribute('y', String(b.y));
      r.setAttribute('width', String(b.w));
      r.setAttribute('height', String(b.h));
      r.setAttribute('class', cls);
      svg.append(r);
    };
    // each selected shape outlined, in the drawing's units (it may be moved or sized by its own wrappers)
    for (const i of sels) {
      const picked = e.hidden.includes(i) ? null : (svg.querySelector(`[${PART_MARK}="${i}"]`) as SVGGraphicsElement | null);
      if (!picked) continue;
      try {
        const b = picked.getBBox();
        const m = picked.getCTM();
        const k = m && root ? root.inverse().multiply(m) : null;
        const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => (k ? new DOMPoint(x, y).matrixTransform(k) : new DOMPoint(x, y)));
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        pickedBoxes.current.set(i, box);
        rect(box, 'ed-svg-picked');
      } catch {
        /* not drawn yet: no outline */
      }
    }
    const boxes = [...pickedBoxes.current.values()];
    if (boxes.length) {
      try {
        // all of them together: one box, with a handle at each corner
        const x = Math.min(...boxes.map((b) => b.x));
        const y = Math.min(...boxes.map((b) => b.y));
        const w = Math.max(...boxes.map((b) => b.x + b.w)) - x;
        const h = Math.max(...boxes.map((b) => b.y + b.h)) - y;
        pickedBox.current = { x, y, w, h };
        if (boxes.length > 1) rect(pickedBox.current, 'ed-svg-picked all');
        // a handle at each corner, the same size on screen whatever the drawing's units
        const unit = 10 / (svg.getScreenCTM()?.a || 1);
        for (const [name, hx, hy] of [['nw', x, y], ['ne', x + w, y], ['sw', x, y + h], ['se', x + w, y + h]] as const) {
          const hd = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          hd.setAttribute('x', String(hx - unit / 2));
          hd.setAttribute('y', String(hy - unit / 2));
          hd.setAttribute('width', String(unit));
          hd.setAttribute('height', String(unit));
          hd.setAttribute('rx', String(unit / 4));
          hd.setAttribute('class', `ed-svg-handle ${name}`);
          hd.setAttribute('data-handle', name);
          svg.append(hd);
        }
      } catch {
        /* not drawn yet: no handles */
      }
    }
  }, [shown, selKey, frameKey, view]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Zoom by a factor (more than 1: in), about a point on screen (the pointer) or the middle; from 25% to 800% of the
   * whole frame. The point under the pointer stays where it is.
   */
  const zoomBy = (factor: number, at?: { x: number; y: number }) => {
    const svg = stage.current?.querySelector('svg');
    const whole = frame.current?.box;
    if (!svg || !whole) return;
    const now = viewNow.current ?? whole;
    const w = Math.min(whole.w * 4, Math.max(whole.w / 8, now.w / factor));
    const h = (now.h * w) / now.w;
    let px = now.x + now.w / 2;
    let py = now.y + now.h / 2;
    const ctm = svg.getScreenCTM();
    if (at && ctm) {
      const p = new DOMPoint(at.x, at.y).matrixTransform(ctm.inverse());
      px = p.x;
      py = p.y;
    }
    const k = w / now.w;
    setView({ x: px - (px - now.x) * k, y: py - (py - now.y) * k, w, h });
  };
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  const zoomPct = view && frame.current ? Math.round((frame.current.box.w / view.w) * 100) : 100;
  // the mouse wheel zooms (a listener that can stop the dialog scrolling instead)
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      zoomRef.current(Math.exp(-ev.deltaY * 0.0015), { x: ev.clientX, y: ev.clientY });
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, [base]);

  /**
   * Dragging a corner resizes the selected shapes freely, together (width and height apart; Shift keeps their shape):
   * the corner across from it stays where it is, and each shape keeps its place in the group.
   */
  const resize = (ev: React.PointerEvent<HTMLDivElement>, handle: string, svg: SVGSVGElement) => {
    const b = pickedBox.current;
    const ctm = svg.getScreenCTM();
    const own = new Map(pickedBoxes.current);
    if (!b || !ctm || !(b.w > 0) || !(b.h > 0) || !own.size) return;
    ev.preventDefault();
    const target = ev.currentTarget;
    target.setPointerCapture(ev.pointerId);
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const east = handle.includes('e');
    const south = handle.includes('s');
    // the corner that stays, and each shape as it was
    const ax = east ? b.x : b.x + b.w;
    const ay = south ? b.y : b.y + b.h;
    const was = [...own].map(([i, box]) => ({ i, cx: box.x + box.w / 2, cy: box.y + box.h / 2, st: e.stretch?.[i] ?? { x: 1, y: 1 }, m: e.moves?.[i] ?? { x: 0, y: 0 } }));
    remember();
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / ctm.a;
      const dy = (m.clientY - y0) / ctm.d;
      let fx = Math.max(0.05, (b.w + (east ? dx : -dx)) / b.w);
      let fy = Math.max(0.05, (b.h + (south ? dy : -dy)) / b.h);
      if (m.shiftKey) fx = fy = Math.max(fx, fy);
      // each grows about its own middle: its middle moves to where the group's growth puts it
      setE((now) => {
        const stretch = { ...now.stretch };
        const moves = { ...now.moves };
        for (const p of was) {
          stretch[p.i] = { x: p.st.x * fx, y: p.st.y * fy };
          moves[p.i] = { x: p.m.x + (ax + (p.cx - ax) * fx - p.cx), y: p.m.y + (ay + (p.cy - ay) * fy - p.cy) };
        }
        return { ...now, stretch, moves };
      });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  /** A press on empty space: a click selects nothing; a drag moves what the stage shows (zoomed in). */
  const pan = (ev: React.PointerEvent<HTMLDivElement>) => {
    const svg = stage.current?.querySelector('svg');
    const ctm = svg?.getScreenCTM();
    const from = viewNow.current ?? frame.current?.box;
    if (!ctm || !from) return setSel(null);
    const target = ev.currentTarget;
    target.setPointerCapture(ev.pointerId);
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let moved = false;
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
      moved = true;
      target.style.cursor = 'grabbing';
      setView({ ...from, x: from.x - (m.clientX - x0) / ctm.a, y: from.y - (m.clientY - y0) / ctm.d });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      target.style.cursor = '';
      if (!moved) setSel(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  // click a part to select it; drag it to move it (in the drawing's own units); drag a corner handle to resize it
  const press = (ev: React.PointerEvent<HTMLDivElement>) => {
    const svg = stage.current?.querySelector('svg');
    const handle = (ev.target as Element).closest?.('[data-handle]')?.getAttribute('data-handle');
    if (handle && svg && sels.length) return resize(ev, handle, svg);
    const hit = (ev.target as Element).closest?.(`[${PART_MARK}]`);
    if (!hit || !svg) return pan(ev);
    const i = Number(hit.getAttribute(PART_MARK));
    // Shift: adds it to the selection, or takes it out
    if (ev.shiftKey) return toggleSel(i);
    // one of the selected: they all move together; another: it alone is selected and moves
    const group = sels.includes(i) ? sels : [i];
    if (!sels.includes(i)) setSel(i);
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const starts = group.map((g) => ({ g, from: e.moves?.[g] ?? { x: 0, y: 0 } }));
    const target = ev.currentTarget;
    // one step to undo, only once it really moves (a click that selects is not a change)
    let moved = false;
    const move = (m: PointerEvent) => {
      if (!moved) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
        moved = true;
        remember();
      }
      setE((now) => {
        const moves = { ...now.moves };
        for (const { g, from } of starts) moves[g] = { x: from.x + (m.clientX - x0) / ctm.a, y: from.y + (m.clientY - y0) / ctm.d };
        return { ...now, moves };
      });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  const save = async () => {
    if (!base) return;
    const clean = cleanSvg(applySvgEdits(base.svg, e));
    if (!clean) return setError('That change could not be made to the picture.');
    setSaving(true);
    try {
      const saved = await mutate(host, { action: 'saveArt', dataUrl: svgDataUrl(clean.svg), ...(clean.still ? { still: svgDataUrl(clean.still) } : {}), w: clean.w, h: clean.h, prompt: base.prompt, made: 'hand', ...(source.token ? { from: source.token } : {}) });
      if (saved.token) onSave(saved.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The picture could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const order = drawing && e.order && e.order.length === drawing.parts.length ? e.order : (drawing?.parts ?? []).map((_, i) => i);
  const restack = (i: number, to: number) => {
    const next = order.filter((x) => x !== i);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, i);
    edit({ ...e, order: next });
  };
  const at = sel !== null ? order.indexOf(sel) : -1;
  /** Several selected to the front or the back, keeping their order among themselves. */
  const restackAll = (front: boolean) => {
    const picked = order.filter((x) => sels.includes(x));
    const rest = order.filter((x) => !sels.includes(x));
    edit({ ...e, order: front ? [...rest, ...picked] : [...picked, ...rest] });
  };
  const changed = JSON.stringify(e) !== JSON.stringify(NO_EDITS);
  // one setting for every selected shape
  const each = <T,>(rec: Record<number, T> | undefined, v: T): Record<number, T> => ({ ...rec, ...Object.fromEntries(sels.map((i) => [i, v])) });
  const allHidden = sels.length > 0 && sels.every((i) => e.hidden.includes(i));
  const first = sels[0];

  return (
    <div className="ed-svg-dialog" role="dialog" aria-modal="true" aria-label="Edit SVG image">
      <header className="ed-svg-head">
        <h2>Edit SVG image</h2>
        <span className="ed-svg-actions">
          <button className="ghost small-btn" disabled={!changed || saving} title="Back to the drawing as it was made (Ctrl+Z undoes this too)" onClick={() => edit(NO_EDITS)}>
            Revert
          </button>
          <button className="ghost small-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="primary small-btn" disabled={!changed || saving || !base} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save SVG'}
          </button>
        </span>
      </header>
      {problem && <p className="hint ed-svg-problem" role="alert">{problem}</p>}
      {!base || !drawing ? (
        <p className="hint">Opening the picture…</p>
      ) : (
        <div className="ed-svg-body" data-pop-host="">
          <div className="ed-svg-stage-wrap">
            <div className="ed-svg-stage" ref={stage} onPointerDown={press} title="Click a shape to select it (Shift adds more), drag to move, drag a corner to resize; scroll to zoom" style={{ background: CHECKED }} />
            <div className="ed-svg-zoom" role="group" aria-label="Zoom">
              <button type="button" title="Zoom out" aria-label="Zoom out" disabled={zoomPct <= 25} onClick={() => zoomBy(1 / 1.25)}>
                −
              </button>
              <button type="button" className="ed-svg-zoom-pct" title="Back to 100%" aria-label={`Zoom ${zoomPct}%: back to 100%`} disabled={!view} onClick={() => setView(null)}>
                {zoomPct}%
              </button>
              <button type="button" title="Zoom in" aria-label="Zoom in" disabled={zoomPct >= 800} onClick={() => zoomBy(1.25)}>
                +
              </button>
            </div>
          </div>
          {!sels.length && <p className="hint">Click a part to select it; drag it to move it.</p>}

          {sels.length ? (
            <section className="ed-group">
              <h3>{sel !== null ? drawing.parts[sel] : `${sels.length} shapes`}</h3>
              <Row label="Size">
                <span className="ed-inline ed-slider">
                  <input type="range" min={0.25} max={3} step={0.05} value={e.sizes?.[first] ?? 1} aria-label={sel !== null ? `Size of ${drawing.parts[sel]}` : 'Size of the selected shapes'} onInput={(ev) => edit({ ...e, sizes: each(e.sizes, Number((ev.target as HTMLInputElement).value)) }, true)} onChange={() => undefined} />
                  <span className="hint ed-val">{Math.round((e.sizes?.[first] ?? 1) * 100)}%</span>
                </span>
              </Row>
              <Row label="Place">
                {sel !== null ? (
                  <span className="ed-inline">
                    <button className="ghost small-btn" title="To the front" aria-label="To the front" disabled={at === order.length - 1} onClick={() => restack(sel, order.length)}>⤒</button>
                    <button className="ghost small-btn" title="Forward one" aria-label="Forward one" disabled={at === order.length - 1} onClick={() => restack(sel, at + 1)}>↑</button>
                    <button className="ghost small-btn" title="Back one" aria-label="Back one" disabled={at === 0} onClick={() => restack(sel, at - 1)}>↓</button>
                    <button className="ghost small-btn" title="To the back" aria-label="To the back" disabled={at === 0} onClick={() => restack(sel, 0)}>⤓</button>
                  </span>
                ) : (
                  <span className="ed-inline">
                    <button className="ghost small-btn" title="All to the front" aria-label="All to the front" onClick={() => restackAll(true)}>⤒</button>
                    <button className="ghost small-btn" title="All to the back" aria-label="All to the back" onClick={() => restackAll(false)}>⤓</button>
                  </span>
                )}
              </Row>
              <Row label="Colours">
                <PaintSwatches
                  key={`p${selKey}`}
                  colours={partColours}
                  // a colour as the first selected shape that uses it shows it now
                  now={(c) => {
                    const j = sels.findIndex((_, n) => selColours[n]?.includes(c));
                    const i = j >= 0 ? sels[j] : first;
                    return e.partColors?.[i]?.[c] ?? e.colors[c] ?? c;
                  }}
                  set={(c, v) => {
                    const partColors = { ...e.partColors };
                    sels.forEach((i, n) => {
                      if (selColours[n]?.includes(c)) partColors[i] = { ...partColors[i], [c]: v };
                    });
                    edit({ ...e, partColors }, true);
                  }}
                />
              </Row>
              <p className="hint">
                <label className="art-check">
                  <input type="checkbox" checked={allHidden} onChange={() => edit({ ...e, hidden: allHidden ? e.hidden.filter((h) => !sels.includes(h)) : [...new Set([...e.hidden, ...sels])] })} />
                  <span>{sel !== null ? 'Hide it' : 'Hide them'}</span>
                </label>
              </p>
            </section>
          ) : (
            <section className="ed-group">
              <h3>The whole picture</h3>
              {/* every colour it uses now, in a list that can be folded away when there are many */}
              <details className="ed-svg-colours" open>
                <summary>
                  <span>Colours · {wholePaints.length}</span>
                  <span className="ed-svg-dots" aria-hidden="true">
                    {wholePaints.slice(0, 10).map((p, n) => (
                      <i key={n} style={{ background: p.v === 'transparent' ? CHECKED : p.v }} />
                    ))}
                  </span>
                </summary>
                <PaintSwatches key="all" colours={wholePaints.map((_, n) => String(n))} now={(id) => wholePaints[Number(id)]?.v ?? 'transparent'} name={(id) => wholePaints[Number(id)]?.v ?? ''} set={(id, v) => setWhole(Number(id), v)} />
              </details>
              <Row label="Size">
                <span className="ed-inline ed-slider">
                  <input type="range" min={0.25} max={2} step={0.05} value={e.scale ?? 1} aria-label="Size of the whole picture" title="The whole picture, bigger or smaller inside its own frame" onInput={(ev) => edit({ ...e, scale: Number((ev.target as HTMLInputElement).value) }, true)} onChange={() => undefined} />
                  <span className="hint ed-val">{Math.round((e.scale ?? 1) * 100)}%</span>
                </span>
              </Row>
              {drawing.lines && (
                <Row label="Lines">
                  <span className="ed-inline ed-slider">
                    <input type="range" min={0.5} max={3} step={0.05} value={e.stroke} aria-label="Line width" onInput={(ev) => edit({ ...e, stroke: Number((ev.target as HTMLInputElement).value) }, true)} onChange={() => undefined} />
                    <span className="hint ed-val">{Math.round(e.stroke * 100)}%</span>
                  </span>
                </Row>
              )}
              <Row label="Turn">
                <span className="ed-inline">
                  <button className="ghost small-btn" title="Flip across" aria-label="Flip across" onClick={() => edit({ ...e, flipH: !e.flipH })}>⇋</button>
                  <button className="ghost small-btn" title="Flip up and down" aria-label="Flip up and down" onClick={() => edit({ ...e, flipV: !e.flipV })}>⇅</button>
                  <button className="ghost small-btn" title="Turn a quarter" aria-label="Turn a quarter" onClick={() => edit({ ...e, turns: (e.turns + 1) % 4 })}>↻</button>
                </span>
              </Row>
            </section>
          )}

          {drawing.parts.length > 1 && (
            <section className="ed-group">
              <h3>Shapes · front first</h3>
              {[...order].reverse().map((i) => (
                <button key={i} type="button" className={sels.includes(i) ? 'ed-svg-part on' : 'ed-svg-part'} aria-pressed={sels.includes(i)} title="Click to select it; Shift-click to add it or take it out" onClick={(ev) => (ev.shiftKey ? toggleSel(i) : setSel(sel === i ? null : i))}>
                  {drawing.parts[i]}
                  {e.hidden.includes(i) && <span className="hint"> · hidden</span>}
                </button>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- AI

type AiContext = { text: string; refs: Record<string, EditBase> };

/**
 * Moves an element added here: it is placed by its own anchor, so that changes (a move edit on it would not be kept).
 * A repeating one stays where it repeats; "first inside" becomes the end, with a note.
 */
function moveAdded(list: VisualEdit[], added: VisualEdit, to: EditTarget, position: MovePosition, refused: string[]): VisualEdit[] {
  if (added.insert?.each) {
    refused.push('It repeats next to each one like it, so it was not moved.');
    return list;
  }
  if (position === 'first') refused.push('It was put at the end of that part (an added element cannot go first there yet).');
  const pos: InsertPosition = position === 'before' || position === 'after' ? position : 'inside';
  return list.map((e) => (e.id === added.id ? { ...e, target: to, insert: { kind: added.insert!.kind, position: pos }, updatedAt: Date.now() } : e));
}

/** A conversation's counter, Start over, and (from the 11th message) the note that a lot of earlier context is sent. */
function SessionLine({ count, onClear }: { count: number; onClear: () => void }) {
  if (!count) return null;
  return (
    <>
      <div className="ed-note-row ed-session">
        <span className="hint">Message {count + 1}</span>
        <button className="ed-chip" title="Clear the conversation (what was done stays)" onClick={onClear}>
          Start over
        </button>
      </div>
      {count >= LONG_SESSION && <p className="hint ed-limits">Each request now sends a lot of earlier context (more tokens). Start over to clear it.</p>}
    </>
  );
}

// ------------------------------------------------------------------------------------------- helpers

function transparent(css: string): boolean {
  return !css || css === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(css);
}
function toHex(css: string): string {
  if (transparent(css)) return '#ffffff';
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css ?? '');
  if (!m) return /^#[0-9a-f]{6}$/i.test(css) ? css : '#ffffff';
  return '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
}

export type { Design };

/** The id of the version a chat is on (undefined: it has none). */
/** A note's text, with the element it names (its last mention: "Select Card and try again") as a link selecting it. */
function noticeText(n: { text: string; select?: { id: string; label: string } }, select: (id: string) => void) {
  const at = n.select ? n.text.lastIndexOf(n.select.label) : -1;
  if (!n.select || at < 0) return n.text;
  const { id, label } = n.select;
  return (
    <>
      {n.text.slice(0, at)}
      <button type="button" className="ed-error-action" onClick={() => select(id)} title={`Select ${label}`}>
        {label}
      </button>
      {n.text.slice(at + label.length)}
    </>
  );
}

function activeVersionId(c?: Conversation): string | undefined {
  return c ? revisionsOf(c)[activeIndex(c)]?.id : undefined;
}

/** The version a chat was on at a moment: the active one if it existed then, else the latest one made before it. */
function versionAt(c: Conversation, at: number): string | undefined {
  const revs = revisionsOf(c);
  const active = revs[activeIndex(c)];
  if (active && active.createdAt <= at) return active.id;
  return [...revs].reverse().find((m) => m.createdAt <= at)?.id;
}

/** Two lists of element edits are the same (an edit changed and changed back is the same again). */
export function sameEdits(a: VisualEdit[], b: VisualEdit[]): boolean {
  const key = (e: VisualEdit) => JSON.stringify({ ...e, updatedAt: 0, by: undefined, colourBy: undefined });
  return a.length === b.length && a.every((e, i) => e === b[i] || key(e) === key(b[i]));
}
