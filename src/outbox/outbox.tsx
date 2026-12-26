import { useEffect, useId, useMemo, useRef, useState } from "react";
import { heldKeys, needsSomebody, type OutboxItem, type OutboxStatus } from "../core/outbox";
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
import { defaultOutboxLabels, plural } from "./labels";
import { PATHS, Row, type RowAction } from "./list";
import type { OutboxProps } from "./types";
import { useOutbox } from "./use-outbox";

/** A state has to hold this long before it is announced, or a quick save shows up. */
const CALM = 500;
/** How long "All sent" stays. */
const GOODBYE = 2_000;
/** The popover's distance from the edges of the window. */
const EDGE = 12;

/** What is waiting to be sent, what came of it, and a way to settle what needs somebody. */
export function Outbox<P>(props: OutboxProps<P>): React.JSX.Element {
  const {
    outbox,
    variant = "pill",
    position = variant === "bar" ? "bottom" : "end",
    onReview,
    max = 50,
    open: controlled,
    defaultOpen = false,
    locale,
    theme,
    unstyled = false,
    className,
  } = props;
  const inline = variant === "inline";
  const bar = variant === "bar";
  const base = useId();
  // The handlers of the latest render, without re-creating what closes over them.
  const latest = useRef(props);
  latest.current = props;

  // By content: a new object with the same words must not reach the rows.
  const words = JSON.stringify(props.labels);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `words` stands for the labels
  const labels = useMemo(() => ({ ...defaultOutboxLabels, ...props.labels }), [words]);

  const { items, status, waiting, needs, connection, kept, allSent } = useOutbox(outbox);
  // One that needs somebody comes first, whatever else is going on.
  const kind: OutboxStatus = needs ? "needs" : status;
  const [calm, setCalm] = useState<OutboxStatus>("empty");
  useEffect(() => {
    if (kind === calm) return;
    const timer = setTimeout(() => setCalm(kind), CALM);
    return () => clearTimeout(timer);
  }, [kind, calm]);

  // Whether the outbox emptied by sending, or because the rest was discarded.
  const sentBefore = useRef(allSent);
  if (items.length) sentBefore.current = allSent;
  const sent = allSent !== sentBefore.current;

  const heading =
    kind === "empty"
      ? sent
        ? labels.sent
        : labels.empty
      : plural(labels[kind], kind === "needs" ? needs : waiting, locale);
  const short =
    kind === "empty"
      ? labels.saved
      : kind === "sending"
        ? labels.saving
        : plural(labels[`${kind}Short`], needs || waiting, locale);

  // ---- Read out ----

  const [said, setSaid] = useState("");
  const before = useRef(calm);
  const news = {
    empty: sent ? labels.sent : "",
    sending: before.current === "waiting" ? labels.saidBack : "",
    waiting: labels.saidOffline,
    needs: heading,
  }[calm];
  // biome-ignore lint/correctness/useExhaustiveDependencies: said when the state changes, not when the words do
  useEffect(() => {
    if (before.current === calm) return;
    before.current = calm;
    setSaid(news);
  }, [calm]);

  // ---- Open and closed ----

  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const setOpen = useMemo(
    () => (next: boolean) => {
      setOwn(next);
      latest.current.onOpenChange?.(next);
    },
    [],
  );
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  /** The list is in the page: open, or on its way out. */
  const [drawn, setDrawn] = useState(false);
  const [shown, setShown] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [asking, setAsking] = useState<string>();

  useIsoLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (open) {
      if (el.hasAttribute("open")) closeDialog(el);
      else opener.current = document.activeElement;
      // A popover becomes a modal sheet on a small screen, decided once per open.
      const modal = !bar && matches("(max-width: 639px)");
      setSheet(modal);
      setDrawn(true);
      showDialog(el, modal);
      return nextFrame(() => setShown(true));
    }
    const back = () => {
      const from = opener.current as HTMLElement | null;
      (from?.isConnected && from !== document.body ? from : trigger.current)?.focus();
    };
    const restore = el.contains(document.activeElement);
    setShown(false);
    setAsking(undefined);
    if (restore) back();
    return afterTransition(el, () => {
      const active = document.activeElement;
      closeDialog(el);
      setDrawn(false);
      setSheet(false);
      // Only if focus has nowhere better to be.
      if (restore && (!active || active === document.body || el.contains(active))) back();
    });
  }, [open, bar]);

  // The panel itself takes focus, so its heading is read and Tab starts at the first button.
  useEffect(() => {
    if (open && shown) panel.current?.focus();
  }, [open, shown]);

  // Beside the page, a press anywhere else closes it. The bar is part of the page and stays.
  useEffect(() => {
    if (!open || sheet || bar) return;
    const onPress = (e: Event) => {
      if (!e.composedPath().includes(root.current as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [open, sheet, bar, setOpen]);

  // The host decides where `inline` is, so its popover looks for room: as it opens, on a resize,
  // and when its button moves: with other words, or on a page that shows the changes too.
  useIsoLayoutEffect(() => {
    const el = panel.current;
    if (!inline || !open || sheet || !el) return;
    const place = () => {
      const r = (root.current as HTMLElement).getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      // Opened by itself, its button can be outside the window: then as if just scrolled into it.
      const most = innerHeight - (r.bottom - r.top);
      const above = Math.min(most, r.top);
      const below = Math.min(most, innerHeight - r.bottom);
      const up = below < 320 && above > below;
      const last = width - el.offsetWidth - EDGE;
      const end = r.right - el.offsetWidth;
      const rtl = getComputedStyle(el).direction === "rtl";
      // From the button's start, or from its end when that doesn't fit.
      const from = rtl ? (end < EDGE ? r.left : end) : r.left > last ? end : r.left;
      const x = Math.max(EDGE, Math.min(from, last)) - r.left;
      el.dataset.side = up ? "top" : "bottom";
      el.style.setProperty("--widgo-ob-x", `${x}px`);
      el.style.setProperty("--widgo-ob-room", `${(up ? above : below) - EDGE * 2}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [inline, open, sheet, short, items]);

  // ---- There and gone ----

  /** The pill or bar: absent, there, or on its way out. */
  const [phase, setPhase] = useState<"gone" | "in" | "out">("gone");
  const [held, setHeld] = useState(false);
  const wanted =
    open || kind === "waiting" || kind === "needs" || (kind === "sending" && calm !== "empty");
  useEffect(() => {
    if (wanted) return setPhase("in");
    // Never from under the keyboard.
    if (phase !== "in" || kind !== "empty" || held) return;
    const timer = setTimeout(() => setPhase("out"), sent ? GOODBYE : CALM);
    return () => clearTimeout(timer);
  }, [wanted, phase, kind, held, sent]);
  useIsoLayoutEffect(() => {
    if (phase === "out" && trigger.current)
      return afterTransition(trigger.current, () => setPhase("gone"));
  }, [phase]);

  // ---- The list ----

  const list =
    open || drawn
      ? [...items.filter(needsSomebody), ...items.filter((i) => !needsSomebody(i))]
      : [];
  const order = useRef(list);
  order.current = list;
  /** Focus is in here. React keeps quiet about a button it removes, so it stays true for those. */
  const inside = useRef(false);
  /** Finds what takes the focus once the button that had it is gone; else the panel does. */
  const refocus = useRef<(() => Element | null | undefined) | null>(null);
  useEffect(() => {
    const el = panel.current;
    const find = refocus.current;
    refocus.current = null;
    if (!open || !el) return;
    const active = document.activeElement;
    if (find ? !el.contains(active) : inside.current && active === document.body)
      ((find?.() ?? el) as HTMLElement).focus();
  });

  /** What was asked for by hand is news again, also when it ends the same way. */
  const again = useMemo(
    () => (id?: string) => {
      before.current = "sending";
      setCalm("sending");
      setSaid("");
      latest.current.outbox.retry(id);
    },
    [],
  );
  const act = useMemo(
    () => (action: RowAction, item: OutboxItem) => {
      const { outbox, onReview } = latest.current;
      const { id } = item;
      if (action === "review") {
        // First, so whatever opens next isn't a dialog on a dialog.
        setOpen(false);
        return onReview?.(item as OutboxItem<P>);
      }
      const at = order.current.findIndex((i) => i.id === id);
      const button = (name: string) => `[data-widgo-ob-action${name}]`;
      refocus.current = () => {
        const el = panel.current as HTMLElement;
        const rows = [...el.querySelectorAll("[data-widgo-ob-item]")];
        if (action === "ask") return el.querySelector(button('="keep"'));
        if (action === "keep") return rows[at]?.querySelector(button('="ask"'));
        // What needs somebody comes first, so the next one has moved up into this place.
        return rows[at]?.querySelector(button("")) ?? el.querySelector(button(""));
      };
      setAsking(action === "ask" ? id : undefined);
      if (action === "discard") outbox.discard(id);
      if (action === "retry") again(id);
    },
    [setOpen, again],
  );
  const failed = items.filter((i) => i.status === "failed").length;
  const asked = items.find((i) => i.id === asking && needsSomebody(i));
  const dismiss = () => (asked ? act("keep", asked) : setOpen(false));

  const visible = inline || phase !== "gone" || open || drawn;
  const icon = kind === "empty" ? "sent" : kind === "needs" ? "failed" : kind;
  const keys = heldKeys(items);
  const all = connection === "failing" || failed > 1;
  const live = (
    <span data-widgo-sr="" aria-live="polite">
      {said}
    </span>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only watches where focus is
    <div
      ref={root}
      className={className}
      data-widgo-ob=""
      data-styled={unstyled ? "false" : "true"}
      data-variant={variant}
      data-position={inline ? undefined : position}
      data-status={kind}
      data-theme={theme}
      data-state={open ? "open" : "closed"}
      data-sheet={sheet ? "" : undefined}
      onFocus={(e) => {
        inside.current = true;
        setHeld(e.target.matches(":focus-visible"));
      }}
      onBlur={() => {
        inside.current = false;
        setHeld(false);
      }}
    >
      {visible && (
        <ActionButton
          ref={trigger}
          aria-expanded={open}
          aria-controls={open || drawn ? `${base}-panel` : undefined}
          data-widgo-ob-trigger=""
          data-out={phase === "out" && !open ? "" : undefined}
          onAction={() => setOpen(!open)}
        >
          <Icon d={PATHS[icon]} size={16} />
          <span data-widgo-ob-said="">{inline ? short : heading}</span>
        </ActionButton>
      )}
      {(open || drawn) && (
        <dialog
          ref={panel}
          id={`${base}-panel`}
          aria-labelledby={`${base}-title`}
          tabIndex={-1}
          data-widgo-ob-panel=""
          data-state={open && shown ? "open" : "closed"}
          onClick={(e) => {
            // A click on the dialog itself is on its backdrop, or on its own empty space.
            if (e.target !== e.currentTarget || !sheet) return;
            if (e.clientY < e.currentTarget.getBoundingClientRect().top) setOpen(false);
          }}
          onKeyDown={(e) => {
            if (!isEscape(e)) return;
            e.preventDefault();
            dismiss();
          }}
          onCancel={(e) => {
            if (e.target !== e.currentTarget) return;
            // The open state drives the close and its transition, not the browser.
            e.preventDefault();
            dismiss();
          }}
        >
          {sheet && <span data-widgo-sheet-handle="" aria-hidden="true" />}
          <div data-widgo-ob-header="">
            {/* The bar right beside it says the same, and closes it. */}
            <h2 id={`${base}-title`} data-widgo-ob-title="" data-widgo-sr={bar ? "" : undefined}>
              {heading}
            </h2>
            {!bar && (
              <ActionButton
                aria-label={labels.close}
                data-widgo-ob-close=""
                onAction={() => setOpen(false)}
              >
                <XIcon size={18} />
              </ActionButton>
            )}
            {items.length > 0 && (
              <p data-widgo-ob-note="">
                {connection !== "ok" && `${labels[connection]} `}
                {kept ? labels.kept : labels.unkept}
              </p>
            )}
          </div>
          {items.length > 0 && (
            <ul data-widgo-ob-list="">
              {list.slice(0, max).map((item) => (
                <Row
                  key={item.id}
                  id={`${base}-${item.id}`}
                  item={item}
                  held={!needsSomebody(item) && keys.has(item.key)}
                  asking={item.id === asking}
                  review={!!onReview}
                  labels={labels}
                  act={act}
                />
              ))}
              {list.length > max && (
                <li data-widgo-ob-more="">{plural(labels.more, list.length - max, locale)}</li>
              )}
            </ul>
          )}
          {all && (
            <div data-widgo-ob-footer="">
              <ActionButton
                data-widgo-ob-all=""
                onAction={() => {
                  refocus.current = () => null;
                  again();
                }}
              >
                {failed > 1 ? labels.retryAll : labels.tryNow}
              </ActionButton>
            </div>
          )}
          {/* Outside a modal nothing is read. */}
          {sheet && live}
        </dialog>
      )}
      {live}
    </div>
  );
}
