// The part of the website that is online so far: signing in, and coming back from paying. It uses the website's own styles.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
// public by design (Firebase console, Project settings)
const FIREBASE = { apiKey: 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U', authDomain: 'web-whimsy.firebaseapp.com', projectId: 'web-whimsy' };
// the Chrome Web Store's id is added here once there is one
const EXTENSIONS = ['gamiooikjignaoknbfofkccpleblnfik'];

// the extension's own icons
const icons = await readFile(path.join(here, '../src/sidepanel/Icons.tsx'), 'utf8');
const icon = (name, size = 20) => {
  const m = new RegExp(`export const ${name} = [\\s\\S]*?<Base[^>]*>([\\s\\S]*?)</Base>`).exec(icons);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${m[1].replace(/\s+/g, ' ').trim()}</svg>`;
};
const page = (title, body, script = '') => `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="Describe a look, and Web Whimsy redesigns any website for you.">
<link rel="icon" href="/logo.png">
<link rel="stylesheet" href="/site.css">
<link rel="stylesheet" href="/home.css">
<script src="/theme.js"></script>
<script src="/contact.js" defer></script>
<script src="/visit.js" defer></script>
</head>
<body>
<header class="site-header"><div class="container"><a href="/" class="brand"><img src="/logo.png" alt="" width="34" height="34"><span>Web Whimsy</span></a>
<nav class="nav"><a href="/explore">${icon('PageIcon', 19)}<span>Explore</span></a><a href="/account">${icon('GearIcon', 19)}<span>Account</span></a></nav><div class="theme-pick" role="group" aria-label="Theme"><button type="button" data-pick="light" aria-label="Light" title="Light"></button><button type="button" data-pick="dark" aria-label="Dark" title="Dark"></button><button type="button" data-pick="afterhours" aria-label="After Hours" title="After Hours"></button></div></div></header>
${body}
<footer class="site-footer"><div class="container"><span>Web Whimsy</span><nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/copyright">Copyright</a><a data-contact="support" href="mailto:admin@webwhimsy.com">admin@webwhimsy.com</a></nav></div></footer>
${script}
</body>
</html>
`;
const plain = (title, body, script) => page(`${title} · Web Whimsy`, `<main class="container page">${body}</main>`, script);
const google = (await readFile(path.join(here, '../web/src/components/SignInCard.tsx'), 'utf8')).match(/<svg[\s\S]*?<\/svg>/)[0].replaceAll(' />', '/>');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(here, 'public'), out, { recursive: true });
await writeFile(path.join(out, 'site.css'), (await readFile(path.join(here, '../src/shared/tokens.css'), 'utf8')) + (await readFile(path.join(here, '../web/src/app/globals.css'), 'utf8')));
for (const f of ['theme.js', 'visit.js', 'contact.js']) await cp(path.join(here, '../web/public', f), path.join(out, f));
await writeFile(path.join(out, 'index.html'), page('Web Whimsy: make the internet yours', `<main>
<section class="home-hero">
<h1>Make the internet <em>yours</em></h1>
<div><p>Describe a look, and Web Whimsy redesigns any website for you: colors, fonts, pictures and all.</p>
<form class="join" id="join"><input id="join-email" type="email" required autocomplete="email" placeholder="you@example.com" aria-label="Email address"><button class="btn" id="join-send">Join the waitlist</button></form>
<p class="join-note" id="join-note" role="status">We’ll email you when it’s ready.</p></div>
</section>
<section class="stage" aria-label="Try it">
<div class="stage-in" id="stage">
<div class="mock" id="mock" data-look="plain">
<div class="mock-bar"><b>The Daily Page</b><span>Home</span><span>Videos</span><i></i><button class="panel-toggle" id="panel-toggle" type="button" aria-expanded="true" aria-controls="panel" aria-label="Hide Web Whimsy" title="Hide Web Whimsy"><img src="/logo.png" alt=""></button></div>
<h2>Popular right now</h2>
<div class="mock-tiles"><div class="mock-tile"><em></em><strong>Sourdough for beginners</strong><small>Bread Club</small></div><div class="mock-tile"><em></em><strong>Painting tiny landscapes</strong><small>Studio Juniper</small></div><div class="mock-tile"><em></em><strong>A walk by the sea</strong><small>Slow Sundays</small></div><div class="mock-tile"><em></em><strong>Knitting a fox scarf</strong><small>Yarn &amp; Co.</small></div></div>
</div>
<div class="panel" id="panel">
<div class="panel-brand"><img src="/logo.png" alt=""> Web Whimsy ${icon('PencilIcon', 21)}${icon('GearIcon', 22)}<button class="panel-close" id="panel-close" type="button" aria-label="Hide Web Whimsy" title="Hide"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<div class="panel-tabs"><span class="on">${icon('ChatIcon')} Chat</span><span>${icon('PageIcon')}</span><span>${icon('LibraryIcon')}</span><span>${icon('HistoryIcon')}</span></div>
<div class="panel-thread" id="thread" aria-live="polite"><p id="ask">What should <b>this page</b> feel like?</p>
<button class="idea" data-look="dawn">A storybook at sunrise, with mountains and gold trim</button>
<button class="idea" data-look="berry">A strawberry patch with gingham and berry-red accents</button>
<button class="idea" data-look="forest">A cozy mushroom forest with mossy greens</button>
<button class="idea" data-look="cloud">Cotton candy skies, with rainbows and tiny hearts</button>
</div>
<button class="panel-go" id="again" type="button" hidden>Try another look ✦</button>
</div>
</div>
</section>
<section class="how">
<div>${icon('ChatIcon', 26)}<h2>Say what you want</h2><p>Plain words are enough. Or show a picture you love, and say “like this”.</p></div>
<div>${icon('PencilIcon', 26)}<h2>Change anything</h2><p>Ask for tweaks, or click any part of the page and edit it yourself.</p></div>
<div>${icon('LibraryIcon', 26)}<h2>Keep it, or share it</h2><p>Your look is there every time you visit. Share it, or try one someone else made.</p></div>
</section>
</main>`, '<script src="/home.js"></script>'));
await writeFile(path.join(out, 'privacy.html'), plain('Privacy', `<div class="reading"><h1>Privacy</h1>
<p>What Web Whimsy’s website and browser extension know about you, and what happens to it.</p>
<h2>The waitlist</h2><p>If you join, we keep your email address, to invite you and for nothing else. We don’t sell it or share it.</p>
<h2>Visits</h2><p>We count how many people visit and which kind of page they open. We don’t use cookies for this, and don’t keep anything that says who you are.</p>
<h2>Your account</h2><p>If you make an account, we keep your email address, what your account has left to spend, what each request cost, and when you first did things like previewing a theme or subscribing (so we know what’s useful). Google’s Firebase stores this for us, and Stripe handles payments: we never see your card.</p>
<h2>The extension</h2><p>Your designs stay on your own computer. The extension runs on the pages you visit so it can put your designs on them, but it only reads a page’s content when you ask it to work on that page, and we never receive a list of the sites you visit. Your sign-in is kept on your computer too.</p>
<h2>When you use the AI</h2><p>What you ask for, and the page you’re redesigning (its text, its layout and sometimes a screenshot), pass through our server to Anthropic, which makes the design. Descriptions of pictures go to OpenAI, which paints them. We don’t keep your requests or your pages.</p>
<h2>What you share</h2><p>Themes you share, their pictures and your public profile can be seen by anyone, with the name you chose and never your email. Before they’re public, Anthropic’s AI checks them automatically. We keep them until you delete them.</p>
<h2>Keeping children safe</h2><p>Pictures uploaded to share are checked automatically, and may be compared with fingerprints of known child abuse material. If something has to be reported, the law requires us to send it to the National Center for Missing &amp; Exploited Children with what we know about the account and upload (such as the email and internet address), and to keep it locked away for at least a year.</p>
<h2>What we don’t do</h2><p>We don’t sell your information or use it for advertising, and people here don’t read what the extension sends except with your permission, for security, or when the law requires it. Web Whimsy’s use of information received from Google APIs and the browser follows the <a href="https://developer.chrome.com/docs/webstore/program-policies/user-data-faq">Chrome Web Store User Data Policy</a>, including the Limited Use requirements.</p>
<h2>Having it removed</h2><p>Delete your account on your <a href="/account">account page</a>, or write to <a data-contact="support" href="mailto:admin@webwhimsy.com">admin@webwhimsy.com</a> and we’ll delete what we have about you.</p></div>`));
await writeFile(path.join(out, 'admin.html'), plain('Admin', `<div id="status" role="status" hidden></div>
<div class="sign-in-page" id="signed-out"><h1>Admin</h1><div class="sign-in card-surface"><button class="btn secondary block" id="sign-in" type="button">${google} Continue with Google</button></div></div>
<div class="desk" id="desk" hidden>
<section class="card-surface"><h2>Today</h2><div class="desk-now"><div><span>AI spending</span><b id="spent"></b></div><div><span>Sign-ups</span><b id="door"></b></div><div><span>AI</span><b id="ai"></b></div><div><span>Waitlist</span><b id="waiting"></b></div></div>
<button class="btn secondary small" id="toggle-open" type="button"></button> <button class="btn danger small" id="toggle-ai" type="button"></button>
<div class="desk-row"><div><label for="cap">Most to spend on AI in a day, in dollars</label><input id="cap" type="number" min="0" max="1000" step="1"></div><button class="btn small" id="save-cap" type="button">Save</button></div></section>
<section class="card-surface" id="numbers"><div class="desk-head"><h2>Numbers</h2><div class="desk-range" role="group" aria-label="How far back"><button class="btn secondary small" type="button" data-days="7">7 days</button><button class="btn secondary small" type="button" data-days="30">30 days</button><button class="btn secondary small" type="button" data-days="90">90 days</button></div></div>
<div class="desk-tiles" id="tiles"></div></section>
<section class="card-surface"><h2>AI spending by day</h2><div id="chart-spent" data-title="AI spending"></div></section>
<section class="card-surface"><h2>Visitors by day</h2><div id="chart-visitors" data-title="Visitors"></div></section>
<section class="card-surface"><h2>What leads to what</h2><p class="muted">Of the people who did the first thing in this time, how many went on to the second.</p><ul id="shares"></ul></section>
<section class="card-surface"><h2>Spending by account</h2><p class="muted">The 100 who have used the most AI. A credit is one cent.</p><div class="table-wrap"><table class="desk-table" id="spenders"></table></div><h3>By AI model</h3><div class="table-wrap"><table class="desk-table" id="models"></table></div></section>
<section class="card-surface"><h2>Limits people ran into</h2><div class="table-wrap"><table class="desk-table" id="limits"></table></div><h3>Latest</h3><div class="table-wrap"><table class="desk-table" id="hits"></table></div></section>
<section class="card-surface"><h2>The library</h2><p class="muted">Reported themes, requests for a second look, and removing themes.</p><a class="btn small" href="/sign-in?next=/moderation">Open reports</a></section>
<section class="card-surface"><h2>Testers</h2><p class="muted">Who can sign in while sign-ups are closed, one email to a line.</p><textarea id="emails" aria-label="Testers"></textarea><button class="btn small" id="save-emails" type="button">Save testers</button></section>
<section class="card-surface"><h2>Admins</h2><p class="muted">Who can open this dashboard, one email to a line.</p><textarea id="admins" aria-label="Admins"></textarea><button class="btn small" id="save-admins" type="button">Save admins</button></section>
<section class="card-surface"><h2>Email addresses</h2><p class="muted">Where people can write to you. Leave the second and third empty to use the first.</p><form id="contact" class="desk-contact"><div><label for="c-support">Support</label><input id="c-support" type="email" required><p class="hint">Shown on the site, and who our emails come from.</p></div><div><label for="c-safety">Child safety</label><input id="c-safety" type="email"><p class="hint">Gets alerts, and is who NCMEC contacts.</p></div><div><label for="c-copyright">Copyright (DMCA)</label><input id="c-copyright" type="email"><p class="hint">Shown on the copyright page.</p></div><div><label for="c-waitlist">Waitlist</label><input id="c-waitlist" type="email"><p class="hint">Who invitations come from.</p></div><div class="wide"><label for="c-address">Mailing address</label><textarea id="c-address" maxlength="300"></textarea><p class="hint">At the bottom of invitations: US law asks for one.</p></div><div class="wide"><label for="c-agent">Copyright agent</label><textarea id="c-agent" maxlength="500" placeholder="Name, mailing address and phone number"></textarea><p class="hint">Shown publicly on the copyright page. Leave it empty until you’ve registered one.</p></div><button class="btn small">Save addresses</button></form></section>
<section class="card-surface"><h2>Accounts</h2><form class="desk-row" id="find"><div><label for="find-email">Find by email</label><input id="find-email" type="email" placeholder="Empty for the newest"></div><button class="btn small">Find</button></form><ul id="people"></ul></section>
<section class="card-surface"><h2>Waitlist</h2><p class="muted" id="waitlist-count"></p><form class="desk-row" id="invite"><div><label for="invite-count">Invite the next</label><input id="invite-count" type="number" min="1" max="500" value="10"></div><button class="btn small">Invite them</button></form><p class="hint">They can sign in right away, and get an email from your waitlist address. They can’t share themes until sharing is open.</p><details><summary>The newest 100</summary><pre id="waitlist"></pre></details></section>
<section class="card-surface"><h2>What admins did</h2><ul id="log" class="small"></ul></section>
</div>`, '<script src="/admin.js"></script>').replace('<script src="/visit.js" defer></script>\n', '<meta name="robots" content="noindex">\n'));
await writeFile(path.join(out, '404.html'), plain('Not found', '<div class="sign-in-page"><h1>Nothing here</h1><p class="muted">That page does not exist.</p></div>'));
await writeFile(path.join(out, 'connect.html'), plain('Sign in', `<div class="sign-in-page">
<h1 id="title">One moment</h1>
<p class="muted" id="text" role="status"></p>
<div class="sign-in card-surface" id="card" hidden>
<div class="alert error" id="problem" role="alert" hidden></div>
<div id="others" class="sign-in-others">
<button class="btn secondary block" type="button" id="google">${google} Continue with Google</button>
<div class="sign-in-or"><span>or</span></div>
</div>
<form id="form">
<label for="email">Email address</label>
<input id="email" type="email" required autocomplete="email" inputmode="email" placeholder="you@example.com">
<button class="btn block" type="submit" id="send">Email me a link</button>
</form>
<p class="hint" id="hint">New here? This makes your account. No password needed.</p>
</div>
</div>`, '<script src="/connect.js"></script>'));
await build({ entryPoints: ['connect', 'admin', 'home'].map((n) => path.join(here, `src/${n}.ts`)), outdir: out, bundle: true, minify: true, format: 'iife', target: 'es2022', nodePaths: [path.join(here, '../web/node_modules')], define: { __FIREBASE__: JSON.stringify(FIREBASE), __EXTENSIONS__: JSON.stringify(EXTENSIONS) }, logLevel: 'warning' });
console.log('site built');
