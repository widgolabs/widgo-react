import type { WhileAwayPlural } from "./types";

const MINUTE = 6e4;
const DAY = 1440 * MINUTE;
const UNITS = [
  ["year", 365 * DAY],
  ["month", 30 * DAY],
  ["week", 7 * DAY],
  ["day", DAY],
  ["hour", 60 * MINUTE],
  ["minute", MINUTE],
] as const;
type Unit = (typeof UNITS)[number];

/** A span as a whole number of its largest unit; never less than a minute. */
function scale(ms: number): [number, Unit[0]] {
  const span = Math.max(ms, MINUTE);
  const [unit, size] = UNITS.find((u) => span >= u[1]) as Unit;
  return [Math.round(span / size), unit];
}

/** "14 hours", in the locale's own grammar. */
export function duration(ms: number, locale?: string): string {
  const [n, unit] = scale(ms);
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** "14h ago". Always numeric: "yesterday" would be wrong for 30 hours ago. */
export function ago(time: number, now: number, locale?: string): string {
  const [n, unit] = scale(now - time);
  return new Intl.RelativeTimeFormat(locale, { style: "narrow" }).format(-n, unit);
}

/** The form for `n` in the locale's plural rules; a plain string fits every number. */
export const plural = (forms: WhileAwayPlural, n: number, locale?: string): string =>
  typeof forms === "string"
    ? forms
    : (forms[new Intl.PluralRules(locale).select(n)] ?? forms.other ?? "");

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
