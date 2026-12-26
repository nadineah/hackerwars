import sharp from 'sharp';
import { LIMITS, MAX_PICTURES, drawingProblem, scriptFindings, validateCommunityCss, validatePathScope, versionHash } from '../../../../theme-core/src';
import { openAiScriptReviewer, type ScriptReviewer } from './script-review';
import { newId, type Db } from '../db';
import { getFile, putFile } from '../files';
import { drawingsOf, forReview as drawingForReview } from '../safety/drawings';
import { rasterize } from '../safety/detect';
import type { CheckFinding, CheckResult, CheckRun, CheckType, ModerationSettings, ReviewAsset, ScanRecord, SubmittedAsset, Submission, Version } from '../tables';
import { cleanChangeNotes, cleanCompatNotes, cleanDescription, normalizeTags, validateTitle } from '../validation';
import type { HashProvider } from './hash';
import type { Moderator, ModerationInput } from './openai';
import { packageHashNow, sha256 } from './package';
import { CATEGORIES, POLICY_VERSION } from './policy';

/**
 * The automated checks, one module each, run in order by pipeline.ts. Each looks at the frozen submission and says what it
 * found; none of them publishes anything or decides: an admin does. A check that could not run says ERROR, one with no
 * provider says NOT_CONFIGURED, and one with nothing to look at says SKIPPED: never PASSED.
 */
export interface Deps {
  moderator: Moderator;
  /** The AI security review of a theme's JavaScript (script-review.ts). Absent: as if it were not set up. */
  scripts?: ScriptReviewer;
  hash: HashProvider;
  /** Where pictures made for review are kept (private: the admin pages serve them, nothing else does). */
  files: { put(id: string, data: Buffer): Promise<void>; get(id: string): Promise<Buffer | null> };
  now(): number;
}
export const realFiles: Deps['files'] = { put: putFile, get: getFile };

export interface Ctx {
  db: Db;
  sub: Submission;
  version: Version | null;
  settings: ModerationSettings;
  deps: Deps;
}
export type Outcome = Pick<CheckRun, 'result' | 'provider' | 'providerVersion' | 'findings' | 'categories' | 'error' | 'assetIds' | 'blocking' | 'costUsd'> & {
  /** For the pipeline: a child-safety category was flagged (the submission is held, not shown). */
  childSafety?: boolean;
  /** For the pipeline: known material was recognised (or the provider's test media: `test`). */
  known?: { ref: string; provider: string; classification: string; test: boolean; matchType: 'exact' | 'near' | null };
  /** The known-material check's record of each picture. */
  scans?: ScanRecord[];
};

const outcome = (o: Partial<Outcome> & { result: CheckResult }): Outcome => ({ provider: 'Web Whimsy', providerVersion: POLICY_VERSION, findings: [], categories: [], error: '', assetIds: [], blocking: false, costUsd: 0, ...o });
const verdict = (findings: CheckFinding[]): CheckResult => (findings.some((f) => f.severity === 'block') ? 'FAILED' : 'PASSED');

// ------------------------------------------------------------------------------------------ 4.1 submission validation

async function validation(c: Ctx): Promise<Outcome> {
  const f: CheckFinding[] = [];
  const block = (code: string, message: string) => f.push({ code, message, severity: 'block' });
  const { sub, version: v, settings } = c;
  if (!v) return outcome({ result: 'FAILED', blocking: true, findings: [{ code: 'no-version', message: 'The submitted version is missing.', severity: 'block' }] });
  const theme = await c.db.get('themes', sub.themeId);
  if (!theme) block('no-theme', 'The theme no longer exists.');
  else if (theme.ownerId !== sub.submitterId) block('owner', 'The person who submitted it does not own the theme.');
  if (v.themeId !== sub.themeId) block('version-theme', 'The version belongs to another theme.');
  if (theme && theme.versions.find((x) => x.id === v.id)?.state !== 'pending' && ['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR'].includes(sub.status)) block('version-state', 'The version is no longer the frozen, submitted one.');
  // the version and the package are exactly what was sent
  const recomputed = await versionHash({ hostname: v.hostname, pathScope: v.pathScope, css: v.css, formatVersion: v.formatVersion, script: v.script });
  if (recomputed !== v.hash) block('integrity', 'The stored version does not match its own fingerprint.');
  if (packageHashNow(sub, v) !== sub.packageHash) block('package', 'The package changed after it was submitted.');
  if (v.validationStatus !== 'valid') block('invalid', 'The CSS did not pass validation when it was saved.');
  // the listing is well formed
  const m = sub.meta;
  try {
    if (validateTitle(m.title) !== m.title) block('title', 'The title is not in its cleaned form.');
  } catch (e) {
    block('title', e instanceof Error ? e.message : 'The title is not valid.');
  }
  if (cleanDescription(m.description) !== m.description) block('description', 'The description is not in its cleaned form.');
  if (cleanCompatNotes(m.compatNotes) !== m.compatNotes) block('notes', 'The notes are not in their cleaned form.');
  if (cleanChangeNotes(v.changeNotes) !== v.changeNotes) block('change-notes', 'The change notes are not in their cleaned form.');
  if (JSON.stringify(normalizeTags(m.tags)) !== JSON.stringify(m.tags)) block('tags', 'The tags are not in their cleaned form.');
  if (!['light', 'dark', 'mixed'].includes(m.appearance)) block('appearance', 'Unknown appearance.');
  if (!m.previews.length) block('previews', 'There is no screenshot.');
  // its files: all there, all its maker's, none too big, not too many
  if (sub.pictures.length > MAX_PICTURES) block('pictures', `It uses ${sub.pictures.length} pictures; the most is ${MAX_PICTURES}.`);
  if (sub.assets.length > settings.assets) block('assets', `It has ${sub.assets.length} files; the most is ${settings.assets}.`);
  if (sub.packageBytes > settings.packageBytes) block('package-size', `It is ${sub.packageBytes.toLocaleString()} bytes; the most is ${settings.packageBytes.toLocaleString()}.`);
  const media = await c.db.many('media', sub.assets.filter((a) => a.kind !== 'drawing').map((a) => a.ref));
  for (const a of sub.assets) {
    if (a.bytes > settings.assetBytes) block('asset-size', `A ${a.kind} is ${a.bytes.toLocaleString()} bytes; the most is ${settings.assetBytes.toLocaleString()}.`);
    if (a.kind === 'drawing') continue;
    const md = media.get(a.ref);
    if (!md) block('missing', `A ${a.kind} it refers to is missing.`);
    else if (a.kind === 'preview' && md.ownerId !== sub.submitterId) block('not-theirs', 'A screenshot was uploaded by someone else.');
  }
  const pics = await c.db.many('pictures', sub.pictures);
  for (const h of sub.pictures) if (!pics.has(h)) block('missing-picture', 'A picture its CSS uses was never uploaded and checked.');
  return outcome({ result: verdict(f), findings: f, blocking: f.length > 0 });
}

// ------------------------------------------------------------------------------------------ 4.2 security validation

/** Words that are not shown as plain text, or that try to send people elsewhere. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b(?:javascript|data|vbscript|file):/i;
const MARKUP = /<\s*\/?\s*[a-z][^>]*>|<!--/i;

async function security(c: Ctx): Promise<Outcome> {
  const f: CheckFinding[] = [];
  const v = c.version;
  if (!v) return outcome({ result: 'FAILED', blocking: true, findings: [{ code: 'no-version', message: 'The submitted version is missing.', severity: 'block' }] });
  // the same deterministic check as when it was saved, on exactly what is stored: CSS only, nothing loaded, no code
  const report = validateCommunityCss(v.css);
  for (const e of report.errors) f.push({ code: `css-${e.code}`, message: `${e.line ? `Line ${e.line}: ` : ''}${e.message}`, severity: 'block' });
  if (report.ok && report.css !== v.css) f.push({ code: 'css-normalized', message: 'The stored CSS is not the form the check produces (it may have been changed outside the website).', severity: 'block' });
  for (const i of validatePathScope(v.pathScope)) f.push({ code: 'scope', message: i.message, severity: 'block' });
  for (const svg of drawingsOf(v.css)) {
    const p = drawingProblem(svg);
    if (p) f.push({ code: 'drawing', message: `A drawing ${p}.`, severity: 'block' });
  }
  // every address in the CSS is a drawing or one of its own uploaded pictures (the CSS check refuses the rest; said again here)
  const urls = [...v.css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g)].map((m) => (m[1] ?? m[2] ?? m[3]).trim());
  for (const u of urls) if (!/^ww-pic:[0-9a-f]{64}$/.test(u) && !/^data:image\/svg\+xml[;,]/i.test(u)) f.push({ code: 'url', message: `It refers to an address that is not allowed: ${u.slice(0, 60)}`, severity: 'block' });
  // the words people will see: plain text only, no hidden direction marks, no links pushed at people
  const words = { title: c.sub.meta.title, description: c.sub.meta.description, notes: c.sub.meta.compatNotes, tags: c.sub.meta.tags.join(' '), 'change notes': v.changeNotes, 'screenshot descriptions': c.sub.meta.previews.map((p) => p.alt).join(' ') };
  for (const [where, text] of Object.entries(words)) {
    if (CONTROL.test(text)) f.push({ code: 'control', message: `The ${where} ${/s$/.test(where) ? 'contain' : 'contains'} hidden control characters.`, severity: 'block' });
    if (MARKUP.test(text)) f.push({ code: 'markup', message: `The ${where} ${/s$/.test(where) ? 'contain' : 'contains'} HTML-like markup (shown as plain text, never run).`, severity: 'warn' });
    if (LINK.test(text)) f.push({ code: 'link', message: `The ${where} contain a link or address: check where it leads.`, severity: 'warn' });
  }
  return outcome({ result: verdict(f), findings: f, blocking: f.some((x) => x.severity === 'block') });
}

// ------------------------------------------------------------------------------------------ 4.3 assets, rendered for review

const REVIEW_EDGE = 1024;
const RENDER_MS = 5_000;
/** Drawn by sharp (librsvg) from the cleaned drawing alone: it cannot load anything (drawingProblem refused links), with size and time limits. */
async function render(svg: string): Promise<Buffer> {
  const work = sharp(Buffer.from(svg), { limitInputPixels: 16_000_000, density: 96 }).resize(512, 512, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).webp({ quality: 85 }).toBuffer();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('took too long to draw')), RENDER_MS)));
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
/** A stored picture, cleaned and resized again for review (never the uploaded file as it was). */
const forReview = (data: Buffer): Promise<Buffer> => sharp(data, { limitInputPixels: 40_000_000 }).rotate().resize(REVIEW_EDGE, REVIEW_EDGE, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).webp({ quality: 85 }).toBuffer();

async function assets(c: Ctx): Promise<Outcome> {
  const f: CheckFinding[] = [];
  if (!c.version) return outcome({ result: 'FAILED', blocking: true, findings: [{ code: 'no-version', message: 'The submitted version is missing.', severity: 'block' }] });
  const drawings = new Map(drawingsOf(c.version.css).map((svg) => [sha256(svg).slice(0, 32), svg]));
  const ids: string[] = [];
  const made: ReviewAsset[] = [];
  for (const a of c.sub.assets) {
    let data: Buffer | null = null;
    try {
      if (a.kind === 'drawing') {
        const svg = drawings.get(a.ref);
        data = svg ? await render(drawingForReview(svg)) : null;
      } else {
        const m = await c.db.get('media', a.ref);
        // (a picture held by a safety incident is not looked at here, by anyone)
        const raw = m && !m.heldBy ? await c.deps.files.get(a.ref) : null;
        data = raw ? await forReview(raw) : null;
      }
    } catch (e) {
      f.push({ code: 'render', message: `A ${a.kind} could not be drawn: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200), severity: 'block', asset: a.ref });
      continue;
    }
    if (!data) {
      f.push({ code: 'missing', message: `A ${a.kind} could not be found.`, severity: 'block', asset: a.ref });
      continue;
    }
    const id = newId();
    await c.deps.files.put(id, data);
    made.push({ id, submissionId: c.sub.id, kind: a.kind, ref: a.ref, sha256: sha256(data), held: false, createdAt: c.deps.now() });
    ids.push(id);
  }
  if (made.length) await c.db.tx(async (t) => made.forEach((x) => t.set('reviewAssets', x)));
  f.push({ code: 'count', message: `${made.length} of ${c.sub.assets.length} pictures prepared for review (${c.sub.assets.filter((a) => a.kind === 'drawing').length} drawings rendered).`, severity: 'info' });
  return outcome({ result: verdict(f), findings: f, assetIds: ids, blocking: f.some((x) => x.severity === 'block'), provider: 'sharp (librsvg), sanitized input only' });
}

/** The pictures made for this submission by the latest assets check, with the files' contents. */
async function reviewImages(c: Ctx): Promise<{ asset: ReviewAsset; data: Buffer }[]> {
  const all = await c.db.find('reviewAssets', ['submissionId', '==', c.sub.id]);
  const runs = (await c.db.find('checkRuns', ['submissionId', '==', c.sub.id])).filter((r) => r.check === 'assets').sort((a, b) => b.run - a.run);
  const latest = new Set(runs[0]?.assetIds ?? []);
  const out: { asset: ReviewAsset; data: Buffer }[] = [];
  for (const asset of all.filter((a) => latest.has(a.id))) {
    const data = await c.deps.files.get(asset.id);
    if (data) out.push({ asset, data });
  }
  return out;
}
const jpeg = (data: Buffer): Promise<Buffer> => sharp(data).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();

// ------------------------------------------------------------------------------------------ 4.4 known-CSAM hash matching

/**
 * Every picture of the submission, as stored (screenshots and uploaded pictures: the re-encoded file that would be
 * published) or, for a drawing, rasterized to a PNG. Straight from storage, whatever the assets check made.
 */
async function scanTargets(c: Ctx): Promise<{ kind: SubmittedAsset['kind']; ref: string; data: Buffer | null; type: string; error: string }[]> {
  const drawings = new Map(drawingsOf(c.version?.css ?? '').map((svg) => [sha256(svg).slice(0, 32), svg]));
  const out = [];
  for (const a of c.sub.assets) {
    try {
      if (a.kind === 'drawing') {
        const svg = drawings.get(a.ref);
        out.push({ kind: a.kind, ref: a.ref, data: svg ? await rasterize(Buffer.from(drawingForReview(svg))) : null, type: 'image/png', error: svg ? '' : 'The drawing could not be found.' });
      } else {
        const m = await c.db.get('media', a.ref);
        const data = await c.deps.files.get(a.ref);
        out.push({ kind: a.kind, ref: a.ref, data, type: m?.mime ?? 'image/webp', error: data ? '' : 'The picture could not be found.' });
      }
    } catch (e) {
      out.push({ kind: a.kind, ref: a.ref, data: null, type: '', error: `It could not be prepared: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200) });
    }
  }
  return out;
}

/**
 * 4.4: every picture must get a NO_MATCH from a real provider. A match stops everything else (nothing more is sent to any
 * service, the pipeline quarantines it); anything less than an answer for every picture is an ERROR that blocks
 * publication and cannot be overridden. Records what each scan said, never the picture or a way to it.
 */
async function hash(c: Ctx): Promise<Outcome> {
  const p = c.deps.hash;
  const base = { provider: p.name, providerVersion: p.version, blocking: true };
  // the stub is never asked anything: there is nothing to ask
  if (p.stub || !p.configured) return outcome({ ...base, result: 'NOT_CONFIGURED', error: 'No known-CSAM hash-matching provider is configured. This submission was NOT screened for known material, so it cannot be published.' });
  const targets = await scanTargets(c);
  if (!targets.length) return outcome({ ...base, result: 'ERROR', error: 'There were no pictures to screen: a submission always has at least a screenshot.' });
  const scans: ScanRecord[] = [];
  for (const t of targets) {
    const at = c.deps.now();
    if (!t.data) {
      scans.push({ kind: t.kind, ref: t.ref, provider: p.name, state: 'ERROR', classification: '', matchType: null, test: false, sha256: '', contentType: t.type, httpStatus: 0, attempts: 0, ms: 0, at, error: t.error });
      continue;
    }
    const r = await p.screen(t.data, t.type);
    scans.push({ kind: t.kind, ref: t.ref, provider: p.name, state: r.state, classification: r.classification, matchType: r.matchType, test: r.test, sha256: r.meta?.sha256 || sha256(t.data), contentType: t.type, httpStatus: r.meta?.httpStatus ?? 0, attempts: r.meta?.attempts ?? 0, ms: r.meta?.ms ?? 0, at: c.deps.now(), error: r.error.slice(0, 200) });
    if (r.state === 'MATCH') {
      return outcome({ ...base, result: 'FAILED', scans, known: { ref: r.ref, provider: p.name, classification: r.classification, test: r.test, matchType: r.matchType }, findings: [{ code: 'restricted', message: r.test ? 'The provider’s test media was recognised (a drill): held, never published.' : 'Restricted: known material was recognised. See the incident.', severity: 'block' }] });
    }
  }
  const bad = scans.filter((s) => s.state !== 'NO_MATCH');
  if (bad.length) return outcome({ ...base, result: 'ERROR', scans, error: `${bad.length} of ${scans.length} pictures could not be screened: ${bad[0].error || bad[0].state}`.slice(0, 300) });
  return outcome({ ...base, blocking: false, result: 'PASSED', scans, findings: [{ code: 'clear', message: `${scans.length} pictures screened: no known match (this does not mean a picture is safe).`, severity: 'info' }] });
}

/** Whether the latest known-material check found no match (pictures go to general moderation only then). */
async function hashPassed(c: Ctx): Promise<boolean> {
  const runs = (await c.db.find('checkRuns', ['submissionId', '==', c.sub.id])).filter((r) => r.check === 'hash').sort((a, b) => b.run - a.run);
  return runs[0]?.result === 'PASSED';
}

// ------------------------------------------------------------------------------------------ 4.6 general moderation

/** Asks the provider, reusing an earlier answer for the exact same input, provider, model, policy and thresholds. */
async function ask(c: Ctx, input: ModerationInput, key: string): Promise<Awaited<ReturnType<Moderator['moderate']>> & { cached: boolean }> {
  const m = c.deps.moderator;
  const id = sha256(`${m.name}|${m.version}|${POLICY_VERSION}|${JSON.stringify(c.settings.thresholds)}|${key}`);
  const hit = m.configured ? await c.db.get('moderationCache', id) : null;
  if (hit) return { result: hit.result, categories: hit.categories.map((x) => ({ ...x, input: input.label })), model: m.version, error: '', cached: true };
  let answer = await m.moderate(input, c.settings.thresholds);
  for (let i = 0; i < c.settings.retries && answer.result === 'ERROR'; i++) {
    await new Promise((next) => setTimeout(next, 300 * (i + 1)));
    answer = await m.moderate(input, c.settings.thresholds);
  }
  if (answer.result === 'PASSED' || answer.result === 'FLAGGED') await c.db.tx(async (t) => t.set('moderationCache', { id, result: answer.result, categories: answer.categories, at: c.deps.now() }));
  return { ...answer, cached: false };
}

/** Many answers as one: a flag wins, then an error, then "not configured"; all passed is a pass. */
function combine(results: CheckResult[]): CheckResult {
  if (!results.length) return 'SKIPPED';
  for (const r of ['FLAGGED', 'ERROR', 'NOT_CONFIGURED'] as const) if (results.includes(r)) return r;
  return 'PASSED';
}
function flagFindings(categories: CheckRun['categories']): CheckFinding[] {
  return categories.filter((x) => x.flagged).map((x) => ({ code: `flag-${x.name}`, message: `${CATEGORIES[x.name]?.guideline ?? x.name} (${x.name}${x.score !== null ? `, ${x.score.toFixed(2)}` : ''}) in ${x.input}`, severity: 'warn' as const }));
}

async function text(c: Ctx): Promise<Outcome> {
  const m = c.deps.moderator;
  const s = c.sub.meta;
  const words = [`Title: ${s.title}`, `Description: ${s.description}`, `Tags: ${s.tags.join(', ')}`, `Notes: ${s.compatNotes}`, `Change notes: ${c.version?.changeNotes ?? ''}`, `Screenshot descriptions: ${s.previews.map((p) => p.alt).join(' | ')}`].join('\n');
  const a = await ask(c, { kind: 'text', text: words, label: 'the listing text' }, `text|${sha256(words)}`);
  const categories = a.categories;
  const childSafety = categories.some((x) => x.flagged && CATEGORIES[x.name]?.childSafety);
  return outcome({ provider: m.name, providerVersion: a.model, result: a.result, categories, findings: [...flagFindings(categories), ...(a.cached ? [{ code: 'cached', message: 'Reused the answer for the identical text (same provider, model and policy).', severity: 'info' as const }] : [])], error: a.error, childSafety });
}

async function images(c: Ctx): Promise<Outcome> {
  const m = c.deps.moderator;
  // never a picture that was not screened for known material first (or that matched)
  if (!(await hashPassed(c))) return outcome({ provider: m.name, providerVersion: m.version, result: 'SKIPPED', blocking: true, error: 'Pictures are sent to general moderation only after the known-material check found no match. Run both again once it has.' });
  const list = await reviewImages(c);
  if (!list.length) return outcome({ provider: m.name, providerVersion: m.version, result: 'SKIPPED', error: 'There were no pictures to look at (the assets check made none).' });
  const results: CheckResult[] = [];
  const categories: CheckRun['categories'] = [];
  const errors: string[] = [];
  let model = m.version;
  let reused = 0;
  for (const { asset, data } of list) {
    const label = `${asset.kind} ${asset.id.slice(0, 8)}`;
    const a = await ask(c, { kind: 'image', jpeg: await jpeg(data), label }, `image|${asset.sha256}`);
    results.push(a.result);
    categories.push(...a.categories.filter((x) => x.flagged || (x.score ?? 0) >= 0.2));
    if (a.error) errors.push(a.error);
    if (a.cached) reused++;
    model = a.model;
  }
  const childSafety = categories.some((x) => x.flagged && CATEGORIES[x.name]?.childSafety);
  const findings = [...flagFindings(categories), { code: 'count', message: `${list.length} pictures looked at${reused ? ` (${reused} answers reused for identical pictures)` : ''}.`, severity: 'info' as const }];
  return outcome({ provider: m.name, providerVersion: model, result: combine(results), categories, findings, error: errors[0] ?? '', assetIds: list.map((x) => x.asset.id), childSafety });
}

// ------------------------------------------------------------------------------------------ 4.7 technical theme validation

/** Selectors that reach a video player (the extension keeps themes off players; a theme trying anyway is worth a look). */
const PLAYER = /(^|[\s,>+~(])(video|audio|\.html5-video-player|#movie_player|ytd-player|\.video-player|\[data-a-target="video-player"\])\b/i;

async function technical(c: Ctx): Promise<Outcome> {
  const f: CheckFinding[] = [];
  const v = c.version;
  if (!v) return outcome({ result: 'FAILED', blocking: true, findings: [{ code: 'no-version', message: 'The submitted version is missing.', severity: 'block' }] });
  for (const w of v.validationReport.warnings) f.push({ code: `css-${w.code}`, message: `${w.line ? `Line ${w.line}: ` : ''}${w.message}`, severity: 'warn' });
  const bytes = Buffer.byteLength(v.css);
  if (bytes > LIMITS.cssBytes * 0.8) f.push({ code: 'large', message: `The CSS is ${bytes.toLocaleString()} bytes, close to the ${LIMITS.cssBytes.toLocaleString()} limit: it may slow pages down.`, severity: 'warn' });
  const universal = (v.css.match(/(^|[},])\s*\*\s*[{,]/g) ?? []).length + (v.css.match(/(^|[},])\s*::selection\b/g) ?? []).length;
  if (universal) f.push({ code: 'universal', message: `${universal} rule(s) match every element (*, bare ::selection): these slow every page change.`, severity: 'warn' });
  const animations = (v.css.match(/@keyframes\b/g) ?? []).length;
  if (animations > 8) f.push({ code: 'animations', message: `${animations} animations: check that the page stays calm and quick.`, severity: 'warn' });
  const hasHas = (v.css.match(/:has\(/g) ?? []).length;
  if (hasHas > 10) f.push({ code: 'has', message: `${hasHas} :has() selectors: these can make every page change slower.`, severity: 'warn' });
  if (v.css.split('}').some((rule) => PLAYER.test(rule.split('{')[0] ?? ''))) f.push({ code: 'player', message: 'Some rules reach a video player. The extension keeps themes away from players, but check it still works.', severity: 'warn' });
  if (/(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0)[^;}]*!important/i.test(v.css) && /(nav|button|menu|header|search)/i.test(v.css)) f.push({ code: 'hides', message: 'It hides parts of the page with !important: check that navigation and controls are still there.', severity: 'warn' });
  if (v.pathScope.mode !== 'all') f.push({ code: 'scope', message: `It applies to some pages only (${v.pathScope.mode}).`, severity: 'info' });
  f.push({ code: 'contrast', message: 'Readability and contrast are not measured automatically for submissions: look at the screenshots.', severity: 'info' });
  return outcome({ result: verdict(f), findings: f, blocking: f.some((x) => x.severity === 'block') });
}

// ------------------------------------------------------------------------------------------ script security review

/**
 * A theme's JavaScript: what our own scan of its text finds, then the AI's review (advice for the administrator, who
 * decides). A theme with no script passes at once. What the scan blocks can never be approved; a flag from either,
 * an error, or a review that is not set up needs the administrator's written reason (policy.ts ALWAYS_REVIEWED).
 */
async function script(c: Ctx): Promise<Outcome> {
  const s = c.version?.script;
  if (!s?.code) return outcome({ result: 'PASSED', findings: [{ code: 'no-script', message: 'This theme has no JavaScript.', severity: 'info' }] });
  const found = scriptFindings(s, c.version!.hostname);
  const f: CheckFinding[] = found.map((x) => ({ code: `scan-${x.code}`, message: `${x.message}${x.lines?.length ? ` (lines ${x.lines.join(', ')})` : ''}`, severity: x.severity === 'flag' ? 'warn' : x.severity }));
  if (found.some((x) => x.severity === 'block')) return outcome({ result: 'FAILED', blocking: true, findings: f });
  const theme = await c.db.get('themes', c.sub.themeId);
  const reviewer = c.deps.scripts ?? openAiScriptReviewer(undefined);
  const a = await reviewer.review({ script: s, title: c.sub.meta.title, description: c.sub.meta.description, hostname: c.version!.hostname ?? theme?.hostname ?? '', findings: found });
  const r = a.review;
  if (r) {
    f.push({ code: 'ai-recommendation', message: `The AI reviewer recommends: ${r.recommendation === 'approve' ? 'approve' : 'reject'} (risk: ${r.risk}). Its review is advice, not a guarantee.`, severity: r.recommendation === 'approve' && r.risk === 'low' ? 'info' : 'warn' });
    f.push({ code: 'ai-summary', message: `What the script does: ${r.summary}`, severity: 'info' });
    for (const v of r.violations) f.push({ code: 'ai-violation', message: v, severity: 'warn' });
    for (const x of r.sections) f.push({ code: 'ai-section', message: `Lines ${x.lines}: ${x.why}`, severity: 'info' });
    if (r.explanation) f.push({ code: 'ai-explanation', message: r.explanation, severity: 'info' });
    for (const u of r.unresolved) f.push({ code: 'ai-unresolved', message: `Not settled: ${u}`, severity: 'warn' });
  }
  // (its own flags count too: a review that passes does not wave through what the scan flagged)
  const result: CheckResult = a.result === 'PASSED' && found.some((x) => x.severity === 'flag') ? 'FLAGGED' : a.result;
  return outcome({ result, provider: reviewer.name, providerVersion: a.model, findings: f, error: a.error, costUsd: a.costUsd });
}

export const RUN: Record<CheckType, (c: Ctx) => Promise<Outcome>> = { validation, security, script, assets, hash, text, images, technical };
