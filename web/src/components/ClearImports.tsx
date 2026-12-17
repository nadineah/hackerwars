'use client';

import { useEffect } from 'react';

/**
 * On the page a saved import lands on: the copy of that import kept in this tab for a reload of the share page
 * (ThemeForm) is no longer needed. Only that one: other imports in the tab are left alone.
 */
export default function ClearImports({ draft }: { draft: string }) {
  useEffect(() => {
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith('ww-import:') && k.endsWith(`:${draft}`)) sessionStorage.removeItem(k);
    } catch {
      /* nothing kept */
    }
  }, [draft]);
  return null;
}
