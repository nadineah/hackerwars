// Google Docs, signed in: the account's own picture, name and address are hidden in every picture (screenshots are
// public). The document itself is the test document, with made-up words in it.
(() => {
  const css = '#gb a[aria-label*="Google Account"],#gb [aria-label*="Google Account"] img,.gb_A img,.gb_d img,[data-ogsr-up],.docs-presence-plus-collab-widget-container,.docs-presence-plus-widget,.docs-titlebar-badges{visibility:hidden!important}';
  const s = document.createElement('style');
  s.id = 'ww-anon';
  s.textContent = css;
  (document.head || document.documentElement).appendChild(s);
})();
