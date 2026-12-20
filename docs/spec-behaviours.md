# Spec: behaviours (elements that do something), and Claude explaining what it cannot do

Status: agreed 2026-11-30; built 2026-12-01 (all four steps).

## Why

> Since 2026-12-01 Add with Claude and Modify with Claude are one box (docs/spec-claude-box.md); what this spec says
> about either applies to it.

Add with Claude makes elements with words and CSS only. People soon want them to do something: a button that opens
their portfolio, a countdown to an exam, a banner they can close, a "back to top" button. And they ask Claude to make
the site's own elements do things ("make the sidebar collapsible").

Letting Claude write JavaScript is not the way:

- Chrome's store rules (Manifest V3) forbid running code that is not part of the extension. Code a model writes at
  runtime is "remotely hosted code". The one sanctioned route (`chrome.userScripts`) needs every user to switch on a
  special browser setting.
- An added element is kept in a design and runs on every visit, possibly on every page of a site,
  including ones the person is logged in to. Claude reads text from the page, which may carry planted instructions.
  Code written that way, then run unattended, is the shape of attack the store rule is there for.

Goal: a fixed set of **behaviours** that are part of the extension (reviewed code, shipped with it). Claude only picks
one and fills in its settings as plain data. When a request needs something no behaviour can do, Claude adds the
closest thing it can and says plainly what it could not do and why.

## 1. What a behaviour is

- A behaviour is one of a fixed list (section 2), with **settings**: plain values (an address, a date, some words, a
  part of the page). Never code, never HTML.
- It is stored on the element's edit: `behavior: { type, settings }`, next to its CSS and text. It is part of the
  design: saved, versioned and undone like any other edit (docs/spec-version-history.md), and Claude sees it.
- The extension's content script has one small handler per type. It finds the elements with a behaviour and wires
  them up; text is always set as text. When the edit goes, the element goes back to what it was.
- A behaviour can be on:
  - **an element Claude adds** (Add with Claude), and
  - **an element of the site**, when the person asks Claude for it (Modify with Claude): "make this heading a link to
    my blog", "let me collapse this sidebar". Only on elements that do nothing of their own: never on the site's links,
    buttons, form fields or anything inside them, which would fight with what the site does (Claude is told so, and
    the extension refuses it anyway).

## 2. The behaviours

### Actions: a click does something

| Type | What it does | Settings |
|---|---|---|
| `link` | opens a web address | `url` (http or https only), `newTab` |
| `scroll_to` | scrolls smoothly to a part of the page | `to`: a ref from the page outline, or `"top"` |
| `copy` | copies text to the clipboard, says so for a moment | `text`, `done` (e.g. "Copied!") |
| `toggle` | shows or hides another part of the page | `target`: a ref, `startHidden`, `show` / `hide` (its words) |
| `dismiss` | hides the element itself (a banner, a note) | `remember`: stays hidden on this device |

### Live elements: they change by themselves

| Type | What it shows | Settings |
|---|---|---|
| `countdown` | days, hours, minutes left until a moment | `at` (date and time), `timeZone`, `ended` (words when it is over) |
| `timer` | a timer or stopwatch with start, pause, reset | `minutes` (counting down) or `countUp` |
| `clock` | the time and/or date | `timeZone`, `format` (`time`, `date`, `both`) |
| `greeting` | words for the part of the day | `morning`, `afternoon`, `evening`, `night` |
| `progress` | a bar between two dates, or a value | `from` and `to` (dates), or `value` (0–100) |
| `rotator` | one of a list of short texts | `items`, `every` (`visit` or seconds) |
| `scroll_progress` | a thin bar showing how far down the page you are | none (its look is CSS) |

### Ones that keep something on this device

| Type | What it does | Settings |
|---|---|---|
| `counter` | a number that goes up (and down) on click | `label`, `step` |
| `checklist` | items to tick off | `items` |
| `note` | a small text box to write in | `text` (what it starts with) |

What they keep (a count, ticks, a note, "dismissed") is stored by the extension for that site and element, on this
device only. It is not part of the design (a version going back does not undo a ticked item) and is removed with the
element.

### Not now (later, if people ask)

Tabs and accordions, a slideshow of the person's own pictures, a switch to turn the theme off and on.

## 3. What can never be done, and how Claude says so

These are off limits, whatever is asked. Claude adds the closest element it can and says what is missing, in one or two
plain sentences, in a field of its own (`limits`, section 5), never hidden in a cheerful reply:

| Cannot | Why, as Claude says it | Closest |
|---|---|---|
| Data from the internet (weather, prices, news, feeds) | Added elements cannot fetch anything, so your browsing stays private. | a link to a page that has it |
| Act on the site (click its buttons, fill its forms, like or follow) | Web Whimsy does not operate websites for you; added elements only do their own thing. | a link, or scroll to |
| Send anything (an email, a message, a form) | Added elements cannot send anything. | a copy button with the text |
| Read your things on the site (messages, your name, your basket) | Added elements cannot read the page's private content. | plain text |
| Custom code or logic beyond the list | Only built-in behaviours can run, to keep sites safe. | the nearest behaviour |
| Run while the page is closed (alarms, reminders) | They only run while the page is open. | a countdown |
| Sounds and notifications | Not available (yet). | something visible |
| Behaviours on the site's own links, buttons or fields | They already do something, so a second action would fight with it. | an added element next to it |

A request partly possible gets the possible part and the explanation. A request not possible at all gets no element,
only the explanation (`limits`), and the panel shows it.

## 4. Edit Mode

- While picking elements, clicks on the page select instead of reaching it, so behaviours are paused. With the normal
  mouse (the Use page switch) they work: that is how people try them.
- The Edit Bar shows a small ⚡ chip naming the behaviour of the selected element, and a **Behaviour** pop-out with its
  settings as fields (the date, the address, the words), so a setting changes without asking Claude again. The side
  panel shows the same in the element's options. Removing the behaviour keeps the element.
- A live element updates at most once a second, and only while it is on screen (an IntersectionObserver), so a page
  with several costs nothing noticeable.

## 5. What Claude is told, and what it answers

Kept short; the list is one line per behaviour.

**Instructions** (Add with Claude and Modify with Claude), added to today's:

```
Behaviours (add one only when the user asks for something to happen; they are built in, you fill in settings):
link {url, newTab} · scroll_to {to: ref|"top"} · copy {text, done} · toggle {target: ref, startHidden, show, hide}
dismiss {remember} · countdown {at, timeZone, ended} · timer {minutes|countUp} · clock {timeZone, format}
greeting {morning, afternoon, evening, night} · progress {from, to | value} · rotator {items, every}
scroll_progress {} · counter {label, step} · checklist {items} · note {text}
Nothing else can run. Never on the site's links, buttons or fields. If the request needs something these cannot do
(data from the internet, acting on the site, sending anything, custom code), do what you can and say in "limits" what
could not be done and why, in one or two plain sentences.
```

**The message** gains (besides the page outline, the selected element, the placement and the request):

- `<page_look>`: the page's background and text colours, body and heading fonts, link colour and one real button's
  colours, padding and corners, so a new element looks like it belongs (also without a selection).
- The page's language (the element's words are written in it unless asked otherwise).
- Today's date and the person's time zone, so "countdown to Friday" or "my exam on May 3" can be worked out.

**The answer** (`add_element`, and Modify with Claude's `edit_element` for site elements) gains:

- `behavior` (optional): `{ type, settings }`.
- `limits`: what could not be done and why; empty when everything was done.

## 6. Checked before anything runs

The extension never trusts the answer:

- `type` must be on the list; `settings` are checked per type: addresses are http or https (never `javascript:`,
  `data:` or others) and at most 2,000 characters; dates are real dates (a countdown to a time already past is
  refused, and `limits` says so); words have length limits; refs must be ones the page listed; lists have at most 20
  items.
- A behaviour that fails the check is dropped and the element is still added; the panel says the behaviour did not
  work. On a site element that does something of its own, it is refused.
- Behaviours in a design that is loaded later (a copied or shared design) are checked again the same way.
- A link shows where it goes (its address in the tooltip and the browser's status line), and opens with
  `noopener,noreferrer`.

## 7. Order of work

1. The basis: `behavior` on edits (validation, saving, versions), the runtime with `link`, `scroll_to`, `copy`,
   `dismiss`, `toggle`, `countdown`; `limits`, `<page_look>`, language and date in what Claude gets; behaviours on
   site elements through Modify with Claude.
2. `timer`, `clock`, `greeting`, `progress`, `rotator`, `scroll_progress`.
3. The ones that keep something: `counter`, `checklist`, `note`.
4. The Edit Bar's ⚡ chip and Behaviour pop-out, and the same in the side panel.

## Out of scope

- JavaScript written by Claude or the person, in any form (including `chrome.userScripts` as an opt-in): maybe later,
  as its own decision.
- Fetching anything from the internet, and acting on the site for the person.

## Focus tools (added 2026-12-13)

Owner's request: a cute pomodoro and a "time per site" summary as a widget, and the same available to the AI when people
make their own designs, with room for it to make different versions. Within the rules above (no code from a model),
that means built-in pieces with settings, which a design styles freely.

### Two more behaviours (live, on an element Web Whimsy added)

| Type | What it shows | Settings |
|---|---|---|
| `pomodoro` | a ring with a little drawing that fills as time passes, the phase ("Focus", "Rest"), the time left, round dots, and start/pause, skip and restart buttons. When focus ends the rest starts by itself; when a rest ends the next focus waits for a press. Kept on this device, so a reload carries on. | `focus`, `rest`, `longRest` (minutes), `rounds`, `look` (`tomato`, `teacup`, `plant`, `moon`, `plain`), `focusWords`, `restWords`, `chime` |
| `time_today` | "Here today: 25 min", and a button that opens today's top sites with bars. Says so when time tracking is off. | `words`, `top` (1–10) |

Every part carries `data-ww-part` (`pomodoro`, `face`, `text`, `phase`, `value`, `rounds`, `controls`, `today`, `open`,
`list`, `site`, `bar`, `mins`), and the ring and bars are drawn in the text colour, so a design can make it a floating
card, a strip in a header or a large calm focus screen. The AI is told this (background/elementAi.ts).

### The floating widget and time per site (removed from Settings 2026-12-19)

> The owner removed these from Settings: a section only for a pomodoro timer was confusing. A widget or time
> counting switched on before is switched off when the extension updates (`parkFocus` in `src/shared/focus.ts`). The
> code is kept; bring the section back by restoring `src/sidepanel/FocusTools.tsx` from git history (commit c58e022).

- **Show the focus timer on every page**: a small button in a corner of the window (it moves between corners) opens
  into the pomodoro and today's time. One timer for every tab (`ww-focus-state`): started on one site, it keeps
  running on the next. It sits in a closed shadow root, so no site's styles reach it; it hides in fullscreen.
- **Count the time I spend on each site**: off unless switched on. Counted only while the tab is visible and focused
  and someone is there (input in the last 3 minutes, or a video playing). Kept only in this browser (`ww-time`), as
  seconds per hostname per day, for 14 days; never the address, the title or anything on the page, and never sent
  anywhere. Settings shows today's list and can forget it all.
- Both settings live in their own key (`ww-focus`): the content script reads that, never the main settings.

Code: `src/shared/focus.ts` (logic, checked settings, the time store), `src/content/focusView.ts` (drawing, used by
both), `src/content/focusWidget.ts`, `src/content/timeTracker.ts`, `src/sidepanel/FocusTools.tsx`. Tests:
`tests/focus.test.ts`, `scripts/e2e/focus.mjs` (real browser).

For the Chrome Web Store listing: time tracking reads which site is open (hostname) while it is switched on; the data
stays on the device. That belongs in the privacy disclosure.
