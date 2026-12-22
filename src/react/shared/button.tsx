import {
  type ButtonHTMLAttributes,
  type ComponentType,
  type ForwardRefExoticComponent,
  forwardRef,
  type MouseEvent,
  type RefAttributes,
} from "react";

export type ActionButtonProps = {
  asChild?: boolean;
  /** Runs after the host's `onClick`, unless that prevented the default. */
  onAction(): void;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export type ActionButtonComponent = ForwardRefExoticComponent<
  ActionButtonProps & RefAttributes<HTMLButtonElement>
>;

// biome-ignore lint/suspicious/noExplicitAny: Slot's own prop type lives with the chat
type SlotComponent = ComponentType<any>;

/**
 * A button whose built-in action the host's `onClick` can veto; the base of every widget control.
 * `asChild` needs a Slot: the chat passes its own, so a widget without custom triggers ships none.
 */
export function createActionButton(Slot?: SlotComponent): ActionButtonComponent {
  return forwardRef<HTMLButtonElement, ActionButtonProps>(function ActionButton(
    { asChild, onAction, onClick, ...rest },
    ref,
  ) {
    const props = {
      ...rest,
      ref,
      onClick: (e: MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) onAction();
      },
    };
    return asChild && Slot ? <Slot {...props} /> : <button type="button" {...props} />;
  });
}

/** The Slot-free button, for widgets that never render a host's own trigger. */
export const ActionButton: ActionButtonComponent = /* @__PURE__ */ createActionButton();
