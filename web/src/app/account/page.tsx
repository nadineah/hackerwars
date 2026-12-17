import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import DeleteAccount from '@/components/DeleteAccount';
import PlanCard from '@/components/PlanCard';
import { AvatarForm, ProfileForm } from '@/components/SettingsForms';
import { contact } from '@/lib/contact';
import { hasPlan } from '@/lib/close-account';
import { endSession } from '@/lib/auth';
import { getProfile } from '@/lib/repo/accounts';
import { noticesFor } from '@/lib/review/pipeline';
import { restrictionOf } from '@/lib/review/records';
import { db } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

async function signOutAction() {
  'use server';
  await endSession();
  redirect('/explore');
}

export default async function Account({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { paid } = await searchParams;
  const user = await requireUserOrRedirect('/account');
  const profile = (await getProfile(db(), user.id))!;
  const { support } = await contact(db());
  const notices = await noticesFor(db(), user.id, 20);
  const restricted = await restrictionOf(db(), user.id);
  // where each notice leads: the theme to fix, or its public page
  const slugOf = new Map((await Promise.all([...new Set(notices.map((n) => n.themeId).filter((x): x is string => !!x))].map((id) => db().get('themes', id)))).filter((t) => !!t).map((t) => [t!.id, t!.slug]));
  // seen now: shown as new this once, then no longer counted on the Account tab
  const unread = notices.filter((n) => !n.read);
  if (unread.length) await db().tx(async (t) => unread.forEach((n) => t.set('notices', { ...n, read: true })));
  return (
    <div className="narrow stack" style={{ margin: '0 auto', gap: 24 }}>
      <div>
        <h1 style={{ marginBottom: 4 }}>Account</h1>
        <p className="muted" style={{ margin: 0 }}>{user.email}</p>
      </div>
      {paid && <div className="alert ok" role="status">Thank you! It can take a few seconds to show here and in the extension.</div>}
      {(notices.length > 0 || restricted) && (
        <section className="card-surface stack" id="themes" aria-labelledby="themes-h">
          <h2 id="themes-h">Your public themes</h2>
          {restricted && <div className="alert error" role="status">You can’t publish or update public themes right now{restricted.until ? ` (until ${new Date(restricted.until).toUTCString().slice(0, 16)})` : ''}. Your own themes, and everything you have paid for, work as before.</div>}
          <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {notices.map((n) => {
              const slug = n.themeId ? slugOf.get(n.themeId) : undefined;
              const act = n.kind === 'changes' || n.kind === 'rejected';
              return (
                <li key={n.id} className={`notice${n.read ? '' : ' new'}${act ? ' act' : ''}`}>
                  <div className="spread">
                    <strong>{n.title}</strong>
                    <span className="muted small">
                      {!n.read && <span className="badge">New</span>} {new Date(n.at).toUTCString().slice(5, 16)}
                    </span>
                  </div>
                  <p className="small" style={{ margin: '6px 0 0' }}>{n.text}</p>
                  {n.message && (
                    <div className="notice-message">
                      <div className="small muted">Message from the moderator</div>
                      <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{n.message}</p>
                    </div>
                  )}
                  {slug && (
                    <div style={{ marginTop: 10 }}>
                      {n.kind === 'changes' ? (
                        <Link className="btn small" href={`/themes/${slug}/edit`}>Make the changes</Link>
                      ) : n.kind === 'published' ? (
                        <Link className="btn secondary small" href={`/themes/${slug}`}>See it in the library</Link>
                      ) : (
                        <Link className="btn secondary small" href={`/themes/${slug}/edit`}>Open the theme</Link>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="card-surface stack" id="plan" aria-labelledby="plan-h">
        <h2 id="plan-h">Plan and credits</h2>
        <PlanCard />
        <p className="muted small">Trouble with your account or a payment? Email <a href={`mailto:${support}`}>{support}</a>.</p>
      </section>
      <section className="card-surface stack" aria-labelledby="profile">
        <h2 id="profile">Profile</h2>
        <div className="row">
          {profile.avatarId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="avatar" src={`/media/${profile.avatarId}`} alt="Your avatar" width={64} height={64} />
          ) : (
            <span className="avatar" aria-hidden="true" />
          )}
          <p className="muted small">
            Public page: <Link href={`/creators/${profile.username}`}>/creators/{profile.username}</Link>
          </p>
        </div>
        <ProfileForm username={profile.username} displayName={profile.displayName} bio={profile.bio} />
      </section>
      <section className="card-surface stack" aria-labelledby="avatar-h">
        <h2 id="avatar-h">Avatar</h2>
        <AvatarForm hasAvatar={!!profile.avatarId} />
      </section>
      <section className="card-surface stack" aria-labelledby="account">
        <h2 id="account">Sign out or leave</h2>
        <form action={signOutAction}><button className="btn secondary small">Sign out</button></form>
        <p className="muted small">Your email is private and never shown on your profile.</p>
        <DeleteAccount hasPlan={await hasPlan(db(), user.id)} />
      </section>
    </div>
  );
}
