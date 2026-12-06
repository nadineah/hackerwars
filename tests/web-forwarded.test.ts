// The visitor's address for rate limits: only the part of X-Forwarded-For our own proxies wrote (the end of it).
import { forwardedIp } from '../web/src/lib/action-utils';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

ok('one proxy: the address it added (the last), not what the visitor made up', forwardedIp('6.6.6.6, 203.0.113.7', undefined) === '203.0.113.7');
ok('two proxies: one further back', forwardedIp('6.6.6.6, 203.0.113.7, 10.0.0.2', '2') === '203.0.113.7');
ok('fewer entries than proxies, or none: no address from it', forwardedIp('203.0.113.7', '2') === '' && forwardedIp(null, undefined) === '');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
