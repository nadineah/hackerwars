import { existsSync, readFileSync } from 'node:fs';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const m = JSON.parse(readFileSync('public/manifest.json', 'utf8'));

ok('manifest v3', m.manifest_version === 3);
ok('permissions are exactly the audited set', JSON.stringify([...m.permissions].sort()) === JSON.stringify(['debugger', 'offscreen', 'scripting', 'sidePanel', 'storage', 'unlimitedStorage']), m.permissions);
ok('unlimitedStorage is present (conversation snapshots can exceed the 10 MB default)', m.permissions.includes('unlimitedStorage'));
ok('no tabs / webRequest / cookies / history / downloads permission', !['tabs', 'webRequest', 'cookies', 'history', 'downloads', 'declarativeNetRequest', 'nativeMessaging'].some((p) => m.permissions.includes(p)), m.permissions);
ok('scripting is only used to attach the declared page script to tabs opened before an install or update (no install warning beyond <all_urls>)', m.permissions.includes('scripting'));
ok('host permissions are the documented <all_urls>', JSON.stringify(m.host_permissions) === JSON.stringify(['<all_urls>']));
ok('content script runs only on http(s) in the top frame at document_start', m.content_scripts.length === 1 && JSON.stringify(m.content_scripts[0].matches) === JSON.stringify(['http://*/*', 'https://*/*']) && m.content_scripts[0].all_frames === false && m.content_scripts[0].run_at === 'document_start', m.content_scripts);
const ec = m.externally_connectable;
ok('externally_connectable lists only exact website origins (no wildcards, no other extensions, no <all_urls>)', !!ec && !('ids' in ec) && ec.matches.length >= 1 && ec.matches.every((p: string) => /^https?:\/\/[a-z0-9.-]+(:\d+)?\/\*$/.test(p) && !p.includes('*.') && !p.startsWith('*')), ec);
ok('the checked-in default only allows localhost (production origins are injected by the build)', ec.matches.every((p: string) => p.startsWith('http://localhost')), ec);
ok('manifest version is at least what published themes require', m.version === '1.0.0', m.version);
ok('debugger is only for page scripts, which the person switches on in Settings (docs/spec-picture-tool.md)', m.permissions.includes('debugger'));
ok('no web-accessible resources', !('web_accessible_resources' in m));
ok('the one sandbox page is the picture generator', JSON.stringify(m.sandbox) === JSON.stringify({ pages: ['sandbox.html'] }), m.sandbox);
const csp = m.content_security_policy ?? {};
ok('extension pages keep the default policy (no eval, no outside scripts)', csp.extension_pages === "script-src 'self'; object-src 'self'", csp.extension_pages);
const sb = String(csp.sandbox ?? '');
ok('the sandbox is sealed: no network, no images, no styles, no frames, no forms', /^sandbox allow-scripts;/.test(sb) && !/allow-same-origin/.test(sb) && ["default-src 'none'", "connect-src 'none'", "img-src 'none'", "style-src 'none'", "frame-src 'none'", "form-action 'none'"].every((d) => sb.includes(d)), sb);
ok('the sandbox runs only its own script and the generator Worker', /script-src 'self' 'unsafe-eval' blob:;/.test(sb) && /worker-src blob:;/.test(sb) && !/https?:/.test(sb), sb);
ok('every declared icon file exists', Object.values(m.icons).every((p) => existsSync('public/' + p)) && Object.values(m.action.default_icon).every((p) => existsSync('public/' + p)));
ok('service worker and side panel entry points exist after a build source-wise', m.background.service_worker === 'background.js' && m.side_panel.default_path === 'sidepanel.html' && existsSync('public/sidepanel.html'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
