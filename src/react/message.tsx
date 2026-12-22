import {
  type ComponentType,
  type CSSProperties,
  createContext,
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  memo,
  type NamedExoticComponent,
  type ReactNode,
  type RefAttributes,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Message as MessageType } from "../core/types";
import { safeImageUrl } from "../core/url";
import { AvatarFace } from "./avatar";
import { useChatContext } from "./context";
import { Icon, THUMB_DOWN, THUMB_UP } from "./icons";
import { nextFrame } from "./shared/dialog";
import { ReplyText } from "./stream";
import { Text } from "./text";
import { Thinking } from "./thinking";
import { useChat } from "./use-chat";

export type MessageProps = {
  message: MessageType;
  markdown?: ComponentType<{ text: string }>;
  /** Extra line under the bubble, such as the timestamp the preset supplies. */
  footer?: ReactNode;
  /** Whether this reply's options are the newest; defaults to true. */
  latest?: boolean;
  /** Draws the host's avatar in the reply gutter; the list sets it on a run's last reply. */
  avatar?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">;

export type MessageAvatarProps = {
  /** The reply the face sits beside, handed to a render function. */
  message?: MessageType;
} & Omit<HTMLAttributes<HTMLSpanElement>, "children">;

// Messages that exist when the list first renders skip the enter animation.
export const InitialIds: React.Context<ReadonlySet<string> | null> =
  createContext<ReadonlySet<string> | null>(null);

const KB = 1024;

function formatSize(size: number): string {
  if (size < KB) return `${size} B`;
  if (size < KB * KB) return `${Math.round(size / KB)} KB`;
  return `${(size / (KB * KB)).toFixed(1)} MB`;
}

/** A tone is a lowercase token safe for attribute selectors; anything else in `data.tone` stays host-only data. */
const toneOf = (data: Record<string, unknown> | null | undefined): string | undefined => {
  const tone = data?.tone;
  return typeof tone === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(tone) ? tone : undefined;
};

/** The host's avatar, beside the last reply of a run. Decorative, so never announced. */
export const MessageAvatar: ForwardRefExoticComponent<
  MessageAvatarProps & RefAttributes<HTMLSpanElement>
> = forwardRef<HTMLSpanElement, MessageAvatarProps>(function MessageAvatar(
  { message, ...rest },
  ref,
) {
  const { avatar, chat, avatarShape } = useChatContext();
  const status = useChat(chat, (s) => s.status);
  const node = typeof avatar === "function" ? avatar({ status, message }) : avatar;
  return node ? (
    <span
      {...rest}
      ref={ref}
      data-widgo-message-avatar=""
      data-avatar-shape={avatarShape}
      aria-hidden="true"
    >
      <AvatarFace content={node} />
    </span>
  ) : null;
});

// memo: a streaming delta replaces only one message object, so the others skip re-rendering.
export const Message: NamedExoticComponent<MessageProps & RefAttributes<HTMLDivElement>> = memo(
  forwardRef<HTMLDivElement, MessageProps>(function Message(
    { message, markdown: own, footer, latest = true, avatar, ...rest },
    ref,
  ) {
    const {
      chat,
      labels,
      markdown,
      feedback,
      feedbackAnimation,
      previews,
      thinking,
      replyAnimation,
    } = useChatContext();
    const initial = useContext(InitialIds)?.has(message.id) ?? false;
    const [mounted, setMounted] = useState(initial);
    const bubbleThinking = thinking === "bubble";
    const [replyIn, setReplyIn] = useState(initial || bubbleThinking);
    const hasContent = Boolean(message.content) || Boolean(message.attachments?.length);
    const [chosen, setChosen] = useState<number | null>(null);
    // Only a press that sets a verdict animates; clearing one is silent.
    const [playing, setPlaying] = useState<"up" | "down" | null>(null);
    const timer = useRef(0);

    // A frame after insertion, so CSS sees the unmounted state first and transitions from it.
    useEffect(() => {
      if (mounted) return;
      return nextFrame(() => setMounted(true));
    }, [mounted]);
    useEffect(() => () => clearTimeout(timer.current), []);
    // Same idea for the reply's own entrance: the bubble is only armed once it has content.
    useEffect(() => {
      if (replyIn || !hasContent) return;
      return nextFrame(() => setReplyIn(true));
    }, [replyIn, hasContent]);
    const Markdown = own ?? markdown;
    const { role, status } = message;
    const rating = typeof feedback === "object" ? feedback.onFeedback : undefined;
    const uploads = message.attachments?.some((a) => a.status === "uploading");
    return (
      <div
        {...rest}
        ref={ref}
        data-widgo-message=""
        data-widgo-tone={toneOf(message.data)}
        data-role={role}
        data-status={status}
        data-mounted={mounted ? "" : undefined}
        data-bubble={role === "assistant" && (hasContent || bubbleThinking) ? "" : undefined}
        data-reply-in={replyIn ? "" : undefined}
      >
        {message.attachments?.length ? (
          // biome-ignore lint/a11y/noRedundantRoles: the spec fixes role=list on the attachment grid
          <ul data-widgo-attachments="" role="list">
            {message.attachments.map((a) => {
              const url = safeImageUrl(a.url ?? previews.get(a.id) ?? "");
              return (
                <li key={a.id} data-widgo-attachment="" data-status={a.status}>
                  {a.type.startsWith("image/") && url ? (
                    <img src={url} alt={a.name} />
                  ) : (
                    <span data-widgo-attachment-chip="">
                      {a.name} · {formatSize(a.size)}
                    </span>
                  )}
                  {a.status === "uploading" && (
                    <span data-widgo-upload-overlay="" aria-hidden="true">
                      <span data-widgo-spinner="" />
                    </span>
                  )}
                  {a.status === "error" && (
                    <span data-widgo-attachment-error="" aria-hidden="true">
                      !
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {message.content &&
          (role === "assistant" ? (
            <ReplyText
              text={message.content}
              markdown={Markdown}
              animation={replyAnimation}
              live={status === "streaming"}
            />
          ) : (
            <Text text={message.content} />
          ))}
        {(status === "pending" || status === "thinking") && <Thinking label={message.label} />}
        {status === "error" && (
          <span data-widgo-error="">
            {message.error}
            <button type="button" data-widgo-retry="" onClick={() => chat.retry()}>
              {labels.retry}
            </button>
          </span>
        )}
        {uploads && (
          <span data-widgo-uploading="" aria-live="polite">
            {labels.uploading}
          </span>
        )}
        {message.options?.length ? (
          <div data-widgo-options="">
            {message.options.map((option, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat; the position is the identity
                key={option.label + i}
                type="button"
                data-widgo-option=""
                disabled={!latest}
                aria-pressed={chosen === i}
                onClick={() => {
                  setChosen(i);
                  chat.send(option.value ?? option.label);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : null}
        {footer || (feedback && role === "assistant" && status === "done") ? (
          // One quiet row under the reply: the time on one side, the verdict on the other.
          <div data-widgo-message-footer="">
            {footer}
            {feedback && role === "assistant" && status === "done" ? (
              <span data-widgo-feedback="">
                {(["up", "down"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    data-widgo-feedback-button={value}
                    data-widgo-feedback-play={playing === value ? "" : undefined}
                    aria-label={value === "up" ? labels.helpful : labels.notHelpful}
                    aria-pressed={message.feedback === value}
                    onClick={() => {
                      const next = message.feedback === value ? null : value;
                      chat.rate(message.id, next);
                      rating?.(message, next);
                      setPlaying(next);
                      clearTimeout(timer.current);
                      if (next) timer.current = window.setTimeout(() => setPlaying(null), 450);
                    }}
                  >
                    <Icon d={value === "up" ? THUMB_UP : THUMB_DOWN} size={15} strokeWidth={1.5} />
                    {/* Six dots radiate out on the burst style; transform and opacity only. */}
                    {feedbackAnimation === "burst" &&
                      playing === value &&
                      [0, 1, 2, 3, 4, 5].map((i) => (
                        <i
                          key={i}
                          data-widgo-feedback-particle=""
                          style={{ "--i": i } as CSSProperties}
                          aria-hidden="true"
                        />
                      ))}
                  </button>
                ))}
              </span>
            ) : null}
          </div>
        ) : null}
        {avatar ? <MessageAvatar message={message} /> : null}
      </div>
    );
  }),
);
