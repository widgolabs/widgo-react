import { describe, expect, it } from "vitest";
import { type BrowserInfo, detectBrowser, promptSpot } from "../../src/permission/browser";
import { guideId, permissionGuides, pickGuide } from "../../src/permission/guides";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)";
const KIT = "AppleWebKit/537.36 (KHTML, like Gecko)";
const IKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const PIXEL = "Mozilla/5.0 (Linux; Android 10; K)";

describe("detectBrowser", () => {
  it.each<[string, string, BrowserInfo["browser"], BrowserInfo["platform"]]>([
    ["Chrome, Mac", `${MAC} ${KIT} Chrome/143.0.0.0 Safari/537.36`, "chrome", "macos"],
    ["Chrome, Windows", `${WIN} ${KIT} Chrome/143.0.0.0 Safari/537.36`, "chrome", "windows"],
    [
      "Chrome, Linux",
      `Mozilla/5.0 (X11; Linux x86_64) ${KIT} Chrome/143.0.0.0 Safari/537.36`,
      "chrome",
      "other",
    ],
    [
      "Chrome, Android",
      `${PIXEL} ${KIT} Chrome/143.0.0.0 Mobile Safari/537.36`,
      "chrome",
      "android",
    ],
    [
      "Chrome, iPhone",
      `${IPHONE} ${IKIT} CriOS/143.0.7499.38 Mobile/15E148 Safari/604.1`,
      "chrome",
      "ios",
    ],
    [
      "Edge, Windows",
      `${WIN} ${KIT} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`,
      "edge",
      "windows",
    ],
    ["Edge, Mac", `${MAC} ${KIT} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, "edge", "macos"],
    [
      "Edge, Android",
      `${PIXEL} ${KIT} Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0`,
      "other",
      "android",
    ],
    [
      "Edge, iPhone",
      `${IPHONE} ${IKIT} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`,
      "other",
      "ios",
    ],
    [
      "Firefox, Windows",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
      "firefox",
      "windows",
    ],
    [
      "Firefox, Android",
      "Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
      "firefox",
      "android",
    ],
    [
      "Firefox, iPhone",
      `${IPHONE} ${IKIT} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`,
      "other",
      "ios",
    ],
    ["Safari, Mac", `${MAC} ${IKIT} Version/18.5 Safari/605.1.15`, "safari", "macos"],
    [
      "Safari, iPhone",
      `${IPHONE} ${IKIT} Version/18.5 Mobile/15E148 Safari/604.1`,
      "safari",
      "ios",
    ],
    [
      "Samsung Internet",
      `${PIXEL} ${KIT} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
      "samsung",
      "android",
    ],
    [
      "Opera, Windows",
      `${WIN} ${KIT} Chrome/142.0.0.0 Safari/537.36 OPR/125.0.0.0`,
      "other",
      "windows",
    ],
    [
      "Instagram, iPhone",
      `${IPHONE} ${IKIT} Mobile/15E148 Instagram 361.0.0.35.82 (iPhone15,2; iOS 18_5; en_US)`,
      "in-app",
      "ios",
    ],
    [
      "Facebook, Android",
      `Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) ${KIT} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0.0;]`,
      "in-app",
      "android",
    ],
    [
      "an Android web view",
      `Mozilla/5.0 (Linux; Android 14; SM-S921B; wv) ${KIT} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36`,
      "in-app",
      "android",
    ],
    [
      "an iPhone web view, which has no Safari token",
      `${IPHONE} ${IKIT} Mobile/15E148`,
      "in-app",
      "ios",
    ],
    ["nothing", "", "other", "other"],
  ])("knows %s", (_, ua, browser, platform) => {
    expect(detectBrowser(ua, 0)).toEqual({ browser, platform });
  });

  it("knows an iPad, which says it is a Mac, by its touch points", () => {
    const ua = `${MAC} ${IKIT} Version/18.5 Safari/605.1.15`;
    expect(detectBrowser(ua, 5)).toEqual({ browser: "safari", platform: "ios" });
  });
});

describe("detectBrowser on the Home Screen", () => {
  it("doesn't take a web app, which has no Safari token either, for a web view", () => {
    const ua = `${IPHONE} ${IKIT} Mobile/15E148`;
    expect(detectBrowser(ua, 5, true)).toEqual({ browser: "other", platform: "ios" });
  });
});

describe("promptSpot", () => {
  const at = (browser: BrowserInfo["browser"], platform: BrowserInfo["platform"]) =>
    promptSpot({ browser, platform }, "en-GB");
  it("is known only for the desktop browsers that open it under the address bar", () => {
    expect(at("chrome", "windows")).toBe(true);
    expect(at("edge", "macos")).toBe(true);
    expect(at("firefox", "other")).toBe(true);
    expect(at("safari", "macos")).toBe(false);
    expect(at("chrome", "android")).toBe(false);
    expect(at("other", "windows")).toBe(false);
    expect(promptSpot({ browser: "chrome", platform: "windows" }, "ar-EG")).toBe(false);
    expect(promptSpot({ browser: "chrome", platform: "windows" }, "he")).toBe(false);
  });
});

describe("guides", () => {
  const id = (browser: BrowserInfo["browser"], platform: BrowserInfo["platform"]) =>
    guideId("blocked", ["camera"], { browser, platform });

  it("picks the browser's own guide for a site block", () => {
    expect(id("chrome", "macos")).toBe("chrome");
    expect(id("chrome", "android")).toBe("chrome-android");
    expect(id("chrome", "ios")).toBe("chrome-ios");
    expect(id("edge", "windows")).toBe("edge");
    expect(id("firefox", "other")).toBe("firefox");
    expect(id("firefox", "android")).toBe("firefox-android");
    expect(id("samsung", "android")).toBe("samsung");
    expect(id("safari", "macos")).toBe("safari");
    expect(id("safari", "ios")).toBe("safari-ios");
    expect(id("other", "ios")).toBe("generic");
    expect(id("in-app", "ios")).toBe("in-app");
  });

  it("knows the two that are set elsewhere", () => {
    expect(guideId("blocked", ["location"], { browser: "chrome", platform: "ios" })).toBe("ios");
    const mac = { browser: "safari", platform: "macos" } as const;
    expect(guideId("blocked", ["notifications"], mac)).toBe("safari-notifications");
    expect(guideId("blocked", ["camera", "notifications"], mac)).toBe("safari");
  });

  it("picks the operating system's guide for a system block", () => {
    const system = (platform: BrowserInfo["platform"]) =>
      guideId("system", ["camera"], { browser: "chrome", platform });
    expect(system("macos")).toBe("macos");
    expect(system("windows")).toBe("windows");
    expect(system("ios")).toBe("ios");
    expect(system("android")).toBe("android");
    expect(system("other")).toBe("generic");
    const app = { browser: "in-app", platform: "ios" } as const;
    expect(guideId("system", ["camera"], app)).toBe("in-app");
    const mac = { browser: "chrome", platform: "macos" } as const;
    expect(guideId("system", ["notifications"], mac)).toBe("generic");
  });

  it("uses the generic guide for browsers whose steps couldn't be confirmed", () => {
    expect(pickGuide("samsung")).toBe(permissionGuides.generic);
    expect(pickGuide("firefox-android")).toBe(permissionGuides.generic);
  });

  it("lets the host replace any guide, the generic one included", () => {
    const mine = { steps: ["Do this."], drawing: "lock" } as const;
    expect(pickGuide("samsung", { samsung: mine })).toBe(mine);
    expect(pickGuide("samsung", { generic: mine })).toBe(mine);
    expect(pickGuide("chrome", { generic: mine })).toBe(permissionGuides.chrome);
  });

  it("is plain data, with steps for every guide", () => {
    expect(JSON.parse(JSON.stringify(permissionGuides))).toEqual(permissionGuides);
    for (const guide of Object.values(permissionGuides)) {
      expect(guide.steps.length).toBeGreaterThan(1);
      for (const step of guide.steps) expect(step).toMatch(/^[A-Z].*\.$/);
    }
  });
});
