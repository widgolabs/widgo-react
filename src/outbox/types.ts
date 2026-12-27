import type { OutboxItem, Outbox as OutboxStore } from "../core/outbox";

export type OutboxVariant = "pill" | "bar" | "inline";
/** `start` and `end` are the pill's corner, `top` and `bottom` the bar's edge. */
export type OutboxPosition = "start" | "end" | "top" | "bottom";

/** One text for every number, or one per plural form of the locale. `{count}` is the number. */
export type OutboxPlural = string | Partial<Record<Intl.LDMLPluralRule, string>>;

export type OutboxLabels = {
  /** The heading of the list, and what the pill and the bar say. */
  waiting: OutboxPlural;
  sending: OutboxPlural;
  needs: OutboxPlural;
  sent: string;
  /** The heading when nothing is waiting, and nothing was. */
  empty: string;
  /** `inline`, where there is less room. */
  saved: string;
  saving: string;
  waitingShort: OutboxPlural;
  needsShort: OutboxPlural;
  /** Under the heading: how the connection is, */
  offline: string;
  failing: string;
  /** and whether the changes are still there after the page is closed. */
  kept: string;
  unkept: string;
  /** What a change is up to. */
  itemWaiting: string;
  itemSending: string;
  itemFailed: string;
  itemConflict: string;
  /** Waits behind one with the same key that needs somebody. */
  itemHeld: string;
  /** In place of a reason, where `send` gave none. */
  failedReason: string;
  conflictReason: string;
  more: OutboxPlural;
  retry: string;
  retryAll: string;
  tryNow: string;
  review: string;
  discard: string;
  /** Asked in the row, before a change is given up. */
  ask: string;
  keep: string;
  close: string;
  /** Only read out: the connection went, and it is back. */
  saidOffline: string;
  saidBack: string;
};

export type OutboxProps<P = unknown> = {
  outbox: OutboxStore<P>;
  /** Default `pill`. */
  variant?: OutboxVariant;
  /** Default `end` for the pill and `bottom` for the bar. */
  position?: OutboxPosition;
  /** Opens your way to settle a conflict. Without it, a conflict can only be discarded here. */
  onReview?: (item: OutboxItem<P>) => void;
  /** How many changes are listed; the rest is a number. Default 50. */
  max?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** For plurals and numbers. Default: the reader's. */
  locale?: string;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<OutboxLabels>;
  unstyled?: boolean;
  className?: string;
};
