import type { CSSProperties } from "react";
import type { ChecklistCount } from "../core/checklist";
import { fill } from "./labels";
import type { ChecklistLabels, ChecklistProgress } from "./types";

type ProgressProps = {
  kind: ChecklistProgress;
  count: ChecklistCount;
  labels: ChecklistLabels;
  labelledBy: string;
  /** The pill's copy: decorative, since the pill's name already says it. */
  pill?: boolean;
};

/** Bar, ring or words; the fill comes from `--p` (0 to 1), so CSS can transition it. */
export function Progress({
  kind,
  count,
  labels,
  labelledBy,
  pill,
}: ProgressProps): React.JSX.Element {
  const { done, total } = count;
  const text = fill(labels.progress, { done, total });
  const fraction = `${done}/${total}`;
  const a11y = pill
    ? { "aria-hidden": true }
    : {
        role: "progressbar",
        "aria-labelledby": labelledBy,
        "aria-valuemin": 0,
        "aria-valuemax": total,
        "aria-valuenow": done,
        "aria-valuetext": text,
      };
  return (
    <div
      {...a11y}
      data-widgo-ck-progress=""
      style={{ "--p": total ? done / total : 0 } as CSSProperties}
    >
      {kind === "bar" && (
        <span data-widgo-ck-track="">
          <span data-widgo-ck-fill="" />
        </span>
      )}
      {kind === "ring" && (
        <svg data-widgo-ck-ring="" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="15" />
          {/* pathLength 100 turns the dash into a percentage. */}
          <circle cx="18" cy="18" r="15" pathLength={100} data-widgo-ck-arc="" />
        </svg>
      )}
      <span data-widgo-ck-count="">{pill || kind === "ring" ? fraction : text}</span>
    </div>
  );
}
