// The pages and states each website's themes are walked through (tour.mjs), signed out.
const click = (selector, wait = 1500) => `(async () => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return 'not found: ' + ${JSON.stringify(selector)}; e.click(); await new Promise((r) => setTimeout(r, ${wait})); return true; })()`;
const focus = (selector) => `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return 'not found: ' + ${JSON.stringify(selector)}; e.focus(); e.click(); return true; })()`;

export const TOURS = {
  youtube: [
    { name: 'results', url: 'https://www.youtube.com/results?search_query=bamboo+forest+walk' },
    { name: 'watch', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
    { name: 'watch-down', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', scroll: 700 },
    { name: 'channel', url: 'https://www.youtube.com/@NASA' },
    { name: 'playlists', url: 'https://www.youtube.com/@NASA/playlists' },
    { name: 'shorts', url: 'https://www.youtube.com/shorts/' , wait: 8000 },
    { name: 'guide', url: 'https://www.youtube.com/hashtag/nature', js: click('#guide-button button, #guide-button') },
    { name: 'menu', url: 'https://www.youtube.com/hashtag/nature', js: click('ytd-topbar-menu-button-renderer button') },
    { name: 'suggest', url: 'https://www.youtube.com/hashtag/nature', js: focus('input.ytSearchboxComponentInput, input#search'), type: 'pan' },
    { name: 'filters', url: 'https://www.youtube.com/results?search_query=tea+ceremony', js: click('ytd-search-header-renderer button, #filter-button button') },
    { name: 'explore', url: 'https://www.youtube.com/feed/trending' },
    { name: 'home', url: 'https://www.youtube.com/' },
  ],
  twitch: [
    { name: 'home', url: 'https://www.twitch.tv/', wait: 8000 },
    { name: 'browse', url: 'https://www.twitch.tv/directory' },
    { name: 'channel', url: 'https://www.twitch.tv/bobross', wait: 9000 },
    { name: 'videos', url: 'https://www.twitch.tv/bobross/videos' },
    { name: 'about', url: 'https://www.twitch.tv/bobross/about' },
    { name: 'search', url: 'https://www.twitch.tv/search?term=painting' },
    { name: 'menu', url: 'https://www.twitch.tv/directory', js: click('[data-a-target="user-menu-toggle"]') },
    { name: 'category-down', url: 'https://www.twitch.tv/directory/category/art', scroll: 900 },
  ],
  spotify: [
    { name: 'search', url: 'https://open.spotify.com/search', wait: 8000 },
    { name: 'results', url: 'https://open.spotify.com/search/lofi', wait: 8000 },
    { name: 'album', url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy', wait: 8000 },
    { name: 'artist', url: 'https://open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4', wait: 8000 },
    { name: 'playlist', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', wait: 8000 },
    { name: 'home-down', url: 'https://open.spotify.com/', wait: 8000, scroll: 1200 },
    { name: 'card-menu', url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy', wait: 8000, js: click('[data-testid="more-button"]') },
    { name: 'login-prompt', url: 'https://open.spotify.com/', wait: 8000, js: click('[data-testid="play-button"]') },
  ],
  roblox: [
    { name: 'game', url: 'https://www.roblox.com/games/920587237/Adopt-Me' },
    { name: 'game-down', url: 'https://www.roblox.com/games/920587237/Adopt-Me', scroll: 900 },
    { name: 'catalog', url: 'https://www.roblox.com/catalog' },
    { name: 'search', url: 'https://www.roblox.com/discover/?Keyword=pet' },
    { name: 'list', url: 'https://www.roblox.com/charts/top-trending' },
    { name: 'suggest', url: 'https://www.roblox.com/charts', js: focus('#navbar-search-input'), type: 'adopt' },
    { name: 'footer', url: 'https://www.roblox.com/charts', scroll: 6000 },
    { name: 'filter', url: 'https://www.roblox.com/charts', js: click('.filter-select') },
  ],
};
