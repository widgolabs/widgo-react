import type { ReactNode } from "react";
import type { Surface } from "../react/context";

/** A step's call to action: a button, or a link when `href` is set (and safe). */
export type ChecklistAction = {
  label: string;
  onClick?: () => void;
  /** `http`, `https`, `mailto`, `tel` or relative; anything else renders a plain button. */
  href?: string;
};

export type ChecklistStep = {
  /** Stable. */
  id: string;
  title: string;
  description?: ReactNode;
  action?: ChecklistAction;
  /** The host's truth: the widget never marks a step done itself. */
  done: boolean;
  /** Shown with an "Optional" tag and never counted in the progress. */
  optional?: boolean;
};

export type ChecklistPlacement = "inline" | "floating" | "drawer" | "modal";

export type ChecklistLayout = "list" | "accordion" | "split";

export type ChecklistProgress = "bar" | "ring" | "count";

export type ChecklistDone = "check" | "strike";

export type ChecklistLabels = {
  /** The heading and accessible name of the checklist; the pill's text. */
  title: string;
  /** A line under the heading; none by default. */
  description?: string;
  /** `{done}` and `{total}` count the steps that aren't optional. */
  progress: string;
  /** The heading once every counted step is done. */
  complete: string;
  dismiss: string;
  /** The pill's name when the title is empty. */
  open: string;
  /** The panel's close button. */
  close: string;
  optional: string;
  /** Read after a done step's title, and announced when a step turns done. */
  stepDone: string;
};

export type ChecklistProps = {
  steps: ChecklistStep[];
  /** Default `inline`. */
  placement?: ChecklistPlacement;
  /** Default `list`. */
  layout?: ChecklistLayout;
  /** Default `bar`. */
  progress?: ChecklistProgress;
  /** How a done step looks. Default `check`. */
  done?: ChecklistDone;
  /** The pill and popover corner, and the drawer's side. Default `end`. */
  position?: "end" | "start";
  /** A "Dismiss" control that hides the checklist for good. Default true. */
  dismissible?: boolean;
  /** Where the dismissal is kept, in `localStorage`. `null` keeps it for this mount only. */
  storageKey?: string | null;
  /** Open state of the floating, drawer and modal placements. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Once per storage key, when every counted step is done. */
  onComplete?: () => void;
  onDismiss?: () => void;
  /** Called with the step when its action is used, after the action's own `onClick`. */
  onStepAction?: (step: ChecklistStep) => void;
  /** The heading; the same as `labels.title`. */
  title?: string;
  /** The line under the heading; the same as `labels.description`. */
  description?: string;
  surface?: Surface;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  labels?: Partial<ChecklistLabels>;
  unstyled?: boolean;
  className?: string;
};
