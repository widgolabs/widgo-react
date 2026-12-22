import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createDisclosure, selectOpen } from "../core/disclosure";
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
import { DisclosureContext, type DisclosureContextValue } from "../react/shared/disclosure-context";
import { Launcher } from "../react/shared/launcher";
import { useStore } from "../react/shared/use-store";
import { FeedbackForm } from "./form";
import { defaultFeedbackLabels } from "./labels";
import type { FeedbackProps } from "./types";

// The first thing worth focusing when a panel opens: the scale, else the comment, else thanks.
const FIRST = "[role=radio][tabindex='0'],[data-widgo-fb-comment],[data-widgo-fb-thanks]";

/** A drop-in feedback widget: one rating, one optional follow-up, one thank-you. */
export function Feedback(props: FeedbackProps): React.JSX.Element {
  const {
    placement = "inline",
    scale = "thumbs",
    points = 5,
    followUp = "comment",
    reveal = "after-rating",
    tags,
    position = "end",
    surface = "solid",
    animation = "pop",
    theme,
    open: controlled,
    defaultOpen,
    labels: own,
    onSubmit,
    thanks,
    children,
    unstyled = false,
    className,
  } = props;
  const labels = { ...defaultFeedbackLabels, ...own };
  const base = useId();
  const ids = useMemo(
    () => ({ panel: `${base}-panel`, title: `${base}-title`, question: `${base}-question` }),
    [base],
  );
  const inline = placement === "inline";
  const dialog = !inline && placement !== "banner";
  const hasLauncher = placement === "popover" || placement === "tab";

  const [store] = useState(() =>
    createDisclosure(controlled ?? defaultOpen ?? placement === "banner"),
  );
  const open = useStore(store, selectOpen) || inline;
  // The handler of the latest render, without re-creating everything that closes over it.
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

  // Floating placements thank once, then offer a fresh form the next time they open.
  const [round, setRound] = useState(0);
  const thanked = useRef(false);
  useIsoLayoutEffect(() => {
    if (open && thanked.current && !inline) {
      thanked.current = false;
      setRound((r) => r + 1);
    }
  }, [open, inline]);

  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const disclosure = useMemo<DisclosureContextValue>(
    () => ({
      store: { ...store, toggle: () => setOpen(!store.getState().open) },
      ids,
      launcherRef,
      labels: { close: labels.close },
      label: labels.open,
    }),
    [store, setOpen, ids, labels.close, labels.open],
  );

  const [fullscreen, setFullscreen] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement | null;
    if (!dialog || !panel) return;
    // Read before the close, which can make the browser blur the focused element.
    const restore = !open && panel.contains(document.activeElement);
    const isOpen = panel.hasAttribute("open");
    const back = () => (launcherRef.current ?? opener.current)?.focus();
    if (open) {
      if (isOpen) closeDialog(panel);
      else opener.current = document.activeElement as HTMLElement | null;
      // A popover or tab becomes a modal sheet on a small screen, decided once per open.
      const sheet = hasLauncher && matches("(max-width: 639px)");
      setFullscreen(sheet);
      showDialog(panel, sheet || !hasLauncher);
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
  }, [open, dialog, hasLauncher]);

  useEffect(() => {
    // Focusing on touch devices would pop the on-screen keyboard over the panel.
    if (!dialog || !open || !shown || matches("(pointer: coarse)")) return;
    panelRef.current?.querySelector<HTMLElement>(FIRST)?.focus();
  }, [dialog, open, shown]);

  const body = (
    <>
      <div data-widgo-fb-header="">
        <h2 id={ids.title} data-widgo-fb-title="">
          {labels.title}
        </h2>
        {!inline && (
          <ActionButton
            aria-label={labels.close}
            data-widgo-fb-close=""
            onAction={() => setOpen(false)}
          >
            <XIcon size={18} />
          </ActionButton>
        )}
      </div>
      <FeedbackForm
        key={round}
        scale={scale}
        animation={animation}
        points={points}
        followUp={followUp}
        reveal={reveal}
        tags={tags}
        labels={labels}
        questionId={ids.question}
        onSubmit={onSubmit}
        thanks={thanks}
        onDone={() => {
          thanked.current = true;
        }}
      >
        {children}
      </FeedbackForm>
    </>
  );

  return (
    <DisclosureContext.Provider value={disclosure}>
      <div
        className={className}
        data-widgo-fb=""
        data-styled={unstyled ? "false" : "true"}
        data-placement={placement}
        data-position={position}
        data-surface={surface}
        data-animation={animation}
        data-theme={theme}
        data-state={open ? "open" : "closed"}
        data-fullscreen={fullscreen ? "" : undefined}
      >
        {placement === "popover" && (
          <Launcher>
            <Icon
              d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"
              data-widgo-icon="open"
            />
            <XIcon data-widgo-icon="close" />
          </Launcher>
        )}
        {placement === "tab" && <Launcher data-widgo-fb-tab="">{labels.title}</Launcher>}
        {dialog ? (
          <dialog
            ref={(el) => {
              panelRef.current = el;
            }}
            id={ids.panel}
            aria-labelledby={ids.title}
            data-widgo-fb-panel=""
            data-state={open && shown ? "open" : "closed"}
            onClick={(e) => {
              // A modal's backdrop is the dialog itself, but so is its own empty space (a tall
              // drawer under a short form): only a click outside the box is a backdrop click.
              if (e.target !== e.currentTarget || !(fullscreen || !hasLauncher)) return;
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
              // `cancel` also bubbles from a dismissed file picker in a host child.
              if (e.target !== e.currentTarget) return;
              // The open state drives the close and its transition, not the browser.
              e.preventDefault();
              setOpen(false);
            }}
          >
            {fullscreen && <span data-widgo-sheet-handle="" aria-hidden="true" />}
            {body}
          </dialog>
        ) : (
          <section
            ref={(el) => {
              panelRef.current = el;
            }}
            id={ids.panel}
            aria-labelledby={ids.title}
            data-widgo-fb-panel=""
            data-state={open ? "open" : "closed"}
            hidden={!open}
          >
            {body}
          </section>
        )}
      </div>
    </DisclosureContext.Provider>
  );
}
