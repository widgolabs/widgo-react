import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createChat } from "../../src/core/chat";
import type { Message } from "../../src/core/types";
import { Markdown } from "../../src/markdown";
import { ChatWidget } from "../../src/react/chat-widget";
import type { ReplyAnimation } from "../../src/react/context";
import { controlled } from "../helpers/controlled-adapter";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel);
const qa = (sel: string) => [...document.querySelectorAll(sel)];
const root = () => q("[data-widgo-root]");
const reply = () => q('[data-widgo-message][data-role="assistant"]');

type Extras = {
  replyAnimation?: ReplyAnimation;
  components?: { Markdown?: typeof Markdown };
  initialMessages?: Message[];
};

function widget(props: Extras = {}) {
  const ctl = controlled();
  const chat = createChat({
    adapter: ctl.adapter,
    initialMessages: props.initialMessages,
    schedule: (flush) => flush(),
  });
  const view = render(
    <ChatWidget chat={chat} replyAnimation={props.replyAnimation} components={props.components} />,
  );
  act(() => chat.open());
  return { chat, ...ctl, ...view };
}

/** One animation frame: the reply's entrance arms on it. */
async function frame() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

const msg = (over: Partial<Message>): Message => ({
  id: "a",
  role: "assistant",
  content: "hello",
  status: "done",
  createdAt: 0,
  ...over,
});

/** Counts how often a reply is parsed; the body stands in for the Markdown parser's cost. */
let parses = 0;
function CountingMarkdown({ text }: { text: string }) {
  parses += 1;
  return <span data-widgo-counted="">{text}</span>;
}

describe("reply animation", () => {
  it("defaults to grow and exposes every choice on the root", () => {
    const first = widget();
    expect(root()?.getAttribute("data-reply-animation")).toBe("grow");
    cleanup();
    for (const style of ["fade", "blur", "typewriter", "slide", "none", "grow"] as const) {
      const view = widget({ replyAnimation: style });
      expect(root()?.getAttribute("data-reply-animation")).toBe(style);
      view.unmount();
    }
  });

  it("grows a reply only when its bubble first has content, never the thinking status", async () => {
    const { chat, emit } = widget();
    act(() => chat.send("hi"));
    expect(reply()?.hasAttribute("data-bubble")).toBe(false);
    await act(async () => emit("Hi"));
    expect(reply()?.hasAttribute("data-bubble")).toBe(true);
    await frame();
    expect(reply()?.hasAttribute("data-reply-in")).toBe(true);
  });

  it("skips the entrance for replies that already existed on mount", () => {
    widget({ initialMessages: [msg({ id: "seed" })] });
    expect(reply()?.hasAttribute("data-reply-in")).toBe(true);
  });

  it("wraps plain streamed runs in bounded, offset-keyed chunks", async () => {
    const { chat, emit, end } = widget({ replyAnimation: "fade" });
    act(() => chat.send("hi"));
    await act(async () => emit("A long streamed answer arrives in small pieces."));
    const chunks = qa("[data-widgo-chunk]");
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(6);
    expect(reply()?.textContent).toBe("A long streamed answer arrives in small pieces.");
    const keys = chunks.map((c) => c.textContent);
    expect(keys.join("")).toBe("A long streamed answer arrives in small pieces.");
    await act(async () => end());
    expect(qa("[data-widgo-chunk]")).toHaveLength(0);
    expect(reply()?.textContent).toBe("A long streamed answer arrives in small pieces.");
  });

  it("keeps a Markdown reply in one wrapper and alternates its beat instead of splitting it", async () => {
    vi.useFakeTimers();
    const { chat, emit } = widget({ replyAnimation: "blur", components: { Markdown } });
    act(() => chat.send("hi"));
    await act(async () => emit("**Heads up:** the pharmacy moved."));
    const wrapper = q("[data-widgo-reply-text]");
    expect(wrapper).toBeTruthy();
    expect(wrapper?.getAttribute("data-beat")).toBe("0");
    expect(qa("[data-widgo-chunk]")).toHaveLength(0);
    expect(wrapper?.querySelector("[data-widgo-md]")).toBeTruthy();
    act(() => vi.advanceTimersByTime(400));
    await act(async () => emit(" Ask at the desk."));
    expect(q("[data-widgo-reply-text]")?.getAttribute("data-beat")).toBe("1");
    expect(qa("[data-widgo-reply-text]")).toHaveLength(1);
  });

  it("types at a steady rate, catches up on a backlog, and never runs past the text", async () => {
    vi.useFakeTimers();
    const { chat, emit, end } = widget({ replyAnimation: "typewriter" });
    act(() => chat.send("hi"));
    await act(async () => emit("Hello world"));
    const bubble = reply();
    expect(bubble?.textContent).toBe("");
    act(() => vi.advanceTimersByTime(16 * 5));
    expect(bubble?.textContent).toBe("Hello");
    // A burst arrives: the visible text keeps its place and then catches up.
    await act(async () => emit(" and a much longer tail arrives now"));
    act(() => vi.advanceTimersByTime(16 * 10));
    const mid = bubble?.textContent ?? "";
    expect(mid.length).toBeGreaterThan(10);
    expect(mid.length).toBeLessThanOrEqual("Hello world and a much longer tail arrives now".length);
    await act(async () => end());
    act(() => vi.advanceTimersByTime(16 * 200));
    expect(bubble?.textContent).toBe("Hello world and a much longer tail arrives now");
  });

  it("shows everything at once under reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const fade = widget({ replyAnimation: "fade" });
    act(() => fade.chat.send("hi"));
    await act(async () => fade.emit("No chunks here."));
    expect(qa("[data-widgo-chunk]")).toHaveLength(0);
    expect(reply()?.textContent).toBe("No chunks here.");
    cleanup();

    const typed = widget({ replyAnimation: "typewriter" });
    act(() => typed.chat.send("hi"));
    await act(async () => typed.emit("Instant text."));
    expect(reply()?.textContent).toBe("Instant text.");
  });

  it("renders none instantly and without chunk nodes", async () => {
    const { chat, emit } = widget({ replyAnimation: "none" });
    act(() => chat.send("hi"));
    await act(async () => emit("Everything at once."));
    expect(reply()?.textContent).toBe("Everything at once.");
    expect(qa("[data-widgo-chunk]")).toHaveLength(0);
    expect(q("[data-widgo-reply-text]")).toBeNull();
  });

  it("does not re-parse Markdown on every streamed delta", async () => {
    vi.useFakeTimers();
    parses = 0;
    const { chat, emit, end } = widget({ components: { Markdown: CountingMarkdown } });
    act(() => chat.send("hi"));

    let full = "";
    for (let i = 0; i < 40; i++) {
      const delta = `word${i} `;
      full += delta;
      // Each delta renders on its own, as it does when the store flushes.
      await act(async () => {
        emit(delta);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16);
      });
    }
    // 40 deltas spread over ~640ms: a paced handful, not one parse per delta.
    expect(parses).toBeGreaterThan(0);
    expect(parses).toBeLessThan(12);

    await act(async () => {
      end();
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(q("[data-widgo-counted]")?.textContent).toBe(full);
  });

  it("runs the typewriter's timer only while there is text left to show", async () => {
    vi.useFakeTimers();
    const { chat, emit, end } = widget({
      replyAnimation: "typewriter",
      initialMessages: [msg({ id: "old" }), msg({ id: "older" })],
    });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(vi.getTimerCount()).toBe(0);
    act(() => chat.send("hi"));
    await act(async () => emit("Hello"));
    act(() => vi.advanceTimersByTime(16 * 10));
    // Caught up, then more text: it starts again.
    await act(async () => emit(" again"));
    act(() => vi.advanceTimersByTime(16 * 10));
    expect(qa('[data-role="assistant"]').at(-1)?.textContent).toBe("Hello again");
    await act(async () => end());
    act(() => vi.advanceTimersByTime(1000));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("watches the motion preference only for replies that can animate", () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("matchMedia", (media: string) => ({
      matches: false,
      media,
      addEventListener,
      removeEventListener: () => undefined,
    }));
    widget({ initialMessages: [msg({ id: "a" }), msg({ id: "b" })] });
    expect(addEventListener).not.toHaveBeenCalled();
  });
});
