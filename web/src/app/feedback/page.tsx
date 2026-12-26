import type { Metadata } from 'next';
import FeedbackForm from '@/components/FeedbackForm';
import { currentProfile } from '@/lib/session';

export const metadata: Metadata = { title: 'Feedback', description: 'Tell Web Whimsy about a bug, something the AI keeps getting wrong, or an idea.' };

/** Feedback and bug reports: a form that is mailed to us (lib/feedback.ts). Open to everyone, signed in or not. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const sp = await searchParams;
  const version = typeof sp.v === 'string' && /^[\w.+-]{1,30}$/.test(sp.v) ? sp.v : '';
  const me = (await currentProfile().catch(() => null)) as { username?: string; email?: string } | null;
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Feedback</h1>
      <p className="muted" style={{ margin: 0 }}>
        Found a bug, or something the AI keeps getting wrong? Have an idea? Tell us here. The more exactly you describe what you did and what
        happened, the sooner we can fix it.
      </p>
      <FeedbackForm version={version} username={me?.username ?? ''} email={me?.email ?? ''} />
    </div>
  );
}
