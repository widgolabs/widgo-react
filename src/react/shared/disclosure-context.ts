import { createContext, type ReactNode, type RefObject, useContext } from "react";
import type { DisclosureState } from "../../core/disclosure";
import type { Readable } from "./use-store";

/** What a launcher needs from any widget: its open state, the panel it controls, two names. */
export type DisclosureContextValue = {
  store: Readable<DisclosureState> & { toggle(): void };
  ids: { panel: string };
  launcherRef: RefObject<HTMLButtonElement | null>;
  labels: { close: string };
  /** The launcher's name while closed, such as "Open chat, 2 unread". */
  label: string;
  /** Drawn after the launcher's children, unless `asChild` hands rendering to the child. */
  badge?: ReactNode;
};

export const DisclosureContext: React.Context<DisclosureContextValue | null> =
  createContext<DisclosureContextValue | null>(null);

/** Only widget roots render launchers, so a missing provider is a programming error. */
export const useDisclosureContext = (): DisclosureContextValue =>
  useContext(DisclosureContext) as DisclosureContextValue;
