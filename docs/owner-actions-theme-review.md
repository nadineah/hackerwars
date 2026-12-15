# Theme review: what the owner has to do

> **Update 2026-12-15:** known-CSAM hash matching is now Arachnid Shield and is **always required** (no setting, no override); OpenAI Moderation uses its own key, `OPENAI_MODERATION_KEY`. See `docs/owner-actions-shield-ncmec.md`.

The public theme library now publishes nothing without an admin's approval (V1). This note lists what is built, what to
set up, and what still blocks launch. Code: `web/src/lib/review/`, admin pages under `/moderation/themes`.

## How it works

1. **Submit for review** (theme editor). Checks who may submit (signed in, sharing open to them, not restricted, submission
   terms accepted), limits (per day, waiting at once, one per theme), then **freezes** the version and the listing as a
   submission. Nothing public changes. The maker is told it was received.
2. **Checks** run in the background (right after submitting, and the worker every few minutes picks up any that did not
   finish). Each writes its own record (`checkRuns`), never overwritten:
   validation, security, assets (drawings rendered, pictures re-encoded, privately), known-CSAM hash matching, text
   moderation, image moderation, technical. Results: PASSED, FLAGGED, FAILED, ERROR, SKIPPED, NOT_CONFIGURED.
3. **You decide** at `/moderation/themes/<id>`: approve and publish (exactly the package you looked at), request changes,
   reject, rerun checks, restrict the maker's publishing, suspend or remove the published theme, add private notes.
   Validation, security and assets failures can never be approved past. A flag, an error or an unconfigured required check
   needs a written exception. Every decision is in the audit trail (`adminActions`).
4. **Updates** to a published theme wait the same way; the published version stays live until the update is approved.
   Makers' listing edits (title, description, screenshots...) also wait in their working copy.

Reports now need an account and never hide a theme by themselves; you can hide one at once ("Hide while I look").

## Set up

| What | Where | Notes |
|---|---|---|
| OpenAI key | Already set: the secret `OPENAI_KEY` the extension's server uses for pictures; web/function.cjs passes it to the website and worker as OPENAI_API_KEY (locally: OPENAI_API_KEY in web/.env.local) | OpenAI Moderation (`omni-moderation-latest`, free). Without it, text and image moderation say NOT_CONFIGURED, and since both are required by default, every approval needs a written exception. |
| `HASH_PROVIDER=photodna` + `PHOTODNA_KEY` | server secrets | Only when PhotoDNA is approved and its adapter confirmed against the live service (`web/src/lib/safety/detect.ts` says the adapter is unconfirmed). Until then the stub answers NOT_CONFIGURED. |
| `MODERATION_DEV_MOCK=1` | local development only | A mock that says it is one; ignored in production and online. |
| `config/admins.owners` | Firestore | Emails of the highest role (may require hash matching, sees restricted incident counts). Unset: the first of `config/admins.emails`. |
| Review settings | `/moderation/themes/settings` | Limits, required checks, thresholds, retention, emails. Saved in `config/moderation`. No switch to publish without review. |
| Emails to makers | `RESEND_API_KEY` (already used) | Notices are on their account page either way; emailed by the worker when mail is set up. |

No migration is needed: new collections (`submissions`, `checkRuns`, `reviewAssets`, `moderationCache`, `privileges`,
`adminActions`, `adminNotes`, `notices`) are created on first use; only single-field queries are used (no new indexes).
Firestore and Storage rules stay closed to browsers: only the server reads and writes. Existing published themes stay
published; a theme that was in the middle of the old "appeal" flow just needs to be submitted again.

## Before launch (blockers)

- **Known-CSAM hash matching is not configured.** Decide whether to launch without it (the dashboard says on every
  submission that it was not screened) or turn on "requires hash matching" once PhotoDNA is set up. Turning it on now
  would stop all publishing.
- **OpenAI key**: already in Secret Manager (OPENAI_KEY); approve one test submission end to end in production.
- **Legal review** of the new Terms section 4a, the Community Guidelines "How we check" and the Privacy Policy lines on
  OpenAI Moderation (written from the spec; not reviewed by a lawyer).
- **Restricted incident follow-up**: a quarantined submission opens an incident in `/moderation/incidents` with report
  state "assessment" and nothing sent anywhere automatically. Evidence preservation for submissions is not wired to the
  evidence bucket (it only holds the pictures); do this together with PhotoDNA.
- Click through the new admin pages once, signed in, on the emulator (they build and are covered by tests, but were not
  clicked through in a browser).

## Known limits

- Drawings are rendered with sharp (librsvg) in the same server process, from drawings the CSS check already reduced to
  simple shapes with no links, with size and time limits: not a separate sandbox.
- Readability and contrast are not measured automatically for submissions (the technical check says so).
- CSS comparison between versions is rule by rule, approximate.
- One admin is assumed: there is no assignment of reviewers.
