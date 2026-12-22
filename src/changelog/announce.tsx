import { type RefObject, useId, useRef, useState } from "react";
import { XIcon } from "../react/icons";
import {
  afterTransition,
  closeDialog,
  isEscape,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "../react/shared/dialog";
import { DateText, Image, Tag } from "./entries";
import type { ChangelogEntry, ChangelogLabels } from "./types";

type AnnouncementProps = {
  mode: "toast" | "spotlight";
  entry: ChangelogEntry;
  leaving: boolean;
  labels: ChangelogLabels;
  locale?: string;
  launcherRef: RefObject<HTMLButtonElement | null>;
  onView(): void;
  onDismiss(): void;
  /** After the exit transition; stable, so the effect isn't restarted. */
  onRemoved(): void;
};

/** The newest unread entry, once: a small card beside the launcher, or a modal spotlight. */
export function Announcement(props: AnnouncementProps): React.JSX.Element {
  const { mode, entry, leaving, labels, locale, launcherRef, onView, onDismiss, onRemoved } = props;
  const ref = useRef<HTMLDialogElement | null>(null);
  const [shown, setShown] = useState(false);
  const id = useId();
  const spotlight = mode === "spotlight";

  useIsoLayoutEffect(() => {
    const el = ref.current as HTMLDialogElement;
    if (!leaving) {
      if (spotlight && !el.hasAttribute("open")) showDialog(el, true);
      // A frame later, so CSS sees the closed state first and transitions from it.
      return nextFrame(() => setShown(true));
    }
    // Closed at once, so the page isn't inert while it fades and focus can move on.
    if (spotlight) closeDialog(el);
    el.inert = true;
    return afterTransition(el, onRemoved);
  }, [leaving, spotlight, onRemoved]);

  const dismiss = () => {
    // Focus would fall to <body> with the card; hand it to the launcher instead.
    if (!spotlight && ref.current?.contains(document.activeElement)) launcherRef.current?.focus();
    onDismiss();
  };
  const attrs = {
    "aria-labelledby": id,
    "data-state": shown && !leaving ? "open" : "closed",
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!isEscape(e)) return;
      e.preventDefault();
      dismiss();
    },
  };
  const close = (
    <button type="button" data-widgo-cl-dismiss="" aria-label={labels.dismiss} onClick={dismiss}>
      <XIcon size={spotlight ? 18 : 14} />
    </button>
  );
  const body = entry.body != null && <div data-widgo-cl-body="">{entry.body}</div>;

  return spotlight ? (
    <dialog
      ref={ref}
      data-widgo-cl-spotlight=""
      {...attrs}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        dismiss();
      }}
    >
      <Image image={entry.image} />
      <div data-widgo-cl-spotlight-body="">
        <div data-widgo-cl-meta="">
          <DateText date={entry.date} locale={locale} />
          <Tag tag={entry.tag} />
        </div>
        <h2 id={id} data-widgo-cl-title="">
          {entry.title}
        </h2>
        {body}
        <button type="button" data-widgo-cl-see-all="" onClick={onView}>
          {labels.seeAll}
        </button>
      </div>
      {close}
    </dialog>
  ) : (
    <section
      ref={(el) => {
        ref.current = el as HTMLDialogElement | null;
      }}
      data-widgo-cl-toast=""
      {...attrs}
    >
      <Tag tag={entry.tag} />
      <p id={id} data-widgo-cl-title="">
        {entry.title}
      </p>
      {body}
      <button type="button" data-widgo-cl-view="" onClick={onView}>
        {labels.view}
      </button>
      {close}
    </section>
  );
}
