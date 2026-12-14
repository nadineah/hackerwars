// Run in a signed-in Google Calendar page before a screenshot: the account's own event titles, places and calendar names
// are replaced with made-up ones (times are kept), and the account picture is hidden. Screenshots are public.
// It keeps doing so as Calendar draws events again (a watcher), and shoot.mjs runs it again just before each picture.
(() => {
  const EVENTS = ['Morning yoga', 'Book club', 'Team stand-up', 'Coffee with Sam', 'Piano lesson', 'Farmers market', 'Garden club', 'Movie night',
    'Lunch with Mei', 'Design review', 'Pottery class', 'Trail walk', 'Bake sale', 'Swim practice', 'Game night', 'Library day', 'Brunch',
    'Dentist', 'Tea tasting', 'Call grandma', 'Art class', 'Picnic', 'Choir practice', 'Study group'];
  const PLACES = ['Community centre', 'Maple Street Library', 'Riverside Park', 'The Corner Café', 'Studio 4', 'Town hall'];
  const CALENDARS = ['Personal', 'Home', 'Family', 'Birthdays', 'Fun', 'Reading', 'Garden', 'Classes', 'Errands', 'Tasks', 'Hobbies', 'Trips'];
  const TIME = /^\s*(\d{1,2}(:\d{2})?\s*(am|pm)?\s*(–|-|to)?\s*)+(\d{1,2}(:\d{2})?\s*(am|pm))?\s*,?\s*$/i;
  const done = window.__wwAnonDone ?? (window.__wwAnonDone = new WeakSet()); // text nodes already made up
  let n = 0;
  const pick = (list) => list[n++ % list.length];
  const texts = (root) => {
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) if (t.nodeValue.trim()) out.push(t);
    return out;
  };
  const set = (t, v) => { t.nodeValue = v; done.add(t); };
  const run = () => {
    let events = 0, calendars = 0;
    // events: each chip's title (and any place) becomes a made-up one; times stay
    for (const chip of document.querySelectorAll('[data-eventchip]')) {
      let titled = false;
      for (const t of texts(chip)) {
        const v = t.nodeValue.trim();
        if (TIME.test(v) || /^\d+ more$/i.test(v)) continue;
        if (!done.has(t)) { set(t, titled ? pick(PLACES) : pick(EVENTS)); events++; }
        titled = true;
      }
      if (chip.hasAttribute('aria-label')) chip.removeAttribute('aria-label');
    }
    // the calendars listed in the side column (and their checkboxes' names)
    let c = 0;
    for (const box of document.querySelectorAll('input[type="checkbox"]')) {
      const item = box.closest('li, [role="listitem"], [role="option"]') ?? box.parentElement?.parentElement;
      if (!item) continue;
      const t = texts(item).find((x) => !/holidays in/i.test(x.nodeValue));
      if (t && !done.has(t)) { set(t, CALENDARS[c % CALENDARS.length]); calendars++; }
      c++;
      if (box.getAttribute('aria-label') !== 'Calendar') box.setAttribute('aria-label', 'Calendar');
    }
    // the account picture and name
    for (const el of document.querySelectorAll('header#gb a[aria-label*="Google Account" i], header#gb img[src*="googleusercontent"]')) el.style.visibility = 'hidden';
    return { events, calendars };
  };
  // the watcher pauses while it writes, so its own changes do not set it off again
  const watcher = window.__wwAnon ?? (window.__wwAnon = new MutationObserver(() => {
    window.__wwAnon.disconnect();
    try { run(); } finally { window.__wwAnon.observe(document.body, { childList: true, subtree: true, characterData: true }); }
  }));
  watcher.disconnect();
  let result;
  try { result = run(); } finally { watcher.observe(document.body, { childList: true, subtree: true, characterData: true }); }
  return { ...result, eventsOnPage: document.querySelectorAll('[data-eventchip]').length };
})()
