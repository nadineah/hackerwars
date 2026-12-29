import { notFound } from 'next/navigation';
import { funFace } from '@/lib/fun-names';
import type { Metadata } from 'next';
import ThemeCard, { FIRST_ROW } from '@/components/ThemeCard';
import { getProfileByUsername } from '@/lib/repo/accounts';
import { listThemesByCreator } from '@/lib/repo/themes';
import CollectionCard from '@/components/CollectionCard';
import { listPublicCollections } from '@/lib/repo/collections';
import { db } from '@/lib/server';

export const dynamic = 'force-dynamic';
type Params = { username: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { username } = await params;
  const p = await getProfileByUsername(db(), username);
  return { title: p ? `@${p.username}` : 'Creator not found' };
}

/** Public profile: username, avatar, bio, join date and PUBLISHED themes only. Never their name, email, drafts or saves. */
export default async function Creator({ params }: { params: Promise<Params> }) {
  const { username } = await params;
  const profile = await getProfileByUsername(db(), username);
  if (!profile) notFound();
  const published = await listThemesByCreator(db(), profile.username);
  const collections = await listPublicCollections(db(), { username: profile.username });
  return (
    <>
      <div className="profile-head">
        {profile.avatarId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="avatar" src={`/media/${profile.avatarId}`} alt="" width={88} height={88} />
        ) : (
          <div className="avatar fun" aria-hidden="true" style={{ background: funFace(profile.username).background }}>{funFace(profile.username).face}</div>
        )}
        <div>
          <h1 style={{ margin: 0 }}>
            @{profile.username}
            {profile.official && <span className="badge official" style={{ marginLeft: 10, verticalAlign: 'middle' }}>Official</span>}
          </h1>
          <p className="muted" style={{ margin: '4px 0' }}>Joined {new Date(profile.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long' })}</p>
          {profile.bio && <p style={{ margin: 0 }}>{profile.bio}</p>}
        </div>
      </div>
      {collections.length > 0 && (
        <>
          <h2>{collections.length === 1 ? '1 collection' : `${collections.length} collections`}</h2>
          <div className="grid collections" style={{ marginBottom: 32 }}>{collections.map((c) => <CollectionCard key={c.id} collection={c} first />)}</div>
        </>
      )}
      <h2>{published.length === 1 ? '1 theme' : `${published.length} themes`}</h2>
      {published.length > 0 ? (
        <div className="grid">{published.map((t, i) => <ThemeCard key={t.id} theme={t} first={i < FIRST_ROW} />)}</div>
      ) : (
        <div className="empty"><p>@{profile.username} has not published any themes yet.</p></div>
      )}
    </>
  );
}
