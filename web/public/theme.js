(function () {
  var KEY = 'ww-theme';
  // (there used to be a third, After Hours: it was dark)
  var put = function (t) { document.documentElement.dataset.theme = t === 'dark' || t === 'afterhours' ? 'dark' : 'light'; };
  try { put(localStorage.getItem(KEY)); } catch (e) { put('light'); }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-pick]');
    if (!b) return;
    put(b.dataset.pick);
    try { localStorage.setItem(KEY, b.dataset.pick); } catch (e2) { /* not remembered */ }
  });
})();
