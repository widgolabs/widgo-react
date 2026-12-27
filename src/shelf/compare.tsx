import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { differs, type ShelfEntry, shareLink } from "../core/shelf";
import { centre, distance, pointOf, rectOf } from "../core/shelf-drag";
import { Icon, XIcon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import {
  afterTransition,
  closeDialog,
  isEscape,
  matches,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { fill } from "./labels";
import { Picture, RemoveButton, Title } from "./thumbs";
import type { ShelfCompare, ShelfField, ShelfLabels } from "./types";

const LINK_ICON = "M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8";
const CHECK = "M20 6 9 17l-5-5";

export type CompareProps = {
  open: boolean;
  kind: ShelfCompare;
  items: readonly ShelfEntry[];
  /** The items came with a link: they aren't this visitor's to remove or add to. */
  visiting: boolean;
  fields: readonly ShelfField[];
  differences: boolean;
  max: number;
  labels: ShelfLabels;
  /** The query parameter, when links can be shared. */
  param?: string;
  announced: string;
  say: (text: string) => void;
  onClose: () => void;
  /** After the closing transition. */
  onClosed: () => void;
  sheet: boolean;
  onFullscreen: (sheet: boolean) => void;
  onRemove: (id: string) => void;
  onKeep: () => void;
  /** Puts focus back when the view closes. */
  restore: () => void;
  /** What the view grows out of. */
  shelf: RefObject<HTMLElement | null>;
};

/** The kept items side by side: a modal dialog, or a sheet on a small screen. */
export function Compare(props: CompareProps): React.JSX.Element {
  const { open, kind, items, visiting, max, labels, param, onClose } = props;
  const title = useId();
  const latest = useRef(props);
  latest.current = props;
  const panelRef = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  // The content outlives `open`, so it's still there while the panel fades out.
  const [alive, setAlive] = useState(false);

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement;
    // Read before the close, which can make the browser blur the focused element.
    const inside = !open && panel.contains(document.activeElement);
    const isOpen = panel.open;
    const grow = () => {
      const { x, y } = centre(rectOf(latest.current.shelf.current as HTMLElement));
      panel.style.transformOrigin = `${x - panel.offsetLeft}px ${y - panel.offsetTop}px`;
    };
    if (open) {
      if (isOpen) closeDialog(panel);
      latest.current.onFullscreen(matches("(max-width: 639px), (max-height: 479px)"));
      setAlive(true);
      showDialog(panel, true);
      grow();
      return nextFrame(() => setShown(true));
    }
    setShown(false);
    if (!isOpen) return;
    // Items may have gone since, and the panel is another size.
    grow();
    if (inside) latest.current.restore();
    return afterTransition(panel, () => {
      closeDialog(panel);
      setAlive(false);
      latest.current.onFullscreen(false);
      latest.current.onClosed();
      const active = document.activeElement;
      // Only if focus has nowhere better to be: don't steal it from wherever the user went since.
      if (inside && (!active || active === document.body || panel.contains(active))) {
        latest.current.restore();
      }
    });
  }, [open]);

  // The panel itself takes focus, so its title is read and Tab starts at the first control.
  useEffect(() => {
    if (open && shown) panelRef.current?.focus();
  }, [open, shown]);

  // The last items stay while the panel fades out, rather than an empty view flashing by.
  const held = useRef(items);
  if (items.length) held.current = items;
  const list = open ? items : held.current;
  const View = kind === "table" ? Table : Cards;

  const [only, setOnly] = useState(false);
  // One item has nothing to differ from.
  const compares = props.differences && list.length > 1;
  const all = props.fields.map((f): Row => {
    const mark = compares && (differs(list, f.key) ? "differs" : "same");
    return { ...f, mark, attrs: mark ? { [`data-${mark}`]: "" } : {} };
  });
  const apart = all.filter((r) => r.mark === "differs");
  // A button that hides nothing, or everything, is no use.
  const some = apart.length > 0 && apart.length < all.length;
  const rows = some && only ? apart : all;

  return (
    <dialog
      ref={panelRef}
      aria-labelledby={title}
      tabIndex={-1}
      data-widgo-sh-panel=""
      data-state={open && shown ? "open" : "closed"}
      onClick={(e) => {
        // A modal's backdrop is the dialog itself, but so is its own empty space: only a click
        // outside the box is a backdrop click.
        if (e.target !== e.currentTarget) return;
        if (distance(pointOf(e), rectOf(e.currentTarget))) onClose();
      }}
      onKeyDown={(e) => {
        if (!isEscape(e)) return;
        e.preventDefault();
        onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        // The open state drives the close and its transition, not the browser.
        e.preventDefault();
        onClose();
      }}
    >
      {(open || alive) && (
        <>
          {props.sheet && <span data-widgo-sheet-handle="" aria-hidden="true" />}
          <div data-widgo-sh-header="">
            <h2 id={title} data-widgo-sh-heading="">
              {visiting ? labels.shared : labels.compareTitle}
            </h2>
            {some && (
              <ActionButton
                data-widgo-sh-only=""
                aria-pressed={only}
                onAction={() => setOnly(!only)}
              >
                {labels.onlyDifferences}
              </ActionButton>
            )}
            {param && list.length > 0 && !visiting && (
              <CopyLink items={list} param={param} labels={labels} say={props.say} />
            )}
            {visiting && (
              <ActionButton data-widgo-sh-keep-shared="" onAction={props.onKeep}>
                {labels.keepShared}
              </ActionButton>
            )}
            <ActionButton aria-label={labels.close} data-widgo-sh-close="" onAction={onClose}>
              <XIcon size={18} />
            </ActionButton>
          </div>
          {list.length ? (
            <View
              {...props}
              items={list}
              rows={rows}
              remove={(entry) =>
                !visiting && (
                  <RemoveButton entry={entry} label={labels.remove} onRemove={props.onRemove} />
                )
              }
            />
          ) : (
            <p data-widgo-sh-none="">{fill(labels.hint, { max })}</p>
          )}
        </>
      )}
      {/* A modal makes the rest of the page inert, and the shelf's own live region with it. */}
      <div data-widgo-sr="" aria-live="polite">
        {props.announced}
      </div>
    </dialog>
  );
}

type Row = ShelfField & { mark: "differs" | "same" | false; attrs: Record<string, string> };
type ViewProps = CompareProps & {
  rows: readonly Row[];
  remove: (entry: ShelfEntry) => ReactNode;
};

const value = (entry: ShelfEntry, key: string) => entry.fields?.[key] ?? "—";

/** The stylesheet sets a row that differs apart; this says it. */
const Name = ({ row, labels }: { row: Row; labels: ShelfLabels }) => (
  <>
    {row.label}
    {row.mark === "differs" && <span data-widgo-sr=""> {labels.differs}</span>}
  </>
);

function Cards(props: ViewProps): React.JSX.Element {
  const { items, rows, labels, visiting, max } = props;
  return (
    // --rows lets every card share the list's rows, so a long title moves them all.
    <ul data-widgo-sh-cards="" style={{ "--rows": rows.length + 2 } as CSSProperties}>
      {items.map((entry) => (
        <li key={entry.id} data-widgo-sh-card="">
          <Picture entry={entry} />
          <h3>
            <Title entry={entry} />
          </h3>
          <dl>
            {rows.map((r) => (
              <div key={r.key} {...r.attrs}>
                <dt>
                  <Name row={r} labels={labels} />
                </dt>
                <dd>{value(entry, r.key)}</dd>
              </div>
            ))}
          </dl>
          {props.remove(entry)}
        </li>
      ))}
      {!visiting && items.length < max && (
        <li data-widgo-sh-more="">
          <ActionButton data-widgo-sh-add="" onAction={props.onClose}>
            <Icon d="M12 5v14M5 12h14" />
            {labels.add}
          </ActionButton>
        </li>
      )}
    </ul>
  );
}

function Table(props: ViewProps): React.JSX.Element {
  const { items, rows, labels } = props;
  return (
    <div data-widgo-sh-scroll="">
      <table data-widgo-sh-table="">
        <thead>
          <tr>
            <td />
            {items.map((entry) => (
              <th key={entry.id} scope="col">
                <Picture entry={entry} />
                <Title entry={entry} />
                {props.remove(entry)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} {...r.attrs}>
              <th scope="row">
                <Name row={r} labels={labels} />
              </th>
              {items.map((entry) => (
                <td key={entry.id}>{value(entry, r.key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Outside the component, so it runs when the field appears and not on every render.
const selectAll = (el: HTMLInputElement | null) => {
  el?.focus();
  el?.select();
};

function CopyLink({
  items,
  param,
  labels,
  say,
}: Pick<CompareProps, "items" | "labels" | "say"> & { param: string }): React.JSX.Element {
  const [state, setState] = useState<"copied" | "failed" | null>(null);
  const link = () =>
    shareLink(
      location.href,
      param,
      items.map((e) => e.id),
    );
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState(null), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  // No clipboard without https or permission: hand the link over instead.
  if (state === "failed") {
    return (
      <input
        ref={selectAll}
        readOnly
        value={link()}
        aria-label={labels.copyLink}
        data-widgo-sh-link=""
      />
    );
  }
  const copied = state === "copied";
  return (
    <ActionButton
      data-widgo-sh-copy=""
      onAction={async () => {
        try {
          await navigator.clipboard.writeText(link());
          setState("copied");
          say(`${labels.copied}.`);
        } catch {
          setState("failed");
        }
      }}
    >
      <Icon d={copied ? CHECK : LINK_ICON} size={16} />
      {copied ? labels.copied : labels.copyLink}
    </ActionButton>
  );
}
