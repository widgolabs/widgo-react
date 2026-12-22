import { useMemo, useState, useSyncExternalStore } from "react";
import { BLANK, type ChangelogTracker, changelogTracker, unreadIds } from "../core/changelog";
import type { ChangelogEntry, UseChangelogOptions, UseChangelogResult } from "./types";

const server = () => BLANK;

/** The tracker for a key and the ids unread in `entries`, kept current. */
export function useUnread(
  entries: readonly ChangelogEntry[],
  storageKey: string | null | undefined,
  unreadDays: number | undefined,
): { tracker: ChangelogTracker; unread: string[] } {
  const tracker = useMemo(() => changelogTracker(storageKey), [storageKey]);
  // The server can't know what this visitor saw, so hydration starts from a first visit.
  const record = useSyncExternalStore(tracker.subscribe, tracker.getState, server);
  const unread = useMemo(
    () => unreadIds(entries, record, unreadDays),
    [entries, record, unreadDays],
  );
  return { tracker, unread };
}

/** The unread count and an open state, for a host that draws its own "What's new" button. */
export function useChangelog(
  entries: readonly ChangelogEntry[],
  options: UseChangelogOptions = {},
): UseChangelogResult {
  const { storageKey, unreadDays, defaultOpen = false } = options;
  const { tracker, unread } = useUnread(entries, storageKey, unreadDays);
  const [open, setOpen] = useState(defaultOpen);
  return {
    unread: unread.length,
    open,
    setOpen,
    markSeen: () => {
      tracker.markSeen(entries, unreadDays);
    },
  };
}
