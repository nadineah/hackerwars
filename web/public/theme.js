(function () {
  var KEY = 'ww-theme';
  var put = function (t) { document.documentElement.dataset.theme = t === 'dark' || t === 'afterhours' ? t : 'light'; };
  try { put(localStorage.getItem(KEY)); } catch (e) { put('light'); }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-pick]');
    if (!b) return;
    put(b.dataset.pick);
    try { localStorage.setItem(KEY, b.dataset.pick); } catch (e2) { /* not remembered */ }
  });
})();
