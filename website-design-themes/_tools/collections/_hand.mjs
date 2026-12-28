// A style sheet written by hand, made ready for the library: comments out, every rule kept to one part of the website
// (a prefix before each selector), and every declaration made to win over the site's own (!important).
// @keyframes are left as they are, and so is a declaration written with "!soft" (the resting value of something an
// animation moves: an !important declaration wins over animations too, so nothing would move).
//   finish(css, 'body:not(.home)')     "body" at the start of a selector becomes the prefix itself.

/** Splits at the top level only (never inside brackets or quotes). */
function split(text, at) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === at && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The top-level blocks of a sheet: [{ head, body }]. */
function blocks(css) {
  const out = [];
  let depth = 0, head = '', body = '', quote = '';
  for (const ch of css) {
    if (quote) { (depth ? (body += ch) : (head += ch)); if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    if (ch === '{' && depth++ === 0) continue;
    if (ch === '}' && --depth === 0) { out.push({ head: head.trim(), body }); head = ''; body = ''; continue; }
    if (depth) body += ch; else head += ch;
  }
  return out;
}

const scoped = (selectors, scope) => split(selectors, ',').map((s) => (/^body(?![\w-])/.test(s) ? scope + s.slice(4) : `${scope} ${s}`)).join(',');
// (a value an animation moves is written "!soft" and stays as it is: an !important declaration would win over the animation)
const strong = (body) => split(body, ';').map((d) => (/!soft$/.test(d) ? d.replace(/\s*!soft$/, '') : /!important$/.test(d) ? d : `${d}!important`)).join(';');
const rule = (b, scope) => `${scoped(b.head, scope)}{${strong(b.body)}}`;

export function finish(css, scope) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '');
  return blocks(bare).map((b) => {
    if (/^@keyframes/.test(b.head)) return `${b.head}{${b.body}}`;
    if (/^@media/.test(b.head)) return `${b.head}{${blocks(b.body).map((x) => (/^@keyframes/.test(x.head) ? `${x.head}{${x.body}}` : rule(x, scope))).join('')}}`;
    return rule(b, scope);
  }).join('\n');
}
