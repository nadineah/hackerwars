# Copyright (DMCA): what is built, and what only you can do

Written 2026-12-14 for the spec `02-web-whimsy-dmca-pipeline.md`. Everything here was built and tested **locally only**. Nothing has been
deployed, registered, filed or sent. No real notices were processed. All test people, themes and notices are made up.

## How it works now

1. **A notice arrives.**
   - **Through the form** on a theme's page ("Report" → copyright). The form asks for every part the law lists in 17 U.S.C. 512(c)(3). No account is needed beyond the reporter's own sign-in, which the form already required.
   - **By email** to the copyright address. You enter it on `/moderation` → *Copyright cases* → "A copyright notice came by email". You record:
     - what the email actually contains: the work, where it is used, both statements, and the signature;
     - where the original is in Zoho (its subject and date);
     - when it was received, typed in **New York time**.

   The original email stays in Zoho. It is not copied.
2. **The theme is hidden at once.** This is a provisional step, and it applies to every new notice, even when that version was cleared before. You get a task: "Check a copyright notice".
3. **You check only that the notice is complete enough**, not who is right.
   - **Complete:** "confirm takedown". The maker's email is written for you as a task (*To do* → "Send from Zoho"). It is marked sent only when you press "Sent from Zoho".
   - **Missing something:** "ask the claimant". The email lists what is missing. An emailed notice that lacks a required part **cannot** be confirmed. When they reply, use "The claimant sent what was missing" on the case. Your entries are added to what is already there, and the reply is noted.
   - **Not a valid notice:** "restore", with a reason. This is recorded in the audit log.
4. **The maker can send a counter-notice** from the theme's edit page (one form per case) or by email, which you enter with its received time.
   - You get an urgent task to check it.
   - Complete enough: "send it on".
   - Incomplete: "return it", with what is missing. The maker is told and may send a corrected one.
5. **The waiting period counts from when the counter-notice was RECEIVED**, never from when you checked or forwarded it.
   - The theme goes back no earlier than the day after the 10th business day.
   - It goes back no later than the end of the 14th business day.
   - Business days exclude weekends and US federal holidays, counted in New York (`web/src/lib/business-days.ts`).
   - The email to the claimant, with the dates, is written for you as an urgent task. **Send it the same day.**
6. **The worker (every few minutes) puts the theme back** only when all of these are true:
   - it is inside the window;
   - you marked the counter-notice as sent before the window opened;
   - nothing else holds the theme.

   It also writes the "it's back" emails for both sides.

   - **Not sent on in time, or the window passed:** it does **not** restore. The case moves to "decide with counsel", leaves the worker's queue and keeps the theme down. You get an urgent task, and you record the decision on the case: "Decided (with counsel): put back / keep down".
   - **Something else still holds the theme:** the case is *settled*. It no longer holds the theme, and the theme comes back when the last hold is lifted, by whoever lifts it.
   - **Keep down** is lasting: no other path can put the theme back while that decision stands. It can be revisited (put back) later.
   - When a case moves on, its open steps (things to check or decide) close by themselves. Emails still to send stay on your list.
7. **A court action** ("Claimant went to court") stops restoration and opens a legal-review task. A withdrawal cannot lift it; only a recorded decision can.
8. **Other holds are never lifted by a copyright step, and the reverse also holds** (`web/src/lib/repo/holds.ts`). A theme is put back only when none of these remain:
   - a child-safety hold;
   - an open report that hid it (a report that never hid it does not hold it);
   - another copyright case;
   - an unpublishing that was not just a hiding (by its maker, or a moderator's own decision).

   This applies to every path: dismissing a report, a child-safety release, a copyright restoration, a withdrawal.
9. **Repeat infringement.** When notices have taken down two or more *different* themes of one maker (not counting withdrawn notices or themes put back after a counter-notice), you get an urgent review task. **Nothing is closed automatically.** Notices are allegations, so you look at the evidence.

## Files

| What | Where |
|---|---|
| Business days, holidays, New York time | `web/src/lib/business-days.ts` |
| Cases: notice → takedown → counter-notice → restoration | `web/src/lib/repo/copyright.ts` |
| One check of everything that holds a theme | `web/src/lib/repo/holds.ts` |
| Your task list (emails to send from Zoho, decisions) | `web/src/lib/repo/tasks.ts` |
| Tables (`copyrightCases`, `tasks`) | `web/src/lib/tables.ts`, `web/src/lib/db.ts` |
| Worker step (restoration) | `web/src/lib/safety/worker.ts` → `restoreDue` |
| Moderation page sections | `web/src/app/moderation/sections.tsx`, `page.tsx` |
| Maker's counter-notice form | `web/src/components/CounterNotice.tsx`, `web/src/app/themes/[slug]/edit/page.tsx` |
| Server actions | `web/src/app/actions.ts` (copyright section at the end) |
| Tests | `tests/business-days.test.ts` (40 checks), `tests/web-copyright.test.ts` (70 checks), `tests/web-repo.test.ts` |

Commands:

```
node scripts/run-tests.mjs copyright      # the DMCA tests
node scripts/run-tests.mjs business-days  # the calendar
node scripts/run-tests.mjs                # everything (90 files)
cd web && npx tsc --noEmit -p .           # typecheck
```

The code was reviewed twice by Codex (read-only).
- The first review found 11 problems: restore paths that ignored other holds, late restoration, court holds, several cases on one theme, emailed notices without the required parts, time zones, and wording.
- The second review found 7 more: "keep down" not lasting, cases with different windows blocking each other, no way to complete an emailed notice, reports that never hid a theme counting as holds, "restored" reported for a theme a moderator had unpublished, and stale tasks.

All are fixed and covered by tests. One point was only partly addressed: the worker reads up to 1,000 waiting counter-notices per run, and cases that need a person now leave that queue. A backlog would only matter with more than 1,000 counter-notices waiting at once.

## What only you can do (nothing below was done for you)

1. **The LLC's legal name and mailing address.** These go on the copyright page and in the designated-agent registration. Enter them in the website settings as the agent details (`contact.agent`). Do not use placeholders on the live site.
2. **Register a designated agent** with the US Copyright Office: https://www.copyright.gov/dmca-directory/ (there is a fee).
   - Registration expires after **three years** unless renewed. Put the renewal date in your calendar. The site does not remind you yet, but this could be added as a task.
   - Then put the agent's name, address, phone and email on the copyright page.
3. **The copyright email address** (for example `copyright@webwhimsy.com`). Set it up in Zoho, send yourself a test, and enter it in the settings as `copyright`. The public page and the form both show it.
4. **Approve the email texts** in `letters` in `web/src/lib/repo/copyright.ts`, ideally with counsel: takedown, ask claimant, ask maker, forward counter-notice, restored. They are plain and short; change any wording there.
5. **Have counsel confirm the business-day reading**:
   - weekdays minus US federal holidays;
   - New York time;
   - the day of receipt not counted;
   - restore from the start of the day after the 10th business day to the end of the 14th.

   If counsel reads it differently, the places to change are `federalHolidays`, `DEFAULT_TIME_ZONE` (or set `DMCA_TIME_ZONE`) and `restorationWindow`.
6. **Approve a repeat-infringer policy.**
   - Today the review starts at 2 distinct themes (`REPEAT_REVIEW_AT` in `copyright.ts`).
   - The copyright page says "Accounts that repeatedly infringe are closed". Confirm that wording, and write down what you will decide in a review.
   - Closing an account stays your own decision, made on the account page.
7. **Retention.** Decide how long finished cases, counter-notices (which contain the maker's address and phone) and tasks are kept. Nothing is deleted automatically yet.
8. **Counsel on independent holds.** The site never restores while a child-safety hold or another report is open. Confirm with counsel what to do when a counter-notice window passes during such a hold. The site leaves this to your decision.
9. **Deploy** when you are happy with the above. The new tables need no index of their own, and the Firestore rules already deny browser access to everything.

## Not built (and why)

- **Sending email from the site.** You decided to send from Zoho. Every email is written as a task, and you mark it sent.
- **A reminder for agent renewal.** This needs the registration date first (step 2).
- **A notice form for people without an account.** The spec asks that neither route needs an account. The form still asks the reporter to sign in (spam protection), but the copyright **email** route needs no account, and the copyright page says so. Opening the form to signed-out visitors needs spam protection first (a challenge or rate limit by address). Decide whether you want it.
- **A public "notice received" acknowledgement to the claimant.** The form already confirms on screen. Emailed notices get your reply from Zoho.
