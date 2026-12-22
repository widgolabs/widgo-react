import {
  type DialogHTMLAttributes,
  type ForwardRefExoticComponent,
  forwardRef,
  type RefAttributes,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ChatState } from "../core/types";
import { Announcer } from "./announcer";
import { useChatContext } from "./context";
import {
  afterTransition,
  closeDialog,
  isEscape,
  matches,
  nextFrame,
  showDialog,
  useIsoLayoutEffect,
} from "./shared/dialog";
import { useComposedRefs } from "./slot";
import { useChat } from "./use-chat";

// No `open`: the store drives the dialog, and an `open` attribute makes `showModal()` throw.
export type PanelProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, "open">;

const selectOpen = (s: ChatState) => s.open;

/**
 * The chat window: a `<dialog>` that is always mounted so its scroll position and draft survive.
 * Opening and closing is driven imperatively from the store, never by an `open` prop.
 */
export const Panel: ForwardRefExoticComponent<PanelProps & RefAttributes<HTMLDialogElement>> =
  forwardRef<HTMLDialogElement, PanelProps>(function Panel(
    { onKeyDown, onCancel, onClick, children, ...props },
    ref,
  ) {
    // Stripped at runtime too, for untyped callers.
    const { open: _open, ...rest } = props as PanelProps & { open?: boolean };
    const { chat, ids, launcherRef, setFullscreen, fullscreen, mobile } = useChatContext();
    const open = useChat(chat, selectOpen);
    const panelRef = useRef<HTMLDialogElement | null>(null);
    const composed = useComposedRefs(ref, panelRef);
    const [shown, setShown] = useState(false);

    // The page must stop scrolling (iOS puts a top-layer dialog above the visible area when the
    // document is scrolled) and the panel must follow the visual viewport, so the keyboard can't
    // cover the composer or push the header off the top. A layout effect, so the pin lands in the
    // same commit that opens the panel rather than a frame later.
    useIsoLayoutEffect(() => {
      if (!fullscreen) return;
      const style = document.body.style;
      const y = window.scrollY;
      const before = style.cssText;
      style.position = "fixed";
      style.top = `${-y}px`;
      style.width = "100%";
      const viewport = matches("(pointer: coarse)") ? window.visualViewport : null;
      const el = panelRef.current;
      let unlock: (() => void) | undefined;
      if (viewport && el) {
        const panelStyle = el.style;
        const sync = () => {
          panelStyle.setProperty("--widgo-vv-height", `${viewport.height}px`);
          panelStyle.setProperty("--widgo-vv-top", `${viewport.offsetTop}px`);
        };
        sync();
        viewport.addEventListener("resize", sync);
        viewport.addEventListener("scroll", sync);
        unlock = () => {
          viewport.removeEventListener("resize", sync);
          viewport.removeEventListener("scroll", sync);
          panelStyle.removeProperty("--widgo-vv-height");
          panelStyle.removeProperty("--widgo-vv-top");
        };
      }
      return () => {
        unlock?.();
        style.cssText = before;
        window.scrollTo(0, y);
      };
    }, [fullscreen]);

    useIsoLayoutEffect(() => {
      const panel = panelRef.current;
      if (!panel) return;
      // Read before inert is applied, which can make the browser blur the focused element.
      const restore = !open && panel.contains(document.activeElement);
      // Set imperatively: React 18 and 19 disagree on how to render an `inert` prop.
      panel.inert = !open;
      const isOpen = panel.hasAttribute("open");
      if (open) {
        // Reopened mid-close: start over so the fullscreen choice is made afresh.
        if (isOpen) closeDialog(panel);
        // Decided once per open; resizing while open never flips the mode.
        const fullscreen = matches("(max-width: 639px)");
        setFullscreen(fullscreen);
        showDialog(panel, fullscreen);
        // A frame later, so CSS sees the closed state first and transitions from it.
        return nextFrame(() => setShown(true));
      }

      setShown(false);
      if (!isOpen) return;
      // Works at once for the non-modal panel; a modal one keeps the page inert until close().
      if (restore) launcherRef.current?.focus();

      return afterTransition(panel, () => {
        closeDialog(panel);
        // Kept through the close transition so the fullscreen styles don't jump mid-animation.
        setFullscreen(false);
        const active = document.activeElement;
        // Only if focus has nowhere better to be: don't steal it from wherever the user went since.
        if (restore && (!active || active === document.body || panel.contains(active))) {
          launcherRef.current?.focus();
        }
      });
    }, [open, launcherRef, setFullscreen]);

    // Not in the open effect above: until `shown` flips, data-state is still "closed" and the
    // panel is visibility:hidden, and browsers refuse to focus a hidden element.
    useEffect(() => {
      // Focusing on touch devices would pop the on-screen keyboard over the panel.
      if (!open || !shown || matches("(pointer: coarse)")) return;
      panelRef.current?.querySelector<HTMLElement>("[data-widgo-input]")?.focus();
    }, [open, shown]);

    return (
      <dialog
        {...rest}
        ref={composed}
        id={ids.panel}
        aria-labelledby={ids.title}
        data-widgo-panel=""
        data-state={open && shown ? "open" : "closed"}
        onClick={(e) => {
          onClick?.(e);
          // A modal sheet's backdrop is the dialog itself, so this tap is a backdrop tap.
          if (e.target === e.currentTarget && fullscreen && mobile === "sheet") chat.close();
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          // The handler sits on the panel, so Esc on the host page never reaches it.
          if (e.defaultPrevented || !isEscape(e)) return;
          e.preventDefault();
          if (chat.getState().expanded) chat.expand(false);
          else chat.close();
        }}
        onCancel={(e) => {
          onCancel?.(e);
          // `cancel` bubbles from a dismissed file picker inside the panel; only the dialog's own
          // cancel (Esc) closes the chat.
          if (e.target !== e.currentTarget) return;
          // The store owns open state; let it drive the close and its transition.
          e.preventDefault();
          chat.close();
        }}
      >
        {mobile === "sheet" && <span data-widgo-sheet-handle="" aria-hidden="true" />}
        {children}
        <Announcer />
      </dialog>
    );
  });
