/**
 * Guided creation in the panel (docs/spec-guided-creation.md): the four cards a new theme starts from, and the
 * screens each card opens in place of the chat. What the answers come to is written in guidePrompt.ts; sending it is the
 * chat's own business (App.tsx), so a guided request is made, shown, stopped and retried like a typed one.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckIcon, CloseIcon, ImageIcon, LayoutIcon, PaletteIcon, PawIcon } from './Icons';
import { toAttachment, type Attachment } from './useAttachments';
import {
  AESTHETICS,
  buttonChoices,
  cardOf,
  COLORS,
  createNeeds,
  DETAILS,
  firstScreenNeeds,
  GOALS,
  GUIDE_CARDS,
  improveExample,
  LOOKS,
  MAX_MORE,
  MAX_OWN_STYLE,
  MAX_PET_NAME,
  needsWords,
  PET_PARTS,
  PET_STYLES,
  PET_TRAITS,
  PHOTO_LOVES,
  PHOTO_STYLES,
  type Choice,
  type GuideAnswers,
  type GuideKind,
} from './guidePrompt';

export type Answers = GuideAnswers<Attachment>;

const ICONS: Record<GuideKind, (p: { size?: number }) => ReactNode> = { aesthetic: PaletteIcon, photo: ImageIcon, improve: LayoutIcon, pet: PawIcon };

/** The four ways to start, two by two (one below the other in a very narrow panel). */
export function GuideCards({ onOpen }: { onOpen: (kind: GuideKind) => void }) {
  return (
    <div className="guide-cards">
      {GUIDE_CARDS.map((c) => {
        const Icon = ICONS[c.kind];
        return (
          <button key={c.kind} type="button" className="guide-card" data-guide={c.kind} onClick={() => onOpen(c.kind)}>
            <span className="guide-card-icon"><Icon size={20} /></span>
            <span className="guide-card-title">{c.title}</span>
            <span className="guide-card-about">{c.about}</span>
          </button>
        );
      })}
    </div>
  );
}

const toggled = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Chips to tick: any number of them, or (`one`) exactly one. */
function Chips({ label, choices, value, onToggle, one }: { label: string; choices: readonly Choice[]; value: readonly string[]; onToggle: (id: string) => void; one?: boolean }) {
  return (
    <div className="guide-chips" role={one ? 'radiogroup' : 'group'} aria-label={label}>
      {choices.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" className={on ? 'guide-chip on' : 'guide-chip'} {...(one ? { role: 'radio', 'aria-checked': on } : { 'aria-pressed': on })} onClick={() => onToggle(c.id)}>
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

/** Choices that need a line of explanation: one below the other, each with a tick box. */
function Rows({ label, choices, value, onToggle }: { label: string; choices: readonly Choice[]; value: readonly string[]; onToggle: (id: string) => void }) {
  return (
    <div className="guide-rows" role="group" aria-label={label}>
      {choices.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" className={on ? 'guide-row on' : 'guide-row'} aria-pressed={on} onClick={() => onToggle(c.id)}>
            <span className="guide-row-text">
              <strong>{c.label}</strong>
              {c.about && <span>{c.about}</span>}
            </span>
            <span className="guide-tick" aria-hidden="true">{on && <CheckIcon size={14} />}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The artistic style, chosen by picture: each card shows the same subject drawn in that style (pictures that come
 * with the extension; none is ever sent to the AI). `own`: the person's own picture, shown for "Match the original".
 */
export function StylePicker({ set, label, styles, value, onChange, own }: { set: 'photo' | 'pet'; label: string; styles: readonly Choice[]; value: string; onChange: (id: string) => void; own?: string }) {
  return (
    <div className="guide-styles" role="radiogroup" aria-label={label}>
      {styles.map((s) => {
        const on = s.id === value;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={on} className={on ? 'guide-style on' : 'guide-style'} data-style={s.id} onClick={() => onChange(s.id)}>
            <span className="guide-style-pic">
              <img src={s.id === 'original' && own ? own : `styles/${set}-${s.id}.webp`} alt="" draggable={false} loading="lazy" />
              {on && <span className="guide-style-tick" aria-hidden="true"><CheckIcon size={13} /></span>}
            </span>
            <span className="guide-style-name">{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One picture to go with the request: chosen, dropped or pasted here; shown with Replace and Remove once it is in. */
function PictureBox({ title, about, picture, onChange, canRead }: { title: string; about: string; picture: Attachment | null; onChange: (p: Attachment | null) => void; /** The chosen model reads pictures. */ canRead: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/'));
    if (!file) return setProblem('Choose a PNG, JPEG, GIF or WebP image.');
    setReading(true);
    try {
      onChange(await toAttachment(file));
      setProblem(null);
    } catch {
      setProblem('Could not read that image.');
    } finally {
      setReading(false);
    }
  };
  // (pasted anywhere on the screen while it shows: there is one place a picture can go)
  useEffect(() => {
    if (!canRead) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.some((f) => f.type.startsWith('image/'))) return;
      e.preventDefault();
      void take(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead]);
  const choose = () => input.current?.click();
  return (
    <div className="guide-picture">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(e) => {
          void take(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {picture ? (
        <div className="guide-shown">
          <img src={picture.preview} alt="Your image" />
          <div className="guide-shown-actions">
            <button type="button" className="ghost small-btn" onClick={choose}>Replace</button>
            <button type="button" className="ghost small-btn" onClick={() => onChange(null)}>Remove</button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={over ? 'guide-drop over' : 'guide-drop'}
          disabled={!canRead || reading}
          onClick={choose}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void take(Array.from(e.dataTransfer.files));
          }}
        >
          <ImageIcon size={22} />
          <strong>{reading ? 'Reading your image…' : title}</strong>
          <span>{about}</span>
        </button>
      )}
      {!canRead && <p className="guide-need" role="status">The selected model can’t read images. Choose another Designer model.</p>}
      {problem && <p className="guide-need" role="alert">{problem}</p>}
    </div>
  );
}

/** A question with its (optional) note, above what answers it. */
function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="guide-field">
      <div className="guide-label">
        {label}
        {note && <span className="guide-optional"> {note}</span>}
      </div>
      {children}
    </div>
  );
}

const ANY_COLORS = 'Choose colors for me';

/**
 * The screens of one card, in place of the chat until they are closed or the theme is asked for. The answers live
 * with the caller, so going back, closing and coming back all keep them.
 */
export function GuideFlow({
  kind,
  step,
  answers,
  canRead,
  artwork,
  blocked,
  signedOut,
  onStep,
  onChange,
  onClose,
  onCreate,
  onSignIn,
}: {
  kind: GuideKind;
  step: 0 | 1;
  answers: Answers;
  /** The chosen model reads pictures (a picture cannot be added otherwise). */
  canRead: boolean;
  /**
   * Whether this request may paint (Allow Artwork). The photo and pet cards need it, whichever style is picked (owner,
   * 2026-12-31: with it off the pictures quietly came out drawn, whatever style was chosen). `turnOn`: switches it on
   * from here; absent when it cannot be (`why` says what is missing).
   */
  artwork: { on: boolean; turnOn?: () => void; why?: string };
  /** Why nothing can be sent from this page right now, in words; null when it can. */
  blocked: string | null;
  signedOut: boolean;
  onStep: (step: 0 | 1) => void;
  onChange: (change: Partial<Answers>) => void;
  onClose: () => void;
  onCreate: () => void;
  onSignIn: () => void;
}) {
  const card = cardOf(kind);
  const top = useRef<HTMLDivElement>(null);
  const ownColor = useRef<HTMLInputElement>(null);
  // each screen starts at its top, with the keyboard on it
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
    top.current?.focus({ preventScroll: true });
  }, [kind, step]);
  // Esc closes (what was answered is kept)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const a = answers;
  // (a picture card cannot go on with a model that reads no pictures, also when the picture was put in before the model
  // was changed: the request would carry a picture nothing can look at)
  const blind = (kind === 'photo' || kind === 'pet') && !canRead ? 'The selected model can’t read images. Choose another Designer model.' : null;
  const artOff = (kind === 'photo' || kind === 'pet') && !artwork.on;
  const firstNeeds = firstScreenNeeds(kind, a) ?? blind;
  const needs = createNeeds(kind, a) ?? blind ?? (artOff ? 'Turn on Allow Artwork to create this theme.' : null);
  /** Said above the choices of a card that paints, while painting is off, with the way to switch it on. */
  const artNote = artOff ? (
    <div className="guide-art-off" role="status">
      <span>
        <strong>Allow Artwork is off.</strong> {artwork.turnOn ? 'This card makes pictures, so it needs it on.' : (artwork.why ?? 'This card makes pictures, so it needs it on.')}
      </span>
      {artwork.turnOn && (
        <button type="button" className="primary" onClick={artwork.turnOn}>
          Turn on Allow Artwork
        </button>
      )}
    </div>
  ) : null;
  const more = (placeholder: string, rows = 3) => <textarea rows={rows} maxLength={MAX_MORE} value={a.more} placeholder={placeholder} onChange={(e) => onChange({ more: e.target.value })} />;

  let heading = '';
  let sub = '';
  let body: ReactNode = null;
  if (kind === 'aesthetic' && step === 0) {
    heading = 'What’s your aesthetic?';
    sub = 'Choose the styles that feel like you.';
    body = (
      <>
        <Chips label="Styles" choices={AESTHETICS} value={a.styles} onToggle={(id) => onChange({ styles: toggled(a.styles, id) })} />
        <Field label="Another style?" note="(optional)">
          <input type="text" maxLength={MAX_OWN_STYLE} value={a.ownStyle} placeholder="e.g. coastal cottage, celestial, balletcore" onChange={(e) => onChange({ ownStyle: e.target.value })} />
        </Field>
      </>
    );
  } else if (kind === 'aesthetic') {
    heading = 'Add a little personality';
    sub = 'Pick your favorite colors and details.';
    body = (
      <>
        <Field label="Colors you love">
          <div className={a.anyColors ? 'guide-swatches dim' : 'guide-swatches'} role="group" aria-label="Colors you love">
            {COLORS.map((c) => {
              const on = a.colors.includes(c.id);
              return (
                <button key={c.id} type="button" className={on ? 'guide-swatch on' : 'guide-swatch'} style={{ background: c.hex }} aria-label={c.label} aria-pressed={on} title={c.label} data-color={c.id} onClick={() => onChange({ colors: toggled(a.colors, c.id), anyColors: false })}>
                  {on && <CheckIcon size={14} />}
                </button>
              );
            })}
            {/* a colour of their own: the browser's picker; pressed again, it is taken away */}
            <button
              type="button"
              className={a.ownColor ? 'guide-swatch own on' : 'guide-swatch own'}
              style={a.ownColor ? { background: a.ownColor } : undefined}
              aria-label={a.ownColor ? `Your own color ${a.ownColor}: remove` : 'Pick your own color'}
              aria-pressed={!!a.ownColor}
              title={a.ownColor ? 'Remove your own color' : 'Pick your own color'}
              onClick={() => (a.ownColor ? onChange({ ownColor: '' }) : ownColor.current?.click())}
            >
              {a.ownColor ? <CheckIcon size={14} /> : '+'}
            </button>
            <input ref={ownColor} type="color" className="guide-color-input" tabIndex={-1} aria-hidden="true" value={a.ownColor || '#d8a657'} onChange={(e) => onChange({ ownColor: e.target.value, anyColors: false })} />
          </div>
          <Chips label={ANY_COLORS} choices={[{ id: 'any', label: ANY_COLORS }]} value={a.anyColors ? ['any'] : []} onToggle={() => onChange(a.anyColors ? { anyColors: false } : { anyColors: true, colors: [], ownColor: '' })} />
        </Field>
        <Field label="Details you love" note="(optional)">
          <Chips label="Details you love" choices={DETAILS} value={a.details} onToggle={(id) => onChange({ details: toggled(a.details, id) })} />
        </Field>
        {/* (touches offered, so nobody has to think of them: three to tick, or one of their own) */}
        <Field label="Buttons should include…" note="(optional)">
          <Chips label="Buttons should include" choices={buttonChoices(a)} value={a.buttons} onToggle={(id) => onChange({ buttons: toggled(a.buttons, id) })} />
          <input type="text" maxLength={MAX_OWN_STYLE} value={a.ownButtons} placeholder="or type your own, e.g. little acorns" aria-label="Buttons should include: your own" onChange={(e) => onChange({ ownButtons: e.target.value })} />
        </Field>
        <Field label="Anything else?" note="(optional)">{more('What would make this feel like you?', 2)}</Field>
      </>
    );
  } else if (kind === 'photo' && step === 0) {
    heading = 'Bring your inspiration online';
    sub = 'Try a favorite outfit, a sunny windowsill or a painting you love.';
    body = <PictureBox title="Add an inspiration image" about="A photo of your room, artwork, mood board, or anything you love." picture={a.picture} canRead={canRead} onChange={(picture) => onChange({ picture })} />;
  } else if (kind === 'photo') {
    heading = 'How should we bring it to life?';
    body = (
      <>
        <Field label="What do you love about this image?" note="(optional)">
          <Chips label="What do you love about this image?" choices={PHOTO_LOVES} value={a.loves} onToggle={(id) => onChange({ loves: toggled(a.loves, id) })} />
        </Field>
        <Field label="Artistic direction">
          <StylePicker set="photo" label="Artistic direction" styles={PHOTO_STYLES} value={a.photoStyle} own={a.picture?.preview} onChange={(photoStyle) => onChange({ photoStyle })} />
        </Field>
        <Field label="Anything else?" note="(optional)">{more('e.g. Keep the warm light and the plants on my windowsill.')}</Field>
      </>
    );
  } else if (kind === 'improve' && step === 0) {
    heading = 'What would make this site better?';
    sub = 'Pick as many goals as you like.';
    body = <Rows label="What to improve" choices={GOALS} value={a.goals} onToggle={(id) => onChange({ goals: toggled(a.goals, id) })} />;
  } else if (kind === 'improve') {
    heading = 'What would your ideal page look like?';
    sub = 'Tell us what you want to see, change, or do differently.';
    body = (
      <>
        <Field label="Your ideal page" note={needsWords(a) ? '' : '(optional)'}>{more(`e.g. ${improveExample(a)}`, 4)}</Field>
        <Field label="Visual appearance">
          <Chips one label="Visual appearance" choices={LOOKS} value={[a.look]} onToggle={(look) => onChange({ look })} />
        </Field>
      </>
    );
  } else if (step === 0) {
    heading = 'Who’s joining you online?';
    sub = 'Turn a favorite photo into a little companion for your page.';
    body = (
      <>
        <PictureBox title="Add a photo of your pet" about="Pick a clear shot of their face and markings." picture={a.picture} canRead={canRead} onChange={(picture) => onChange({ picture })} />
        <Field label="What’s their name?" note="(optional)">
          <input type="text" maxLength={MAX_PET_NAME} value={a.petName} placeholder="e.g. Mochi" onChange={(e) => onChange({ petName: e.target.value })} />
        </Field>
      </>
    );
  } else {
    heading = 'How should your pet appear?';
    body = (
      <>
        <Field label="Illustration style">
          <StylePicker set="pet" label="Illustration style" styles={PET_STYLES} value={a.petStyle} onChange={(petStyle) => onChange({ petStyle })} />
        </Field>
        <Field label="Make them part of your page">
          <Rows label="Make them part of your page" choices={PET_PARTS} value={a.petParts} onToggle={(id) => onChange({ petParts: toggled(a.petParts, id) })} />
        </Field>
        <Field label="What are they like?" note="(optional)">
          <Chips label="What are they like?" choices={PET_TRAITS} value={a.petTraits} onToggle={(id) => onChange({ petTraits: toggled(a.petTraits, id) })} />
        </Field>
        <Field label="Anything special about them?" note="(optional)">{more('e.g. She loves sleeping, chasing butterflies, and knocking things over.', 2)}</Field>
      </>
    );
  }

  return (
    <section className="guide" aria-label={card.title} data-guide={kind} data-step={step + 1}>
      <header className="guide-head">
        <div className="guide-head-text">
          <h2 className="guide-title">{card.title}</h2>
          <span className="guide-step">{step + 1} of 2 · {card.steps[step]}</span>
        </div>
        <button type="button" className="icon-btn guide-close" aria-label="Close" title="Close (your answers are kept)" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </header>
      <div className="guide-body">
        <div className="guide-intro" ref={top} tabIndex={-1}>
          <h3>{heading}</h3>
          {sub && <p>{sub}</p>}
        </div>
        {step === 1 && artNote}
        {body}
      </div>
      <footer className="guide-foot">
        {step === 0 ? (
          <button type="button" className="primary guide-next" disabled={!!firstNeeds} title={firstNeeds ?? undefined} onClick={() => onStep(1)}>
            Continue
          </button>
        ) : (
          <>
            {/* (what is still missing takes the note's place: the button says why it waits) */}
            <p className={needs ? 'guide-note need' : 'guide-note'} role={needs ? 'status' : undefined}>{needs ?? blocked ?? 'Creating your theme uses AI credits.'}</p>
            <div className="guide-actions">
              <button type="button" className="ghost small-btn guide-back" onClick={() => onStep(0)}>Back</button>
              {signedOut ? (
                <button type="button" className="primary guide-create" onClick={onSignIn}>Sign in to start</button>
              ) : (
                <button type="button" className="primary guide-create" disabled={!!needs || !!blocked} onClick={onCreate}>Create my theme ✦</button>
              )}
            </div>
          </>
        )}
      </footer>
    </section>
  );
}
