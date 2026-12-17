import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'History', robots: { index: false } };
export const dynamic = 'force-dynamic';

const MOST = 400;
type Row = { at: number; kind: string; what: string; theme: string; href: string | null; who: string; detail: string };

/** What each recorded action is called here, and which filter it belongs to. */
function kindOf(action: string): string {
  if (/^submitted/.test(action)) return 'submitted';
  // (before 'published', which these contain)
  if (/unpublish|republish|removed|restore|reinstat|suspend/.test(action)) return 'visibility';
  if (/^deleted/.test(action)) return 'deleted';
  if (/^approved|published/.test(action)) return 'published';
  if (/^rejected/.test(action)) return 'rejected';
  if (/changes requested/.test(action)) return 'changes';
  if (/withdrawn/.test(action)) return 'withdrawn';
  if (/deleted/.test(action)) return 'deleted';
  if (/unpublish|removed|restore|reinstat|suspend/.test(action)) return 'visibility';
  if (/picture/.test(action)) return 'pictures';
  return 'other';
}
const KINDS: [string, string][] = [
  ['', 'Everything'],
  ['submitted', 'Submitted'],
  ['published', 'Approved and published'],
  ['changes', 'Changes requested'],
  ['rejected', 'Turned down'],
  ['withdrawn', 'Withdrawn'],
  ['deleted', 'Deleted by the maker'],
  ['visibility', 'Unpublished, removed, restored'],
  ['pictures', 'Pictures refused'],
  ['other', 'Other'],
];

/**
 * Everything that happened to submitted themes, newest first: submissions, every moderator decision, what makers did
 * themselves (withdrawing, deleting), and refused pictures. Read from the records the actions keep; nothing is changed here.
 */
export default async function History({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const { kind = '', q = '' } = await searchParams;

  const [actions, subs, log] = await Promise.all([db().find('adminActions', null, { limit: 2000 }), db().find('submissions', null, { limit: 2000 }), db().find('modLog', null, { limit: 1000 })]);
  const subOf = new Map(subs.map((s) => [s.id, s]));
  // themes named by what was done to them (a deleted one is named in the record itself)
  const themeIds = [...new Set(actions.filter((a) => a.targetType === 'theme').map((a) => a.targetId))];
  const titleOf = new Map((await Promise.all(themeIds.map((id) => db().get('themes', id)))).filter((t) => !!t).map((t) => [t!.id, t!.title]));
  const people = new Map<string, string>();
  const nameOf = async (id: string | null): Promise<string> => {
    if (!id) return '';
    if (!people.has(id)) people.set(id, (await db().get('people', id))?.username ?? 'deleted account');
    return people.get(id)!;
  };

  const rows: Row[] = [];
  // (a submission is in the audit log already, when it was recorded there: not listed twice)
  const audited = new Set(actions.filter((a) => a.action === 'submitted').map((a) => a.targetId));
  for (const s of subs.filter((x) => !audited.has(x.id)))
    rows.push({ at: s.createdAt, kind: 'submitted', what: s.type === 'new' ? 'Submitted' : `Update submitted (v${s.versionNumber})`, theme: s.meta.title, href: `/moderation/themes/${s.id}`, who: await nameOf(s.submitterId), detail: '' });
  for (const a of actions) {
    const sub = a.targetType === 'submission' ? subOf.get(a.targetId) : undefined;
    const theme = sub?.meta.title ?? (a.targetType === 'theme' ? titleOf.get(a.targetId) ?? a.before.split(' · ')[1] ?? '' : '');
    rows.push({
      at: a.at,
      kind: kindOf(a.action),
      what: a.action.charAt(0).toUpperCase() + a.action.slice(1),
      theme,
      href: sub ? `/moderation/themes/${sub.id}` : null,
      who: await nameOf(a.adminId),
      detail: a.action === 'submitted' || a.action === 'published' ? a.reason : [a.userText && `To the maker: ${a.userText}`, a.reason && a.reason !== 'Withdrawn by its maker' && `Note: ${a.reason}`].filter(Boolean).join(' · '),
    });
  }
  for (const m of log) rows.push({ at: m.createdAt, kind: kindOf(m.action), what: m.action, theme: '', href: null, who: await nameOf(m.actorId), detail: m.note });

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows
    .filter((r) => !kind || r.kind === kind)
    .filter((r) => words.every((w) => `${r.theme} ${r.who} ${r.what} ${r.detail}`.toLowerCase().includes(w)))
    .sort((a, b) => b.at - a.at)
    .slice(0, MOST);
  const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

  return (
    <div className="stack" style={{ gap: 20 }}>
      <p className="muted small" style={{ margin: 0 }}>
        <Link href="/moderation">Moderation</Link> / History
      </p>
      <h1 style={{ margin: 0 }}>History</h1>
      <p className="muted" style={{ margin: 0 }}>Everything that happened to submitted themes, newest first.</p>
      <form className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="field">
          <label htmlFor="kind">What</label>
          <select id="kind" name="kind" defaultValue={kind}>
            {KINDS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={q} placeholder="Theme, username or words" />
        </div>
        <button className="btn">Show</button>
      </form>
      {shown.length === 0 ? (
        <p className="muted">Nothing recorded{kind || q ? ' that matches' : ' yet'}.</p>
      ) : (
        <div className="table-wrap">
          <table style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
                <th>Theme</th>
                <th>By</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={i}>
                  <td className="small" style={{ whiteSpace: 'nowrap' }}>{when(r.at)}</td>
                  <td>{r.what}</td>
                  <td>{r.href ? <Link href={r.href}>{r.theme || 'Submission'}</Link> : r.theme}</td>
                  <td className="small">{r.who && `@${r.who}`}</td>
                  <td className="small">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > MOST && <p className="muted small">Showing the newest {MOST}. Narrow it down to see older ones.</p>}
    </div>
  );
}
