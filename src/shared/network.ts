/** IPv4 addresses that are not on the public internet: this machine, a LAN, link-local, carrier NAT. */
const PRIVATE_V4 = /^(0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/**
 * A private or local network address: loopback, LAN, link-local, carrier NAT, the IPv6 local ones (also IPv4 written
 * as IPv6), or an intranet name (one without a dot). A page may not use the extension to read such addresses.
 */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (!h.includes(':')) return !h.includes('.') || PRIVATE_V4.test(h);
  // IPv6: loopback, unspecified, unique local (fc00::/7), link-local (fe80::/10)
  if (h === '::1' || h === '::' || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h)) return true;
  const mapped = /^::ffff:(.+)$/.exec(h)?.[1];
  if (!mapped) return false;
  if (mapped.includes('.')) return PRIVATE_V4.test(mapped);
  const n = parseInt(mapped.split(':')[0], 16); // ::ffff:7f00:1 is 127.0.0.1
  return PRIVATE_V4.test(`${n >> 8}.${n & 255}.`);
}
