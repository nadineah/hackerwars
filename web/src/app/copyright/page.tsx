import type { Metadata } from 'next';
import Link from 'next/link';
import { dmca, postalLines, publicDmca } from '@/lib/dmca';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Copyright Policy (DMCA)', description: 'How to report copyright infringement on Web Whimsy, and our designated DMCA agent.' };
export const dynamic = 'force-dynamic';

/** The DMCA policy. The agent's details come from one place (lib/dmca.ts, set on Moderation → Copyright agent). */
export default async function Copyright() {
  const d = publicDmca(await dmca(db()));
  const { agent, provider, registration } = d;
  const mail = `mailto:${agent.email}?subject=Copyright%20notice`;
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Copyright Policy (DMCA)</h1>
      <p className="muted small">Effective December 17, 2026</p>
      <p>
        Web Whimsy is operated by {provider.legalName} (“Web Whimsy”, “we”). We respect copyright and respond to notices of claimed
        infringement under the Digital Millennium Copyright Act (17 U.S.C. § 512). This policy is part of our{' '}
        <Link href="/terms">Terms of Service</Link>.
      </p>

      <h2>Reporting a theme that uses your work</h2>
      <p>
        You don’t need a Web Whimsy account. Email your notice to our designated agent at <a href={mail}>{agent.email}</a>, or send it by
        post to the address below. If you have an account, you can also press <strong>Report</strong> on the theme’s page and choose{' '}
        <strong>It uses my work without permission</strong>: that form asks for everything a notice needs.
      </p>

      <section className="card-surface stack" aria-labelledby="agent">
        <h2 id="agent" style={{ margin: 0 }}>Designated agent</h2>
        <address style={{ fontStyle: 'normal', whiteSpace: 'pre-line' }}>
          {agent.name}
          {'\n'}
          {agent.organization}
          {'\n'}
          {postalLines(agent).join('\n')}
        </address>
        <dl className="facts" style={{ margin: 0 }}>
          <dt>Email</dt>
          <dd><a href={mail}>{agent.email}</a></dd>
          <dt>Telephone</dt>
          <dd><a href={`tel:${agent.phone.replace(/[^\d+]/g, '')}`}>{agent.phone}</a></dd>
          <dt>Service provider</dt>
          <dd>{provider.legalName}{registration.alternateNames.length ? ` (also ${registration.alternateNames.join(', ')})` : ''}</dd>
          <dt>Registration</dt>
          <dd>
            {registration.number}, in the{' '}
            <a href={registration.directoryUrl} target="_blank" rel="noopener noreferrer">U.S. Copyright Office DMCA Designated Agent Directory</a>
          </dd>
        </dl>
        <p className="muted small" style={{ margin: 0 }}>This address and phone number are for copyright notices and counter-notices only. For anything else, see the contact addresses at the bottom of the page.</p>
      </section>

      <h2>What a notice must include</h2>
      <ul className="stack">
        <li>Your physical or electronic signature. Typing your full name is fine.</li>
        <li>The copyrighted work you say is being infringed (or, for several works, a representative list of them).</li>
        <li>The material you say infringes, and enough to find it: the theme’s page address (for example, webwhimsy.com/themes/…).</li>
        <li>Your contact information: name, postal address, telephone number and email.</li>
        <li>A statement that you believe in good faith that the use isn’t authorized by the copyright owner, its agent or the law.</li>
        <li>A statement that the information in your notice is accurate and, under penalty of perjury, that you are the owner or authorized to act for the owner.</li>
      </ul>

      <h2>What happens next</h2>
      <p>
        When a notice arrives, the theme is hidden while we check it. If the notice is complete, the theme stays down and we tell its maker,
        sending them a copy of the notice. If something is missing, we ask you for it. If it isn’t a valid notice, the theme goes back up.
      </p>

      <h2>If your theme was taken down by mistake</h2>
      <p>You can send a counter-notice from your theme’s edit page, or by email or post to the designated agent above. It must include:</p>
      <ul className="stack">
        <li>Your physical or electronic signature. Typing your full name is fine.</li>
        <li>What was removed, and where it was before it was removed (the theme’s page address).</li>
        <li>A statement, under penalty of perjury, that you believe in good faith it was removed by mistake or misidentification.</li>
        <li>
          Your name, address and telephone number; a statement that you consent to the jurisdiction of the federal district court for your
          address (or, outside the United States, any judicial district where Web Whimsy can be found); and that you will accept service of
          process from whoever sent the notice, or their agent.
        </li>
      </ul>
      <p>
        We forward a complete counter-notice to whoever sent the notice, and tell them the theme will come back. Unless they tell us they have
        filed a court action to stop it, we put the theme back no sooner than 10 and no later than 14 business days after we received the
        counter-notice. A theme can still stay down if something else applies to it, such as a separate report or a legal hold.
      </p>

      <h2>Repeat infringers</h2>
      <p>
        We keep a record of the themes taken down after copyright notices. When an account has had themes taken down more than once, we
        review it: we may stop it from publishing themes, and we close the accounts of repeat infringers in appropriate circumstances.
        Notices that were withdrawn, and themes put back after a counter-notice, are not counted against anyone.
      </p>

      <h2>False claims</h2>
      <p>
        Knowingly misrepresenting that something infringes, or that it was removed by mistake, can make you liable for damages
        (17 U.S.C. § 512(f)).
      </p>
    </div>
  );
}
