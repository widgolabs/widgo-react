import type { KeyboardEvent } from "react";
import { Icon, THUMB_DOWN, THUMB_UP } from "../react/icons";
import { FACES, STAR } from "./faces";
import { pointNames } from "./labels";
import type { FeedbackLabels, FeedbackScale } from "./types";

export type ScaleGroupProps = {
  scale: FeedbackScale;
  points: number;
  value: number | null;
  labels: FeedbackLabels;
  labelledBy: string;
  /** `commit` is false for arrow-key travel, so a scale that submits on rating waits for a press. */
  onChange(value: number, commit: boolean): void;
};

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** One rating scale as a radio group: arrows move and check, a press commits. */
export function ScaleGroup({
  scale,
  points,
  value,
  labels,
  labelledBy,
  onChange,
}: ScaleGroupProps): React.JSX.Element | null {
  const all = pointNames(scale, points, labels);
  if (all.length === 0) return null;
  const checked = all.findIndex((p) => p.value === value);
  const three = scale === "faces" && all.length === 3;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = all.length - 1;
    let step = STEP[e.key];
    // Only the horizontal arrows mirror in a right-to-left page.
    const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (horizontal && getComputedStyle(e.currentTarget).direction === "rtl") step = -step;
    // Unchecked, focus sits on the first point, so travel starts there.
    const from = Math.max(checked, 0);
    const to =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? last
          : step
            ? (from + step + all.length) % all.length
            : -1;
    if (to < 0) return;
    e.preventDefault();
    const buttons = e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]");
    buttons[to]?.focus();
    onChange((all[to] as { value: number }).value, false);
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-labelledby={labelledBy}
        data-widgo-fb-scale={scale}
        data-points={all.length}
        onKeyDown={onKeyDown}
      >
        {all.map((p, i) => (
          // biome-ignore lint/a11y/useSemanticElements: native radios can't hold an icon face or be drawn as a pill without hiding the input; ARIA radios keep the same semantics
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={i === checked}
            aria-label={p.name}
            tabIndex={i === Math.max(checked, 0) ? 0 : -1}
            data-widgo-fb-point=""
            data-filled={scale === "stars" && i <= checked ? "" : undefined}
            onClick={() => onChange(p.value, true)}
          >
            {scale === "thumbs" ? (
              <Icon d={i ? THUMB_UP : THUMB_DOWN} />
            ) : scale === "faces" ? (
              <Icon d={FACES[three ? i + 1 : i] as string} size={28} />
            ) : scale === "stars" ? (
              <Icon d={STAR} size={28} />
            ) : (
              p.value
            )}
          </button>
        ))}
      </div>
      {scale === "stars" || scale === "numbers" || scale === "nps" ? (
        <div data-widgo-fb-ends="" aria-hidden="true">
          <span>{labels.low}</span>
          <span>{labels.high}</span>
        </div>
      ) : null}
    </>
  );
}
