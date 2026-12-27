import { expect, type Page, test } from "@playwright/test";

const root = (page: Page) => page.locator("[data-widgo-pm]");
const panel = (page: Page) => page.locator("[data-widgo-pm-panel]");
const inline = (page: Page) => page.locator("[data-widgo-pm-inline]");
const later = (page: Page) => page.getByRole("button", { name: "Not now" });

type Log = { granted: number; dismissed: number; statuses: string[]; latitude?: number };
type Stub = { stats: { requests: number; stopped: number }; unblock(): void };
type Example = { permissionLog: Log; permissionStub: Stub };
const log = (page: Page) => page.evaluate(() => (window as unknown as Example).permissionLog);
const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as Example).permissionStub.stats);
/** The visitor follows the steps in the browser's own settings. */
const unblock = (page: Page) =>
  page.evaluate(() => (window as unknown as Example).permissionStub.unblock());

const open = (page: Page, query: string) => page.goto(`/permission.html?${query}`);

/** Waits for a view, and for its transitions to finish, so measurements don't race. */
async function settled(page: Page, view: string) {
  await expect(panel(page)).toHaveAttribute("data-view", view);
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => document.getAnimations().length === 0)).toBe(true);
}

/** Everything of the widget that sticks out of the screen, or is cut off sideways inside it. */
const spills = (page: Page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > vw) out.push("the page scrolls sideways");
    const drawing =
      "[data-widgo-pm-picture], [data-widgo-pm-sketch], [data-widgo-pm-zoom], [data-widgo-sr]";
    for (const el of document.querySelectorAll<HTMLElement>("[data-widgo-pm] *")) {
      if (el.closest(drawing)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const name = [...el.attributes].map((a) => a.name).join(" ");
      if (r.left < -0.5 || r.right > vw + 0.5) out.push(`${el.tagName} ${name} leaves the screen`);
      if (el instanceof SVGElement) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") {
        out.push(`${el.tagName} ${name} is cut off`);
      }
    }
    const p = document.querySelector("[data-widgo-pm-panel][open]")?.getBoundingClientRect();
    if (p && (p.top < -0.5 || p.bottom > window.innerHeight + 0.5))
      out.push("the panel is cut off");
    return out;
  });

test.describe("permission", () => {
  test("asks in the page's own words first, and prompts only from a press", async ({ page }) => {
    await open(page, "state=ready");
    await settled(page, "ask");
    await expect(page.getByRole("dialog", { name: "Turn on camera and microphone" })).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveText([
      "CameraSo your team can see you.",
      "MicrophoneSo your team can hear you.",
    ]);
    expect((await stats(page)).requests).toBe(0);

    await page.getByRole("button", { name: "Allow camera and microphone" }).click();
    await expect(page.getByText("You're all set.")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    // One request for both devices, and the host kept the stream.
    expect(await stats(page)).toEqual({ requests: 1, stopped: 0 });
    expect(await log(page)).toMatchObject({ granted: 1, dismissed: 0 });
    await expect(root(page).getByRole("status")).toHaveText("Camera and microphone allowed");
  });

  test("stops a stream the host doesn't take", async ({ page }) => {
    await open(page, "state=ready&take=no");
    await settled(page, "ask");
    await page.getByRole("button", { name: /^Allow/ }).click();
    await expect.poll(async () => (await stats(page)).stopped).toBeGreaterThan(0);
  });

  test("the picture and plain asks differ in structure", async ({ page }) => {
    await open(page, "state=ready&ask=picture");
    await settled(page, "ask");
    await expect(page.locator("[data-widgo-pm-picture] span")).toHaveCount(2);
    await expect(page.getByRole("list")).toHaveCount(0);

    await open(page, "state=ready&ask=plain");
    await settled(page, "ask");
    const [no, yes] = await Promise.all([
      later(page).boundingBox(),
      page.getByRole("button", { name: "Allow" }).boundingBox(),
    ]);
    expect(no?.y).toBe(yes?.y);
    expect((no?.x ?? 0) + (no?.width ?? 0)).toBeLessThan(yes?.x ?? 0);
  });

  test("Not now, × and Esc close it, and focus goes back", async ({ page, isMobile }) => {
    await open(page, "state=ready");
    const join = page.getByRole("button", { name: "Join with camera" });
    const ways = [
      () => later(page).click(),
      () => page.getByRole("button", { name: "Close" }).click(),
      () => page.keyboard.press("Escape"),
    ];
    for (const [i, close] of ways.entries()) {
      if (i) await join.click();
      await settled(page, "ask");
      await expect(panel(page)).toBeFocused();
      await close();
      await expect(panel(page)).toHaveCount(0);
      expect((await log(page)).dismissed).toBe(i + 1);
      // Safari doesn't focus a button that is tapped, so there is nothing to go back to.
      if (i && !isMobile) await expect(join).toBeFocused();
    }
    expect((await stats(page)).requests).toBe(0);
  });

  test("Not now is forgotten on the next visit, unless the host names a key", async ({ page }) => {
    await open(page, "state=ready&placement=strip");
    await later(page).click();
    await expect(inline(page)).toHaveCount(0);
    await page.reload();
    await expect(inline(page)).toBeVisible();

    await open(page, "state=ready&placement=strip&remember");
    await later(page).click();
    await page.reload();
    await expect(root(page)).toHaveAttribute("data-status", "ready");
    await expect(inline(page)).toHaveCount(0);
  });

  test("the sketch of the prompt can't be mistaken for one: no control, no name", async ({
    page,
  }) => {
    await open(page, "state=asking");
    await settled(page, "drawing");
    const sketch = page.locator("[data-widgo-pm-sketch]");
    await expect(sketch).toHaveAttribute("aria-hidden", "true");
    await expect(sketch).toHaveCSS("pointer-events", "none");
    await expect(sketch.locator("button, a, [role], [tabindex]")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Choose Allow" })).toBeVisible();
  });

  test("the arrow points up to the prompt, where its place is known", async ({
    page,
    isMobile,
  }) => {
    await open(page, "state=asking&hint=arrow&browser=chrome");
    if (isMobile) return settled(page, "drawing");
    await settled(page, "arrow");
    const [arrow, note] = await Promise.all([
      page.locator("[data-widgo-pm-arrow]").boundingBox(),
      page.locator("[data-widgo-pm-body]").boundingBox(),
    ]);
    expect((arrow?.y ?? 0) + (arrow?.height ?? 0)).toBeLessThan(note?.y ?? 0);
    expect(arrow?.height).toBe(150);

    await open(page, "state=asking&hint=arrow&browser=safari");
    await settled(page, "drawing");
    await page.setViewportSize({ width: 900, height: 400 });
    await open(page, "state=asking&hint=arrow&browser=chrome");
    await settled(page, "drawing");
  });

  test("a prompt closed without an answer can be asked again", async ({ page }) => {
    await open(page, "state=dismissed");
    await settled(page, "ask");
    await expect(
      panel(page).getByText("Your browser's question was closed without an answer."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask again" })).toBeVisible();
  });

  for (const [browser, step, drawing] of [
    ["chrome", "Select the View site information icon", "desktop"],
    ["edge", "Select the lock", "desktop"],
    ["firefox", "Select the permissions icon", "desktop"],
    ["safari", "Select the page menu button", "desktop"],
    ["chrome-android", "Tap More", "phone"],
    ["samsung", "Open your browser's settings for this site", "phone"],
    ["in-app", "This page is open inside another app", "phone"],
  ] as const) {
    test(`shows the way back in ${browser} (${drawing})`, async ({ page }) => {
      await open(page, `state=blocked&browser=${browser}`);
      await settled(page, "guide");
      await expect(page.locator("[data-widgo-pm-steps] li").first()).toContainText(step);
      await expect(page.locator("[data-widgo-pm-tag]")).toHaveText(["Blocked", "Blocked"]);
      expect((await stats(page)).requests).toBe(0);
      expect(await spills(page)).toEqual([]);
    });
  }

  test("the drawing is beside the steps, and above them on a phone", async ({ page, isMobile }) => {
    await open(page, "state=blocked&browser=chrome");
    await settled(page, "guide");
    const [zoom, steps] = await Promise.all([
      page.locator("[data-widgo-pm-zoom]").boundingBox(),
      page.locator("[data-widgo-pm-steps]").boundingBox(),
    ]);
    if (isMobile) expect((zoom?.y ?? 0) + (zoom?.height ?? 0)).toBeLessThan(steps?.y ?? 0);
    else expect((steps?.x ?? 0) + (steps?.width ?? 0)).toBeLessThan(zoom?.x ?? 0);
  });

  test("carries on by itself once the visitor has unblocked it", async ({ page }) => {
    await open(page, "state=blocked&browser=chrome");
    await settled(page, "guide");
    await unblock(page);
    await expect(page.getByText("You're all set.")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).granted).toBe(1);
  });

  test("still blocked: says so calmly, with a reload only where it helps", async ({ page }) => {
    const note = page.locator("[data-widgo-pm-note]");
    await open(page, "state=still&browser=firefox");
    await settled(page, "guide");
    await expect(note).toHaveText(
      "It's still blocked. Check the steps and try again. If you have already changed it, reload this page.",
    );
    await open(page, "state=blocked&browser=chrome");
    await settled(page, "guide");
    await expect(note).toBeEmpty();
    await page.getByRole("button", { name: "I've turned it on" }).click();
    await expect(note).toHaveText("It's still blocked. Check the steps and try again.");
    await unblock(page);
    await expect(page.getByText("You're all set.")).toBeVisible();
  });

  test("a partial block names the one that is blocked", async ({ page }) => {
    await open(page, "state=partial&browser=chrome");
    await settled(page, "guide");
    await expect(page.getByRole("dialog", { name: "Unblock camera" })).toBeVisible();
    await expect(page.locator("[data-widgo-pm-tag]")).toHaveText(["Blocked", "Allowed"]);
  });

  test("a system block shows the system's own steps", async ({ page }) => {
    await open(page, "state=system&browser=chrome");
    await settled(page, "guide");
    await expect(
      page.getByRole("dialog", { name: "Turn on camera and microphone for Chrome" }),
    ).toBeVisible();
    await expect(page.locator("[data-widgo-pm-steps] li").first()).toHaveText(
      "Open Start, then Settings.",
    );
  });

  for (const [state, title, retry] of [
    ["missing", "Can't find camera", true],
    ["busy", "Can't start camera", true],
    ["failed", "Couldn't get camera and microphone", true],
    ["unsupported", "This browser doesn't support camera and microphone", false],
    ["insecure", "This page can't use camera and microphone", false],
    ["frame", "This page can't use camera and microphone", false],
  ] as const) {
    test(`${state}: says what is wrong, with no steps that couldn't help`, async ({ page }) => {
      await open(page, `state=${state}`);
      await settled(page, "problem");
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      await expect(page.locator("[data-widgo-pm-steps]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(retry ? 1 : 0);
      expect(await spills(page)).toEqual([]);
    });
  }

  test("strip and block sit in the page, and open the same guide when pressed", async ({
    page,
    isMobile,
  }) => {
    for (const placement of ["strip", "block"]) {
      await open(page, `state=blocked&placement=${placement}&browser=chrome`);
      await expect(inline(page)).toBeVisible();
      await expect(panel(page)).toHaveCount(0);
      const help = page.getByRole("button", { name: "Show me how" });
      await help.click();
      await settled(page, "guide");
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
      await expect(inline(page)).toBeVisible();
      if (!isMobile) await expect(help).toBeFocused();
      await help.click();
      await settled(page, "guide");
      await unblock(page);
      await expect(page.getByText("You're all set.")).toBeVisible();
      await expect(inline(page)).toHaveCount(0);
    }
  });

  test("never shows once access is granted", async ({ page }) => {
    for (const placement of ["dialog", "strip", "block"]) {
      await open(page, `state=granted&placement=${placement}`);
      await expect(root(page)).toHaveAttribute("data-status", "granted");
      await expect(panel(page)).toHaveCount(0);
      await expect(inline(page)).toHaveCount(0);
      expect((await stats(page)).requests).toBe(0);
    }
  });

  test("a sheet on phones, a centred dialog elsewhere", async ({ page, isMobile }) => {
    await open(page, "state=ready");
    await settled(page, "ask");
    const r = await panel(page).evaluate((el) => {
      const { left, right, bottom } = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      return { left, end: vw - right, under: window.innerHeight - bottom };
    });
    expect(Math.abs(r.left - r.end)).toBeLessThanOrEqual(1);
    if (isMobile) expect([Math.round(r.left), Math.round(r.under)]).toEqual([0, 0]);
    else expect(r.under).toBeGreaterThan(100);
  });

  test("fits from 320 to 2560 wide, in short landscape and with long labels", async ({ page }) => {
    test.slow();
    const queries = [
      "state=ready",
      "state=ready&ask=picture",
      "state=ready&ask=plain",
      "state=asking",
      "state=asking&hint=arrow&browser=chrome",
      "state=still&browser=chrome",
      "state=blocked&placement=strip",
      "state=blocked&placement=block",
    ];
    for (const [width, height] of [
      [320, 568],
      [667, 320],
      [768, 1024],
      [2560, 1440],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const query of queries) {
        for (const lang of ["", "&lang=de"]) {
          await open(page, query + lang);
          const inPage = query.includes("placement");
          await expect(inPage ? inline(page) : panel(page)).toBeVisible();
          await expect
            .poll(() => page.evaluate(() => document.getAnimations().length === 0))
            .toBe(true);
          expect(await spills(page), `${query}${lang} at ${width}`).toEqual([]);
        }
      }
    }
  });

  test("a short landscape screen can scroll down to the buttons", async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 320 });
    await open(page, "state=blocked&browser=chrome&lang=de");
    await settled(page, "guide");
    const confirm = page.getByRole("button", { name: "Ich habe die Berechtigungen aktualisiert" });
    await confirm.scrollIntoViewIfNeeded();
    await expect(confirm).toBeInViewport({ ratio: 1 });
  });

  test("RTL mirrors the words and the ×, not the drawing", async ({ page }) => {
    await open(page, "state=blocked&browser=chrome&dir=rtl");
    await settled(page, "guide");
    const [box, close] = await Promise.all([
      panel(page).boundingBox(),
      page.getByRole("button", { name: "Close" }).boundingBox(),
    ]);
    expect((close?.x ?? 0) - (box?.x ?? 0)).toBeLessThan(20);
    await expect(page.locator("[data-widgo-pm-zoom]")).toHaveCSS("direction", "ltr");
    await expect(page.locator("[data-widgo-pm-body]")).toHaveCSS("direction", "rtl");
    expect(await spills(page)).toEqual([]);
  });

  test("touch targets are 44px on coarse pointers", async ({ page, isMobile }) => {
    test.skip(!isMobile, "a mouse gets the smaller buttons");
    for (const query of [
      "state=ready",
      "state=ready&ask=plain",
      "state=blocked",
      "state=ready&placement=strip",
    ]) {
      await open(page, query);
      const buttons = root(page).getByRole("button");
      await expect(buttons.first()).toBeVisible();
      const small = await buttons.evaluateAll(
        (all) =>
          all.filter(
            (b) => (b as HTMLElement).offsetHeight < 44 || (b as HTMLElement).offsetWidth < 44,
          ).length,
      );
      expect(small, query).toBe(0);
    }
  });

  test("reduced motion fades without moving", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "state=ready");
    await settled(page, "ask");
    await expect(panel(page)).toHaveCSS("transform", "none");
    await later(page).click();
    await expect(panel(page)).toHaveCount(0);
  });

  test("isn't printed", async ({ page }) => {
    await open(page, "state=ready&placement=strip");
    await expect(inline(page)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(inline(page)).toBeHidden();
  });

  test("forced colours keep every edge", async ({ page, isMobile }) => {
    test.skip(isMobile, "WebKit has no forced colours");
    await page.emulateMedia({ forcedColors: "active" });
    await open(page, "state=blocked&browser=chrome");
    await settled(page, "guide");
    await expect(panel(page)).toHaveCSS("border-top-style", "solid");
    await expect(page.locator("[data-widgo-pm-allow]")).toHaveCSS("border-top-style", "solid");
  });
});

// From here on, the browser's own APIs. Its prompt can't be driven, so Playwright answers it.
test.describe("permission, with the real API", () => {
  test("location: the position goes to the host", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 48.85, longitude: 2.35 });
    await open(page, "for=location");
    await expect(root(page)).toHaveAttribute("data-status", /granted|ready/);
    await page.getByRole("button", { name: "Find a room" }).click();
    // A browser whose Permissions API doesn't know the grant is asked from the widget's button.
    const allow = page.getByRole("button", { name: "Allow location" });
    const done = page.getByText("You're all set.");
    await expect(allow.or(done)).toBeVisible();
    if (await allow.isVisible()) await allow.click();
    await expect(done).toBeVisible();
    expect(await log(page)).toMatchObject({ granted: 1, latitude: 48.85 });
  });

  test("location: a refusal leads to the guide, and a grant from there on", async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, "Playwright's WebKit reports no change to a page that is open");
    await context.setGeolocation({ latitude: 48.85, longitude: 2.35 });
    // Any grant makes Playwright refuse everything that isn't on its list.
    await context.grantPermissions(["clipboard-read"]);
    await open(page, "for=location&placement=block");
    await page.getByRole("button", { name: "Show me how" }).click();
    await settled(page, "guide");
    await context.grantPermissions(["geolocation"]);
    await expect(page.getByText("You're all set.")).toBeVisible();
    expect(await log(page)).toMatchObject({ granted: 1, latitude: 48.85 });
  });
});
