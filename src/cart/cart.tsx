import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { type CartState, left, plain } from "../core/cart";
import { type CartLine, formatMoney } from "../core/cart-compare";
import { XIcon } from "../react/icons";
import { ActionButton } from "../react/shared/button";
import {
  afterTransition,
  closeDialog,
  isEscape,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { useStore } from "../react/shared/use-store";
import { defaultCartLabels, fill, plural } from "./labels";
import { Review } from "./review";
import { Row, type View } from "./row";
import type { CartCheckProps } from "./types";
import { useCartStore } from "./use-cart";

const over = (s: CartState) => /idle|done/.test(s.status);

/** `steps`: where it is in cart `n`, by key, as the shop can add a question before it. */
type Spot = {
  n: number;
  key?: string;
  /** For when the key is gone. */
  index: number;
  back?: boolean;
  /** Came from the review, and goes back there. */
  once?: boolean;
};

/** Shows what the shop changed in a saved cart, and settles it before the order is confirmed. */
export function CartCheck(props: CartCheckProps): React.JSX.Element | null {
  const { variant = "list", placement = "dialog", locale, unstyled = false } = props;
  const modal = placement === "dialog";
  const id = useId();
  const latest = useRef(props);
  latest.current = props;

  const store = useCartStore(props);
  const asks = useStore(store, (s) => !over(s));
  const n = useStore(store, (s) => s.n);
  /** The cart that was closed without `open` to say so. */
  const [closed, setClosed] = useState(0);
  const visible = asks && (props.open ?? closed !== n);

  // Nothing is rendered before this has mounted, so a server and the browser agree.
  const [present, setPresent] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const inside = useRef(false);
  /** Whether the host thinks this is open. */
  const told = useRef(true);

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement | null;
    if (visible) {
      told.current = true;
      if (!panel) return setPresent(true);
      opener.current ??= document.activeElement as HTMLElement | null;
      if (modal && !panel.open) showDialog(panel, true);
      return nextFrame(() => setShown(true));
    }
    setShown(false);
    if (!panel) return;
    return afterTransition(panel, () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || panel.contains(active);
      if (modal) closeDialog(panel);
      setPresent(false);
      if (lost && (modal || inside.current)) opener.current?.focus();
      opener.current = null;
    });
  }, [visible, present, modal]);

  // The panel itself takes focus, so its title is read and Tab starts at the first control.
  useEffect(() => {
    if (visible && shown && modal) panelRef.current?.focus({ preventScroll: true });
  }, [visible, shown, modal]);

  // Both are replaced at once. The answers change far more often, and are followed by the parts
  // that show them.
  const changes = useStore(store, (s) => s.changes);
  const { rows } = store.getState();
  // biome-ignore lint/correctness/useExhaustiveDependencies: new rows are the trigger
  useEffect(() => {
    // The focused row may have gone with the last cart.
    if (inside.current && document.activeElement === document.body) panelRef.current?.focus();
  }, [changes]);

  const currency = useStore(store, (s) => s.currency);
  const was = useStore(store, (s) => s.was);
  const swaps = !!props.replacements;
  const notifies = !!props.onNotify;
  // By content, as a host writes them as a literal and every row takes them.
  const words = JSON.stringify(props.labels);
  const view: View = useMemo(() => {
    const labels = { ...defaultCartLabels, ...(words && JSON.parse(words)) };
    return { store, labels, locale, variant, currency, was, swaps, notifies };
  }, [store, words, locale, variant, currency, was, swaps, notifies]);
  const { labels } = view;

  // One that was left out and is back as it was asks nothing, but can still be undone.
  const steps = variant === "steps" ? changes.filter((r) => r.asks || !r.kinds.length) : [];
  const [spot, setSpot] = useState<Spot>({ n, index: 0 });
  const { key, index: last, back, once }: Spot = spot.n === n ? spot : { n, index: 0 };
  const found = steps.findIndex((r) => r.key === key);
  const index = found < 0 ? Math.min(last, steps.length) : found;
  const step = steps[index];
  const go = (to: number, way: Pick<Spot, "back" | "once"> = {}) =>
    // The review is the end, however many questions the shop puts before it.
    setSpot({ n, key: steps[to]?.key, index: steps[to] ? to : Infinity, ...way });
  const onward = () => go(once ? steps.length : index + 1);
  useEffect(() => {
    if (!spot.key && !spot.index) return;
    const next = "[data-widgo-ct-step] [role=group], [data-widgo-ct-review]";
    panelRef.current?.querySelector<HTMLElement>(next)?.focus();
  }, [spot]);

  if (!present) return null;

  function setOpen(value: boolean) {
    told.current = value;
    setClosed(value ? 0 : n);
    latest.current.onOpenChange?.(value);
  }
  function leave() {
    if (!visible) return;
    if (store.getState().status !== "saving") props.onCancel?.(store.result());
    setOpen(false);
  }
  async function confirm() {
    await store.confirm();
    // Closed on the way, and it didn't work: come back rather than lose it quietly.
    const done = over(store.getState());
    if (done === told.current) setOpen(!done);
  }

  const Panel = modal ? "dialog" : "section";
  return (
    <div
      className={props.className}
      data-widgo-ct=""
      data-styled={unstyled ? "false" : "true"}
      data-variant={variant}
      data-placement={placement}
      data-theme={props.theme}
    >
      <Panel
        ref={panelRef as React.RefObject<HTMLDialogElement>}
        aria-labelledby={id}
        tabIndex={-1}
        data-widgo-ct-panel=""
        data-state={visible && shown ? "open" : "closed"}
        onFocus={() => {
          inside.current = true;
        }}
        onBlur={() => {
          inside.current = false;
        }}
        onKeyDown={(e) => {
          if (!modal || !isEscape(e)) return;
          e.preventDefault();
          leave();
        }}
        onCancel={(e) => {
          // The open state drives the close and its transition, not the browser.
          e.preventDefault();
          leave();
        }}
      >
        <div data-widgo-ct-header="">
          <h2 id={id} data-widgo-ct-title="">
            {labels.title}
          </h2>
          <p data-widgo-ct-text="">{labels.intro}</p>
          {modal && (
            <ActionButton aria-label={labels.close} data-widgo-ct-close="" onAction={leave}>
              <XIcon size={18} />
            </ActionButton>
          )}
        </div>
        <Body view={view}>
          {step ? (
            <div data-widgo-ct-step="" data-back={back ? "" : undefined}>
              <p id={`${id}step`} data-widgo-ct-progress="">
                {fill(labels.step, { current: index + 1, total: steps.length })}
                <span
                  data-widgo-ct-bar=""
                  style={{ transform: `scaleX(${(index + 1) / steps.length})` }}
                />
              </p>
              <Row
                key={step.key}
                view={view}
                row={step}
                onAnswer={onward}
                describedBy={`${id}step`}
              />
            </div>
          ) : variant === "steps" ? (
            <Review
              view={view}
              rows={changes}
              steps={steps}
              onChange={(to) => go(to, { once: true })}
            />
          ) : (
            <>
              {changes.filter(plain).length > 1 && <AcceptAll view={view} />}
              <ul data-widgo-ct-rows="">
                {(variant === "receipt" ? rows : changes).map((row) => (
                  <Row key={row.key} view={view} row={row} />
                ))}
              </ul>
            </>
          )}
        </Body>
        <Note view={view}>{!modal && shown && labels.title}</Note>
        <Footer
          view={view}
          confirm={confirm}
          back={
            steps.length > 0 && index > 0 ? (
              <ActionButton data-widgo-ct-cancel="" onAction={() => go(index - 1, { back: true })}>
                {labels.back}
              </ActionButton>
            ) : (
              <ActionButton data-widgo-ct-cancel="" onAction={leave}>
                {labels.cancel}
              </ActionButton>
            )
          }
          next={
            step && (
              <ActionButton data-widgo-ct-confirm="" onAction={onward}>
                {labels.next}
              </ActionButton>
            )
          }
          empties={!!props.onEmpty}
        />
      </Panel>
    </div>
  );
}

function AcceptAll({ view: { store, labels } }: { view: View }): React.JSX.Element {
  const none = useStore(store, (s) => !s.changes.some((r) => plain(r) && !s.picks.has(r.key)));
  return (
    <ActionButton
      aria-disabled={none || undefined}
      data-widgo-ct-choice=""
      data-widgo-ct-all=""
      onAction={store.acceptAll}
    >
      {labels.acceptAll}
    </ActionButton>
  );
}

/** Locks what is inside while a confirm runs. Its content isn't rendered again for that. */
function Body({ view, children }: { view: View; children: ReactNode }): React.JSX.Element {
  const saving = useStore(view.store, (s) => s.status === "saving");
  return (
    // Two elements, as Chromium doesn't scroll a fieldset that a flex box has made smaller.
    <div data-widgo-ct-body="">
      <fieldset disabled={saving}>{children}</fieldset>
    </div>
  );
}

/** What happened since it opened. Inside the panel, as a modal silences the rest of the page. */
function Note({ view, children }: { view: View; children: ReactNode }): React.JSX.Element {
  const { labels, locale, store } = view;
  const status = useStore(store, (s) => s.status);
  const round = useStore(store, (s) => s.round);
  const { rows, fresh } = store.getState();
  const names = rows.flatMap((r) =>
    fresh.includes(r.key) ? ((r.to ?? r.from) as CartLine).name : [],
  );
  const text =
    status === "failed"
      ? labels.failed
      : status === "open" && round > 0
        ? names.length > 3
          ? plural(labels.changedMany, names.length, locale)
          : names.length
            ? fill(labels.changed, { names: new Intl.ListFormat(locale).format(names) })
            : labels.changedOnly
        : "";
  return (
    <div aria-live="polite" data-widgo-ct-note="">
      {text ? <p key={round}>{text}</p> : children && <span data-widgo-sr="">{children}</span>}
    </div>
  );
}

/** The new total, and how it compares. Said aloud once it has been still for a moment. */
function Total({ view, id }: { view: View; id: string }): React.JSX.Element {
  const { store, labels, locale, variant, currency, was } = view;
  const { status, value, before, difference } = useStore(store, (s) => s.total);
  const empty = useStore(store, (s) => s.empty);
  const money = (amount: number, code = currency) => formatMoney(amount, code, locale);
  const both = variant === "receipt" && before !== undefined;
  const known = value === undefined || /unknown|failed/.test(status) ? "" : money(value);
  const detail =
    status === "pending"
      ? labels.totalPending
      : status === "failed"
        ? labels.totalFailed
        : status === "unknown"
          ? labels.totalUnknown
          : difference !== undefined
            ? fill(labels[difference > 0 ? "totalUp" : difference ? "totalDown" : "totalEven"], {
                amount: money(Math.abs(difference)),
              })
            : before !== undefined && !both
              ? fill(labels.totalWas, { amount: money(before, was) })
              : "";
  const text = empty ? labels.empty : `${labels.total} ${known} ${detail}`;

  const root = useRef<HTMLDivElement>(null);
  const last = useRef(text);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (text === last.current || status === "pending") return;
    const timer = setTimeout(() => {
      last.current = text;
      setSaid(text);
    }, 500);
    return () => clearTimeout(timer);
  }, [text, status]);

  return (
    <div ref={root} tabIndex={-1} data-widgo-ct-total="" data-status={status}>
      {empty ? (
        <p id={id}>{labels.empty}</p>
      ) : (
        <>
          {both && (
            <p>
              <span>{labels.before}</span> <span>{money(before, was)}</span>
            </p>
          )}{" "}
          <p id={known ? undefined : id}>
            <span>{labels.total}</span> {known ? <strong>{known}</strong> : <span>{detail}</span>}
          </p>{" "}
          {known && <p id={id}>{detail}</p>}
          {status === "failed" && (
            <ActionButton
              data-widgo-ct-choice=""
              onAction={() => {
                // This button goes with the failure.
                root.current?.focus();
                store.retryTotal();
              }}
            >
              {labels.retry}
            </ActionButton>
          )}
        </>
      )}
      <span aria-live="polite" data-widgo-sr="" data-widgo-ct-said="">
        {said}
      </span>
    </div>
  );
}

function Footer({
  view,
  confirm,
  back,
  next,
  empties,
}: {
  view: View;
  confirm: () => Promise<void>;
  back: ReactNode;
  /** Takes the place of Confirm while there are more steps. */
  next: ReactNode;
  /** Whether an empty order leads anywhere. */
  empties: boolean;
}): React.JSX.Element {
  const { store, labels, locale } = view;
  const id = useId();
  const open = useStore(store, left);
  const status = useStore(store, (s) => s.status);
  const total = useStore(store, (s) => s.total.status);
  const empty = useStore(store, (s) => s.empty);
  const footer = useRef<HTMLDivElement>(null);
  // Counts the presses on a Confirm that has to wait, to read the count out again.
  const [asked, setAsked] = useState(0);
  const saving = status === "saving";
  const stuck = !empty && (open > 0 || /pending|failed/.test(total));
  const find = (what: string) =>
    footer.current?.parentElement?.querySelector<HTMLElement>(what)?.focus();

  return (
    <div ref={footer} data-widgo-ct-footer="">
      <Total view={view} id={`${id}total`} />
      {back}
      <p role="status" id={id} data-widgo-ct-count="">
        <span key={asked}>
          {empty ? "" : open ? plural(labels.left, open, locale) : stuck ? "" : labels.ready}
        </span>
      </p>
      {next ||
        ((!empty || empties) && (
          <ActionButton
            data-widgo-ct-confirm=""
            aria-disabled={stuck || saving || undefined}
            aria-describedby={`${id} ${id}total`}
            onAction={() => {
              if (!stuck) return void confirm();
              setAsked(asked + 1);
              find(open ? "[data-open] button, [data-open] input" : "[data-widgo-ct-total] button");
            }}
          >
            {
              labels[
                saving ? "saving" : empty ? "leave" : status === "failed" ? "retry" : "confirm"
              ]
            }
          </ActionButton>
        ))}
    </div>
  );
}
