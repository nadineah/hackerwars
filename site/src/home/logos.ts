/**
 * Marks for the websites on the cards (drawn here, simplified: they only say which website a card shows), shown on the
 * frosted glass over each card until it is pointed at. They are glass too: one frosted white shape with no colour of its own,
 * with the details cut out of it so the blur shows through. A card whose picture isn't really that website gets none.
 */
const glass = (id: string, layers: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><defs>` +
  `<linearGradient id="lg-${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".97"/><stop offset="1" stop-color="#fff" stop-opacity=".6"/></linearGradient>` +
  `<mask id="lm-${id}">${layers}</mask></defs>` +
  `<rect width="24" height="24" fill="url(#lg-${id})" mask="url(#lm-${id})"/></svg>`;
/** What is kept (white) and what is cut out (black), in the order they are laid. */
const keep = (shape: string) => shape.replace('/>', ' fill="#fff"/>');
const cut = (shape: string) => shape.replace('/>', ' fill="#000"/>');

export const LOGOS: Record<string, string> = {
  YouTube: glass('youtube', keep('<rect x="1" y="5" width="22" height="14" rx="4.5"/>') + cut('<path d="M10 9.2v5.6l4.8-2.8z"/>')),
  Twitch: glass('twitch', keep('<path d="M4.5 2 2.5 6v13.5H7V22h2.6l2.5-2.5h3.6L21.5 14V2z"/>') + cut('<path d="M19.5 13.2 16.6 16h-4.2l-2.5 2.5V16H6.4V4h13.1z"/>') + keep('<path d="M11.2 7.2h1.9v5.2h-1.9zM15.6 7.2h1.9v5.2h-1.9z"/>')),
  Spotify: glass('spotify', keep('<circle cx="12" cy="12" r="11"/>') + '<g fill="none" stroke="#000" stroke-linecap="round"><path d="M6.3 9.1c3.9-1.2 8.2-.8 11.5 1.1" stroke-width="2"/><path d="M7 12.6c3.2-.9 6.6-.6 9.4 1" stroke-width="1.7"/><path d="M7.7 15.9c2.6-.6 5.1-.4 7.3.8" stroke-width="1.4"/></g>'),
  Roblox: glass('roblox', keep('<path d="M6.2 1.6 22.4 6.2 17.8 22.4 1.6 17.8z"/>') + cut('<path d="M10.6 9.1 14.9 10.3 13.7 14.6 9.4 13.4z"/>')),
  Pinterest: glass('pinterest', keep('<circle cx="12" cy="12" r="11"/>') + cut('<text x="12.4" y="17.6" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="16">P</text>')),
  Wikipedia: glass('wikipedia', keep('<circle cx="12" cy="12" r="11"/>') + cut('<text x="12" y="16.6" text-anchor="middle" font-family="\'Linux Libertine\', Georgia, \'Times New Roman\', serif" font-size="13">W</text>')),
  'Google Calendar': glass('calendar', keep('<rect x="2" y="2" width="20" height="20" rx="4"/>') + cut('<rect x="2" y="6.6" width="20" height="1.3"/>') + cut('<text x="12" y="18.6" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="9.5">31</text>')),
};
