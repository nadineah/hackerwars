import type { Metadata } from 'next';
import Link from 'next/link';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Terms of Service' };

export const dynamic = 'force-dynamic';

export default async function Terms() {
  const { support, address } = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Terms of Service</h1>
      <p className="muted small">Effective December 26, 2026</p>
      <p>
        These terms are an agreement between you and WEB WHIMSY LLC (“Web Whimsy”, “we”), which operates Web Whimsy: the browser
        extension, webwhimsy.com and the theme gallery. By using Web Whimsy you agree to them,
        and to our <Link href="/community-guidelines">Community Guidelines</Link>, <Link href="/copyright">Copyright Policy</Link> and{' '}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>1. Who can use it</h2>
      <p>You must be at least 13 years old. You’re responsible for your account and what is done with it: tell us at once if someone else uses it.</p>

      <h2>2. What Web Whimsy does</h2>
      <p>
        Web Whimsy changes how websites look in your own browser. Nobody else sees your design, and nothing on the website itself changes.
        Websites aren’t affiliated with Web Whimsy, and you must still follow their own terms. Websites change, so a design or theme may
        stop working or look different. You can turn a design off at any time. A design can also include a script that changes how a page
        behaves for you (“Interactive Effects”); section 3 says how that works.
      </p>

      <h2>3. Designing with AI</h2>
      <ul className="stack">
        <li>
          AI can be wrong. A design may hide, move or change parts of a page, so check it before relying on the page, and turn it off when
          something looks wrong.
        </li>
        <li>
          Don’t use Web Whimsy to make a website misleading, to fake or hide its controls or warnings, to collect anyone’s sign-in or payment
          details, or to get around security. That goes for scripts too.
        </li>
        <li>
          <strong>Scripts (Interactive Effects).</strong> When you ask for something that needs it, the AI can write JavaScript that runs in
          your browser on the website you are designing. A script can read what is on that website’s pages, change them and use the network,
          as the website itself can. Scripts run only after you have turned on Chrome’s “Allow User Scripts” setting for Web Whimsy. While
          the AI works on a request of yours, it may try the script it is writing on that page, to check that it works. A script is kept,
          and runs on your later visits, only after you approved that exact script, which we show you when the AI has finished. A changed
          script asks again, and you can turn a script off at any time. Read a script before you approve it. AI can be wrong: we can’t promise that a script is safe or that it does only what its description says,
          and you use scripts at your own risk.
        </li>
        <li>
          We can’t promise that what the AI makes is unique, free of other people’s rights, or protected by copyright.
        </li>
      </ul>

      <h2>4. Your designs and shared themes</h2>
      <ul className="stack">
        <li>
          <strong>Your designs are yours.</strong> They stay on your computer unless you share them. We use what you send only to provide,
          secure and moderate the service.
        </li>
        <li>
          <strong>Sharing gives a theme to everyone.</strong> When you share a theme, you dedicate it to the public domain under{' '}
          <a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noopener noreferrer">CC0</a>: anyone, including Web Whimsy, may
          copy, change and share it again, for any purpose, without crediting you. This can’t be taken back for copies people already have.
        </li>
        <li>
          <strong>Only share what you may.</strong> By sharing you confirm you have the right to give away its style sheet, pictures and
          screenshots this way.
        </li>
        <li>
          <strong>Unpublishing</strong> removes a theme from the gallery, so it can no longer be installed. Copies people already installed
          aren’t changed remotely.
        </li>
      </ul>

      <h2 id="publishing">4a. Public theme submissions and publishing privileges</h2>
      <ul className="stack">
        <li>
          Web Whimsy may let eligible users submit themes and related content for its public theme library. The ability to submit,
          publish, distribute or update public themes is a discretionary privilege. It is not a guaranteed feature or entitlement of any
          plan, credit purchase or other payment.
        </li>
        <li>
          All submitted content is reviewed. To the extent the law allows, Web Whimsy may, at its discretion, approve, reject, restrict,
          suspend, remove or decline to distribute any submitted content, with or without notice. Every new public theme, and every update
          to one, is approved by a person before it is published; until then it stays private, and an update does not replace the version
          already published.
        </li>
        <li>
          Web Whimsy may temporarily or permanently restrict or revoke a user’s public theme submission and publishing privileges for any
          reason, subject to applicable law.
        </li>
        <li>
          Paying for a plan, credits or other services does not guarantee approval, publication, continued distribution, or the restoration
          of publishing privileges. A restriction on public publishing does not by itself affect private theme creation and customization
          features you paid for.
        </li>
        <li>Nothing in these terms limits any mandatory consumer rights or remedies the law gives you.</li>
      </ul>
      <h3>Moderation and review</h3>
      <p>
        Web Whimsy may use automated systems, third-party moderation services and human review to evaluate submitted content for security,
        safety, technical compatibility and compliance with these terms and the <Link href="/community-guidelines">Community Guidelines</Link>.
        We don’t guarantee that a submission will be reviewed within a particular time, or that content approved before will stay available
        forever. You are responsible for having the rights needed to submit and distribute your content. We may keep relevant records, and
        disclose information when the law requires or allows it. A shared theme that includes a script gets an additional security review,
        by automated systems (including an AI model) and by a person, and is published only when a moderator has approved that exact
        script. That review reduces risk; it is not a promise that a script is safe. A script that comes with a theme you install does not
        run until you approve it yourself, and we may withdraw a published script at any time. Before your first public submission we ask you to accept these submission
        terms, and we record which version you accepted and when; we ask again after a material change.
      </p>

      <h2>5. Pictures our AI makes</h2>
      <ul className="stack">
        <li>
          <strong>Yours to use.</strong> You may use pictures our AI makes for you in your designs, for anything you like.
        </li>
        <li>
          <strong>Why we keep them.</strong> Making a new picture from nothing costs money and takes time. When our AI can start from a good
          picture it made before, it’s faster, cheaper and often better, which keeps Web Whimsy fast and affordable. So Web Whimsy keeps a
          copy of each one, and may study, change and reuse them, including in other people’s designs. We don’t use them to train AI models.
        </li>
        <li>
          <strong>Pictures you change.</strong> If you change a picture our AI made, we may keep your changed version too. We won’t put it in
          anyone else’s design as it is, but we may change it further and reuse our changed version.
        </li>
        <li>
          <strong>What we never keep:</strong> pictures made from something you uploaded.
        </li>
        <li>
          <strong>Never linked to you.</strong> When our AI starts from a picture we kept, nothing in it or about it says who it came from.
        </li>
        <li>
          <strong>Removal.</strong> We may remove any picture, everywhere it’s used, if it breaks our Community Guidelines or the law.
        </li>
      </ul>

      <h2>6. Plans, credits and payment</h2>
      <ul className="stack">
        <li>
          Designing with AI uses credits. Each account gets 50 free credits once to try the Subtle and Themed levels.
          Plus costs $6.99 a month and includes the Bold and Ultra levels, adjustable AI thinking settings and 500 credits each month.
          You’ll see the price before you pay.
        </li>
        <li>
          Free AI use has daily and weekly limits shared across all accounts. If we reach either limit, you can use your remaining free
          credits again when that day or week ends. These limits don’t affect paid credits.
        </li>
        <li>
          Each AI request uses credits according to what it really costs to run. Monthly credits that are left at the end of the month don’t
          carry over.
        </li>
        <li>
          With a plan you can add credits: 400 for $5, or 850 for $10. Added credits don’t expire.
        </li>
        <li>
          Without a plan, you can install two different decorative themes from the gallery in total. Accessibility themes are always free,
          and you can reinstall themes you’ve already acquired at any time. To prevent automated bulk downloads, Plus has a safeguard
          of 200 new decorative gallery themes per calendar month. If you reach it, email <a href="mailto:help@webwhimsy.com">help@webwhimsy.com</a>
          to get more themes.
        </li>
        <li>
          Your plan renews every month until you cancel. Cancel any time under <strong>Manage or cancel plan</strong> in your account. You keep
          your plan until the end of the month you paid for, and credits you added stay usable. Deleting your account also cancels your plan.
        </li>
        <li>
          Payments are handled by Stripe. If you think you were charged by mistake, write to <a href={`mailto:${support}`}>{support}</a>. If a
          payment is refunded, the credits it bought are taken back. If a payment is disputed, the account is paused until we have looked at
          it. Nothing here limits refund or cancellation rights the law gives you.
        </li>
        <li>We will tell you before a price change applies to you.</li>
      </ul>

      <h2>7. Rules and moderation</h2>
      <p>
        Follow the <Link href="/community-guidelines">Community Guidelines</Link>. Don’t abuse limits, use someone else’s account, or try to
        get around review, moderation or our security. We may reject submissions, unpublish themes, stop an account from sharing, suspend or close accounts that break
        these terms, the guidelines or the law, and report illegal activity where the law requires or allows it.
      </p>

      <h2 id="copyright">7a. Copyright</h2>
      <p>
        Don’t upload or share anything that infringes someone else’s copyright, including pictures, artwork, fonts or code you don’t have the
        right to share. Copyright notices and counter-notices follow our <Link href="/copyright">Copyright Policy</Link> (DMCA), which is part
        of these terms. When we receive a valid notice, we may remove or disable access to the theme, tell its maker, and keep it down unless a
        valid counter-notice is received and the law allows it to be put back.
      </p>
      <p>
        <strong>Repeat infringers.</strong> We keep a record of themes taken down after copyright notices. In appropriate circumstances we
        restrict or revoke the publishing privileges of, and terminate the accounts of, people who repeatedly infringe. Notices that were
        withdrawn, and themes put back after a counter-notice, are not counted. As section 4a says, publishing is a privilege, not an
        entitlement of any plan, and it may be restricted or revoked.
      </p>

      <h2>8. Changes and ending</h2>
      <p>
        We may change or stop features. You can stop using Web Whimsy and delete your account at any time in Settings.
      </p>

      <h2>9. Our software</h2>
      <p>
        Web Whimsy’s software, name and look belong to us. We give you a personal, non-exclusive permission to use them for what they’re
        made for, as long as you follow these terms.
      </p>

      <h2>10. No promises, and limits</h2>
      <p>
        As far as the law allows, Web Whimsy, including every design, theme and script made with it or shared through it, is provided as is
        and as available, without warranties of any kind, including merchantability,
        fitness for a particular purpose and non-infringement, and we are not liable for indirect, incidental or consequential losses.
        Nothing in these terms limits liability or rights that the law doesn’t let us limit.
      </p>

      <h2>11. Law and changes to these terms</h2>
      <p>
        Michigan law governs these terms, without taking away protections the law where you live gives you. We will post changes here with a
        new date, and tell you by email or in the extension before an important change applies to you.
      </p>

      <p>
        Questions? Email <a href={`mailto:${support}`}>{support}</a>
        {address && <> or write to {address}</>}.
      </p>
    </div>
  );
}
