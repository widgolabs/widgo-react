import { useEffect, useRef, useState } from "react";
import { type CartStore, createCartCheck, left } from "../core/cart";
import { useIsoLayoutEffect } from "../react/shared/dialog";
import { useStore } from "../react/shared/use-store";
import type { UseCartCheckOptions, UseCartCheckResult } from "./types";

/** The store behind the widget and the hook, kept in step with the host's latest options. */
export function useCartStore(options: UseCartCheckOptions): CartStore {
  const { before, now, tolerance } = options;
  const latest = useRef(options);
  latest.current = options;
  const input = { before, now, tolerance };
  const [store] = useState(() => createCartCheck(input, () => latest.current));
  // On every render, since hosts pass new literals; the store tells whether anything changed.
  useIsoLayoutEffect(() => store.update(input));
  useEffect(() => {
    store.start();
    return store.stop;
  }, [store]);
  return store;
}

/** The widget's behaviour without its interface, for a host that draws its own. */
export function useCartCheck(options: UseCartCheckOptions): UseCartCheckResult {
  const store = useCartStore(options);
  const { n, round, ...state } = useStore(store, (s) => s);
  const { choose, acceptAll, offer, retryTotal, result, confirm } = store;
  return {
    ...state,
    left: left(state),
    // The store keeps the last cart for a panel that is still closing.
    ...(state.status === "idle" && {
      rows: [],
      changes: [],
      fresh: [],
      picks: new Map(),
      total: { status: "unknown" },
      empty: false,
      left: 0,
    }),
    choose,
    acceptAll,
    offer,
    retryTotal,
    result,
    confirm,
  };
}
