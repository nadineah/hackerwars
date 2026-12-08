import { normalizeHostname } from './scope';

/** A theme may be for any public website. These are only names people know some of them by. */
const NAMES: Record<string, string> = {
  'en.wikipedia.org': 'Wikipedia',
  'news.ycombinator.com': 'Hacker News',
  'github.com': 'GitHub',
  'www.reddit.com': 'Reddit',
  'www.youtube.com': 'YouTube',
  'www.pinterest.com': 'Pinterest',
  'www.twitch.tv': 'Twitch',
  'www.instagram.com': 'Instagram',
  'www.tumblr.com': 'Tumblr',
  'www.amazon.com': 'Amazon',
  'www.etsy.com': 'Etsy',
  'www.netflix.com': 'Netflix',
  'open.spotify.com': 'Spotify',
  'discord.com': 'Discord',
  'x.com': 'X',
  'mail.google.com': 'Gmail',
  'www.google.com': 'Google',
};
export const siteName = (hostname: string): string => NAMES[hostname] ?? hostname.replace(/^www\./, '');

/** Names that only mean something inside one company or home: nobody else could use the theme, and they give things away. */
const PRIVATE = /(^|\.)(local|localhost|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/;
/** Websites that are nothing but signing in or paying (as such pages of other websites, they are left alone: scope.ts). */
const SENSITIVE = /^(login|logon|signin|sign-in|accounts|auth|oauth|sso|checkout|payments?)\.[^.]+\./;

/** The website a theme is for, tidied, or why it cannot be one. */
export function themeTarget(input: unknown): { hostname: string } | { problem: string } {
  const hostname = normalizeHostname(input);
  if (!hostname || PRIVATE.test(hostname)) return { problem: 'Enter the address of a public website, like www.example.com.' };
  if (SENSITIVE.test(hostname)) return { problem: 'Themes are not for sign-in or payment pages.' };
  return { hostname };
}
