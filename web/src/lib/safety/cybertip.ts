/**
 * Reports to NCMEC's CyberTipline (report.cybertip.org/ispws/documentation). A report is opened, given its files, and
 * finished; until it is finished it does not exist for NCMEC, which deletes it by itself within a day or so. That makes
 * trying again safe: one that was left half done is taken back, and one that was already finished says so.
 */
export interface Tip {
  /** What we say it is, in plain words: whether it was recognised, suspected or only alleged, and that nobody looked at it. */
  words: string;
  at: number;
  /** Its page, if it was public. */
  url: string | null;
  reporter: Reporter;
  person: { id: string; screenName: string; displayName: string; email: string; ip: string; ipAt: number | null; disabled: boolean };
  files: { name: string; md5: string; sha256: string; uploadedAt: number | null; public: boolean; read: () => Promise<Buffer> }[];
}
export interface Progress {
  openId: string;
  finishing: boolean;
}
export interface Client {
  base: string;
  user: string;
  password: string;
  fetch?: typeof fetch;
}

/** Who NCMEC may contact about a report: the NCMEC_REPORTER secret (JSON), never in code, logs or pages. */
export interface Reporter {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  /** "+1" */
  countryCallingCode?: string;
  companyName?: string;
}

/** The NCMEC_REPORTER secret, read strictly: null unless it names a person and an email address. */
export function reporterFrom(json: string | undefined): Reporter | null {
  if (!json) return null;
  try {
    const r = JSON.parse(json) as Record<string, unknown>;
    const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '');
    if (!s('firstName') || !s('lastName') || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s('email'))) return null;
    const code = s('countryCallingCode');
    return { firstName: s('firstName'), lastName: s('lastName'), email: s('email'), phone: s('phone') || undefined, countryCallingCode: /^\+[0-9]{1,3}$/.test(code) ? code : undefined, companyName: s('companyName') || undefined };
  } catch {
    return null;
  }
}

export const BASES = { test: 'https://exttest.cybertip.org/ispws', live: 'https://report.cybertip.org/ispws' };

/** `again`: it may work later by itself; otherwise someone has to change something. */
export class TipFailed extends Error {
  constructor(message: string, readonly again: boolean) {
    super(message);
  }
}

const esc = (s: string): string => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tag = (name: string, value: string | null | undefined, max = 3000): string => (value ? `<${name}>${esc(value.slice(0, max))}</${name}>` : '');
const time = (ms: number): string => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const root = (name: string, body: string): string => `<?xml version="1.0" encoding="UTF-8"?>\n<${name} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://report.cybertip.org/ispws/xsd">${body}</${name}>`;

/** (The order of what is in it matters: it is the documentation's.) */
export function reportXml(t: Tip): string {
  const p = t.person;
  return root('report', [
    `<incidentSummary><incidentType>Child Pornography (possession, manufacture, and distribution)</incidentType><incidentDateTime>${time(t.at)}</incidentDateTime></incidentSummary>`,
    t.url ? `<internetDetails><webPageIncident>${tag('url', t.url, 2083)}</webPageIncident></internetDetails>` : '',
    `<reporter><reportingPerson>${tag('firstName', t.reporter.firstName, 100)}${tag('lastName', t.reporter.lastName, 100)}${t.reporter.phone ? `<phone type="Business"${t.reporter.countryCallingCode ? ` countryCallingCode="${esc(t.reporter.countryCallingCode)}"` : ''}>${esc(t.reporter.phone.slice(0, 50))}</phone>` : ''}${tag('email', t.reporter.email, 255)}</reportingPerson></reporter>`,
    `<personOrUserReported>${p.email ? `<personOrUserReportedPerson>${tag('email', p.email, 255)}</personOrUserReportedPerson>` : ''}${tag('espIdentifier', p.id, 255)}<espService>Web Whimsy</espService>${tag('screenName', p.screenName, 256)}${tag('displayName', p.displayName, 255)}${p.ip ? `<ipCaptureEvent>${tag('ipAddress', p.ip, 64)}<eventName>Upload</eventName>${p.ipAt ? `<dateTime>${time(p.ipAt)}</dateTime>` : ''}</ipCaptureEvent>` : ''}${p.disabled ? '<accountTemporarilyDisabled>true</accountTemporarilyDisabled>' : ''}</personOrUserReported>`,
    tag('additionalInfo', t.words),
  ].join(''));
}

export function fileXml(reportId: string, fileId: string, f: Omit<Tip['files'][number], 'read'>): string {
  return root('fileDetails', [
    tag('reportId', reportId), tag('fileId', fileId), tag('originalFileName', f.name, 2056),
    f.uploadedAt ? `<uploadedToEspTimestamp>${time(f.uploadedAt)}</uploadedToEspTimestamp>` : '',
    // nobody here looks at it: never say anyone did
    '<fileViewedByEsp>false</fileViewedByEsp>', `<publiclyAvailable>${f.public}</publiclyAvailable>`, '<fileRelevance>Reported</fileRelevance>',
    `<originalFileHash hashType="MD5">${f.md5}</originalFileHash><originalFileHash hashType="SHA256">${f.sha256}</originalFileHash>`,
  ].join(''));
}

interface Answer {
  code: number;
  text: string;
  get(name: string): string;
}

async function ask(c: Client, method: 'GET' | 'POST', path: string, body?: string | FormData): Promise<Answer> {
  let text: string;
  let status: number;
  try {
    const r = await (c.fetch ?? fetch)(`${c.base}${path}`, {
      method,
      body,
      signal: AbortSignal.timeout(90_000),
      headers: { authorization: `Basic ${Buffer.from(`${c.user}:${c.password}`).toString('base64')}`, ...(typeof body === 'string' ? { 'content-type': 'text/xml; charset=utf-8' } : {}) },
    });
    status = r.status;
    text = await r.text();
  } catch (e) {
    throw new TipFailed(`NCMEC could not be reached: ${e instanceof Error ? e.message : String(e)}`, true);
  }
  const get = (name: string): string => new RegExp(`<(?:\\w+:)?${name}[^>]*>([^<]*)</`).exec(text)?.[1].trim() ?? '';
  const code = get('responseCode');
  // an answer we cannot read is never taken for a yes
  if (!/^\d+$/.test(code)) throw new TipFailed(`NCMEC gave no answer we understand (${status})`, status >= 500 || status === 429);
  return { code: Number(code), text: get('responseDescription'), get };
}
const id = (report: string): FormData => {
  const f = new FormData();
  f.set('id', report);
  return f;
};
/** 1xxx: trouble at NCMEC. The rest are our request, or our permission. */
const must = (a: Answer, what: string): Answer => {
  if (a.code !== 0) throw new TipFailed(`${what}: ${a.code} ${a.text}`, a.code >= 1000 && a.code < 2000);
  return a;
};
const FINISHED = 5102;
const GONE = [5101, 5001];

/** Whether our name and password work. */
export const checkAccess = async (c: Client): Promise<void> => void must(await ask(c, 'GET', '/status'), 'NCMEC');

/**
 * Sends a report, going on from wherever an earlier try got to; `save` writes that down at each step that matters.
 * Returns the report's number, only once NCMEC has said it is finished.
 */
export async function sendTip(c: Client, tip: Tip, was: Progress, save: (p: Progress) => Promise<void>): Promise<string> {
  if (was.openId) {
    const a = await ask(c, 'POST', was.finishing ? '/finish' : '/retract', id(was.openId));
    if (a.code === FINISHED || (was.finishing && a.code === 0)) return was.openId;
    if (a.code !== 0 && !GONE.includes(a.code)) must(a, 'An unfinished report');
    await save({ openId: '', finishing: false });
  }
  const opened = must(await ask(c, 'POST', '/submit', reportXml(tip)), 'The report').get('reportId');
  if (!/^\d+$/.test(opened)) throw new TipFailed('NCMEC gave the report no number', true);
  await save({ openId: opened, finishing: false });
  for (const f of tip.files) {
    const form = id(opened);
    form.set('file', new Blob([new Uint8Array(await f.read())]), f.name);
    const up = must(await ask(c, 'POST', '/upload', form), 'A file');
    if (up.get('hash') && up.get('hash').toLowerCase() !== f.md5) throw new TipFailed('A file did not arrive as it was sent', true);
    must(await ask(c, 'POST', '/fileinfo', fileXml(opened, up.get('fileId'), f)), 'The details of a file');
  }
  await save({ openId: opened, finishing: true });
  must(await ask(c, 'POST', '/finish', id(opened)), 'Finishing the report');
  return opened;
}
