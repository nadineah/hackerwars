'use client';
import { useRef } from 'react';
import { PROTOCOL } from '../../../theme-core/src';
import { sendToExtension } from '@/lib/extension-client';

/**
 * A sign-out button that first tells the extension in this browser, which signs out too when it is signed in as the
 * same person (`uid`). If there is no extension, or it does not answer quickly, the website signs out all the same.
 */
export default function SignOutButton({ action, label, uid, extensionIds }: { action: () => Promise<void>; label: string; uid: string; extensionIds: string[] }) {
  const told = useRef(false);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (told.current) return;
        e.preventDefault();
        const form = e.currentTarget;
        void Promise.all(extensionIds.map((id) => sendToExtension(id, { type: 'whimsyweb:sign-out', protocol: PROTOCOL, uid }, 1500))).finally(() => {
          told.current = true;
          form.requestSubmit();
        });
      }}
    >
      <button className="btn secondary small">{label}</button>
    </form>
  );
}
