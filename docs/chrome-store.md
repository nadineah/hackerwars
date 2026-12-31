# Chrome Web Store listing

Everything to paste into the developer dashboard. Make the file to upload with `npm run package` (it goes to `release/`).

## Before submitting

> **Checked against the packaged extension on 2026-12-29** (`npm run package`, `release/extension/manifest.json`, version 1.0.0): permissions `storage`, `unlimitedStorage`, `sidePanel`, `scripting`, `userScripts`, `offscreen`; host access `<all_urls>`; the website may talk to it from `https://webwhimsy.com/*` and `https://web-whimsy.web.app/*` only; no fixed key. Each of these has its reason below. Two things in this file are still drafts that the owner has not read: the `userScripts` reasons and the "Remote code" answer. One thing to settle: step 3 below asks for Stripe in live mode before submitting, while `docs/owner-actions-launch.md` plans the switch for launch day; a reviewer who presses Subscribe before the switch meets Stripe's test checkout.

1. A developer account (https://chrome.google.com/webstore/devconsole, $5 once), in the LLC's name.
2. Screenshots (below). They have to show the real extension.
3. Stripe in live mode, and sign-ups open or a test account for the reviewers (below).
4. Upload as **unlisted** first. The store gives it an id: put that id in `EXTENSION_IDS` (`web/.env.web-whimsy`), and the store's address in `EXTENSION_STORE_URL` (`web/.env.web-whimsy`), then deploy the website (`functions:library`). **Until then the store's copy cannot sign in** (the website's Connect page only hands a sign-in to the ids it knows). Take the development id out of that list at launch: its key is public. (The old static connect page's `EXTENSIONS` list in `site/build.mjs` is gone since 2026-12-19.)

## Listing

**Name:** Web Whimsy

**Summary** (132 characters at most):
> Make the internet yours. Describe a look, and Web Whimsy redesigns any website for you: colors, fonts, pictures and all.

**Category:** Accessibility & Functionality › Functionality & UI. **Language:** English.

**Description:**
> Make any website look the way you want.
>
> Open Web Whimsy on a page and say what you'd like: "a cozy mushroom forest", "calm and minimal", "like this picture". It redesigns the page while you watch: colors, fonts, backgrounds, pictures and all.
>
> • Describe a look in your own words, or show a picture you love
> • Keep going: "darker", "bigger text", "put a fox in the corner"
> • Or edit it yourself: click any part of the page and change it
> • Your design is there every time you come back, and comes off with one click
> • Go back to any earlier version
> • Find themes other people made, try them on the real site, and share your own
>
> Web Whimsy changes how websites look in your browser only. Nobody else sees it, and nothing on the website itself changes.
>
> Every account starts with 50 free AI credits. Web Whimsy Plus is $6.99 a month: 500 AI credits each month, the Bold and Ultra levels, and unlimited themes. Without a plan you can install two decorative themes other people made; accessibility themes are always free.

> (Changed 2026-12-31 by the pre-release audit, finding C-1; owner to read before pasting. The sentence before it said AI needs a subscription and that one theme a month is free: neither is what the product does. It gives 50 free credits once, and two free decorative themes in all: `server/src/core/money.ts`.)

**Website:** https://webwhimsy.com **Support:** help@webwhimsy.com **Privacy policy:** https://webwhimsy.com/privacy

## Privacy tab

**Single purpose:**
> Lets people change how the websites they visit look, by describing a design, editing it themselves, or using a theme someone shared.

**Why each permission:**

| Permission | Why |
|---|---|
| Host access to all sites | People choose which websites to redesign, and that can be any of them. Saved designs have to be put on a page as it loads, before it is seen. The content of a page is only read to design it, when the person asks. |
| `storage`, `unlimitedStorage` | Keeps the person's designs, their pictures and earlier versions on their own computer. These can be larger than the usual limit. |
| `sidePanel` | Web Whimsy's interface is a side panel. |
| `scripting` | Puts the extension's own packaged page script on tabs that were already open when it was installed or updated, so they need not be reloaded. |
| `userScripts` | Optional for the person: runs a script that the person asked for and approved, on the one website it was made for ("Interactive Effects", for example a decoration that reacts to typing or scrolling). Nothing runs unless they turned on Chrome's "Allow User Scripts" for the extension. While the AI works on the person's request, the script it is writing may be tried on that one page (the page says so); it is kept and run on later visits only after the person approved that exact script, which is shown to them in full. Scripts run in the user-script world with messaging to the extension off. |
| `userScripts` (added 2026-12-29, draft) | Also: a theme from the Web Whimsy library can be previewed for one minute. If that theme has a script, the preview shows its look only, until the person presses "Try its effects" on the preview's bar, is shown what the script does (and can read all of it), and presses "Run for this preview". It then runs for that preview only, on that tab, and is not kept. |
| `offscreen` | One hidden page of the extension holds a sandboxed frame. Pictures that the AI draws for a design are made there (a short drawing script that outputs an SVG), sealed off from web pages and with no network access (`connect-src 'none'`). The same page turns a finished SVG into a small image so that the AI can look at its own drawing. It never touches a website. |

**Remote code:** Yes, through the User Scripts API only (draft, 2026-12-26; owner to review). Suggested answer:
> Web Whimsy's own code is all in the package. Separately, a person can ask for a script for a website they are restyling (for example "make the candle flicker faster as I type"). The script is written at their request, after they have turned on Chrome's "Allow User Scripts" for the extension. While their request is being worked on, the script may be tried on that one page, with a notice on the page; it is then shown to them in full, and is kept and run on later visits only after they approve that exact text. It is run with `chrome.userScripts`, in the user-script world, on that one website, with messaging to the extension disabled; a changed script must be approved again, and it can be switched off at any time. Themes shared publicly that include a script are reviewed and approved by an administrator first, and each person who installs one still approves the script themselves.
>
> (added 2026-12-29, draft; owner to review) Two more things to say here, so that nothing is left for a reviewer to find: (1) Drawings. When a design needs a drawn picture, the AI writes a short drawing script; it is run inside a sandboxed page of the extension (manifest `sandbox`, `connect-src 'none'`, no access to tabs, pages or extension APIs) and only its SVG output is kept, cleaned. It is never run on a website. (2) Previews. A library theme's script can also run during a one-minute preview, only after the person presses "Run for this preview" on the preview's own bar, where the script is described and can be read; it is not kept.

> Risk to weigh before submitting: Google's remote-code page says the User Scripts API is for "code provided by the user" and that other uses may be rejected. Our case is that the user asks for, reads and approves every script. Since 2026-12-26 (owner's decision) a script is first tried on the page while the request is worked on, before the user has read it: that is weaker ground for "code provided by the user" than approval before anything runs, and is the first thing to take back if a reviewer objects (the approval dialog in the middle of the turn is the alternative that was built and tested the same day).

> The single purpose above says how websites *look*; scripts also change how a page *behaves*. Consider "look and behave" there and in the listing, or a reviewer may see a second purpose.

**Data collected** (tick these):
- *Personally identifiable information:* the email address, to sign in.
- *Authentication information:* the sign-in with Google, kept on the person's computer.
- *Website content:* the text, layout and pictures (screenshots) of a page the person asks to redesign. (Changed 2026-12-31: "sometimes a screenshot" understated it; the chat sends one with every design and after each change. The privacy page says the same since that day.)
- *Website content* (also): the pictures our AI makes for the person, and their changed versions, with the AI's description of each (Remake, docs/spec-remake.md). Only once collecting is switched on, and only after the Terms and Privacy pages say so. (Off in the extension since 2026-12-24: nothing is sent. Leave this line out of the listing unless it is turned on again.)
- *User activity:* no. *Web history:* no (which websites have designs is only kept on their computer). *Financial information:* no (paid on Stripe's website).

> Focus tools (docs/spec-behaviours.md, 2026-12-13): the time counted per site stays on the computer, so it is not *collected* in the store's sense and *Web history* stays no. But the single purpose above is about how websites look; a reviewer may see a pomodoro and time tracking as a second purpose. Before submitting, either word the purpose to include focus ("…change how websites look and feel, including calmer, focused versions of them") or ship the focus tools later. Owner to decide.

**Certify all three:** not sold; not used for anything but the single purpose; not used for creditworthiness or lending.

## For the reviewers

> Web Whimsy needs an account. A new account has 50 free AI credits (about 3 to 6 designs: the ones made on 2026-12-30 cost 6 to 23 credits each); a plan gives 500 a month. Test account: (make one for them: a Google account they can use, invited on the admin dashboard, with credits). To try it: open the side panel on en.wikipedia.org, sign in under Settings, and type "a cozy storybook look". Press Turn off to see the original again. To try a script: in chrome://extensions open Web Whimsy's details and turn on "Allow User Scripts", then on en.wikipedia.org type "when I click anywhere, make a small ripple appear at that spot", read the script in the dialog and press "Save and Enable JavaScript".

Put the test account's password only in the dashboard's own box for it.

## Pictures

- **Icon:** `public/icons/icon128.png`
- **Small promo tile** (440×280): `store/promo-440x280.png`
- **Screenshots** (1280×800, up to five), of the real extension:
  1. A website before and after, with the panel open
  2. The chat: a request, and the page changing
  3. Edit Mode: a part selected, and its settings
  4. The library of designs
  5. The gallery on webwhimsy.com

Use websites whose content may be shown (Wikipedia is safe), with nothing private on screen.
