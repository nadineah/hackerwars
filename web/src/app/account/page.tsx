import type { Metadata } from 'next';
import { funFace } from '@/lib/fun-names';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import DeleteAccount from '@/components/DeleteAccount';
import Flash from '@/components/Flash';
import PlanCard from '@/components/PlanCard';
import SignOutButton from '@/components/SignOutButton';
import { AvatarForm, EmailForm, ProfileForm } from '@/components/SettingsForms';
import { contact } from '@/lib/contact';
import { hasPlan } from '@/lib/close-account';
import { endAllSessions, endSession } from '@/lib/auth';
import { getProfile } from '@/lib/repo/accounts';
import { noticesFor } from '@/lib/review/pipeline';
import { isAlert, partsOf } from '@/lib/notices';
import NotificationCenter, { type NoticeItem } from '@/components/NotificationCenter';
import { restrictionOf } from '@/lib/review/records';
import { db, extensionIds } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

async function signOutAction() {
  'use server';
  // (when it could not be made sure the session ended, they stay signed in and are told: on the account page, or, if the
  // account page cannot tell who they are just now, on the sign-in page, which sends them on to it once it can)
  if (!(await endSession())) redirect(`/sign-in?signout=failed&next=${encodeURIComponent('/account?signout=failed')}`);
  redirect('/explore');
}

/** Every browser and the extension, on every device (for a lost or shared computer). */
async function signOutEverywhereAction() {
  'use server';
  const user = await requireUserOrRedirect('/account');
  await endAllSessions(user.id);
  redirect('/sign-in');
}

export default async function Account({ searchParams }: { searchParams: Promise<{ paid?: string; email?: string; signout?: string }> }) {
  const { paid, email: changed, signout } = await searchParams;
  const user = await requireUserOrRedirect('/account');
  // (browsers still signed in; the extension is not counted here)
  const sessions = Math.max(1, (await db().find('webSessions', ['uid', '==', user.id], { limit: 200 })).filter((x) => x.endedAt === null && x.expiresAt > Date.now()).length);
  const profile = (await getProfile(db(), user.id))!;
  const { support } = await contact(db());
  const notices = await noticesFor(db(), user.id, 20);
  const restricted = await restrictionOf(db(), user.id);
  // where each notice leads: the theme to fix, or its public page
  const slugOf = new Map((await Promise.all([...new Set(notices.map((n) => n.themeId).filter((x): x is string => !!x))].map((id) => db().get('themes', id)))).filter((t) => !!t).map((t) => [t!.id, t!.slug]));
  const items: NoticeItem[] = notices
    .filter((n) => !n.dismissed)
    .map((n) => ({ id: n.id, kind: n.kind, title: n.title, ...partsOf(n), at: n.at, isNew: isAlert(n), slug: (n.themeId && slugOf.get(n.themeId)) || null }));
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div>
        <h1 style={{ marginBottom: 4 }}>Account</h1>
        <p className="muted" style={{ margin: 0 }}>{user.email}</p>
      </div>
      {changed === 'changed' && <Flash param="email">Your email address is changed. Sign in with {user.email} from now on.</Flash>}
      {signout === 'failed' && <div className="alert error" role="alert">We couldn’t sign you out just now. Please try again in a moment.</div>}
      {paid && <Flash param="paid" pop>{paid === 'topup' ? 'Credits purchased.' : 'You’re subscribed to Plus.'} Your balance may take a few minutes to update here and in the extension.</Flash>}
      {/* (as wide as Explore and My themes, one card after another: the account itself first, then what is public of it) */}
      <div className="account-cols">
        <div className="stack">
          <section className="card-surface stack" id="plan" aria-labelledby="plan-h">
            <h2 id="plan-h">Plan and credits</h2>
            <PlanCard />
            <p className="muted small">Trouble with your account or a payment? Email <a href={`mailto:${support}`}>{support}</a>.</p>
          </section>
          <NotificationCenter
            items={items}
            unseen={items.filter((n) => n.isNew).length}
            restricted={restricted ? `You can’t publish or update public themes right now${restricted.until ? ` (until ${new Date(restricted.until).toUTCString().slice(0, 16)})` : ''}. Your own themes, and everything you have paid for, work as before.` : ''}
          />
          <section className="card-surface stack" id="email" aria-labelledby="email-h">
            <h2 id="email-h">Email address</h2>
            <EmailForm current={user.email} />
          </section>
        </div>
        <div className="stack">
          <section className="card-surface stack" aria-labelledby="profile">
            <h2 id="profile">Profile</h2>
            <div className="row">
              {profile.avatarId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="avatar" src={`/media/${profile.avatarId}`} alt="Your avatar" width={64} height={64} />
              ) : (
                <span className="avatar fun" aria-hidden="true" style={{ background: funFace(profile.username).background }}>{funFace(profile.username).face}</span>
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
        </div>
      </div>
      <section className="card-surface stack" aria-labelledby="account">
        <h2 id="account">Sign out or leave</h2>
        <div className="row">
          <SignOutButton action={signOutAction} label="Sign out" uid={user.id} extensionIds={extensionIds()} />
          <SignOutButton action={signOutEverywhereAction} label="Sign out everywhere" uid={user.id} extensionIds={extensionIds()} />
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {sessions === 1 ? 'You are signed in on this browser only.' : `You are signed in on ${sessions} browsers.`} Signing out here also signs out the extension in this browser. “Sign out everywhere” signs you out of the website and the extension on every computer: use it if you signed in somewhere you no longer trust.
        </p>
        <p className="muted small">Your email is private and never shown on your profile.</p>
        <DeleteAccount hasPlan={await hasPlan(db(), user.id)} />
      </section>
    </div>
  );
}
