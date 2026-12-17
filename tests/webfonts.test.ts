import { swapWebFonts, validateCommunityCss, webFontNote } from '../theme-core/src';

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x).slice(0, 500)); };

// as the extension writes it: one Google import (with ";" inside the address), the font first in its lists
const ext = '@import url(https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap);ytd-app{color:#1f1f1f}#title{font-family:"Fredoka",Roboto,sans-serif!important;font-weight:600}h1{font-family:"Fredoka"!important}';
const a = swapWebFonts(ext);
ok('the Google import is gone, all of it', !a.css.includes('@import') && !a.css.includes('googleapis') && !a.css.includes('600;700'), a.css);
ok('a list that goes on to another font is left as it is', a.css.includes('#title{font-family:"Fredoka",Roboto,sans-serif!important'), a.css);
ok('a font named alone gets a close match after it (rounded, for Fredoka), still !important', /h1\{font-family:"Fredoka", ui-rounded,[^}]*sans-serif !important\}/.test(a.css), a.css);
ok('...and the result passes the CSS check', validateCommunityCss(a.css).ok, validateCommunityCss(a.css).errors);
ok('it says which fonts were swapped', a.swapped.length === 1 && a.swapped[0].font === 'Fredoka' && !!a.swapped[0].instead, a.swapped);

// several families, the old address, quoted @import, @font-face from gstatic, the font shorthand, a custom property
const many = [
  '@import "https://fonts.googleapis.com/css?family=Lora|Open+Sans:400,700";',
  '@import url("https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;1,700&family=Caveat&display=swap");',
  '@font-face{font-family:"JetBrains Mono";src:url(https://fonts.gstatic.com/s/jbm/v1/x.woff2) format("woff2")}',
  'body{font:600 16px/1.4 Lora}',
  'h2{font-family:Playfair Display}',
  '.note{font-family:\'Caveat\', "Open Sans"}',
  ':root{--code-font:"JetBrains Mono"}',
  'p{font-family:Georgia,serif}',
].join('\n');
const b = swapWebFonts(many);
ok('every Google import and @font-face is gone', !/googleapis|gstatic|@import|@font-face/.test(b.css), b.css);
ok('the shorthand keeps its size and gets a serif match', /body\{font:600 16px\/1\.4 Lora, Georgia, "Times New Roman", serif\}/.test(b.css), b.css);
ok('an unquoted two-word name gets its match (Playfair: Didot)', b.css.includes('h2{font-family:Playfair Display, Didot,'), b.css);
ok('a list of only swapped fonts gets a match for the first of them (the look chosen: handwriting for Caveat)', b.css.includes(`.note{font-family:'Caveat', "Segoe Print"`), b.css);
ok('a custom property holding a font gets one too (monospace)', /--code-font:"JetBrains Mono", ui-monospace/.test(b.css), b.css);
ok('fonts that were never from Google are untouched', b.css.includes('p{font-family:Georgia,serif}'), b.css);
ok('...and it all passes the CSS check', validateCommunityCss(b.css).ok, validateCommunityCss(b.css).errors);

// nothing to do, and imports from elsewhere left for the CSS check to refuse
ok('CSS without Google Fonts is returned as it was', swapWebFonts('a{color:red}').css === 'a{color:red}' && swapWebFonts('a{color:red}').swapped.length === 0);
const other = swapWebFonts('@import url(https://evil.example/x.css);@import url(https://fonts.googleapis.com/css2?family=Lato);a{font-family:Lato}');
ok('another import is not touched (the check still refuses it)', other.css.includes('evil.example') && !validateCommunityCss(other.css).ok && !other.css.includes('googleapis'), other.css);
ok('a font loaded but never used is not mentioned', swapWebFonts('@import url(https://fonts.googleapis.com/css2?family=Lato);a{color:red}').swapped.length === 0);

// what Codex found
const imp = '@import url(https://fonts.googleapis.com/css2?family=Lora);';
const str = swapWebFonts(imp + 'a{content:"hello; font-family:Lora; goodbye";font-family:Lora}');
ok('text inside a string is never changed', str.css.includes('content:"hello; font-family:Lora; goodbye"') && str.css.includes('font-family:Lora, Georgia'), str.css);
ok('nor inside a comment', swapWebFonts(imp + '/* font-family:Lora */a{color:red}').css.includes('/* font-family:Lora */'));
const sneaky = swapWebFonts('@import url(https://evil.example/x?source=fonts.googleapis.com);a{color:red}');
ok('an import that only mentions the Google address is not taken out (the check refuses it)', sneaky.css.includes('evil.example') && !validateCommunityCss(sneaky.css).ok, sneaky.css);
const mixed = swapWebFonts('@font-face{font-family:X;src:url(https://evil.example/x.woff2)} /* fonts.googleapis.com */ a{font-family:X}');
ok('a @font-face loading from elsewhere stays, for the check to refuse', mixed.css.includes('evil.example') && !validateCommunityCss(mixed.css).ok, mixed.css);
ok('a quoted font in the font shorthand gets its match', swapWebFonts(imp + 'a{font:16px "Lora"}').css.includes('a{font:16px "Lora", Georgia'), swapWebFonts(imp + 'a{font:16px "Lora"}').css);
ok('a list going on only to an unknown font gets the match last', swapWebFonts(imp + 'a{font-family:Lora,Missing}').css.includes('a{font-family:Lora,Missing, Georgia'), swapWebFonts(imp + 'a{font-family:Lora,Missing}').css);
const huge = imp + 'a{font-family:Lora}' + 'b{color:red}'.repeat(15_000);
const t0 = Date.now();
ok('more than a theme may hold is not worked on (the check refuses it)', swapWebFonts(huge).css === huge && Date.now() - t0 < 200);
const many2 = '@import url(https://fonts.googleapis.com/css2?' + Array.from({ length: 300 }, (_, n) => `family=F${n}`).join('&') + ');' + Array.from({ length: 300 }, (_, n) => `.c${n}{font-family:Q${n},serif}`).join('');
const t1 = Date.now();
swapWebFonts(many2);
ok('many fonts and many lists stay quick', Date.now() - t1 < 300, Date.now() - t1);

// Codex's second look
ok('"serif" in quotes is a font name, not the generic family', swapWebFonts(imp + 'a{font-family:Lora,"serif"}').css.includes('a{font-family:Lora,"serif", Georgia'), swapWebFonts(imp + 'a{font-family:Lora,"serif"}').css);
const local = '@import url(https://fonts.googleapis.com/css2?family=Lora);@font-face{font-family:X;src:local("url(https://fonts.gstatic.com/x)")}a{font-family:Lora}';
ok('a local font face that only mentions Google in a string stays', swapWebFonts(local).css.includes('@font-face{font-family:X'), swapWebFonts(local).css);
ok('a comment beside a name does not stop the match', swapWebFonts(imp + 'a{font-family:Lora/*keep*/}').swapped.length === 1, swapWebFonts(imp + 'a{font-family:Lora/*keep*/}').css);
const open = 'fonts.googleapis.com' + '/*a'.repeat(20_000);
const t2 = Date.now();
swapWebFonts(open);
ok('an unfinished comment does not make it slow', Date.now() - t2 < 150, Date.now() - t2);

// what the maker is told
ok('the note names the fonts and says it may look different', /Fredoka is shown with a similar font/.test(webFontNote(a.swapped)) && /look a little different/.test(webFontNote(a.swapped)));
ok('...and lists several properly', /Lora, Playfair Display and Caveat are/.test(webFontNote([{ font: 'Lora', instead: 'x' }, { font: 'Playfair Display', instead: 'x' }, { font: 'Caveat', instead: 'x' }])));

if (fails) process.exit(1);
