import {
  type ComponentType,
  type CSSProperties,
  type ForwardRefExoticComponent,
  forwardRef,
  type HTMLAttributes,
  type RefAttributes,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Chat } from "../core/types";
import type { AvatarShape } from "./avatar";
import {
  type AvatarPlacement,
  type AvatarRenderer,
  ChatContext,
  type ChatContextValue,
  type ComposerActions,
  defaultLabels,
  type FeedbackAnimation,
  type FeedbackOptions,
  type Labels,
  type MobileMode,
  type PanelBackground,
  type ReplyAnimation,
  type Surface,
  type ThinkingStyle,
  type TimestampOptions,
  type View,
} from "./context";
import { revokeObjectUrl } from "./object-url";
import { useComposedRefs } from "./slot";
import { useChat } from "./use-chat";

export type RootProps = {
  chat: Chat;
  labels?: Partial<Labels>;
  /** Renderer for assistant text, such as `Markdown` from `@widgo/react/markdown`. */
  markdown?: ComponentType<{ text: string }>;
  position?: "end" | "start";
  unstyled?: boolean;
  /** Time separators and per-message times. Off by default. */
  timestamps?: TimestampOptions;
  /** Like and dislike controls under finished replies. Off by default. */
  feedback?: FeedbackOptions;
  /** Indicator used before a reply streams. Default `orb`. */
  thinking?: ThinkingStyle;
  /** How a new assistant reply enters. Default `grow`; motion lives in `motion.css`. */
  replyAnimation?: ReplyAnimation;
  /** Whether a home view exists: the panel opens on it while empty, and Back returns to it. */
  home?: boolean;
  /** Panel material. Default `solid`. */
  surface?: Surface;
  /** How the panel fills a small screen. Default `sheet`. */
  mobile?: MobileMode;
  /** The host's avatar node, spec or render function, for the header and/or the reply gutter. */
  avatar?: AvatarRenderer;
  /** Where the avatar shows. Default `header`. */
  avatarPlacement?: AvatarPlacement;
  /** The avatar's corner. Default `circle`. */
  avatarShape?: AvatarShape;
  /** A custom panel background. The host is responsible for text contrast on it. */
  background?: PanelBackground;
} & HTMLAttributes<HTMLDivElement>;

const isImage = (value: string): boolean => /gradient\(|url\(|image-set\(/.test(value);

// forwardRef rather than ref-as-prop so the ref also works under React 18.
export const Root: ForwardRefExoticComponent<RootProps & RefAttributes<HTMLDivElement>> =
  forwardRef<HTMLDivElement, RootProps>(function Root(
    {
      chat,
      labels,
      markdown,
      position = "end",
      unstyled = false,
      timestamps,
      feedback,
      thinking = "orb",
      replyAnimation = "grow",
      home = false,
      surface = "solid",
      mobile = "sheet",
      avatar,
      avatarPlacement = "header",
      avatarShape = "circle",
      background,
      children,
      style,
      ...rest
    },
    ref,
  ) {
    const base = useId();
    const launcherRef = useRef<HTMLButtonElement | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [fullscreen, setFullscreen] = useState(false);
    const [noticeDismissed, setNoticeDismissed] = useState(false);
    const [view, setView] = useState<View>("chat");
    const previews = useRef<Map<string, string>>(new Map());
    const composer = useRef<ComposerActions | null>(null);
    const dismissNotice = useCallback(() => setNoticeDismissed(true), []);
    const open = useChat(chat, (s) => s.open);
    const expanded = useChat(chat, (s) => s.expanded);
    const status = useChat(chat, (s) => s.status);
    const unread = useChat(chat, (s) => s.unread);
    const feedbackAnimation: FeedbackAnimation =
      (typeof feedback === "object" && feedback?.animation) || "pop";
    const feedbackBackground = typeof feedback === "object" && feedback?.background === true;
    const panelBg =
      typeof background === "string" ? { light: background, dark: background } : background;
    const image = panelBg ? isImage(panelBg.light) || isImage(panelBg.dark) : false;
    // Written as style properties, never as a stylesheet: a value cannot start a new rule.
    const mergedStyle: CSSProperties | undefined = panelBg
      ? ({
          ...style,
          "--widgo-panel-bg-light": panelBg.light,
          "--widgo-panel-bg-dark": panelBg.dark,
        } as CSSProperties)
      : style;

    // The opening view is chosen once, like the fullscreen decision: home only while empty.
    const wasOpen = useRef(false);
    useEffect(() => {
      if (open && !wasOpen.current) {
        setView(home && chat.getState().messages.length === 0 ? "home" : "chat");
      }
      wasOpen.current = open;
    }, [open, home, chat]);

    // The composer only exists in the chat view, so focus waits for it to render.
    const showChat = useCallback(() => {
      setView("chat");
      requestAnimationFrame(() => {
        rootRef.current?.querySelector<HTMLElement>("[data-widgo-input]")?.focus();
      });
    }, []);
    const composedRef = useComposedRefs(ref, rootRef);

    // Unmounting ends any in-flight request.
    useEffect(() => () => chat.dispose(), [chat]);

    // Previews belong to messages: revoke one as soon as its message is gone (reset), all on unmount.
    useEffect(() => {
      const sync = () => {
        if (previews.current.size === 0) return;
        const live = new Set<string>();
        for (const m of chat.getState().messages) {
          for (const a of m.attachments ?? []) live.add(a.id);
        }
        for (const [id, url] of previews.current) {
          if (live.has(id)) continue;
          revokeObjectUrl(url);
          previews.current.delete(id);
        }
      };
      const unsubscribe = chat.subscribe(sync);
      return () => {
        unsubscribe();
        for (const url of previews.current.values()) revokeObjectUrl(url);
        previews.current.clear();
      };
    }, [chat]);

    // Spread the label overrides' values so a new `labels` object each render doesn't churn context.
    const merged = { ...defaultLabels, ...labels };
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the label values on purpose
    const mergedLabels = useMemo(() => merged, Object.values(merged));
    // `unread` may place the open label itself with {open}; otherwise it follows it after ", ".
    const count = mergedLabels.unread.replace("{n}", String(unread));
    const value = useMemo<ChatContextValue>(
      () => ({
        chat,
        // The shared launcher reads the same value: the chat store already is a disclosure.
        store: chat,
        label:
          unread > 0
            ? count.includes("{open}")
              ? count.replace("{open}", mergedLabels.open)
              : `${mergedLabels.open}, ${count}`
            : mergedLabels.open,
        // asChild hands rendering to the child, so a custom launcher draws its own badge.
        badge: unread > 0 && (
          <span data-widgo-badge="" aria-hidden="true">
            {unread > 9 ? "9+" : unread}
          </span>
        ),
        ids: { panel: `${base}-panel`, title: `${base}-title` },
        labels: mergedLabels,
        markdown,
        launcherRef,
        fullscreen,
        setFullscreen,
        noticeDismissed,
        dismissNotice,
        previews: previews.current,
        composer,
        timestamps,
        feedback,
        thinking,
        replyAnimation,
        view,
        setView,
        showChat,
        surface,
        mobile,
        avatar,
        avatarPlacement,
        avatarShape,
        feedbackAnimation,
      }),
      [
        chat,
        base,
        mergedLabels,
        unread,
        count,
        markdown,
        fullscreen,
        noticeDismissed,
        dismissNotice,
        timestamps,
        feedback,
        thinking,
        replyAnimation,
        view,
        showChat,
        surface,
        mobile,
        avatar,
        avatarPlacement,
        avatarShape,
        feedbackAnimation,
      ],
    );

    return (
      <ChatContext.Provider value={value}>
        <div
          {...rest}
          ref={composedRef}
          style={mergedStyle}
          data-panel-bg={image ? "image" : undefined}
          data-widgo-root=""
          data-styled={unstyled ? "false" : "true"}
          data-position={position}
          data-state={open ? "open" : "closed"}
          data-status={status}
          data-expanded={expanded ? "" : undefined}
          data-fullscreen={fullscreen ? "" : undefined}
          data-unread={unread > 0 ? unread : undefined}
          data-thinking={thinking}
          data-surface={surface}
          data-mobile={mobile}
          data-feedback-animation={feedbackAnimation}
          data-reply-animation={replyAnimation}
          data-feedback-background={feedbackBackground ? "" : undefined}
        >
          {children}
        </div>
      </ChatContext.Provider>
    );
  });
