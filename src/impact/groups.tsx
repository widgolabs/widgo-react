import { memo, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { ImpactGroup, ImpactItem, ImpactState, ImpactStore } from "../core/impact";
import { Icon } from "../react/icons";
import { useIsoLayoutEffect } from "../react/shared/dialog";
import { type Readable, useStore } from "../react/shared/use-store";
import {
  countOf,
  fill,
  KINDS,
  kindOf,
  nameList,
  number,
  safeHref,
  sentence,
  type Words,
  wording,
} from "./labels";
import type { ImpactVariant } from "./types";

/** What every part needs. It stays the same object until something in it changes. */
export type View = Words & {
  store: ImpactStore;
  /** The store's state, which stands still while the panel closes. */
  live: Readable<ImpactState>;
  variant: ImpactVariant;
  /** Whether the host can load more names. */
  pages: boolean;
};

const CHEVRON = "m9 18 6-6-6-6";
/** As many names as are shown at a time. */
const PAGE = 100;
/** A group with this many items at most starts open in `tree`. */
const SHORT = 10;

/** The groups in the layout of the variant. */
export const Groups: React.MemoExoticComponent<(props: { view: View }) => React.JSX.Element> =
  /* @__PURE__ */ memo(function Groups({ view }) {
    const { live, labels, variant } = view;
    const id = useId();
    const groups = useStore(live, (s) => s.groups);
    const targets = useStore(live, (s) => s.targets);
    const sorted = KINDS.map((kind) => ({ kind, rows: groups.filter((g) => kindOf(g) === kind) }));
    const list = (rows: readonly ImpactGroup[]) => (
      <ul data-widgo-im-list="">
        {rows.map((g) => (
          <Row key={g.id} group={g} view={view} />
        ))}
      </ul>
    );
    if (variant === "checks") return list(sorted.flatMap((s) => s.rows));
    return (
      <>
        {sorted.map(
          ({ kind, rows }) =>
            rows.length > 0 && (
              <section key={kind} data-widgo-im-section={kind} aria-labelledby={id + kind}>
                <h3 id={id + kind}>{labels[kind === "loses-access" ? "losesAccess" : kind]}</h3>
                {variant === "tree" && kind === "deleted" ? (
                  <ul data-widgo-im-outline="">
                    <li>
                      <span data-widgo-im-root="">{nameList(targets, view)}</span>
                      {list(rows)}
                    </li>
                  </ul>
                ) : (
                  list(rows)
                )}
              </section>
            ),
        )}
      </>
    );
  });

function Toggle({
  open,
  onToggle,
  label,
  children,
}: {
  open: boolean;
  onToggle: (open: boolean) => void;
  /** Where the words stand outside the button. */
  label?: string;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label}
      data-widgo-im-toggle=""
      onClick={() => onToggle(!open)}
    >
      <Icon d={CHEVRON} size={16} />
      {children}
    </button>
  );
}

const Row = memo(function Row({ group, view }: { group: ImpactGroup; view: View }) {
  const { store, live, labels, locale, variant, pages } = view;
  const { id, items = [], note, blocking, options } = group;
  const kind = kindOf(group);
  const noteId = useId();
  const choice = useStore(live, (s) => s.choices.get(id));
  const ticked = useStore(live, (s) => s.ticked.has(id));
  const fresh = useStore(live, (s) => s.fresh.get(id));
  const [open, setOpen] = useState(
    variant === "tree" && kind === "deleted" && items.length > 0 && items.length <= SHORT,
  );

  const checks = variant === "checks";
  const decide = kind === "decide";
  const tick = checks && KINDS.indexOf(kind) > 1 && kind !== "kept";
  const names = items.length > 0 || (group.more != null && pages);
  const href = safeHref(blocking?.href);
  const chosen = options?.findIndex((o) => o.id === choice?.option) ?? -1;
  const target = options?.[chosen]?.targets?.findIndex((t) => t.id === choice?.target);
  const describedBy = note && noteId;
  const text = (
    <>
      <span data-widgo-im-label="">
        {checks && !blocking ? sentence(group, view) : wording(group, locale)}
      </span>
      {fresh && (
        <>
          {" "}
          <span data-widgo-im-tag="">{fresh === "new" ? labels.fresh : labels.updated}</span>
        </>
      )}
    </>
  );

  return (
    <li data-widgo-im-row="" data-open={(decide && !choice) || (tick && !ticked) ? "" : undefined}>
      <div data-widgo-im-line="">
        {tick ? (
          <label>
            <input
              type="checkbox"
              checked={ticked}
              aria-describedby={describedBy}
              onChange={(e) => store.tick(id, e.target.checked)}
            />
            <span>{text}</span>
          </label>
        ) : names && !checks ? (
          <Toggle open={open} onToggle={setOpen}>
            <span>{text}</span>
          </Toggle>
        ) : (
          <span>{text}</span>
        )}
        {checks && names && (
          <Toggle
            open={open}
            onToggle={setOpen}
            label={fill(labels.show, { group: wording(group, locale) })}
          />
        )}
        {decide && (
          <span data-widgo-im-choice="">
            {/* A closed select shows "Borealis" alone, which doesn't say what happens there. */}
            {target != null && <span>{options?.[chosen]?.label} </span>}
            <select
              aria-label={sentence(group, view)}
              aria-describedby={describedBy}
              value={target == null ? (choice ? chosen : "") : `${chosen}:${target}`}
              onChange={(e) => {
                const [i, j] = e.target.value.split(":");
                const option = options?.[Number(i)];
                if (option) store.choose(id, option.id, option.targets?.[Number(j)]?.id);
              }}
            >
              <option value="" disabled>
                {labels.choose}
              </option>
              {options?.map((o, i) =>
                o.targets ? (
                  <optgroup key={o.id} label={o.label}>
                    {o.targets.map((t, j) => (
                      <option key={t.id} value={`${i}:${j}`}>
                        {t.label}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  <option key={o.id} value={i}>
                    {o.label}
                  </option>
                ),
              )}
            </select>
          </span>
        )}
      </div>
      {note && (
        <p id={noteId} data-widgo-im-note="">
          {note}
        </p>
      )}
      {blocking && (
        <p data-widgo-im-reason="">
          {blocking.reason} {href && <a href={href}>{blocking.link ?? blocking.href}</a>}
        </p>
      )}
      {open && names && <Names items={items} group={group} view={view} />}
    </li>
  );
});

/** Names, a page at a time: those that are ready first, then those the host can load. */
function Names({
  items: ready,
  group,
  view,
}: {
  items: readonly ImpactItem[];
  /** Without one, these hang under a name and are all there is. */
  group?: ImpactGroup;
  view: View;
}): React.JSX.Element {
  const { store, live, labels, locale, pages } = view;
  const page = useStore(live, (s) => (group ? s.pages.get(group.id) : undefined));
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<HTMLUListElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  /** How many there were when more were asked for. */
  const asked = useRef<number>(undefined);

  const items = page?.items ?? ready;
  const more = pages && (page ?? group)?.more != null;
  const shown = items.slice(0, limit);
  const size = shown.length;
  const total = group ? countOf({ ...group, items }) : items.length;
  const status = page?.status;

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it is opened
  useEffect(() => {
    if (group && more && !size) void store.more(group.id);
  }, []);
  // Reading goes on at the first new name, unless its reader is somewhere else by now.
  useIsoLayoutEffect(() => {
    const first = list.current?.children[asked.current ?? size] as HTMLElement | undefined;
    const active = document.activeElement;
    if (!first) return;
    asked.current = undefined;
    if (active !== document.body && !tail.current?.contains(active)) return;
    first.tabIndex = -1;
    first.focus();
  }, [size]);

  return (
    <>
      <ul ref={list} data-widgo-im-names="">
        {shown.map((item) => (
          <Item key={item.id} item={item} view={view} />
        ))}
      </ul>
      <div ref={tail} aria-live="polite" data-widgo-im-tail="">
        {status === "failed" ? (
          <span>{labels.moreFailed} </span>
        ) : (
          size > 0 &&
          (total ?? 0) > size && (
            <span>
              {fill(labels.shown, {
                shown: number(size, locale),
                total: number(total ?? 0, locale),
              })}{" "}
            </span>
          )
        )}
        {(more || items.length > size) && (
          <button
            type="button"
            aria-disabled={status === "loading" || undefined}
            onClick={() => {
              if (status === "loading") return;
              asked.current = size;
              setLimit(size + PAGE);
              if (group && items.length === size) void store.more(group.id);
            }}
          >
            {labels[status === "loading" ? "loadingMore" : status === "failed" ? "retry" : "more"]}
          </button>
        )}
      </div>
    </>
  );
}

const Item = memo(function Item({ item, view }: { item: ImpactItem; view: View }) {
  const { label, detail, children = [] } = item;
  const [open, setOpen] = useState(false);
  const href = safeHref(item.href);
  const name = href ? <a href={href}>{label}</a> : <span>{label}</span>;
  return (
    <li data-widgo-im-item="">
      <div data-widgo-im-line="">
        {children.length > 0 && (
          <Toggle open={open} onToggle={setOpen} label={href && label}>
            {!href && name}
          </Toggle>
        )}
        {(href || !children.length) && name}
        {detail && (
          <>
            {" "}
            <span data-widgo-im-detail="">{detail}</span>
          </>
        )}
      </div>
      {open && <Names items={children} view={view} />}
    </li>
  );
});
