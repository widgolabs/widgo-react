import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { Icon } from "../react/icons";
import { fill } from "./labels";
import type { ChecklistLabels, ChecklistLayout, ChecklistStep } from "./types";

const CHECK = "M20 6 9 17l-5-5";
const LINK = /^(?:https?|mailto|tel):$/;

/** The href if its scheme is allowed (relative ones resolve to https), else undefined. */
function safeHref(url: string | undefined): string | undefined {
  if (!url) return;
  try {
    // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
    return LINK.test(new URL(url, "https://widgo.invalid").protocol) ? url : undefined;
  } catch {
    return;
  }
}

type StepsProps = {
  steps: readonly ChecklistStep[];
  layout: ChecklistLayout;
  labels: ChecklistLabels;
  onStepAction?: (step: ChecklistStep) => void;
};

/**
 * The steps. `accordion` and `split` share one DOM, a heading button over each step's body with
 * one expanded at a time; CSS lays `split` out side by side, and back as the accordion when the
 * panel is narrow.
 */
export function Steps({ steps, layout, labels, onStepAction }: StepsProps): React.JSX.Element {
  const base = useId();
  const list = layout === "list";
  const split = layout === "split";
  // undefined follows the first step not done; null is "all collapsed" (accordion only).
  const [picked, setPicked] = useState<string | null>();
  const first = steps.find((s) => !s.done)?.id ?? (split ? steps[0]?.id : null);
  const current =
    picked === undefined || (picked === null ? split : !steps.some((s) => s.id === picked))
      ? first
      : picked;

  return (
    // --n lets the split grid give the open step's extra height to a row after the last title.
    <ol data-widgo-ck-list="" style={{ "--n": steps.length } as CSSProperties}>
      {steps.map((step) => {
        const open = list || step.id === current;
        const body = `${base}-${step.id}`;
        const head: ReactNode = (
          <>
            <span data-widgo-ck-status="" aria-hidden="true">
              {step.done && <Icon d={CHECK} size={14} strokeWidth={3} />}
            </span>
            <span data-widgo-ck-name="">
              {step.done ? (
                <>
                  <span aria-hidden="true">{step.title}</span>
                  <span data-widgo-sr="">{fill(labels.stepDone, { title: step.title })}</span>
                </>
              ) : (
                step.title
              )}
            </span>
            {step.optional && <span data-widgo-ck-tag="">{labels.optional}</span>}
          </>
        );
        return (
          <li
            key={step.id}
            data-widgo-ck-step=""
            data-done={step.done ? "" : undefined}
            data-optional={step.optional ? "" : undefined}
            data-expanded={open && !list ? "" : undefined}
          >
            <h3 data-widgo-ck-step-title="">
              {list ? (
                head
              ) : (
                <button
                  type="button"
                  data-widgo-ck-toggle=""
                  aria-expanded={open}
                  aria-controls={body}
                  onClick={() => setPicked(open && !split ? null : step.id)}
                >
                  {head}
                </button>
              )}
            </h3>
            <div id={body} data-widgo-ck-step-body="" hidden={!open}>
              {step.description && <div data-widgo-ck-detail="">{step.description}</div>}
              {step.action && <Action step={step} onStepAction={onStepAction} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Action({
  step,
  onStepAction,
}: {
  step: ChecklistStep;
  onStepAction?: (step: ChecklistStep) => void;
}): React.JSX.Element {
  const action = step.action as NonNullable<ChecklistStep["action"]>;
  const href = safeHref(action.href);
  const run = () => {
    action.onClick?.();
    onStepAction?.(step);
  };
  return href ? (
    <a data-widgo-ck-action="" href={href} onClick={run}>
      {action.label}
    </a>
  ) : (
    <button type="button" data-widgo-ck-action="" onClick={run}>
      {action.label}
    </button>
  );
}
