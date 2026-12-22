import {
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type RefAttributes,
} from "react";
import type { Chat as ChatStore } from "../core/types";
import { safeUrl } from "../core/url";
import { useChatContext } from "./context";
import { Slot } from "./slot";

export type ActionVariant = "flat" | "solid" | "outline" | "ghost";
export type ActionsLayout = "row" | "stack" | "bubbles" | "tiles";
export type ActionsPlacement = "top" | "bottom";

export type ActionItem = {
  label: string;
  /** Allowlisted by the same URL policy as message links; an unsafe one falls back to `onSelect`. */
  href?: string;
  onSelect?: (chat: ChatStore) => void;
  icon?: ReactNode;
  iconPlacement?: "start" | "end";
  variant?: ActionVariant;
};

export type ActionsOptions = {
  items: ActionItem[];
  placement?: ActionsPlacement;
  variant?: ActionVariant;
  layout?: ActionsLayout;
};

export type ActionsProps = {
  layout?: ActionsLayout;
  placement?: ActionsPlacement;
} & HTMLAttributes<HTMLDivElement>;

/** A group of quick actions. Placement is the caller's when used as a part. */
export const Actions: ForwardRefExoticComponent<ActionsProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, ActionsProps>(function Actions(
    { layout = "row", placement = "bottom", children, ...rest },
    ref,
  ) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: the spec fixes div[role=group]; a fieldset brings default styling
      <div
        role="group"
        {...rest}
        ref={ref}
        data-widgo-actions=""
        data-layout={layout}
        data-placement={placement}
        // A tiles row scrolls sideways, so the row itself takes arrows when it is off screen.
        tabIndex={rest.tabIndex ?? (layout === "tiles" ? 0 : undefined)}
      >
        {children}
      </div>
    );
  });

export type PressableProps = {
  asChild?: boolean;
  href?: string;
  onSelect?: (chat: ChatStore) => void;
} & Omit<HTMLAttributes<HTMLElement>, "onSelect">;

/** An `<a>` when `href` is allowlisted, otherwise a button; omitted when it can do nothing. */
export const Pressable: ForwardRefExoticComponent<PressableProps & RefAttributes<HTMLElement>> =
  forwardRef<HTMLElement, PressableProps>(function Pressable(
    { asChild = false, href, onSelect, onClick, children, ...rest },
    ref,
  ) {
    const { chat } = useChatContext();
    const safe = href ? safeUrl(href) : null;
    if (href && !safe && !onSelect) return null;
    const common = {
      ...rest,
      onClick: (e: MouseEvent<HTMLElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) onSelect?.(chat);
      },
    };
    if (asChild) {
      return (
        <Slot {...common} ref={ref} {...(safe ? { href: safe } : { type: "button" })}>
          {children}
        </Slot>
      );
    }
    return safe ? (
      <a {...common} ref={ref as Ref<HTMLAnchorElement>} href={safe}>
        {children}
      </a>
    ) : (
      <button {...common} ref={ref as Ref<HTMLButtonElement>} type="button">
        {children}
      </button>
    );
  });

export type ActionProps = { variant?: ActionVariant } & PressableProps;

/** A host action: a safe link or a button, drawn in one of four variants. */
export const Action: ForwardRefExoticComponent<ActionProps & RefAttributes<HTMLElement>> =
  forwardRef<HTMLElement, ActionProps>(function Action({ variant = "flat", ...rest }, ref) {
    return <Pressable {...rest} ref={ref} data-widgo-action="" data-variant={variant} />;
  });
