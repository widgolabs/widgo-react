import type { ReactNode } from "react";
import type { Surface } from "../react/context";

/** An item's call to action: a button, or a link when `href` is set (and safe). */
export type WhileAwayAction = {
  label: string;
  onClick?: () => void;
  /** `http`, `https`, `mailto`, `tel` or relative; anything else renders a plain button. */
  href?: string;
};

export type WhileAwayItem = {
  /** Stable. */
  id: string;
  /** When it happened: an ISO date with a time, or a `Date`. */
  date: string | Date;
  title: string;
  /** A key of `groups`, or the group's name itself. */
  group: string;
  /** Makes the title a link; an unsafe one is dropped. */
  href?: string;
  /** A face or thumbnail; an unsafe `src` is dropped. Decorative without an `alt`. */
  image?: { src: string; alt?: string };
  /** Instead of an image; decorative. */
  icon?: ReactNode;
  /** A quiet detail beside the time. */
  meta?: string;
  /** Shown by the `events` and `single` lists. */
  action?: WhileAwayAction;
  /** Higher comes first, and is picked for `single`. Default 0. */
  importance?: number;
};

/** One text for every number, or one per `Intl.PluralRules` category. */
export type WhileAwayPlural = string | Partial<Record<Intl.LDMLPluralRule, string>>;

export type WhileAwayGroup = {
  /** The group's heading. */
  label: string;
  /** The word beside a number, such as `{ one: "order", other: "orders" }`; else the label. */
  count?: WhileAwayPlural;
  /** Beside the heading, and for an event with no image or icon of its own. */
  icon?: ReactNode;
};

export type WhileAwaySummary = "counts" | "written";

export type WhileAwayList = "grouped" | "events" | "single";

export type WhileAwayPlacement = "inline" | "corner";

export type WhileAwayLabels = {
  /** The heading and accessible name of the card. */
  title: string;
  /** The line under the heading; `{duration}` is how long, such as "14 hours". */
  duration: string;
  /** The button that shows the other items; `{n}` is how many. */
  more: WhileAwayPlural;
  /** The same button once they are shown. */
  less: string;
  dismiss: string;
};

export type UseWhileAwayOptions = {
  /** The shortest absence worth reporting, in milliseconds. Default 4 hours. */
  minAway?: number;
  /** Where the last activity is kept, in `localStorage`. `null` keeps it for this mount only. */
  storageKey?: string | null;
  /**
   * The host's own record, instead of `localStorage`: `undefined` while it loads (with
   * `onLastSeen` set), `null` for a first visit.
   */
  lastSeen?: string | number | Date | null;
  /** Saves a new `lastSeen`; never called while there is something to dismiss. */
  onLastSeen?: (at: Date) => void;
};

export type UseWhileAwayResult = {
  /** What to report, the most important first; empty when there is nothing to show. */
  items: WhileAwayItem[];
  /** When the visitor was last here; null when they weren't away. */
  from: Date | null;
  /** When they came back. */
  to: Date | null;
  dismiss: () => void;
};

export type WhileAwayProps = UseWhileAwayOptions & {
  /** Undefined while loading; an empty list means that nothing happened. */
  items: WhileAwayItem[] | undefined;
  /** Headings, counted words and icons by group. */
  groups?: Record<string, WhileAwayGroup>;
  /** Default `counts`. */
  summary?: WhileAwaySummary;
  /** The host's own text for the `written` summary. */
  text?: ReactNode;
  /** Default `grouped`. */
  list?: WhileAwayList;
  /** Default `inline`; `corner` floats and never takes focus. */
  placement?: WhileAwayPlacement;
  /** The side of the `corner` placement. Default `end`. */
  position?: "end" | "start";
  /** Rows shown before "N more". Default 5; `single` always shows one. */
  max?: number;
  onDismiss?: () => void;
  surface?: Surface;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<WhileAwayLabels>;
  /** BCP 47 tag for numbers, plurals and times; the browser's by default. */
  locale?: string;
  unstyled?: boolean;
  className?: string;
};
