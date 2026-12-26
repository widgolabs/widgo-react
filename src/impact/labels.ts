import type { ImpactGroup, ImpactPlural, ImpactTarget } from "../core/impact";
import type { ImpactLabels } from "./types";

/** Neutral English; every string is replaceable. Says what happens, never what to feel. */
export const defaultImpactLabels: ImpactLabels = {
  title: "Delete {name}?",
  titleMany: { one: "Delete {count} item?", other: "Delete {count} items?" },
  others: "{count} more",
  permanent: "This can't be undone.",
  loading: "Checking what goes with it",
  unknown: "We couldn't check what goes with it.",
  unknownAllowed: "You can still delete it, without knowing.",
  retry: "Try again",
  nothing: "Nothing else goes with it.",
  blocking: "To sort out first",
  decide: "You decide",
  deleted: "Deleted",
  changed: "Changed",
  losesAccess: "Lose access",
  kept: "Kept",
  willBeDeleted: "{group} will be deleted",
  willChange: "{group} will change",
  willLoseAccess: "{group} will lose access",
  willStay: "{group} will stay",
  whatAbout: "What should happen to {group}?",
  choose: "Choose…",
  show: "Show {group}",
  shown: "{shown} of {total}",
  more: "Show more",
  loadingMore: "Loading",
  moreFailed: "These didn't load.",
  fresh: "New",
  updated: "Updated",
  outdated: "This has changed in the meantime. Please look again.",
  failed: "That didn't work. What you chose is still here.",
  blocked: "Something has to be sorted out first",
  left: "{count} left to go through",
  type: "Type {name} to confirm",
  hold: "Hold to delete",
  again: "Press again to delete",
  confirm: "Delete",
  busy: "Deleting",
  cancel: "Cancel",
};

export type Words = { labels: ImpactLabels; locale?: string };

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: { [name: string]: string }): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(values, k) ? values[k] : m));

export const number = (n: number, locale?: string): string => n.toLocaleString(locale);

/** The form for `count` in the locale's plural rules; a plain string fits every number. */
export const plural = (forms: ImpactPlural, count?: number, locale?: string): string => {
  const rule = count == null ? "other" : new Intl.PluralRules(locale).select(count);
  const form = typeof forms === "string" ? forms : (forms[rule] ?? forms.other ?? "");
  return count == null ? form : fill(form, { count: number(count, locale) });
};

/** How many there are, if that is known. */
export const countOf = ({ count, items, more }: ImpactGroup): number | undefined =>
  count ?? (more == null ? items?.length : undefined);

/** "30 issues", or "Invoices" where there is nothing to count. */
export function wording(group: ImpactGroup, locale?: string): string {
  const { label } = group;
  const count = countOf(group);
  const text = plural(label, count, locale).replace("{count}", "").trim();
  return count != null && typeof label === "string" && !label.includes("{count}")
    ? `${text} (${number(count, locale)})`
    : text;
}

/** What stands between a person and the button first, then the worst, then what is safe. */
export const KINDS = ["blocking", "decide", "deleted", "changed", "loses-access", "kept"] as const;
export type Kind = (typeof KINDS)[number];

/** An effect from a newer backend counts as deleted, rather than being left out. */
export const kindOf = ({ blocking, options, effect }: ImpactGroup): Kind =>
  blocking
    ? "blocking"
    : options?.length
      ? "decide"
      : KINDS.indexOf(effect) > 1
        ? effect
        : "deleted";

const SENTENCES = {
  decide: "whatAbout",
  deleted: "willBeDeleted",
  changed: "willChange",
  "loses-access": "willLoseAccess",
  kept: "willStay",
} as const;

export function sentence(group: ImpactGroup, { labels, locale }: Words): string {
  const kind = kindOf(group);
  const text = wording(group, locale);
  return kind === "blocking"
    ? `${text}: ${group.blocking?.reason}`
    : fill(plural(labels[SENTENCES[kind]], countOf(group), locale), { group: text });
}

export const headline = (targets: readonly ImpactTarget[], { labels, locale }: Words): string =>
  targets.length > 1
    ? plural(labels.titleMany, targets.length, locale)
    : fill(labels.title, { name: targets[0]?.name ?? "" });

/** Every name, or the first three where there are more than four. */
export function nameList(targets: readonly ImpactTarget[], { labels, locale }: Words): string {
  const names = targets.map((t) => t.name);
  const rest = names.length > 4 ? names.splice(3) : [];
  if (rest.length) names.push(plural(labels.others, rest.length, locale));
  return new Intl.ListFormat(locale).format(names);
}

const LINK = /^(?:https?|mailto|tel):$/;

/** The href if its scheme is allowed (relative ones resolve to https), else undefined. */
export function safeHref(url: string | undefined): string | undefined {
  if (!url) return;
  try {
    // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
    return LINK.test(new URL(url, "https://widgo.invalid").protocol) ? url : undefined;
  } catch {
    return;
  }
}
