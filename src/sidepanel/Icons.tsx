import type { ReactNode, SVGProps } from 'react';

/** A small line-icon set (24x24 grid, 1.8 stroke) so the panel needs no icon font or image files. */
const Base = ({ children, size = 20, ...p }: { children: ReactNode; size?: number } & Omit<SVGProps<SVGSVGElement>, 'children' | 'ref'>) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...p}>
    {children}
  </svg>
);

type P = { size?: number; className?: string };

/** A closed padlock: something that comes with a plan. */
export const LockIcon = (p: P) => (
  <Base {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Base>
);
/** Bars of a chart: the admin dashboard (the website's header). */
export const ChartIcon = (p: P) => (
  <Base {...p}>
    <path d="M4 20h16" />
    <path d="M7 20v-6M12 20V6M17 20v-9" />
  </Base>
);
export const ChatIcon = (p: P) => (
  <Base {...p}>
    <path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
  </Base>
);
export const PageIcon = (p: P) => (
  <Base {...p}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4" />
  </Base>
);
/** "library-big" from Lucide (https://lucide.dev), ISC licence. See THIRD_PARTY_NOTICES.md. */
export const LibraryIcon = (p: P) => (
  <Base {...p} strokeWidth={2}>
    <rect width="8" height="18" x="3" y="3" rx="1" />
    <path d="M7 3v18" />
    <path d="M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z" />
  </Base>
);
export const HistoryIcon = (p: P) => (
  <Base {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
    <path d="M3.5 3.8v4.7h4.7M12 7.5V12l3 2" />
  </Base>
);
export const SearchIcon = (p: P) => (
  <Base {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.3-4.3" />
  </Base>
);
export const GearIcon = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Base>
);
export const MoreIcon = (p: P) => (
  <Base {...p} fill="currentColor" stroke="none">
    <circle cx="12" cy="5" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="12" cy="19" r="1.8" />
  </Base>
);
export const CheckIcon = (p: P) => (
  <Base {...p} strokeWidth={2.4}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Base>
);
export const ArrowRightIcon = (p: P) => (
  <Base {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Base>
);
export const TrashIcon = (p: P) => (
  <Base {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Base>
);
export const CalendarIcon = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M8 3v4M16 3v4M3.5 10h17M8 14h.01M12 14h.01M16 14h.01M8 17.2h.01M12 17.2h.01" />
  </Base>
);
export const EyeIcon = (p: P) => (
  <Base {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Base>
);

/** Pick mode: clicking the page selects an element. */
export const CrosshairIcon = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
  </Base>
);

/** Use page: the ordinary mouse pointer. */
export const PointerIcon = (p: P) => (
  <Base {...p}>
    <path d="M6 3l12 6.5-5.2 1.6L10.6 17z" />
    <path d="M13 12l5 6" />
  </Base>
);

export const EyeOffIcon = (p: P) => (
  <Base {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
    <path d="M4 4l16 16" />
  </Base>
);
export const CameraIcon = (p: P) => (
  <Base {...p}>
    <path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Base>
);
export const ImageIcon = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m4 18 5-5 3.5 3.5L15 14l5 5" />
  </Base>
);
export const PlusIcon = (p: P) => (
  <Base {...p}>
    <path d="M12 5v14M5 12h14" />
  </Base>
);
export const StopIcon = (p: P) => (
  <Base {...p} fill="currentColor" stroke="none">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </Base>
);
export const PaperclipIcon = (p: P) => (
  <Base {...p}>
    <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.5a1.8 1.8 0 0 1-2.6-2.6l7.9-7.8" />
  </Base>
);
export const ScissorsIcon = (p: P) => (
  <Base {...p}>
    <circle cx="6" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" />
  </Base>
);
export const ArrowLeftIcon = (p: P) => (
  <Base {...p}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Base>
);
export const FileIcon = (p: P) => (
  <Base {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Base>
);
export const PencilIcon = (p: P) => (
  <Base {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path d="M13.5 6.5l4 4" />
  </Base>
);
export const UndoIcon = (p: P) => (
  <Base {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Base>
);
export const RedoIcon = (p: P) => (
  <Base {...p}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Base>
);
export const ChevronIcon = (p: P) => (
  <Base {...p}>
    <path d="m9 6 6 6-6 6" />
  </Base>
);
export const SparkleIcon = (p: P) => (
  <Base {...p}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5" />
  </Base>
);
/** Small glyphs for the element tree. */
export const KindIcon = ({ kind, size = 15 }: { kind: string; size?: number }) => {
  const paths: Record<string, JSX.Element> = {
    image: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m7 15 3-3 2 2 3-4 3 5" /></>,
    video: <><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5Z" /></>,
    link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
    button: <><path d="M9 4l10 6.5-4.5 1.2L12 16Z" /><path d="M14.5 11.7 18 16" /><path d="M4 9h2M5 4.5l1.5 1.5M4.5 14l1.5-1.5" /></>,
    field: <path d="M3 19h18M12 5v10M9.5 5h5M9.5 15h5" />,
    heading: <path d="M6 4v16M18 4v16M6 12h12" />,
    text: <path d="M4 6h16M4 12h16M4 18h10" />,
    list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
    section: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><rect x="3" y="12" width="8" height="8" rx="1.5" /><rect x="14" y="12" width="7" height="8" rx="1.5" /></>,
    decoration: <path d="M12 3l2.2 5.6L20 9.5l-4.4 3.9L17 19l-5-3-5 3 1.4-5.6L4 9.5l5.8-.9Z" />,
    page: <><path d="M6 3h9l4 4v14H6Z" /><path d="M15 3v4h4" /></>,
    box: <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />,
  };
  return <Base size={size}>{paths[kind] ?? paths.box}</Base>;
};
/** An i in a circle: a note to read (Ultra's word about tokens). */
export const InfoIcon = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 7.5h.01" />
  </Base>
);
/** A painter's palette: Match my aesthetic (guided creation). */
export const PaletteIcon = (p: P) => (
  <Base {...p}>
    <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.9-.9 1.9-1.9 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.9 1.9-1.9H17a3.5 3.5 0 0 0 3.5-3.5c0-3.9-3.8-7.1-8.5-7.1Z" />
    <circle cx="7.6" cy="12" r="1" />
    <circle cx="9.6" cy="8" r="1" />
    <circle cx="14" cy="7.4" r="1" />
  </Base>
);
/** A page in panels: Improve my experience (guided creation). */
export const LayoutIcon = (p: P) => (
  <Base {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M3.5 10h17M10 10v9.5" />
  </Base>
);
/** A paw print: Add my pet (guided creation). */
export const PawIcon = (p: P) => (
  <Base {...p}>
    <ellipse cx="5.4" cy="11.2" rx="1.5" ry="2" />
    <ellipse cx="9.4" cy="6.4" rx="1.6" ry="2.1" />
    <ellipse cx="14.6" cy="6.4" rx="1.6" ry="2.1" />
    <ellipse cx="18.6" cy="11.2" rx="1.5" ry="2" />
    <path d="M12 12.2c-2.6 0-5 2.7-5 5 0 1.4 1 2.3 2.3 2.3 1 0 1.7-.6 2.7-.6s1.7.6 2.7.6c1.3 0 2.3-.9 2.3-2.3 0-2.3-2.4-5-5-5Z" />
  </Base>
);
/** A cross: close. */
export const CloseIcon = (p: P) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Base>
);
