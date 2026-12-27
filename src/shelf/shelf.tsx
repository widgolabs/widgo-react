import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { holds, lean, type ShelfEntry, sharedIds, shareLink, shelfStore } from "../core/shelf";
import { centre, listen, rectOf, type ShelfDragState, shelfDrag } from "../core/shelf-drag";
import { Icon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import { useIsoLayoutEffect } from "../react/shared/dialog";
import { Compare } from "./compare";
import { Ghost, type Landing } from "./ghost";
import { defaultShelfLabels, fill } from "./labels";
import {
  DROP,
  flag,
  layoutBox,
  Picture,
  RemoveButton,
  Thumbs,
  Title,
  useSettle,
  useSlide,
} from "./thumbs";
import type { ShelfProps } from "./types";
import { useShelfState } from "./use-shelf";

/** How many places the tray and the bar always show, filled or not. */
const PLACES = 4;
const LEAVE_MS = 250;
const LINGER_MS = 1200;
/** A picture with a plus. */
const PICTURE =
  "M16 5h6M19 2v6M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7M6 21 17 11l4 4M7 8.5a1 1 0 0 0 3 0 1 1 0 0 0-3 0";

const none = () => null;

/** Focuses the first that takes it: a hidden control doesn't. */
function focusFirst(...els: (HTMLElement | null | undefined)[]): void {
  for (const el of els) {
    el?.focus({ preventScroll: true });
    if (el && document.activeElement === el) return;
  }
}

/** The part of `stack`, `zone` and `edge` that opens: pinned by a press until Esc or one outside. */
function usePinned(shelf: RefObject<HTMLElement | null>, toggle: RefObject<HTMLElement | null>) {
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!pinned) return;
    const onDown = (e: Event) => {
      if (!shelf.current?.contains(e.target as Node)) setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      setPinned(false);
      if (shelf.current?.contains(document.activeElement)) toggle.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinned, shelf, toggle]);
  return [pinned, setPinned] as const;
}

/** A mouse resting on it opens `edge`; slipping off for a moment doesn't shut it. */
function useHover() {
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const to = (next: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    if (next) setHover(true);
    else timer.current = setTimeout(() => setHover(false), LEAVE_MS);
  };
  return [hover, setHover, { onPointerEnter: to(true), onPointerLeave: to(false) }] as const;
}

/** True during a drag and for a moment after it lands, so the visitor sees where it went. */
function useLinger(phase: NonNullable<ShelfDragState>["phase"] | undefined): boolean {
  const [stay, setStay] = useState(false);
  useEffect(() => {
    if (phase) {
      if (phase !== "land") setStay(phase === "drag");
      return;
    }
    const timer = setTimeout(() => setStay(false), LINGER_MS);
    return () => clearTimeout(timer);
  }, [phase]);
  return stay || phase === "drag";
}

/** A place on the page for keeping things while browsing, to see them side by side. */
export function Shelf(props: ShelfProps): React.JSX.Element {
  const {
    variant = "tray",
    compare = "cards",
    fields = [],
    differences = true,
    max = 4,
    position = "end",
    storageKey,
    share,
    open: controlled,
    defaultOpen = false,
    onCompare,
    surface = "solid",
    theme,
    labels: own,
    unstyled = false,
    className,
  } = props;
  const labels = { ...defaultShelfLabels, ...own };
  const param = share && (share.param ?? "shelf");
  const latest = useRef({ props, labels, compare, max, param });
  latest.current = { props, labels, compare, max, param };

  const store = shelfStore(storageKey);
  const { items } = useShelfState(store);
  const drag = shelfDrag(store);
  const moving = useSyncExternalStore(drag.subscribe, drag.getState, none);
  const phase = moving?.phase;
  const dragging = phase === "drag";
  const landing = phase === "land" ? moving?.entry.id : undefined;
  const empty = !items.length;
  const full = items.length >= max;
  const numbers = { count: items.length, max };
  const count = fill(labels.count, numbers);
  const hint = fill(labels.hint, numbers);

  const root = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dropArea = useRef<HTMLDivElement>(null);
  const list = useId();
  const bar = variant === "bar";
  const ledge = bar || variant === "tray";
  const edge = variant === "edge";
  const zone = variant === "zone";
  const row = () => shelf.current?.querySelector("[data-widgo-sh-thumbs]");

  const [pinned, setPinned] = usePinned(shelf, toggle);
  const [hover, setHover, hovering] = useHover();
  const lingering = useLinger(phase);
  const out = pinned || (edge && (hover || lingering));

  const [announced, setAnnounced] = useState("");
  // The same words twice would not change the text, and nothing would be read out.
  const say = useCallback(
    (text: string) => setAnnounced((was) => (was === text ? `${text} ` : text)),
    [],
  );
  const [shake, setShake] = useState<"a" | "b">();

  useIsoLayoutEffect(() => store.setMax(max), [store, max]);

  // From the store rather than from renders, so what was there on load is neither news nor a change.
  useEffect(() => {
    let was = store.getState();
    return store.subscribe(() => {
      const now = store.getState();
      const { items, notice } = now;
      const { props, labels } = latest.current;
      const changed = items !== was.items;
      const fresh = notice !== was.notice && notice;
      was = now;
      if (fresh) {
        const words = {
          added: labels.announceKept,
          already: labels.already,
          full: labels.full,
          removed: labels.announceRemoved,
          cleared: labels.announceCleared,
        };
        say(fill(words[fresh.kind], { ...fresh, max: now.max }));
        // Two names for one shake: a new one restarts it.
        if (/full|already/.test(fresh.kind)) setShake((s) => (s === "a" ? "b" : "a"));
      }
      if (!items.length) setPinned(false);
      if (changed) props.onChange?.(items);
    });
  }, [store, say, setPinned]);

  useIsoLayoutEffect(() => {
    const target = () => {
      const el = zone ? dropArea.current : shelf.current;
      return el && rectOf(el);
    };
    drag.target = target;
    drag.place = (p) => {
      const { items, max } = store.getState();
      const id = drag.getState()?.entry.id;
      const el = row();
      // The pile and the zone have no row, and what won't be taken gets no room.
      if (!el || items.length >= max || holds(items, id)) return;
      const rtl = el.matches(":dir(rtl)");
      return [...el.querySelectorAll<HTMLElement>("[data-widgo-sh-thumb]")].filter((li) => {
        const { x, y } = layoutBox(li);
        return edge ? y - el.scrollTop < p.y : x - el.scrollLeft < p.x !== rtl;
      }).length;
    };
    return () => {
      // Another shelf may have taken over in the same commit.
      if (drag.target !== target) return;
      drag.target = drag.place = null;
      drag.cancel();
      drag.settle();
    };
  }, [drag, store, edge, zone]);

  // The stylesheet holds still for the keyboard, and it can't tell by itself.
  useEffect(() => {
    const on = (e: Event) => root.current?.toggleAttribute("data-keys", e.type === "keydown");
    return listen({ keydown: on, pointerdown: on, pointermove: on });
  }, []);

  const [isOpen, setIsOpen] = useState(defaultOpen);
  const open = compare !== false && (controlled ?? isOpen);
  const setOpen = useCallback((next: boolean) => {
    const { props } = latest.current;
    if (props.open === undefined) setIsOpen(next);
    props.onOpenChange?.(next);
  }, []);
  const [sheet, setSheet] = useState(false);

  // Items from a link are shown beside the visitor's own, never in their place.
  const [visiting, setVisiting] = useState<readonly ShelfEntry[] | null>(null);
  const viewed = visiting ?? items;
  useEffect(() => {
    const { props, compare, max, param } = latest.current;
    const ids = param && compare !== false ? sharedIds(location.href, param, max) : [];
    if (!ids.length) return;
    let gone = false;
    // Called inside the promise, so a `resolve` that throws is the same as one that rejects.
    Promise.resolve(ids)
      .then(props.share?.resolve)
      .catch(() => [])
      .then((found) => {
        if (gone || !found?.length) return;
        setVisiting(found.slice(0, max));
        setOpen(true);
      });
    return () => {
      gone = true;
    };
  }, [setOpen]);
  // However the view closes, a reload shouldn't open the link again.
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open && visiting && param) {
      history.replaceState(history.state, "", shareLink(location.href, param, []));
    }
    was.current = open;
  }, [open, visiting, param]);

  // Removing the last one closes the view; opening it with nothing kept is the host's business.
  const had = useRef(false);
  useIsoLayoutEffect(() => {
    if (open && had.current && !viewed.length) setOpen(false);
    had.current = viewed.length > 0;
  }, [open, viewed, setOpen]);

  const opener = useRef<HTMLElement | null>(null);
  useIsoLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  const restore = () => {
    const el = opener.current;
    const gone = empty && root.current?.contains(el);
    focusFirst(gone ? null : el, empty ? null : toggle.current, root.current);
  };

  const slots = full
    ? 0
    : Math.max(landing ? 0 : 1, ledge ? Math.min(max, PLACES) - items.length : 0);
  const at = moving?.at;
  useSlide(
    shelf,
    empty && !dragging ? null : `${items.map((e) => e.id).join()} ${slots} ${at} ${labels.count}`,
  );
  useSettle(shelf, landing);

  /** Where the new thumbnail will rest, whatever is still moving there now. */
  const land = (): Landing => {
    const el = shelf.current as HTMLElement;
    const picture =
      edge && !out ? null : el.querySelector<HTMLElement>("[data-new] [data-widgo-sh-image]");
    if (picture && landing) {
      const { x, y, w: size } = layoutBox(picture);
      const { scrollLeft = 0, scrollTop = 0 } = row() ?? {};
      return {
        x: x - scrollLeft,
        y: y - scrollTop - DROP,
        size,
        lean: ledge ? lean(landing) : 0,
      };
    }
    const target = toggle.current ?? el;
    const box = rectOf(target);
    // A tab may be half way out, and the ghost goes where it is; a pill is only just arriving.
    const { x, y } = edge ? centre(box) : layoutBox(target);
    return { x, y, size: Math.min(box.width, box.height), lean: 0, into: true };
  };

  const [named, setNamed] = useState<string>();
  const remove = { label: labels.remove, onRemove: store.remove };
  const thumbs = (
    <Thumbs
      items={items}
      slots={slots}
      landing={landing}
      at={at}
      onName={ledge ? setNamed : undefined}
      {...remove}
    />
  );
  const plate = <span data-widgo-sh-plate="" aria-hidden="true" />;
  // What was dropped is under the pointer, but the new count is the news.
  const title = lingering ? undefined : items.find((e) => e.id === named)?.title;
  const counter = <span data-widgo-sh-count="">{title ?? count}</span>;
  const action = (compare !== false || onCompare) && (
    <ActionButton
      data-widgo-sh-compare=""
      aria-disabled={items.length < 2 || undefined}
      onAction={() => {
        if (items.length < 2) return say(hint);
        if (pinned) {
          // The list goes, and this button with it.
          setPinned(false);
          toggle.current?.focus();
        }
        onCompare?.(items);
        if (compare === false) return;
        setVisiting(null);
        setOpen(true);
      }}
    >
      {labels.compare}
    </ActionButton>
  );
  const toggler = (part: string, children: ReactNode) => (
    <ActionButton
      ref={toggle}
      {...{ [`data-widgo-sh-${part}`]: "" }}
      aria-label={`${labels.shelf}, ${count}`}
      aria-expanded={out}
      aria-controls={list}
      onAction={() => {
        setPinned(!pinned);
        if (pinned) setHover(false);
      }}
    >
      {children}
    </ActionButton>
  );

  return (
    <div
      ref={root}
      className={className}
      tabIndex={-1}
      data-widgo-sh=""
      data-styled={unstyled ? "false" : "true"}
      data-variant={variant}
      data-compare={compare || undefined}
      data-position={position}
      data-surface={surface}
      data-theme={theme}
      data-state={open ? "open" : "closed"}
      data-empty={flag(empty)}
      data-full={flag(full)}
      data-dragging={flag(dragging)}
      data-over={flag(moving?.over)}
      data-landing={flag(landing)}
      data-lingering={flag(lingering)}
      data-fullscreen={flag(sheet)}
    >
      <section
        ref={shelf}
        aria-label={labels.shelf}
        data-widgo-sh-shelf=""
        data-out={flag(out)}
        data-shake={shake}
        {...(edge && hovering)}
      >
        {ledge && (
          <>
            {thumbs}
            <div data-widgo-sh-lip="">
              {plate}
              {bar ? (
                <>
                  <p data-widgo-sh-text="">
                    {counter}
                    <span data-widgo-sh-hint="">
                      {full ? labels.full : dragging ? labels.drop : hint}
                    </span>
                  </p>
                  {!empty && (
                    <ActionButton
                      data-widgo-sh-clear=""
                      onAction={() => {
                        root.current?.focus({ preventScroll: true });
                        store.clear();
                      }}
                    >
                      {labels.clear}
                    </ActionButton>
                  )}
                </>
              ) : (
                counter
              )}
              {action}
            </div>
          </>
        )}
        {(zone || variant === "stack") && (
          <>
            <div id={list} data-widgo-sh-list="">
              {plate}
              <ul>
                {items.map((entry) => (
                  <li key={entry.id}>
                    <Picture entry={entry} />
                    <Title entry={entry} />
                    <RemoveButton entry={entry} {...remove} />
                  </li>
                ))}
              </ul>
              {action}
            </div>
            {zone
              ? toggler("pill", counter)
              : toggler(
                  "pile",
                  <>
                    {plate}
                    <span data-widgo-sh-fan="">
                      {empty && <span data-widgo-sh-slot="" data-gap={flag(moving?.over)} />}
                      {items.slice(-3).map((entry) => (
                        <span
                          key={entry.id}
                          data-widgo-sh-thumb=""
                          data-new={flag(entry.id === landing)}
                        >
                          <Picture entry={entry} />
                        </span>
                      ))}
                    </span>
                    {counter}
                  </>,
                )}
          </>
        )}
        {edge && (
          <>
            {toggler("tab", <span data-widgo-sh-count="">{items.length}</span>)}
            <div id={list} data-widgo-sh-column="">
              {plate}
              {thumbs}
              {action}
            </div>
          </>
        )}
      </section>
      {zone && (
        <div ref={dropArea} data-widgo-sh-drop="" aria-hidden="true">
          {/* Not a border: 1.5px of one is drawn as 1px, and its dashes bunch at the corners. */}
          <svg data-widgo-sh-outline="" aria-hidden="true">
            <rect width="100%" height="100%" rx="20" />
          </svg>
          <Icon d={PICTURE} size={36} strokeWidth={1.5} />
          <span>{full ? labels.full : labels.drop}</span>
          <span data-widgo-sh-room="">{fill(labels.dropCount, numbers)}</span>
        </div>
      )}
      {moving && <Ghost key={moving.n} drag={drag} state={moving} land={land} />}
      <div data-widgo-sr="" aria-live="polite">
        {announced}
      </div>
      {compare !== false && (
        <Compare
          open={open}
          kind={compare}
          items={viewed}
          visiting={!!visiting}
          fields={fields}
          differences={differences}
          max={max}
          labels={labels}
          param={param}
          announced={announced}
          say={say}
          onClose={() => setOpen(false)}
          onClosed={() => setVisiting(null)}
          sheet={sheet}
          onFullscreen={setSheet}
          onRemove={store.remove}
          onKeep={() => {
            // Stops at the first that doesn't fit, which says that the shelf is full.
            visiting?.every((e) => holds(items, e.id) || store.add(e) === "added");
            setOpen(false);
          }}
          restore={restore}
          shelf={shelf}
        />
      )}
    </div>
  );
}
