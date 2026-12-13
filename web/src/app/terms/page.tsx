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
          <strong>Your designs.</strong> The designs you make are yours. They stay on your computer unless you share them. When you share one, you give it to everyone: anyone may copy, change and share it again, for any purpose, without crediting you (CC0, a public domain dedication). By sharing you confirm you have the right to do that with its style sheet, pictures and screenshots.
        </li>
        <li>
          <strong>Why we keep pictures.</strong> Making a new picture with AI from nothing costs money and takes time. When our AI can start from a good picture it made before and turn it into something new, it’s faster, cheaper and often better. Keeping the pictures our AI makes gives it that head start, which keeps Web Whimsy fast and affordable. We don’t use them to train AI models.
        </li>
        <li>
          <strong>Pictures our AI makes.</strong> You may use pictures our AI makes for you in your designs, for anything you like. Web Whimsy keeps a copy of each one, and may study, change and reuse them, including in other people’s designs.
        </li>
        <li>
          <strong>Pictures you change.</strong> If you change a picture our AI made, we may keep your changed version too. We won’t put it in anyone else’s design as it is, but we may change it further and reuse our changed version.
        </li>
        <li>
          <strong>What we never keep.</strong> We don’t keep pictures made from something you uploaded.
        </li>
        <li>
          <strong>Never linked to you.</strong> When our AI starts from a picture we kept, or a changed version of one, nothing in it or about it says who it came from.
        </li>
        <li>
          <strong>Removal.</strong> We may remove any picture, everywhere it’s used, if it breaks our community guidelines or the law.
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
