// What we know about each website: how its colours are organised (for recolor.mjs).
export const SITES = {
  youtube: {
    hostname: 'www.youtube.com',
    name: 'YouTube',
    default: 'light',
    darkSel: /\[dark\]|Dark\b/,
    lightSel: /\[light\]/,
    brand: [5, 45],
    brandL: 0.63,
    brandC: 0.25,
    link: [235, 280],
    skip: /Labs|Premium|Faq|ytLp|ViewModelHost|GiftItem|live-chat-color/,
  },
  twitch: {
    hostname: 'www.twitch.tv',
    name: 'Twitch',
    // (read while Twitch was in its light mode: what it gives a signed-out visitor whose computer is set to light)
    default: 'light',
    brand: [280, 310],
    brandL: 0.55,
    brandC: 0.22,
    // its colours are named by use, and the names point somewhere else in its light mode
    named: /^--color-(background|text|border|fill|accent|error|dropshadow)/,
    // (a part of the page that sets all its colours again, under a made-up class name)
    scope: [[/^\.[A-Za-z]{5,8}\.[A-Za-z]{5,8}$/, '[class*="ScLayoutCssVars"]']],
    skip: /emote-picker|countdownPill/,
  },
  spotify: {
    hostname: 'open.spotify.com',
    name: 'Spotify',
    default: 'dark',
    brand: [140, 160],
    brandL: 0.75,
    brandC: 0.2,
  },
  roblox: {
    hostname: 'www.roblox.com',
    name: 'Roblox',
    default: 'light',
    brand: [250, 275],
    brandL: 0.55,
    brandC: 0.2,
  },
  pinterest: { hostname: 'www.pinterest.com', name: 'Pinterest', default: 'light', names: /^--(sema|base)-color/, brand: [15, 35], brandL: 0.58, brandC: 0.22 },
  discord: { hostname: 'discord.com', name: 'Discord', default: 'dark', brand: [265, 285], brandL: 0.58, brandC: 0.2 },
  // (coloured through its own design tokens, set by the theme: no colour variables read from it)
  wikipedia: { hostname: 'en.wikipedia.org', name: 'Wikipedia', default: 'light' },
  calendar: { hostname: 'calendar.google.com', name: 'Google Calendar', default: 'light', brand: [250, 270], brandL: 0.55, brandC: 0.18 },
  // (coloured through Google's own design tokens, set by the theme; Docs on the web has no dark mode of its own)
  docs: { hostname: 'docs.google.com', name: 'Google Docs', default: 'light' },
};
