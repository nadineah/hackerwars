import Link from 'next/link';
import type { Metadata } from 'next';
import { toggleSaveAction } from '@/app/actions';
import { DeleteThemeButton, VisibilityButtons, WithdrawButton } from '@/components/ThemeActions';
import Flash from '@/components/Flash';
import InstalledBadge from '@/components/InstalledBadge';
import ThemeCard from '@/components/ThemeCard';
import { listOwnThemes, listSaved, type ThemeCard as Card } from '@/lib/repo/themes';
import { listOwnCollections, SHOWN_FROM } from '@/lib/repo/collections';
import { CollectionVisibility, DeleteCollection } from '@/components/CollectionActions';
import { StackIcon } from '@/components/CollectionCard';
import { reviewStateFor } from '@/lib/review/pipeline';
import { db, extensionIds } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';
import CollectionCard from '@/components/CollectionCard';
import { listPublicCollections } from '@/lib/repo/collections';
import { toggleCollectionLikeAction } from '@/app/actions';

export const metadata: Metadata = { title: 'My themes' };
export const dynamic = 'force-dynamic';

/** A version sent for review and not decided yet (the number), else null. */
type Waiting = number | null;
const WAITING = ['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR'];

function Row({ t, ids, actions, waiting = null, changes = false, held = false }: { t: Card; ids: string[]; actions: React.ReactNode; waiting?: Waiting; changes?: boolean; held?: boolean }) {
  return (
    <li className="card-surface spread" style={{ padding: 14 }}>
      <div>
        <strong>{t.title}</strong> <span className="muted small">· {t.siteName}</span>
        <div className="row small muted" style={{ marginTop: 4 }}>
          <span className="badge">{t.status === 'draft' ? (waiting ? 'Awaiting review' : changes ? 'Changes requested' : 'Draft') : t.status === 'published' ? `Published${t.version ? ` · v${t.version}` : ''}` : held ? 'Hidden by a moderator' : 'Unpublished'}</span>
          {waiting && t.status !== 'draft' && <span className="badge">Update v{waiting} awaiting review</span>}
          <InstalledBadge themeId={t.id} currentVersion={t.version} extensionIds={ids} />
        </div>
      </div>
      <div className="row">{actions}</div>
    </li>
  );
}

export default async function Library({ searchParams }: { searchParams: Promise<{ deleted?: string; collection?: string }> }) {
  const user = await requireUserOrRedirect('/library');
  const sp = await searchParams;
  const saved = await listSaved(db(), user.id);
  // (a collection all of whose themes are liked is shown as the collection; a single liked theme of one, by itself)
  const savedIds = new Set(saved.map((t) => t.id));
  const likedCollections = saved.length ? (await listPublicCollections(db())).filter((c) => c.themes.length > 0 && c.themes.every((t) => savedIds.has(t.id))) : [];
  const inLiked = new Set(likedCollections.flatMap((c) => c.themes.map((t) => t.id)));
  const likedAlone = saved.filter((t) => !inLiked.has(t.id));
  const own = await listOwnThemes(db(), user.id);
  const collections = await listOwnCollections(db(), user.id);
  // what is waiting for review: said as such, not as a draft
  const changesAsked = new Set<string>();
  // (one a moderator took down cannot be put back by its maker)
  const byModeration = new Set((await Promise.all(own.filter((t) => t.status === 'unpublished').map((t) => db().get('themes', t.id)))).filter((t) => t?.unpublishedBy === 'moderation').map((t) => t!.id));
  const pending = new Map(
    await Promise.all(
      own.map(async (t) => {
        const s = (await reviewStateFor(db(), user.id, t.id)).submission;
        if (s?.status === 'CHANGES_REQUESTED') changesAsked.add(t.id);
        return [t.id, s && WAITING.includes(s.status) ? { version: s.versionNumber, id: s.id } : null] as const;
      }),
    ),
  );
  const waitingOf = new Map<string, Waiting>([...pending].map(([id, p]) => [id, p?.version ?? null]));
  const inReview = own.filter((t) => t.status === 'draft' && waitingOf.get(t.id));
  const drafts = own.filter((t) => t.status === 'draft' && !waitingOf.get(t.id));
  const published = own.filter((t) => t.status !== 'draft');
  const ids = extensionIds();

  return (
    <div className="stack" style={{ gap: 28 }}>
      <div className="spread">
        <h1 style={{ margin: 0 }}>My themes</h1>
        <div className="row">
          {published.length > 0 && (
            <Link className="btn secondary" href="/collections/new">
              New collection
            </Link>
          )}
          <Link className="btn" href="/publish">
            Share a theme
          </Link>
        </div>
      </div>
      {sp.deleted && <Flash param="deleted">Theme deleted.</Flash>}
      {sp.collection && <Flash param="collection">Collection deleted. Its themes are as they were.</Flash>}

      <section aria-labelledby="saved">
        <h2 id="saved">Liked themes</h2>
        <p className="muted small">Themes you liked, to find again. To use one, open it and press Apply.</p>
        {saved.length === 0 ? (
          <div className="empty">
            <p>Nothing liked yet. Press the heart on a theme you like.</p>
            <Link className="btn secondary" href="/explore">
              Explore themes
            </Link>
          </div>
        ) : (
          <ul className="grid" style={{ listStyle: 'none', padding: 0 }}>
            {likedCollections.map((c) => (
              <li key={c.id} className="stack" style={{ gap: 8 }}>
                <CollectionCard collection={c} />
                <div className="row">
                  <form action={toggleCollectionLikeAction.bind(null, c.id, c.slug, false)}>
                    <button className="btn secondary small" type="submit">Unlike</button>
                  </form>
                </div>
              </li>
            ))}
            {likedAlone.map((t) => (
              <li key={t.id} className="stack" style={{ gap: 8 }}>
                {t.status === 'published' ? <ThemeCard theme={t} /> : <div className="empty"><p>This theme isn’t available right now.</p></div>}
                <div className="row">
                  <InstalledBadge themeId={t.id} currentVersion={t.version} extensionIds={ids} />
                  <form action={toggleSaveAction.bind(null, t.id, t.slug, false)}>
                    <button className="btn secondary small" type="submit">
                      Unlike
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="published">
        <h2 id="published">My published themes</h2>
        {published.length === 0 ? (
          <p className="muted">You have not published a theme yet.</p>
        ) : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {published.map((t) => (
              <Row
                key={t.id}
                t={t}
                ids={ids}
                waiting={waitingOf.get(t.id) ?? null}
                held={byModeration.has(t.id)}
                actions={
                  <>
                    {t.status === 'published' && (
                      <Link className="btn secondary small" href={`/themes/${t.slug}`}>
                        View
                      </Link>
                    )}
                    {/* (a published version is not changed: a new one starts from it; one a moderator took down cannot have one) */}
                    {/* (one a moderator took down: its page says why, and how to dispute a copyright notice) */}
                    <Link className="btn secondary small" href={`/themes/${t.slug}/edit`}>
                      {byModeration.has(t.id) ? 'Open' : `Create v${(t.version ?? 0) + 1}`}
                    </Link>
                    {pending.get(t.id) && <WithdrawButton submissionId={pending.get(t.id)!.id} />}
                    <VisibilityButtons themeId={t.id} status={t.status} byModerator={byModeration.has(t.id)} />
                    <DeleteThemeButton themeId={t.id} draft={false} />
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>

      {(published.length > 0 || collections.length > 0) && (
        <section aria-labelledby="my-collections">
          <div className="spread">
            <h2 id="my-collections" style={{ margin: 0 }}>My collections</h2>
            <Link className="btn secondary small" href="/collections/new">New collection</Link>
          </div>
          <p className="muted small">Bundle your published themes, such as one look made for several websites. People can apply a whole collection in one go.</p>
          {collections.length === 0 ? (
            <p className="muted">No collections yet.</p>
          ) : (
            <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
              {collections.map((c) => (
                <li key={c.id} className="card-surface spread" style={{ padding: 14 }}>
                  <div>
                    <strong>{c.title}</strong>{' '}
                    <span className="muted small collection-count">· <StackIcon size={13} /> {c.all.length} {c.all.length === 1 ? 'theme' : 'themes'}</span>
                    <div className="row small muted" style={{ marginTop: 4 }}>
                      <span className="badge">{c.byModerator ? 'Made private by a moderator' : c.status === 'private' ? 'Private' : c.listed ? 'Public' : `Not shown yet: needs ${SHOWN_FROM} published themes`}</span>
                      {c.all.length > c.themes.length && c.themes.length >= SHOWN_FROM && <span>{c.all.length - c.themes.length} not public now</span>}
                    </div>
                  </div>
                  <div className="row">
                    <Link className="btn secondary small" href={`/collections/${c.slug}`}>View</Link>
                    <Link className="btn secondary small" href={`/collections/${c.slug}/edit`}>Edit</Link>
                    {!c.byModerator && <CollectionVisibility id={c.id} status={c.status} />}
                    <DeleteCollection id={c.id} title={c.title} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {inReview.length > 0 && (
        <section aria-labelledby="in-review">
          <h2 id="in-review">Awaiting review</h2>
          <p className="muted small">Sent for review and private until approved. You can keep working on a new version in the meantime.</p>
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {inReview.map((t) => (
              <Row
                key={t.id}
                t={t}
                ids={ids}
                waiting={waitingOf.get(t.id) ?? null}
                actions={
                  <>
                    <Link className="btn secondary small" href={`/themes/${t.slug}/edit?step=3`}>
                      See submission
                    </Link>
                    <Link className="btn small" href={`/themes/${t.slug}/edit`}>
                      Make a new version
                    </Link>
                    <WithdrawButton submissionId={pending.get(t.id)!.id} />
                  </>
                }
              />
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="drafts">
        <h2 id="drafts">Drafts</h2>
        <p className="muted small">Only you can see drafts.</p>
        {drafts.length === 0 ? (
          <p className="muted">No drafts.</p>
        ) : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {drafts.map((t) => (
              <Row
                key={t.id}
                t={t}
                ids={ids}
                changes={changesAsked.has(t.id)}
                actions={
                  <>
                    <Link className="btn small" href={`/themes/${t.slug}/edit`}>
                      {changesAsked.has(t.id) ? 'Make requested changes' : 'Continue editing'}
                    </Link>
                    <DeleteThemeButton themeId={t.id} draft />
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
