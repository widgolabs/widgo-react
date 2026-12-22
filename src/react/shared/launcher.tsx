import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type RefAttributes,
} from "react";
import { selectOpen } from "../../core/disclosure";
import { ActionButton, type ActionButtonComponent } from "./button";
import { useDisclosureContext } from "./disclosure-context";
import { useComposedRefs } from "./refs";
import { useStore } from "./use-store";

export type LauncherProps = { asChild?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>;

export type LauncherComponent = ForwardRefExoticComponent<
  LauncherProps & RefAttributes<HTMLButtonElement>
>;

/** The button that opens and closes a widget's panel, with the widget's badge while closed. */
export function createLauncher(Button: ActionButtonComponent): LauncherComponent {
  return forwardRef<HTMLButtonElement, LauncherProps>(function Launcher(
    { children, ...rest },
    ref,
  ) {
    const { store, ids, labels, launcherRef, label, badge } = useDisclosureContext();
    const open = useStore(store, selectOpen);
    const composed = useComposedRefs(ref, launcherRef);
    return (
      <Button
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
      </Button>
    );
  });
}

/** The Slot-free launcher, for widgets with no custom trigger. */
export const Launcher: LauncherComponent = /* @__PURE__ */ createLauncher(ActionButton);
