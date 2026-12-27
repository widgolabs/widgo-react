import { useRef, useState } from "react";
import {
  createImpact,
  type ImpactHandlers,
  type ImpactStore,
  type ImpactTarget,
} from "../core/impact";
import { useIsoLayoutEffect } from "../react/shared/dialog";
import { useStore } from "../react/shared/use-store";
import type { ImpactTargets, UseImpactOptions, UseImpactResult } from "./types";

export const listOf = (target?: ImpactTargets | null): readonly ImpactTarget[] =>
  target ? ([] as ImpactTarget[]).concat(target) : [];

/** The store behind the widget and the hook, kept in step with the host's latest options. */
export function useImpactStore<T extends ImpactTargets>(options: UseImpactOptions<T>): ImpactStore {
  const { target, groups, ticks, phrase, caseSensitive, allowUnknown, open = true } = options;
  const latest = useRef(options);
  latest.current = options;
  const [store] = useState(() =>
    createImpact({
      get load(): ImpactHandlers["load"] {
        const { load, target } = latest.current;
        return load && ((signal) => load(target as T, signal));
      },
      get loadMore() {
        return latest.current.loadMore;
      },
      confirm: (details) => latest.current.onConfirm(details),
    }),
  );
  // On every render, since hosts pass new literals; the store tells whether anything changed.
  useIsoLayoutEffect(() => {
    const targets = open ? listOf(target) : [];
    store.update({ targets, groups, ticks, phrase, caseSensitive, allowUnknown });
  });
  useIsoLayoutEffect(() => store.stop, [store]);
  return store;
}

/** The widget's behaviour without its interface, for a host that draws its own. */
export function useImpact<T extends ImpactTargets>(options: UseImpactOptions<T>): UseImpactResult {
  const store = useImpactStore(options);
  const state = useStore(store, (s) => s);
  const { tick, choose, type, more, retry, confirm } = store;
  return { ...state, tick, choose, type, more, retry, confirm };
}
