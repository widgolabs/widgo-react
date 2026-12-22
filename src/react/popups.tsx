import {
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type RefAttributes,
  useEffect,
  useRef,
  useState,
} from "react";
import { plainText } from "../core/plain-text";
import type { ChatState } from "../core/types";
import { useChatContext } from "./context";
import { XIcon } from "./icons";
import { afterTransition, isEscape, nextFrame } from "./shared/dialog";
import { useComposedRefs } from "./slot";

export type PopupsProps = Omit<HTMLAttributes<HTMLDivElement>, "children">;

type Item = { id: string; text: string; leaving: boolean };

const MAX = 2;
const HIDE_MS = 8000;

// A screen reader reads the whole name before the role; the visible text is clamped anyway.
const NAME_MAX = 140;

const hiddenTab = (): boolean =>
  typeof document !== "undefined" && document.visibilityState === "hidden";

/** The latest unread replies, at most MAX, for a stack mounting after they arrived. */
function seed(state: ChatState): Item[] {
  if (state.open || state.unread === 0) return [];
  const out: Item[] = [];
  for (let i = state.messages.length - 1; i >= 0 && out.length < Math.min(state.unread, MAX); i--) {
    const m = state.messages[i] as ChatState["messages"][number];
    if (m.role !== "assistant" || m.status !== "done") continue;
    const text = plainText(m.content);
    if (text) out.unshift({ id: m.id, text, leaving: false });
  }
  return out;
}

type PopupProps = {
  item: Item;
  paused: boolean;
  dismissLabel: string;
  onOpen(): void;
  onDismiss(id: string): void;
  onRemoved(id: string): void;
};

function Popup({ item, paused, dismissLabel, onOpen, onDismiss, onRemoved }: PopupProps) {
  const { launcherRef } = useChatContext();
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(false);
  const left = useRef(HIDE_MS);
  const { id, leaving } = item;

  const dismiss = () => {
    // Focus would fall to <body> with the popup; hand it to the launcher instead.
    if (ref.current?.contains(document.activeElement)) launcherRef.current?.focus();
    onDismiss(id);
  };

  // A frame after insertion, so CSS sees the closed state first and transitions from it.
  useEffect(() => {
    return nextFrame(() => setShown(true));
  }, []);

  // Counts down only while nothing pauses it, keeping whatever time was left.
  useEffect(() => {
    if (paused || leaving) return;
    const started = Date.now();
    const timer = setTimeout(() => onDismiss(id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [paused, leaving, id, onDismiss]);

  useEffect(() => {
    const el = ref.current;
    if (!leaving || !el) return;
    // Replaced while focused: focus goes to the popup that stays, or to the launcher.
    if (el.contains(document.activeElement)) {
      const next = [
        ...(el.parentElement?.querySelectorAll<HTMLElement>("[data-widgo-popup]") ?? []),
      ]
        .find((p) => p !== el && !p.inert)
        ?.querySelector<HTMLElement>("[data-widgo-preview]");
      (next ?? launcherRef.current)?.focus();
    }
    // On its way out: no clicks or focus. Set imperatively, as React 18 and 19 disagree on `inert`.
    el.inert = true;
    return afterTransition(el, () => onRemoved(id));
  }, [leaving, id, onRemoved, launcherRef]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isEscape(e)) return;
    e.preventDefault();
    dismiss();
  };

  return (
    <div ref={ref} data-widgo-popup="" data-state={shown && !leaving ? "open" : "closed"}>
      <button
        type="button"
        data-widgo-preview=""
        aria-label={
          item.text.length > NAME_MAX ? `${item.text.slice(0, NAME_MAX).trimEnd()}…` : undefined
        }
        onClick={onOpen}
        onKeyDown={onKeyDown}
      >
        {item.text}
      </button>
      <button
        type="button"
        data-widgo-dismiss=""
        aria-label={dismissLabel}
        onClick={dismiss}
        onKeyDown={onKeyDown}
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

/**
 * Previews of assistant messages that finish while the panel is closed, stacked above the
 * launcher. Clicking one opens the chat; each hides itself after 8s unless hovered or focused.
 */
export const Popups: ForwardRefExoticComponent<PopupsProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, PopupsProps>(function Popups(props, ref) {
    const { chat, labels } = useChatContext();
    const [items, setItems] = useState<Item[]>([]);
    const [announced, setAnnounced] = useState<Item | null>(null);
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(hiddenTab);
    const stack = useRef<HTMLDivElement | null>(null);
    const composed = useComposedRefs(ref, stack);

    // Watches the store directly, so each commit is compared with the one before it.
    useEffect(() => {
      let prev = chat.getState();
      // Replies that arrived before mount (a greeting pushed early) still get their popups.
      // Seeded in an effect, so server and first client render agree.
      const early = seed(prev);
      if (early.length) {
        setItems(early);
        setAnnounced(early.at(-1) as Item);
      }
      return chat.subscribe(() => {
        const next = chat.getState();
        const before = new Map(prev.messages.map((m) => [m.id, m.status]));
        prev = next;
        if (next.open) {
          // The popups go away with whatever focus or pointer they held, which may send no event.
          setHovered(false);
          setFocused(false);
          return setItems((list) => (list.length ? [] : list));
        }
        const fresh: Item[] = [];
        for (const m of next.messages) {
          if (m.role !== "assistant" || m.status !== "done" || before.get(m.id) === "done") {
            continue;
          }
          const text = plainText(m.content);
          if (text) fresh.push({ id: m.id, text, leaving: false });
        }
        const ids = new Set(next.messages.map((m) => m.id));
        setItems((list) => {
          let out = list.filter((i) => ids.has(i.id));
          if (fresh.length === 0 && out.length === list.length) return list;
          for (const item of fresh) {
            out = [...out, item];
            // The oldest still-visible popup makes way for the newcomer.
            const visible = out.filter((i) => !i.leaving);
            if (visible.length > MAX) {
              const oldest = visible[0] as Item;
              out = out.map((i) => (i === oldest ? { ...i, leaving: true } : i));
            }
          }
          return out;
        });
        const last = fresh.at(-1);
        if (last) setAnnounced(last);
      });
    }, [chat]);

    // Native listeners: the stack is not a control, so it takes no React event props of its own,
    // and the host's handlers in `props` stay untouched.
    useEffect(() => {
      const el = stack.current;
      if (!el) return;
      const onVisibility = () => setHidden(hiddenTab());
      // Mouse only: a touch sends pointerenter but its pointerleave may never come.
      const onEnter = (e: PointerEvent) => {
        if (e.pointerType === "mouse") setHovered(true);
      };
      const onLeave = () => setHovered(false);
      // Read from the document, not from focusout: a focused popup that is removed or made
      // inert sends no focusout in Firefox or WebKit, which would leave the stack paused.
      const onFocus = () => setFocused(el.contains(document.activeElement));
      const onBlur = (e: FocusEvent) => setFocused(el.contains(e.relatedTarget as Node | null));
      const listen = [
        ["pointerenter", onEnter],
        ["pointerleave", onLeave],
      ] as const;
      for (const [type, fn] of listen) el.addEventListener(type, fn as EventListener);
      document.addEventListener("focusin", onFocus);
      document.addEventListener("focusout", onBlur);
      document.addEventListener("visibilitychange", onVisibility);
      return () => {
        for (const [type, fn] of listen) el.removeEventListener(type, fn as EventListener);
        document.removeEventListener("focusin", onFocus);
        document.removeEventListener("focusout", onBlur);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    }, []);

    // Stable, so a popup's timer effect is not restarted by every parent render.
    const [handlers] = useState(() => ({
      open: () => chat.open(),
      dismiss: (id: string) =>
        setItems((list) => list.map((i) => (i.id === id ? { ...i, leaving: true } : i))),
      removed: (id: string) => setItems((list) => list.filter((i) => i.id !== id)),
    }));

    return (
      <div {...props} ref={composed} data-widgo-popups="">
        {items.map((item) => (
          <Popup
            key={item.id}
            item={item}
            paused={hovered || focused || hidden}
            dismissLabel={labels.dismiss}
            onOpen={handlers.open}
            onDismiss={handlers.dismiss}
            onRemoved={handlers.removed}
          />
        ))}
        <div data-widgo-sr="" aria-live="polite" aria-atomic="true">
          {announced && <div key={announced.id}>{announced.text}</div>}
        </div>
      </div>
    );
  });
