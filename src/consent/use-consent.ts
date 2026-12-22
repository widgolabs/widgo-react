import { type ReactNode, useCallback, useMemo, useSyncExternalStore } from "react";
import type { Consent, ConsentState } from "../core/consent";

/** The state, or whether one category is granted, kept current. */
export function useConsent(consent: Consent): ConsentState;
export function useConsent(consent: Consent, id: string): boolean;
export function useConsent(consent: Consent, id?: string): ConsentState | boolean {
  // The server can't know the visitor's choice, so hydration starts undecided, then catches up.
  const server = useMemo<ConsentState>(
    () => ({
      decided: false,
      categories: Object.fromEntries(consent.categories.map((c) => [c.id, !!c.required])),
      at: null,
      open: false,
    }),
    [consent],
  );
  const read = useCallback(
    () => (id === undefined ? consent.get() : consent.has(id)),
    [consent, id],
  );
  const readServer = useCallback(
    () => (id === undefined ? server : server.categories[id] === true),
    [server, id],
  );
  return useSyncExternalStore(consent.subscribe, read, readServer);
}

export type ConsentGateProps = {
  consent: Consent;
  category: string;
  /** Shown until the category is granted, such as a "load the video" placeholder. */
  fallback?: ReactNode;
  children?: ReactNode;
};

/** Renders its children only once the category is granted, for embeds such as video or maps. */
export function ConsentGate({
  consent,
  category,
  fallback = null,
  children,
}: ConsentGateProps): ReactNode {
  return useConsent(consent, category) ? children : fallback;
}
