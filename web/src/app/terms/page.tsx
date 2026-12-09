import type { Metadata } from 'next';
import { LegalNotice } from '@/components/LegalNotice';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Terms' };

export const dynamic = 'force-dynamic';

export default async function Terms() {
  const { support } = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Terms of use</h1>
      <LegalNotice />
      <ul className="stack">
        <li>
          <strong>Themes are provided as is.</strong> Websites change, so a theme may stop working or look different. Compatibility notes on each theme describe what was checked.
        </li>
        <li>
          <strong>You own what you publish</strong> and you grant the license you select on the theme. By publishing you confirm you have the right to share the style sheet and screenshots.
        </li>
        <li>
          <strong>Moderation.</strong> We may unpublish themes or remove accounts that break the community guidelines.
        </li>
        <li>
          <strong>Third-party websites</strong> are not affiliated with Web Whimsy. Themes only change how a page looks in your own browser.
        </li>
      </ul>
      <p>Questions? Email <a href={`mailto:${support}`}>{support}</a>.</p>
      <p className="muted small">Governing law and liability wording must be added by the site owner.</p>
    </div>
  );
}
