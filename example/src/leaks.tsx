import { type ChatAdapter, ChatWidget, createChat } from "@widgo/react";
import { WhileAway } from "@widgo/react/away";
import { CartCheck } from "@widgo/react/cart";
import { Changelog } from "@widgo/react/changelog";
import { Checklist } from "@widgo/react/checklist";
import { Conflict } from "@widgo/react/conflict";
import { CookieConsent, createConsent } from "@widgo/react/consent";
import { Feedback } from "@widgo/react/feedback";
import { Impact } from "@widgo/react/impact";
import { Markdown } from "@widgo/react/markdown";
import { createOutbox, Outbox, refused } from "@widgo/react/outbox";
import { Permission } from "@widgo/react/permission";
import { KeepButton, Shelf, type ShelfEntry, ShelfItem } from "@widgo/react/shelf";
import "@widgo/react/styles.css";
import "@widgo/react/motion.css";
import "@widgo/react/feedback.css";
import "@widgo/react/consent.css";
import "@widgo/react/changelog.css";
import "@widgo/react/checklist.css";
import "@widgo/react/permission.css";
import "@widgo/react/away.css";
import "@widgo/react/shelf.css";
import "@widgo/react/conflict.css";
import "@widgo/react/impact.css";
import "@widgo/react/cart.css";
import "@widgo/react/outbox.css";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { EmojiButton } from "../../src/emoji";
import "../../src/tools.css";

// Mounts and unmounts each widget over and over for e2e/leaks.spec.ts, always in the middle of
// something: an open dialog, a reply still arriving, a drag. A new widget adds itself here.

/** Never finishes, and only stops when the widget tells it to. */
const endless: ChatAdapter = {
  async *send(_, { signal }) {
    while (!signal.aborted) {
      yield "Still **going** ";
      await new Promise((r) => setTimeout(r, 4));
    }
  },
};

type Case = {
  element: () => React.ReactElement;
  /** Gets it into the state it is unmounted from. */
  act?: () => void | Promise<void>;
  /** What a host does with what it made itself. */
  end?: () => void;
};

const reply = (replyAnimation?: "typewriter"): Case => {
  let chat: ReturnType<typeof createChat>;
  return {
    element: () => {
      chat = createChat({ adapter: endless });
      chat.open();
      return (
        <ChatWidget
          chat={chat}
          title="Support"
          timestamps
          feedback
          replyAnimation={replyAnimation}
          components={{ Markdown }}
          tools={<EmojiButton />}
        />
      );
    },
    act: () => void chat.send("Hello"),
    end: () => chat.stop(),
  };
};

const laptop: ShelfEntry = { id: "air", title: "Air 13", fields: { price: "€1,199" } };
const shelf = (variant: "tray" | "edge", open: boolean): Case => ({
  element: () => (
    <>
      <ShelfItem item={laptop}>
        <p>Air 13</p>
        <KeepButton item={laptop} />
      </ShelfItem>
      <Shelf variant={variant} defaultOpen={open} fields={[{ key: "price", label: "Price" }]} />
    </>
  ),
  act: () => {
    if (open) return document.querySelector<HTMLElement>("[data-widgo-sh-keep]")?.click();
    const card = document.querySelector("[data-widgo-sh-item] p") as Element;
    const at = (type: string, clientX: number) =>
      card.dispatchEvent(
        new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: "mouse", clientX }),
      );
    at("pointerdown", 20);
    at("pointermove", 90);
  },
});

/** `press` is what it is in the middle of: nothing, a menu, or a save that never ends. */
const conflict = (variant: "sides" | "swap", press?: string): Case => ({
  element: () => (
    <Conflict
      base={{ phone: "1" }}
      mine={{ phone: "2" }}
      theirs={{ phone: "3" }}
      fields={[{ key: "phone", label: "Phone", editable: true }]}
      variant={variant}
      prefer="mine"
      onResolve={() => new Promise<never>(() => {})}
    />
  ),
  act: () => {
    if (press) document.querySelector<HTMLElement>(press)?.click();
  },
});

/** `loads` and `press` are what never ends: finding out what goes with it, or deleting it. */
const impact = (loads: boolean, press?: string): Case => ({
  element: () => (
    <Impact
      target={{ id: "atlas", name: "Atlas" }}
      groups={
        loads
          ? undefined
          : [
              {
                id: "tasks",
                label: "{count} tasks",
                effect: "deleted",
                items: [{ id: "1", label: "Ship" }],
              },
            ]
      }
      load={() => new Promise<never>(() => {})}
      confirm={press ? "button" : "hold"}
      onConfirm={() => new Promise<never>(() => {})}
    />
  ),
  act: () => {
    if (press) document.querySelector<HTMLElement>(press)?.click();
    // Held down when it goes, so its timer and listener are there to be forgotten.
    else {
      document
        .querySelector("[data-widgo-im-confirm]")
        ?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true }));
    }
  },
});

const plates = (price: number) =>
  ["1", "2"].map((id) => ({ id, name: `Plate ${id}`, quantity: 1, price }));
/** What costs less can be confirmed at once; what costs more asks, for things that never arrive. */
const cart = (price: number, ...press: string[]): Case => ({
  element: () => (
    <CartCheck
      before={{ currency: "EUR", lines: plates(900) }}
      now={{ currency: "EUR", lines: plates(price) }}
      replacements={() => new Promise<never>(() => {})}
      getTotal={() => new Promise<never>(() => {})}
      onConfirm={() => new Promise<never>(() => {})}
    />
  ),
  act: () => {
    for (const what of press) document.querySelector<HTMLElement>(what)?.click();
  },
});

let boxes = 0;
/** `send` leaves it in the middle of a request, or with one that needs somebody. */
const outbox = (
  variant: "pill" | "bar" | "inline",
  send: () => unknown,
  props: { defaultOpen?: boolean; press?: string } = {},
): Case => {
  let box: ReturnType<typeof createOutbox>;
  return {
    element: () => {
      // Its own name, or it would wait for the one before to let go of the lock.
      box = createOutbox({ send, storageKey: `leaks-${boxes++}`, warnOnLeave: true });
      box.add({ label: "Note", payload: "Hello" });
      return <Outbox outbox={box} variant={variant} defaultOpen={props.defaultOpen} />;
    },
    act: async () => {
      const { press } = props;
      if (!press) return;
      // The answer that brings the button takes a moment.
      const find = () => document.querySelector<HTMLElement>(press);
      for (let wait = 0; !find() && wait < 30; wait++) await frame();
      (find() as HTMLElement).click();
    },
    // What it listens to and waits for ends with what is in it.
    end: () => box.clear(),
  };
};
const pending = () => new Promise<never>(() => {});

const cases: Record<string, Case> = {
  chat: reply(),
  "chat, typewriter": reply("typewriter"),
  feedback: { element: () => <Feedback defaultOpen onSubmit={() => {}} /> },
  consent: {
    element: () => (
      <CookieConsent consent={createConsent({ categories: [{ id: "ads", label: "Ads" }] })} />
    ),
  },
  changelog: {
    element: () => (
      <Changelog defaultOpen entries={[{ id: "1", date: "2026-12-20", title: "Dark mode" }]} />
    ),
  },
  checklist: {
    element: () => (
      <Checklist
        placement="floating"
        defaultOpen
        steps={[{ id: "1", title: "Add a logo", done: false }]}
      />
    ),
  },
  permission: {
    element: () => <Permission permissions={[{ name: "camera" }]} open onOpenChange={() => {}} />,
  },
  away: {
    element: () => (
      <WhileAway
        lastSeen={Date.now() - 86_400_000}
        items={[
          {
            id: "1",
            date: new Date(Date.now() - 3_600_000),
            title: "Mara replied",
            group: "comments",
          },
        ]}
        groups={{ comments: { label: "Comments", count: { one: "comment", other: "comments" } } }}
      />
    ),
  },
  "shelf, compare view open": shelf("tray", true),
  "shelf, in a drag": shelf("edge", false),
  "conflict, dialog open": conflict("sides"),
  "conflict, menu open": conflict("swap", "[data-widgo-cf-swap]"),
  "conflict, saving": conflict("sides", "[data-widgo-cf-save]"),
  "impact, dialog open": impact(false),
  "impact, loading": impact(true),
  "impact, deleting": impact(false, "[data-widgo-im-confirm]"),
  "cart, dialog open": cart(950),
  "cart, confirming": cart(850, "[data-widgo-ct-confirm]"),
  "cart, waiting for the shop": cart(950, "[aria-expanded]", "li:last-child button:last-child"),
  "outbox, sending": outbox("inline", pending),
  "outbox, list open": outbox("bar", pending, { defaultOpen: true }),
  "outbox, asking": outbox("pill", () => Promise.reject(refused()), {
    defaultOpen: true,
    press: '[data-widgo-ob-action="ask"]',
  }),
};

const frame = () => new Promise((r) => requestAnimationFrame(r));

async function cycle(name: string, times: number): Promise<void> {
  const { element, act, end } = cases[name] as Case;
  for (let i = 0; i < times; i++) {
    localStorage.clear();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    flushSync(() => root.render(element()));
    for (let wait = 0; !host.firstChild && wait < 10; wait++) await frame();
    if (!host.firstChild) throw new Error(`${name} rendered nothing`);
    await act?.();
    await frame();
    await frame();
    root.unmount();
    end?.();
    host.remove();
  }
}

Object.assign(window, { leaks: { names: Object.keys(cases), cycle } });
