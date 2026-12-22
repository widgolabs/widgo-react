import type { ReactNode } from "react";
import type { Surface } from "../react/context";

export type ChangelogEntry = {
  /** Stable: unread tracking keys on it. */
  id: string;
  /** An ISO date (shown as that calendar day everywhere) or a `Date`. Newest first. */
  date: string | Date;
  title: string;
  /** Host content: a paragraph, a list, or the chat's `Markdown`. */
  body?: ReactNode;
  /** A small pill, such as "New" or "Fix". */
  tag?: string;
  /** Lazy-loaded; an unsafe `src` is dropped. */
  image?: { src: string; alt: string };
  /** A "Read more" link (the whole row in `compact`); an unsafe one is dropped. */
  href?: string;
};

export type ChangelogPlacement = "popover" | "drawer" | "modal";

export type ChangelogLayout = "timeline" | "cards" | "compact";

export type ChangelogLauncher = "icon" | "tab" | "none";

export type ChangelogAnnounce = "none" | "toast" | "spotlight";

export type ChangelogLabels = {
  /** The panel's heading and accessible name; the tab's text. */
  title: string;
  /** The launcher's name while closed. */
  open: string;
  /** The launcher's name while open, and the close buttons. */
  close: string;
  /** Added to the launcher's name while there are unread entries; `{n}` is the count. */
  unread: string;
  /** Read by screen readers on an unread entry. */
  new: string;
  more: string;
  /** The footer's link to `moreHref`. */
  all: string;
  /** The spotlight's button that opens the panel. */
  seeAll: string;
  dismiss: string;
  /** The toast's button that opens the panel. */
  view: string;
  empty: string;
};

export type ChangelogProps = {
  entries: ChangelogEntry[];
  /** Default `popover`. */
  placement?: ChangelogPlacement;
  /** Default `timeline`. */
  layout?: ChangelogLayout;
  /** Default `icon`; `none` leaves opening to the host. */
  launcher?: ChangelogLauncher;
  /** Default `none`: nothing ever opens by itself. Either other mode shows once per entry. */
  announce?: ChangelogAnnounce;
  /** The side of the launcher, popover, drawer and toast. Default `end`. */
  position?: "end" | "start";
  /** Where seen ids are kept, in `localStorage`. `null` keeps them for this page only. */
  storageKey?: string | null;
  /** Before the first open, only entries this recent are unread. Default 30. */
  unreadDays?: number;
  /** A "Full changelog" link in the footer. */
  moreHref?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Called once per open with the ids it marked seen, if any were unread. */
  onSeen?: (ids: string[]) => void;
  surface?: Surface;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ChangelogLabels>;
  /** BCP 47 tag for dates; the browser's by default. */
  locale?: string;
  unstyled?: boolean;
  className?: string;
};

export type UseChangelogOptions = {
  /** The same key as the `Changelog`'s, so both share what was seen. */
  storageKey?: string | null;
  unreadDays?: number;
  defaultOpen?: boolean;
};

export type UseChangelogResult = {
  /** How many entries are unread. */
  unread: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Marks every entry seen, for a host that draws its own list. */
  markSeen: () => void;
};
