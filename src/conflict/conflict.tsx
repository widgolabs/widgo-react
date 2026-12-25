import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { ConflictDetails, ConflictSide, ConflictState, ConflictTime } from "../core/conflict";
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
import { type AnyField, Choices, Name, SIDES, Value, type View } from "./fields";
import { defaultConflictLabels, fill, plural } from "./labels";
import { Review, Step } from "./steps";
import { Swap } from "./swap";
import type { ConflictProps } from "./types";
import { useConflictStore } from "./use-conflict";

const left = (s: ConflictState) => s.clashes.length - s.picks.size;
const over = (s: ConflictState) => /idle|done/.test(s.status);

/** `steps`: where it is in conflict `n`, by key, as a newer version can add a clash before it. */
type Spot = {
  n: number;
  key?: string;
  /** For when the key is gone. */
  index: number;
  back?: boolean;
  /** Came from the review, and goes back there. */
  once?: boolean;
};

/** Settles a record two people changed: merges what it can and asks about the rest. */
export function Conflict<T extends object>(props: ConflictProps<T>): React.JSX.Element | null {
  const { variant = "sides", placement = "dialog", locale, unstyled = false } = props;
  const labels = { ...defaultConflictLabels, ...props.labels };
  const modal = placement === "dialog";
  const id = useId();
  const latest = useRef(props);
  latest.current = props;

  const store = useConflictStore(props);
  const asks = useStore(store, (s) => s.ask && !over(s));
  const n = useStore(store, (s) => s.n);
  /** The conflict that was closed without `open` to say so. */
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

  // A merge replaces all its lists at once, so following one of them is enough. The picks change
  // far more often, and are followed by the parts that show them.
  const clashes = useStore(store, (s) => s.clashes);
  const { combined, deleted, merged, fresh, author, at } = store.getState();
  // biome-ignore lint/correctness/useExhaustiveDependencies: new clashes are the trigger
  useEffect(() => {
    // The focused field may have gone with the last version.
    if (inside.current && document.activeElement === document.body) panelRef.current?.focus();
  }, [clashes]);

  const [spot, setSpot] = useState<Spot>({ n, index: 0 });
  const { key, index: last, back, once }: Spot = spot.n === n ? spot : { n, index: 0 };
  const found = clashes.findIndex((c) => c.key === key);
  const index = found < 0 ? Math.min(last, clashes.length) : found;
  const step = variant === "steps" && !deleted ? clashes[index] : undefined;
  const go = (to: number, way: Pick<Spot, "back" | "once"> = {}) =>
    // The review is the end, however many clashes a newer version puts before it.
    setSpot({ n, key: clashes[to]?.key, index: clashes[to] ? to : Infinity, ...way });
  useEffect(() => {
    if (!spot.key && !spot.index) return;
    const next = "[data-widgo-cf-step] [role], [data-widgo-cf-review]";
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
    if (store.getState().status !== "saving") {
      props.onCancel?.(store.result().details as ConflictDetails<T>);
    }
    setOpen(false);
  }
  async function save(side: ConflictSide) {
    await store.resolve(side);
    // Closed while it was saving, and it didn't work: come back rather than lose it quietly.
    const done = over(store.getState());
    if (done === told.current) setOpen(!done);
  }

  const fields = new Map((props.fields as readonly AnyField[]).map((f) => [f.key, f]));
  const view: View = { store, fields, labels, locale, fresh };
  const others = props.fields.flatMap((f) => combined.find((c) => c.key === f.key) ?? []);
  const title = `${deleted ? "deleted" : "title"}${author ? "By" : ""}` as const;
  const heading = fill(labels[title], { author: author ?? "" });
  const list = (tagged: boolean) => (
    <ul data-widgo-cf-list="">
      {others.map(({ key, from }) => (
        <li key={key}>
          <Name view={view} name={key} /> <Value view={view} name={key} value={merged[key]} />
          {tagged && (
            <>
              {" "}
              <span data-widgo-cf-tag="">{labels[from]}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
  const Panel = modal ? "dialog" : "section";
  const cancel = (
    <ActionButton data-widgo-cf-cancel="" onAction={leave}>
      {labels.cancel}
    </ActionButton>
  );

  return (
    <div
      className={props.className}
      data-widgo-cf=""
      data-styled={unstyled ? "false" : "true"}
      data-variant={variant}
      data-placement={placement}
      data-theme={props.theme}
    >
      <Panel
        ref={panelRef as React.RefObject<HTMLDialogElement>}
        aria-labelledby={id}
        tabIndex={-1}
        data-widgo-cf-panel=""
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
        <div data-widgo-cf-header="">
          <h2 id={id} data-widgo-cf-title="">
            {heading}
          </h2>
          <p data-widgo-cf-text="">
            {at != null && fill(labels.when, { when: when(at, locale) })}{" "}
            {deleted
              ? others.length > 0 && labels.deletedIntro
              : clashes.length > 0 && labels.intro}
          </p>
          <ActionButton aria-label={labels.close} data-widgo-cf-close="" onAction={leave}>
            <XIcon size={18} />
          </ActionButton>
        </div>
        <Body view={view}>
          {deleted
            ? list(false)
            : clashes.length > 0 &&
              (variant === "swap" ? (
                <Swap view={view} clashes={clashes} merged={merged} />
              ) : step ? (
                <Step view={view} clash={step} index={index} total={clashes.length} back={back} />
              ) : variant === "steps" ? (
                <Review view={view} clashes={clashes} onChange={(to) => go(to, { once: true })} />
              ) : (
                <>
                  <Heads view={view} />
                  {clashes.map((c) => (
                    <Choices key={c.key} view={view} clash={c} />
                  ))}
                </>
              ))}
          {!deleted && others.length > 0 && (
            <details data-widgo-cf-combined="">
              <summary>{plural(labels.combined, others.length, locale)}</summary>
              {list(true)}
            </details>
          )}
        </Body>
        <Note view={view}>{!modal && shown && heading}</Note>
        <Footer
          view={view}
          deleted={deleted}
          save={save}
          back={
            variant === "steps" && clashes.length > 0 && index > 0 ? (
              <ActionButton data-widgo-cf-cancel="" onAction={() => go(index - 1, { back: true })}>
                {labels.back}
              </ActionButton>
            ) : (
              cancel
            )
          }
          next={
            step && (
              <ActionButton
                data-widgo-cf-save=""
                onAction={() => go(once ? clashes.length : index + 1)}
              >
                {labels.next}
              </ActionButton>
            )
          }
        />
      </Panel>
    </div>
  );
}

/** Whose column is whose, and a button to take all of it. */
function Heads({ view }: { view: View }): React.JSX.Element {
  const { store, labels } = view;
  const ref = useRef<HTMLDivElement>(null);
  useIsoLayoutEffect(() => {
    const heads = ref.current as HTMLElement;
    const body = heads.closest("[data-widgo-cf-body]") as HTMLElement;
    if (typeof ResizeObserver === "undefined") return;
    // They stay while the choices scroll, unless large text makes them take the room for those.
    const observer = new ResizeObserver(() => {
      const height = heads.offsetHeight;
      const tall = height * 4 > body.clientHeight;
      heads.toggleAttribute("data-tall", tall);
      // What gets focus is scrolled clear of them.
      body.style.scrollPaddingTop = `${tall ? 0 : height}px`;
    });
    observer.observe(heads);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-widgo-cf-heads="">
      {SIDES.map((side) => (
        <div key={side}>
          <span>{labels[side]}</span>
          <ActionButton data-widgo-cf-all="" onAction={() => store.chooseAll(side)}>
            {side === "mine" ? labels.allMine : labels.allTheirs}
          </ActionButton>
        </div>
      ))}
    </div>
  );
}

/** When the other version was saved. Words a host has written itself stay as they are. */
function when(at: ConflictTime, locale?: string): string {
  const date = new Date(typeof at === "string" && !/^\d{4}-\d\d/.test(at) ? Number.NaN : at);
  return Number.isNaN(+date)
    ? String(at)
    : date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

/** Locks what is inside while a save runs. Its content isn't rendered again for that. */
function Body({ view, children }: { view: View; children: ReactNode }): React.JSX.Element {
  const saving = useStore(view.store, (s) => s.status === "saving");
  return (
    // Two elements, as Chromium doesn't scroll a fieldset that a flex box has made smaller.
    <div data-widgo-cf-body="">
      <fieldset disabled={saving}>{children}</fieldset>
    </div>
  );
}

/** What happened since it opened. Inside the panel, as a modal silences the rest of the page. */
function Note({ view, children }: { view: View; children: ReactNode }): React.JSX.Element {
  const { labels, fields, fresh, locale, store } = view;
  const status = useStore(store, (s) => s.status);
  const round = useStore(store, (s) => s.round);
  const names = fresh.flatMap((key) => fields.get(key)?.label ?? []);
  const text =
    status === "failed"
      ? labels.failed
      : status === "open" && round > 0
        ? names.length
          ? fill(labels.changed, { fields: new Intl.ListFormat(locale).format(names) })
          : labels.changedOnly
        : "";
  return (
    <div aria-live="polite" data-widgo-cf-note="">
      {text ? <p key={round}>{text}</p> : children && <span data-widgo-sr="">{children}</span>}
    </div>
  );
}

function Footer({
  view,
  deleted,
  save,
  back,
  next,
}: {
  view: View;
  deleted: boolean;
  /** The side is the answer for a deleted record; for any other it says nothing. */
  save: (side: ConflictSide) => Promise<void>;
  back: ReactNode;
  /** Takes the place of Save while there are more steps. */
  next: ReactNode;
}): React.JSX.Element {
  const { store, labels, locale } = view;
  const id = useId();
  const open = useStore(store, left);
  const status = useStore(store, (s) => s.status);
  const footer = useRef<HTMLDivElement>(null);
  // Counts the presses on a Save that can't save yet, to read the count out again.
  const [asked, setAsked] = useState(0);
  const saving = status === "saving";

  return (
    <div ref={footer} data-widgo-cf-footer="">
      {deleted ? (
        <ActionButton
          data-widgo-cf-cancel=""
          aria-disabled={saving || undefined}
          onAction={() => save("theirs")}
        >
          {labels.accept}
        </ActionButton>
      ) : (
        <>
          {back}
          <p role="status" id={id} data-widgo-cf-count="">
            <span key={asked}>{open ? plural(labels.left, open, locale) : labels.ready}</span>
          </p>
        </>
      )}
      {next || (
        <ActionButton
          data-widgo-cf-save=""
          aria-disabled={open > 0 || saving || undefined}
          aria-describedby={deleted ? undefined : id}
          onAction={() => {
            if (!open) return void save("mine");
            setAsked(asked + 1);
            const first = "[data-open] input, [data-open] button";
            footer.current?.parentElement?.querySelector<HTMLElement>(first)?.focus();
          }}
        >
          {
            labels[
              saving ? "saving" : deleted ? "keepMine" : status === "failed" ? "retry" : "save"
            ]
          }
        </ActionButton>
      )}
    </div>
  );
}
