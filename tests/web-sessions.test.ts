// The website's session cookie (web/src/lib/auth.ts): our session id, "~", then Firebase's cookie; and how a browser is named.
import { deviceOf, parts } from '../web/src/lib/auth';

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); };

const sid = 'a'.repeat(32);
ok('our id and Firebase\'s cookie are read apart', JSON.stringify(parts(`${sid}~eyJhbGciOi.x.y`)) === JSON.stringify({ sid, firebase: 'eyJhbGciOi.x.y' }));
ok('an older cookie (no id) is not a session: signed out once', parts('eyJhbGciOi.x.y') === null);
ok('nothing, or a made-up id, is not one either', parts(undefined) === null && parts('') === null && parts('~abc') === null && parts('notanid~abc') === null && parts(`${'A'.repeat(32)}~abc`) === null);
ok('Chrome on Windows', deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36') === 'Chrome on Windows');
ok('Edge is not taken for Chrome', deviceOf('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0') === 'Edge on Windows');
ok('Safari on an iPhone', deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1') === 'Safari on iOS');
ok('something unknown is just a browser', deviceOf('') === 'A browser');
if (fails) process.exit(1);
