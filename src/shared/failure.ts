/**
 * When the AI fails: one place that says what happened in words for the person. Whatever was thrown (no connection, a
 * provider's error status, an answer that cannot be read, one that broke off or never came, a bug) comes out as one of
 * a few plain sentences. A provider's own words, a status code, a key or a stack never do: they go to the console,
 * for whoever is developing, with anything that looks like a key taken out.
 */
export type FailKind =
  /** No connection (nothing was reached). */
  | 'offline'
  /** The provider is rate limiting or overloaded, also after the tries. */
  | 'busy'
  /** The provider has a fault of its own. */
  | 'trouble'
  /** An answer came and could not be read. */
  | 'unreadable'
  /** The answer broke off part way. */
  | 'cut'
  /** No answer came in time. */
  | 'slow'
  /** One's own API key was refused, or its account has no credit. */
  | 'key'
  | 'credit'
  /** The provider would not take the request as it was (too long, not allowed). */
  | 'request'
  /** Our server said no, in its own words (credits used up, a limit, something that comes with a plan, not signed in). */
  | 'refused'
  /** The page could not be reached (closed, gone elsewhere, the extension reloaded). */
  | 'page'
  | 'other';

const WORDS: Record<Exclude<FailKind, 'key' | 'credit' | 'refused'>, string> = {
  offline: 'Web Whimsy couldn’t reach the AI. Check your internet connection and try again.',
  busy: 'The AI is very busy right now. Wait a minute and try again.',
  trouble: 'The AI service is having trouble right now. Try again in a few minutes.',
  unreadable: 'The AI’s answer couldn’t be read. Try again.',
  cut: 'The connection was lost while the AI was answering. Check your internet connection and try again.',
  slow: 'The AI took too long to answer. Try again.',
  request: 'The AI couldn’t take this request. Try again; if it keeps happening, start a new chat.',
  page: 'This page couldn’t be reached. Reload the tab and try again.',
  other: 'Something went wrong. Try again.',
};

/** A failure that already knows what it is. */
export class AiFailure extends Error {
  constructor(
    readonly kind: FailKind,
    words?: string,
    readonly status?: number,
    /** Our server's own code for a refusal ('too_many', 'wait', 'no_allowance', ...), for callers that act on it. */
    readonly code?: string,
  ) {
    super(words ?? (kind === 'key' || kind === 'credit' || kind === 'refused' ? WORDS.other : WORDS[kind]));
    this.name = 'AiFailure';
  }
}

/** Trying again by itself may help (a passing fault), as opposed to something the person has to see to first. */
export const passing = (kind: FailKind): boolean => kind === 'offline' || kind === 'busy' || kind === 'trouble' || kind === 'unreadable' || kind === 'cut' || kind === 'slow' || kind === 'other';

const NAMES: Record<string, string> = { anthropic: 'Anthropic', gemini: 'Gemini', openai: 'OpenAI' };

/**
 * A provider answered with an error status (asked directly, with one's own key; or passed on by our server, which says
 * nothing of its own account's troubles). `detail`: the provider's own message, only looked at. `own`: asked with one's
 * own key (a development build): then what the provider says about that key or request is added, shortened and with
 * anything like a key taken out, since only its holder can put it right. Never through our server.
 */
export function statusFailure(provider: string, status: number, detail = '', own = false): AiFailure {
  const name = NAMES[provider.toLowerCase()] ?? 'AI';
  const says = own && detail.trim() ? ` ${name} says: “${redact(detail.trim().replace(/\s+/g, ' ')).slice(0, 160)}”` : '';
  if (/credit balance|insufficient_quota|exceeded your current quota|billing/i.test(detail)) return new AiFailure('credit', `Your ${name} account is out of credit. Add credit there, or choose another model in Settings.`, status);
  if (status === 401 || status === 403) return new AiFailure('key', `Your ${name} API key was refused. Check it in Settings.${says}`, status);
  if (status === 429 || status === 529 || /overload|rate.?limit|resource.?exhausted/i.test(detail)) return new AiFailure('busy', undefined, status);
  if (status >= 500) return new AiFailure('trouble', undefined, status);
  return new AiFailure('request', says ? `${WORDS.request}${says}` : undefined, status);
}

const NETWORK = /failed to fetch|fetch failed|network ?error|networkerror|load failed|err_internet|err_network|err_connection|err_name_not_resolved|terminated|socket|econn|enotfound/i;
const PAGE = /receiving end does not exist|message port closed|extension context invalidated|no tab with id|cannot access contents|the tab was closed|frame with id/i;
const PROVIDER = /^(Anthropic|Gemini|OpenAI)(?: images)? API error(?: (\d{3}))?(?::\s*([\s\S]*))?$/i;
/** Anything that reads like a machine's words, not ours. */
const RAW = /\b[45]\d\d\b|\bAPI error\b|\bJSON\b|unexpected (token|end)|is not (a function|defined|iterable|valid)|cannot read propert|undefined|\bat [\w.<>]+ \(|https?:\/\//i;

/** Keys and passes, taken out of something that is to be logged. */
export const redact = (text: string): string => text.replace(/\b(sk-[A-Za-z0-9_-]{4,}|AIza[0-9A-Za-z_-]{8,}|Bearer\s+[A-Za-z0-9._-]{8,}|eyJ[A-Za-z0-9._-]{20,})/g, '[removed]');

/** What was thrown, as a failure that knows what it is. */
export function failureOf(e: unknown): AiFailure {
  if (e instanceof AiFailure) return e;
  const name = e instanceof Error ? e.name : '';
  const message = e instanceof Error ? e.message : String(e ?? '');
  if (name === 'TimeoutError') return new AiFailure('slow');
  const provider = PROVIDER.exec(message);
  // (these are thrown where a provider is asked directly, with one's own key)
  if (provider) return statusFailure(provider[1], Number(provider[2]) || (e as { status?: number }).status || 500, provider[3] ?? '', true);
  if (/^OpenAI: /i.test(message)) return statusFailure('openai', 500, message);
  if (PAGE.test(message)) return new AiFailure('page');
  if (name === 'SyntaxError' || /unexpected (token|end)|is not valid JSON|JSON at position/i.test(message)) return new AiFailure('unreadable');
  if (NETWORK.test(message) || (name === 'TypeError' && /fetch|network/i.test(message))) return new AiFailure('offline');
  // our own words (thrown as a plain Error, written for the person) pass; a bug's words, or a machine's, do not
  if (e instanceof Error && (name === 'Error' || name === '') && message.trim().length > 3 && !RAW.test(message)) return new AiFailure('refused', message.trim(), (e as { status?: number }).status);
  return new AiFailure('other');
}

/**
 * The words for the person. `raw` (for the console only): what was really thrown, when that says more, with anything
 * that looks like a key taken out.
 */
export function failureWords(e: unknown): { words: string; kind: FailKind; raw?: string } {
  const f = failureOf(e);
  const thrown = e instanceof Error ? `${e.name}: ${e.message}` : String(e ?? '');
  return { words: f.message, kind: f.kind, ...(e instanceof AiFailure || f.kind === 'refused' ? {} : { raw: redact(thrown).slice(0, 600) }) };
}
