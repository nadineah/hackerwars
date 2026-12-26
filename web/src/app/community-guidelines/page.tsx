import type { Metadata } from 'next';
import Link from 'next/link';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Community Guidelines' };

export const dynamic = 'force-dynamic';

export default async function Guidelines() {
  const { safety, support } = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Community Guidelines</h1>
      <p className="muted small">Effective December 26, 2026</p>
      <p>
        Web Whimsy, operated by WEB WHIMSY LLC, is for making the web yours and sharing what you make. These guidelines cover everything shared here: themes, pictures,
        screenshots, titles, descriptions and profiles, whether you made them by hand or with AI. You are responsible for anything you share,
        including what the AI made for you.
      </p>

      <h2>What you can share</h2>
      <ul className="stack">
        <li>
          <strong>Style sheets, and scripts that pass review.</strong> Themes are CSS with their own pictures, and may include one script
          (JavaScript, “Interactive Effects”). HTML, remote style imports and remote pictures or fonts are rejected.
        </li>
        <li>
          <strong>Scripts do what they say, and nothing else.</strong> A script is for looks and small interactions on the theme’s website:
          motion that follows typing, the pointer or scrolling, a decoration, a counter, a small tool. It must not send or collect what
          people type, the contents of fields, cookies or what is on the page; contact any other website, or name an address outside the
          theme’s own website (what is at an address can change after a theme is approved); load or build other code; hide what it does; change links, forms or buttons to mislead; or do things for people that they did not
          ask for. Scripts that use the network, name other websites, build and run code, or load other scripts are refused automatically.
        </li>
        <li>
          <strong>One website.</strong> A theme targets one website, and optionally some of its pages. There are no all-site themes.
        </li>
        <li>
          <strong>Your own work.</strong> Share only styles, pictures and screenshots you made or have the right to give away. Everything shared
          here is free for anyone to copy and change, with no credit needed. Crediting someone doesn’t give you permission to use their work.
        </li>
        <li>
          <strong>Honest previews and descriptions.</strong> Screenshots must show the real result of the theme, and its description must say
          truthfully what it does.
        </li>
      </ul>

      <h2>What is never allowed</h2>
      <ul className="stack">
        <li>
          <strong>Anything that sexualizes children, ever,</strong> including drawn or AI-made pictures. We remove it, suspend the account,
          keep what the law requires, and report it to the National Center for Missing &amp; Exploited Children as the law requires.
        </li>
        <li>Pornography or sexually explicit material, and intimate images shared without consent.</li>
        <li>Hate, or attacks on people for who they are.</li>
        <li>Harassment, threats, sharing someone’s private information, or encouraging violence or self-harm.</li>
        <li>Graphic violence, terrorist or violent extremist material, or promoting serious crime.</li>
        <li>Scams, phishing, impersonation or spam.</li>
        <li>Work that infringes someone’s copyright or trademark (see our <Link href="/copyright">Copyright Policy</Link>).</li>
        <li>Anything illegal.</li>
      </ul>

      <h2>Themes must be safe</h2>
      <ul className="stack">
        <li>Don’t hide or fake important controls or warnings to mislead people, such as disguising what a button does.</li>
        <li>Don’t make a page look like a sign-in, payment, permission or security screen it isn’t.</li>
        <li>Sign-in, payment and account-security pages are never supported.</li>
        <li>Don’t hide anything that breaks these rules in pictures, hidden layers, hover effects or encoded data.</li>
        <li>
          Screenshots must not show personal information, yours or anyone else’s: remove usernames, emails and private messages first.
        </li>
        <li>Don’t try to get around moderation, for example by changing a theme to hide a problem, re-uploading it, or using another account.</li>
      </ul>

      <h2>How we check</h2>
      <p>
        Every theme submitted to the public library, and every update to one, is reviewed by a person before it is published. Automated
        checks help them: the style sheet is checked for anything unsafe, the drawings in it are turned into pictures so they can be seen,
        and pictures, titles and descriptions are checked with automated moderation services. A theme’s script is scanned automatically,
        reviewed by an AI model and read by the person who decides; it is published only with their approval of that exact script, and can be
        withdrawn later. People who install the theme are shown the script and choose for themselves whether it runs. Every picture is first compared with known
        child sexual abuse material (Project Arachnid Shield), and nothing that could not be compared is published. Publishing to the library is a privilege
        we may grant, limit or take back (see the <Link href="/terms#publishing">Terms</Link>); it is not part of any plan or purchase. No
        check catches everything, and checking reduces risk but can’t make every style harmless, so look at what a theme does before you
        apply it.
      </p>

      <h2>Reporting</h2>
      <p>
        Press <strong>Report</strong> on a theme’s page (you need to be signed in), or email <a href={`mailto:${safety}`}>{safety}</a> with the
        theme’s address and what is wrong. If you see anything that sexualizes a child, never download, copy or send it to us: tell us where it
        is instead. Please don’t make false reports.
      </p>

      <h2>What we do</h2>
      <p>
        Most reports don’t hide a theme by themselves: a person looks at it, and can hide the theme at once while they do. Reports of sexual,
        violent or hateful content, of anything that sexualizes a child, and copyright notices hide it right away until a person
        has looked. Depending on how serious
        it is and what happened before, we may reject a submission, ask for changes, remove a theme or picture, stop someone from publishing
        public themes for a while or for good, or suspend or close the account. Serious violations can mean removal at once, without warning.
        Unpublished themes can no longer be installed. Themes people already installed aren’t changed remotely: they can switch them off in
        the extension. Moderators’ actions are logged.
      </p>

      <h2>If you think we got it wrong</h2>
      <p>
        Write to <a href={`mailto:${support}`}>{support}</a> with the theme’s address and why. We will look again. For copyright takedowns,
        send a counter-notice as the <Link href="/copyright">Copyright Policy</Link> explains.
      </p>

      <p>
        These guidelines are part of our <Link href="/terms">Terms of Service</Link>. We may update them as Web Whimsy grows, and will post
        changes here with a new date.
      </p>
    </div>
  );
}
