import type { ReactNode, SVGProps } from "react";

/**
 * mdreadr's own glyphs, drawn as one family so that no control looks borrowed:
 * a 16-unit square (the size nearly all of them are shown at), one 1.25 stroke
 * with round ends, straight strokes on the half unit so that they stay sharp,
 * and 2-unit corners on anything that stands for a window or a page.
 *
 * Each one takes its size and colour from the props `Icon` spreads on it.
 */
export type IconComponent = (props: SVGProps<SVGSVGElement>) => ReactNode;

const icon = (glyph: ReactNode): IconComponent => {
  // biome-ignore lint/correctness/noComponentHookFactories: only called at module level, once per icon
  const Glyph: IconComponent = (props) => (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      // Decorative by default: `Icon` names it when the glyph stands alone, and
      // its props win over this one.
      aria-hidden="true"
      {...props}
    >
      {glyph}
    </svg>
  );
  return Glyph;
};

/** A round point, heavier than the stroke so that it reads as a dot. */
const dot = (cx: number, cy: number) => (
  <circle cx={cx} cy={cy} r={0.95} fill="currentColor" stroke="none" />
);

const WINDOW =
  "M3.75 2.75h8.5a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-8.5a2 2 0 0 1-2-2v-6.5a2 2 0 0 1 2-2Z";
const BUBBLE =
  "M4 2.25h8a2.25 2.25 0 0 1 2.25 2.25v4.75A2.25 2.25 0 0 1 12 11.5H8.75L5.5 14v-2.5H4a2.25 2.25 0 0 1-2.25-2.25V4.5A2.25 2.25 0 0 1 4 2.25Z";

/* The three ways to hold a Document. */
export const PreviewIcon = icon(
  <path d="M8 4.5C6.4 3.2 4.1 2.75 1.75 3v8.75c2.35-.25 4.65.2 6.25 1.5 1.6-1.3 3.9-1.75 6.25-1.5V3C11.9 2.75 9.6 3.2 8 4.5Zm0 0v8.75" />,
);
export const WriteIcon = icon(
  <path d="M9.9 3.35a1.6 1.6 0 0 1 2.3 0l.45.45a1.6 1.6 0 0 1 0 2.3l-6.4 6.4-3.5.75.75-3.5ZM8.7 4.55l2.75 2.75M10 13.25h3.75" />,
);
export const SourceIcon = icon(
  <path d="M5 4.5 1.5 8 5 11.5M11 4.5 14.5 8 11 11.5M9.25 3.25l-2.5 9.5" />,
);

/* The window. */
export const SidebarIcon = icon(<path d={`${WINDOW}M6.25 2.75v10.5M3.75 5.5h.5M3.75 7.75h.5`} />);
export const ReviewSidebarIcon = icon(
  <path d={`${WINDOW}M9.75 2.75v10.5M11.75 5.5h.5M11.75 7.75h.5`} />,
);
export const PlusIcon = icon(<path d="M8 3.25v9.5M3.25 8h9.5" />);
export const MinusIcon = icon(<path d="M3.25 8h9.5" />);
export const CloseIcon = icon(<path d="m4.25 4.25 7.5 7.5M11.75 4.25l-7.5 7.5" />);
export const ExpandIcon = icon(
  <path d="M9.75 2.75h3.5v3.5M13.25 2.75l-4 4M6.25 13.25h-3.5v-3.5M2.75 13.25l4-4" />,
);
export const SunIcon = icon(
  <>
    <circle cx={8} cy={8} r={2.75} />
    <path d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M3.4 12.6l.7-.7M11.9 4.1l.7-.7" />
  </>,
);
export const MoonIcon = icon(
  <path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1Z" />,
);

/** Two sizes of one letter. */
export const TextSizeIcon = icon(
  <path d="M1.75 11.75 5 3.5l3.25 8.25M2.95 8.75h4.1M9.75 11.75 12 6.25l2.25 5.5M10.6 9.75h2.8" />,
);

/* Finding and moving. */
export const SearchIcon = icon(
  <>
    <circle cx={7} cy={7} r={4.25} />
    <path d="m10.25 10.25 3.25 3.25" />
  </>,
);
export const ChevronUpIcon = icon(<path d="m4 9.75 4-4 4 4" />);
export const ChevronDownIcon = icon(<path d="m4 6.25 4 4 4-4" />);
export const ChevronLeftIcon = icon(<path d="m9.75 4-4 4 4 4" />);
export const ChevronRightIcon = icon(<path d="m6.25 4 4 4-4 4" />);

/* Review. */
export const NoteIcon = icon(<path d={`${BUBBLE}M4.75 5.5h6.5M4.75 8.25h3.75`} />);
export const AddNoteIcon = icon(<path d={`${BUBBLE}M8 4.75v4.25M5.875 6.875h4.25`} />);
export const CheckIcon = icon(<path d="m3.25 8.5 3.25 3.25 6.25-7.25" />);
export const TrashIcon = icon(
  <path d="M2.75 4.25h10.5M6 4.25V3.5A1.25 1.25 0 0 1 7.25 2.25h1.5A1.25 1.25 0 0 1 10 3.5v.75M4 4.25l.5 7.9a1.75 1.75 0 0 0 1.75 1.6h3.5a1.75 1.75 0 0 0 1.75-1.6l.5-7.9M6.75 7v3.75M9.25 7v3.75" />,
);
export const AgentIcon = icon(<path d={`${WINDOW}M4.75 6l2 2-2 2M8.75 10.25h2.5`} />);
export const SystemIcon = icon(
  <>
    <path d="M2.25 5h5.25M11 5h2.75M2.25 11H5M8.5 11h5.25" />
    <circle cx={9.25} cy={5} r={1.75} />
    <circle cx={6.75} cy={11} r={1.75} />
  </>,
);

/* Files and formatting. */
export const DocumentIcon = icon(
  <path d="M9.25 1.75H5a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V5.5ZM9.25 1.75V4.5a1 1 0 0 0 1 1H13M5.75 8.5h4.5M5.75 11h2.75" />,
);
export const LinkIcon = icon(
  <path d="M6.75 9.25a2.75 2.75 0 0 0 3.89 0l2.11-2.11a2.75 2.75 0 0 0-3.89-3.89L8 4.1M9.25 6.75a2.75 2.75 0 0 0-3.89 0L3.25 8.86a2.75 2.75 0 0 0 3.89 3.89L8 11.9" />,
);
export const QuoteIcon = icon(<path d="M2.75 3.25v9.5M6 4.75h7.25M6 8h7.25M6 11.25h4.5" />);
export const BulletListIcon = icon(
  <>
    {dot(3, 4)}
    {dot(3, 8)}
    {dot(3, 12)}
    <path d="M6.25 4h7.25M6.25 8h7.25M6.25 12h7.25" />
  </>,
);
export const NumberedListIcon = icon(
  <path d="M7 4.25h6.5M7 11.75h6.5M2.5 3l1.25-.75v4M2.4 10.6c.1-.75.6-1.1 1.2-1.1.7 0 1.2.45 1.2 1.05 0 1-2.4 1.9-2.4 3.2h2.5" />,
);

export const CopyIcon = icon(
  <path d="M7.25 5.25h4.5a1.75 1.75 0 0 1 1.75 1.75v4.75a1.75 1.75 0 0 1-1.75 1.75h-4.5a1.75 1.75 0 0 1-1.75-1.75V7a1.75 1.75 0 0 1 1.75-1.75ZM10.5 3.1a1.75 1.75 0 0 0-1.5-.85H4.25A1.75 1.75 0 0 0 2.5 4v4.75c0 .64.34 1.2.85 1.5" />,
);
export const MoreIcon = icon(
  <>
    {dot(3.75, 8)}
    {dot(8, 8)}
    {dot(12.25, 8)}
  </>,
);

/* The app itself. */
export const DownloadIcon = icon(
  <path d="M8 2.25V10M4.75 7 8 10.25 11.25 7M2.5 11.25v.5a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-.5" />,
);
export const RefreshIcon = icon(
  <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71l1.54 1.46M13.25 2.75v3h-3" />,
);
export const WarningIcon = icon(
  <>
    <path d="M6.7 2.95a1.5 1.5 0 0 1 2.6 0l4.85 8.55a1.5 1.5 0 0 1-1.3 2.25h-9.7a1.5 1.5 0 0 1-1.3-2.25ZM8 6v3.25" />
    {dot(8, 11.5)}
  </>,
);
