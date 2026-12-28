import { DISMISSED_BEFORE_DISTRUST, HIDES_PER_DAY } from '@/lib/repo/moderation';
import { MAX_UPLOAD_BYTES } from '@/lib/media';
import { POLICY } from '@/lib/ratelimit';
import type { ModerationSettings } from '@/lib/tables';

/**
 * The rules, as the code has them, for whoever moderates: what a report hides at once and what it doesn't, and what an
 * upload and a submission go through. Numbers come from the code and the settings, so this says what really happens.
 * (When a rule changes, change it here too: repo/moderation.ts, safety/, review/, pictures.ts.)
 */

const perHour = (p: { limit: number; windowMs: number }) => `${p.limit} an ${p.windowMs === 3600_000 ? 'hour' : `${p.windowMs / 60_000} minutes`}`;
const perDay = (p: { limit: number }) => `${p.limit} a day`;

export function ReportRules({ settings }: { settings: ModerationSettings }) {
  return (
    <details className="card-surface">
      <summary><strong>How reports work</strong> <span className="muted small">what hides a theme at once, and what waits for you</span></summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <p style={{ margin: 0 }}>Only signed-in people can report. Visitors are told to email the safety address, or NCMEC for anything that sexualizes a child.</p>
        <div className="table-wrap">
          <table style={{ width: '100%' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Reported for</th><th style={{ textAlign: 'left' }}>Hidden at once?</th><th style={{ textAlign: 'left' }}>Where it goes, and what you can do</th></tr></thead>
            <tbody>
              <tr>
                <td>It sexualizes a child</td>
                <td><strong>Always</strong>, and its pictures are held from everyone, admins too</td>
                <td>A child safety incident (Child safety page). Nothing is shown. <strong>Report to NCMEC</strong> sends it only when you press it; <strong>Nothing wrong, give it back</strong> if what was written clearly describes something else. A version given back before is not hidden again, but you are told.</td>
              </tr>
              <tr>
                <td>Nudity or sexual content</td>
                <td><strong>Yes</strong>, up to {HIDES_PER_DAY.sexual} themes a day for each reporter. Not hidden if: this version was cleared after an earlier review; the reporter used up today’s allowance; or {DISMISSED_BEFORE_DISTRUST} of their hiding reports (either kind) were dismissed in 30 days. Then it only goes to the queue, which says why.</td>
                <td>The report queue below, and an email to the safety address. <strong>Remove theme</strong>, <strong>Nothing wrong, restore it</strong> (that version is then cleared), or <strong>It involves a child</strong>, which moves it to a child safety incident.</td>
              </tr>
              <tr>
                <td>Violent, hateful or disturbing</td>
                <td><strong>Yes</strong>, up to {HIDES_PER_DAY.violent} themes a day for each reporter (lower: more a matter of judgement). The same exceptions as above.</td>
                <td>The report queue below, and an email to the safety address. The same choices.</td>
              </tr>
              <tr>
                <td>Copyright notice (the sworn DMCA form)</td>
                <td><strong>Always</strong>, even a version cleared before</td>
                <td>A copyright case above, and an email to the copyright address. Confirm the takedown, ask the claimant for what is missing, or dismiss it. A counter-notice puts it back between the 10th and 14th business day, unless the claimant went to court.</td>
              </tr>
              <tr>
                <td>Not suitable for everyone in another way; a security concern; misleading; broken; something else</td>
                <td>No</td>
                <td>The report queue below. <strong>Hide while I look</strong>, <strong>Remove theme</strong>, or <strong>Nothing wrong</strong>.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="stack" style={{ margin: 0 }}>
          <li><strong>Limits for each account, every kind of report together:</strong> {perHour(POLICY.report)}, {perDay(POLICY.reportDay)}; ordinary reports at most {settings.reportsPerDay} a day (Theme moderation settings). Enough to report a whole wave of bad themes, not enough for a script. The same person reporting the same theme again is the same report.</li>
          <li><strong>What a report can hide is limited separately</strong> (above), so that nobody can take down many themes just by reporting them. Their reports still reach you.</li>
          <li><strong>Admins have no limits:</strong> an admin’s report always goes through and always hides what its kind hides, even a cleared version. Hiding a theme, restricting someone’s publishing (Theme moderation → people) and suspending an account (the admin dashboard → Accounts) have no limits either.</li>
          <li>A report needs a few words (at least 10 characters), and records the exact version that was reported.</li>
          <li>A theme comes back only when nothing else holds it: another open report, a copyright case or a child safety hold each keep it hidden.</li>
          <li>Pictures recognised by Arachnid Shield never reach this queue: they are stopped on upload or submission (How uploads and submissions are checked).</li>
        </ul>
      </div>
    </details>
  );
}

export function UploadRules({ settings }: { settings: ModerationSettings }) {
  const mode = process.env.SAFETY_NCMEC || 'off';
  const automatic = mode === 'live' && process.env.SAFETY_NCMEC_AUTO === 'on';
  return (
    <details className="card-surface">
      <summary><strong>How uploads and submissions are checked</strong> <span className="muted small">the paths a picture and a theme take</span></summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <h3 style={{ margin: 0 }}>1. A picture is uploaded</h3>
        <p className="muted small" style={{ margin: 0 }}>Screenshots, pictures used in a theme, avatars. In this order, and it stops at the first problem:</p>
        <ol className="stack" style={{ margin: 0 }}>
          <li><strong>May they share?</strong> Until public sharing is opened, only admins and invited testers. An account whose sharing is paused is refused.</li>
          <li><strong>Limits:</strong> {perHour(POLICY.upload)} and {perDay(POLICY.uploadDay)} for each person (one theme can bring 6 painted pictures and 8 screenshots); {POLICY.uploadAll.limit.toLocaleString()} a day for everyone together.</li>
          <li><strong>Uploaded files are still pictures only:</strong> PNG, JPEG or WebP, at most {MAX_UPLOAD_BYTES / 1024 / 1024} MB. Videos, animated or multi-page pictures and SVG files are refused. What is kept is a fresh WebP copy, its hidden data removed. (Drawings written into a theme’s CSS may move; they are not uploads, and are checked when the theme is submitted.)</li>
          <li><strong>Refused before?</strong> The same picture is refused again without being looked at again.</li>
          <li><strong>Arachnid Shield</strong> compares it with known child sexual abuse material, before anything else sees it. A match is refused and opens an incident (the table below). If Shield can’t be asked, the upload is refused with “try again”: nothing is kept unscreened.</li>
          <li><strong>OpenAI Moderation</strong> (free, the same check submissions get, with the thresholds from the settings page): refuses anything it flags. If it thinks a child may be involved, a child safety incident opens and sharing is paused; nothing is kept as evidence or reported unless you decide to. Other refusals are only logged.</li>
          <li>Kept, and usable in themes.</li>
        </ol>

        <h3 style={{ margin: 0 }}>2. A theme is submitted to the public library</h3>
        <p className="muted small" style={{ margin: 0 }}>Every new theme and every update waits for an admin. Private themes are never checked or affected.</p>
        <ul className="stack" style={{ margin: 0 }}>
          <li><strong>Before:</strong> they may share, have accepted the submission policy, and are within {settings.perDay} submissions a day and {settings.outstanding} waiting at once. The exact CSS, listing and pictures are then frozen: what you approve is exactly what was checked. For an update, the published version stays live meanwhile.</li>
        </ul>
        <div className="table-wrap">
          <table style={{ width: '100%' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Check, in order</th><th style={{ textAlign: 'left' }}>What it does</th><th style={{ textAlign: 'left' }}>If it doesn’t pass</th></tr></thead>
            <tbody>
              <tr><td>Validation</td><td>The package is intact and theirs; the listing, sizes and counts are within limits</td><td>Can never be approved</td></tr>
              <tr><td>Security</td><td>The style sheet: nothing unsafe, no outside addresses, safe drawings, no hidden characters (links in the words are a warning)</td><td>Can never be approved</td></tr>
              <tr><td>Script</td><td>A theme with JavaScript: our own scan of its text, then an AI’s reading of it. That reading is advice: read the script yourself. A theme without a script passes at once</td><td>What the scan blocks can never be approved. A flag, or a review that could not run: approve only with a written reason</td></tr>
              <tr><td>Assets</td><td>Makes clean copies of every picture and drawing, for review</td><td>Can never be approved</td></tr>
              <tr><td>Arachnid Shield</td><td>Every picture, and every drawing turned into a picture, must come back “no match”. A moving drawing is turned into a picture with its animation taken out and every part fully visible, so nothing it only shows later is missed (admins can also watch it move on the review page)</td><td>Can never be approved. A match stops everything else (the table below)</td></tr>
              <tr><td>OpenAI text</td><td>Title, description, tags, notes, picture descriptions</td><td>Approve only with a written reason</td></tr>
              <tr><td>OpenAI pictures</td><td>Only after Shield found no match for every picture</td><td>Approve only with a written reason</td></tr>
              <tr><td>Technical</td><td>Speed and usability warnings (contrast is for you to judge from the screenshots)</td><td>Approve only with a written reason</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="stack" style={{ margin: 0 }}>
          <li><strong>Waiting for review:</strong> every required check ran. The queue puts severe flags first, then flags, then check errors.</li>
          <li><strong>Check error:</strong> a check could not run (a service was down). Run it again; the worker also retries every 5 minutes.</li>
          <li><strong>Quarantined:</strong> Shield recognised a picture, or OpenAI flagged a child-safety category. It leaves the queue, its pictures are held from everyone, and nobody can approve it. Its maker only ever sees “under review”.</li>
          <li><strong>Your decision:</strong> Approve (exactly the package you saw; publishing checks the maker again first), Request changes, Reject (with a category, a note, and a message for the maker), or Run checks again. Every decision and exception is in the audit log.</li>
          <li>Pictures made for reviewing a submission that was not published are deleted after {settings.retentionDays} days, unless a safety hold or investigation needs them.</li>
        </ul>

        <h3 style={{ margin: 0 }}>3. When Arachnid Shield recognises a picture</h3>
        <div className="table-wrap">
          <table style={{ width: '100%' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Shield says</th><th style={{ textAlign: 'left' }}>Account</th><th style={{ textAlign: 'left' }}>Evidence</th><th style={{ textAlign: 'left' }}>NCMEC</th></tr></thead>
            <tbody>
              <tr><td>Known CSAM</td><td>Suspended</td><td>Locked away (a year after reporting)</td><td>Must be reported: an urgent email every day until it is</td></tr>
              <tr><td>Known harmful or abusive material</td><td>Sharing paused, never suspended. If every match was a near match, you can let them share again, with a reason</td><td>Locked away</td><td>Reported by default once you have reviewed it, or marked <strong>Not reportable</strong> with a reason. One email, no daily repeat</td></tr>
              <tr><td>Shield’s own test picture</td><td>Untouched</td><td>Nothing kept</td><td>Never (a drill)</td></tr>
            </tbody>
          </table>
        </div>
        <p style={{ margin: 0 }}>A published theme with a recognised picture is taken down for good, the material never comes back, and nobody can approve, restore or upload it again. Reporting to NCMEC is <strong>{mode}</strong>{mode === 'live' ? (automatic ? ', automatic for known CSAM' : ': every report waits for an admin to press Send') : ''}.</p>
      </div>
    </details>
  );
}
