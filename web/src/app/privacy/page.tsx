import type { Metadata } from 'next';
import Link from 'next/link';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Privacy Policy' };

export const dynamic = 'force-dynamic';

export default async function Privacy() {
  const { support, address } = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Privacy Policy</h1>
      <p className="muted small">Effective December 31, 2026</p>
      <p>
        WEB WHIMSY LLC (“Web Whimsy”, “we”) runs webwhimsy.com, the Web Whimsy browser extension and its theme gallery. This page explains what we collect, why, who
        else handles it, and the choices you have. Questions: <a href={`mailto:${support}`}>{support}</a>
        {address && <>, or by post to {address}</>}.
      </p>

      <h2>What we collect</h2>
      <ul className="stack">
        <li>
          <strong>Your account.</strong> Your email address (kept private, never shown on profiles), how you sign in (Google, or an email
          and password), whether your email is confirmed, your name (kept private, never shown on profiles or themes), a unique public
          username, an optional bio and avatar, and the themes you liked. If you use a password, Google’s Firebase sign-in service keeps it
          in scrambled (hashed) form: we never see or store it.
        </li>
        <li>
          <strong>Where you are signed in.</strong> For each browser you sign in on: when you signed in, when that sign-in runs out (after
          14 days), whether you signed out, and the kind of browser and system (for example “Chrome on Windows”), so you can see how many
          browsers are signed in and sign out of all of them. One cookie keeps you signed in; it is needed for the site to work and is
          not used for anything else. Records of sign-ins that ended are cleared out as you sign in again, and all of them are deleted
          with your account.
        </li>
        <li>
          <strong>Themes you share.</strong> The style sheet, its script if it has one, title, description, pictures, screenshots and version history. Published themes
          and your public profile are visible to everyone. Drafts are visible only to you.
        </li>
        <li>
          <strong>Your plan and credits.</strong> Your plan, renewal date, credits left and credits used, and the Stripe customer number that
          links you to your payments. Stripe handles payment on its own website: we never receive your card number.
        </li>
        <li>
          <strong>Reports and notices.</strong> What you write in a report, copyright notice or counter-notice, and your account if you were
          signed in. Copyright notices and counter-notices include the name, email, address and phone number you give.
        </li>
        <li>
          <strong>Email to us.</strong> Messages you send to our addresses, and our replies.
        </li>
        <li>
          <strong>Abuse limits.</strong> Counters per account, or per a one-way hash of your network address, used only to limit how often
          something can be done. The address itself is not stored, except when a picture uploaded with it is found to be child sexual abuse
          material, when we keep it as evidence.
        </li>
        <li>
          <strong>Visits.</strong> We count how many people visit and which kind of page they open, without any cookie and without keeping
          anything that says who you are.
        </li>
        <li>
          <strong>The waitlist.</strong> Your email address, if you join it, until you are invited or unsubscribe.
        </li>
        <li>
          <strong>Counts.</strong> Simple counts of what happens on the service (for example sign-ups and plans started), when your account
          first did each of these things, and which limits it ran into, to run and price the service.
          There are no advertising or third-party analytics cookies, and we don’t sell or rent personal information, or share it for
          advertising.
        </li>
      </ul>

      <h2>When you design with AI</h2>
      <p>
        When you ask the extension to design a page, it sends what the AI needs to do that: the page’s address, its structure, text and
        styles, your request, and any picture you attach. This goes to our server, which passes it to the AI provider (Anthropic, Google
        Gemini or OpenAI, depending on the task) and takes the cost off your credits. It can include whatever personal information is visible on that page, so don’t design pages that show things you want
        to keep private.
      </p>
      <ul className="stack">
        <li>
          <strong>Pictures of the page go with it.</strong> So that the AI can see what it is designing and check its own work, the
          extension sends it pictures of the page as you see it: when you ask for a design, and again after each change it makes. None is
          ever taken in a private window, of a tab that isn’t showing, or of another site than the one you’re designing. A picture shows
          whatever is on the screen at that moment, including anything typed into the page.
        </li>
        <li>
          <strong>We don’t keep your pages or chats.</strong> Our server passes them on and keeps only what the request cost. Your designs,
          chats and earlier versions are stored in the extension, on your own computer.
        </li>
        <li>
          <strong>Nothing happens in the background.</strong> Page content is read only when you ask for a design. Applying a saved design
          or a shared theme doesn’t send the page anywhere. (A design that uses a Google font loads that font from Google: see below.)
        </li>
      </ul>

      <h2>Pictures our AI makes</h2>
      <p>
        We may keep a copy of pictures our AI makes for you, and versions you changed, with the AI’s short description of each, so our AI can
        start from them to make new pictures for anyone. Nothing kept says who they came from, and they stay when you delete your account,
        linked to nobody. We don’t keep pictures made from something you uploaded, and we don’t use any of them to train AI models. The{' '}
        <Link href="/terms">Terms</Link> say more.
      </p>

      <h2>The browser extension</h2>
      <p>
        The extension can work on any website because you choose which sites to redesign, and saved designs have to be applied as a page
        loads. It keeps your designs, pictures and history on your computer. Which sites you designed stays there too: we never receive your
        browsing history. The extension’s use of information follows the Chrome Web Store User Data Policy, including its Limited Use
        requirements: it is used only to change how websites look and behave for you, never sold, never used for advertising or to decide credit, and
        not read by people except to keep the service secure, handle a report you send, or when the law requires.
      </p>

      <p>
        <strong>Scripts (Interactive Effects).</strong> A design can include a script, which runs in your browser on the website it was made
        for. While the AI works on a request of yours it may try the script on that page; it is kept only after you approved it. A script sends nothing to us, and it cannot reach your Web Whimsy account, the extension’s
        storage or your other designs. Like the website’s own code, it can read what is on that website’s pages and use the network, so
        approve only scripts you asked for and understand. A script you make stays on your computer unless you share its theme; when you
        ask the AI to change a design, the design’s script is sent with the request, like its style sheet.
      </p>
      <h2>Why we use it</h2>
      <p>
        To run your account and plan, make the designs you ask for, host and show the themes you share, take payments, limit abuse, check
        shared themes and handle reports, answer you, keep the service secure, and meet legal duties.
      </p>

      <h2>Who else handles it</h2>
      <ul className="stack">
        <li><strong>Google Cloud and Firebase:</strong> hosting, database, file storage and sign-in, including keeping passwords and sending the emails that confirm an address or reset a password.</li>
        <li><strong>Anthropic (Claude), Google (Gemini) and OpenAI:</strong> the AI that designs pages and makes pictures. Claude also checks the words on public profiles.</li>
        <li><strong>OpenAI, for script review:</strong> when you submit a theme that has a script to the public library, the script, what you say it does, and the theme’s title, description and website are sent to an OpenAI model for an automated security review, before a person reviews it. Only what you submitted is sent, not your account details.</li>
        <li><strong>OpenAI Moderation:</strong> every picture you upload (profile photo, screenshots, pictures in themes) is checked by OpenAI’s moderation service before it is kept. And when you submit a theme to the public library, its title, description, tags, notes and pictures (screenshots, uploaded pictures, and the drawings in its style sheet, turned into pictures) are sent to OpenAI’s moderation service to be checked, before a person reviews it. Only what you submitted is sent, not your account details.</li>
        <li><strong>Project Arachnid Shield (Canadian Centre for Child Protection):</strong> pictures you upload or submit to the public library (and the drawings in a submitted style sheet, turned into pictures) are compared with its records of known child sexual abuse material, by their fingerprint, before anything else looks at them. Only the picture is sent, not your account details.</li>
        <li><strong>NCMEC (the National Center for Missing &amp; Exploited Children):</strong> if child sexual abuse material is found, we report it to NCMEC’s CyberTipline as US law requires, with the information the law asks for, which can include account details.</li>
        <li><strong>Google Fonts:</strong> a design can use one of Google’s fonts. While such a design is on, your browser loads the font from Google each time you open that website, which tells Google your network address and which website the font is for. Nothing else about the page is sent.</li>
        <li><strong>Stripe:</strong> payments.</li>
        <li><strong>Resend:</strong> sending our other emails, such as notices about your themes and messages to our team.</li>
        <li><strong>Zoho:</strong> our email inbox.</li>
      </ul>
      <p>
        Each handles information only to provide its service to us. We also share information when the law requires it, to protect people
        from harm or fraud, and to report child sexual exploitation as the law requires.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Your account information is kept until you delete your account. Submissions to the public library, the results of their checks and
        the decisions about them are kept as a record; the pictures made for reviewing a submission that was not published are deleted after a
        set time (90 days unless we change it), except while an investigation or legal hold needs them. Payment records are kept by Stripe as the law requires. Reports,
        copyright cases and the evidence they need can be kept after an account is deleted while a case is open, and as long as the law
        requires afterwards. Evidence of child sexual abuse material is kept for at least a year after it is reported.
      </p>
      <p>
        Free credits and free themes are given once to each person. So that they aren’t given again, we keep a scrambled record of your
        email address (one that can’t be turned back into the address) with how much of them you had used. If you delete your account, that
        record is kept for a year and then deleted; if you sign up again with the same address in that time, you go on from where you left
        off. Addresses that deliver to the same mailbox (a “+tag”, or dots in a Gmail name) count as one.
      </p>

      <h2>Your choices</h2>
      <ul className="stack">
        <li>You can edit your profile, unpublish or delete your themes, and delete your account at any time in Settings.</li>
        <li>You can sign out of one browser, or of every browser and the extension at once, in Settings.</li>
        <li>
          Deleting your account cancels your plan and removes your account, profile, likes, themes, screenshots, uploaded files and
          credit history. Pictures our AI made that we kept stay, linked to nobody, and the scrambled record of your email address
          described above stays for a year. Of a theme that was public we keep a small record after it is deleted: which theme it
          was, fingerprints of its pictures (not the pictures), the dates, and that scrambled record of its maker’s address. It lets
          someone who still has the theme report it, and lets us stop the same pictures from being uploaded again.
        </li>
        <li>
          To see, correct or delete what we hold about you, or for any other privacy request, write to{' '}
          <a href={`mailto:${support}`}>{support}</a>. We may ask you to confirm it’s you. Depending on where you live, you may have more rights,
          and we will respect them.
        </li>
        <li>Removing the extension, or its access to sites in your browser’s settings, stops it working there.</li>
      </ul>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, access to it is limited to the people and services who need it, and browsers can’t read our database
        directly. No system is completely secure.
      </p>

      <h2>Children</h2>
      <p>
        Web Whimsy isn’t for children under 13. If we learn we have personal information from a child under 13, we delete it.
      </p>

      <h2>Changes</h2>
      <p>We will post any change here with a new date, and tell you by email or in the extension when a change is important.</p>
    </div>
  );
}
