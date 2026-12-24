# Remake

Pictures our AI makes are kept, checked by an admin, and the good ones become **starting points** for new pictures: the
AI looks in the collection before it draws or paints from nothing. It is quicker, cheaper, and often better. It is not a
library of finished pictures to paste in, and nothing in it is ever linked to the person it came from.

Branch: `remake-tool`. Nothing is collected until an admin turns collecting on (admin dashboard, Remake), which should
only happen once the Terms and Privacy pages are approved (they are drafted on this branch).

## What is kept

| Kind | Kept | In the collection |
|---|---|---|
| Made by our AI (painted or drawn) | yes, latest version | after an admin approves it (as it is, changed, or marked "needs change") |
| Changed by hand (the SVG editor) at any point | yes, latest version, in the Studio | only as the admin's own changed version |
| Made from the person's own upload | never | never |
| Themes from the library, installed | never | never |

- Each picture records where it came from (`ArtRecord.made`, `src/shared/art.ts`): the id it was first made with (every
  version keeps it), `ai` or `hand` (once changed by hand it stays `hand`), and how many times it was changed.
- AI changes of a picture (painted `editOf`) are new versions of it. Drawings Claude writes straight into a design's CSS
  (small decorations) are not separate pictures and are not collected.
- Only the picture, its description (the AI's words) and its counts are sent: never the page, the chat or what the
  person wrote.

## The extension (`src/background/remake.ts`)

**Taken out of the extension on 2026-12-24 (owner):** the collection is no longer offered to the chat's AI (it did not
help and made things slower), and nothing is sent to it. The code this section and the next describe (the upload in
`src/background/remake.ts`, the `remake` tool and its answers) is gone from the extension; it is in the history before
commit c0031a8's successor. The server's side and the admin dashboard are kept, and a picture still records where it
came from (`ArtRecord.made`). Reports and the checks of shared themes never used this upload.

Every new picture with `made` is put in line (`remakeQueue`, at most 40) and sent in the background, one at a time,
signed in only. The server's answer `off` pauses sending for six hours (and lets the line go); `too_many` or a server
error pause it for an hour.

## The server (`server/src/core/remake.ts`, `server/src/remake.ts`)

- `POST /remake/pictures`: one picture. A waiting picture is named after its sender and its first id together, so a
  person can only ever change their own. A newer version takes the place of the waiting one (each version is its own
  file; the change is made in one transaction, so two versions at once never mix).
- **The description** is the AI's first words about the picture, and never changes after (an admin may change it).
  What it means is worked out once, when it first comes: Google's text embeddings (Vertex AI, `text-embedding-005`,
  768 numbers), stored as a Firestore vector. Without Vertex AI turned on, pictures still come; only words are matched.
- **Seen:** when a new picture means nearly the same as one waiting that was made for someone else (cosine distance at
  most 0.12), that one counts the new one's sender, once a person. Kept pictures keep the count they came with
  (counting people there would need a mark of each).
- **Score** = 2 × seen + changes (at most 5 count): demand saves the most, changes show care.
- Once decided (approved or rejected), later versions are not taken (`remakeDecided`, forgotten after a year). A
  decision is only on the version the admin saw.
- An older version that arrives after a newer one (fewer changes) never takes its place.
- **Not overcrowded:**
  - one person may send 60 an hour and 300 a day;
  - a drawing may be 300,000 characters, a painting 2.5 MB (a WebP);
  - at most 5,000 wait, and one person's share is 150;
  - **a new picture always gets in.** To make room, the lowest scored picture that has waited at least two weeks goes
    (the oldest of equals); if none has, the one waited longest. Each person's share makes room within their own.
  - The limits are kept closely, not exactly: two pictures arriving at the same moment can go a picture or two over.
  - The collection holds 2,000; an admin makes room in it, nothing leaves by itself.
- `POST /remake/search`: the kept pictures closest in meaning (cosine distance at most 0.35, to tune once there are real
  ones; of those nearly as close, the most wanted and cared for first: up to 0.04 nearer for a high score), then any
  sharing its words. A kept picture means its description and its labels together. Drawings come with their SVG;
  paintings with a small picture (a JPEG the dashboard makes when approving), which the AI sees.
  `GET /remake/picture?id=`: one, to use as it is.
- Closing an account unlinks its waiting pictures (`web/src/lib/close-account.ts`); kept ones were never linked.

## The admin dashboard (Remake)

- **Review** (as the AI left them) and **Studio** (changed by hand: change them yourself before they go in), sorted by
  most changed or newest; **Collection**, to relabel, mark "needs change", or remove.
- Sorted by score, most made for others, most changed, or newest; **Ones like it** lists the pictures, waiting and
  kept, closest in meaning to one, the closest first.
- Approve with a description, labels and "needs change"; the copy in the collection is the admin's version, cleaned.
- **SVG studio** (`site/src/svg-studio.ts`, paths in `src/shared/pathData.ts`): select shapes (Alt: their group),
  move, recolour, line width, opacity, front/back, duplicate, delete; shapes made into paths; paths edited point by
  point (move points and curve handles, several at once with Shift, add a point half way along a segment, remove points,
  curve or straighten a segment, close or open a part); zoom and pan; undo and redo; the SVG source; download.
- **Change it with AI**: Claude changes the drawing as asked (paid by Web Whimsy, counted as "remake studio").

## Turning it on

1. Approve the Terms and Privacy wording (drafted on this branch).
2. Google Cloud console, project web-whimsy: turn on the **Vertex AI API** (for what descriptions mean).
3. Deploy the Firestore indexes (`firebase deploy --only firestore:indexes`), the server and the library.
4. Admin dashboard, Remake: **Start collecting**.

## The AI's tool

`remake` (chat, with a Web Whimsy account): `search` for a starting point (only a few plain words of what a picture shows leave the extension: letters only, at most six short words, sent in the body: `src/shared/plainWords.ts`); drawings come with their SVG to build on;
`use` keeps one as it is (not one marked "needs change"). Pictures used as they are carry no `made`, so they are not sent
back to the collection; ones the AI changes are new pictures.

## Later

- Components (cards, buttons, …) the AI designs, as examples: the same process, parked for now. Their CSS is cheap to
  make and written for one site's structure, so they save less than pictures; and labelling them with a website (even
  only its brand) means declaring "web history" in the store listing. Start, when it comes, with components of
  **published themes** (already public, already labelled with their site, shared under a license): no new disclosure,
  and an admin can see them on the real page.
- The SVG studio in the extension, as an advanced picture editor.
- "Deleted by its maker" as a signal; takedowns that also find a picture in the collection by its fingerprint.
