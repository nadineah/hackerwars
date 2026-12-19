// Opens the test browser (the profile the end-to-end tests use) as an ordinary window, for the owner to do something
// in it by hand: sign in to the website as the tester, or pay on Stripe's test checkout. Close the window when done
// (the tests cannot use the profile while it is open).
//   node scripts/e2e/open-profile.mjs [address]        default: the website's sign-in page
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { PROFILE } from './signed.mjs';

const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const url = process.argv[2] || 'https://webwhimsy.com/sign-in';
const child = spawn(CHROME, [`--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--new-window', url], { detached: true, stdio: 'ignore' });
child.unref();
console.log(`The test browser is open at ${url}. Close its window when you are done.`);
