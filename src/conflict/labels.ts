import type { ConflictLabels, ConflictPlural } from "./types";

/** Neutral English; every string is replaceable. Names who and when, never whose fault. */
export const defaultConflictLabels: ConflictLabels = {
  title: "Someone else changed this too",
  titleBy: "{author} changed this too",
  intro: "Choose what to keep. Nothing is saved until you do.",
  when: "Saved {when}.",
  mine: "Yours",
  theirs: "Theirs",
  allMine: "Use all mine",
  allTheirs: "Use all theirs",
  other: "Write something else",
  empty: "Empty",
  yes: "Yes",
  no: "No",
  left: { one: "{count} choice left", other: "{count} choices left" },
  ready: "All settled",
  combined: {
    one: "{count} other change was combined",
    other: "{count} other changes were combined",
  },
  fresh: "New",
  changed: "This was changed again. Please look at {fields}.",
  changedOnly: "This was changed again. Your choices still apply.",
  failed: "That didn't save. Your choices are still here.",
  save: "Save",
  saving: "Saving",
  retry: "Try again",
  cancel: "Back to editing",
  close: "Close",
  pick: "Choose a version",
  step: "{current} of {total}",
  back: "Back",
  next: "Next",
  review: "Look it over",
  change: "Change",
  unset: "Not chosen yet",
  deleted: "This was deleted",
  deletedBy: "{author} deleted this",
  deletedIntro: "You had changes that aren't saved yet.",
  keepMine: "Keep mine",
  accept: "Accept the deletion",
};

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/** The form for `count` in the locale's plural rules; a plain string fits every number. */
export const plural = (forms: ConflictPlural, count: number, locale?: string): string =>
  fill(
    typeof forms === "string"
      ? forms
      : (forms[new Intl.PluralRules(locale).select(count)] ?? forms.other ?? ""),
    { count },
  );
