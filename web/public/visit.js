// Counts that a page was opened: no cookies, and nothing about who (people who ask not to be counted are not).
(function () {
  if (navigator.webdriver || navigator.globalPrivacyControl || !navigator.sendBeacon) return;
  var last = '';
  function count() {
    if (location.pathname === last) return;
    last = location.pathname;
    navigator.sendBeacon('/api/visit' + (/^\/themes\/[^/]+$/.test(last) ? '?at=theme' : ''));
  }
  count();
  // the library goes from page to page without loading them
  var push = history.pushState;
  history.pushState = function () {
    var r = push.apply(this, arguments);
    count();
    return r;
  };
  addEventListener('popstate', count);
})();
