import { type ComponentType, type RefObject, useContext, useMemo } from "react";
import type { Attachment, Chat, ChatState, Message } from "../core/types";
import type { AvatarRenderer, AvatarShape } from "./avatar";
import { DisclosureContext, type DisclosureContextValue } from "./shared/disclosure-context";
import { useChat } from "./use-chat";

export type ThinkingStyle = "orb" | "dots" | "shimmer" | "bubble";

/** How a new assistant reply enters; see the motion stylesheet for the movement. */
export type ReplyAnimation = "grow" | "fade" | "blur" | "typewriter" | "slide" | "none";

/** Which body the panel shows: the home screen, the conversation, or the conversation list. */
export type View = "home" | "chat" | "conversations";

export type Surface = "solid" | "glow" | "frosted";

export type MobileMode = "fullscreen" | "sheet";

/** Where the host's avatar node shows: the header, beside replies, or both. */
export type AvatarPlacement = "header" | "messages" | "both";

/** The avatar, or a function of the chat status (and of the message it sits beside). */
export type {
  AvatarContent,
  AvatarImage,
  AvatarInitials,
  AvatarRenderer,
  AvatarShape,
  AvatarSpec,
} from "./avatar";

export type TimestampOptions = boolean | { format?: (date: Date) => string };

/** A custom panel background: one value for both themes, or one per theme. */
export type PanelBackground = string | { light: string; dark: string };

/** How the pressed verdict answers a click. */
export type FeedbackAnimation = "none" | "pop" | "burst" | "bounce";

export type FeedbackOptions =
  | boolean
  | {
      onFeedback?: (message: Message, value: "up" | "down" | null) => void;
      /** Default `pop`. */
      animation?: FeedbackAnimation;
      /** Draws the quiet circle behind the icons. Default false: colour and fill mark a verdict. */
      background?: boolean;
    };

export type Labels = {
  open: string;
  close: string;
  expand: string;
  collapse: string;
  send: string;
  stop: string;
  placeholder: string;
  retry: string;
  /** Label for the composer's attachment button. */
  attach: string;
  /** Accessible name of an attachment's remove button; `{name}` is the file name. */
  remove: string;
  /**
   * Added to the launcher's name while messages are unread; `{n}` is the count. It follows
   * `open` after ", ", unless it contains `{open}` to place the open label itself.
   */
  unread: string;
  dismiss: string;
  /** Verb of the status line while a reply is in flight without an adapter label. */
  thinking: string;
  /** Name of the thumbs-up control under a finished reply. */
  helpful: string;
  /** Name of the thumbs-down control under a finished reply. */
  notHelpful: string;
  /** Status line under a user message whose files are still being sent. */
  uploading: string;
  /** Stand-in for a timestamp under a minute old. */
  justNow: string;
  /** Name of the header's vertical-dots menu button. */
  menu: string;
  /** Built-in menu item that starts over. */
  newConversation: string;
  /** Home screen row that opens the chat. */
  startConversation: string;
  /** Home screen row that opens the conversation list. */
  conversations: string;
  /** Header button that returns to the home screen. */
  back: string;
  /** Name of the composer's emoji button, and of its picker. */
  emoji: string;
  /** Accessible name of the emoji picker's search field. */
  emojiSearch: string;
  /** Name of the emoji picker's recent picks row. */
  recent: string;
  /** Name of the composer's dictation button. */
  voice: string;
  /** Name of the dictation button while it is listening. */
  voiceStop: string;
  /** Accessible name of the wave style's cancel control, which discards the transcript. */
  voiceCancel: string;
  /** Accessible name of the wave style's confirm control, which keeps the transcript. */
  voiceConfirm: string;
  /** Status line while dictation is listening. */
  listening: string;
  /** Status line when the microphone is blocked. */
  voiceBlocked: string;
  /** Status line when dictation heard nothing. */
  voiceNoSpeech: string;
  /** Name of the composer's GIF button, and of its picker. */
  gif: string;
  /** Accessible name of the GIF picker's search field. */
  gifSearch: string;
  /** Shown when a GIF search finds nothing. */
  gifEmpty: string;
  /** Shown when a GIF search fails. */
  gifError: string;
};

export const defaultLabels: Labels = {
  open: "Open chat",
  close: "Close chat",
  expand: "Expand chat",
  collapse: "Collapse chat",
  send: "Send",
  stop: "Stop",
  placeholder: "Type a message…",
  retry: "Retry",
  attach: "Attach photo",
  remove: "Remove {name}",
  unread: "{n} unread",
  dismiss: "Dismiss",
  thinking: "Thinking…",
  helpful: "Helpful",
  notHelpful: "Not helpful",
  uploading: "Uploading…",
  justNow: "Just now",
  menu: "More options",
  newConversation: "Start new conversation",
  startConversation: "Start a conversation",
  conversations: "Conversations",
  back: "Back",
  emoji: "Add emoji",
  emojiSearch: "Search emoji",
  recent: "Recent",
  voice: "Dictate",
  voiceStop: "Stop dictating",
  voiceCancel: "Cancel dictation",
  voiceConfirm: "Keep dictation",
  listening: "Listening…",
  voiceBlocked: "Microphone access is blocked.",
  voiceNoSpeech: "No speech detected.",
  gif: "Add a GIF",
  gifSearch: "Search GIFs",
  gifEmpty: "No GIFs found",
  gifError: "Couldn't load GIFs",
};

/** What the composer offers other parts, such as a tool button in its `tools` slot. */
export type ComposerActions = {
  /** Writes at the caret, keeping the auto-grow and the caret after the inserted text. */
  insert(text: string): void;
  addFiles(files: File[]): void;
  /** Sends ready-made media, such as a GIF, without an upload. */
  sendAttachment(a: Attachment, text?: string): void;
  focus(): void;
  getDraft(): string;
  setDraft(text: string): void;
};

export type ComposerApi = ComposerActions & { disabled: boolean };

/** True while a reply is in flight; the composer's send is unavailable then. */
export const busy = (s: ChatState): boolean =>
  s.status === "submitted" || s.status === "thinking" || s.status === "streaming";

/** The composer's API from anywhere inside the root, such as a tool in its `tools` slot. */
export function useComposer(): ComposerApi {
  const { chat, composer } = useChatContext();
  const disabled = useChat(chat, busy);
  return useMemo<ComposerApi>(
    () => ({
      insert: (text) => composer.current?.insert(text),
      addFiles: (files) => composer.current?.addFiles(files),
      sendAttachment: (a, text) => composer.current?.sendAttachment(a, text),
      focus: () => composer.current?.focus(),
      getDraft: () => composer.current?.getDraft() ?? "",
      setDraft: (text) => composer.current?.setDraft(text),
      disabled,
    }),
    [composer, disabled],
  );
}

export type ChatContextValue = DisclosureContextValue & {
  chat: Chat;
  ids: { panel: string; title: string };
  labels: Labels;
  /** Renders finished assistant text: in messages, and in the live region announcing it. */
  markdown?: ComponentType<{ text: string }>;
  launcherRef: RefObject<HTMLButtonElement | null>;
  /** The mounted composer's API, or null while it is not on screen. */
  composer: RefObject<ComposerActions | null>;
  fullscreen: boolean;
  setFullscreen(b: boolean): void;
  noticeDismissed: boolean;
  dismissNotice(): void;
  /** Object URLs for sent image attachments, keyed by attachment id. */
  previews: Map<string, string>;
  /** Off unless the root was given a value. */
  timestamps?: TimestampOptions;
  /** Off unless the root was given a value. */
  feedback?: FeedbackOptions;
  thinking: ThinkingStyle;
  view: View;
  setView(v: View): void;
  /** Switches to the chat view and focuses the composer once it is on screen. */
  showChat(): void;
  surface: Surface;
  mobile: MobileMode;
  /** The host's avatar node, for the header and the reply gutter. */
  avatar?: AvatarRenderer;
  avatarPlacement: AvatarPlacement;
  /** The avatar's corner: a full circle by default. */
  avatarShape: AvatarShape;
  /** How the bubble of a new reply enters. */
  replyAnimation: ReplyAnimation;
  /** How the pressed verdict animates; `pop` unless the host chose otherwise. */
  feedbackAnimation: FeedbackAnimation;
};

/** The shared widget context, widened: the chat's launcher reads the same value. */
export const ChatContext: React.Context<ChatContextValue | null> =
  DisclosureContext as React.Context<ChatContextValue | null>;

export function useChatContext(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("Chat parts must be used inside <Chat.Root>");
  return ctx;
}
