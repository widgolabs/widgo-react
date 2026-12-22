import {
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type RefAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { Chat as ChatStore } from "../core/types";
import { safeUrl } from "../core/url";
import { useChatContext } from "./context";
import { Icon } from "./icons";
import { useComposedRefs } from "./slot";

/** One host-supplied entry in the header menu. */
export type MenuItem = {
  label: string;
  /** Allowlisted by the same URL policy as message links; unsafe falls back to `onSelect`. */
  href?: string;
  onSelect?: (chat: ChatStore) => void;
  icon?: ReactNode;
};

export type MenuOptions = {
  items?: MenuItem[];
  /** Adds a first item that calls `chat.reset()`; `true` uses the default label. */
  newConversation?: boolean | string;
};

export type MenuProps = MenuOptions & Omit<HTMLAttributes<HTMLDivElement>, "children">;

export type MenuTriggerProps = ButtonHTMLAttributes<HTMLButtonElement>;

export type MenuItemProps = {
  href?: string;
  onSelect?: (chat: ChatStore) => void;
} & Omit<HTMLAttributes<HTMLElement>, "onSelect">;

/** The vertical-dots button that opens the menu. */
export const MenuTrigger: ForwardRefExoticComponent<
  MenuTriggerProps & RefAttributes<HTMLButtonElement>
> = forwardRef<HTMLButtonElement, MenuTriggerProps>(function MenuTrigger(
  { children, ...rest },
  ref,
) {
  const { labels } = useChatContext();
  return (
    <button type="button" aria-label={labels.menu} {...rest} ref={ref} data-widgo-menu-trigger="">
      {children ?? <Icon d="M12 5v.01M12 12v.01M12 19v.01" size={18} strokeWidth={3} />}
    </button>
  );
});

/** One menu row: an allowlisted link, otherwise a button; omitted when it can do nothing. */
export const MenuItemPart: ForwardRefExoticComponent<MenuItemProps & RefAttributes<HTMLElement>> =
  forwardRef<HTMLElement, MenuItemProps>(function MenuItemPart(
    { href, onSelect, onClick, children, ...rest },
    ref,
  ) {
    const { chat } = useChatContext();
    const safe = href ? safeUrl(href) : null;
    if (href && !safe && !onSelect) return null;
    const common = {
      ...rest,
      "data-widgo-menuitem": "",
      onClick: (e: MouseEvent<HTMLElement>) => {
        onClick?.(e);
        if (!e.defaultPrevented) onSelect?.(chat);
      },
    };
    return safe ? (
      <a {...common} ref={ref as Ref<HTMLAnchorElement>} role="menuitem" href={safe}>
        {children}
      </a>
    ) : (
      <button {...common} ref={ref as Ref<HTMLButtonElement>} type="button" role="menuitem">
        {children}
      </button>
    );
  });

/**
 * The header menu: a trigger and a popover card of menuitem rows. Keyboard navigation runs on the
 * popup, so a menu that is closed pays nothing.
 */
export const Menu: ForwardRefExoticComponent<MenuProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, MenuProps>(function Menu(
    { items = [], newConversation, ...rest },
    ref,
  ) {
    const { chat, labels, showChat } = useChatContext();
    const [open, setOpen] = useState(false);
    const id = useId();
    const anchor = useRef<HTMLDivElement | null>(null);
    const trigger = useRef<HTMLButtonElement | null>(null);
    const popup = useRef<HTMLDivElement | null>(null);
    const composed = useComposedRefs(ref, anchor);

    const close = (focusTrigger: boolean): void => {
      setOpen(false);
      if (focusTrigger) trigger.current?.focus();
    };

    useEffect(() => {
      if (!open) return;
      popup.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      // A pointerdown anywhere else dismisses without stealing the click.
      const outside = (e: Event) => {
        if (!anchor.current?.contains(e.target as Node)) setOpen(false);
      };
      document.addEventListener("pointerdown", outside);
      return () => document.removeEventListener("pointerdown", outside);
    }, [open]);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      // Escape belongs to the menu: stop it before the panel sees it and closes.
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(true);
        return;
      }
      // Tab moves focus on: the menu closes, and the browser takes the next element.
      if (e.key === "Tab") {
        close(false);
        return;
      }
      const all = [...(popup.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      if (all.length === 0) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      const last = all.length - 1;
      let next = -1;
      if (e.key === "ArrowDown") next = at === last ? 0 : at + 1;
      else if (e.key === "ArrowUp") next = at <= 0 ? last : at - 1;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = last;
      if (next >= 0) {
        e.preventDefault();
        all[next]?.focus();
      }
    };

    return (
      <div {...rest} ref={composed} data-widgo-menu-anchor="">
        <MenuTrigger
          ref={trigger}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen((value) => !value)}
        />
        {open && (
          <div
            ref={popup}
            id={id}
            role="menu"
            aria-label={labels.menu}
            data-widgo-menu=""
            onKeyDown={onKeyDown}
          >
            {newConversation ? (
              <MenuItemPart
                data-widgo-new-conversation=""
                onClick={() => {
                  chat.reset();
                  showChat();
                  close(false);
                }}
              >
                {typeof newConversation === "string" ? newConversation : labels.newConversation}
              </MenuItemPart>
            ) : null}
            {items.map((item) => (
              <MenuItemPart
                key={item.label}
                href={item.href}
                onSelect={item.onSelect}
                onClick={() => close(false)}
              >
                {item.icon ? (
                  <span data-widgo-menu-icon="" aria-hidden="true">
                    {item.icon}
                  </span>
                ) : null}
                {item.label}
              </MenuItemPart>
            ))}
          </div>
        )}
      </div>
    );
  });
