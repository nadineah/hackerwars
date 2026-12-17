'use client';

import { useEffect } from 'react';

/**
 * Puts the person's light or dark choice (public/theme.js, localStorage "ww-theme") back on the page once React has drawn
 * it: a page React draws again in the browser (one that turns out not to exist, an error page) gets the server's default.
 */
export default function ThemeSync() {
  useEffect(() => {
    try {
      const t = localStorage.getItem('ww-theme');
      if (t) document.documentElement.dataset.theme = t === 'dark' || t === 'afterhours' ? 'dark' : 'light';
    } catch {
      /* the default stays */
    }
  });
  return null;
}
