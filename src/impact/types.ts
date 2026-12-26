import type {
  ImpactAnswer,
  ImpactCursor,
  ImpactDetails,
  ImpactGroup,
  ImpactMore,
  ImpactPlural,
  ImpactState,
  ImpactStore,
  ImpactTarget,
} from "../core/impact";

/** One thing to delete, or several at once. */
export type ImpactTargets = ImpactTarget | readonly ImpactTarget[];

export type ImpactVariant = "summary" | "checks" | "tree";
export type ImpactPlacement = "dialog" | "inline";
export type ImpactConfirm = "button" | "type" | "hold";

export type ImpactLabels = {
  /** The heading for one target, by its `{name}`. */
  title: string;
  /** The heading for several, by their `{count}`. */
  titleMany: ImpactPlural;
  /** Stands for the `{count}` that a list leaves out. */
  others: ImpactPlural;
  /** Said with `permanent`. */
  permanent: string;
  loading: string;
  /** Loading the impact failed. */
  unknown: string;
  /** Follows that with `allowUnknown`. */
  unknownAllowed: string;
  retry: string;
  nothing: string;
  /** The headings of `summary` and `tree`. */
  blocking: string;
  decide: string;
  deleted: string;
  changed: string;
  losesAccess: string;
  kept: string;
  /** The same as sentences, for `checks` and for screen readers. `{group}` is "30 issues". */
  willBeDeleted: ImpactPlural;
  willChange: ImpactPlural;
  willLoseAccess: ImpactPlural;
  willStay: ImpactPlural;
  whatAbout: ImpactPlural;
  /** An option nobody has chosen from yet. */
  choose: string;
  /** `checks`: the button that opens the names of a `{group}`. */
  show: string;
  /** `{shown}` names of `{total}`. */
  shown: string;
  more: string;
  loadingMore: string;
  moreFailed: string;
  /** The tags on a group that came or changed since it was opened. */
  fresh: string;
  updated: string;
  /** The impact isn't what it was. */
  outdated: string;
  failed: string;
  /** Why the button waits. */
  blocked: string;
  left: ImpactPlural;
  /** `type`: `{name}` is what to type. */
  type: string;
  hold: string;
  again: string;
  confirm: string;
  busy: string;
  cancel: string;
};

export type UseImpactOptions<T extends ImpactTargets = ImpactTargets> = {
  /** What is about to be deleted. Nothing while there is nothing to ask about. */
  target?: T | null;
  /** Finds out what goes with it, once each time it opens. */
  load?: (
    target: T,
    options: { signal: AbortSignal },
  ) => Promise<readonly ImpactGroup[]> | readonly ImpactGroup[];
  /** The impact, for a host that knows it already. */
  groups?: readonly ImpactGroup[];
  /** Loads the next names of a group with `more`. */
  loadMore?: (
    group: ImpactGroup,
    cursor: ImpactCursor,
    options: { signal: AbortSignal },
  ) => Promise<ImpactMore> | ImpactMore;
  /**
   * Deletes it. Return `{ groups }` when the impact isn't what was shown, and throw or reject when
   * deleting failed. The server has to check again: this list may be minutes old.
   */
  onConfirm: (
    details: ImpactDetails,
    // biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing is fine
  ) => ImpactAnswer | void | Promise<ImpactAnswer | void>;
  /** Lets somebody delete it although `load` failed. */
  allowUnknown?: boolean;
  /** Default: open while there is a target. */
  open?: boolean;
  /** Everything that isn't kept has to be ticked, or dealt with by a choice. */
  ticks?: boolean;
  /** What has to be typed. */
  phrase?: string;
  caseSensitive?: boolean;
};

/** While `status` is `idle`, the rest is what is left of the last time it was open. */
export type UseImpactResult = ImpactState &
  Pick<ImpactStore, "tick" | "choose" | "type" | "more" | "retry" | "confirm">;

export type ImpactProps<T extends ImpactTargets = ImpactTargets> = Omit<
  UseImpactOptions<T>,
  "ticks" | "phrase"
> & {
  /** Default `summary`. */
  variant?: ImpactVariant;
  /** Default `dialog`. */
  placement?: ImpactPlacement;
  /** Default `button`. */
  confirm?: ImpactConfirm;
  /** What to type for `type`. Default: the name, or how many there are. */
  phrase?: string;
  /** How it can be brought back: "You can restore it for 30 days." */
  restore?: string;
  /** Says that it can't be undone. Without this and `restore`, neither is claimed. */
  permanent?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** For numbers, lists and plurals. Default: the reader's. */
  locale?: string;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ImpactLabels>;
  unstyled?: boolean;
  className?: string;
};
