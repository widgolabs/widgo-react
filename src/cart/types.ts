import type {
  CartHandlers,
  CartOffers,
  CartPick,
  CartResult,
  CartStatus,
  CartTotal,
} from "../core/cart";
import type { Cart, CartRow } from "../core/cart-compare";

export type CartVariant = "list" | "receipt" | "steps";
export type CartPlacement = "dialog" | "inline";

/** One text for every number, or one per plural form of the locale. */
export type CartPlural = string | Partial<Record<Intl.LDMLPluralRule, string>>;

export type CartLabels = {
  title: string;
  intro: string;
  close: string;

  /** What changed. `{amount}` is the difference for the line; the `Each` ones say it for one. */
  up: string;
  upEach: string;
  down: string;
  downEach: string;
  currency: string;
  /** `{quantity}` can be had of the `{wanted}`. */
  fewer: string;
  /** Quantity rules: `{count}` is the least, the most or the step. */
  ruleMin: string;
  ruleMax: string;
  ruleStep: string;
  /** Another quantity, for a reason the shop didn't give. */
  rule: string;
  gone: string;
  /** `{name}` is what was in the cart. */
  replaced: string;
  added: string;
  /** A line that was left out or swapped, and is back as it was. */
  same: string;
  /** The tag on a line that came or changed after the last confirm. */
  fresh: string;

  /** Hidden words before an old and a new amount, which only a line through one tells apart. */
  before: string;
  now: string;
  quantity: string;

  accept: string;
  /** In place of `accept` when the quantity is another. */
  take: string;
  swap: string;
  remove: string;
  notify: string;
  undo: string;
  acceptAll: string;

  accepted: string;
  removed: string;
  swapped: string;
  later: string;
  unset: string;

  /** The replacements for `{name}`. */
  offers: string;
  offersFound: CartPlural;
  offersLoading: string;
  offersEmpty: string;
  offersFailed: string;
  more: string;
  less: string;
  even: string;

  total: string;
  /** The total against the old one. */
  totalUp: string;
  totalDown: string;
  totalEven: string;
  /** The old total in another currency, where there is no difference to tell. */
  totalWas: string;
  totalPending: string;
  totalUnknown: string;
  totalFailed: string;
  empty: string;

  /** `{count}` choices are left. */
  left: CartPlural;
  ready: string;
  /** `{names}` are the lines to look at again; with many of them, `changedMany` counts. */
  changed: string;
  changedMany: CartPlural;
  changedOnly: string;
  failed: string;

  cancel: string;
  confirm: string;
  saving: string;
  retry: string;
  /** In place of `confirm`, once nothing is left in the order. */
  leave: string;

  /** `steps`: `{current}` of `{total}`. */
  step: string;
  back: string;
  next: string;
  review: string;
  change: string;
};

export type UseCartCheckOptions = CartHandlers & {
  /** The cart as it was saved. */
  before?: Cart;
  /** The same cart as the shop has it now; `undefined` while that isn't known. */
  now?: Cart;
  /** A rise of at most this much on a line, in minor units, is told and not asked. Default 0. */
  tolerance?: number;
};

export type UseCartCheckResult = {
  /** `idle` while nothing changed, `done` once it is confirmed. */
  status: CartStatus;
  /** The whole order. */
  rows: readonly CartRow[];
  /** The rows with something to look at. */
  changes: readonly CartRow[];
  picks: ReadonlyMap<string, CartPick>;
  offers: ReadonlyMap<string, CartOffers>;
  /** The keys of the changes that came or moved with the last answer or cart. */
  fresh: readonly string[];
  /** How many questions have no answer yet. */
  left: number;
  currency: string;
  /** The currency the cart was saved in. */
  was: string;
  total: CartTotal;
  /** Nothing is left to order: `confirm` calls `onEmpty`. */
  empty: boolean;
  /** What `onConfirm` threw. */
  error: unknown;
  /** Answers a row, or takes the answer back without one. */
  choose: (key: string, pick?: CartPick) => void;
  acceptAll: () => void;
  /** Loads the replacements of a row. */
  offer: (key: string) => void;
  retryTotal: () => void;
  /** The order as chosen so far. */
  result: () => CartResult;
  /** Does nothing while a question is open or the total isn't there. */
  confirm: () => Promise<void>;
};

export type CartCheckProps = UseCartCheckOptions & {
  /** Default `list`. */
  variant?: CartVariant;
  /** Default `dialog`. */
  placement?: CartPlacement;
  /** Without it, the widget shows while there is something to look at. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Closed without confirming, with the order as chosen so far. */
  onCancel?: (result: CartResult) => void;
  /** For money and plurals. Default: the reader's. */
  locale?: string;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<CartLabels>;
  unstyled?: boolean;
  className?: string;
};
