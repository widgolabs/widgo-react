import { useId } from "react";
import type { CartLine, CartRow } from "../core/cart-compare";
import { ActionButton } from "../react/shared/button";
import { useStore } from "../react/shared/use-store";
import { Amount, called, changes, flag, outcome, type View } from "./row";

/** `steps`: every change once more with its answer, before the order is confirmed. */
export function Review({
  view,
  rows,
  steps,
  onChange,
}: {
  view: View;
  rows: readonly CartRow[];
  /** The ones with a step to go back to. */
  steps: readonly CartRow[];
  onChange: (index: number) => void;
}): React.JSX.Element {
  const { store, labels } = view;
  const picks = useStore(store, (s) => s.picks);
  const fresh = useStore(store, (s) => s.fresh);
  const id = useId();
  return (
    <section aria-labelledby={id} tabIndex={-1} data-widgo-ct-review="">
      <h3 id={id}>{labels.review}</h3>
      <ul data-widgo-ct-rows="">
        {rows.map((row) => {
          const pick = picks.get(row.key);
          const name = called((row.to ?? row.from) as CartLine);
          const index = steps.indexOf(row);
          return (
            <li key={row.key} data-open={flag(row.asks && !pick)}>
              <div data-widgo-ct-about="">
                <p data-widgo-ct-name="">{name}</p>{" "}
                {fresh.includes(row.key) && (
                  <>
                    <span data-widgo-ct-new="">{labels.fresh}</span>{" "}
                  </>
                )}
                <p data-widgo-ct-change="">
                  {pick
                    ? outcome(view, pick)
                    : row.asks
                      ? labels.unset
                      : changes(view, row).join(", ")}
                </p>
              </div>{" "}
              <Amount view={view} row={row} pick={pick} old={false} />{" "}
              {index >= 0 && (
                <ActionButton
                  aria-label={`${labels.change}, ${name}`}
                  data-widgo-ct-choice=""
                  onAction={() => onChange(index)}
                >
                  {labels.change}
                </ActionButton>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
