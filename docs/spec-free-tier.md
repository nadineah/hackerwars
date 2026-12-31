# The free tier: what is free, what comes with paying, and the limits on free AI

Decided on the server (`server/src/core`); the extension only shows it. Tests: `tests/server-free.test.ts` (rules, no
network), `tests/free-gating.test.ts` (the extension's side), `server/emulator-free-test.mjs` (the real server in
Firebase's emulator, with the AI providers played: `WW_FAKE_AI=1 npx firebase-tools emulators:exec --project
demo-whimsyweb "node server/emulator-free-test.mjs"`).

## Who has what

| | Without paying | Paying | Admin |
|---|---|---|---|
| AI credit | $0.50, once (`PLAN.intro`; $0.60 until 2026-12-27) | the plan's monthly credits, and what was bought on top | their monthly amount (`PLAN.admin`) |
| Intensity | Subtle, Themed | all four | all four |
| How hard the models think | low, always | as set in Settings | as set |
| Decorative library themes | 2, ever (one had before is free to get again) | 200 new ones a month (only to stop copying the lot) | any |
| Accessibility library themes | any number, never counted | the same | the same |
| Designer and illustrator choice, editing by hand, the SVG editor, copies, Adapt | yes | yes | yes |

"Paying" (`account.ts paying`): a plan, or the month still running after cancelling, or AI bought on top that is not
used up. An admin is whoever the dashboard lists as one (`config/admins`); it is never taken from the request.

## The introductory credit

`Account.intro`. Every account has it once; an account from before the free tier is read as having it untouched. A
request draws on what was paid for first and on the introductory credit only when nothing paid for is left
(`hold` says which: `free`). A paid request that costs more than was left is owed (made up by the next payment): it
never goes on into the introductory credit, which only requests set aside under the limits below ever spend.

## The limits on everyone's free AI together

One record (`caps/free`, `freecap.ts`): what was used today and this week (UTC; the week begins on Monday), and what is
set aside for requests under way. A request on introductory credit sets its worst case aside there, inside a
transaction, before it starts; if that would pass a limit it is refused (`free_cap_day` / `free_cap_week`, with `resets`:
when the limit starts afresh), the account's own hold is let go, and its credit is untouched. Afterwards what it really
gave away is counted. So requests arriving together cannot pass a limit between them.

- Defaults $15 a day and $75 a week (`PLAN.freeCaps`); the dashboard changes them (`config/ai`: `freeDayCapUsd`,
  `freeWeekCapUsd`), which applies within ten seconds, with no deploy.
- Paid credit is never held to them. Admins are never held to them, nor to the older daily limit on all spending
  (`dailyCapUsd`), and an admin's use is counted apart (`days/{day}.adminSpent`): not in the day's spending, not as free
  use. The off switch stops everyone.
- The dashboard shows today's and this week's free use, what is set aside, and admins' use today.
- The extension says: "Web Whimsy has reached its free AI usage limit for today. Your remaining credits are safe and
  will be available again when the limit resets." (or "for this week"), then when it resets, in the person's own time.
  `GET /account` says `paused` when the next request would be on introductory credit and a limit is reached.

## What comes with paying, at the server

- **Levels.** The extension says which intensity a request is for (`level`, beside the request). Above
  `PLAN.freeLevels` without paying: refused (`plus_only`) before anything is set aside. The words of a request are the
  asker's own, so this stops the extension's Bold and Ultra, not what someone writes for themselves with their own
  credit by calling the server directly.
- **Thinking.** Without paying every request is sent on at "low", whatever it asked for, also when it said nothing
  (which would mean more). This cannot be got round.
- **Themes.** `POST /themes/{id}` looks the theme up: one tagged `accessibility` in its published listing (which only an
  admin's approval changes) is never counted; one that is not published is not taken (404), so asking for it uses
  nothing up.

## In the extension

`AccountState.paying` (absent from an older server: nothing is shown as locked, and that server decides). Without it:
Bold and Ultra carry a padlock and pressing one shows the way to the plan; the thinking sliders are locked at low; a
design made at Bold or Ultra, or a fuller theme being adapted, is carried on at Themed; the background asks for nothing
the server would refuse (`accountFull`). A build with one's own keys has everything.

## Once for each person, not once for each account (2026-12-19)

`server/src/core/claims.ts`. For every address that signs in, a record is kept in `claims/` under a one-way mark of the
address (an HMAC with a server secret, never the address): which account holds its free allowance.

- One mailbox is one address: lower case, no `+tag`, and for Gmail no dots in the name and one name for gmail.com and
  googlemail.com (`normalEmail`).
- An account's first use looks at the record (`store.claim`, one transaction; the account is then marked `claimed`):
  no record: it holds it, with everything free. A record another live account holds: this one starts with no
  introductory credit and no free decorative themes (`themes.before`). A record a deleted account left: this one goes
  on from what was left (never more than it has).
- Deleting an account on the website (`web/src/lib/close-account.ts`) leaves word in the record it held: the
  introductory credit left and the decorative themes taken, with `gone`, the day the record is to be deleted (a year
  on). The server ignores such a record after a year by itself. **Owner step:** a Firestore TTL policy on `claims.gone`
  deletes them for real (as for `counts.gone`).
- The mark is made with the Stripe webhook secret (as the visitor marks are). If that secret is ever replaced, the
  records no longer match and everyone is first again.
- Not stopped: someone with several different email addresses. The shared limits on free AI are the backstop.
- Tests: `tests/server-claims.test.ts`; in the emulator, `server/emulator-free-test.mjs`.

## Ultra is Advanced mode's, with fewer pictures and three saves (owner, 2026-12-31)

For a few hours that day Ultra was hidden altogether and its themes were called Bold; the owner then decided: "let's
turn it on but only have it in advanced mode", "cap the number of pics... more animations but less pics", "cap at 3
save rounds". The front page and the library's themes are made around four levels.

- Simplified shows Subtle, Themed and Bold; Advanced shows Ultra beside them (`shared/types.ts` `levelsIn`). A level
  kept from Advanced, or an Ultra theme given to another site, is made at Bold from Simplified (`levelIn`, in the panel
  and again in the background's `within`), and is Ultra again in Advanced.
- A first Ultra design draws at most four pictures besides its background scene, the drawn button shapes among them,
  and goes past Bold with motion (`anthropic.ts` `MUST_HAVE[4]`, `ULTRA_PASS`; the shared instructions say "a few
  pictures"). Someone who asks for more still gets them. It had no number: six drawings in one design.
- It is saved at most three times, as every level is (`index.ts` `ULTRA_SAVES`; it was five).
- What a plan includes is "Bold and Ultra" everywhere, as before; only Simplified's locked Bold says "Bold comes with
  Plus".
- The Studio's themes are "… · Ultra" again (`web/scripts/name-levels.ts` puts a library right; the seed finds a theme
  under either word).
- A real run: `scripts/e2e/ultra-run.mjs` (spends credits).
