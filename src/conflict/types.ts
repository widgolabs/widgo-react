import type { ReactNode } from "react";
import type {
  ConflictAnswer,
  ConflictDetails,
  ConflictPick,
  ConflictSide,
  ConflictStatus,
  ConflictTime,
} from "../core/conflict";
import type { Clash, Combined } from "../core/conflict-merge";

/** One key of the record, as people know it. */
export type ConflictField<T extends object> = {
  [K in keyof T & string]: {
    key: K;
    label: string;
    /** Never called for `null` or `undefined`: those read "Empty". */
    format?: (value: NonNullable<T[K]>) => ReactNode;
    /** Offers "Write something else" beside the two versions. For text. */
    editable?: boolean;
  };
}[keyof T & string];

export type ConflictVariant = "sides" | "swap" | "steps";
export type ConflictPlacement = "dialog" | "inline";

/** One text for every number, or one per plural form of the locale. */
export type ConflictPlural = string | Partial<Record<Intl.LDMLPluralRule, string>>;

export type ConflictLabels = {
  /** The heading without an `author`. */
  title: string;
  titleBy: string;
  intro: string;
  /** `{when}` is `at`, in the reader's own format. */
  when: string;
  mine: string;
  theirs: string;
  allMine: string;
  allTheirs: string;
  other: string;
  /** Stands in for a value that isn't there. */
  empty: string;
  yes: string;
  no: string;
  /** `{count}` choices are left. */
  left: ConflictPlural;
  /** In place of the count, once nothing is left to choose. */
  ready: string;
  combined: ConflictPlural;
  /** The tag on a field that came or changed with a newer version. */
  fresh: string;
  /** `{fields}` names the fields to look at again. */
  changed: string;
  /** The same, when every choice still stands. */
  changedOnly: string;
  failed: string;
  save: string;
  saving: string;
  retry: string;
  cancel: string;
  close: string;
  /** `swap`: a field with nothing chosen yet. */
  pick: string;
  /** `steps`: `{current}` of `{total}`. */
  step: string;
  back: string;
  next: string;
  review: string;
  change: string;
  unset: string;
  /** The heading for a deleted record. */
  deleted: string;
  deletedBy: string;
  deletedIntro: string;
  keepMine: string;
  accept: string;
};

export type UseConflictOptions<T extends object> = {
  /** The record as it was when editing began. Without it, every difference is a question. */
  base?: T | null;
  /** The whole record as this person wants it. A key that is missing here counts as removed. */
  mine: T;
  /** The version saved now: `null` when it was deleted, `undefined` while there is no conflict. */
  theirs?: T | null;
  /** What can be shown, in order. */
  fields: readonly ConflictField<T>[];
  /** Selects this side of every clash to begin with. */
  prefer?: ConflictSide;
  /** Who saved `theirs`, and when. */
  author?: string;
  at?: ConflictTime;
  /**
   * Saves the merged record; `null` accepts a deletion. Return `{ theirs }` when it was changed
   * once more, and throw or reject when saving failed.
   */
  onResolve: (
    merged: T | null,
    details: ConflictDetails<T>,
    // biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing is fine
  ) => ConflictAnswer<T> | void | Promise<ConflictAnswer<T> | void>;
  /** Calls `onResolve` without a question when nothing clashes. */
  autoResolve?: boolean;
};

export type UseConflictResult<T extends object> = {
  /** `idle` without a newer version, `done` once it is saved. */
  status: ConflictStatus;
  deleted: boolean;
  clashes: readonly Clash<T>[];
  /** Clashes on keys without a field: `merged` holds theirs. */
  unlisted: readonly Clash<T>[];
  combined: readonly Combined<T>[];
  /** The record as chosen so far, theirs where nothing is chosen; `null` while idle. */
  merged: T | null;
  picks: ReadonlyMap<string, ConflictPick>;
  /** What was written instead of either version. */
  drafts: ReadonlyMap<string, string>;
  /** How many clashes are still open. */
  left: number;
  /** The clashes that came or changed with the latest version. */
  fresh: readonly string[];
  /** What `onResolve` threw. */
  error: unknown;
  choose: (key: keyof T & string, pick: ConflictPick) => void;
  write: (key: keyof T & string, text: string) => void;
  chooseAll: (side: ConflictSide) => void;
  /** Does nothing while clashes are open. For a deleted record, say which side to keep. */
  resolve: (side?: ConflictSide) => Promise<void>;
};

export type ConflictProps<T extends object> = UseConflictOptions<T> & {
  /** Default `sides`. */
  variant?: ConflictVariant;
  /** Default `dialog`. */
  placement?: ConflictPlacement;
  /** Without it, the widget shows while there is something to settle. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Closed without saving, with the choices made so far. */
  onCancel?: (details: ConflictDetails<T>) => void;
  /** For dates and plurals. Default: the reader's. */
  locale?: string;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ConflictLabels>;
  unstyled?: boolean;
  className?: string;
};
