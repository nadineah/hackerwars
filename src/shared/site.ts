declare const __WW_SITE_URL__: string;

/** The community website this build talks to. Set at build time with WHIMSYWEB_SITE_URL (see build.mjs). */
declare const __WW_ACCOUNT__: { api: string; auth: string; key: string };

/** Our server, and Firebase's sign-in (set at build time, see build.mjs; the key is public by design). No api: accounts are off. */
export const ACCOUNT: { api: string; auth: string; key: string } = typeof __WW_ACCOUNT__ === 'object' ? __WW_ACCOUNT__ : { api: '', auth: '', key: '' };

/** A build without accounts (for development): people put in API keys of their own. */
export const OWN_KEYS: boolean = !ACCOUNT.api;

export const SITE_URL: string = typeof __WW_SITE_URL__ === 'string' ? __WW_SITE_URL__ : 'http://localhost:3000';
