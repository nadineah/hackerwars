/**
 * What a designer's own closing words give away. A model that looked at its saved design and saw something wrong is
 * meant to fix it; cheap models tend to tell the user about it instead ("the balloon is barely visible"). Such a
 * sentence is found here, so the turn can ask once for the fix (background/index.ts agentCheck).
 */

/**
 * The sentence of a closing message in which the designer says something of its own work is still not right (hidden,
 * faint, cut off, not done), or '' when it says no such thing. A disabled control of the site left as it is, is not one.
 */
export function admitsFault(text: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const hit = sentences.find((x) => /\b(barely|hardly) (visible|shows?|seen|readable)|\bstill (looks?|is|are|shows?|seems?|has|faint|off|wrong|blue|white|grey|gray|plain|unstyled)\b|\b(is|are|remains?|stays?) (still )?(hidden|cut off|faint|unstyled|covered|missing|off)\b|\bnot (yet|fully|quite) (work|fix|done|right|styled|visible|appl)|\bdid not (fully )?(work|take|apply)|\b(haven't|have not|didn't|did not) (yet )?(added|add|styled|style|fixed|fix|themed|placed)|\b(one|two|a few|some) (thing|gap|part)s? (is|are|remains?|remain) (still )?(off|left|open)/i.test(x) && !/\b(disabled|unavailable|greyed out|by design|on purpose|left .* as (it is|they are))\b/i.test(x));
  return (hit ?? '').trim().slice(0, 300);
}
