//#ww-pages: /document
// Google Docs Pink. A word goal with five hearts: it reads Google Docs' own word count. (While Docs is not counting,
// the goal shows "Turn on": pressed, it ticks Docs' "Display word count while typing" once; "Keep Docs counting" in
// its settings, if you switch it on, does that each time a document opens.) With "Pinker as you write" on, the page starts pale and turns pinker with
// the words you write, all pink at your goal. Nothing leaves the page: the goal, the switch and where each document's
// count starts are kept in this browser.
(function () {
  var doc = document, body = doc.body, here = (location.pathname.match(/\/d\/([\w-]+)/) || [])[1];
  if (!body || !here) return; // a document, not the list of documents
  var on = { signal: whimsy.signal };
  function later(fn, ms) { return setTimeout(function () { if (!whimsy.signal.aborted) fn(); }, ms); }
  function el(tag, cls, text, parent) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function button(cls, text, label, parent) {
    var b = el('button', cls, text, parent);
    b.type = 'button';
    if (label) { b.title = label; b.setAttribute('aria-label', label); }
    return b;
  }

  // ---- what is kept: the settings, and for each document where its count starts and what was celebrated ----
  var KEY = 'ww_docs_pink_v1';
  function stored() {
    var s = { goal: 500, pinker: true, keep: true, k: 1, docs: {} };
    try {
      var got = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (var n in s) if (typeof got[n] === typeof s[n]) s[n] = got[n];
      if (got.at && typeof got.at.x === 'number' && typeof got.at.y === 'number') s.at = got.at;
    } catch (e) {}
    return s;
  }
  var S = stored(), mine = S.docs[here] || { base: 0, peak: -1 };
  function save() {
    var all = stored(), ids;
    mine.t = Date.now();
    all.goal = S.goal; all.pinker = S.pinker; all.keep = S.keep; all.k = S.k; all.at = S.at;
    all.docs[here] = mine;
    ids = Object.keys(all.docs).sort(function (a, b) { return (all.docs[b].t || 0) - (all.docs[a].t || 0); });
    ids.slice(40).forEach(function (id) { delete all.docs[id]; });
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) {}
  }

  // ---- the word goal ----
  var w = el('div', 'ww-pk', '', body);
  w.setAttribute('role', 'group');
  w.setAttribute('aria-label', 'Word goal');
  var up = el('div', 'ww-pk-up', '', w), panel = el('div', 'ww-pk-panel', '', up), pill = el('div', 'ww-pk-pill', '', w);
  var info = el('div', 'ww-pk-info', '', pill), top = el('div', 'ww-pk-top', '', info);
  var countEl = el('span', 'ww-pk-count', '', top), ofEl = el('span', 'ww-pk-of', '', top);
  var fill = el('div', 'ww-pk-fill', '', el('div', 'ww-pk-hearts', '', info));
  var resetBtn = button('ww-pk-reset', 'Reset', 'Count from zero again', pill);
  var moreBtn = button('ww-pk-more', '', 'Word goal settings', pill);
  var fx = el('div', 'ww-pk-fx', '', pill), grip = el('div', 'ww-pk-grip', '', pill);
  var GOALS = [50, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 30000, 50000];

  // the settings
  var row = el('div', 'ww-pk-row', '', panel);
  el('span', 'ww-pk-label', 'Word goal', row);
  var step = el('div', 'ww-pk-step', '', row), less = button('', '-', 'A smaller goal', step), goalEl = el('b', '', '', step), more = button('', '+', 'A bigger goal', step);
  row = el('div', 'ww-pk-row', '', panel);
  el('span', 'ww-pk-label', 'Pinker as you write', row);
  var pinkerBtn = button('ww-pk-switch', '', 'Pinker as you write', row);
  pinkerBtn.setAttribute('role', 'switch');
  el('p', 'ww-pk-note', 'The page starts pale and turns pinker with every word. At your goal it is all pink.', panel);
  row = el('div', 'ww-pk-row', '', panel);
  el('span', 'ww-pk-label', 'Keep Docs counting', row);
  var keepBtn = button('ww-pk-switch', '', 'Keep Docs counting', row);
  keepBtn.setAttribute('role', 'switch');
  el('p', 'ww-pk-note', 'Google Docs stops counting when a page is reloaded. Switch this on and the goal turns its word count on again each time, by itself.', panel);

  var total = null, count = 0, noteTimer = 0, quietUntil = 0, shown = -1;
  function nice(n) { return n.toLocaleString(); }
  function settings() {
    goalEl.textContent = nice(S.goal);
    pinkerBtn.setAttribute('aria-checked', String(S.pinker));
    keepBtn.setAttribute('aria-checked', String(S.keep));
  }
  // how pink the room is: all pink with the switch off; with it on, from pale to all pink at the goal, in twenty steps
  function pink() {
    var p = !S.pinker || total === null ? 1 : Math.max(0, Math.min(1, count / S.goal)), pk = Math.round((0.15 + 0.85 * p) * 20) / 20;
    if (pk !== shown) { shown = pk; body.style.setProperty('--pk', String(pk), 'important'); }
  }
  function render() {
    var done = total !== null && count >= S.goal;
    countEl.textContent = total === null ? '\u2013' : (count < 0 ? '\u2212' : '') + nice(Math.abs(count));
    if (!noteTimer) ofEl.textContent = total === null ? 'word count is off' : done ? (S.pinker ? 'All pink!' : 'Goal reached') : '/ ' + nice(S.goal) + ' words';
    w.title = total === null ? 'Google Docs counts words only while "Display word count while typing" is on (Tools, Word count). "Turn on" ticks it for you.' : '';
    resetBtn.textContent = total === null ? 'Turn on' : 'Reset';
    resetBtn.title = total === null ? 'Ticks "Display word count while typing" in Docs for you, this once' : 'Count from zero again';
    resetBtn.setAttribute('aria-label', resetBtn.title);
    fill.style.setProperty('width', (total === null ? 0 : Math.max(0, Math.min(100, (100 * count) / S.goal))) + '%', 'important');
    w.classList.toggle('is-done', done);
    // (near the top of the window the settings go below the count)
    w.classList.toggle('is-low', w.getBoundingClientRect().top < 320 * S.k);
    pink();
  }
  function say(text) {
    clearTimeout(noteTimer);
    ofEl.textContent = text;
    noteTimer = later(function () { noteTimer = 0; render(); }, 3200);
  }

  // hearts: a few round the count, or a sky full of them
  function hearts(n) {
    var i, s, a, far;
    for (i = 0; i < n; i++) {
      s = el('i', '', '', fx);
      a = Math.random() * 6.283;
      far = 48 + Math.random() * 60;
      s.style.cssText = '--dx:' + Math.round(Math.cos(a) * far * 1.5) + 'px;--dy:' + Math.round(Math.sin(a) * far - 20) + 'px;--d:' + (Math.random() * 0.4).toFixed(2) + 's';
    }
    w.classList.add('is-cheer');
    later(function () { fx.textContent = ''; w.classList.remove('is-cheer'); }, 2400);
  }
  function sky() {
    var layer = el('div', 'ww-pk-sky', '', body), i;
    for (i = 0; i < 28; i++) el('i', '', '', layer).style.cssText = '--x:' + Math.round(Math.random() * 96) + '%;--w:' + Math.round(16 + Math.random() * 22) + 'px;--d:' + (Math.random() * 1.8).toFixed(2) + 's;--t:' + (3.6 + Math.random() * 1.8).toFixed(2) + 's;--sway:' + Math.round(Math.random() * 90 - 45) + 'px';
    later(function () { layer.remove(); }, 7600);
  }

  // ---- Google Docs' own word count ----
  var counter = null, watch = new MutationObserver(sync);
  function reading() {
    var text, found, n;
    if (!counter || counter.getAttribute('aria-hidden') === 'true') return null;
    text = (doc.getElementById('kix-documentmetrics-widget-content') || counter).textContent || '';
    // (the last number: with words selected Docs writes "3 of 250 words")
    found = text.match(/\d[\d.,'\u00a0\u202f ]*/g);
    n = found ? parseInt(found[found.length - 1].replace(/\D/g, ''), 10) : NaN;
    return isNaN(n) ? null : n;
  }
  function quarter() { return count >= S.goal ? 4 : Math.max(0, Math.floor((4 * count) / S.goal)); }
  // While text is selected, Docs' count shows the selection's words ("22 words"), not the document's: the count
  // read before is kept until the selection is dropped. Docs' own signs of a selection: the frame that takes the
  // typing holds it, and the little bar beside selected text is showing.
  function selecting() {
    var frame = doc.querySelector('iframe.docs-texteventtarget-iframe'), bar = doc.querySelector('.inlineFabBubbleContainer'), inner;
    try { inner = frame.contentDocument; if (inner && ((inner.body.textContent || '').length || String(inner.getSelection()).length)) return true; } catch (e) {}
    return !!bar && bar.getBoundingClientRect().width > 0;
  }
  var dropTimer = 0;
  function sync() {
    var n = reading();
    if (n === total) return;
    // (fewer words than before may be a selection being counted: looked at again in a moment, and taken only when
    // nothing is selected then. Words deleted are taken a third of a second late, which nobody sees)
    if (n !== null && total !== null && n < total) {
      clearTimeout(dropTimer);
      dropTimer = later(function () { dropTimer = 0; if (!selecting()) take(reading()); }, 350);
      return;
    }
    if (n !== null && total !== null && selecting()) return;
    take(n);
  }
  function take(n) {
    var q;
    if (n === total) return;
    if (total === null) quietUntil = Date.now() + 2500; // the first readings set where things stand: nothing is celebrated
    total = n;
    if (n === null) return render();
    counted = true;
    // (after Reset, words deleted from before it take the count below zero: shown as it is. The owner, 2026-12-29)
    count = n - mine.base;
    q = quarter();
    if (q > mine.peak) {
      var quiet = Date.now() < quietUntil || mine.peak < 0;
      mine.peak = q;
      save();
      if (!quiet) {
        hearts(q === 4 ? 14 : 8);
        if (q === 4) sky();
        say(q === 4 ? (S.pinker ? 'All pink!' : 'Goal reached') : (S.pinker ? ['', 'A little pinker', 'Halfway pink', 'Nearly all pink'] : ['', 'A quarter in', 'Halfway', 'Nearly there'])[q]);
      }
    }
    render();
  }
  function refocus() {
    var frame = doc.querySelector('iframe.docs-texteventtarget-iframe');
    try { frame.focus(); frame.contentWindow.focus(); } catch (e) {}
  }
  // (a press as from the pointer, at the thing's own place: Docs ignores a release where its menu was opened)
  function press(e) {
    var r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    ['mousedown', 'mouseup', 'click'].forEach(function (t) { e.dispatchEvent(new MouseEvent(t, at)); });
  }
  function until(find, then, tries) {
    var x = find();
    if (x || tries <= 0) then(x); else later(function () { until(find, then, tries - 1); }, 100);
  }
  // Docs counts only while "Display word count while typing" is ticked (Tools, Word count), and forgets it on reload.
  // The goal then shows "Turn on": that press makes the theme tick the box, once, in plain sight, by Docs' own menu.
  // By itself it does so only if the person switched on "Keep Docs counting" in the settings, only in the first 15
  // seconds after a document opens, never once Docs has counted, and not if that switch is turned off meanwhile.
  var asks = 0, nextAsk = Date.now() + 1200, counted = false, opened = Date.now();
  function switchOn(auto) {
    var tools = doc.getElementById('docs-tools-menu');
    if (!tools || reading() !== null) return;
    asks++;
    nextAsk = Date.now() + 7000;
    var go = function () { return !auto || S.keep; };
    var end = function () { tools.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: body })); refocus(); tick(); };
    press(tools);
    until(function () {
      // (the Word count command: in the Tools menu just opened, the one whose shortcut is Ctrl+Shift+C)
      var menu = [].filter.call(doc.querySelectorAll('.goog-menu'), function (m) { return m.offsetParent; }).pop();
      return tools.classList.contains('goog-control-open') && menu && [].filter.call(menu.querySelectorAll('.goog-menuitem'), function (m) { var a = m.querySelector('.goog-menuitem-accel'); return a && /shift\+c$/i.test(a.textContent.trim()); })[0];
    }, function (item) {
      if (!item || !go()) { if (tools.classList.contains('goog-control-open')) press(tools); return end(); } // (its menu is closed again, if it is still open)
      press(item);
      until(function () { var c = doc.querySelector('.documentMetricsDialogContentContainer'); return c && c.closest('[role="dialog"]'); }, function (dialog) {
        if (!dialog) return end();
        var box = dialog.querySelector('.documentMetricsDialogCheckboxRow input[type="checkbox"]'), ok = dialog.querySelector('[data-mdc-dialog-action="ok"]'), no = dialog.querySelector('[data-mdc-dialog-action="cancel"]');
        if (!box) return end(); // (not the dialog it knows: left for the person)
        if (!go()) { if (no) no.click(); return end(); }
        if (!box.checked) box.click();
        if (ok) ok.click();
        later(end, 250);
        later(refocus, 900);
      }, 25);
    }, 20);
  }
  function tick() {
    var c = doc.querySelector('.kix-documentmetrics-widget');
    if (c !== counter) {
      watch.disconnect();
      counter = c;
      if (c) watch.observe(c, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-hidden', 'style'] });
    }
    sync();
    if (S.keep && !counted && asks < 2 && Date.now() > nextAsk && Date.now() < opened + 15000) switchOn(true);
  }

  // ---- pressing, moving and sizing it ----
  w.addEventListener('mousedown', function (e) { e.preventDefault(); }, on); // the writing keeps the keyboard
  resetBtn.addEventListener('click', function () {
    sync();
    if (total === null) { w.classList.add('is-open'); return switchOn(); } // (the button reads "Turn on" then; the settings open: "Keep Docs counting" is there)
    mine.base = total || 0;
    mine.peak = 0;
    count = 0;
    save();
    render();
    refocus();
  }, on);
  moreBtn.addEventListener('click', function () {
    moreBtn.setAttribute('aria-expanded', String(w.classList.toggle('is-open')));
    render();
  }, on);
  function newGoal(by) {
    var i = 0;
    while (i < GOALS.length - 1 && GOALS[i] < S.goal) i++;
    if (by < 0 && GOALS[i] > S.goal) i++; // (between two steps: one down is the step below)
    S.goal = GOALS[Math.max(0, Math.min(GOALS.length - 1, i + by))];
    mine.peak = quarter(); // a new goal starts from where the count stands
    save();
    settings();
    render();
  }
  less.addEventListener('click', function () { newGoal(-1); }, on);
  more.addEventListener('click', function () { newGoal(1); }, on);
  pinkerBtn.addEventListener('click', function () { S.pinker = !S.pinker; save(); settings(); render(); }, on);
  keepBtn.addEventListener('click', function () { S.keep = !S.keep; save(); settings(); }, on);

  function place(x, y) {
    var r = w.getBoundingClientRect();
    x = Math.max(8, Math.min(x, innerWidth - r.width - 8));
    y = Math.max(8, Math.min(y, innerHeight - r.height - 8));
    w.style.setProperty('left', x + 'px', 'important');
    w.style.setProperty('top', y + 'px', 'important');
    w.style.setProperty('bottom', 'auto', 'important');
    return { x: x, y: y };
  }
  function size(k) {
    S.k = Math.max(0.8, Math.min(1.8, k));
    w.style.setProperty('--ww-k', String(S.k));
  }
  var drag = null;
  w.addEventListener('pointerdown', function (e) {
    if (e.button || e.target.closest('button, .ww-pk-panel')) return;
    var r = w.getBoundingClientRect();
    drag = { grip: e.target === grip, x: e.clientX, y: e.clientY, left: r.left, top: r.top, k: S.k, width: r.width };
    try { w.setPointerCapture(e.pointerId); } catch (err) {}
    w.classList.add('is-dragging');
  }, on);
  w.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (drag.grip) size((drag.k * (drag.width + e.clientX - drag.x)) / drag.width);
    else S.at = place(drag.left + e.clientX - drag.x, drag.top + e.clientY - drag.y);
  }, on);
  function drop() {
    if (!drag) return;
    drag = null;
    w.classList.remove('is-dragging');
    if (S.at) S.at = place(S.at.x, S.at.y); // (made bigger, it may have grown past the window's edge)
    save();
    render();
  }
  w.addEventListener('pointerup', drop, on);
  w.addEventListener('pointercancel', drop, on);
  window.addEventListener('resize', function () { if (S.at) place(S.at.x, S.at.y); }, on);

  // ---- begin ----
  size(S.k);
  if (S.at) place(S.at.x, S.at.y);
  settings();
  render();
  tick();
  var beat = setInterval(tick, 1500);
  whimsy.onStop(function () {
    clearInterval(beat);
    watch.disconnect();
    body.style.removeProperty('--pk');
    w.remove();
    var layer = doc.querySelector('.ww-pk-sky');
    if (layer) layer.remove();
  });
})();
