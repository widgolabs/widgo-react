import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type RefAttributes,
} from "react";
import type { DisclosureState } from "../../core/disclosure";
import { useComposedRefs } from "../slot";
import { ActionButton } from "./button";
import { useDisclosureContext } from "./disclosure-context";
import { useStore } from "./use-store";

const selectOpen = (s: DisclosureState) => s.open;

export type LauncherProps = { asChild?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>;

/** The button that opens and closes a widget's panel, with the widget's badge while closed. */
export const Launcher: ForwardRefExoticComponent<LauncherProps & RefAttributes<HTMLButtonElement>> =
  forwardRef<HTMLButtonElement, LauncherProps>(function Launcher({ children, ...rest }, ref) {
    const { store, ids, labels, launcherRef, label, badge } = useDisclosureContext();
    const open = useStore(store, selectOpen);
    const composed = useComposedRefs(ref, launcherRef);
    return (
      <ActionButton
        aria-label={open ? labels.close : label}
        {...rest}
        ref={composed}
        data-widgo-launcher=""
        aria-expanded={open}
        aria-controls={ids.panel}
        onAction={store.toggle}
      >
        {/* asChild hands rendering to the child, so a custom launcher draws its own badge. */}
        {rest.asChild ? (
          children
        ) : (
          <>
            {children}
            {badge}
          </>
        )}
      </ActionButton>
    );
  });
