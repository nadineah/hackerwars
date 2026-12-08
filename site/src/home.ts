const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- the side panel, restyling the page beside it
const REPLIES: Record<string, string> = {
  dawn: 'Your page is a storybook at sunrise now: cream paper, navy ink and a little gold.',
  berry: 'Strawberries it is! Gingham behind everything, and soft round corners.',
  forest: 'Welcome to the forest. Mind the mushrooms.',
  cloud: 'Fluffy clouds, a rainbow, and a few hearts floating by.',
};
const thread = $('thread');
const ideas = [...document.querySelectorAll<HTMLButtonElement>('.idea')];
const bubble = (text: string, kind: string): HTMLElement => {
  const b = document.createElement('div');
  b.className = `bubble ${kind}`;
  b.textContent = text;
  thread.append(b);
  return b;
};
function again(): void {
  for (const b of thread.querySelectorAll('.bubble')) b.remove();
  $('ask').hidden = false;
  for (const i of ideas) i.hidden = false;
  $('again').hidden = true;
}
for (const idea of ideas)
  idea.addEventListener('click', () => void (async () => {
    $('ask').hidden = true;
    for (const i of ideas) i.hidden = true;
    bubble(idea.textContent ?? '', 'user');
    const thinking = bubble('Weaving magic…', 'assistant thinking');
    await wait(calm ? 200 : 1100);
    const mock = $('mock');
    mock.classList.remove('changing');
    void mock.offsetWidth; // (the sweep starts over)
    mock.classList.add('changing');
    await wait(calm ? 0 : 330);
    mock.dataset.look = idea.dataset.look;
    thinking.className = 'bubble assistant';
    thinking.textContent = REPLIES[idea.dataset.look ?? ''] ?? '';
    $('again').hidden = false;
    $('again').focus({ preventScroll: true });
  })());
$('again').addEventListener('click', again);

// ---- the panel opens and closes, from its own button or the one on the page
function showPanel(on: boolean): void {
  $('panel').hidden = !on;
  $('stage').classList.toggle('closed', !on);
  const b = $('panel-toggle');
  b.setAttribute('aria-expanded', String(on));
  b.title = on ? 'Hide Web Whimsy' : 'Open Web Whimsy';
  b.setAttribute('aria-label', b.title);
}
$('panel-toggle').addEventListener('click', () => showPanel(!!$('panel').hidden));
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
      $('join-note').textContent = r.ok ? 'You’re on the list. We’ll email you when it’s your turn.' : r.status === 400 ? 'That doesn’t look like an email address.' : 'That didn’t work. Try again in a little while.';
      if (r.ok) $('join').hidden = true;
    })
    .catch(() => void ($('join-note').textContent = 'That didn’t work. Check your connection and try again.'))
    .finally(() => void (button.disabled = false));
});
