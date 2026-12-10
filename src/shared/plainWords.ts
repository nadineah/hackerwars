/**
 * What may be searched for: a few plain words of what a picture shows ("sleepy panda", "paper lantern"). Nothing else
 * the AI has seen (a name, an address, a number, words from the page) can be sent with them: letters only, short words,
 * at most six.
 */
export function plainWords(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[^a-z\s-]+/g, ' ').split(/[\s-]+/).filter((w) => w.length > 1 && w.length <= 16).slice(0, 6).join(' ');
}
