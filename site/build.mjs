// The part of the website that is online so far: signing in, and coming back from paying. It uses the website's own styles.
import { build } from 'esbuild';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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
// the library's own buttons, as plain HTML
const themePick = (await readFile(path.join(here, '../web/src/components/ThemePick.tsx'), 'utf8')).match(/<div[\s\S]*<\/div>/)[0].replaceAll('className=', 'class=').replaceAll('strokeWidth', 'stroke-width').replaceAll('strokeLinecap', 'stroke-linecap').replace(/\s*\n\s*/g, '');
// "yours", in the logo's letters
const yours = '<svg class="yours" viewBox="-24 -24 516 180" aria-hidden="true"><path d="M0 2V42Q0 78 33 78Q66 78 66 42M66 2V90Q66 132 32 132Q16 132 8 124"/><ellipse cx="147" cy="40" rx="35" ry="38"/><path d="M227 2V44Q227 78 260 78Q293 78 293 44M293 2V78"/><path d="M340 2V78M340 40Q344 4 378 4"/><path class="s" transform="translate(16 0)" d="M449 10Q438 0 422 0Q399 0 399 19Q399 36 424 39Q450 42 450 60Q450 80 423 80Q404 80 395 69"/></svg>';
/** One of our addresses (contact.js puts in whatever it is set to now). */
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
${themePick}</div></header>
${body}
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
<div class="worlds" id="worlds" aria-hidden="true"></div>
<div class="first">
<section class="home-hero">
<div><h1>Make the internet <em><span class="visually-hidden">yours</span>${yours}</em></h1>
<p>A Chrome web extension. Describe a look, and Web Whimsy redesigns any website for you.</p></div>
<div><form class="join" id="join"><input id="join-email" type="email" required autocomplete="email" placeholder="you@example.com" aria-label="Email address"><button class="btn" id="join-send">Join the waitlist</button></form>
<p class="join-note" id="join-note" role="status">We’ll email you when it’s ready.</p></div>
</section>
<section class="stage" aria-label="Interactive demo">
<div class="stage-box">
<div class="perch" id="perch" aria-hidden="true"></div>
<div class="stage-in" id="stage">
<div class="browser"><span class="browser-dots"><i></i><i></i><i></i></span><span class="browser-address">your-favorite-website.com</span><span class="browser-label">Interactive demo</span><button class="p-icon" id="p-over" type="button" aria-label="Start over" title="Start over" hidden><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.900M4 4v5h5"/></svg></button><button class="panel-toggle" id="panel-toggle" type="button" aria-expanded="true" aria-controls="panel" aria-label="Hide Web Whimsy" title="Hide Web Whimsy"><img src="/logo.png" alt=""></button></div>
<div class="mock" id="mock" data-look="plain">
<div class="mock-behind" id="mock-behind" data-edit="Page background"></div>
<div class="mock-bar" data-edit="Menu bar"><span class="mock-home" data-edit="Logo"></span><i class="ghost"></i><i class="ghost"></i><i class="ghost"></i><span class="mock-search" data-edit="Search bar"></span><span class="mock-face" data-edit="Profile picture"></span></div>
<div class="mock-decor back" id="mock-decor-back" aria-hidden="true"></div>
<div class="cards" id="cards"></div>
<div class="mock-decor" id="mock-decor" aria-hidden="true"></div>
</div>
<div class="panel" id="panel">
<div class="panel-brand"><img src="/logo.png" alt=""><span>Web Whimsy</span><button class="p-icon" id="p-edit" type="button" aria-pressed="false" aria-label="Edit the page yourself" title="Edit the page yourself">${icon('PencilIcon', 21)}</button><button class="p-icon" id="panel-close" type="button" aria-label="Hide Web Whimsy" title="Hide"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<div class="p-power"><span id="p-state" role="status"></span><button class="p-switch" id="p-switch" type="button" role="switch" aria-checked="false" aria-label="Web Whimsy on this page"><i></i></button></div>
<div class="panel-tabs" role="tablist"><button type="button" role="tab" data-tab="chat">${icon('ChatIcon', 19)}<span>Chat</span></button><button type="button" role="tab" data-tab="page" aria-label="This page">${icon('PageIcon', 19)}<span>Page</span></button><button type="button" role="tab" data-tab="library" aria-label="Library">${icon('LibraryIcon', 19)}<span>Library</span></button><button type="button" role="tab" data-tab="history" aria-label="History">${icon('HistoryIcon', 19)}<span>History</span></button></div>
<div class="p-body" id="p-body"></div>
<div class="p-foot" id="p-foot"></div>
</div>
<div class="looks" id="looks" role="group" aria-label="Pick a look"></div>
</div>
<div class="sparks" id="sparks" aria-hidden="true"></div>
</div>
</section>
</div>
<section class="features" aria-label="What it does">
<article class="feature"><div class="demo dream" aria-hidden="true"><div class="dream-ask"><span class="dream-words" id="dream-words"></span></div><div class="dream-site" id="dream-site"></div></div><span class="feature-icon">${icon('ChatIcon', 24)}</span><h2>Dream it up.</h2><p>Turn a few words or a favorite picture into an entirely new look for your favorite website.</p></article>
<article class="feature"><div class="demo make"><div class="make-card" id="make-card"><span><svg width="54" height="46" viewBox="0 0 54 46" aria-hidden="true"><path d="M27 43C4 29 2 17 5 10C9 2 21 1 27 11C33 1 45 2 49 10C52 17 50 29 27 43Z" fill="var(--make, #ff8fba)"/><path d="M12 12q3 -5 8 -4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg></span><b></b><small></small><i></i><i></i><i></i><i></i></div><div class="make-tools">${[['Pink', '#ff8fba'], ['Gold', '#f5b75a'], ['Green', '#8fd4a4'], ['Blue', '#7fc4f5'], ['Violet', '#b39bff']].map(([n, c], i) => `<button type="button" data-color="${c}" aria-label="${n}" aria-pressed="${!i}"></button>`).join('')}<input id="make-round" type="range" min="0" max="44" value="16" aria-label="Corners"></div></div><span class="feature-icon">${icon('PencilIcon', 24)}</span><h2>Make it yours.</h2><p>Move things around, change colors, add decorations, and perfect every little detail.</p></article>
<article class="feature"><div class="demo" id="collect"></div><span class="feature-icon">${icon('LibraryIcon', 24)}</span><h2>Collect little worlds.</h2><p>Save your favorite designs, discover community creations, and switch up your surroundings whenever you like.</p></article>
</section>
<dialog class="lightbox" id="lightbox" aria-labelledby="lightbox-name"><div class="lightbox-card"><div id="lightbox-shot"></div><div class="lightbox-foot"><span id="lightbox-name"></span><button class="p-icon" id="lightbox-close" type="button" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>${[['prev', 'Previous picture', 'M15 5l-7 7 7 7'], ['next', 'Next picture', 'M9 5l7 7-7 7']].map(([id, name, d]) => `<button class="lightbox-nav ${id}" id="lightbox-${id}" type="button" aria-label="${name}" title="${name}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`).join('')}</dialog>
</main>`, '<script src="/home.js"></script>').replace('/home.css', '/landing.css').replace('<body>', '<body class="home">'));
// (/privacy is the library's own page, web/src/app/privacy, so there is one privacy policy)
await writeFile(path.join(out, 'admin.html'), plain('Admin', `<div id="status" role="status" hidden></div>
<div class="sign-in-page" id="signed-out"><h1>Admin</h1><div class="sign-in card-surface"><button class="btn secondary block" id="sign-in" type="button">${google} Continue with Google</button></div></div>
<div class="desk" id="desk" hidden>
<section class="card-surface desk-fresh" id="fresh" hidden><h2 id="fresh-count"></h2><pre id="fresh-list"></pre><button class="btn small" id="fresh-seen" type="button">Got it</button></section>
<section class="card-surface"><h2>Today</h2><div class="desk-now"><div><span>AI spending</span><b id="spent"></b></div><div><span>Sign-ups</span><b id="door"></b></div><div><span>AI</span><b id="ai"></b></div><div><span>Waitlist</span><b id="waiting"></b></div></div>
<button class="btn secondary small" id="toggle-open" type="button"></button> <button class="btn danger small" id="toggle-ai" type="button"></button>
<div class="desk-row"><div><label for="cap">Most to spend on AI in a day, in dollars (everyone but admins; paid and free together)</label><input id="cap" type="number" min="0" max="1000" step="1"></div><button class="btn small" id="save-cap" type="button">Save</button></div></section>
<section class="card-surface"><h2>Free AI</h2><p class="muted">The introductory credit everyone gets once, used by all accounts together. At a limit, free use waits (credits are kept) until the limit starts afresh: the day at midnight UTC, the week on Monday. Paid credits and admins are never held to these. A change here applies within seconds.</p>
<div class="desk-now"><div><span>Today</span><b id="free-day"></b></div><div><span>This week</span><b id="free-week"></b></div><div><span>Set aside for requests under way</span><b id="free-held"></b></div><div><span>Admins today (not counted)</span><b id="admin-today"></b></div></div>
<div class="desk-row"><div><label for="free-day-cap">Most free AI in a day, in dollars</label><input id="free-day-cap" type="number" min="0" max="1000" step="1"></div><div><label for="free-week-cap">Most free AI in a week, in dollars</label><input id="free-week-cap" type="number" min="0" max="7000" step="1"></div><button class="btn small" id="save-free-caps" type="button">Save</button></div></section>
<section class="card-surface" id="numbers"><div class="desk-head"><h2>Numbers</h2><div class="desk-range" role="group" aria-label="How far back"><button class="btn secondary small" type="button" data-days="7">7 days</button><button class="btn secondary small" type="button" data-days="30">30 days</button><button class="btn secondary small" type="button" data-days="90">90 days</button></div></div>
<div class="desk-tiles" id="tiles"></div></section>
<section class="card-surface"><h2>AI spending by day</h2><div id="chart-spent" data-title="AI spending"></div></section>
<section class="card-surface"><h2>Visitors by day</h2><div id="chart-visitors" data-title="Visitors"></div></section>
<section class="card-surface"><h2>What leads to what</h2><p class="muted">Of the people who did the first thing in this time, how many went on to the second.</p><ul id="shares"></ul></section>
<section class="card-surface"><h2>Spending by account</h2><p class="muted">The 100 who have used the most AI. A credit is one cent. An admin’s AI is their own monthly amount: it is not in “AI spending”, and no limit holds it.</p><div class="table-wrap"><table class="desk-table" id="spenders"></table></div><h3>By AI model</h3><p class="muted small">Everyone but admins.</p><div class="table-wrap"><table class="desk-table" id="models"></table></div><h3>Admins’ AI, by model</h3><div class="table-wrap"><table class="desk-table" id="admin-models"></table></div></section>
<section class="card-surface"><h2>Limits people ran into</h2><div class="table-wrap"><table class="desk-table" id="limits"></table></div><h3>Latest</h3><div class="table-wrap"><table class="desk-table" id="hits"></table></div></section>
<section class="card-surface" id="remake"><div class="desk-head"><h2>Remake</h2><div class="desk-range" role="group" aria-label="Which pictures"><button class="btn secondary small" type="button" data-queue="review">Review</button><button class="btn secondary small" type="button" data-queue="studio">Studio</button><button class="btn secondary small" type="button" data-queue="kept">Collection</button></div></div>
<p class="muted">Pictures our AI made. <b>Review</b>: as the AI left them. <b>Studio</b>: someone changed them by hand, so change them yourself before they go in. Approved ones are copied into the collection, linked to nobody, as starting points for new pictures. When too many wait, the least worth keeping (2 × made for others + changes, up to 5) that waited two weeks goes first.</p>
<div class="desk-row"><p class="muted small" id="remake-state"></p><button class="btn secondary small" id="remake-collect" type="button">Start collecting</button></div>
<div class="desk-row"><div><label for="remake-sort">Order</label><select id="remake-sort"><option value="score">Most worth keeping first</option><option value="seen">Most made for others first</option><option value="edits">Most changed first</option><option value="newest">Newest first</option></select></div></div>
<p class="remake-alike-note" id="remake-alike-note" hidden><span id="remake-alike-what"></span> <button class="btn secondary small" id="remake-alike-back" type="button">Back to the list</button></p>
<div class="remake-grid" id="remake-grid"></div><button class="btn secondary small" id="remake-more" type="button" hidden>More</button></section>
<dialog class="remake-dialog" id="remake-dialog" aria-label="A picture"><div class="remake-dialog-in"><div id="remake-view" class="remake-view"></div><div class="remake-form">
<p class="muted small" id="remake-facts"></p>
<label for="remake-description">What it shows</label><input id="remake-description" maxlength="300">
<label for="remake-labels">Labels, with commas</label><input id="remake-labels" placeholder="panda, tea, cute">
<label class="check"><input type="checkbox" id="remake-needs"><span>Needs change: the AI may only build on it</span></label>
<div id="remake-ai"><label for="remake-change">Change it with AI</label><textarea id="remake-change" placeholder="Remove the background box; make the eyes rounder"></textarea><button class="btn secondary small" id="remake-ask" type="button">Ask the AI</button><p class="hint">Paid by Web Whimsy. Undo takes it back.</p></div>
<div class="desk-row"><button class="btn small" id="remake-approve" type="button">Approve</button><button class="btn danger small" id="remake-reject" type="button">Reject</button><button class="btn small" id="remake-save" type="button">Save</button><button class="btn danger small" id="remake-remove" type="button">Remove</button><button class="btn secondary small" id="remake-alike" type="button">Ones like it</button><button class="btn secondary small" id="remake-download" type="button">Download</button><button class="btn secondary small" id="remake-close" type="button">Close</button></div>
</div></div></dialog>
<section class="card-surface"><h2>The library</h2><p class="muted">Reported themes, requests for a second look, and removing themes.</p><a class="btn small" href="/sign-in?next=/moderation">Open reports</a></section>
<section class="card-surface"><h2>Testers</h2><p class="muted">Who can sign in while sign-ups are closed, one email to a line.</p><textarea id="emails" aria-label="Testers"></textarea><button class="btn small" id="save-emails" type="button">Save testers</button></section>
<section class="card-surface"><h2>Admins</h2><p class="muted">Who can open this dashboard, one email to a line.</p><textarea id="admins" aria-label="Admins"></textarea><button class="btn small" id="save-admins" type="button">Save admins</button></section>
<section class="card-surface"><h2>Email addresses</h2><p class="muted">Where people can write to you. Leave one empty to use the usual one.</p><form id="contact" class="desk-contact"><div><label for="c-support">Help</label><input id="c-support" type="email" placeholder="help@webwhimsy.com"><p class="hint">For questions and account trouble, and who our emails come from.</p></div><div><label for="c-safety">Abuse</label><input id="c-safety" type="email" placeholder="abuse@webwhimsy.com"><p class="hint">For reports and removals. Gets child safety alerts, and is who NCMEC contacts.</p></div><div><label for="c-copyright">Copyright (DMCA)</label><input id="c-copyright" type="email" placeholder="abuse@webwhimsy.com"><p class="hint">Shown on the copyright page.</p></div><div><label for="c-waitlist">Hello</label><input id="c-waitlist" type="email" placeholder="hello@webwhimsy.com"><p class="hint">For anything else, and who invitations come from.</p></div><div class="wide"><label for="c-address">Mailing address</label><textarea id="c-address" maxlength="300"></textarea><p class="hint">At the bottom of invitations: US law asks for one.</p></div><div class="wide"><label for="c-agent">Copyright agent</label><textarea id="c-agent" maxlength="500" placeholder="Name, mailing address and phone number"></textarea><p class="hint">Shown publicly on the copyright page. Leave it empty until you’ve registered one.</p></div><button class="btn small">Save addresses</button></form></section>
<section class="card-surface"><h2>Accounts</h2><form class="desk-row" id="find"><div><label for="find-email">Find by email</label><input id="find-email" type="email" placeholder="Empty for the newest"></div><button class="btn small">Find</button></form><ul id="people"></ul></section>
<section class="card-surface"><h2>Waitlist</h2><p class="muted" id="waitlist-count"></p><form class="desk-row" id="invite"><div><label for="invite-count">Invite the next</label><input id="invite-count" type="number" min="1" max="500" value="10"></div><button class="btn small">Invite them</button></form><p class="hint">They can sign in right away, and get an email from your hello address. They can’t share themes until sharing is open.</p><details><summary>The newest 100</summary><pre id="waitlist"></pre></details></section>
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
// real screenshots for the demonstration (src/home/showcase.ts)
const showcase = (await readdir(path.join(here, 'public/showcase'), { recursive: true }).catch(() => [])).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.webp'));
await build({ entryPoints: ['connect', 'admin', 'home'].map((n) => path.join(here, `src/${n}.ts`)), outdir: out, bundle: true, minify: true, format: 'iife', target: 'es2022', nodePaths: [path.join(here, '../web/node_modules')], define: { __FIREBASE__: JSON.stringify(FIREBASE), __EXTENSIONS__: JSON.stringify(EXTENSIONS), __SHOWCASE__: JSON.stringify(showcase) }, logLevel: 'warning' });
console.log('site built');
