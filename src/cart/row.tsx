import { memo, useEffect, useRef, useState } from "react";
import type { CartPick, CartStore } from "../core/cart";
import { type CartLine, type CartRow, formatMoney } from "../core/cart-compare";
import { safeAvatarSrc } from "../core/url";
import { ActionButton } from "../react/shared/button";
import { useStore } from "../react/shared/use-store";
import { fill } from "./labels";
import { Offers } from "./offers";
import type { CartLabels, CartVariant } from "./types";

/** What every part needs. The same object until something in it changes, as rows are memoised. */
export type View = {
  store: CartStore;
  labels: CartLabels;
  locale?: string;
  variant: CartVariant;
  /** The currency now, and the one the cart was saved in. */
  currency: string;
  was: string;
  swaps: boolean;
  notifies: boolean;
};

export const flag = (on: unknown): "" | undefined => (on ? "" : undefined);
export const cost = (line: CartLine): number => line.price * line.quantity;
/** A product as its buttons call it: two rows may differ only in the size. */
export const called = ({ name, variant }: CartLine): string =>
  variant ? `${name} ${variant}` : name;

const LINK = /^(?:https?|mailto|tel):$/;

/** The href if its scheme is allowed (relative ones resolve to https), else undefined. */
function safeHref(url?: string): string | undefined {
  if (!url) return;
  try {
    // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
    return LINK.test(new URL(url, "https://widgo.invalid").protocol) ? url : undefined;
  } catch {
    return;
  }
}

/** The product's image, or its initial. Its name stands beside it. */
export function Picture({ line }: { line: CartLine }): React.JSX.Element {
  const src = line.image && safeAvatarSrc(line.image);
  return src ? (
    <img data-widgo-ct-image="" src={src} alt="" />
  ) : (
    <span data-widgo-ct-image="" aria-hidden="true">
      {[...line.name.trim()][0]?.toUpperCase()}
    </span>
  );
}

/** Everything that changed on a row, in words. */
export function changes({ labels, locale, currency }: View, row: CartRow): string[] {
  const { from, to, kinds } = row;
  const quantity = to?.quantity ?? 0;
  const wanted = from?.quantity ?? 1;
  const { min = 0, max = Infinity, step } = to?.rule ?? {};
  const rule =
    wanted < min
      ? ([labels.ruleMin, min] as const)
      : wanted > max
        ? ([labels.ruleMax, max] as const)
        : ([step ? labels.ruleStep : labels.rule, step ?? 0] as const);
  const all = kinds.map((kind) => {
    const text =
      kind === "rule"
        ? rule[0]
        : (kind === "up" || kind === "down") && (quantity > 1 || wanted > 1)
          ? labels[`${kind}Each`]
          : labels[kind];
    const amount = Math.abs((to?.price ?? 0) - (from?.price ?? 0));
    return fill(text, {
      amount: formatMoney(amount, currency, locale),
      currency,
      quantity,
      wanted,
      count: rule[1],
      name: from?.name ?? "",
    });
  });
  return all.length ? all : [labels.same];
}

/** What was answered, in words. */
export const outcome = ({ labels }: View, pick: CartPick): string =>
  typeof pick === "object"
    ? fill(labels.swapped, { name: called(pick) })
    : labels[pick === "accept" ? "accepted" : pick === "remove" ? "removed" : "later"];

/** What the row costs as answered, and what it cost before where that is another amount. */
export function Amount({
  view: { labels, locale, currency, was },
  row: { from, to },
  pick,
  old = true,
}: {
  view: View;
  row: CartRow;
  pick?: CartPick;
  old?: boolean;
}): React.JSX.Element {
  const kept = typeof pick === "object" ? pick : pick && pick !== "accept" ? undefined : to;
  const last = from ?? to;
  const before = last && formatMoney(cost(last), from ? was : currency, locale);
  const now = kept && formatMoney(cost(kept), currency, locale);
  const both = old && before !== now;
  return (
    <span data-widgo-ct-amount="">
      {both && (
        <>
          <span data-widgo-sr="">{labels.before} </span>
          <s>{before}</s>{" "}
        </>
      )}
      {now && (
        <>
          {both && <span data-widgo-sr="">{labels.now} </span>}
          <span>{now}</span>
        </>
      )}
    </span>
  );
}

/** One line of the order: what changed on it, and its choices. */
export const Row: React.MemoExoticComponent<
  (props: {
    view: View;
    row: CartRow;
    /** `steps`: goes on once this is answered. */
    onAnswer?: () => void;
    describedBy?: string;
  }) => React.JSX.Element
> = memo(function Row({ view, row, onAnswer, describedBy }) {
  const { store, labels, variant, swaps, notifies } = view;
  const { key, fee, from, to, kinds, asks } = row;
  const pick = useStore(store, (s) => s.picks.get(key));
  const fresh = useStore(store, (s) => s.fresh.includes(key));
  const step = variant === "steps";
  // The replacements are the step when there is nothing else to take.
  const always = step && swaps && !to;
  const [swapping, setSwapping] = useState(always);
  const root = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const line = (to ?? from) as CartLine;
  const name = called(line);
  const href = safeHref(line.href);
  const Name = href ? "a" : "span";
  const Tag = step ? "div" : "li";

  // The button that was pressed is gone by now, and focus with it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the answer is the trigger
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const next = "[data-widgo-ct-answers] button";
    (root.current?.querySelector<HTMLElement>(next) ?? root.current)?.focus();
  }, [pick]);

  function answer(next?: CartPick) {
    const onward = next && onAnswer;
    moved.current = !onward;
    setSwapping(always);
    store.choose(key, next);
    onward?.();
  }
  const choice = (label: string, next: CartPick | undefined) => (
    <ActionButton
      aria-label={`${label}, ${name}`}
      data-widgo-ct-choice=""
      onAction={() => answer(next)}
    >
      {label}
    </ActionButton>
  );
  const swap = swaps && !fee && !always && (
    <ActionButton
      aria-label={`${labels.swap}, ${name}`}
      aria-expanded={swapping}
      data-widgo-ct-choice=""
      onAction={() => setSwapping(!swapping)}
    >
      {labels.swap}
    </ActionButton>
  );

  return (
    <Tag
      ref={root as React.RefObject<HTMLDivElement & HTMLLIElement>}
      role={step ? "group" : undefined}
      aria-label={step ? name : undefined}
      aria-describedby={describedBy}
      tabIndex={-1}
      data-widgo-ct-row=""
      data-changed={flag(kinds.length)}
      data-open={flag(asks && !pick)}
      data-out={flag(pick ? typeof pick === "string" && pick !== "accept" : !to)}
      data-fee={flag(fee)}
    >
      {variant !== "receipt" && !fee && <Picture line={line} />}
      {!fee && (
        <span data-widgo-ct-quantity="">{fill(labels.quantity, { quantity: line.quantity })} </span>
      )}
      <div data-widgo-ct-about="">
        <p data-widgo-ct-name="">
          <Name href={href}>{line.name}</Name>
          {line.variant && <span data-widgo-ct-variant=""> {line.variant}</span>}
        </p>{" "}
        {fresh && (
          <>
            <span data-widgo-ct-new="">{labels.fresh}</span>{" "}
          </>
        )}
        {(kinds.length > 0 || pick) &&
          changes(view, row).map((text) => (
            <p key={text} data-widgo-ct-change="">
              {text}
            </p>
          ))}
      </div>{" "}
      <Amount view={view} row={row} pick={pick} />{" "}
      {(asks || pick) && (
        <div data-widgo-ct-answers="">
          {pick ? (
            <>
              <span data-widgo-ct-outcome="">{outcome(view, pick)}</span>{" "}
              {choice(labels.undo, undefined)}
              {typeof pick === "object" && swap}
            </>
          ) : (
            <>
              {to &&
                choice(
                  to.quantity === (from?.quantity ?? to.quantity)
                    ? labels.accept
                    : fill(labels.take, { quantity: to.quantity }),
                  "accept",
                )}
              {swap}
              {!fee && choice(labels.remove, "remove")}
              {notifies && !to && choice(labels.notify, "later")}
            </>
          )}
        </div>
      )}
      {swapping && (asks || pick) && <Offers view={view} row={row} pick={pick} />}
    </Tag>
  );
});
