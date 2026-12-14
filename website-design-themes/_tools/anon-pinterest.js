// Run in a signed-in Pinterest page before a screenshot: the account's profile picture is hidden (its space kept).
// Search results and pins are public; screenshots are public.
(() => {
  let hidden = 0;
  for (const el of document.querySelectorAll('[data-test-id="header-profile"] img, [data-test-id="gestalt-avatar-svg"] img, img[alt="Your profile"]')) {
    el.style.visibility = 'hidden';
    hidden++;
  }
  return { hidden };
})()
