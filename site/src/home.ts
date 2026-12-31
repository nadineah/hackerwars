import { $ } from './home/dom';
import { resetMake, setUpFeatures } from './home/features';
import { enlarge, setUpLightbox } from './home/lightbox';
import { buildCards, prepare, wear } from './home/mock';
import { setUpPanel } from './home/panel';
import { THEMES } from './home/themes';

// ---- the demonstration
buildCards(enlarge);
wear(null, true);
setUpLightbox();
setUpPanel();
setUpFeatures();
$('p-over').addEventListener('click', resetMake);
// the first idea is fetched when there is time to; another when someone is about to pick it
const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1200));
addEventListener('load', () => idle(() => void prepare(THEMES[0], true)));
$('panel').addEventListener('pointerover', (e) => {
  const at = (e.target as Element).closest('.idea, .p-tile, .p-item');
  const name = at?.textContent ?? '';
  const t = THEMES.find((x) => name.includes(x.prompt) || name.includes(x.name));
  if (t) void prepare(t, true);
});

// ---- the panel, shown or hidden
function showPanel(yes: boolean): void {
  $('panel').hidden = !yes;
  $('stage').classList.toggle('closed', !yes);
  const b = $('panel-toggle');
  b.setAttribute('aria-expanded', String(yes));
  b.title = yes ? 'Hide Web Whimsy' : 'Show Web Whimsy';
  b.setAttribute('aria-label', b.title);
}
$('panel-toggle').addEventListener('click', () => showPanel($('panel').hidden));
$('panel-close').addEventListener('click', () => {
  showPanel(false);
  $('panel-toggle').focus();
});

// ---- the waitlist
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  const button = $<HTMLButtonElement>('join-send');
  button.disabled = true;
  void fetch('/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: $<HTMLInputElement>('join-email').value }) })
    .then((r) => {
      $('join-note').textContent = r.ok ? 'You’re on the list. We’ll email you when it’s your turn.' : r.status === 400 ? 'Check your email address and try again.' : 'We couldn’t add you to the list. Please try again later.';
      if (r.ok) $('join').hidden = true;
    })
    .catch(() => void ($('join-note').textContent = 'That didn’t work. Check your connection and try again.'))
    .finally(() => void (button.disabled = false));
});
