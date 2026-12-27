import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Permission,
  type PermissionProps,
  type UsePermissionOptions,
  usePermission,
} from "../../src/permission";
import {
  denied,
  type FakePermissions,
  fakePermissions,
  fakeStream,
  unfakePermissions,
} from "../helpers/fake-permissions";

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0";
const SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

const proto = HTMLDialogElement.prototype;
const original = { showModal: proto.showModal, close: proto.close };
const originalMatchMedia = window.matchMedia;
let browser: FakePermissions;
let roomy: boolean;

const pretend = (ua: string) =>
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });

beforeEach(() => {
  browser = fakePermissions();
  localStorage.clear();
  roomy = true;
  pretend(CHROME);
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.matchMedia = ((query: string) => ({
    matches: roomy && query.startsWith("(min-width"),
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  unfakePermissions();
  Reflect.deleteProperty(navigator, "userAgent");
  Object.assign(proto, original);
  window.matchMedia = originalMatchMedia;
});

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)));
const root = () => document.querySelector("[data-widgo-pm]") as HTMLElement;
const panel = () => document.querySelector<HTMLElement>("[data-widgo-pm-panel]");
const view = () => (panel()?.dataset.state === "open" ? panel()?.dataset.view : undefined);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = async (name: string | RegExp) => {
  fireEvent.click(button(name));
  await settle();
};
const live = () => document.querySelector("[data-widgo-pm] > [role=status]")?.textContent;

const both: PermissionProps["permissions"] = [
  { name: "camera", reason: "So your team can see you." },
  { name: "microphone", reason: "So your team can hear you." },
];
async function mount(props: Partial<PermissionProps> = {}) {
  const result = render(<Permission permissions={both} defaultOpen {...props} />);
  await settle();
  return result;
}
/** Refuses the way a site setting does. */
const block = (...kinds: ("camera" | "microphone")[]) => {
  for (const k of kinds) browser.set(k, "denied", true);
  browser.getUserMedia.mockRejectedValue(denied());
};
/** Leaves the browser's prompt open; the returned functions answer it. */
function prompt() {
  let answer = { allow: (_: MediaStream) => {}, refuse: (_: unknown) => {} };
  browser.getUserMedia.mockImplementationOnce(
    () =>
      new Promise((allow, refuse) => {
        answer = { allow, refuse };
      }),
  );
  return {
    allow: (stream: MediaStream) => act(async () => answer.allow(stream)),
    refuse: (error: unknown) => act(async () => answer.refuse(error)),
  };
}

function Host(props: Partial<PermissionProps>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Join
      </button>
      <Permission permissions={both} open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}

function Custom(options: Pick<UsePermissionOptions, "onGrant" | "onStatusChange">) {
  const { status, permissions, request } = usePermission({ permissions: ["camera"], ...options });
  return (
    <button type="button" onClick={request}>
      {status} {permissions.camera}
    </button>
  );
}

describe("the ask", () => {
  it("shows a row with the reason for each permission, and prompts nothing", async () => {
    await mount();
    expect(root().dataset).toMatchObject({
      placement: "dialog",
      ask: "reasons",
      surface: "solid",
      styled: "true",
      status: "ready",
      state: "open",
    });
    const dialog = screen.getByRole("dialog", { name: "Turn on camera and microphone" });
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "CameraSo your team can see you.",
      "MicrophoneSo your team can hear you.",
    ]);
    expect(button("Allow camera and microphone")).toBeTruthy();
    expect(document.activeElement).toBe(dialog);
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("pictures two cards, with a tick beside a single permission", async () => {
    for (const permissions of [both.slice(0, 1), both, [...both, { name: "location" as const }]]) {
      await mount({ permissions, ask: "picture" });
      expect(document.querySelectorAll("[data-widgo-pm-picture] span")).toHaveLength(2);
      cleanup();
    }
  });

  it("shows a picture or plain words instead", async () => {
    const { rerender } = await mount({ ask: "picture" });
    expect(document.querySelector("[data-widgo-pm-picture]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.getByText("So your team can see you. So your team can hear you.")).toBeTruthy();
    rerender(<Permission permissions={both} defaultOpen ask="plain" description="For calls." />);
    expect(document.querySelector("[data-widgo-pm-picture]")).toBeNull();
    expect(screen.getByText("For calls.")).toBeTruthy();
    expect(button("Allow")).toBeTruthy();
  });

  it("takes the host's title and words", async () => {
    await mount({
      title: "Join with video",
      labels: { camera: "Kamera", microphone: "Mikrofon", and: "und", allowAll: "{permission} an" },
    });
    expect(screen.getByRole("dialog", { name: "Join with video" })).toBeTruthy();
    expect(button("Kamera und Mikrofon an")).toBeTruthy();
  });

  it("closes and calls back on Not now, ×, Esc, cancel and the backdrop", async () => {
    const ways: (() => void)[] = [
      () => fireEvent.click(button("Not now")),
      () => fireEvent.click(button("Close")),
      () => fireEvent.keyDown(panel() as HTMLElement, { key: "Escape" }),
      () => fireEvent(panel() as HTMLElement, new Event("cancel", { cancelable: true })),
      () => fireEvent.click(panel() as HTMLElement, { clientX: -5, clientY: -5 }),
    ];
    for (const leave of ways) {
      const onDismiss = vi.fn();
      const onOpenChange = vi.fn();
      await mount({ onDismiss, onOpenChange });
      leave();
      await settle();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(panel()).toBeNull();
      cleanup();
    }
  });

  it("stays open on a click inside", async () => {
    await mount();
    (panel() as HTMLElement).getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    fireEvent.click(panel() as HTMLElement, { clientX: 5, clientY: 5 });
    expect(view()).toBe("ask");
  });

  it("offers the prompt again after it was closed without a choice", async () => {
    await mount();
    browser.getUserMedia.mockRejectedValueOnce(denied("Permission dismissed"));
    await press(/^Allow/);
    expect(root().dataset.status).toBe("dismissed");
    expect(view()).toBe("ask");
    expect(screen.getByText(/closed without an answer/)).toBeTruthy();
    await press("Ask again");
    expect(browser.getUserMedia).toHaveBeenCalledTimes(2);
    expect(panel()).toBeNull();
  });
});

describe("while the browser asks", () => {
  it("shows a drawing that assistive tech and the pointer ignore", async () => {
    await mount();
    prompt();
    await press(/^Allow/);
    expect(view()).toBe("drawing");
    const sketch = document.querySelector("[data-widgo-pm-sketch]") as HTMLElement;
    expect(sketch.getAttribute("aria-hidden")).toBe("true");
    expect(sketch.querySelector("button,a,[tabindex]")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Choose Allow" })).toBe(document.activeElement);
  });

  it("points at the prompt where its place is known", async () => {
    await mount({ hint: "arrow" });
    prompt();
    await press(/^Allow/);
    expect(view()).toBe("arrow");
    expect(document.querySelector("[data-widgo-pm-arrow]")).toBeTruthy();
    expect(document.querySelector("[data-widgo-pm-sketch]")).toBeNull();
  });

  it("falls back to the drawing in Safari and on small screens", async () => {
    pretend(SAFARI);
    await mount({ hint: "arrow" });
    prompt();
    await press(/^Allow/);
    expect(view()).toBe("drawing");
    cleanup();

    pretend(CHROME);
    roomy = false;
    await mount({ hint: "arrow" });
    prompt();
    await press(/^Allow/);
    expect(view()).toBe("drawing");
  });

  it("only waits when the host wants no hint", async () => {
    await mount({ hint: "none" });
    prompt();
    await press(/^Allow/);
    expect(view()).toBe("ask");
    const waiting = button("Waiting for your browser…");
    expect(waiting.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(waiting);
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("hands the stream over, closes and says so", async () => {
    const { stream, tracks } = fakeStream("video", "audio");
    const onOpenChange = vi.fn();
    let taken: MediaStream | undefined;
    await mount({
      onOpenChange,
      onGrant: (g) => {
        taken = g.takeStream();
      },
    });
    const asked = prompt();
    await press(/^Allow/);
    await asked.allow(stream);
    await settle();
    expect(taken).toBe(stream);
    expect(tracks[0]?.stop).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(panel()).toBeNull();
    expect(live()).toBe("Camera and microphone allowed");
  });

  it("stops a stream that arrives after unmount", async () => {
    const { stream, tracks } = fakeStream("video");
    const onGrant = vi.fn();
    const { unmount } = await mount({ onGrant });
    const asked = prompt();
    await press(/^Allow/);
    unmount();
    await asked.allow(stream);
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(onGrant).not.toHaveBeenCalled();
    expect(browser.listeners()).toBe(0);
  });
});

describe("the guide", () => {
  const steps = () =>
    [...document.querySelectorAll("[data-widgo-pm-steps] li")].map((li) => li.textContent);

  it("shows this browser's steps beside a drawing, and which permission is blocked", async () => {
    browser.set("microphone", "granted");
    block("camera");
    await mount();
    expect(view()).toBe("guide");
    expect(screen.getByRole("dialog", { name: "Unblock camera" })).toBeTruthy();
    expect(steps()[0]).toContain("View site information");
    expect(steps()[1]).toContain("Turn on Camera.");
    expect(document.querySelector("[data-widgo-pm-zoom]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    const list = document.querySelector("[data-widgo-pm-list]") as HTMLElement;
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((r) => r.textContent),
    ).toEqual(["CameraBlocked", "MicrophoneAllowed"]);
  });

  it("carries on by itself once access is back", async () => {
    block("camera", "microphone");
    const onGrant = vi.fn();
    await mount({ onGrant });
    browser.getUserMedia.mockResolvedValue(fakeStream("video").stream);
    act(() => browser.set("camera", "granted"));
    await settle();
    expect(view()).toBe("guide");
    act(() => browser.set("microphone", "granted"));
    await settle();
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
  });

  it("doesn't turn a camera on for somebody who closed the guide", async () => {
    block("camera", "microphone");
    await mount();
    await press("Not now");
    browser.getUserMedia.mockClear();
    browser.set("camera", "granted");
    browser.set("microphone", "granted");
    await settle();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("says calmly that it is still blocked, without a reload where none is needed", async () => {
    block("camera", "microphone");
    await mount();
    const note = within(panel() as HTMLElement).getByRole("status");
    expect(note.textContent).toBe("");
    button("I've turned it on").focus();
    await press("I've turned it on");
    expect(view()).toBe("guide");
    expect(note.textContent).toContain("still blocked");
    expect(note.textContent).not.toMatch(/reload/i);
    expect(document.activeElement).toBe(button("I've turned it on"));
  });

  it("mentions reloading in the browser that needs it", async () => {
    pretend(FIREFOX);
    block("camera", "microphone");
    await mount();
    await press("I've turned it on");
    expect(within(panel() as HTMLElement).getByRole("status").textContent).toMatch(/reload/i);
  });

  it("shows the system's steps for a system block", async () => {
    browser.set("camera", "granted");
    browser.getUserMedia.mockRejectedValue(denied("Permission denied by system"));
    await mount({ permissions: [{ name: "camera" }] });
    // Mounted open with access already granted: nothing shows until it is opened again.
    expect(panel()).toBeNull();
    cleanup();

    browser.set("camera", "prompt");
    await mount({ permissions: [{ name: "camera" }] });
    await press(/^Allow/);
    expect(screen.getByRole("dialog", { name: "Turn on camera for Chrome" })).toBeTruthy();
    expect(steps()[1]).toBe("Select Privacy & security, then Camera.");
  });

  it("takes the host's own guide", async () => {
    block("camera", "microphone");
    await mount({
      guides: { chrome: { steps: ["{permission} in {browser}"], drawing: "lock" } },
      labels: { and: "und", camera: "kamera", microphone: "mikrofon" },
    });
    expect(steps()).toEqual(["Kamera und Mikrofon in Chrome"]);
  });
});

describe("what the visitor can't fix here", () => {
  it.each([
    ["NotFoundError", "missing", "Can't find camera and microphone", "Try again"],
    ["NotReadableError", "busy", "Can't start camera and microphone", "Try again"],
    ["TypeError", "failed", "Couldn't get camera and microphone", "Try again"],
  ])("says what is wrong after %s, with no unblock steps", async (name, status, title, action) => {
    await mount();
    browser.enumerateDevices.mockResolvedValue([]);
    browser.getUserMedia.mockRejectedValueOnce(new DOMException("", name));
    await press(/^Allow/);
    expect(root().dataset.status).toBe(status);
    expect(view()).toBe("problem");
    expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
    expect(document.querySelector("[data-widgo-pm-steps]")).toBeNull();
    await press(action);
    expect(panel()).toBeNull();
  });

  it("offers no retry where none can work", async () => {
    vi.stubGlobal("isSecureContext", false);
    const onDismiss = vi.fn();
    await mount({ onDismiss });
    expect(root().dataset.status).toBe("insecure");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await press("Got it");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("opening and closing", () => {
  it("follows the host and gives focus back", async () => {
    render(<Host />);
    await settle();
    expect(panel()).toBeNull();
    button("Join").focus();
    await press("Join");
    expect(view()).toBe("ask");
    await press("Not now");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button("Join"));
  });

  it("goes straight to the callback when opened with access already granted", async () => {
    browser.set("camera", "granted");
    browser.set("microphone", "granted");
    const onGrant = vi.fn();
    render(<Host onGrant={onGrant} />);
    await settle();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    await press("Join");
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
    // Closed again, so the next press works too.
    await press("Join");
    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("shows what went wrong when a site that is allowed is refused all the same", async () => {
    browser.set("camera", "granted");
    browser.set("microphone", "granted");
    render(<Host />);
    await settle();
    const asked = prompt();
    await press("Join");
    // Nothing prompts, so nothing shows while the camera starts.
    expect(panel()).toBeNull();
    await asked.refuse(denied("Permission denied by system"));
    await settle();
    expect(view()).toBe("guide");
    expect(
      screen.getByRole("dialog", { name: "Turn on camera and microphone for Chrome" }),
    ).toBeTruthy();
  });

  it("starts nothing when mounted open with access already granted", async () => {
    browser.set("camera", "granted");
    browser.set("microphone", "granted");
    const onOpenChange = vi.fn();
    await mount({ onOpenChange });
    expect(panel()).toBeNull();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("remembers Not now only with a storage key", async () => {
    await mount();
    await press("Not now");
    expect(localStorage.length).toBe(0);
    cleanup();

    await mount({ storageKey: "calls" });
    await press("Not now");
    cleanup();
    await mount({ storageKey: "calls" });
    expect(panel()).toBeNull();
    cleanup();
    await mount({ storageKey: "calls", open: true });
    expect(view()).toBe("ask");
  });

  it("works on when storage is blocked", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await mount({ storageKey: "calls" });
    await press("Not now");
    expect(panel()).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });

  it("asks once in strict mode", async () => {
    const onGrant = vi.fn();
    render(
      <StrictMode>
        <Permission permissions={both} defaultOpen onGrant={onGrant} />
      </StrictMode>,
    );
    await settle();
    await press(/^Allow/);
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
  });
});

describe.each(["strip", "block"] as const)("in the page, as a %s", (placement) => {
  const inline = () => document.querySelector("[data-widgo-pm-inline]");

  it("sits in the page and runs the same flow", async () => {
    const onGrant = vi.fn();
    await mount({ placement, onGrant });
    expect(screen.getByRole("region", { name: "Turn on camera and microphone" })).toBe(inline());
    expect(panel()).toBeNull();
    const asked = prompt();
    await press("Allow");
    expect(view()).toBe("drawing");
    await asked.allow(fakeStream("video").stream);
    await settle();
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(inline()).toBeNull();
    expect(panel()).toBeNull();
  });

  it("renders nothing when access is already granted", async () => {
    browser.set("camera", "granted");
    browser.set("microphone", "granted");
    await mount({ placement });
    expect(inline()).toBeNull();
    expect(root().textContent).toBe("");
  });

  it("opens the guide when blocked, without asking again, and only when pressed", async () => {
    block("camera", "microphone");
    const onDismiss = vi.fn();
    await mount({ placement, onDismiss });
    expect(panel()).toBeNull();
    button("Show me how").focus();
    await press("Show me how");
    expect(view()).toBe("guide");
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    await press("Close");
    expect(onDismiss).not.toHaveBeenCalled();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button("Show me how"));
    await press("Show me how");
    fireEvent.click(within(panel() as HTMLElement).getByRole("button", { name: "Not now" }));
    await settle();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(inline()).toBeNull();
  });

  it("goes from the prompt straight to the guide", async () => {
    await mount({ placement });
    const asked = prompt();
    await press("Allow");
    browser.set("camera", "denied", true);
    await asked.refuse(denied());
    await settle();
    expect(view()).toBe("guide");
  });

  it("says a problem in place, and announces it", async () => {
    await mount({ placement, permissions: [{ name: "camera" }] });
    browser.getUserMedia.mockRejectedValueOnce(new DOMException("", "NotReadableError"));
    await press("Allow");
    expect(panel()).toBeNull();
    expect(screen.getByRole("region", { name: "Can't start camera" })).toBe(inline());
    expect(live()).toBe("Can't start camera");
    await press("Try again");
    expect(inline()).toBeNull();
  });

  it("doesn't open the guide by itself when a block arrives later", async () => {
    await mount({ placement, permissions: [{ name: "camera" }] });
    browser.getUserMedia.mockRejectedValueOnce(new DOMException("", "NotReadableError"));
    await press("Allow");
    act(() => browser.set("camera", "denied"));
    await settle();
    expect(root().dataset.status).toBe("blocked");
    expect(panel()).toBeNull();
  });

  it("goes away on Not now, and stays away with a storage key", async () => {
    await mount({ placement, storageKey: "calls" });
    await press("Not now");
    expect(inline()).toBeNull();
    cleanup();
    await mount({ placement, storageKey: "calls" });
    expect(inline()).toBeNull();
  });

  it("waits in place without a hint, even after an earlier guide", async () => {
    block("camera", "microphone");
    await mount({ placement, hint: "none" });
    await press("Show me how");
    act(() => {
      browser.set("camera", "prompt");
      browser.set("microphone", "prompt");
    });
    await settle();
    expect(panel()).toBeNull();
    prompt();
    await press("Allow");
    expect(panel()).toBeNull();
    expect(button("Waiting for your browser…")).toBeTruthy();
  });
});

describe("usePermission", () => {
  it("gives the same behaviour without the UI", async () => {
    const onGrant = vi.fn();
    const onStatusChange = vi.fn();
    render(<Custom onGrant={onGrant} onStatusChange={onStatusChange} />);
    expect(button("checking checking")).toBeTruthy();
    await settle();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    await press("ready ready");
    expect(button("granted granted")).toBeTruthy();
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(onStatusChange.mock.calls.map(([s]) => s.status)).toEqual([
      "ready",
      "asking",
      "granted",
    ]);
  });
});

describe("on the server", () => {
  it("renders no words and hydrates without a mismatch", async () => {
    const app = <Permission permissions={both} placement="strip" />;
    const html = renderToString(app);
    expect(html).not.toContain("<section");
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    const onRecoverableError = vi.fn();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const app2 = await act(async () => hydrateRoot(host, app, { onRecoverableError }));
    await settle();
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    expect(host.querySelector("[data-widgo-pm-inline]")).toBeTruthy();
    act(() => app2.unmount());
    host.remove();
    errors.mockRestore();
  });
});
