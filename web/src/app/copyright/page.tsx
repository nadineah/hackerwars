import type { Metadata } from 'next';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Copyright Policy' };
export const dynamic = 'force-dynamic';

export default async function Copyright() {
  const c = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Copyright Policy</h1>
      <p className="muted small">Effective December 14, 2026</p>
      <p>
        Web Whimsy respects copyright and responds to notices of claimed infringement under the Digital Millennium Copyright Act
        (17 U.S.C. § 512).
      </p>

      <h2>Reporting a theme that uses your work</h2>
      <p>
        Sign in and press <strong>Report</strong> on the theme’s page, then <strong>It uses my work without permission</strong>. The form
        asks for everything a notice needs. No account? Email your notice to the address below instead.
      </p>
      <section className="card-surface">
        <h2>Where to send a notice</h2>
        <p style={{ margin: 0 }}><a href={`mailto:${c.copyright}?subject=Copyright%20notice`}>{c.copyright}</a></p>
        {c.agent && <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{c.agent}</p>}
      </section>

      <h2>What a notice must include</h2>
      <ul className="stack">
        <li>The work you say is being infringed (or, for several works, a list of them).</li>
        <li>The theme that uses it, with its page address, so we can find it.</li>
        <li>Your name, email, and a postal address or phone number.</li>
        <li>A statement that you believe in good faith that the use isn’t allowed by the owner, its agent or the law.</li>
        <li>A statement that your notice is accurate and, under penalty of perjury, that you are the owner or may act for them.</li>
        <li>Your signature. Typing your full name is fine.</li>
      </ul>

      <h2>What happens next</h2>
      <p>
        When a notice arrives, the theme is hidden at once while we check it. If the notice is complete, the theme stays down and we tell
        its maker, sending them the notice. If something is missing, we ask you for it. If it isn’t a valid notice, the theme goes back up.
      </p>

      <h2>If your theme was taken down by mistake</h2>
      <p>
        You can send a counter-notice from your theme’s edit page, or by email to the same address. It must include:
      </p>
      <ul className="stack">
        <li>What was removed, and where it was.</li>
        <li>A statement, under penalty of perjury, that you believe in good faith it was removed by mistake or misidentification.</li>
        <li>
          Your name, address and phone number; a statement that you accept the jurisdiction of the federal district court for your address
          (or, outside the United States, any judicial district where Web Whimsy can be found); and that you will accept legal papers from
          whoever sent the notice, or their agent.
        </li>
        <li>Your signature. Typing your full name is fine.</li>
      </ul>
      <p>
        We send a complete counter-notice to whoever sent the notice, and tell them the theme will come back. Unless they tell us they have
        gone to court to stop it, we put the theme back no sooner than 10 and no later than 14 business days after we received the
        counter-notice. A theme can still stay down if something else, such as a separate report, applies to it.
      </p>

      <h2>Repeat infringers</h2>
      <p>
        We review the account of anyone whose themes have been taken down for infringement more than once, and close the accounts of repeat
        infringers in appropriate circumstances.
      </p>

      <h2>False claims</h2>
      <p>
        Knowingly misrepresenting that something infringes, or that it was removed by mistake, can make you liable for damages
        (17 U.S.C. § 512(f)).
      </p>
    </div>
  );
}
