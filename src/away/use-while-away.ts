import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { type AwayOptions, awayItems, awayTracker, BLANK } from "../core/away";
import type { UseWhileAwayOptions, UseWhileAwayResult, WhileAwayItem } from "./types";

const server = () => BLANK;

/** What happened since the visitor was last here, for a host that draws its own catch-up. */
export function useWhileAway(
  items: WhileAwayItem[] | undefined,
  options: UseWhileAwayOptions = {},
): UseWhileAwayResult {
  const { minAway, storageKey, lastSeen, onLastSeen } = options;
  const hosted = lastSeen !== undefined || !!onLastSeen;
  const tracker = useMemo(() => awayTracker(hosted ? null : storageKey), [hosted, storageKey]);
  // The server can't know when this visitor was here, so hydration starts from a first visit.
  const record = useSyncExternalStore(tracker.subscribe, tracker.getState, server);
  const latest = useRef<AwayOptions>({});
  latest.current = { minAway, items, save: onLastSeen };

  const at = lastSeen == null ? lastSeen : new Date(lastSeen).getTime();
  // Apart from the effect below: restarting that one counts as leaving, which saves, and a host
  // that passes the saved time straight back would go round in circles.
  useEffect(() => {
    if (!at) return;
    tracker.seed(at);
    if (document.visibilityState === "visible") tracker.visit(latest.current);
  }, [tracker, at]);
  const ready = !hosted || at !== undefined;
  useEffect(() => {
    if (ready) return tracker.watch(() => latest.current);
  }, [tracker, ready]);

  const report = useMemo(() => awayItems(items, record.window), [items, record]);
  const window = report.length ? record.window : null;
  const dismiss = useCallback(() => tracker.dismiss(latest.current), [tracker]);
  return {
    items: report,
    from: window && new Date(window[0]),
    to: window && new Date(window[1]),
    dismiss,
  };
}
