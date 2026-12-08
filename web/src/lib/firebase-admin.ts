import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

/** Firebase holds the accounts: the website, the extension and the AI server all know a person by the same id. */
export const PROJECT = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-whimsyweb';

export const adminApp = (): App => getApps()[0] ?? initializeApp({ projectId: PROJECT });

export function adminAuth(): Auth {
  // the emulator accepts sign-ins anyone can make up: never outside development
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.NODE_ENV === 'production') throw new Error('The Firebase emulator must not be used in production.');
  return getAuth(adminApp());
}
