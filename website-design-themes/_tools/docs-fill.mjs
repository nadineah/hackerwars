// Fills the test document (bench-out/flows/doc.txt, in the hidden checks' own account) with made-up writing, so themes are
// checked and pictured on a document with headings, lists, a link and a table. Everything already in it is replaced:
// the whole page is selected and the sample is pasted over it as formatted text (as from a web page), which Docs turns
// into its own headings, lists and table. (Typed key by key, Docs' shortcuts and line breaks raced and landed on the
// wrong lines.)   node docs-fill.mjs
import { launch, sleep } from './cdp.mjs';
import { SWEEP_PROFILE, TEST_DOC } from './inject.mjs';

if (!TEST_DOC) throw new Error('No test document (bench-out/flows/doc.txt)');
const TITLE = 'Garden Club Newsletter';
const HTML = `<h1>Spring Garden Club Newsletter</h1>
<p>Welcome back, friends! The tulips are up, the robins are loud, and the seed swap is this Saturday morning at the community hall. Bring a jar of your favourite seeds and a story about where they came from.</p>
<h2>What to plant this month</h2>
<ul><li>Sweet peas along the fence, in a sunny spot</li><li>Lettuce and radishes, a short row every two weeks</li><li>Marigolds between the tomatoes to keep the pests away</li></ul>
<h2>Seed swap checklist</h2>
<ol><li>Label every packet with the plant and the year</li><li>Bring envelopes for the seeds you take home</li><li>Sign up for a table at the door</li></ol>
<h2>Who brings what</h2>
<table><tr><th>Table</th><th>Seeds</th><th>Volunteer</th></tr><tr><td>1</td><td>Tomatoes and peppers</td><td>Rosa</td></tr><tr><td>2</td><td>Herbs and flowers</td><td>Sam</td></tr><tr><td>3</td><td>Beans and squash</td><td>Priya</td></tr></table>
<h2>A note from the potting shed</h2>
<p>Our <b>new compost bins</b> arrived this week, thanks to the bake sale. <i>Please</i> keep the lids closed so the raccoons stay out. Read more about <a href="https://example.com/compost">composting at home</a> on the club website.</p>
<p>See you in the garden!</p>`;

const b = await launch({ headless: true, width: 1440, height: 900, profile: SWEEP_PROFILE });
const { page } = b;
const keyCombo = async (key, code, vk, modifiers) => {
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(500);
};
const clickAt = async (x, y) => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  await sleep(700);
};
try {
  await page.goto(TEST_DOC, 7000);
  // the title, if it is not already the sample's
  const title = await page.eval(`(() => { const e = document.querySelector('.docs-title-input'); if (!e || e.value === ${JSON.stringify(TITLE)}) return null; const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
  if (title) {
    await clickAt(title.x, title.y);
    await keyCombo('a', 'KeyA', 65, 2);
    await page.send('Input.insertText', { text: TITLE });
    await keyCombo('Escape', 'Escape', 27, 0);
  }
  await clickAt(700, 260);
  const typing = await page.eval(`!!document.activeElement?.classList?.contains('docs-texteventtarget-iframe')`);
  if (!typing) throw new Error('The document did not take the keyboard');
  await keyCombo('a', 'KeyA', 65, 2);
  // emptied, and back to plain "Normal text" (a paste takes the style of the paragraph it lands in)
  await keyCombo('Delete', 'Delete', 46, 0);
  await keyCombo('0', 'Digit0', 48, 3);
  await keyCombo('\\', 'Backslash', 220, 2);
  // paste the sample over everything, as formatted text
  const pasted = await page.eval(`(() => {
    const frame = document.querySelector('.docs-texteventtarget-iframe');
    const target = frame?.contentDocument?.querySelector('[contenteditable]') || frame?.contentDocument?.body;
    if (!target) return 'no target';
    const dt = new DataTransfer();
    dt.setData('text/html', ${JSON.stringify(HTML)});
    dt.setData('text/plain', ${JSON.stringify(HTML.replace(/<[^>]+>/g, ' '))});
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return 'pasted';
  })()`);
  console.log(pasted);
  await sleep(4000);
} finally {
  await b.close();
}
