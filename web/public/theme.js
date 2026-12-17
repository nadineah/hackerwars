(function () {
  var KEY = 'ww-theme';
  var root = document.documentElement;
  // (there used to be a third, After Hours: it was dark)
  var want = function (t) { return t === 'dark' || t === 'afterhours' ? 'dark' : 'light'; };
  var chosen = null; // (the choice in this page, also when it cannot be stored)
  var saved = function () { if (chosen) return chosen; try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var put = function (t) { root.dataset.theme = want(t); };
  put(saved());
  // a page drawn again in the browser (one that turns out not to exist, an error page) resets the attribute to the
  // server's default: the person's own choice is put back
  try {
    new MutationObserver(function () { var w = want(saved()); if (root.dataset.theme !== w) root.dataset.theme = w; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { /* an old browser: the next page is right again */ }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-pick]');
    if (!b) return;
    chosen = b.dataset.pick;
    try { localStorage.setItem(KEY, b.dataset.pick); } catch (e2) { /* not remembered */ }
    put(b.dataset.pick);
  });
})();
