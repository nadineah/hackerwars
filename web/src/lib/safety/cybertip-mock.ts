/**
 * A pretend CyberTipline, in memory, for tests and local dry runs while NCMEC's test system is not available to us. It
 * follows the documented protocol (report.cybertip.org/ispws/documentation, read 2026-12-15): /status, /submit,
 * /upload, /fileinfo, /finish, /retract, answering <reportResponse>/<reportDoneResponse> with the documented codes. It
 * never touches the network, and reports it "receives" go nowhere. It is refused on the deployed website (worker.ts).
 */
export interface MockNcmec {
  fetch: typeof fetch;
  /** What it was asked, in order (paths only). */
  calls: string[];
  /** The XML documents it was sent. */
  bodies: string[];
  reports: Map<string, { state: 'open' | 'finished' | 'retracted'; files: string[] }>;
  /** Makes the next call to a path answer this code (or 'network' to fail to connect, 'garbled' for nonsense). */
  failNext: Map<string, number | 'network' | 'garbled'>;
}

const answer = (code: number, more = ''): Response => new Response(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><reportResponse><responseCode>${code}</responseCode><responseDescription>${code === 0 ? 'Success' : 'Error'}</responseDescription>${more}</reportResponse>`, { headers: { 'content-type': 'application/xml' } });

export function mockNcmec(user = 'mock', password = 'mock', firstId = 9_000_000): MockNcmec {
  let next = firstId;
  let files = 0;
  const m: MockNcmec = { calls: [], bodies: [], reports: new Map(), failNext: new Map(), fetch: null as unknown as typeof fetch };
  m.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const p = url.pathname.replace(/^.*\/ispws/, '');
    m.calls.push(p);
    const fail = m.failNext.get(p);
    if (fail !== undefined) {
      m.failNext.delete(p);
      if (fail === 'network') throw new TypeError('fetch failed');
      if (fail === 'garbled') return new Response('<html>ok</html>', { status: 200 });
      return answer(fail);
    }
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    if (auth !== `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`) return new Response('', { status: 401 });
    if (p === '/status') return answer(0);
    const body = init?.body;
    if (typeof body === 'string') m.bodies.push(body);
    const id = body instanceof FormData ? String(body.get('id') ?? '') : (/<reportId>(\d+)<\/reportId>/.exec(String(body ?? ''))?.[1] ?? '');
    if (p === '/submit') {
      if (typeof body !== 'string' || !/<report[\s>]/.test(body) || !/<\/report>\s*$/.test(body)) return answer(4110);
      const made = String(next++);
      m.reports.set(made, { state: 'open', files: [] });
      return answer(0, `<reportId>${made}</reportId>`);
    }
    const r = m.reports.get(id);
    if (!r) return answer(5001, `<reportId>${id || 0}</reportId>`);
    if (r.state === 'finished') return answer(5102, `<reportId>${id}</reportId>`);
    if (r.state === 'retracted') return answer(5101, `<reportId>${id}</reportId>`);
    if (p === '/upload') {
      const file = body instanceof FormData ? body.get('file') : null;
      if (!(file instanceof Blob)) return answer(4200);
      const data = Buffer.from(await file.arrayBuffer());
      const fileId = (++files).toString(16).padStart(32, '0');
      r.files.push(fileId);
      const { createHash } = await import('node:crypto');
      return answer(0, `<reportId>${id}</reportId><fileId>${fileId}</fileId><hash>${createHash('md5').update(data).digest('hex')}</hash>`);
    }
    if (p === '/fileinfo') return answer(r.files.some((f) => String(body).includes(`<fileId>${f}</fileId>`)) ? 0 : 5002, `<reportId>${id}</reportId>`);
    if (p === '/finish') {
      r.state = 'finished';
      return new Response(`<?xml version="1.0" encoding="UTF-8"?><reportDoneResponse><responseCode>0</responseCode><reportId>${id}</reportId><files>${r.files.map((f) => `<fileId>${f}</fileId>`).join('')}</files></reportDoneResponse>`);
    }
    if (p === '/retract') {
      r.state = 'retracted';
      return answer(0, `<reportId>${id}</reportId>`);
    }
    return answer(4000);
  }) as typeof fetch;
  return m;
}
