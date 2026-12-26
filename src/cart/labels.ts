import type { CartLabels, CartPlural } from "./types";

/** Neutral English; every string is replaceable. Says what changed, never why to hurry. */
export const defaultCartLabels: CartLabels = {
  title: "Your cart has changed",
  intro: "The shop has other prices or stock now. Nothing is ordered yet.",
  close: "Close",

  up: "{amount} more than before",
  upEach: "{amount} more each than before",
  down: "{amount} less than before",
  downEach: "{amount} less each than before",
  currency: "Now in {currency}",
  fewer: "{quantity} of {wanted} available",
  ruleMin: "Sold from {count} up",
  ruleMax: "At most {count} per order",
  ruleStep: "Sold in steps of {count}",
  rule: "{quantity} instead of {wanted}",
  gone: "Sold out",
  replaced: "In place of {name}",
  added: "Added by the shop",
  same: "Same as before",
  fresh: "New",

  before: "Before",
  now: "Now",
  quantity: "{quantity} ×",

  accept: "Accept",
  take: "Take {quantity}",
  swap: "Swap",
  remove: "Remove",
  notify: "Tell me when it's back",
  undo: "Undo",
  acceptAll: "Accept all prices and quantities",

  accepted: "Accepted",
  removed: "Removed",
  swapped: "Swapped for {name}",
  later: "Left out. We'll tell you when it's back",
  unset: "Not chosen yet",

  offers: "Replacements for {name}",
  offersFound: { one: "{count} replacement", other: "{count} replacements" },
  offersLoading: "Looking for replacements",
  offersEmpty: "No replacements right now",
  offersFailed: "The replacements didn't load.",
  more: "{amount} more",
  less: "{amount} less",
  even: "Same price",

  total: "Total",
  totalUp: "{amount} more than before",
  totalDown: "{amount} less than before",
  totalEven: "Same as before",
  totalWas: "{amount} before",
  totalPending: "Updating the total",
  totalUnknown: "Shown at payment",
  totalFailed: "The total didn't load.",
  empty: "There's nothing left in this order",

  left: { one: "{count} choice left", other: "{count} choices left" },
  ready: "All settled",
  changed: "This changed again. Please look at {names}.",
  changedMany: {
    one: "This changed again. Please look at {count} line.",
    other: "This changed again. Please look at {count} lines.",
  },
  changedOnly: "This changed again. Your choices still apply.",
  failed: "That didn't go through. Your choices are still here.",

  cancel: "Back to cart",
  confirm: "Confirm order",
  saving: "Confirming",
  retry: "Try again",
  leave: "Back to the shop",

  step: "{current} of {total}",
  back: "Back",
  next: "Next",
  review: "Look it over",
  change: "Change",
};

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/** The form for `count` in the locale's plural rules; a plain string fits every number. */
export const plural = (forms: CartPlural, count: number, locale?: string): string =>
  fill(
    typeof forms === "string"
      ? forms
      : (forms[new Intl.PluralRules(locale).select(count)] ?? forms.other ?? ""),
    { count },
  );
