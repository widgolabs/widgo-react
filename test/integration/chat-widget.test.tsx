import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createChat } from "../../src/core/chat";
import { ChatWidget } from "../../src/react/chat-widget";
import { Chat } from "../../src/react/namespace";
import { controlled } from "../helpers/controlled-adapter";

afterEach(cleanup);

const M = ({ text }: { text: string }) => <b data-md="">{text}</b>;

const q = (sel: string) => document.querySelector(sel);

describe("ChatWidget", () => {
  it("renders the launcher; opening it shows the title", () => {
    render(<ChatWidget adapter={controlled().adapter} title="Ask City Hospital" />);
    fireEvent.click(screen.getByLabelText("Open chat"));
    expect(screen.getByRole("heading", { name: "Ask City Hospital" })).toBeTruthy();
    expect(q("[data-widgo-panel]")?.getAttribute("aria-labelledby")).toBe(
      q("[data-widgo-title]")?.id,
    );
  });

  it("keeps both launcher icons mounted so CSS can cross-fade them", () => {
    render(<ChatWidget adapter={controlled().adapter} />);
    const icons = [...document.querySelectorAll("[data-widgo-launcher] [data-widgo-icon]")];
    expect(icons.map((i) => i.getAttribute("data-widgo-icon"))).toEqual(["open", "close"]);
    for (const i of icons) expect(i.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws outward arrows to expand and inward arrows to collapse", () => {
    const chat = createChat({ adapter: controlled().adapter });
    render(<ChatWidget chat={chat} />);
    const icon = () => q("[data-widgo-expand] [data-widgo-icon]")?.getAttribute("data-widgo-icon");
    expect(icon()).toBe("expand");
    act(() => chat.expand(true));
    expect(icon()).toBe("collapse");
  });

  it("falls back to an accessible title of Chat", () => {
    render(<ChatWidget adapter={controlled().adapter} />);
    expect(q("[data-widgo-title]")?.textContent).toBe("Chat");
  });

  it("creates its chat once from an adapter", () => {
    const { rerender } = render(<ChatWidget adapter={controlled().adapter} />);
    const root = q("[data-widgo-root]");
    rerender(<ChatWidget adapter={controlled().adapter} />);
    expect(q("[data-widgo-root]")).toBe(root);
  });

  it("forces a theme with data-theme on the root, and follows the OS without one", () => {
    const { rerender } = render(<ChatWidget adapter={controlled().adapter} theme="dark" />);
    expect(q("[data-widgo-root]")?.getAttribute("data-theme")).toBe("dark");
    rerender(<ChatWidget adapter={controlled().adapter} theme="light" />);
    expect(q("[data-widgo-root]")?.getAttribute("data-theme")).toBe("light");
    rerender(<ChatWidget adapter={controlled().adapter} />);
    expect(q("[data-widgo-root]")?.hasAttribute("data-theme")).toBe(false);
  });

  it("puts className on the root", () => {
    render(<ChatWidget adapter={controlled().adapter} className="mine" />);
    expect(q("[data-widgo-root]")?.classList.contains("mine")).toBe(true);
  });

  it("renders top, bottom and empty in position", () => {
    render(
      <ChatWidget
        adapter={controlled().adapter}
        top={<p>T</p>}
        bottom={<p>B</p>}
        empty={<p>E</p>}
      />,
    );
    const precedes = (a: Element | null, b: Element | null) =>
      Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const top = q('[data-widgo-slot="top"]');
    const bottom = q('[data-widgo-slot="bottom"]');
    expect(top?.textContent).toBe("T");
    expect(precedes(q("[data-widgo-header]"), top)).toBe(true);
    expect(precedes(top, q("[data-widgo-messages]"))).toBe(true);
    expect(precedes(q("[data-widgo-messages]"), bottom)).toBe(true);
    expect(precedes(bottom, q("[data-widgo-composer]"))).toBe(true);
    expect(q("[data-widgo-messages]")?.textContent).toBe("E");
  });

  it("renders no slot wrappers when slots are absent", () => {
    render(<ChatWidget adapter={controlled().adapter} />);
    expect(q("[data-widgo-slot]")).toBeNull();
    expect(q("[data-widgo-avatar]")).toBeNull();
    expect(q("[data-widgo-suggestions]")).toBeNull();
  });

  it("shows suggestions only while empty and sends on click", () => {
    const ctl = controlled();
    const chat = createChat({ adapter: ctl.adapter, schedule: (f: () => void) => f() });
    const send = vi.spyOn(chat, "send");
    render(<ChatWidget chat={chat} suggestions={["A", "B"]} />);
    expect(q("[data-widgo-suggestions]")?.getAttribute("role")).toBe("group");
    expect(document.querySelectorAll("button[data-widgo-suggestion]")).toHaveLength(2);
    fireEvent.click(screen.getByText("A"));
    expect(send).toHaveBeenCalledWith("A");
    expect(q("[data-widgo-suggestions]")).toBeNull();
  });

  it("passes the live status to a function avatar", () => {
    const ctl = controlled();
    const chat = createChat({ adapter: ctl.adapter, schedule: (f: () => void) => f() });
    render(<ChatWidget chat={chat} avatar={({ status }) => <i data-s={status} />} />);
    expect(q("[data-widgo-avatar] i")?.getAttribute("data-s")).toBe("idle");
    act(() => chat.send("hi"));
    expect(q("[data-widgo-avatar] i")?.getAttribute("data-s")).toBe("submitted");
  });

  it("renders a static avatar before the title", () => {
    render(<ChatWidget adapter={controlled().adapter} avatar={<b>AV</b>} />);
    const av = q("[data-widgo-avatar]");
    expect(av?.textContent).toBe("AV");
    expect(av?.compareDocumentPosition(q("[data-widgo-title]") as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("uses components.Markdown for assistant messages only, Text otherwise", () => {
    const chat = createChat({
      adapter: controlled().adapter,
      initialMessages: [
        { id: "u", role: "user", content: "mine", status: "done", createdAt: 0 },
        { id: "a", role: "assistant", content: "hers", status: "done", createdAt: 0 },
      ],
    });
    render(<ChatWidget chat={chat} components={{ Markdown: M }} />);
    const md = document.querySelectorAll("[data-md]");
    expect(md).toHaveLength(1);
    expect(md[0]?.textContent).toBe("hers");
    expect(screen.getByText("mine").hasAttribute("data-md")).toBe(false);
  });

  it("overrides labels", () => {
    render(<ChatWidget adapter={controlled().adapter} labels={{ send: "Bhejnus" }} />);
    expect(screen.getByLabelText("Bhejnus")).toBeTruthy();
  });

  it("unstyled sets data-styled=false", () => {
    render(<ChatWidget adapter={controlled().adapter} unstyled />);
    expect(q("[data-widgo-root]")?.getAttribute("data-styled")).toBe("false");
  });

  it("puts surface and mobile on the root, defaulting to solid and sheet", () => {
    const { rerender } = render(<ChatWidget adapter={controlled().adapter} />);
    expect(q("[data-widgo-root]")?.getAttribute("data-surface")).toBe("solid");
    expect(q("[data-widgo-root]")?.getAttribute("data-mobile")).toBe("sheet");
    rerender(<ChatWidget adapter={controlled().adapter} surface="glow" mobile="fullscreen" />);
    expect(q("[data-widgo-root]")?.getAttribute("data-surface")).toBe("glow");
    expect(q("[data-widgo-root]")?.getAttribute("data-mobile")).toBe("fullscreen");
  });
});

describe("public API", () => {
  it("exposes the Chat namespace", () => {
    expect(Object.keys(Chat).sort()).toEqual(
      [
        "Action",
        "Actions",
        "Back",
        "Close",
        "Composer",
        "Conversations",
        "Expand",
        "Header",
        "Home",
        "Launcher",
        "Menu",
        "MenuItem",
        "MenuTrigger",
        "Message",
        "MessageAvatar",
        "Messages",
        "Notice",
        "NoticeDismiss",
        "Panel",
        "Popups",
        "Root",
        "Suggestions",
        "Title",
        "TitleBadge",
      ].sort(),
    );
  });
});

describe("domain-feature guard", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : [p];
    });

  it("src/ contains no domain-specific copy or controls", () => {
    const re = /\b(privacy|emergency|mascot|medical|hospital|appointment)\b/i;
    // The name of a page in the visitor's system settings, which the permission guides lead to.
    const settingsPage = /Privacy & Security/gi;
    const hits = files("src").filter((f) => {
      const source = readFileSync(f, "utf8");
      return re.test(f.endsWith("guides.ts") ? source.replace(settingsPage, "") : source);
    });
    expect(hits).toEqual([]);
  });
});
