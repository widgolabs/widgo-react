import { useEffect, useId, useMemo, useRef, useState } from "react";
import { unreadIds } from "../core/changelog";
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
import { Announcement } from "./announce";
import { EntryList, safeUrl, sortEntries } from "./entries";
import { defaultChangelogLabels } from "./labels";
import type { ChangelogEntry, ChangelogProps } from "./types";
import { useUnread } from "./use-changelog";

const MEGAPHONE = "m3 11 18-5v12L3 14v-3ZM11.6 16.8a3 3 0 1 1-5.8-1.6";
const NONE: ReadonlySet<string> = new Set();

/** A "What's new" launcher with an honest unread badge, over the host's entries. */
export function Changelog(props: ChangelogProps): React.JSX.Element {
  const {
    entries,
    placement = "popover",
    layout = "timeline",
    launcher = "icon",
    announce = "none",
    position = "end",
    storageKey,
    unreadDays,
    moreHref,
    open: controlled,
    defaultOpen,
    surface = "solid",
    theme,
    labels: own,
    locale,
    unstyled = false,
    className,
  } = props;
  const labels = { ...defaultChangelogLabels, ...own };
  const base = useId();
  const ids = useMemo(() => ({ panel: `${base}-panel`, title: `${base}-title` }), [base]);
  const popover = placement === "popover";
  const sorted = useMemo(() => sortEntries(entries), [entries]);
  const { tracker, unread } = useUnread(sorted, storageKey, unreadDays);
  const count = unread.length;

  const [store] = useState(() => createDisclosure(controlled ?? defaultOpen ?? false));
  const open = useStore(store, selectOpen);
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

  // Opening marks everything listed as seen; the dots stay until it closes, to show what was new.
  const [fresh, setFresh] = useState(NONE);
  useIsoLayoutEffect(() => {
    if (!open) return setFresh(NONE);
    const seen = tracker.markSeen(sorted, unreadDays);
    if (!seen.length) return;
    setFresh((prev) => new Set([...prev, ...seen]));
    latest.current.onSeen?.(seen);
  }, [open, sorted, tracker, unreadDays]);
  // The list mounts on the first open, so nothing (images above all) loads before it is wanted.
  const visited = useRef(false);
  if (open) visited.current = true;

  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const tab = launcher === "tab";
  const name = count
    ? `${labels.open}, ${labels.unread.replace("{n}", String(count))}`
    : labels.open;
  const disclosure = useMemo<DisclosureContextValue>(
    () => ({
      store: { ...store, toggle: () => setOpen(!store.getState().open) },
      ids,
      launcherRef,
      labels: { close: labels.close },
      label: name,
      // The tab carries a dot, the round launcher the count.
      badge:
        count > 0 &&
        (tab ? (
          <span data-widgo-cl-badge="" data-dot="" aria-hidden="true" />
        ) : (
          <span data-widgo-cl-badge="" aria-hidden="true">
            {count > 9 ? "9+" : count}
          </span>
        )),
    }),
    [store, setOpen, ids, labels.close, name, count, tab],
  );

  // Announces the newest unread entry once, on mount, and only where storage can remember it:
  // without storage it would come back on every page load.
  const [announcing, setAnnouncing] = useState<{ entry: ChangelogEntry; leaving: boolean } | null>(
    null,
  );
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || announce === "none") return;
    picked.current = true;
    if (!tracker.persistent() || store.getState().open) return;
    const record = tracker.getState();
    const [newest] = unreadIds(sorted, record, unreadDays);
    if (!newest || record.announced.includes(newest)) return;
    // Marked as it shows, not on dismiss: leaving the page with it open still counts as shown.
    tracker.markAnnounced(newest);
    setAnnouncing({ entry: sorted.find((e) => e.id === newest) as ChangelogEntry, leaving: false });
  }, [announce, tracker, store, sorted, unreadDays]);
  const [handlers] = useState(() => ({
    dismiss: () => setAnnouncing((a) => a && { ...a, leaving: true }),
    removed: () => setAnnouncing(null),
  }));

  const [fullscreen, setFullscreen] = useState(false);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLDialogElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const modal = fullscreen || !popover;

  useIsoLayoutEffect(() => {
    const panel = panelRef.current as HTMLDialogElement;
    // Read before the close, which can make the browser blur the focused element.
    const restore = !open && panel.contains(document.activeElement);
    const isOpen = panel.hasAttribute("open");
    const back = () => (launcherRef.current ?? opener.current)?.focus();
    if (open) {
      if (isOpen) closeDialog(panel);
      else opener.current = document.activeElement as HTMLElement | null;
      // A popover becomes a modal sheet on a small screen, decided once per open.
      const sheet = popover && matches("(max-width: 639px)");
      setFullscreen(sheet);
      showDialog(panel, sheet || !popover);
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
  }, [open, popover]);

  // The panel itself takes focus, so its title is read and Tab starts at the first entry.
  useEffect(() => {
    if (open && shown) panelRef.current?.focus();
  }, [open, shown]);

  const more = safeUrl(moreHref);
  return (
    <DisclosureContext.Provider value={disclosure}>
      <div
        className={className}
        data-widgo-cl=""
        data-styled={unstyled ? "false" : "true"}
        data-placement={placement}
        data-layout={layout}
        data-launcher={launcher}
        data-position={position}
        data-surface={surface}
        data-theme={theme}
        data-state={open ? "open" : "closed"}
        data-unread={count}
        data-fullscreen={fullscreen ? "" : undefined}
      >
        {launcher === "icon" && (
          <Launcher>
            <Icon d={MEGAPHONE} data-widgo-icon="open" />
            <XIcon data-widgo-icon="close" />
          </Launcher>
        )}
        {tab && <Launcher data-widgo-cl-tab="">{labels.title}</Launcher>}
        <dialog
          ref={panelRef}
          id={ids.panel}
          aria-labelledby={ids.title}
          tabIndex={-1}
          data-widgo-cl-panel=""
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
          {fullscreen && <span data-widgo-sheet-handle="" aria-hidden="true" />}
          <div data-widgo-cl-header="">
            <h2 id={ids.title} data-widgo-cl-heading="">
              {labels.title}
            </h2>
            <ActionButton
              aria-label={labels.close}
              data-widgo-cl-close=""
              onAction={() => setOpen(false)}
            >
              <XIcon size={18} />
            </ActionButton>
          </div>
          {visited.current &&
            (sorted.length ? (
              <EntryList
                entries={sorted}
                layout={layout}
                unread={fresh}
                labels={labels}
                locale={locale}
              />
            ) : (
              <p data-widgo-cl-empty="">{labels.empty}</p>
            ))}
          {more && (
            <div data-widgo-cl-footer="">
              <a data-widgo-cl-all="" href={more}>
                {labels.all}
              </a>
            </div>
          )}
        </dialog>
        {announcing && (
          <Announcement
            mode={announce === "spotlight" ? "spotlight" : "toast"}
            entry={announcing.entry}
            leaving={announcing.leaving || open}
            labels={labels}
            locale={locale}
            launcherRef={launcherRef}
            onView={() => {
              handlers.dismiss();
              setOpen(true);
            }}
            onDismiss={handlers.dismiss}
            onRemoved={handlers.removed}
          />
        )}
        <div data-widgo-sr="" aria-live="polite">
          {announce === "toast" && announcing && !announcing.leaving && announcing.entry.title}
        </div>
      </div>
    </DisclosureContext.Provider>
  );
}
