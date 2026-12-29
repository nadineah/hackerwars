/**
 * A theme's script as a page to read (the owner, 2026-12-29: "should still be web whimsy themed and have a little
 * header so users who are not the best w js wont be confused"): Web Whimsy's own look, a few plain words on what
 * this is, then every line of the script, numbered. The page is HTML and styles only: it runs nothing, and the
 * script's text is put in as text, never as markup.
 */
export interface ScriptPage {
  code: string;
  /** The theme's name. */
  title?: string;
  /** What its creator (or the AI that wrote it) says it does. */
  about?: string;
  /** From the library: Web Whimsy's reviewers read this exact script before it was listed. */
  reviewed?: boolean;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = `
:root { --bg: #f8f3ec; --card: #fff; --ink: #2a2433; --muted: #6b6475; --line: #e2d9cc; --plum: #7a5fa8; --soft: #efe9f7; --note: #8a8494; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg: #1b1722; --card: #241f2d; --ink: #f0ecf5; --muted: #a79fb3; --line: #3a3346; --plum: #b9a4f5; --soft: #2e2740; --note: #8f879c; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
header { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--line); }
.mark { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: #17141d; color: #fff; font-weight: 800; font-size: 20px; }
.brand { font-weight: 700; font-size: 18px; }
main { max-width: 980px; margin: 0 auto; padding: 28px 24px 56px; }
h1 { margin: 0 0 8px; font-size: 28px; line-height: 1.2; }
.lead { margin: 0 0 18px; color: var(--muted); font-size: 17px; }
.facts { margin: 0 0 24px; padding: 16px 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); display: grid; gap: 8px; }
.facts p { margin: 0; }
.facts b { color: var(--plum); }
h2 { margin: 0 0 10px; font-size: 14px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
pre { margin: 0; padding: 16px 0; border: 1px solid var(--line); border-radius: 16px; background: var(--card); overflow-x: auto; font: 13px/1.6 ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace; tab-size: 2; }
pre span { display: block; padding: 0 18px 0 0; white-space: pre; }
pre span::before { content: attr(data-n); display: inline-block; width: 52px; margin-right: 14px; padding-right: 10px; text-align: right; color: var(--note); border-right: 1px solid var(--line); user-select: none; }
pre span.c { color: var(--note); }
`;

export function scriptPageHtml(p: ScriptPage): string {
  const name = p.title?.trim();
  const lines = p.code.replace(/\r\n/g, '\n').split('\n');
  const facts = [
    p.about?.trim() ? `<p><b>What its creator says:</b> ${esc(p.about.trim())}</p>` : '',
    '<p><b>When it runs:</b> only after you approve it in the Web Whimsy extension. You can turn it off again at any time.</p>',
    `<p><b>What a script can do:</b> read and change the page it runs on.${p.reviewed ? ' Web Whimsy’s reviewers read this exact script before the theme was listed. That is a check, not a guarantee that it is safe.' : ''}</p>`,
    '<p><b>Reading it:</b> lines that begin with // are notes for people. The rest are the instructions.</p>',
  ].join('');
  // (a line that is only a note is drawn fainter: easier on someone who does not read code)
  const code = lines.map((l, i) => `<span data-n="${i + 1}"${/^\s*\/\//.test(l) ? ' class="c"' : ''}>${esc(l) || ' '}</span>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name ? `Script of ${name}` : 'Theme script')} · Web Whimsy</title><style>${STYLE}</style></head><body><header><span class="mark" aria-hidden="true">w</span><span class="brand">Web Whimsy</span></header><main><h1>${esc(name ? `The script of ${name}` : 'This theme’s script')}</h1><p class="lead">This is the JavaScript ${name ? 'this theme' : 'the theme'} uses for its interactive effects. You do not need to read code to use the theme.</p><div class="facts">${facts}</div><h2>The script · ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}</h2><pre>${code}</pre></main></body></html>`;
}
