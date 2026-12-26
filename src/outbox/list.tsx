import { memo } from "react";
import { needsSomebody, type OutboxItem, type OutboxItemStatus } from "../core/outbox";
import { Icon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import type { OutboxLabels } from "./types";

export type RowAction = "retry" | "review" | "ask" | "keep" | "discard";

/** What each state looks like: a clock, an arrow, an exclamation mark, two ways. */
export const PATHS: Record<OutboxItemStatus | "sent", string> = {
  waiting: "M12 3a9 9 0 1 0 .1 0M12 7v5l3 2",
  sending: "M12 19V5M6 11l6-6 6 6",
  failed: "M12 4v10M12 19.5v.01",
  conflict: "M4 8.5h15l-4-4M20 15.5H5l4 4",
  sent: "M5 12.5l4.5 4.5L19 7.5",
};

type RowProps = {
  item: OutboxItem;
  /** Unique in the page. */
  id: string;
  held: boolean;
  asking: boolean;
  review: boolean;
  labels: OutboxLabels;
  /** The same function on every render. */
  act: (action: RowAction, item: OutboxItem) => void;
};

/** One change. Items keep their identity until they change, so only its own change renders it. */
export const Row: React.NamedExoticComponent<RowProps> = memo(function Row(props) {
  const { item, id, held, asking, review, labels, act } = props;
  const { status, detail, reason } = item;
  const state = {
    waiting: held ? labels.itemHeld : labels.itemWaiting,
    sending: labels.itemSending,
    failed: labels.itemFailed,
    conflict: labels.itemConflict,
  }[status];
  const needs = needsSomebody(item);
  const text = !needs
    ? held
      ? state
      : (detail ?? state)
    : asking
      ? labels.ask
      : (reason ?? (status === "failed" ? labels.failedReason : labels.conflictReason));
  // Keyed by what they do, so "Keep" is a new button and not "Discard" with other words.
  const button = (action: RowAction, words: string) => (
    <ActionButton
      key={action}
      aria-describedby={id}
      data-widgo-ob-action={action}
      onAction={() => act(action, item)}
    >
      {words}
    </ActionButton>
  );
  return (
    <li data-widgo-ob-item="" data-status={status}>
      <span data-widgo-ob-icon="">
        <Icon d={PATHS[status]} size={16} />
        {text !== state && <span data-widgo-sr="">{state}</span>}
      </span>
      <span data-widgo-ob-text="">
        <span id={id} data-widgo-ob-label="">
          {item.label}
        </span>
        <span data-widgo-ob-detail="">{text}</span>
      </span>
      {needs && (
        <span data-widgo-ob-actions="">
          {asking
            ? [button("discard", labels.discard), button("keep", labels.keep)]
            : [
                status === "failed"
                  ? button("retry", labels.retry)
                  : review && button("review", labels.review),
                button("ask", labels.discard),
              ]}
        </span>
      )}
    </li>
  );
});
