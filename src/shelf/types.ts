import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import type { ShelfAdd, ShelfEntry } from "../core/shelf";
import type { Surface } from "../react/context";

export type ShelfVariant = "tray" | "stack" | "bar" | "edge" | "zone";

export type ShelfCompare = "cards" | "table";

/** A row of the compare view: the key in each item's `fields`, and its name. */
export type ShelfField = { key: string; label: string };

export type ShelfShare = {
  /** Turns the ids of a shared link into items. A rejected or empty answer opens nothing. */
  resolve: (ids: string[]) => ShelfEntry[] | Promise<ShelfEntry[]>;
  /** The query parameter. Default `shelf`. */
  param?: string;
};

export type ShelfLabels = {
  /** The accessible name of the shelf. */
  shelf: string;
  keep: string;
  kept: string;
  /** `{count}` and `{max}`. */
  count: string;
  compare: string;
  /** The heading of the compare view. */
  compareTitle: string;
  /** What to do before there are two; `{max}`. */
  hint: string;
  /** Shown where an item can be dropped. */
  drop: string;
  /** Under it in the drop area of `zone`; `{count}` and `{max}`. */
  dropCount: string;
  /** `{title}`. */
  remove: string;
  clear: string;
  add: string;
  close: string;
  copyLink: string;
  copied: string;
  /** The heading of the compare view on a shared link. */
  shared: string;
  keepShared: string;
  /** Read after the name of a row whose values differ. */
  differs: string;
  /** The button that hides the rows whose values are the same. */
  onlyDifferences: string;
  /** `{title}`, `{count}` and `{max}`. */
  announceKept: string;
  /** `{title}`. */
  announceRemoved: string;
  announceCleared: string;
  full: string;
  /** `{title}`. */
  already: string;
};

export type ShelfProps = {
  /** Default `tray`. */
  variant?: ShelfVariant;
  /** The compare view; `false` leaves it to `onCompare`. Default `cards`. */
  compare?: ShelfCompare | false;
  /** The rows of the compare view. */
  fields?: ShelfField[];
  /** Sets the rows whose values differ apart, with a button to see only those. Default true. */
  differences?: boolean;
  /** How many fit. Default 4. */
  max?: number;
  /** The corner of `stack` and the side of `edge`. Default `end`. */
  position?: "end" | "start";
  /** Where the items are kept, in `localStorage`. `null` keeps them in memory. */
  storageKey?: string | null;
  /** Adds "Copy link" to the compare view, and opens the links it makes. */
  share?: ShelfShare;
  /** Open state of the compare view. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** When Compare is pressed with two items or more. */
  onCompare?: (items: readonly ShelfEntry[]) => void;
  /** After the kept items change; not for the ones already there on load. */
  onChange?: (items: readonly ShelfEntry[]) => void;
  surface?: Surface;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ShelfLabels>;
  unstyled?: boolean;
  className?: string;
};

export type ShelfItemProps = {
  item: ShelfEntry;
  /** The same as the shelf's. */
  storageKey?: string | null;
} & HTMLAttributes<HTMLDivElement>;

export type KeepButtonProps = {
  item: ShelfEntry;
  /** The same as the shelf's. */
  storageKey?: string | null;
  labels?: Partial<Pick<ShelfLabels, "keep" | "kept">>;
  unstyled?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export type ShelfApi = {
  items: readonly ShelfEntry[];
  max: number;
  has: (id: string) => boolean;
  add: (item: ShelfEntry) => ShelfAdd;
  remove: (id: string) => void;
  toggle: (item: ShelfEntry) => void;
  clear: () => void;
};
