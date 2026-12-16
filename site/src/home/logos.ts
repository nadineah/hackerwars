/**
 * Small marks for the websites on the cards (drawn here, simplified: they only say which website a card shows), shown on
 * the glass over each card until it is pointed at. A card whose picture isn't really that website gets none.
 */
const svg = (body: string) => `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">${body}</svg>`;

export const LOGOS: Record<string, string> = {
  YouTube: svg('<rect x="1" y="5" width="22" height="14" rx="4.5" fill="#ff0033"/><path d="M10 9.2v5.6l4.8-2.8z" fill="#fff"/>'),
  Twitch: svg('<path d="M4.5 2 2.5 6v13.5H7V22h2.6l2.5-2.5h3.6L21.5 14V2z" fill="#9146ff"/><path d="M19.5 13.2 16.6 16h-4.2l-2.5 2.5V16H6.4V4h13.1z" fill="#fff"/><path d="M11.2 7.2h1.9v5.2h-1.9zM15.6 7.2h1.9v5.2h-1.9z" fill="#9146ff"/>'),
  Spotify: svg('<circle cx="12" cy="12" r="11" fill="#1ed760"/><g fill="none" stroke="#000" stroke-linecap="round"><path d="M6.3 9.1c3.9-1.2 8.2-.8 11.5 1.1" stroke-width="2"/><path d="M7 12.6c3.2-.9 6.6-.6 9.4 1" stroke-width="1.7"/><path d="M7.7 15.9c2.6-.6 5.1-.4 7.3.8" stroke-width="1.4"/></g>'),
  Roblox: svg('<path d="M6.2 1.6 22.4 6.2 17.8 22.4 1.6 17.8z" fill="#1b1b1f"/><path d="M10.6 9.1 14.9 10.3 13.7 14.6 9.4 13.4z" fill="#fff"/>'),
  Pinterest: svg('<circle cx="12" cy="12" r="11" fill="#e60023"/><text x="12.4" y="17.6" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="16" fill="#fff">P</text>'),
  'Google Calendar': svg('<rect x="2" y="2" width="20" height="20" rx="4" fill="#fff" stroke="#dadce0"/><path d="M2 6a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v1.5H2z" fill="#4285f4"/><text x="12" y="18.4" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="9.5" fill="#1a73e8">31</text>'),
};
