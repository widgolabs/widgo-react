import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type MouseEvent,
  type RefAttributes,
} from "react";
import { Slot } from "../slot";

export type ActionButtonProps = {
  asChild?: boolean;
  /** Runs after the host's `onClick`, unless that prevented the default. */
  onAction(): void;
} & ButtonHTMLAttributes<HTMLButtonElement>;

/** A button whose built-in action the host's `onClick` can veto; the base of every widget control. */
export const ActionButton: ForwardRefExoticComponent<
  ActionButtonProps & RefAttributes<HTMLButtonElement>
> = forwardRef<HTMLButtonElement, ActionButtonProps>(function ActionButton(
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
  return asChild ? <Slot {...props} /> : <button type="button" {...props} />;
});
