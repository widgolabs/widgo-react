import { memo, useEffect, useId, useRef, useState } from "react";
import { type ImpactState, type ImpactStore, type ImpactTarget, same } from "../core/impact";
import {
  afterTransition,
  closeDialog,
  isEscape,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { type Readable, useStore } from "../react/shared/use-store";
import { Footer, TypeField } from "./confirm";
import { Groups, type View } from "./groups";
import { defaultImpactLabels, headline, nameList, plural, sentence } from "./labels";
import type { ImpactProps, ImpactTargets } from "./types";
import { listOf, useImpactStore } from "./use-impact";

/** The most groups that are read out by themselves. The rest are counted, and there to be read. */
const SPOKEN = 8;

/** Keeps the last value while the next one has the same content. */
function useSame<T>(value: T): T {
  const ref = useRef(value);
  if (!same(ref.current, value)) ref.current = value;
  return ref.current;
}

/** Leaves out the end of a session, so a panel that is closing keeps what it shows. */
function still(store: ImpactStore): Readable<ImpactState> {
  let last = store.getState();
  return {
    subscribe: store.subscribe,
    getState() {
      const state = store.getState();
      if (state.status !== "idle") last = state;
      return last;
    },
  };
}

/** Shows what goes with something before it is deleted, and lets people deal with that first. */
export function Impact<T extends ImpactTargets>(props: ImpactProps<T>): React.JSX.Element | null {
  const { target, variant = "summary", placement = "dialog", confirm, unstyled = false } = props;
  const modal = placement === "dialog";
  const id = useId();
  const latest = useRef(props);
  latest.current = props;
  const key = JSON.stringify(listOf(target).map((t) => t.id));
  /** The target it was closed for, without `open` to say so. */
  const [closed, setClosed] = useState("");
  if (closed && closed !== key) setClosed("");
  const open = key !== "[]" && (props.open ?? closed !== key);

  const phraseOf = (targets: readonly ImpactTarget[]) =>
    props.phrase ?? (targets.length > 1 ? `${targets.length}` : (targets[0]?.name ?? ""));
  const store = useImpactStore({
    ...props,
    open,
    ticks: variant === "checks",
    phrase: confirm === "type" ? phraseOf(listOf(target)) : undefined,
  });
  const [live] = useState(() => still(store));
  const view = useSame<View>({
    store,
    live,
    variant,
    pages: !!props.loadMore,
    locale: props.locale,
    labels: { ...defaultImpactLabels, ...props.labels },
  });
  const { labels } = view;
  const n = useStore(live, (s) => s.n);
  const targets = useStore(live, (s) => s.targets);
  const groups = useStore(live, (s) => s.groups);
  const status = useStore(live, (s) => s.status);

  // Nothing is rendered before this has mounted, so a server and the browser agree.
  const [present, setPresent] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const inside = useRef(false);

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement | null;
    if (open) {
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
  }, [open, present, modal]);

  // Cancel comes first, so a press too many does no harm.
  useEffect(() => {
    if (!open || !shown || !modal) return;
    const cancel = panelRef.current?.querySelector<HTMLElement>("[data-widgo-im-cancel]");
    cancel?.focus({ preventScroll: true });
  }, [open, shown, modal]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: these are the triggers
  useEffect(() => {
    // The focused control may have gone: a retry that was pressed, a group that has changed.
    if (inside.current && document.activeElement === document.body) panelRef.current?.focus();
  }, [groups, status]);

  if (!present) return null;

  function close() {
    setClosed(key);
    latest.current.onOpenChange?.(false);
  }
  function leave() {
    // What was sent can't be taken back, so there is no pretending it can.
    if (open && store.getState().status !== "busy") close();
  }
  async function run() {
    await store.confirm();
    if (store.getState().status === "done") close();
  }

  const text = props.restore ?? (props.permanent && labels.permanent);
  const Panel = modal ? "dialog" : "section";
  return (
    <div
      className={props.className}
      data-widgo-im=""
      data-styled={unstyled ? "false" : "true"}
      data-variant={variant}
      data-placement={placement}
      data-theme={props.theme}
    >
      <Panel
        ref={panelRef as React.RefObject<HTMLDialogElement>}
        aria-labelledby={id}
        aria-describedby={modal ? `${text ? `${id}-text ` : ""}${id}-said` : undefined}
        tabIndex={-1}
        data-widgo-im-panel=""
        data-state={open && shown ? "open" : "closed"}
        onFocus={() => {
          inside.current = true;
        }}
        onBlur={() => {
          inside.current = false;
        }}
        onKeyDown={(e) => {
          // The Enter that opened this may still be down, and would press what has the focus now.
          if (e.repeat && e.key === "Enter") e.preventDefault();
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
        <div data-widgo-im-body="">
          <h2 id={id} data-widgo-im-title="">
            {headline(targets, view)}
          </h2>
          {targets.length > 1 && <p data-widgo-im-targets="">{nameList(targets, view)}</p>}
          {text && (
            <p id={`${id}-text`} data-widgo-im-text="">
              {text}
            </p>
          )}
          <Said view={view} id={`${id}-said`} />
          {status === "loading" ? (
            <div aria-hidden="true" data-widgo-im-skeleton="">
              <span />
              <span />
              <span />
            </div>
          ) : (
            <fieldset key={n} disabled={status === "busy"}>
              <Groups view={view} />
            </fieldset>
          )}
          {confirm === "type" && (
            <TypeField view={view} id={`${id}-type`} phrase={phraseOf(targets)} onConfirm={run} />
          )}
        </div>
        <News view={view} allowUnknown={props.allowUnknown} />
        <Footer
          view={view}
          hold={confirm === "hold"}
          typeId={`${id}-type`}
          onConfirm={run}
          onCancel={modal || props.onOpenChange ? leave : undefined}
        />
      </Panel>
    </div>
  );
}

/** The impact in whole sentences, read with the title or as soon as it has loaded. */
const Said = memo(function Said({ view, id }: { view: View; id: string }) {
  const { live, labels, locale } = view;
  const groups = useStore(live, (s) => s.groups);
  const nothing = useStore(live, (s) => s.known && !s.groups.length);
  const sentences = groups.slice(0, SPOKEN).map((g) => sentence(g, view));
  const rest = groups.length - sentences.length;
  if (rest) sentences.push(plural(labels.others, rest, locale));
  return (
    <>
      <p id={id} aria-live="polite" data-widgo-sr="">
        {/* A reason brings its own full stop. */}
        {nothing
          ? labels.nothing
          : sentences.map((s) => (/\p{P}$/u.test(s) ? s : `${s}.`)).join(" ")}
      </p>
      {nothing && (
        <p aria-hidden="true" data-widgo-im-nothing="">
          {labels.nothing}
        </p>
      )}
    </>
  );
});

/** What happened since it opened. Inside the panel, as a modal silences the rest of the page. */
function News({ view, allowUnknown }: { view: View; allowUnknown?: boolean }): React.JSX.Element {
  const { store, live, labels } = view;
  const status = useStore(live, (s) => s.status);
  const round = useStore(live, (s) => s.round);
  const unknown = status === "unknown";
  const text = unknown
    ? labels.unknown
    : status === "failed"
      ? labels.failed
      : status === "ready" && round > 0 && labels.outdated;
  return (
    <div aria-live="polite" data-widgo-im-news="">
      {text && (
        <p key={round}>
          {text} {unknown && allowUnknown && `${labels.unknownAllowed} `}
          {unknown && (
            <button type="button" data-widgo-im-retry="" onClick={store.retry}>
              {labels.retry}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
