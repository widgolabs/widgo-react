import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AccessStatus,
  createPermission,
  type PermissionGrant,
  type PermissionKind,
  type PermissionOptions,
  type PermissionStore,
} from "../../src/core/permission";
import {
  denied,
  fakePermissions,
  fakePosition,
  fakeStream,
  unfakePermissions,
} from "../helpers/fake-permissions";

let browser: ReturnType<typeof fakePermissions>;
let stops: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  browser = fakePermissions();
});
afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  unfakePermissions();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);

async function begin(
  permissions: PermissionKind[],
  options: Omit<PermissionOptions, "permissions"> = {},
) {
  const store = createPermission({ permissions, ...options });
  stops.push(store.start());
  await settle();
  return store;
}
const status = (store: PermissionStore) => store.getState().status;

/** Rejects once somebody had time to read the prompt. */
const refuseSlowly = (error: unknown) => async (): Promise<never> => {
  await new Promise((r) => setTimeout(r, 1500));
  throw error;
};
async function press(store: PermissionStore) {
  const done = store.request();
  await vi.advanceTimersByTimeAsync(2000);
  await done;
}

describe("the first check", () => {
  it("starts as checking, the same on the server", () => {
    const store = createPermission({ permissions: ["camera"] });
    expect(store.getState()).toEqual({
      status: "checking",
      permissions: { camera: "checking" },
      prompting: false,
      retries: 0,
    });
  });

  it.each([
    ["prompt", "ready"],
    ["granted", "granted"],
    ["denied", "blocked"],
  ] as const)("reads %s as %s and asks for nothing", async (answer, expected) => {
    browser.set("camera", answer);
    expect(status(await begin(["camera"]))).toBe(expected);
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("is ready when the Permissions API is missing or doesn't know the name", async () => {
    browser.query.mockRejectedValue(new TypeError("unknown name"));
    expect(status(await begin(["camera"]))).toBe("ready");
    browser.define("permissions", undefined);
    expect(status(await begin(["microphone"]))).toBe("ready");
  });

  it("falls back to Notification.permission", async () => {
    browser.define("permissions", undefined);
    vi.stubGlobal("Notification", { permission: "denied" });
    expect(status(await begin(["notifications"]))).toBe("blocked");
  });

  it("reports an insecure page, a missing API and the frame's policy without asking", async () => {
    browser.define("mediaDevices", undefined);
    expect(status(await begin(["camera"]))).toBe("unsupported");
    browser.define("geolocation", undefined);
    expect(status(await begin(["location"]))).toBe("unsupported");
    vi.stubGlobal("Notification", undefined);
    expect(status(await begin(["notifications"]))).toBe("unsupported");

    const allowsFeature = vi.fn((name: string) => name !== "geolocation");
    Object.defineProperty(document, "featurePolicy", {
      value: { allowsFeature },
      configurable: true,
    });
    expect(status(await begin(["location"]))).toBe("frame");

    vi.stubGlobal("isSecureContext", false);
    const store = await begin(["location"]);
    expect(status(store)).toBe("insecure");
    await press(store);
    expect(status(store)).toBe("insecure");
    expect(browser.getCurrentPosition).not.toHaveBeenCalled();
  });

  const acrossOrigins = () =>
    vi.stubGlobal("top", {
      get origin() {
        throw new DOMException("cross-origin", "SecurityError");
      },
    });

  it("refuses notifications in a cross-origin frame", async () => {
    acrossOrigins();
    expect(status(await begin(["notifications"]))).toBe("frame");
  });

  it("blames the frame for an instant refusal when its policy can't be read", async () => {
    acrossOrigins();
    browser.getUserMedia.mockRejectedValue(denied());
    const store = await begin(["camera"]);
    await press(store);
    expect(status(store)).toBe("frame");
  });

  it("doesn't blame the frame when somebody answered, or its policy allows it", async () => {
    acrossOrigins();
    browser.getUserMedia.mockImplementation(refuseSlowly(denied()));
    browser.set("camera", "denied");
    const answered = await begin(["camera"]);
    await press(answered);
    expect(status(answered)).toBe("blocked");

    Object.defineProperty(document, "featurePolicy", {
      value: { allowsFeature: () => true },
      configurable: true,
    });
    browser.getUserMedia.mockRejectedValue(denied());
    const allowed = await begin(["camera"]);
    await press(allowed);
    expect(status(allowed)).toBe("blocked");
  });

  it("shows the most pressing status of several", async () => {
    browser.set("camera", "denied");
    browser.set("microphone", "granted");
    const store = await begin(["microphone", "camera"]);
    expect(store.getState()).toMatchObject({
      status: "blocked",
      permissions: { microphone: "granted", camera: "blocked" },
    });
  });
});

describe("asking", () => {
  it("asks for camera and microphone in one call", async () => {
    const store = await begin(["camera", "microphone"]);
    const done = store.request();
    expect(store.getState()).toMatchObject({ status: "asking", prompting: true });
    await settle();
    await done;
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
    expect(browser.getUserMedia).toHaveBeenCalledWith({ video: true, audio: true });
    expect(status(store)).toBe("granted");
  });

  it("calls the browser within the press, before anything is awaited", async () => {
    const store = await begin(["notifications"]);
    void store.request();
    expect(browser.requestPermission).toHaveBeenCalledTimes(1);
  });

  it("asks for notifications, then location, then the camera", async () => {
    const order: string[] = [];
    browser.requestPermission.mockImplementation(async () => {
      order.push("notifications");
      return "granted";
    });
    browser.getCurrentPosition.mockImplementation((ok) => {
      order.push("location");
      ok(fakePosition);
    });
    browser.getUserMedia.mockImplementation(async () => {
      order.push("camera");
      return fakeStream("video").stream;
    });
    await press(await begin(["camera", "location", "notifications"]));
    expect(order).toEqual(["notifications", "location", "camera"]);
  });

  it("runs one request at a time", async () => {
    const store = await begin(["camera"]);
    void store.request();
    void store.request();
    await settle();
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("says no prompt is coming when access is already granted or blocked", async () => {
    browser.set("camera", "denied");
    browser.getUserMedia.mockRejectedValue(denied());
    const store = await begin(["camera"]);
    void store.request();
    expect(store.getState().prompting).toBe(false);
  });

  it("uses the host's own request", async () => {
    const { stream, tracks } = fakeStream("video");
    const request = vi.fn(async () => ({ stream }));
    const onGrant = vi.fn((g: PermissionGrant) => {
      g.takeStream();
    });
    browser.define("mediaDevices", undefined);
    const store = await begin(["camera", "microphone"], { request, onGrant });
    await press(store);
    expect(request).toHaveBeenCalledWith(["camera", "microphone"]);
    expect(status(store)).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(tracks[0]?.stop).not.toHaveBeenCalled();
  });
});

describe("handing over the result", () => {
  it("leaves a taken stream running", async () => {
    const { stream, tracks } = fakeStream("video");
    browser.getUserMedia.mockResolvedValue(stream);
    let taken: MediaStream | undefined;
    const store = await begin(["camera"], {
      onGrant: (g) => {
        taken = g.takeStream();
        expect(g.takeStream()).toBeUndefined();
      },
    });
    await press(store);
    expect(taken).toBe(stream);
    expect(tracks[0]?.stop).not.toHaveBeenCalled();
  });

  it("stops every track nobody took, with or without a callback", async () => {
    for (const onGrant of [undefined, () => {}]) {
      const { stream, tracks } = fakeStream("video", "audio");
      browser.getUserMedia.mockResolvedValue(stream);
      await press(await begin(["camera", "microphone"], { onGrant }));
      for (const t of tracks) expect(t.stop).toHaveBeenCalledTimes(1);
    }
  });

  it("stops the tracks when the host's callback throws", async () => {
    const { stream, tracks } = fakeStream("video");
    browser.getUserMedia.mockResolvedValue(stream);
    const store = await begin(["camera"], {
      onGrant: () => {
        throw new Error("host");
      },
    });
    await expect(store.request()).rejects.toThrow("host");
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(status(store)).toBe("granted");
  });

  it("hands over the position", async () => {
    const onGrant = vi.fn();
    await press(await begin(["location"], { onGrant }));
    expect(onGrant.mock.calls[0]?.[0]).toMatchObject({
      permissions: ["location"],
      position: fakePosition,
    });
  });

  it("keeps a position it already has while the camera is still refused", async () => {
    browser.getUserMedia.mockImplementationOnce(refuseSlowly(denied()));
    const onGrant = vi.fn();
    const store = await begin(["location", "camera"], { onGrant });
    await press(store);
    expect(store.getState().permissions).toEqual({ location: "granted", camera: "dismissed" });
    await press(store);
    expect(browser.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(onGrant.mock.calls[0]?.[0].position).toBe(fakePosition);
  });

  it("stops a stream that arrives after the store stopped, and says nothing", async () => {
    const { stream, tracks } = fakeStream("video");
    let answer: (s: MediaStream) => void = () => {};
    browser.getUserMedia.mockReturnValue(new Promise((r) => (answer = r)));
    const onGrant = vi.fn();
    const store = createPermission({ permissions: ["camera"], onGrant });
    const stop = store.start();
    await settle();
    void store.request();
    stop();
    answer(stream);
    await settle();
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(onGrant).not.toHaveBeenCalled();
    expect(browser.listeners()).toBe(0);
  });

  it("asks afresh when started again after stopping mid-request", async () => {
    browser.getUserMedia.mockReturnValueOnce(new Promise(() => {}));
    const store = createPermission({ permissions: ["camera"] });
    const stop = store.start();
    await settle();
    void store.request();
    stop();
    stops.push(store.start());
    await settle();
    expect(status(store)).toBe("ready");
    await press(store);
    expect(status(store)).toBe("granted");
  });
});

describe("what went wrong", () => {
  async function outcome(error: unknown, kind: PermissionKind = "camera", slow = true) {
    if (kind === "location") {
      browser.getCurrentPosition.mockImplementation((_ok, fail) => {
        if (slow) setTimeout(() => fail?.(error as GeolocationPositionError), 1500);
        else fail?.(error as GeolocationPositionError);
      });
    } else if (slow) browser.getUserMedia.mockImplementation(refuseSlowly(error));
    else browser.getUserMedia.mockRejectedValue(error);
    const store = await begin([kind]);
    await press(store);
    return status(store);
  }
  const dom = (name: string, message = "") => new DOMException(message, name);

  it.each<[string, unknown, AccessStatus]>([
    ["NotFoundError", dom("NotFoundError"), "missing"],
    ["OverconstrainedError", { name: "OverconstrainedError" }, "missing"],
    ["NotReadableError", dom("NotReadableError"), "busy"],
    ["AbortError", dom("AbortError"), "busy"],
    ["NotSupportedError", dom("NotSupportedError"), "unsupported"],
    ["a TypeError", new TypeError("bad constraints"), "failed"],
    ["nothing at all", undefined, "failed"],
    ["Chrome's system refusal", denied("Permission denied by system"), "system"],
    ["Chrome's dismissal", denied("Permission dismissed"), "dismissed"],
  ])("reads %s", async (_, error, expected) => {
    expect(await outcome(error)).toBe(expected);
  });

  it("is dismissed when the answer is still open after somebody saw the prompt", async () => {
    expect(await outcome(denied())).toBe("dismissed");
  });

  it("is blocked when it fails faster than anyone could answer", async () => {
    expect(await outcome(denied(), "camera", false)).toBe("blocked");
  });

  it("is blocked when the site setting says so", async () => {
    browser.getUserMedia.mockImplementation(async () => {
      browser.set("camera", "denied", true);
      throw denied();
    });
    const store = await begin(["camera"]);
    await press(store);
    expect(status(store)).toBe("blocked");
  });

  it("is the system when the site is allowed and it is refused all the same", async () => {
    browser.set("camera", "granted");
    expect(await outcome(denied())).toBe("system");
  });

  it("is blocked when the browser can't say", async () => {
    browser.define("permissions", undefined);
    expect(await outcome(denied())).toBe("blocked");
  });

  it.each([
    [1, "dismissed"],
    [2, "failed"],
    [3, "failed"],
  ])("reads location error %i as %s", async (code, expected) => {
    expect(await outcome({ code, message: "" }, "location")).toBe(expected);
  });

  it("reads the answer to a notification request", async () => {
    browser.requestPermission.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return "default";
    });
    const store = await begin(["notifications"]);
    await press(store);
    expect(status(store)).toBe("dismissed");
    browser.requestPermission.mockImplementation(async () => {
      browser.set("notifications", "denied", true);
      return "denied";
    });
    await press(store);
    expect(status(store)).toBe("blocked");
  });

  it("is blocked when notifications are denied and nothing else can say so", async () => {
    browser.define("permissions", undefined);
    const store = await begin(["notifications"]);
    browser.requestPermission.mockResolvedValue("denied");
    await press(store);
    expect(status(store)).toBe("blocked");
  });
});

describe("partial results", () => {
  const both: PermissionKind[] = ["microphone", "camera"];

  it("shows the blocked one and the allowed one", async () => {
    browser.getUserMedia.mockImplementation(async () => {
      browser.set("microphone", "granted", true);
      browser.set("camera", "denied", true);
      throw denied();
    });
    const store = await begin(both);
    await press(store);
    expect(store.getState().permissions).toEqual({ microphone: "granted", camera: "blocked" });
  });

  it("names the device that isn't there", async () => {
    browser.getUserMedia.mockRejectedValue(new DOMException("", "NotFoundError"));
    browser.enumerateDevices.mockResolvedValue([{ kind: "audioinput" }]);
    const store = await begin(both);
    await press(store);
    expect(store.getState().permissions).toEqual({ microphone: "ready", camera: "missing" });
  });

  it("blames both when the devices can't be listed", async () => {
    browser.getUserMedia.mockRejectedValue(new DOMException("", "NotFoundError"));
    browser.enumerateDevices.mockRejectedValue(new Error("no"));
    const store = await begin(both);
    await press(store);
    expect(store.getState().permissions).toEqual({ microphone: "missing", camera: "missing" });
  });

  it("names the busy device when the browser does", async () => {
    browser.getUserMedia.mockRejectedValue(
      new DOMException("Could not start video source", "NotReadableError"),
    );
    const store = await begin(both);
    await press(store);
    expect(store.getState().permissions).toEqual({ microphone: "ready", camera: "busy" });
  });

  it("doesn't ask for the rest after a refusal", async () => {
    browser.requestPermission.mockImplementation(async () => {
      browser.set("notifications", "denied", true);
      return "denied";
    });
    const store = await begin(["notifications", "camera"]);
    await press(store);
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    expect(store.getState().permissions).toEqual({ notifications: "blocked", camera: "ready" });
  });
});

describe("getting unstuck", () => {
  async function blocked(options: Omit<PermissionOptions, "permissions"> = {}) {
    browser.set("camera", "denied");
    browser.getUserMedia.mockRejectedValue(denied());
    const store = await begin(["camera"], options);
    await press(store);
    expect(status(store)).toBe("blocked");
    browser.getUserMedia.mockClear();
    browser.getUserMedia.mockResolvedValue(fakeStream("video").stream);
    return store;
  }

  it("continues by itself when the change event says it is allowed", async () => {
    const onGrant = vi.fn();
    const store = await blocked({ onGrant });
    browser.set("camera", "granted");
    expect(store.getState().prompting).toBe(false);
    await settle();
    expect(status(store)).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["focus", () => window.dispatchEvent(new Event("focus"))],
    ["visibility", () => document.dispatchEvent(new Event("visibilitychange"))],
  ])("checks again on %s, without a change event", async (_, back) => {
    const store = await blocked();
    browser.set("camera", "granted", true);
    back();
    await settle();
    expect(status(store)).toBe("granted");
  });

  it("goes back to asking, without a prompt, when the block is only cleared", async () => {
    const store = await blocked();
    browser.set("camera", "prompt");
    await settle();
    expect(status(store)).toBe("ready");
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("keeps the guide through a focus that changed nothing", async () => {
    browser.getUserMedia.mockRejectedValue(denied());
    const store = await begin(["camera"]);
    await press(store);
    expect(status(store)).toBe("blocked");
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(status(store)).toBe("blocked");
  });

  it("doesn't turn a camera on for a visitor who never asked, or gave up", async () => {
    browser.set("camera", "denied");
    const store = await begin(["camera"]);
    browser.set("camera", "granted");
    await settle();
    expect(status(store)).toBe("granted");
    expect(browser.getUserMedia).not.toHaveBeenCalled();

    const other = await blocked();
    other.expect(false);
    browser.set("camera", "granted");
    await settle();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("continues for a visitor who only opened the guide", async () => {
    browser.set("camera", "denied");
    const store = await begin(["camera"]);
    store.expect(true);
    browser.set("camera", "granted");
    await settle();
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("waits until every permission is back", async () => {
    browser.set("camera", "denied");
    browser.set("microphone", "denied");
    const store = await begin(["camera", "microphone"]);
    store.expect(true);
    browser.set("camera", "granted");
    await settle();
    expect(store.getState().permissions).toEqual({ camera: "granted", microphone: "blocked" });
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    browser.set("microphone", "granted");
    await settle();
    expect(status(store)).toBe("granted");
  });

  it("tries a system block again on return, quietly", async () => {
    browser.set("camera", "granted");
    browser.getUserMedia.mockRejectedValue(denied("Permission denied by system"));
    const store = await begin(["camera"]);
    await press(store);
    const seen: AccessStatus[] = [];
    store.subscribe(() => seen.push(status(store)));
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(store.getState()).toMatchObject({ status: "system", retries: 0 });
    browser.getUserMedia.mockResolvedValue(fakeStream("video").stream);
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(seen).toEqual(["granted"]);
  });

  it("counts the presses that found it still blocked, and forgets them after", async () => {
    browser.getUserMedia.mockImplementation(async () => {
      browser.set("camera", "denied", true);
      throw denied();
    });
    const store = await begin(["camera"]);
    await press(store);
    expect(store.getState()).toMatchObject({ status: "blocked", retries: 0 });
    await press(store);
    await press(store);
    expect(store.getState().retries).toBe(2);
    browser.set("camera", "prompt");
    await settle();
    expect(store.getState().retries).toBe(0);
  });

  it("doesn't announce a prompt when a block is tried again", async () => {
    browser.getUserMedia.mockRejectedValue(denied());
    const store = await begin(["camera"]);
    await press(store);
    expect(status(store)).toBe("blocked");
    void store.request();
    expect(store.getState()).toMatchObject({ status: "asking", prompting: false });
  });

  it("stays granted when the browser forgets the grant", async () => {
    const store = await begin(["camera"]);
    await press(store);
    browser.set("camera", "granted");
    browser.set("camera", "prompt");
    await settle();
    expect(status(store)).toBe("granted");
  });
});
