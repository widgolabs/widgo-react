import { type ReactNode, useId, useMemo } from "react";
import type { ConflictPick, ConflictSide, ConflictStore } from "../core/conflict";
import type { Clash } from "../core/conflict-merge";
import { useStore } from "../react/shared/use-store";
import type { ConflictLabels } from "./types";
import { type Marked, markWords } from "./words";

/** A field as the parts use it, whatever the record's type is. */
export type AnyField = {
  key: string;
  label: string;
  format?: (value: never) => ReactNode;
  editable?: boolean;
};

/** What every part of the panel needs. */
export type View = {
  store: ConflictStore;
  fields: ReadonlyMap<string, AnyField>;
  labels: ConflictLabels;
  locale?: string;
  fresh: readonly string[];
};

export const SIDES = ["mine", "theirs"] as const;

/** Plain data in plain words; "" when there is nothing. A host with more to say passes `format`. */
function plain(value: unknown, view: View, depth = 0): string {
  const { labels, locale } = view;
  if (value == null || value === "") return depth ? labels.empty : "";
  if (typeof value === "boolean") return value ? labels.yes : labels.no;
  if (typeof value !== "object") return String(value);
  if (value instanceof Date) return value.toLocaleString(locale);
  // Far enough to read, and a stop for a value that contains itself.
  if (depth > 2) return "…";
  return Object.entries(value)
    .map(([k, v]) => (Array.isArray(value) ? "" : `${k}: `) + plain(v, view, depth + 1))
    .join(", ");
}

const shown = (view: View, key: string, value: unknown): ReactNode => {
  const format = view.fields.get(key)?.format;
  return format && value != null ? format(value as never) : plain(value, view);
};

function Shown({
  view,
  value,
  marked,
}: {
  view: View;
  value: ReactNode;
  marked?: Marked;
}): React.JSX.Element {
  const empty = value == null || value === "";
  return (
    <span data-widgo-cf-value="" data-empty={empty ? "" : undefined}>
      {empty
        ? view.labels.empty
        : // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one text never move
          (marked?.map((piece, i) => (i % 2 ? <mark key={i}>{piece}</mark> : piece)) ?? value)}
    </span>
  );
}

/** One value of the record, as people read it. */
export const Value = ({
  view,
  name,
  value,
}: {
  view: View;
  name: string;
  value: unknown;
}): React.JSX.Element => <Shown view={view} value={shown(view, name, value)} />;

/** Both values of a clash, with the words that differ marked. */
export function usePair(view: View, clash: Clash): Record<ConflictSide, React.JSX.Element> {
  const mine = shown(view, clash.key, clash.mine);
  const theirs = shown(view, clash.key, clash.theirs);
  const marks = useMemo(
    () => (typeof mine === "string" && typeof theirs === "string" ? markWords(mine, theirs) : null),
    [mine, theirs],
  );
  return {
    mine: <Shown view={view} value={mine} marked={marks?.[0]} />,
    theirs: <Shown view={view} value={theirs} marked={marks?.[1]} />,
  };
}

/** The field's name, tagged when a newer version brought it up. */
export const Name = ({
  view,
  name,
  id,
}: {
  view: View;
  name: string;
  id?: string;
}): React.JSX.Element => (
  <span id={id} data-widgo-cf-name="">
    {view.fields.get(name)?.label}
    {view.fresh.includes(name) && (
      <>
        {" "}
        <span data-widgo-cf-new="">{view.labels.fresh}</span>
      </>
    )}
  </span>
);

/** Where the person writes a third version. */
export function Draft({ view, clash }: { view: View; clash: Clash }): React.JSX.Element {
  const { store, labels, fields } = view;
  const text = useStore(store, (s) => s.drafts.get(clash.key));
  // Decided by the two versions, so it doesn't turn into another element while typing.
  const long = [clash.mine, clash.theirs].some((v) => /\n|.{60}/.test(String(v)));
  const Tag = long ? "textarea" : "input";
  return (
    <Tag
      data-widgo-cf-write=""
      aria-label={`${fields.get(clash.key)?.label}: ${labels.other}`}
      value={text}
      onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
        store.write(clash.key, e.target.value)
      }
    />
  );
}

/** A clash as a group of radios: yours, theirs, and a third version where the host allows one. */
export function Choices({
  view,
  clash,
  describedBy,
}: {
  view: View;
  clash: Clash;
  describedBy?: string;
}): React.JSX.Element {
  const { store, labels, fields } = view;
  const { key } = clash;
  const id = useId();
  const pick = useStore(store, (s) => s.picks.get(key));
  const pair = usePair(view, clash);
  const radio = (value: ConflictPick) => ({
    type: "radio",
    name: id,
    checked: pick === value,
    onChange: () => store.choose(key, value),
  });
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${id}n`}
      aria-describedby={describedBy}
      tabIndex={-1}
      data-widgo-cf-field=""
      data-open={pick ? undefined : ""}
    >
      <Name view={view} name={key} id={`${id}n`} />
      {SIDES.map((side) => (
        <label key={side} data-widgo-cf-choice={side}>
          <input {...radio(side)} />
          <span data-widgo-cf-side="">{labels[side]}</span> {pair[side]}
        </label>
      ))}
      {fields.get(key)?.editable && (
        <div data-widgo-cf-other="">
          <label data-widgo-cf-choice="other">
            <input {...radio("other")} />
            {labels.other}
          </label>
          {pick === "other" && <Draft view={view} clash={clash} />}
        </div>
      )}
    </div>
  );
}
