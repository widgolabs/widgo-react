import type { OutboxLabels, OutboxPlural } from "./types";

/** Neutral English; every string is replaceable. Says where the work is, never whose fault. */
export const defaultOutboxLabels: OutboxLabels = {
  waiting: { one: "{count} change waiting", other: "{count} changes waiting" },
  sending: { one: "Sending {count} change", other: "Sending {count} changes" },
  needs: { one: "{count} change needs you", other: "{count} changes need you" },
  sent: "All sent",
  empty: "Nothing is waiting",
  saved: "Saved",
  saving: "Saving",
  waitingShort: "{count} waiting",
  needsShort: { one: "{count} needs you", other: "{count} need you" },
  offline: "You're offline. Changes are sent once you're back.",
  failing: "There's no way through right now. We keep trying.",
  kept: "Kept on this device until they're sent, even if you close this page.",
  unkept: "Keep this page open until they're sent.",
  itemWaiting: "Waiting",
  itemSending: "Sending",
  itemFailed: "Not sent",
  itemConflict: "Changed elsewhere",
  itemHeld: "Waits for the change before it",
  failedReason: "This couldn't be sent.",
  conflictReason: "Someone else changed this too.",
  more: "and {count} more",
  retry: "Retry",
  retryAll: "Retry all",
  tryNow: "Try now",
  review: "Review",
  discard: "Discard",
  ask: "Discard this change?",
  keep: "Keep",
  close: "Close",
  saidOffline: "No connection. Your changes are waiting.",
  saidBack: "The connection is back. Sending your changes.",
};

/** The form for `count` in the locale's plural rules; a plain string fits every number. */
export const plural = (forms: OutboxPlural, count: number, locale?: string): string =>
  (typeof forms === "string"
    ? forms
    : (forms[new Intl.PluralRules(locale).select(count)] ?? forms.other ?? "")
  ).replace("{count}", () => count.toLocaleString(locale));
