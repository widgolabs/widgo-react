import { useEffect, useId, useRef } from "react";
import type { CartPick } from "../core/cart";
import { type CartLine, type CartRow, formatMoney } from "../core/cart-compare";
import { ActionButton } from "../react/shared/button";
import { useStore } from "../react/shared/use-store";
import { fill, plural } from "./labels";
import { called, cost, Picture, type View } from "./row";

/** What can stand in for a row, to pick one from. */
export function Offers({
  view,
  row,
  pick,
}: {
  view: View;
  row: CartRow;
  pick?: CartPick;
}): React.JSX.Element {
  const { store, labels, locale, currency, was } = view;
  const { key } = row;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const offers = useStore(store, (s) => s.offers.get(key));
  const wanted = (row.from ?? row.to) as CartLine;
  const name = called(wanted);
  const status = offers?.status ?? "loading";
  const lines = offers?.lines ?? [];

  // They are dropped when the row changes, and asked for again while this is open.
  useEffect(() => {
    if (!offers) store.offer(key);
  }, [offers, store, key]);

  function difference(line: CartLine): string {
    const more = cost(line) - cost(wanted);
    return fill(labels[more > 0 ? "more" : more ? "less" : "even"], {
      amount: formatMoney(Math.abs(more), currency, locale),
    });
  }

  return (
    <div ref={root} tabIndex={-1} data-widgo-ct-offers="">
      <p role="status">
        {status === "loading"
          ? labels.offersLoading
          : status === "failed"
            ? labels.offersFailed
            : lines.length
              ? plural(labels.offersFound, lines.length, locale)
              : labels.offersEmpty}
      </p>{" "}
      {status === "failed" && (
        <ActionButton
          aria-label={`${labels.retry}, ${name}`}
          data-widgo-ct-choice=""
          onAction={() => {
            // This button goes with the failure.
            root.current?.focus();
            store.offer(key);
          }}
        >
          {labels.retry}
        </ActionButton>
      )}
      {lines.length > 0 && (
        <div role="radiogroup" aria-label={fill(labels.offers, { name })} data-widgo-ct-cards="">
          {lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: ids may repeat, and the list is fixed
            <label key={i} data-widgo-ct-card="">
              <input
                type="radio"
                name={id}
                checked={
                  typeof pick === "object" && pick.id === line.id && pick.variant === line.variant
                }
                onChange={() => store.choose(key, line)}
              />
              <Picture line={line} />
              <span data-widgo-ct-name="">
                {line.name}
                {line.variant && <span data-widgo-ct-variant=""> {line.variant}</span>}
              </span>{" "}
              <span>
                {line.quantity > 1 && `${fill(labels.quantity, { quantity: line.quantity })} `}
                {formatMoney(line.price, currency, locale)}
              </span>
              {currency === was && <span data-widgo-ct-change=""> {difference(line)}</span>}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
