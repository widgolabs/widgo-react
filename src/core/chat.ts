import { choicesOf, textsOf } from "./chunk";
import { disclosure } from "./disclosure";
import { createId } from "./id";
import { runStream } from "./run";
import type {
  Attachment,
  AttachmentStatus,
  Chat,
  ChatChunk,
  ChatOption,
  ChatState,
  CreateChatOptions,
  Message,
  Status,
} from "./types";

type Run = {
  controller: AbortController;
  assistantId: string;
  /** The user message whose files this request is uploading, when it had any. */
  userId?: string;
  /** Text deltas waiting for the next flush. */
  buffer: string;
  scheduled: boolean;
};

const defaultSchedule = (flush: () => void): void => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => flush());
  else setTimeout(flush, 0);
};

/** File data is only copied, never opened: a `File` preview URL is the React layer's job. */
const isAttachment = (item: File | Attachment): item is Attachment =>
  typeof (item as Attachment).id === "string";

const attachmentsOf = (items?: (File | Attachment)[]): Attachment[] | undefined =>
  items?.length
    ? items.map((item) =>
        isAttachment(item)
          ? { ...item, status: item.status ?? "done" }
          : {
              id: createId(),
              name: item.name,
              type: item.type,
              size: item.size,
              status: "uploading",
            },
      )
    : undefined;

/** Only raw files are uploads; a ready-made attachment never reaches the adapter as one. */
const filesOf = (items?: (File | Attachment)[]): File[] | undefined => {
  const files = items?.filter((item): item is File => !isAttachment(item));
  return files?.length ? files : undefined;
};

/** Strings become labelled choices, so the store has one shape to render. Bad items are dropped. */
const optionsOf = (items: unknown): ChatOption[] =>
  choicesOf(items).map((item) => (typeof item === "string" ? { label: item } : item));

/** Marks the files still in flight; files already settled keep their status. */
const settle = (attachments: Attachment[], status: AttachmentStatus): Attachment[] =>
  attachments.map((a) => (a.status === "uploading" ? { ...a, status } : a));

export function createChat(options: CreateChatOptions): Chat {
  const schedule = options.schedule ?? defaultSchedule;
  let state: ChatState = {
    open: false,
    expanded: false,
    status: "idle",
    messages: options.initialMessages ? [...options.initialMessages] : [],
    unread: 0,
  };
  const listeners = new Set<() => void>();
  // The only run whose output may touch state. Stop, reset, dispose and a finished
  // run clear it, which silences anything that is still in flight.
  let current: Run | null = null;

  // State is replaced, never mutated, so useSyncExternalStore sees a new reference per change.
  const set = (patch: Partial<ChatState>): void => {
    const changed = (Object.keys(patch) as (keyof ChatState)[]).some((k) => patch[k] !== state[k]);
    if (!changed) return;
    state = { ...state, ...patch };
    for (const l of [...listeners]) l();
  };

  // An assistant message reaching "done" while closed is unread; folded into the same commit.
  // One with no visible text has nothing to read, so it neither counts nor pops up.
  const unread = (content: string): Partial<ChatState> =>
    state.open || content.trim() === "" ? {} : { unread: state.unread + 1 };

  const patchMessage = (
    id: string,
    patch: (m: Message) => Partial<Message>,
    chat?: Partial<ChatState>,
  ): void => {
    set({
      ...chat,
      messages: state.messages.map((m) => (m.id === id ? { ...m, ...patch(m) } : m)),
    });
  };

  // `current` is cleared before aborting: abort listeners run synchronously and must see the run over.
  const abortCurrent = (): void => {
    const run = current;
    current = null;
    run?.controller.abort();
  };

  // Commits buffered text as one state change.
  const flush = (run: Run): void => {
    if (run !== current || run.buffer === "") return;
    const text = run.buffer;
    run.buffer = "";
    patchMessage(
      run.assistantId,
      (m) => ({ content: m.content + text, status: "streaming", label: undefined }),
      { status: "streaming" },
    );
  };

  // Ends a run with a single commit that also carries any buffered text, so subscribers never
  // see a spurious "streaming" state first. Clearing `current` first silences everything later.
  const finish = (run: Run, patch: Partial<Message>, status: Status, abort: boolean): void => {
    if (run !== current) return;
    const text = run.buffer;
    run.buffer = "";
    current = null;
    if (abort) run.controller.abort();
    const content = (state.messages.find((m) => m.id === run.assistantId)?.content ?? "") + text;
    // A failed request never accepted the files; a finished or stopped one uploaded them.
    const uploads: AttachmentStatus = patch.status === "error" ? "error" : "done";
    set({
      messages: state.messages.map((m) => {
        if (m.id === run.assistantId) return { ...m, ...patch, content, label: undefined };
        if (m.id === run.userId && m.attachments?.some((a) => a.status === "uploading")) {
          return { ...m, attachments: settle(m.attachments, uploads) };
        }
        return m;
      }),
      status,
      ...(patch.status === "done" ? unread(content) : {}),
    });
  };

  // The first accepted chunk means the backend took the files; a later failure is the reply's.
  const uploaded = (run: Run): void => {
    if (!run.userId) return;
    const user = state.messages.find((m) => m.id === run.userId);
    if (!user?.attachments?.some((a) => a.status === "uploading")) return;
    set({
      messages: state.messages.map((m) =>
        m.id === run.userId && m.attachments
          ? { ...m, attachments: settle(m.attachments, "done") }
          : m,
      ),
    });
  };

  const onChunk = (run: Run, chunk: ChatChunk): void => {
    if (run !== current) return;
    if (chunk.type === "text") {
      if (chunk.delta === "") return;
      uploaded(run);
      if (run !== current) return;
      run.buffer += chunk.delta;
      if (!run.scheduled) {
        run.scheduled = true;
        schedule(() => {
          run.scheduled = false;
          flush(run);
        });
      }
      return;
    }
    if (chunk.type === "error") {
      finish(run, { status: "error", error: chunk.message }, "error", true);
      return;
    }
    uploaded(run);
    if (run !== current) return;
    flush(run);
    // A subscriber may have stopped, reset or disposed during that notification.
    if (run !== current) return;
    if (chunk.type === "status") {
      patchMessage(run.assistantId, () => ({ status: "thinking", label: chunk.label }), {
        status: "thinking",
      });
    } else if (chunk.type === "options") {
      patchMessage(run.assistantId, () => ({ options: optionsOf(chunk.items) }));
    } else if (chunk.type === "suggestions") {
      patchMessage(run.assistantId, () => ({ suggestions: textsOf(chunk.items) }));
    } else {
      patchMessage(run.assistantId, (m) => ({ data: { ...m.data, [chunk.key]: chunk.value } }));
    }
  };

  const start = (history: Message[], files?: File[]): void => {
    const assistant: Message = {
      id: createId(),
      role: "assistant",
      content: "",
      status: "pending",
      createdAt: Date.now(),
    };
    const run: Run = {
      controller: new AbortController(),
      assistantId: assistant.id,
      userId: history.at(-1)?.role === "user" ? history.at(-1)?.id : undefined,
      buffer: "",
      scheduled: false,
    };
    current = run;
    set({ status: "submitted", messages: [...history, assistant] });
    // A subscriber may have disposed or reset during that notification.
    if (run !== current) return;

    const req = {
      // An attachment-only message has no text, but is still part of the conversation.
      messages: history
        .filter((m) => m.content !== "" || m.attachments?.length)
        .map(({ role, content, attachments }) => ({
          role,
          content,
          ...(attachments?.length ? { attachments } : {}),
        })),
      ...(files?.length ? { files } : {}),
      metadata: options.metadata,
    };
    runStream(options.adapter, req, run.controller.signal, (c) => onChunk(run, c)).then(
      () => finish(run, { status: "done" }, "idle", false),
      (e: unknown) =>
        finish(
          run,
          { status: "error", error: e instanceof Error ? e.message : String(e) },
          "error",
          true,
        ),
    );
  };

  const canStart = (): boolean => state.status === "idle" || state.status === "error";

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    ...disclosure(() => state, set, { unread: 0 }, { expanded: false }),
    expand: (on) => set({ expanded: on ?? !state.expanded }),
    push(m) {
      const { options, suggestions, ...rest } = m;
      set({
        ...(m.role === "assistant" ? unread(m.content) : {}),
        messages: [
          ...state.messages,
          {
            ...rest,
            ...(options ? { options: optionsOf(options) } : {}),
            ...(suggestions ? { suggestions: textsOf(suggestions) } : {}),
            id: createId(),
            status: "done",
            createdAt: Date.now(),
          },
        ],
      });
    },
    rate(id, value) {
      const message = state.messages.find((m) => m.id === id);
      if (!message || (message.feedback ?? null) === value) return;
      patchMessage(id, () => ({ feedback: value ?? undefined }));
    },
    reset() {
      abortCurrent();
      set({ messages: [], status: "idle", unread: 0 });
    },
    load(messages) {
      abortCurrent();
      set({ messages: [...messages], status: "idle", unread: 0 });
    },
    send(text, files) {
      if ((text.trim() === "" && !files?.length) || !canStart()) return;
      const attachments = attachmentsOf(files);
      const user: Message = {
        id: createId(),
        role: "user",
        content: text,
        status: "done",
        createdAt: Date.now(),
        ...(attachments ? { attachments } : {}),
      };
      start([...state.messages, user], filesOf(files));
    },
    stop() {
      if (current) finish(current, { status: "aborted" }, "idle", true);
    },
    retry() {
      if (!canStart()) return;
      const last = state.messages.at(-1);
      if (last?.role !== "assistant") return;
      const history = state.messages.slice(0, -1);
      if (history.at(-1)?.role !== "user") return;
      start(history);
    },
    dispose: abortCurrent,
  };
}
