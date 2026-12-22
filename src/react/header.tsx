import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type RefAttributes,
} from "react";
import type { ChatState } from "../core/types";
import { useChatContext } from "./context";
import { Icon } from "./icons";
import { ActionButton } from "./shared/button";
import { useChat } from "./use-chat";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

const selectExpanded = (s: ChatState) => s.expanded;

export const Header: ForwardRefExoticComponent<
  HTMLAttributes<HTMLDivElement> & RefAttributes<HTMLDivElement>
> = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Header(props, ref) {
  return <div {...props} ref={ref} data-widgo-header="" />;
});

/** The panel's accessible name: the panel's `aria-labelledby` points here. */
export const Title: ForwardRefExoticComponent<
  HTMLAttributes<HTMLHeadingElement> & RefAttributes<HTMLHeadingElement>
> = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(function Title(props, ref) {
  const { ids } = useChatContext();
  return <h2 {...props} ref={ref} id={ids.title} data-widgo-title="" />;
});

/** A small marker after the title, such as "Beta". The unread count keeps `data-widgo-badge`. */
export const TitleBadge: ForwardRefExoticComponent<
  HTMLAttributes<HTMLSpanElement> & RefAttributes<HTMLSpanElement>
> = forwardRef<HTMLSpanElement, HTMLAttributes<HTMLSpanElement>>(function TitleBadge(props, ref) {
  return <span {...props} ref={ref} data-widgo-title-badge="" />;
});

export type CloseProps = { asChild?: boolean } & ButtonProps;

export const Close: ForwardRefExoticComponent<CloseProps & RefAttributes<HTMLButtonElement>> =
  forwardRef<HTMLButtonElement, CloseProps>(function Close(props, ref) {
    const { chat, labels } = useChatContext();
    return (
      <ActionButton
        aria-label={labels.close}
        {...props}
        ref={ref}
        data-widgo-close=""
        onAction={chat.close}
      />
    );
  });

export const Expand: ForwardRefExoticComponent<ButtonProps & RefAttributes<HTMLButtonElement>> =
  forwardRef<HTMLButtonElement, ButtonProps>(function Expand(props, ref) {
    const { chat, labels } = useChatContext();
    const expanded = useChat(chat, selectExpanded);
    return (
      <ActionButton
        aria-label={expanded ? labels.collapse : labels.expand}
        {...props}
        ref={ref}
        data-widgo-expand=""
        onAction={() => chat.expand(!expanded)}
      />
    );
  });

/** Returns to the home view; the preset shows it only when a home screen exists. */
export const Back: ForwardRefExoticComponent<ButtonProps & RefAttributes<HTMLButtonElement>> =
  forwardRef<HTMLButtonElement, ButtonProps>(function Back(props, ref) {
    const { labels, setView } = useChatContext();
    return (
      <ActionButton
        aria-label={labels.back}
        {...props}
        ref={ref}
        data-widgo-back=""
        onAction={() => setView("home")}
      >
        <Icon d="M19 12H5M11 18l-6-6 6-6" size={18} />
      </ActionButton>
    );
  });
