import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChat } from "../../src/core/chat";
import type { Message } from "../../src/core/types";
import { ChatWidget } from "../../src/react/chat-widget";
import { controlled } from "../helpers/controlled-adapter";

const q = (sel: string) => document.querySelector(sel);
const qa = (sel: string) => [...document.querySelectorAll(sel)];

const time = (d: Date) => new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(d);
const day = (d: Date) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(d);

const NOW = new Date(2026, 0, 5, 9, 30, 0);
const at = (hours: number, minutes: number, dayOffset = 0) =>
  new Date(2026, 0, 5 + dayOffset, hours, minutes).getTime();

const msg = (over: Partial<Message>): Message => ({
  id: "m",
  role: "assistant",
  content: "x",
  status: "done",
  createdAt: at(9, 0),
  ...over,
});

function widget(
  messages: Message[],
  timestamps: boolean | { format?: (d: Date) => string },
  open = true,
) {
  const chat = createChat({ adapter: controlled().adapter, initialMessages: messages });
  const view = render(<ChatWidget chat={chat} timestamps={timestamps} />);
  if (open) act(() => chat.open());
  return { chat, ...view };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let renders = 0;
const Counted = ({ text }: { text: string }) => {
  renders += 1;
  return <span>{text}</span>;
};

describe("timestamps", () => {
  it("adds nothing when off", () => {
    widget([msg({ id: "a" })], false);
    expect(q("[data-widgo-time]")).toBeNull();
    expect(q("[data-widgo-message-time]")).toBeNull();
  });

  it("separates the first message and gaps over ten minutes", () => {
    widget(
      [
        msg({ id: "a", role: "user", createdAt: at(9, 0) }),
        msg({ id: "b", createdAt: at(9, 0) }),
        msg({ id: "c", createdAt: at(9, 20) }),
        msg({ id: "d", role: "user", createdAt: at(9, 21) }),
      ],
      true,
    );
    const separators = qa("[data-widgo-time]").map((e) => e.textContent);
    expect(separators).toEqual([time(new Date(at(9, 0))), time(new Date(at(9, 20)))]);
    for (const s of qa("[data-widgo-time]")) {
      expect(s.tagName).toBe("TIME");
    }
    expect(qa("[data-widgo-time]")[0]?.getAttribute("datetime")).toBe(
      new Date(at(9, 0)).toISOString(),
    );
    expect(qa("[data-widgo-time]")[1]?.getAttribute("datetime")).toBe(
      new Date(at(9, 20)).toISOString(),
    );
  });

  it("places the separator before the message it introduces, in scroll order", () => {
    widget([msg({ id: "a", createdAt: at(9, 0) }), msg({ id: "b", createdAt: at(9, 20) })], true);
    const content = q("[data-widgo-messages-content]");
    const kids = [...(content?.children ?? [])];
    expect(kids.map((e) => (e.hasAttribute("data-widgo-time") ? "time" : "message"))).toEqual([
      "time",
      "message",
      "time",
      "message",
    ]);
  });

  it("puts a time under the last message of each same-role run", () => {
    widget(
      [
        msg({ id: "a", role: "user", createdAt: at(9, 0) }),
        msg({ id: "b", createdAt: at(9, 0) }),
        msg({ id: "c", createdAt: at(9, 20) }),
        msg({ id: "d", role: "user", createdAt: at(9, 21) }),
      ],
      true,
    );
    const footers = qa("[data-widgo-message-time]");
    expect(
      footers.map((e) => e.closest("[data-widgo-message]")?.getAttribute("data-role")),
    ).toEqual(["user", "assistant", "user"]);
    for (const f of footers) {
      expect(f.tagName).toBe("TIME");
    }
    expect(footers[1]?.textContent).toBe(time(new Date(at(9, 20))));
    expect(qa("[data-widgo-message]")).toHaveLength(4);
  });

  it("shows 'Just now' under a minute, then the time, on one timer while open", () => {
    widget([msg({ id: "a", createdAt: NOW.getTime() - 30_000 })], true);
    const footer = () => q("[data-widgo-message-time]")?.textContent;
    expect(footer()).toBe("Just now");
    act(() => vi.advanceTimersByTime(29_000));
    expect(footer()).toBe("Just now");
    act(() => vi.advanceTimersByTime(31_000));
    expect(footer()).toBe(time(new Date(NOW.getTime() - 30_000)));
  });

  it("does not tick while closed", () => {
    widget([msg({ id: "a", createdAt: NOW.getTime() - 30_000 })], true, false);
    expect(q("[data-widgo-message-time]")?.textContent).toBe("Just now");
    act(() => vi.advanceTimersByTime(120_000));
    expect(q("[data-widgo-message-time]")?.textContent).toBe("Just now");
  });

  it("uses a custom formatter for separators and footers", () => {
    widget(
      [msg({ id: "a", role: "user", createdAt: at(9, 0) }), msg({ id: "b", createdAt: at(9, 20) })],
      { format: (d) => `f${d.getMinutes()}` },
    );
    expect(qa("[data-widgo-time]").map((e) => e.textContent)).toEqual(["f0", "f20"]);
    expect(q("[data-widgo-message-time]")?.textContent).toBe("f0");
  });

  it("adds the date when a message is not from today", () => {
    const yesterday = at(23, 50, -1);
    widget([msg({ id: "a", createdAt: yesterday })], true);
    expect(q("[data-widgo-time]")?.textContent).toBe(day(new Date(yesterday)));
  });

  it("honours a custom justNow label", () => {
    const chat = createChat({
      adapter: controlled().adapter,
      initialMessages: [msg({ createdAt: NOW.getTime() - 1_000 })],
    });
    render(<ChatWidget chat={chat} timestamps labels={{ justNow: "Hace un momento" }} />);
    expect(q("[data-widgo-message-time]")?.textContent).toBe("Hace un momento");
  });

  it("does not render settled messages again while a reply streams", async () => {
    const { adapter, emit } = controlled();
    const history = Array.from({ length: 6 }, (_, i) =>
      msg({ id: `h${i}`, role: i % 2 ? "assistant" : "user", createdAt: at(8, i) }),
    );
    const chat = createChat({ adapter, initialMessages: history, schedule: (f) => f() });
    render(<ChatWidget chat={chat} timestamps components={{ Markdown: Counted }} />);
    act(() => chat.open());
    act(() => chat.send("hi"));
    await act(async () => emit("one "));
    renders = 0;
    for (let i = 0; i < 5; i++) await act(async () => emit("more "));
    expect(renders).toBe(0);
  });

  it("moves from the time to the date when the day changes", () => {
    widget([msg({ id: "a", createdAt: at(9, 0) })], true);
    expect(q("[data-widgo-message-time]")?.textContent).toBe(time(new Date(at(9, 0))));
    vi.setSystemTime(new Date(2026, 0, 6, 0, 1));
    act(() => vi.advanceTimersByTime(60_000));
    expect(q("[data-widgo-message-time]")?.textContent).toBe(day(new Date(at(9, 0))));
  });
});
