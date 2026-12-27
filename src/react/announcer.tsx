import { useEffect, useRef, useState } from "react";
import { newlySettled } from "../core/settled";
import type { ChatState } from "../core/types";
import { useChatContext } from "./context";
import { useChat } from "./use-chat";

const LABEL_INTERVAL_MS = 1500;

// Anything a custom renderer might put in the region that could take keyboard focus.
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

const selectMessages = (s: ChatState) => s.messages;

/** The last message's label while it is thinking, else "". */
const selectLabel = (s: ChatState): string => {
  const last = s.messages[s.messages.length - 1];
  return last?.status === "thinking" ? (last.label ?? "") : "";
};

type Announcement = { key: string; text: string; rendered: boolean };

/** Visually hidden live regions: finished replies and errors, and throttled thinking labels. */
export function Announcer(): React.JSX.Element {
  const { chat, markdown: Markdown } = useChatContext();
  const messages = useChat(chat, selectMessages);
  const label = useChat(chat, selectLabel);
  const [announced, setAnnounced] = useState<Announcement | null>(null);
  const [shownLabel, setShownLabel] = useState("");
  const region = useRef<HTMLDivElement | null>(null);

  // The list as last seen; null until mount so replies already done at mount stay silent.
  const seen = useRef<ChatState["messages"] | null>(null);
  useEffect(() => {
    const previous = seen.current;
    seen.current = messages;
    if (!previous) return;
    for (const m of newlySettled(previous, messages)) {
      if (m.status === "done") setAnnounced({ key: m.id, text: m.content, rendered: true });
      else if (m.error) {
        setAnnounced({ key: `${m.id}:error`, text: m.error, rendered: false });
      }
    }
  }, [messages]);

  // The region is visually hidden, so links in a rendered reply must not catch Tab.
  useEffect(() => {
    if (!announced) return;
    for (const el of region.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []) {
      el.tabIndex = -1;
    }
  }, [announced]);

  const lastShown = useRef(Number.NEGATIVE_INFINITY);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    // Clearing is never throttled: nothing is read out for an empty region.
    if (label === "") {
      setShownLabel("");
      return;
    }
    const show = () => {
      lastShown.current = Date.now();
      setShownLabel(label);
    };
    const wait = lastShown.current + LABEL_INTERVAL_MS - Date.now();
    if (wait <= 0) show();
    else timer.current = setTimeout(show, wait);
  }, [label]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <>
      <div ref={region} data-widgo-sr="" aria-live="polite" aria-atomic="true">
        {/* Keyed per message, so an identical reply still swaps the node and is read again. */}
        {announced && (
          <div key={announced.key}>
            {announced.rendered && Markdown ? <Markdown text={announced.text} /> : announced.text}
          </div>
        )}
      </div>
      <div data-widgo-sr="" role="status">
        {shownLabel}
      </div>
    </>
  );
}
