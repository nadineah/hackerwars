/**
 * Designs' JavaScript in the panel (docs/spec-javascript.md):
 * - the "Interactive Effects" box beside Allow Artwork (ticked unless the user unticked it for this website: unticked,
 *   no new script is written here; scripts a theme already has are untouched, as artwork is by Allow Artwork);
 * - the setup card, once: what scripts can do, and Chrome's own "Allow User Scripts" switch;
 * - the approval dialog, for every new or changed script: nothing runs before "Save and Enable JavaScript";
 * - Settings' JavaScript section; the switch for one theme's script is in the Permissions menu (Advanced), and a
 *   theme's row offers "Turn on JavaScript" for a script that is off.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Design } from '../shared/types';
import { addressesIn, scriptHash } from '../shared/script';
import { mutate } from './mutate';
import { scriptPageHtml, type ScriptPage } from '../shared/scriptPage';

// ---- what is remembered on this device (the panel works without storage: everything then stays at its default)
const read = <T,>(key: string, or: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? or : (JSON.parse(v) as T);
  } catch {
    return or;
  }
};
const write = (key: string, v: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* not remembered */
  }
};
const OFF_SITES = 'ww.js.offSites';
const SITE_CODE = 'ww.js.siteCode';

/** Is Interactive Effects ticked for this website? (It is unless the user unticked it there.) */
export const interactiveOn = (host: string | undefined): boolean => !host || !read<string[]>(OFF_SITES, []).includes(host);
const setInteractive = (host: string, on: boolean): void => write(OFF_SITES, [...read<string[]>(OFF_SITES, []).filter((h) => h !== host), ...(on ? [] : [host])].slice(-500));

/** Is "Use site's own code" ticked for this website? (It is not unless the user ticked it there.) */
export const siteCodeOn = (host: string | undefined): boolean => !!host && read<string[]>(SITE_CODE, []).includes(host) && interactiveOn(host);
const setSiteCode = (host: string, on: boolean): void => write(SITE_CODE, [...read<string[]>(SITE_CODE, []).filter((h) => h !== host), ...(on ? [host] : [])].slice(-500));
const SITE_CODE_WARNING = 'Use site’s own code?\n\nA script normally works on the page’s elements only. With this ticked, a script that needs it may run inside this website’s own code: it can then use everything the site itself can, including what the site keeps in memory and the site’s own actions. It is more powerful and carries more risk. You still approve every script before it runs.';

/** Can Chrome run user scripts now? With "Allow User Scripts" off, the API is not there at all. */
export async function scriptsAllowed(): Promise<boolean> {
  try {
    await (chrome as unknown as { userScripts: { getScripts(): Promise<unknown> } }).userScripts.getScripts();
    return true;
  } catch {
    return false;
  }
}

/** Chrome's page for this extension, where "Allow User Scripts" is. */
const openChromeSwitch = (): void => void chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });

/** True once Chrome lets user scripts run: asked now, and again whenever the panel is looked at (the user comes back from Chrome's page). */
function useScriptsAllowed(): boolean | null {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const ask = () => void scriptsAllowed().then((ok) => live && setAllowed(ok));
    ask();
    const timer = setInterval(ask, 2000);
    window.addEventListener('focus', ask);
    document.addEventListener('visibilitychange', ask);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', ask);
      document.removeEventListener('visibilitychange', ask);
    };
  }, []);
  return allowed;
}

const RISKS = 'A script is JavaScript that runs on this website for you. It can read what is on the page, change the page and use the network, as the website itself can. While Web Whimsy works on your request it may try the script on that page; it is kept only when you approve it. Web Whimsy cannot guarantee that a script is safe.';

/** The same, in a line, for the approval dialog (owner, 2026-12-26: the dialog "has to be much more concise"). */
const RISKS_SHORT = 'A script can read and change this page and use the network. Web Whimsy cannot guarantee that it is safe.';

/** The boxes beside Allow Artwork: Interactive Effects, and in Advanced "Use site's own code" (unticked until the user ticks it for this website). */
export function InteractiveCheck({ host, disabled, advanced, onChange }: { host: string | undefined; disabled?: boolean; advanced?: boolean; onChange?: () => void }) {
  const [on, setOn] = useState(() => interactiveOn(host));
  const [site, setSite] = useState(() => siteCodeOn(host));
  useEffect(() => {
    setOn(interactiveOn(host));
    setSite(siteCodeOn(host));
  }, [host]);
  return (
    <span className="js-checks">
    <label className="art-check" title="Lets Web Whimsy write JavaScript for this website when a request needs it (something that reacts to typing, clicks, scrolling or time). You approve every script before it runs.">
      <input
        type="checkbox"
        checked={on}
        disabled={disabled || !host}
        onChange={(e) => {
          if (!host) return;
          setInteractive(host, e.target.checked);
          setOn(e.target.checked);
          setSite(siteCodeOn(host));
          onChange?.();
        }}
      />
      <span>Interactive Effects</span>
    </label>
    {advanced && on && (
      <label className="art-check js-sub" title="Lets a script run inside this website’s own code when it needs to (the site’s own functions and data). More powerful, more risk. Unticked, scripts work on the page’s elements only.">
        <input
          type="checkbox"
          checked={site}
          disabled={disabled || !host}
          onChange={(e) => {
            if (!host) return;
            if (e.target.checked && !window.confirm(SITE_CODE_WARNING)) return;
            setSiteCode(host, e.target.checked);
            setSite(e.target.checked);
            onChange?.();
          }}
        />
        <span>Use site&rsquo;s own code</span>
      </label>
    )}
    </span>
  );
}

/**
 * Advanced mode: the three permissions in one menu, on the row where Simplified shows the two tick boxes. Its button says what is on, so nothing is
 * out of sight that matters; the menu opens upwards (it sits just above the message box).
 */
export function PermissionsMenu({ host, disabled, artwork, artworkCan, artworkWhy, setArtwork, design, flash = () => undefined }: { host: string | undefined; disabled?: boolean; artwork: boolean; artworkCan: boolean; artworkWhy: string; setArtwork: (on: boolean) => void; design?: Design | null; flash?: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [, redraw] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const left = () => setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    // (heard on the way down: a part of the panel that stops the press for itself still closes the menu)
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    // (a press on the web page beside the panel never reaches the panel: it only loses the keyboard)
    window.addEventListener('blur', left);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('blur', left);
    };
  }, [open]);
  // the open theme's own script: switched off here, its look stays
  const hasScript = !!design?.script?.code;
  const scriptOff = !!design?.script?.off;
  const on = [artwork && artworkCan ? 'Artwork' : '', interactiveOn(host) ? 'Effects' : '', siteCodeOn(host) ? 'Site code' : '', hasScript && scriptOff ? 'script off' : ''].filter(Boolean);
  return (
    <div className="perms" ref={box}>
      <span className="hint">Permissions</span>
      <button type="button" className="perms-btn" aria-haspopup="true" aria-expanded={open} title="What the AI may use for this website: painted artwork, JavaScript, and the site’s own code" onClick={() => setOpen((o) => !o)}>
        <span className="perms-now">{on.length ? on.join(', ') : 'None'}</span>
        <span aria-hidden="true" className="perms-caret">▾</span>
      </button>
      {open && (
        <div className="perms-menu" role="group" aria-label="Permissions">
          <label className="art-check" title={artworkCan ? 'Allows the generation of raster artwork, such as detailed illustrations and background images. May use additional credits. Vector graphics remain available when disabled.' : artworkWhy}>
            <input type="checkbox" checked={artwork && artworkCan} disabled={disabled || !artworkCan} onChange={(e) => setArtwork(e.target.checked)} />
            <span>Allow Artwork</span>
          </label>
          <InteractiveCheck host={host} disabled={disabled} advanced onChange={() => redraw((n) => n + 1)} />
          {hasScript && design && (
            <button
              type="button"
              role="switch"
              aria-checked={scriptOff}
              className={scriptOff ? 'perms-switch on' : 'perms-switch'}
              disabled={disabled}
              title="Stops the script of the theme that is open here. Its look stays. Other themes are not changed."
              onClick={() =>
                void mutate(design.host, { action: 'scriptOff', id: design.id, off: !scriptOff })
                  .then(() => flash(scriptOff ? 'This theme’s script is on again' : 'This theme’s script is off; its look stays'))
                  .catch((e) => flash(e instanceof Error ? e.message : 'That did not work.'))
              }
            >
              <span className="ed-switch" aria-hidden="true" />
              Turn off this theme’s script
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Shown under a reply that could not do part of the request because Chrome does not let user scripts run yet. When
 * the user has turned the switch on, what is approved is registered and `onReady` carries on with the request.
 */
export function ScriptSetup({ onReady, onDismiss }: { onReady: () => void; onDismiss: () => void }) {
  const allowed = useScriptsAllowed();
  const [went, setWent] = useState(false);
  // (seen off while this card was shown: only then does turning it on carry on by itself)
  const sawOff = useRef(false);
  if (allowed === false) sawOff.current = true;
  const go = useCallback(() => {
    setWent(true);
    void mutate('', { action: 'scriptsSync' }).catch(() => undefined);
    onReady();
  }, [onReady]);
  useEffect(() => {
    if (allowed && !went && sawOff.current) go();
  }, [allowed, went, go]);
  if (went || allowed === null) return null;
  if (allowed) {
    return (
      <div className="js-card" role="group" aria-label="Interactive Effects are on">
        <strong>Interactive Effects are on now</strong>
        <p>The part of your request that was waiting for it can be added.</p>
        <div className="js-actions">
          <button className="primary" onClick={go}>Continue</button>
          <button onClick={onDismiss}>No thanks</button>
        </div>
      </div>
    );
  }
  return (
    <div className="js-card" role="group" aria-label="Turn on Interactive Effects">
      <strong>This needs Interactive Effects</strong>
      <p>{RISKS}</p>
      <p>Chrome asks you to allow this once, in its own settings:</p>
      <ol>
        <li>Press the button below. Chrome opens Web Whimsy&rsquo;s page.</li>
        <li>Turn on <b>Allow User Scripts</b>.</li>
        <li>Come back here. Your request carries on by itself.</li>
      </ol>
      <div className="js-actions">
        <button className="primary" onClick={openChromeSwitch}>Open Chrome&rsquo;s settings</button>
        <button onClick={onDismiss}>No thanks</button>
      </div>
    </div>
  );
}

/** The design here whose script waits for approval: its text's fingerprint is none of those the user approved. */
async function waiting(designs: Design[], host: string | undefined): Promise<{ design: Design; hash: string } | null> {
  for (const d of designs) {
    if (d.host !== host || !d.enabled || !d.script?.code || d.script.off) continue;
    const hash = await scriptHash(d.script.code, d.script.siteCode);
    if (!d.script.approved?.includes(hash)) return { design: d, hash };
  }
  return null;
}

/** Opens the whole script in a tab of its own, on Web Whimsy's page for reading one (shared/scriptPage.ts). */
export const openScript = (code: string, about: Omit<ScriptPage, 'code'> = {}): void => void chrome.tabs.create({ url: URL.createObjectURL(new Blob([scriptPageHtml({ code, ...about })], { type: 'text/html;charset=utf-8' })) });

/**
 * The approval dialog: shown whenever a theme that is on here has a script whose exact text was not approved yet (a
 * new script, a changed one, one that came with an installed theme). Cancel leaves the theme's look as it is and sets
 * the script aside (switched off); "Turn on JavaScript" on the theme's row brings the question back.
 */
export function ScriptApproval({ designs, host, flash, hold }: { designs: Design[]; host: string | undefined; flash: (text: string) => void; /** A turn is running: the AI is still trying and changing the script, and the user is asked when it has ended. */ hold?: boolean }) {
  const [ask, setAsk] = useState<{ design: Design; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = useScriptsAllowed();
  useEffect(() => {
    let live = true;
    void waiting(designs, host).then((w) => live && setAsk(w));
    return () => {
      live = false;
    };
  }, [designs, host]);
  const approve = useCallback(async () => {
    if (!ask) return;
    setBusy(true);
    try {
      await mutate(ask.design.host, { action: 'scriptApprove', id: ask.design.id, hash: ask.hash });
    } catch (e) {
      flash(e instanceof Error ? e.message : 'The script could not be approved.');
    } finally {
      setBusy(false);
    }
  }, [ask, flash]);
  if (!ask || hold) return null;
  const s = ask.design.script!;
  const addresses = addressesIn(s.code);
  // (a theme from the library may be for part of a website only: its script runs there, not on every page)
  const part = ask.design.community?.pathScope;
  const where = ask.design.scope === 'page' ? `${ask.design.host}${ask.design.path ?? ''} (this page only)` : part && part.mode !== 'all' ? `${ask.design.host} (${part.mode === 'prefix' ? 'pages under' : 'only'} ${part.paths.join(', ')})` : `${ask.design.host} (every page)`;
  // (a script that takes the place of one the user approved before: the dialog says what this change does)
  const changed = !!s.approved?.length && !!s.change;
  return (
    <div className="js-dialog-back" role="presentation">
      <div className="js-dialog" role="dialog" aria-modal="true" aria-labelledby="js-dialog-title">
        <h2 id="js-dialog-title">{changed ? 'Approve the changed script?' : 'Approve this script?'}</h2>
        <p className="js-what">
          <b>{changed ? 'What changed: ' : 'What it does: '}</b>
          {(changed ? s.change : s.about) || 'The AI gave no description. Read the script before approving it.'}
        </p>
        <p className="js-risk">
          Runs on {where}
          {s.siteCode ? ', inside the site’s own code (it can use everything the website itself can)' : ''}.{addresses.length ? ` Web addresses in it: ${addresses.join(', ')}.` : ''} {RISKS_SHORT}{' '}
          <button className="link" onClick={() => openScript(s.code, { title: ask.design.name, about: s.about, reviewed: !!ask.design.community })}>Read the script</button>
        </p>
        {/* (Chrome's own switch first: a script approved while it is off would not run, and nothing would say why.
            The panel asks Chrome every two seconds, so the button changes by itself when the person comes back) */}
        {allowed === false && (
          <ol className="js-steps">
            <li>Press <b>Open Chrome&rsquo;s settings</b> and turn on <b>Allow User Scripts</b>. Chrome asks this once.</li>
            <li>Come back here and press <b>Save and Enable JavaScript</b>.</li>
          </ol>
        )}
        <div className="js-actions">
          {allowed === false ? (
            <button className="primary" onClick={openChromeSwitch}>Open Chrome&rsquo;s settings</button>
          ) : (
            <button className="primary" disabled={busy || allowed === null} onClick={() => void approve()}>Save and Enable JavaScript</button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              // set aside (switched off): it does not run and is not asked about again until the theme's row turns it on
              setAsk(null);
              void mutate(ask.design.host, { action: 'scriptOff', id: ask.design.id, off: true })
                .then(() => flash('The script was not turned on. The theme’s look is unchanged; you can turn the script on from This site.'))
                .catch(() => undefined);
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** On a theme that has a script, when Settings asks for it: turns the script off (the look stays) or on again. */
export function ScriptOffButton({ design, flash = () => undefined, className }: { design: Design; flash?: (text: string) => void; className?: string }) {
  const off = !!design.script?.off;
  // (only for a script that is off, so that one set aside can be turned on from the theme's row, in Simplified too;
  // switching one off is in the Permissions menu, Advanced)
  if (!design.script?.code || !off) return null;
  return (
    <button
      type="button"
      className={className}
      title={off ? 'The script of this theme is off; its look is on.' : 'Stops this theme’s script. Its look stays.'}
      onClick={() =>
        void mutate(design.host, { action: 'scriptOff', id: design.id, off: !off })
          .then(() => flash(off ? 'JavaScript is on for this theme' : 'JavaScript is off for this theme; its look stays'))
          .catch((e) => flash(e instanceof Error ? e.message : 'That did not work.'))
      }
    >
      {off ? 'Turn on JavaScript' : 'Turn off JavaScript'}
    </button>
  );
}

/** Turns one theme's script off (its look stays) or on again: the Library row's menu. */
export const setScriptOff = (design: Design, off: boolean): Promise<unknown> => mutate(design.host, { action: 'scriptOff', id: design.id, off });

/** Settings: JavaScript. */
export function ScriptSettings() {
  const allowed = useScriptsAllowed();
  return (
    <section className="set-card" aria-labelledby="set-javascript">
      <div className="set-head">
        <h2 id="set-javascript">JavaScript (Interactive Effects)</h2>
      </div>
      <p className="hint">{RISKS}</p>
      <p className="hint">
        {allowed === null ? 'Checking Chrome…' : allowed ? 'Chrome lets Web Whimsy run scripts (Allow User Scripts is on). Turn it off there to stop every script at once.' : 'Chrome does not let Web Whimsy run scripts: Allow User Scripts is off. Themes keep their look; their scripts do not run.'}
      </p>
      <p>
        <button onClick={openChromeSwitch}>Open Chrome&rsquo;s settings</button>
      </p>
      <p className="hint">To stop one theme’s script and keep its look: open the theme’s chat in Advanced mode, then Permissions, then “Turn off this theme’s script”.</p>
    </section>
  );
}
