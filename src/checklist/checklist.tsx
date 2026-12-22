import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { type ChecklistRecord, checklistProgress, checklistTracker } from "../core/checklist";
import { createDisclosure, selectOpen } from "../core/disclosure";
import { XIcon } from "../react/icons";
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
import { DisclosureContext, type DisclosureContextValue } from "../react/shared/disclosure-context";
import { Launcher } from "../react/shared/launcher";
import { useStore } from "../react/shared/use-store";
import { defaultChecklistLabels, fill } from "./labels";
import { Progress } from "./progress";
import { Steps } from "./steps";
import type { ChecklistProps } from "./types";

// The server can't know whether this visitor dismissed it, so nothing renders until hydration.
const SERVER: ChecklistRecord = { dismissed: true, completed: true };
const server = () => SERVER;

/** An onboarding checklist over the host's steps: progress always matches their `done` flags. */
export function Checklist(props: ChecklistProps): React.JSX.Element | null {
  const {
    steps,
    placement = "inline",
    layout = "list",
    progress = "bar",
    done: doneStyle = "check",
    position = "end",
    dismissible = true,
    storageKey,
    open: controlled,
    defaultOpen,
    surface = "solid",
    theme,
    labels: own,
    unstyled = false,
    className,
  } = props;
  const labels = { ...defaultChecklistLabels, ...own };
  const title = props.title ?? labels.title;
  const description = props.description ?? labels.description;
  const base = useId();
  const ids = useMemo(() => ({ panel: `${base}-panel`, title: `${base}-title` }), [base]);
  const inline = placement === "inline";
  const floating = placement === "floating";
  const count = checklistProgress(steps);
  const heading = count.complete ? labels.complete : title;
  const said = fill(labels.progress, count as unknown as Record<string, number>);

  const tracker = useMemo(() => checklistTracker(storageKey), [storageKey]);
  const record = useSyncExternalStore(tracker.subscribe, tracker.getState, server);

  const [store] = useState(() => createDisclosure(controlled ?? defaultOpen ?? false));
  const open = useStore(store, selectOpen) && !inline;
  // The handlers of the latest render, without re-creating everything that closes over them.
  const latest = useRef(props);
  latest.current = props;
  const setOpen = useMemo(
    () => (next: boolean) => {
      if (latest.current.open === undefined) (next ? store.open : store.close)();
      latest.current.onOpenChange?.(next);
    },
    [store],
  );
  useIsoLayoutEffect(() => {
    if (controlled !== undefined) (controlled ? store.open : store.close)();
  }, [controlled, store]);

  // Once per key, ever: the tracker remembers, so a reload or a strict-mode rerun stays quiet.
  useEffect(() => {
    if (count.complete && !record.completed && tracker.complete()) latest.current.onComplete?.();
  }, [count.complete, record.completed, tracker]);

  // Steps that turn done after mount are read out with the new progress.
  const before = useRef<Set<string> | null>(null);
  const [announced, setAnnounced] = useState("");
  const words = useRef({ stepDone: labels.stepDone, said });
  words.current = { stepDone: labels.stepDone, said };
  useEffect(() => {
    const now = steps.filter((s) => s.done);
    const prev = before.current;
    before.current = new Set(now.map((s) => s.id));
    const fresh = prev ? now.filter((s) => !prev.has(s.id)) : [];
    if (!fresh.length) return;
    const { stepDone, said } = words.current;
    setAnnounced(`${fresh.map((s) => fill(stepDone, { title: s.title })).join(". ")}. ${said}.`);
  }, [steps]);

  const name = `${heading || labels.open}, ${said}`;
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const disclosure = useMemo<DisclosureContextValue>(
    () => ({
      store: { ...store, toggle: () => setOpen(!store.getState().open) },
      ids,
      launcherRef,
      labels: { close: labels.close },
      label: name,
    }),
    [store, setOpen, ids, labels.close, name],
  );

  const [fullscreen, setFullscreen] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const modal = fullscreen || !floating;
  const hidden = record.dismissed;

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement | null;
    if (inline || !panel) return;
    // Read before the close, which can make the browser blur the focused element.
    const restore = !open && panel.contains(document.activeElement);
    const isOpen = panel.hasAttribute("open");
    const back = () => (launcherRef.current ?? opener.current)?.focus();
    if (open) {
      if (isOpen) closeDialog(panel);
      else opener.current = document.activeElement as HTMLElement | null;
      // The popover becomes a modal sheet on a small screen, decided once per open.
      const sheet = floating && matches("(max-width: 639px)");
      setFullscreen(sheet);
      showDialog(panel, sheet || !floating);
      return nextFrame(() => setShown(true));
    }
    setShown(false);
    if (!isOpen) return;
    if (restore) back();
    return afterTransition(panel, () => {
      closeDialog(panel);
      setFullscreen(false);
      const active = document.activeElement;
      // Only if focus has nowhere better to be: don't steal it from wherever the user went since.
      if (restore && (!active || active === document.body || panel.contains(active))) back();
    });
  }, [open, inline, floating, hidden]);

  // The panel itself takes focus, so its title is read and Tab starts at the first step.
  useEffect(() => {
    if (open && shown) panelRef.current?.focus();
  }, [open, shown]);

  if (hidden) return null;

  const body = (
    <>
      {fullscreen && <span data-widgo-sheet-handle="" aria-hidden="true" />}
      <div data-widgo-ck-header="">
        <h2 id={ids.title} data-widgo-ck-title="">
          {heading}
        </h2>
        {!inline && (
          <ActionButton
            aria-label={labels.close}
            data-widgo-ck-close=""
            onAction={() => setOpen(false)}
          >
            <XIcon size={18} />
          </ActionButton>
        )}
        {description && <p data-widgo-ck-description="">{description}</p>}
        <Progress kind={progress} count={count} labels={labels} labelledBy={ids.title} />
      </div>
      <Steps
        steps={steps}
        layout={layout}
        labels={labels}
        onStepAction={latest.current.onStepAction}
      />
      {dismissible && (
        <div data-widgo-ck-footer="">
          <button
            type="button"
            data-widgo-ck-dismiss=""
            onClick={() => {
              tracker.dismiss();
              latest.current.onDismiss?.();
            }}
          >
            {labels.dismiss}
          </button>
        </div>
      )}
    </>
  );
  const ref = (el: HTMLElement | null) => {
    panelRef.current = el;
  };

  return (
    <DisclosureContext.Provider value={disclosure}>
      <div
        className={className}
        data-widgo-ck=""
        data-styled={unstyled ? "false" : "true"}
        data-placement={placement}
        data-layout={layout}
        data-progress={progress}
        data-done={doneStyle}
        data-position={position}
        data-surface={surface}
        data-theme={theme}
        data-state={open ? "open" : "closed"}
        data-complete={count.complete ? "" : undefined}
        data-fullscreen={fullscreen ? "" : undefined}
      >
        {inline ? (
          <section ref={ref} id={ids.panel} aria-labelledby={ids.title} data-widgo-ck-panel="">
            {body}
          </section>
        ) : (
          <>
            <Launcher data-widgo-ck-pill="" aria-label={name}>
              <span data-widgo-ck-pill-title="">{heading}</span>
              <Progress kind={progress} count={count} labels={labels} labelledBy="" pill />
            </Launcher>
            <dialog
              ref={ref}
              id={ids.panel}
              aria-labelledby={ids.title}
              tabIndex={-1}
              data-widgo-ck-panel=""
              data-state={open && shown ? "open" : "closed"}
              onClick={(e) => {
                // A modal's backdrop is the dialog itself, but so is its own empty space: only a
                // click outside the box is a backdrop click.
                if (e.target !== e.currentTarget || !modal) return;
                const r = e.currentTarget.getBoundingClientRect();
                if (
                  e.clientX < r.left ||
                  e.clientX > r.right ||
                  e.clientY < r.top ||
                  e.clientY > r.bottom
                ) {
                  setOpen(false);
                }
              }}
              onKeyDown={(e) => {
                if (!isEscape(e)) return;
                e.preventDefault();
                setOpen(false);
              }}
              onCancel={(e) => {
                // `cancel` also bubbles from a dismissed file picker in host content.
                if (e.target !== e.currentTarget) return;
                // The open state drives the close and its transition, not the browser.
                e.preventDefault();
                setOpen(false);
              }}
            >
              {body}
            </dialog>
          </>
        )}
        <div data-widgo-sr="" aria-live="polite">
          {announced}
        </div>
      </div>
    </DisclosureContext.Provider>
  );
}
