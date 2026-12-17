# Arachnid Shield and NCMEC: what was built, and what only you can do

Written 2026-12-15. This replaces the stubbed known-material detection and reporting in the theme review pipeline
(`docs/owner-actions-theme-review.md`) and the child-safety incidents (`docs/child-safety.md`).

**Nothing was deployed. No report was sent to NCMEC.** The only calls made to the real services were:
- Shield `GET /v1/version`, to check the credentials;
- one Shield scan of a generated 8×8 plain-colour PNG and a 4×4 red square SVG (answer: `no-known-match`);
- NCMEC production `GET /status` (answer: code 0, credentials accepted);
- NCMEC production `GET /xsd`, to validate our XML. The schema is not stored in git.

## What happens now

### For every new theme submission and every update

1. The version is frozen privately as a submission. This is unchanged.
2. Validation, security and assets checks run. Unchanged.
3. **Arachnid Shield** scans every picture of the submission:
   - screenshots and uploaded pictures, as stored;
   - each drawing in the CSS, rasterized to a PNG.

   Each scan is recorded with:
   - its state (`NOT_CONFIGURED`, `PENDING`, `NO_MATCH`, `MATCH` or `ERROR`);
   - Shield's classification and match type;
   - the HTTP status, the number of tries, the time taken and when it ran;
   - the hash of what was scanned.

   The picture itself is never recorded.
4. **On a match**, scanning stops at once. Nothing else runs, and nothing more is sent to any service, OpenAI included. The submission is `QUARANTINED`:
   - it leaves the queue, and its review pictures are held from everyone;
   - no admin can approve it;
   - its maker only sees "under review";
   - a restricted incident opens at `/moderation/incidents`.

   What else happens depends on the classification:

   | Shield says | Incident | Account | Live theme (update) | Evidence bucket | NCMEC |
   |---|---|---|---|---|---|
   | `csam` | Known CSAM | suspended | taken down | locked away | to be reported (see modes) |
   | `harmful-abusive-material` | Known harmful material | sharing paused, **never suspended** | taken down | locked away | **reported by default, once an admin has reviewed it** |
   | `test` (Shield's test media) | Drill | untouched | untouched | nothing kept | never |

   **Known harmful material (decided 2026-12-16):**
   - it is never sent before an admin has reviewed it, even if automatic production reporting is ever switched on (that stays for known CSAM only). On the incident: **Send to NCMEC now** (live), or file it by hand and record the number, or **Not reportable** with a written reason (it stays on the record; the material stays down and the evidence is kept);
   - the account is never suspended for it, even when it is reported: only its sharing is paused (an admin can still suspend by hand);
   - an exact match keeps sharing paused for good. If every match was a **near** match, an admin can **Let them share again** with a written reason (for example, the Canadian Centre for Child Protection confirmed a false positive). The material never comes back either way;
   - the admins get one email when it opens, and one on each change, but no daily urgent repeat while it waits for review. (Once an admin decided to report it, a report that cannot be sent, such as while reporting is off, is urgent until it is filed by hand.)
5. **No match:** OpenAI text and image moderation run, then the technical check, as before. Pictures go to OpenAI **only after a `NO_MATCH` for every picture.**
6. The submission waits for you.
7. **It is published only if:**
   - every check that must pass has passed;
   - Shield said `NO_MATCH` for every picture (**always required**: the setting was removed, and nobody can override it);
   - and you approve it.

   A Shield `ERROR` or `NOT_CONFIGURED` blocks approval. "Rerun" runs Shield and image moderation again together.

For updates, the published version stays live until the update is approved. The exception is a Shield `csam` or
`harmful-abusive-material` match, which takes the live version down too.

### Uploads

Uploads (screenshots, art, avatars) are scanned by Shield as they arrive:
- the bytes are sent exactly as uploaded, before Claude's picture check sees them;
- a match is refused, opens an incident and is locked away;
- Shield being down means "try again later".

**Videos and animated pictures are refused.** The upload form already only took PNG, JPEG and WebP. Now any of these is explicitly refused with a clear message, even when renamed:
- MP4/MOV, WebM/MKV, AVI, Ogg, MPEG, FLV and WMV files;
- animated PNG and animated WebP.

### What goes into the evidence bucket (`gs://web-whimsy-safety-evidence`)

**Only:**
- material Shield recognised (`csam` or `harmful-abusive-material`);
- material an admin decides to report.

**Never:**
- anything that only OpenAI or Claude flagged;
- user reports that are only allegations;
- Shield test media;
- drills.

A user-reported theme is scanned by Shield where it is. It is copied to the bucket only if Shield recognises something, or if you decide to report it.

### Reporting modes (`web/safety.config.json` → `"ncmec"`)

| Mode | What is sent | Use |
|---|---|---|
| `off` | Nothing. Known CSAM is marked "file it by hand", and the admins get an urgent email every day until a report number is recorded. | Until the integration is validated |
| `mock` | Drills only, to a built-in pretend NCMEC that runs in memory (`cybertip-mock.ts`) | Local development. Refused on the deployed website |
| `test` | Drills only, to `exttest.cybertip.org` with `NCMEC_TEST_*` | Once NCMEC grants test access (switch to it for drills, then back to `live`: in `test`, real incidents are filed by hand) |
| `live` (**now, since 2026-12-16**) | Real incidents only, to `report.cybertip.org` with `NCMEC_PROD_*`. Each report waits for an admin's **Send to NCMEC now** (`ncmecAutomatic` is false); known harmful material always does. | Switched on by the owner before the NCMEC test drills, which are still to do |

In every mode:
- **Real incidents only ever go to production.** Drills never do.
- **In `live`, each report waits for an admin** to press **Send to NCMEC now** on the incident.
- Fully automatic sending needs `"ncmecAutomatic": true` as well. Leave it `false` until you are satisfied.

Each report:
- follows the documented lifecycle: submit, then upload and file details for each file, then finish;
- records each try in the incident's "Reporting tries" table;
- counts as reported only when NCMEC confirms it, with its report number;
- **is never sent twice.** An unfinished report is finished or retracted first, and the same account's same files are linked to the existing report.

The evidence is kept for a year from the report.

**XML check.** The report and file-details XML we generate were validated against NCMEC's own production XSD, and all three samples pass. To re-run it:

```
node scripts/ncmec-xsd-check.mjs <ncmec.xsd> <folder with xmllint-wasm>
```

### Dashboard

**`/moderation/incidents`**:
- Providers: whether Shield, the NCMEC production and test credentials, and the reporting contact work. The safety worker checks this hourly with read-only calls.
- The reporting mode.
- A **Run a reporting drill** button (only shown in mock and test modes).
- NCMEC state, report number and evidence state for each incident.

**Each incident**:
- Shield's classification, match type, HTTP status, tries and timing;
- NCMEC state, report number (the confirmation), mode, who approved sending, and the table of tries;
- evidence state and where it is kept;
- the full audit log.

**Submission page**: a Scans table for each picture, showing its state, classification, HTTP status, tries and timing. It never shows a picture, a thumbnail or a link. Quarantined submissions are only reachable through their incident, and those pages never show material either.

### Secrets (all in Secret Manager; each function gets only what it needs)

| Secret | Website (`library`) | Safety worker (`safety`) |
|---|---|---|
| `ARACHNID_SHIELD_USERNAME`, `ARACHNID_SHIELD_PASSWORD` | yes (uploads, review) | yes |
| `NCMEC_PROD_USERNAME`, `NCMEC_PROD_PASSWORD` | **no** | yes |
| `NCMEC_TEST_USERNAME`, `NCMEC_TEST_PASSWORD` (set 2026-12-17: copies of the production ones, which NCMEC enabled on the test system) | **no** | yes, when set |
| `NCMEC_REPORTER` (JSON: company, name, email, phone) | **no** | yes |
| `OPENAI_MODERATION_KEY` (its own OpenAI project) | yes | yes |

`OPENAI_KEY` is no longer used by the website. The extension's server still uses it for pictures.

### Code

| File | What it does |
|---|---|
| `web/src/lib/safety/shield.ts` | Shield client: strict parsing, retries, rate limits, timeouts |
| `web/src/lib/safety/detect.ts` | Provider-neutral detection and SVG rasterizing. PhotoDNA is kept as an optional second provider |
| `web/src/lib/review/hash.ts` | The review's provider interface (`shieldProvider`, stub, PhotoDNA) |
| `web/src/lib/review/checks.ts` | The `hash` check, and image moderation gated on it |
| `web/src/lib/review/pipeline.ts` | Stopping at a match, and quarantine |
| `web/src/lib/safety/worker.ts` | Evidence, modes, approval, drills, duplicates and health |
| `web/src/lib/safety/cybertip.ts`, `cybertip-mock.ts` | The CyberTipline protocol, and the pretend NCMEC |
| `web/src/lib/media.ts` | Refusing videos and animated pictures |

## Tests

```
node scripts/run-tests.mjs shield-ncmec   # 69 checks: pretend Shield and pretend NCMEC only, harmless pictures
node scripts/run-tests.mjs child-safety   # 70 checks (updated)
node scripts/run-tests.mjs theme-review   # 88 checks (updated)
node scripts/run-tests.mjs                # everything
```

## What only you can do

### Before deploying

1. **Known harmful material: decided 2026-12-16** (see the table above): reported by default once an admin has reviewed it, sharing paused but never suspended, near matches can be let share again with a reason. Confirm with counsel.
2. **Legal review** of:
   - the new Privacy Policy lines (Arachnid Shield, NCMEC);
   - the Community Guidelines line, which now says every picture is compared and nothing unscreened is published;
   - this flow.
3. **Retention.** The bucket has a **365-day retention policy that is NOT locked**. Locking it can never be undone. Decide with counsel, then if wanted:

   ```
   gcloud storage buckets update gs://web-whimsy-safety-evidence --lock-retention-period
   ```

   The REPORT Act (2024) asks for one year after a report. Note that the retention policy also stops "Destroy the evidence" before a year has passed; the worker logs that.

   **Decided 2026-12-16: not locked for now.** Unlocked, nothing can delete a file before it is a year old, but the project owner can still shorten or remove the policy on purpose to clean up a mistake (then put it back). Locked, that is impossible for anyone, junk included, and the bucket and the project can't be deleted while it holds files under a year old. Look again once reporting is live and proven, or if counsel or NCMEC advise locking. The audit logs (5) record any change to the policy and any deletion.
4. **Dedicated worker account: done 2026-12-16.** The `safety` function runs as `safety-worker@web-whimsy.iam.gserviceaccount.com`, which has Cloud Datastore User, Firebase Authentication Admin and Logs Writer on the project, Storage Object Admin on the evidence bucket and on `web-whimsy.firebasestorage.app` (pictures), and read access to exactly the secrets it binds. The evidence bucket allows only project Owners (you), the safety worker, and the website's account as **Storage Object Creator** (it locks away a recognised upload itself: it can add files, never read, list or delete them). `projectEditor` was removed from the bucket (the Editor role alone gives no access to objects). Only the safety worker can read `NCMEC_PROD_USERNAME`, `NCMEC_PROD_PASSWORD` and `NCMEC_REPORTER` (the website's access, granted by earlier deploys, was removed). What it replaced:
   - create a `safety-worker` service account;
   - give it the Firestore, Secret Manager, Firebase Auth and Storage access it needs, and the bucket;
   - remove the `projectEditor` bindings from the bucket;
   - set `"workerAccount"` in `safety.config.json`.
5. **Audit logs. Done 2026-12-16.** Every read, write and deletion in the evidence bucket is logged, with who did it, and kept 400 days:
   - Cloud Storage data-access audit logs (Admin Read, Data Read, Data Write) are on for the project (IAM & Admin → Audit Logs);
   - the log sink `safety-evidence-audit` copies every audit log of `web-whimsy-safety-evidence` to the log bucket `safety-audit` (400 days; not locked);
   - the `_Default` sink's exclusion `storage-reads-except-evidence` drops the data-access logs of every other bucket (ordinary pictures), which nobody needs and which would cost money;
   - changes to the bucket itself, its retention policy and its permissions were always logged (Admin Activity, kept 400 days in `_Required`).

   To look: Logs Explorer → Refine scope → Log bucket `safety-audit`, or `gcloud logging read "resource.type=gcs_bucket" --bucket=safety-audit --location=global --view=_AllLogs`. Checked: listing the bucket showed up as `storage.objects.list` by the owner account.

### Deploying

1. Merge this branch (`csam-shield-ncmec`) into `main`.
2. Merge `main` into whatever branch you deploy from.
3. Deploy:

   ```
   cd web && npm run build:online
   firebase deploy --only functions:library,functions:safety --project web-whimsy
   firebase deploy --only hosting --project web-whimsy
   ```

4. The deploy binds the new secrets. **They must all exist, or the deploy fails.** They all do, except `NCMEC_TEST_*`, which the code only binds when it is listed in `safety.config.json`.
5. After the deploy:
   - open `/moderation/incidents` within the hour and check that the Providers list shows ✓ for Shield, NCMEC production and the reporting contact;
   - submit one harmless test theme end to end. It should show `NO_MATCH` for every picture, then OpenAI moderation, then wait for your approval.

### Testing the detection path for real

Ask the Canadian Centre for Child Protection (shield@projectarachnid.com) for their **harmless test media**: the API has a `test` classification for it.

Upload that media, or submit it in a theme, on the live site. Expect:
- a "Provider test media (a drill)" incident;
- the submission held;
- nothing reported, nothing kept, no account restricted.

That exercises the real Shield end to end safely.

### NCMEC: getting to live reporting

1. **Test access: done 2026-12-17.** NCMEC enabled the existing account on `exttest.cybertip.org` (`GET /status` answers 0, remote user WebWhimsy). Two drills went through the whole sequence (submit, upload, file details, finish): test reports **228118385** and **228118388**, 2026-12-17 04:41 and 04:43 UTC, then reporting was switched back to `live`. To drill again:
   - the `NCMEC_TEST_*` secrets already exist (to change them: `firebase functions:secrets:set NCMEC_TEST_USERNAME`, and the password);
   - add both names to `secrets` and set `"ncmec": "test"` in `safety.config.json`;
   - deploy;
   - press **Run a reporting drill** a few times. Each sends a plain-colour picture and a made-up account marked "TEST DRILL, NOT A REAL REPORT" to the test system, and should come back with a report number;
   - switch back: `"ncmec": "live"`, remove the two names from `secrets`, deploy (in `test` mode, real incidents cannot be sent from the site).
2. **Questions for NCMEC**, ideally answered in writing:
   - Is the `companyTemplate` element expected for your account? We don't send it.
   - Should Shield-recognised files carry an `industryClassification`? We don't set one, as nobody here views the files.
   - Do they confirm the incident type we use, "Child Pornography (possession, manufacture, and distribution)", and the wording in `additionalInfo`?
   - When do they want automated (`ncmecAutomatic`) reports, as opposed to reports sent by a person?
3. **Go live: done 2026-12-16** (`"ncmec": "live"`, one admin click for each report). Later, only once validated and confirmed, set `"ncmecAutomatic": true` (known CSAM only: known harmful material always waits for an admin).
4. **If sending ever fails:** file it by hand at https://report.cybertip.org (or call 1-800-843-5678), then record the number with **I reported it myself** on the incident. The daily urgent email stops once a number is recorded.

### Safe testing ideas used, and the gaps left

**Used:**
- A pretend Shield and a pretend NCMEC that follow the published contracts. The tests use harmless pictures only.
- The real schema (XSD), to validate our XML offline.
- Read-only status calls, to check credentials (hourly on the dashboard).
- Drills: harmless, labelled, and never sent to production.
- Shield's own `test` classification, for drills of the detection path.

**Gaps:**
- No report has ever reached a real NCMEC system. The first real one will be either a drill on the test system or a real incident sent by an admin.
- The new admin pages typecheck and build, but were not clicked through in a browser.
