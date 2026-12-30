//#ww-pages: /document
// Moonlit Writer's Study: fireflies that wake while you type, and a word goal read from Google Docs' own word count.
// Nothing leaves the page: what it keeps is kept in this browser.
(function () {
  var doc = document, body = doc.body, here = (location.pathname.match(/\/d\/([\w-]+)/) || [])[1];
  if (!body || !here) return;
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

  var KEY = 'ww_moonlit_study_v1';
  function stored() {
    var s = { goal: 2000, sparkle: true, finish: 'potion', keep: true, whole: true, k: 1, docs: {} };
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
    all.goal = S.goal; all.sparkle = S.sparkle; all.finish = S.finish; all.keep = S.keep; all.whole = S.whole; all.k = S.k; all.at = S.at;
    all.docs[here] = mine;
    ids = Object.keys(all.docs).sort(function (a, b) { return (all.docs[b].t || 0) - (all.docs[a].t || 0); });
    ids.slice(40).forEach(function (id) { delete all.docs[id]; });
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) {}
  }

  var layer = el('div', 'ww-firefly-layer', '', body);
  layer.setAttribute('aria-hidden', 'true');
  var flies = [[6, 26], [11, 38], [8, 52], [14, 66], [5, 76], [12, 84], [18, 44], [84, 24], [89, 36], [93, 48], [86, 62], [92, 74], [81, 82], [95, 30]].map(function (p, i) {
    var f = el('span', 'ww-firefly' + (i % 3 === 0 ? ' is-green' : '') + (i % 4 === 0 ? ' is-large' : ''), '', layer);
    f.style.left = p[0] + '%';
    f.style.top = p[1] + '%';
    return f;
  });
  function pace(rate) {
    flies.forEach(function (f) {
      (f.getAnimations ? f.getAnimations() : []).forEach(function (a) { try { a.playbackRate = rate; } catch (e) {} });
    });
  }
  var typing = false, idle = 0, slowing = [];
  function wake() {
    if (!typing) {
      typing = true;
      slowing.forEach(clearTimeout);
      slowing = [];
      layer.classList.remove('is-slowing');
      layer.classList.add('is-typing');
      pace(2);
    }
    clearTimeout(idle);
    idle = later(function () {
      typing = false;
      layer.classList.remove('is-typing');
      layer.classList.add('is-slowing');
      pace(1);
      slowing = [later(function () { pace(0.45); }, 2500), later(function () { layer.classList.remove('is-slowing'); }, 6000)];
    }, 1200);
  }
  // (only THAT a key went down in Docs' typing frame is used, never which)
  var heard = null;
  function listen() {
    var frame = doc.querySelector('iframe.docs-texteventtarget-iframe'), d = null;
    try { d = frame && frame.contentDocument; } catch (e) {}
    if (d && d !== heard) { heard = d; d.addEventListener('keydown', wake, { signal: whimsy.signal, passive: true, capture: true }); }
  }

  var w = el('div', 'ww-goal', '', body);
  w.setAttribute('role', 'group');
  w.setAttribute('aria-label', 'Word goal');
  var up = el('div', 'ww-goal-up', '', w), prize = el('div', 'ww-goal-prize', '', up), pill = el('div', 'ww-goal-pill', '', w), down = el('div', 'ww-goal-down', '', w);
  var info = el('div', 'ww-goal-info', '', pill), top = el('div', 'ww-goal-top', '', info);
  var countEl = el('span', 'ww-goal-count', '', top), ofEl = el('span', 'ww-goal-of', '', top);
  var fill = el('div', 'ww-goal-fill', '', el('div', 'ww-goal-track', '', info));
  var wholeEl = el('div', 'ww-goal-whole', '', info);
  var resetBtn = button('ww-goal-reset', '', '', pill);
  var moreBtn = button('ww-goal-more', '', 'Word goal settings', pill);
  var fx = el('div', 'ww-goal-fx', '', pill), grip = el('div', 'ww-goal-grip', '', pill);
  var panel = el('div', 'ww-goal-panel', '', up);

  var ICON = {
    potion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M9.6 3h4.8M10.3 3.4v5.3a6.4 6.4 0 1 0 3.4 0V3.4"/><path d="M6.3 15.2h11.4a5.7 5.7 0 0 1-11.4 0z" fill="#f2c166" stroke="none"/></svg>',
    fireworks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M18.4 5.6l-2.9 2.9M8.5 15.5l-2.9 2.9"/><circle cx="12" cy="12" r="1.7" fill="#f2c166" stroke="none"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#eef0ff"/><circle cx="9" cy="9.5" r="1.7" fill="#b9c1e8"/><circle cx="14.5" cy="14" r="2.3" fill="#b9c1e8"/></svg>'
  };
  var STAR = 'l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z', LIQUID = ' d="M9 47q6.75-5 13.5 0t13.5 0 13.5 0 13.5 0V84H9z"/>';
  var PRIZE = {
    potion: '<svg viewBox="0 0 72 92"><defs><clipPath id="ww-pc"><circle cx="36" cy="54.8" r="25"/></clipPath><radialGradient id="ww-pg" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#fff7d2"/><stop offset=".5" stop-color="#f5c563"/><stop offset="1" stop-color="#c8862a"/></radialGradient></defs><rect x="29" y="3" width="14" height="11" rx="2.5" fill="#a9794a" stroke="#6e4a2a"/><g clip-path="url(#ww-pc)"><g class="ww-potion-level"><path fill="url(#ww-pg)"' + LIQUID + '<path class="ww-potion-murk" fill="#0b0713"' + LIQUID + '</g><circle class="ww-potion-bubble" cx="27" cy="70" r="2.4" fill="#fff6d8"/><circle class="ww-potion-bubble" cx="38" cy="74" r="1.8" fill="#fff6d8" style="--d:.5s"/><circle class="ww-potion-bubble" cx="46" cy="68" r="2.1" fill="#fff6d8" style="--d:.9s"/></g><path d="M30 14v14.5a27 27 0 1 0 12 0V14" fill="rgba(214,204,238,.13)" stroke="#d8cdee" stroke-width="2" stroke-linejoin="round"/><path d="M19 50a18 18 0 0 1 8-10" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 72 92"><defs><clipPath id="ww-mc"><circle cx="36" cy="46" r="26"/></clipPath><radialGradient id="ww-mg" cx=".38" cy=".34" r=".8"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c3cbef"/></radialGradient></defs><circle cx="36" cy="46" r="26" fill="url(#ww-mg)"/><g fill="#aab3de" opacity=".55"><circle cx="27" cy="38" r="4.5"/><circle cx="44" cy="54" r="6"/></g><g clip-path="url(#ww-mc)"><circle class="ww-moon-shade" cx="36" cy="46" r="27" fill="#150f26" fill-opacity=".94"/></g><g fill="#fff3cf"><path class="ww-moon-star" d="M3 8' + STAR + '"/><path class="ww-moon-star" d="M66 16' + STAR + '" style="--d:.7s"/><path class="ww-moon-star" d="M66 72' + STAR + '" style="--d:1.3s"/></g></svg>',
    fireworks: ''
  };
  var MOST = 1000000;
  var FINISHES = [['potion', 'Potion'], ['fireworks', 'Fireworks'], ['moon', 'Full moon']];

  var row = el('div', 'ww-goal-row', '', panel);
  el('span', 'ww-goal-label', 'Word goal', row);
  var step = el('div', 'ww-goal-step', '', row), less = button('', '\u2212', '100 words fewer', step), goalEl = el('input', '', '', step), more = button('', '+', '100 words more', step);
  goalEl.type = 'text';
  goalEl.inputMode = 'numeric';
  goalEl.setAttribute('aria-label', 'Word goal: type a number');
  goalEl.title = 'Type your word goal';
  row = el('div', 'ww-goal-row', '', panel);
  el('span', 'ww-goal-label', 'Sparkles on the way', row);
  var sparkleBtn = button('ww-goal-switch', '', 'Sparkles on the way', row);
  sparkleBtn.setAttribute('role', 'switch');
  el('p', 'ww-goal-note', 'A little glitter at each quarter of your goal.', panel);
  row = el('div', 'ww-goal-row', '', panel);
  el('span', 'ww-goal-label', 'At the goal', row);
  var choices = el('div', 'ww-goal-finishes', '', panel);
  choices.setAttribute('role', 'radiogroup');
  var finishBtns = FINISHES.map(function (f) {
    var b = button('ww-goal-finish', '', '', choices);
    b.setAttribute('role', 'radio');
    b.innerHTML = ICON[f[0]];
    el('span', '', f[1], b);
    b.addEventListener('click', function () { S.finish = f[0]; save(); settings(); play(true); }, on);
    return b;
  });
  el('p', 'ww-goal-note', 'Choose one to see it.', panel);
  row = el('div', 'ww-goal-row', '', panel);
  el('span', 'ww-goal-label', 'Keep Docs counting', row);
  var keepBtn = button('ww-goal-switch', '', 'Keep Docs counting', row);
  keepBtn.setAttribute('role', 'switch');
  el('p', 'ww-goal-note', 'Turns Docs\u2019 word count back on whenever a document opens.', panel);
  row = el('div', 'ww-goal-row', '', panel);
  el('span', 'ww-goal-label', 'Show current word count', row);
  var wholeBtn = button('ww-goal-switch', '', 'Show current word count', row);
  wholeBtn.setAttribute('role', 'switch');
  el('p', 'ww-goal-note', 'A row with all the words in this document.', panel);

  var total = null, count = 0, showing = '', noteTimer = 0, playTimer = 0, playing = false, quietUntil = 0;
  function nice(n) { return n.toLocaleString(); }
  function settings() {
    if (doc.activeElement !== goalEl) goalEl.value = nice(S.goal);
    sparkleBtn.setAttribute('aria-checked', String(S.sparkle));
    wholeBtn.setAttribute('aria-checked', String(S.whole));
    keepBtn.setAttribute('aria-checked', String(S.keep));
    finishBtns.forEach(function (b, i) { b.setAttribute('aria-checked', String(FINISHES[i][0] === S.finish)); });
  }
  function dress() {
    if (showing !== S.finish) { showing = S.finish; w.dataset.finish = showing; prize.innerHTML = PRIZE[showing] ? '<div class="ww-goal-halo"></div>' + PRIZE[showing] : ''; }
  }
  function render() {
    var done = total !== null && count >= S.goal;
    countEl.textContent = total === null ? '\u2013' : (count < 0 ? '\u2212' : '') + nice(Math.abs(count));
    if (!noteTimer) ofEl.textContent = total === null ? 'word count is off' : done ? 'Goal reached' : '/ ' + nice(S.goal) + ' words';
    resetBtn.textContent = total === null ? 'Turn on' : 'Reset';
    resetBtn.title = total === null ? 'Ticks "Display word count while typing" in Docs for you, this once' : 'Count from zero again';
    resetBtn.setAttribute('aria-label', resetBtn.title);
    fill.style.setProperty('width', (total === null ? 0 : Math.max(0, Math.min(100, (100 * count) / S.goal))) + '%', 'important');
    dress();
    w.classList.toggle('has-prize', total !== null && !!PRIZE[S.finish]);
    w.style.setProperty('--p', String(total === null ? 0 : Math.max(0, Math.min(1, count / S.goal))));
    wholeEl.textContent = S.whole && total !== null ? nice(total) + (total === 1 ? ' word' : ' words') + ' in all' : '';
    if (!playing) w.classList.toggle('is-done', done);
    // near the top of the window the settings open below the count; the bottle or moon never does: it stays above,
    // or beside the count when there is no room above (on the left when the count is at the window's right edge)
    var box = w.getBoundingClientRect(), home = box.top < 500 * S.k ? down : up;
    w.classList.toggle('is-low', home === down);
    if (panel.parentNode !== home) home.appendChild(panel);
    w.classList.toggle('is-tight', box.top < 175 * S.k);
    w.classList.toggle('is-edge', box.right + 130 * S.k > window.innerWidth);
  }
  function say(text) {
    clearTimeout(noteTimer);
    ofEl.textContent = text;
    noteTimer = later(function () { noteTimer = 0; render(); }, 3200);
  }

  function glitter(n) {
    var i, s, a, far;
    for (i = 0; i < n; i++) {
      s = el('i', '', '', fx);
      a = Math.random() * 6.283;
      far = 46 + Math.random() * 64;
      s.style.cssText = '--dx:' + Math.round(Math.cos(a) * far * 1.5) + 'px;--dy:' + Math.round(Math.sin(a) * far - 18) + 'px;--d:' + (Math.random() * 0.4).toFixed(2) + 's;--c:' + (i % 3 ? '#f2c166' : '#bfe682');
    }
    w.classList.add('is-cheer');
    later(function () { fx.textContent = ''; w.classList.remove('is-cheer'); }, 2100);
    wake();
  }
  function fireworks(quick) {
    var sky = el('div', 'ww-goal-sky', '', body), colours = ['#f2c166', '#a9c0f0', '#c7e88c', '#e3b5ff', '#ffd9a0'], i, j, b, y;
    for (i = 0; i < (quick ? 5 : 8); i++) {
      b = el('div', 'ww-burst', '', sky);
      y = 14 + Math.random() * 38;
      b.style.cssText = 'left:' + ((i % 2 ? 80 : 4) + Math.random() * 16) + '%;top:' + y + '%;--d:' + (i * (quick ? 0.25 : 0.4)).toFixed(2) + 's;--h:' + Math.round(innerHeight * (1 - y / 100)) + 'px;--c:' + colours[i % 5];
      el('b', '', '', b);
      for (j = 0; j < 22; j++) el('i', '', '', b).style.cssText = '--a:' + (j * 16.4 + Math.random() * 10) + 'deg;--r:-' + Math.round((j % 2 ? 48 : 98) + Math.random() * 50) + 'px';
    }
    later(function () { sky.remove(); }, quick ? 3100 : 5600);
  }
  function play(preview) {
    clearTimeout(playTimer);
    playing = true;
    dress();
    w.classList.remove('is-finishing', 'is-quick');
    void w.offsetWidth;
    // (a finish chosen in the settings is shown in about three seconds; at the goal it plays at its full length)
    if (preview) w.classList.add('is-quick');
    w.classList.add('is-done', 'is-finishing');
    glitter(16);
    if (S.finish === 'fireworks') fireworks(preview); else later(function () { if (playing) glitter(18); }, preview ? 1800 : 3500);
    if (!preview) say('Goal reached');
    playTimer = later(function () { playing = false; w.classList.remove('is-finishing', 'is-quick'); render(); }, preview ? 3000 : 5400);
  }

  // ---- Google Docs' own word count ----
  var counter = null, watch = new MutationObserver(sync);
  function reading() {
    var text, found, n;
    if (!counter || counter.getAttribute('aria-hidden') === 'true') return null;
    text = (doc.getElementById('kix-documentmetrics-widget-content') || counter).textContent || '';
    // (the last number: Docs may write "3 of 250 words")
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
    if (total === null) quietUntil = Date.now() + 2500; // (the first readings: nothing is celebrated)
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
        if (q === 4) play(false);
        else if (S.sparkle) { glitter(15); say(['', 'A quarter in', 'Halfway', 'Nearly there'][q]); }
      }
    }
    render();
  }
  function refocus() {
    var frame = doc.querySelector('iframe.docs-texteventtarget-iframe');
    try { frame.focus(); frame.contentWindow.focus(); } catch (e) {}
  }
  // (a press at the thing's own place: Docs ignores a release where its menu was opened)
  function press(e) {
    var r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    ['mousedown', 'mouseup', 'click'].forEach(function (t) { e.dispatchEvent(new MouseEvent(t, at)); });
  }
  function until(find, then, tries) {
    var x = find();
    if (x || tries <= 0) then(x); else later(function () { until(find, then, tries - 1); }, 100);
  }
  // Docs counts only while "Display word count while typing" is ticked (Tools, Word count); a reload unticks it.
  // "Turn on" ticks it once, in plain sight, by Docs' own menu. By itself only with "Keep Docs counting" switched on
  // by the person, within 15 s of opening, never once Docs has counted.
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
      // (Word count: in the Tools menu just opened, the command with the shortcut Ctrl+Shift+C)
      var menu = [].filter.call(doc.querySelectorAll('.goog-menu'), function (m) { return m.offsetParent; }).pop();
      return tools.classList.contains('goog-control-open') && menu && [].filter.call(menu.querySelectorAll('.goog-menuitem'), function (m) { var a = m.querySelector('.goog-menuitem-accel'); return a && /shift\+c$/i.test(a.textContent.trim()); })[0];
    }, function (item) {
      if (!item || !go()) { if (tools.classList.contains('goog-control-open')) press(tools); return end(); }
      press(item);
      until(function () { var c = doc.querySelector('.documentMetricsDialogContentContainer'); return c && c.closest('[role="dialog"]'); }, function (dialog) {
        if (!dialog) return end();
        var box = dialog.querySelector('.documentMetricsDialogCheckboxRow input[type="checkbox"]'), ok = dialog.querySelector('[data-mdc-dialog-action="ok"]'), no = dialog.querySelector('[data-mdc-dialog-action="cancel"]');
        if (!box) return end();
        if (!go()) { if (no) no.click(); return end(); }
        if (!box.checked) box.click();
        if (ok) ok.click();
        later(end, 250);
        later(refocus, 900);
      }, 25);
    }, 20);
  }
  function over() {
    var r = w.getBoundingClientRect(), p = doc.querySelector('.kix-page-paginated');
    p = p && p.getBoundingClientRect();
    w.classList.toggle('is-over', !!p && r.right > p.left + 8 && r.left < p.right - 8);
  }
  function tick() {
    var c = doc.querySelector('.kix-documentmetrics-widget');
    if (c !== counter) {
      watch.disconnect();
      counter = c;
      if (c) watch.observe(c, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-hidden', 'style'] });
    }
    listen();
    sync();
    over();
    if (S.keep && !counted && asks < 2 && Date.now() > nextAsk && Date.now() < opened + 15000) switchOn(true);
  }

  // ---- moving and sizing it ----
  w.addEventListener('mousedown', function (e) { if (e.target !== goalEl) e.preventDefault(); }, on); // the writing keeps the keyboard (the goal's number takes it while it is typed)
  resetBtn.addEventListener('click', function () {
    sync();
    if (total === null) { w.classList.add('is-open'); return switchOn(); }
    mine.base = total || 0;
    mine.peak = 0;
    count = 0;
    clearTimeout(playTimer);
    playing = false;
    w.classList.remove('is-finishing');
    save();
    render();
    refocus();
  }, on);
  moreBtn.addEventListener('click', function () {
    moreBtn.setAttribute('aria-expanded', String(w.classList.toggle('is-open')));
    render();
  }, on);
  // (by 100 with - and +, to the hundred; or the number typed)
  function setGoal(n) {
    if (!(n >= 1)) return settings();
    S.goal = Math.min(MOST, Math.round(n));
    mine.peak = quarter();
    save();
    settings();
    render();
  }
  less.addEventListener('click', function () { setGoal(Math.max(100, Math.ceil(S.goal / 100) * 100 - 100)); }, on);
  more.addEventListener('click', function () { setGoal(Math.floor(S.goal / 100) * 100 + 100); }, on);
  function typed() { setGoal(parseInt(goalEl.value.replace(/\D/g, ''), 10)); }
  goalEl.addEventListener('focus', function () { goalEl.select(); }, on);
  goalEl.addEventListener('blur', function () { typed(); settings(); }, on);
  goalEl.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') goalEl.value = nice(S.goal); goalEl.blur(); refocus(); }
  }, on);
  wholeBtn.addEventListener('click', function () { S.whole = !S.whole; save(); settings(); render(); }, on);
  sparkleBtn.addEventListener('click', function () { S.sparkle = !S.sparkle; save(); settings(); if (S.sparkle) glitter(15); }, on);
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
    if (e.button || e.target.closest('button, .ww-goal-panel')) return;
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
    over();
    if (S.at) S.at = place(S.at.x, S.at.y);
    save();
    render();
  }
  w.addEventListener('pointerup', drop, on);
  w.addEventListener('pointercancel', drop, on);
  window.addEventListener('resize', function () { if (S.at) place(S.at.x, S.at.y); }, on);

  size(S.k);
  if (S.at) place(S.at.x, S.at.y);
  settings();
  render();
  tick();
  var beat = setInterval(tick, 1500);
  whimsy.onStop(function () {
    clearInterval(beat);
    watch.disconnect();
    layer.remove();
    w.remove();
    var sky = doc.querySelector('.ww-goal-sky');
    if (sky) sky.remove();
  });
})();
