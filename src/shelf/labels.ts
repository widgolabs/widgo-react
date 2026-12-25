import type { ShelfLabels } from "./types";

/** Neutral English; every string is replaceable. */
export const defaultShelfLabels: ShelfLabels = {
  shelf: "Your shelf",
  keep: "Keep",
  kept: "Kept",
  count: "{count} kept",
  compare: "Compare",
  compareTitle: "Compare",
  hint: "Pick 2 to {max} to compare",
  drop: "Drop here to keep it",
  dropCount: "{count} of {max} kept",
  remove: "Remove {title}",
  clear: "Clear all",
  add: "Add another",
  close: "Close",
  copyLink: "Copy link",
  copied: "Link copied",
  shared: "Shared with you",
  keepShared: "Keep these",
  differs: "Differs",
  onlyDifferences: "Only differences",
  announceKept: "{title} kept. {count} of {max}.",
  announceRemoved: "{title} removed.",
  announceCleared: "Shelf cleared.",
  full: "The shelf is full.",
  already: "{title} is already kept.",
};

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
