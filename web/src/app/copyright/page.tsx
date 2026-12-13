import type { Metadata } from 'next';
import { LegalNotice } from '@/components/LegalNotice';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Copyright' };
export const dynamic = 'force-dynamic';

export default async function Copyright() {
  const c = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Copyright</h1>
      <LegalNotice />
      <p>If a theme on Web Whimsy uses your work without permission, sign in and press <strong>Report</strong> on its page, then <strong>It uses my work without permission</strong>. The theme is hidden right away while we look at your notice. No account? Email the notice to us instead.</p>
      <section className="card-surface">
        <h2>Where to send a notice</h2>
        <p style={{ margin: 0 }}><a href={`mailto:${c.copyright}?subject=Copyright%20notice`}>{c.copyright}</a></p>
        {c.agent && <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{c.agent}</p>}
      </section>
      <h2>What to include</h2>
      <ul className="stack">
        <li>What work is yours.</li>
        <li>The address of the theme’s page, so we can find it.</li>
        <li>Your name and email, and a phone number if you like.</li>
        <li>A statement that you believe in good faith that the use isn’t allowed by the owner, its agent or the law.</li>
        <li>A statement that what you wrote is accurate and, under penalty of perjury, that you are the owner or may act for them.</li>
        <li>Your signature. Typing your full name is fine.</li>
      </ul>
      <h2>If your theme was removed by mistake</h2>
      <p>Write to the same address with a counter-notice:</p>
      <ul className="stack">
        <li>What was removed, and where it was.</li>
        <li>A statement, under penalty of perjury, that you believe in good faith it was removed by mistake.</li>
        <li>Your name, address and phone number, that you accept the jurisdiction of your federal district court (or, outside the US, any where we can be found), and that you will accept legal papers from whoever complained.</li>
        <li>Your signature. Typing your full name is fine.</li>
      </ul>
      <p>We send it to whoever complained, and may put the theme back after 10 to 14 business days if they don’t go to court. Accounts that repeatedly infringe are closed.</p>
    </div>
  );
}
