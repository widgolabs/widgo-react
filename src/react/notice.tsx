import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  type RefAttributes,
  useRef,
} from "react";
import { useChatContext } from "./context";
import { XIcon } from "./icons";
import { ActionButton } from "./shared/button";
import { useComposedRefs } from "./slot";

export type NoticeVariant = "banner" | "card" | "inline" | "caption";
export type NoticeDismissMode = "text" | "icon" | "none";

export type NoticeOptions = {
  content: ReactNode;
  /** `top` sits under the header; `bottom` above the composer. A `caption` ignores it. */
  placement?: "top" | "bottom";
  /** `icon` renders an × with `dismissLabel` as its name; `text` renders the label. */
  dismiss?: NoticeDismissMode;
  /** Text of the text button, or name of the icon button. Default `labels.dismiss`. */
  dismissLabel?: string;
  /** `caption` is a quiet line inside the scrolling conversation; it has no dismiss control by default. */
  variant?: NoticeVariant;
};

export type NoticeProps = { variant?: NoticeVariant } & HTMLAttributes<HTMLDivElement>;

/** Host content with a standard dismissal behaviour. Its state is per widget and never persisted. */
export const Notice: ForwardRefExoticComponent<NoticeProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, NoticeProps>(function Notice(
    { variant = "banner", children, ...rest },
    ref,
  ) {
    const { noticeDismissed } = useChatContext();
    if (noticeDismissed) return null;
    return (
      <div {...rest} ref={ref} role="note" data-widgo-notice="" data-variant={variant}>
        {children}
      </div>
    );
  });

export type NoticeDismissProps = { asChild?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>;

/**
 * The notice's dismiss control. Without children it renders a named × icon; with children it
 * renders them as a text button. Dismissing hands focus to the composer.
 */
export const NoticeDismiss: ForwardRefExoticComponent<
  NoticeDismissProps & RefAttributes<HTMLButtonElement>
> = forwardRef<HTMLButtonElement, NoticeDismissProps>(function NoticeDismiss(
  { asChild, children, onClick, "aria-label": ariaLabel, ...rest },
  ref,
) {
  const { labels, dismissNotice } = useChatContext();
  const inner = useRef<HTMLButtonElement | null>(null);
  const composed = useComposedRefs(ref, inner);
  const icon = children === undefined || children === null;
  return (
    <ActionButton
      type="button"
      aria-label={ariaLabel ?? (icon ? labels.dismiss : undefined)}
      {...rest}
      asChild={asChild}
      ref={composed}
      data-widgo-notice-dismiss=""
      data-kind={icon ? "icon" : "text"}
      onClick={onClick}
      onAction={() => {
        dismissNotice();
        const root = inner.current?.closest("[data-widgo-root]");
        root?.querySelector<HTMLElement>("[data-widgo-input]")?.focus();
      }}
    >
      {icon && !asChild ? <XIcon size={14} /> : children}
    </ActionButton>
  );
});
