import { useId, useRef, useState } from "react";
import type { ConflictPick } from "../core/conflict";
import type { Clash } from "../core/conflict-merge";
import { Icon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import { isEscape, useIsoLayoutEffect } from "../react/shared/dialog";
import { useStore } from "../react/shared/use-store";
import { Draft, Name, SIDES, usePair, Value, type View } from "./fields";

const CHECK = "M20 6 9 17l-5-5";
const GAP = 4;
const EDGE = 8;

/** The record as it will be saved, one line per field; a clash is a button with a menu. */
export function Swap({
  view,
  clashes,
  merged,
}: {
  view: View;
  clashes: readonly Clash[];
  merged: Record<string, unknown>;
}): React.JSX.Element {
  return (
    <dl data-widgo-cf-record="">
      {[...view.fields.keys()].map((key) => {
        const clash = clashes.find((c) => c.key === key);
        return clash ? (
          <Line key={key} view={view} clash={clash} />
        ) : (
          <div key={key} data-widgo-cf-line="">
            <dt>
              <Name view={view} name={key} />
            </dt>{" "}
            <dd>
              <Value view={view} name={key} value={merged[key]} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Puts the menu under its button, or over it when that has more room. Reads the page once. */
function place(menu: HTMLElement, button: HTMLElement): void {
  const { style } = menu;
  const r = button.getBoundingClientRect();
  const width = Math.min(Math.max(r.width, 260), innerWidth - 2 * EDGE);
  const start = getComputedStyle(button).direction === "rtl" ? r.right - width : r.left;
  const left = Math.max(EDGE, Math.min(start, innerWidth - width - EDGE));
  // Its height depends on its width, so that comes first.
  style.width = `${width}px`;
  style.left = `${left}px`;
  const below = innerHeight - r.bottom;
  const up = r.top > below && menu.offsetHeight > below - GAP - EDGE;
  style.maxHeight = `${(up ? r.top : below) - GAP - EDGE}px`;
  style[up ? "bottom" : "top"] = `${(up ? innerHeight - r.top : r.bottom) + GAP}px`;
  style.transformOrigin = `${r.left + r.width / 2 - left}px ${up ? "100%" : "0"}`;
}

function Line({ view, clash }: { view: View; clash: Clash }): React.JSX.Element {
  const { store, labels, fields } = view;
  const { key } = clash;
  const id = useId();
  const pick = useStore(store, (s) => s.picks.get(key));
  const pair = usePair(view, clash);
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  /** What gets focus once the menu is gone; nothing when it was closed by looking elsewhere. */
  const next = useRef<string | null>(null);

  function close(selector: string) {
    next.current = selector;
    setOpen(false);
  }

  useIsoLayoutEffect(() => {
    const el = line.current as HTMLElement;
    if (!open) {
      if (next.current) el.querySelector<HTMLElement>(next.current)?.focus();
      next.current = null;
      return;
    }
    const menu = el.querySelector('[role="menu"]') as HTMLElement;
    const button = el.querySelector("button") as HTMLElement;
    // Above everything, so neither the dialog nor its scrolling body can cut it off.
    menu.showPopover?.();
    place(menu, button);
    const item = menu.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.firstChild;
    (item as HTMLElement).focus({ preventScroll: true });
    const top = () => button.getBoundingClientRect().top;
    const placed = top();
    // It is placed once, so it goes when the page moves under it. A scroll event alone doesn't
    // say that: Safari sends it late, for a scroll from before the menu opened.
    const away = (e: Event) => {
      const at = e.target as Node;
      if (menu.contains(at) || (e.type === "pointerdown" && button.contains(at))) return;
      if (e.type !== "scroll" || Math.abs(top() - placed) > 2) setOpen(false);
    };
    const events = ["pointerdown", "scroll", "resize"];
    for (const type of events) window.addEventListener(type, away, true);
    return () => {
      for (const type of events) window.removeEventListener(type, away, true);
    };
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    const items = [...e.currentTarget.children] as HTMLElement[];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (to !== undefined) items.at(to % items.length)?.focus();
    else if (isEscape(e)) {
      // Only the menu: the dialog listens for the same key.
      e.stopPropagation();
      close("button");
    } else {
      // The browser then moves on from the button.
      if (e.key === "Tab") close("button");
      return;
    }
    e.preventDefault();
  }

  const item = (value: ConflictPick) => (
    <ActionButton
      key={value}
      role="menuitemradio"
      aria-checked={pick === value}
      tabIndex={-1}
      data-widgo-cf-item=""
      onAction={() => {
        store.choose(key, value);
        close(value === "other" ? "[data-widgo-cf-write]" : "button");
      }}
    >
      {value === "other" ? (
        labels.other
      ) : (
        <>
          <span data-widgo-cf-side="">{labels[value]}</span> {pair[value]}
        </>
      )}
      <Icon d={CHECK} size={16} />
    </ActionButton>
  );

  return (
    <div ref={line} data-widgo-cf-line="" data-clash="" data-open={pick ? undefined : ""}>
      <dt>
        <Name view={view} name={key} id={`${id}n`} />
      </dt>{" "}
      <dd>
        <ActionButton
          id={`${id}b`}
          aria-labelledby={`${id}n ${id}b`}
          aria-haspopup="menu"
          aria-expanded={open}
          data-widgo-cf-swap=""
          onAction={() => (open ? close("button") : setOpen(true))}
          onKeyDown={(e) => {
            if (!/^Arrow(Down|Up)$/.test(e.key)) return;
            e.preventDefault();
            setOpen(true);
          }}
        >
          {pick === "mine" || pick === "theirs" ? (
            <Value view={view} name={key} value={clash[pick]} />
          ) : (
            <span>{pick ? labels.other : labels.pick}</span>
          )}
          <Icon d="m6 9 6 6 6-6" size={16} />
        </ActionButton>
        {pick === "other" && <Draft view={view} clash={clash} />}
        {open && (
          <div
            // React 18 doesn't know the attribute by its camel-case name.
            {...{ popover: "manual" }}
            role="menu"
            aria-labelledby={`${id}n`}
            data-widgo-cf-menu=""
            onKeyDown={onKeyDown}
          >
            {SIDES.map(item)}
            {fields.get(key)?.editable && item("other")}
          </div>
        )}
      </dd>
    </div>
  );
}
