import {
  type ForwardRefExoticComponent,
  Fragment,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  type RefAttributes,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ChatState, Message as MessageType } from "../core/types";
import { useChatContext } from "./context";
import { InitialIds, Message } from "./message";
import { useComposedRefs } from "./slot";
import { useChat } from "./use-chat";
import { useStickToBottom } from "./use-stick-to-bottom";

export type MessagesProps = {
  render?: (m: MessageType) => ReactNode;
  empty?: ReactNode;
  /** Rendered first inside the scrolling content, so it scrolls with the conversation. */
  before?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">;

const selectMessages = (s: ChatState) => s.messages;
const selectOpen = (s: ChatState) => s.open;

const MINUTE = 60_000;
/** Messages further apart than this start a new time group. */
const GAP = 10 * MINUTE;

/** Short time, with the date when the message is not from today. */
function formatterOf(timestamps: boolean | { format?: (date: Date) => string } | undefined) {
  if (!timestamps) return null;
  if (typeof timestamps === "object" && timestamps.format) {
    const { format } = timestamps;
    return (ms: number): string => format(new Date(ms));
  }
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (ms: number): string => {
    const d = new Date(ms);
    return d.toDateString() === new Date().toDateString() ? time.format(d) : date.format(d);
  };
}

export const Messages: ForwardRefExoticComponent<MessagesProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, MessagesProps>(function Messages(
    { render, empty, before, onScroll, ...rest },
    ref,
  ) {
    const { chat, labels, timestamps, avatar, avatarPlacement } = useChatContext();
    const messages = useChat(chat, selectMessages);
    const open = useChat(chat, selectOpen);
    const initial = useRef<ReadonlySet<string> | null>(null);
    initial.current ??= new Set(messages.map((m) => m.id));
    // Replies get the avatar's gutter only when the face sits beside them.
    const gutter = Boolean(avatar) && avatarPlacement !== "header";
    const stick = useStickToBottom();
    const composed = useComposedRefs(ref, stick.scrollRef);

    // One shared clock for every relative time, and only while the panel is open.
    const [, setTick] = useState(0);
    useEffect(() => {
      if (!timestamps || !open) return;
      const timer = setInterval(() => setTick((n) => n + 1), MINUTE);
      return () => clearInterval(timer);
    }, [timestamps, open]);

    const format = useMemo(() => formatterOf(timestamps), [timestamps]);
    const now = Date.now();
    const newestAssistant = messages
      .slice()
      .reverse()
      .find((m) => m.role === "assistant")?.id;
    let previous: MessageType | undefined;
    const items = messages.map((m, i) => {
      const next = messages[i + 1];
      const label = format?.(m.createdAt);
      const iso = new Date(m.createdAt).toISOString();
      const separator =
        format && (!previous || m.createdAt - previous.createdAt > GAP) ? (
          <time key={`time:${m.id}`} data-widgo-time="" dateTime={iso}>
            {label}
          </time>
        ) : null;
      // The last message of a run carries the time; the rest of the run shares it.
      // A reply still being written has no time yet: it gets one once it settles.
      const settled = m.status !== "pending" && m.status !== "thinking" && m.status !== "streaming";
      const footer =
        format && settled && (!next || next.role !== m.role) ? (
          <time data-widgo-message-time="" dateTime={iso}>
            {now - m.createdAt < MINUTE ? labels.justNow : label}
          </time>
        ) : undefined;
      previous = m;
      return (
        <Fragment key={m.id}>
          {separator}
          {render?.(m) ?? (
            <Message
              message={m}
              footer={footer}
              latest={m.options?.length ? m.id === newestAssistant : undefined}
              avatar={gutter && m.role === "assistant" && next?.role !== "assistant"}
              data-widgo-avatar-group={gutter && m.role === "assistant" ? "" : undefined}
            />
          )}
        </Fragment>
      );
    });

    return (
      <div
        {...rest}
        ref={composed}
        data-widgo-messages=""
        onScroll={(e) => {
          onScroll?.(e);
          stick.onScroll();
        }}
      >
        <div ref={stick.contentRef} data-widgo-messages-content="">
          {before}
          <InitialIds.Provider value={initial.current}>
            {messages.length === 0 ? empty : items}
          </InitialIds.Provider>
        </div>
      </div>
    );
  });
