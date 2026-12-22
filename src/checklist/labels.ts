import type { ChecklistLabels } from "./types";

/** Neutral English; every string is replaceable. */
export const defaultChecklistLabels: ChecklistLabels = {
  title: "Get started",
  progress: "{done} of {total} done",
  complete: "You're all set",
  dismiss: "Dismiss",
  open: "Open checklist",
  close: "Close",
  optional: "Optional",
  stepDone: "{title} done",
};

/** Replaces each `{name}` with its value; unknown names stay as written. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
