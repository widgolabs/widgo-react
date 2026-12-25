import { type CSSProperties, type RefObject, useRef } from "react";
import { attempt, holds, lean, type ShelfEntry } from "../core/shelf";
import { safeAvatarSrc } from "../core/url";
import { XIcon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import { matches, useIsoLayoutEffect } from "../react/shared/dialog";
import { fill } from "./labels";

const LINK = /^(?:https?|mailto|tel):$/;

/** The href if its scheme is allowed (relative ones resolve to https), else undefined. */
function safeHref(url = ""): string | undefined {
  // The parser strips tabs, newlines and case, so "java\tscript:" can't slip through.
  const safe = () => LINK.test(new URL(url, "https://widgo.invalid").protocol);
  return url && attempt(safe, false) ? url : undefined;
}

/** The item's image, or its initial. `named` when no title stands beside it. */
export function Picture({
  entry,
  named,
}: {
  entry: ShelfEntry;
  named?: boolean;
}): React.JSX.Element {
  const src = entry.image && safeAvatarSrc(entry.image);
  if (src) {
    return (
      <img data-widgo-sh-image="" src={src} alt={named ? entry.title : ""} draggable={false} />
    );
  }
  const name = named ? { role: "img", "aria-label": entry.title } : { "aria-hidden": true };
  return (
    <span data-widgo-sh-image="" {...name}>
      {[...entry.title.trim()][0]?.toUpperCase()}
    </span>
  );
}

export function Title({ entry }: { entry: ShelfEntry }): React.JSX.Element {
  const href = safeHref(entry.href);
  const Tag = href ? "a" : "span";
  return (
    <Tag data-widgo-sh-title="" href={href}>
      {entry.title}
    </Tag>
  );
}

export type RemoveProps = { label: string; onRemove: (id: string) => void };

const REMOVE = "[data-widgo-sh-remove]";

export function RemoveButton({
  entry,
  label,
  onRemove,
}: { entry: ShelfEntry } & RemoveProps): React.JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <ActionButton
      ref={ref}
      aria-label={fill(label, { title: entry.title })}
      data-widgo-sh-remove=""
      onAction={() => {
        // The button goes with its item, which would leave focus on the page: hand it on first.
        const me = ref.current as HTMLButtonElement;
        const scope = me.closest("[data-widgo-sh-panel],[data-widgo-sh-shelf]") as HTMLElement;
        const all = [...scope.querySelectorAll<HTMLElement>(REMOVE)];
        const i = all.indexOf(me);
        const next =
          all[i + 1] ??
          all[i - 1] ??
          scope.querySelector<HTMLElement>("[data-widgo-sh-close]") ??
          scope.closest<HTMLElement>("[data-widgo-sh]");
        // The root sits wherever the host put it, so focusing it must not scroll there.
        next?.focus({ preventScroll: !all[1] });
        onRemove(entry.id);
      }}
    >
      <XIcon size={12} strokeWidth={3} />
    </ActionButton>
  );
}

/** The least scrolling that brings a stretch into view, with room for its badge. */
const reveal = (scroll: number, view: number, from: number, size: number) =>
  Math.max(from + size + 14 - view, Math.min(scroll, from - 14));

/** A row of thumbnails, with the free places after them. */
export function Thumbs({
  items,
  slots,
  landing,
  at,
  onName,
  ...remove
}: {
  items: readonly ShelfEntry[];
  slots: number;
  /** The item still on its way: its place is held, but it isn't shown yet. */
  landing?: string;
  /** Where the first free place stands, open for what is held over the shelf. */
  at?: number;
  /** Which one is pointed at or has focus, for a shelf that shows its title. */
  onName?: (id?: string) => void;
} & RemoveProps): React.JSX.Element {
  const row = useRef<HTMLUListElement>(null);
  const places = Array.from({ length: slots }, (_, i) => items.length + i);
  const known = useRef(items);
  useIsoLayoutEffect(() => {
    const el = row.current as HTMLUListElement;
    // The ghost needs the new one in view to land on.
    const i = items.findIndex((e) => !holds(known.current, e.id));
    const li = el.children[i] as HTMLElement | undefined;
    known.current = items;
    if (!li) return;
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = li;
    el.scrollLeft = reveal(el.scrollLeft, el.clientWidth, x - el.offsetLeft, w);
    el.scrollTop = reveal(el.scrollTop, el.clientHeight, y - el.offsetTop, h);
  }, [items]);
  const name = (id?: string) => () => onName?.(id);
  // Parted with `order`: moving the elements would drop focus and restart their transitions.
  const stand = (id: string, after: boolean) =>
    ({ "--lean": `${lean(id)}deg`, order: after ? 1 : undefined }) as CSSProperties;
  return (
    <ul ref={row} data-widgo-sh-thumbs="">
      {items.map((entry, i) => (
        <li
          key={entry.id}
          data-widgo-sh-thumb=""
          data-new={flag(entry.id === landing)}
          title={onName ? undefined : entry.title}
          style={stand(entry.id, i >= (at ?? items.length))}
          onPointerEnter={name(entry.id)}
          onPointerLeave={name()}
          onFocus={name(entry.id)}
          onBlur={name()}
        >
          <Picture entry={entry} named />
          <RemoveButton entry={entry} {...remove} />
        </li>
      ))}
      {/* Keyed by place, so a slot that stays put is the same one after a change before it. */}
      {places.map((place, i) => (
        <li
          key={`slot ${place}`}
          data-widgo-sh-slot=""
          data-gap={flag(at !== undefined && !i)}
          aria-hidden="true"
          style={stand(`${place}`, i > 0)}
        />
      ))}
    </ul>
  );
}

type Box = { x: number; y: number; w: number; h: number };

/** Laid out, not drawn: untouched by scrolling, entrances and slides still running. */
export function layoutBox(el: HTMLElement): Box {
  const { offsetWidth: w, offsetHeight: h } = el;
  let x = w / 2;
  let y = h / 2;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { x, y, w, h };
}

/** An attribute that is there or not. */
export const flag = (on: unknown): "" | undefined => (on ? "" : undefined);

export const reduced = (): boolean => matches("(prefers-reduced-motion: reduce)");

/** Nothing travels for a visitor who asked for that, or for a key press. */
const isStill = (el: Element | null) => reduced() || !!el?.closest("[data-keys]");

const MOVES = "li,[data-widgo-sh-plate],[data-widgo-sh-count],[data-widgo-sh-compare]";

/**
 * Slides everything on the shelf from where it was to where a change put it, so the shelf grows
 * and closes up instead of jumping. `null` while the shelf is out of sight.
 */
export function useSlide(shelf: RefObject<HTMLElement | null>, change: string | null): void {
  const before = useRef(new Map<Element, Box>());
  useIsoLayoutEffect(() => {
    const old = before.current;
    const now = new Map<Element, Box>();
    before.current = now;
    if (change === null) return;
    const still = isStill(shelf.current);
    for (const el of shelf.current?.querySelectorAll<HTMLElement>(MOVES) ?? []) {
      const b = layoutBox(el);
      const a = old.get(el);
      // Measured even when nothing may move, or the next change would slide from an old place.
      now.set(el, b);
      if (!a || still || !el.animate) continue;
      const x = a.x - b.x;
      const y = a.y - b.y;
      // `add` keeps a slide that is still running, so quick changes blend instead of restarting.
      const how = { duration: 260, easing: "cubic-bezier(0.32,0.72,0,1)" };
      if (x || y) {
        el.animate({ translate: [`${x}px ${y}px`, "0px 0px"] }, { ...how, composite: "add" });
      }
      if (el.matches("[data-widgo-sh-plate]")) {
        el.animate({ scale: [`${a.w / b.w} ${a.h / b.h}`, "1 1"] }, how);
      }
    }
  }, [shelf, change]);
}

/** How far above its place the ghost lets go; the stylesheet holds a new thumbnail there. */
export const DROP = 8;

/** The new one falls the last bit onto the shelf, and those beside it feel it. */
export function useSettle(shelf: RefObject<HTMLElement | null>, landing: string | undefined): void {
  const fresh = useRef<HTMLElement | null>(null);
  useIsoLayoutEffect(() => {
    const el = fresh.current;
    fresh.current = (landing && shelf.current?.querySelector<HTMLElement>("[data-new]")) || null;
    if (!el?.animate || landing || isStill(el)) return;
    const { x, y } = layoutBox(el);
    const fall = [`0px ${-DROP}px`, "0px 2px", "0px 0px"];
    // Added to what still runs: the shelf may be sliding under both of them.
    const how: KeyframeAnimationOptions = { duration: 170, composite: "add" };
    el.animate({ translate: fall, easing: ["ease-in", "ease-out"] }, how);
    for (const by of [el.previousElementSibling, el.nextElementSibling]) {
      if (!by?.matches("[data-widgo-sh-thumb]")) continue;
      const b = layoutBox(by as HTMLElement);
      // In a pile they are all in the same place, and there is no aside to move to.
      const aside = `${Math.sign(b.x - x) * 3}px ${Math.sign(b.y - y) * 3}px`;
      by.animate({ translate: ["0px 0px", aside, "0px 0px"], easing: "ease-out" }, how);
    }
  }, [shelf, landing]);
}
