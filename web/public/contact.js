// The addresses to write to, as they are set now (the page itself has the usual ones).
(function () {
  var links = document.querySelectorAll('a[data-contact]');
  if (!links.length) return;
  fetch('/api/contact').then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
    if (!c) return;
    links.forEach(function (a) {
      var email = c[a.dataset.contact];
      if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(email)) return;
      a.href = 'mailto:' + email;
      a.textContent = email;
    });
  }).catch(function () { /* the usual ones stay */ });
})();
