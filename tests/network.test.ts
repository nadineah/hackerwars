// Which addresses a page may not have the extension read for it (stylesheets): private and local networks.
import { isPrivateHost } from '../src/shared/network';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const priv = ['localhost', 'app.localhost', 'intranet', '127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.0.1', '169.254.1.1', '100.64.0.1', '100.127.255.1', '0.0.0.0', '[::1]', '[fd12::1]', '[fc00::1]', '[fe80::1]', '[::ffff:127.0.0.1]', '[::ffff:7f00:1]', '[::ffff:c0a8:1]'];
const pub = ['example.com', 'cdn.example.co.uk', '8.8.8.8', '172.32.0.1', '100.128.0.1', '[2606:4700::1111]', '[::ffff:808:808]'];
ok('private and local addresses are refused', priv.every(isPrivateHost), priv.filter((h) => !isPrivateHost(h)));
ok('public ones are not', !pub.some(isPrivateHost), pub.filter(isPrivateHost));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
