import { useId } from "react";
import type { Clash } from "../core/conflict-merge";
import { ActionButton } from "../react/shared/button";
import { useStore } from "../react/shared/use-store";
import { Choices, Name, Value, type View } from "./fields";
import { fill } from "./labels";

/** One clash with both values large, and how far along it is. */
export function Step({
  view,
  clash,
  index,
  total,
  back,
}: {
  view: View;
  clash: Clash;
  index: number;
  total: number;
  /** Which way it came in from. */
  back?: boolean;
}): React.JSX.Element {
  const id = useId();
  return (
    <div data-widgo-cf-step="" data-back={back ? "" : undefined}>
      <p id={id} data-widgo-cf-progress="">
        {fill(view.labels.step, { current: index + 1, total })}
        <span data-widgo-cf-bar="" style={{ transform: `scaleX(${(index + 1) / total})` }} />
      </p>
      <Choices key={clash.key} view={view} clash={clash} describedBy={id} />
    </div>
  );
}

/** Every choice once more, before it is saved. */
export function Review({
  view,
  clashes,
  onChange,
}: {
  view: View;
  clashes: readonly Clash[];
  onChange: (index: number) => void;
}): React.JSX.Element {
  const { store, labels, fields } = view;
  const picks = useStore(store, (s) => s.picks);
  const id = useId();
  return (
    <section aria-labelledby={id} tabIndex={-1} data-widgo-cf-review="">
      <h3 id={id}>{labels.review}</h3>
      <ul data-widgo-cf-list="">
        {clashes.map((clash, i) => {
          const { key } = clash;
          const pick = picks.get(key);
          return (
            <li key={key} data-open={pick ? undefined : ""}>
              <Name view={view} name={key} />{" "}
              {pick ? (
                <>
                  <Value
                    view={view}
                    name={key}
                    value={pick === "other" ? store.getState().drafts.get(key) : clash[pick]}
                  />{" "}
                  {pick !== "other" && <span data-widgo-cf-tag="">{labels[pick]}</span>}
                </>
              ) : (
                <span data-widgo-cf-open-tag="">{labels.unset}</span>
              )}{" "}
              <ActionButton
                aria-label={`${labels.change} ${fields.get(key)?.label}`}
                data-widgo-cf-change=""
                onAction={() => onChange(i)}
              >
                {labels.change}
              </ActionButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
