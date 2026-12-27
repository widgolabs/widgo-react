import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const T0 = Date.parse("2026-12-24T18:00:00Z");
const HOUR = 36e5;
/** The page as in production, with items dated back from the morning after. */
const PAGE = `/away.html?at=${T0 + 14 * HOUR}`;

const root = (page: Page) => page.locator("[data-widgo-aw]");
const card = (page: Page) => page.getByRole("region", { name: "While you were away" });
const more = (page: Page) => page.locator("[data-widgo-aw-more]");
const rows = (page: Page) => page.locator("[data-widgo-aw-row]");
const dismiss = (page: Page) => page.getByRole("button", { name: "Dismiss" });
const log = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { awayLog: { dismissed: number; actions: string[]; saved: string[] } })
        .awayLog,
  );

/** The host page is up and React has run, so an absent card means one that isn't shown. */
async function ready(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}

/** Waits for the card's own transitions to finish, so measurements don't race. */
async function settled(page: Page) {
  await expect(root(page)).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => document.getAnimations().length === 0)).toBe(true);
}

/** Hides or shows the tab, as switching away from it would. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (value ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

/** A first visit at T0, ended by leaving the page. */
async function firstVisit(page: Page) {
  await page.clock.install({ time: T0 });
  await page.goto(PAGE);
  await ready(page);
  await expect(root(page)).toHaveCount(0);
  await page.goto("about:blank");
}

test.describe("away: a real return visit", () => {
  test("shows what happened since, survives a reload, and stays gone once dismissed", async ({
    page,
  }) => {
    await firstVisit(page);
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await page.goto(PAGE);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText("14 hours since your last visit");
    await expect(page.locator("[data-widgo-aw-count]")).toHaveText([
      "orders4",
      "comments2",
      "jobs done2",
    ]);
    await expect(card(page)).not.toContainText("Seen before leaving");

    // Not seen until dismissed: reloads, and even another night, keep it.
    await page.clock.setSystemTime(T0 + 14 * HOUR + 60_000);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await settled(page);

    await dismiss(page).click();
    await expect(card(page)).toHaveCount(0);
    expect((await log(page)).dismissed).toBe(1);
    await page.reload();
    await ready(page);
    await expect(root(page)).toHaveCount(0);
  });

  test("says nothing after a short break or a quick reload", async ({ page }) => {
    await firstVisit(page);
    await page.clock.setSystemTime(T0 + HOUR);
    await page.goto(`/away.html?at=${T0 + HOUR}`);
    await ready(page);
    await expect(root(page)).toHaveCount(0);
    await page.reload();
    await ready(page);
    await expect(root(page)).toHaveCount(0);
  });

  test("waits for items that arrive late, also across a reload before they do", async ({
    page,
  }) => {
    await firstVisit(page);
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await page.goto(`${PAGE}&items=loading`);
    await ready(page);
    await expect(root(page)).toHaveCount(0);
    await page.goto(`${PAGE}&items=late`);
    await ready(page);
    await expect(root(page)).toHaveCount(0);
    await page.clock.runFor(1100);
    await expect(card(page)).toBeVisible();
  });

  test("a tab left open overnight shows it when the visitor returns to it", async ({ page }) => {
    await page.clock.install({ time: T0 });
    await page.goto(PAGE);
    await ready(page);
    await setHidden(page, true);
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await expect(root(page)).toHaveCount(0);
    await setHidden(page, false);
    await expect(card(page)).toBeVisible();
  });

  test("a screen left on overnight shows it at the first touch of the mouse", async ({ page }) => {
    await page.clock.install({ time: T0 });
    await page.goto(PAGE);
    await ready(page);
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await page.mouse.move(40, 40);
    await expect(card(page)).toBeVisible();
  });

  test("two tabs: dismissing in one dismisses in both", async ({ page, context }) => {
    const second = await twoTabs(page, context);
    await expect(card(page)).toBeVisible();
    await expect(card(second)).toBeVisible();
    await settled(second);
    await dismiss(second).click();
    await expect(card(second)).toHaveCount(0);
    await expect(root(page)).toHaveCount(0);
  });

  test("two tabs: being active in one is not being away in the other", async ({
    page,
    context,
  }) => {
    await page.clock.install({ time: T0 });
    await page.goto(PAGE);
    await ready(page);
    await setHidden(page, true);
    const second = await context.newPage();
    await second.clock.install({ time: T0 });
    await second.goto(PAGE);
    for (let h = 3; h <= 12; h += 3) {
      await second.clock.setSystemTime(T0 + h * HOUR);
      await second.mouse.move(40 + h, 40);
    }
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await setHidden(page, false);
    await ready(page);
    await expect(root(page)).toHaveCount(0);
  });

  test("blocked storage: the page works, and a tab left open still reports", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const refuse = () => {
        throw new DOMException("blocked", "SecurityError");
      };
      Storage.prototype.getItem = refuse;
      Storage.prototype.setItem = refuse;
      Storage.prototype.removeItem = refuse;
    });
    await page.clock.install({ time: T0 });
    await page.goto(PAGE);
    await ready(page);
    await expect(root(page)).toHaveCount(0);
    await setHidden(page, true);
    await page.clock.setSystemTime(T0 + 14 * HOUR);
    await setHidden(page, false);
    await expect(card(page)).toBeVisible();
    await settled(page);
    await dismiss(page).click();
    await expect(card(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("the host's server can keep the last visit instead", async ({ page }) => {
    await page.goto("/away.html?gone=14&server");
    await expect(card(page)).toBeVisible();
    expect((await log(page)).saved).toEqual([]);
    await settled(page);
    await dismiss(page).click();
    await expect(card(page)).toHaveCount(0);
    expect((await log(page)).saved).toHaveLength(1);
    await page.goto("/away.html?server");
    await ready(page);
    await page.waitForTimeout(400);
    await expect(root(page)).toHaveCount(0);
  });
});

async function twoTabs(page: Page, context: BrowserContext): Promise<Page> {
  await firstVisit(page);
  const second = await context.newPage();
  await second.clock.install({ time: T0 + 14 * HOUR });
  await page.clock.setSystemTime(T0 + 14 * HOUR);
  await page.goto(PAGE);
  await second.goto(PAGE);
  return second;
}

test.describe("away: the card", () => {
  test("N more expands in place and folds back", async ({ page }) => {
    await page.goto("/away.html?gone=14&list=events");
    await settled(page);
    await expect(rows(page)).toHaveCount(5);
    await expect(rows(page).first()).toContainText("Order 1042 has no house number");
    const before = (await card(page).boundingBox())?.height ?? 0;
    await expect(more(page)).toHaveText("3 more");
    await more(page).click();
    await expect(more(page)).toHaveAttribute("aria-expanded", "true");
    await expect(rows(page)).toHaveCount(8);
    await settled(page);
    expect((await card(page).boundingBox())?.height).toBeGreaterThan(before + 100);
    await more(page).click();
    await expect(rows(page)).toHaveCount(5);
    await settled(page);
    expect((await card(page).boundingBox())?.height).toBeCloseTo(before, 0);
  });

  test("inline: the page below glides to its place and back, with no jump at either end", async ({
    page,
  }) => {
    await page.goto("/away.html?gone=14&items=late");
    const below = page.getByRole("region", { name: "To ship today" });
    const top = () => below.evaluate((el) => el.getBoundingClientRect().top);
    await ready(page);
    const closed = await top();
    // Every frame from before the card exists until after it has settled.
    const track = () =>
      below.evaluate(
        (el) =>
          new Promise<number[]>((done) => {
            const tops: number[] = [];
            const until = performance.now() + 1800;
            const step = () => {
              tops.push(el.getBoundingClientRect().top);
              if (performance.now() < until) requestAnimationFrame(step);
              else done(tops);
            };
            step();
          }),
      );
    const opening = await track();
    await settled(page);
    const open = await top();
    expect(open).toBeGreaterThan(closed + 200);
    expect(Math.min(...opening)).toBeGreaterThanOrEqual(closed - 0.5);
    expect(Math.max(...opening)).toBeLessThanOrEqual(open + 0.5);
    // It passes through the middle instead of snapping.
    expect(opening.some((y) => y > closed + 5 && y < open - 5)).toBe(true);

    await dismiss(page).click();
    const closing = await track();
    await expect(card(page)).toHaveCount(0);
    expect(closing.at(-1)).toBeCloseTo(closed, 0);
    // Never past its place: the flex gap would otherwise snap shut at the end.
    expect(Math.min(...closing)).toBeGreaterThanOrEqual(closed - 0.5);
    // The empty root that held the focus goes with it, and takes nothing along.
    await page.getByRole("heading", { level: 1 }).click();
    await expect(root(page)).toHaveCount(0);
    expect(await top()).toBeCloseTo(closed, 0);
  });

  test("keyboard: dismissing keeps the visitor's place in the page", async ({
    page,
    browserName,
  }) => {
    await page.goto("/away.html?gone=14");
    await settled(page);
    await dismiss(page).focus();
    await page.keyboard.press("Enter");
    await expect(card(page)).toHaveCount(0);
    // WebKit tabs to links and buttons only when the system says so.
    if (browserName === "webkit") return;
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "come back 14 hours later" })).toBeFocused();
    await expect(root(page)).toHaveCount(0);
  });

  test("the whole row opens the item, and its button does its own thing", async ({ page }) => {
    await page.goto("/away.html?gone=14&list=events");
    await settled(page);
    await page.getByRole("button", { name: "Reply" }).click();
    expect((await log(page)).actions).toEqual(["swatches"]);
    expect(new URL(page.url()).hash).toBe("");
    const row = await rows(page).nth(1).boundingBox();
    if (!row) throw new Error("no row");
    await page.mouse.click(row.x + row.width / 2, row.y + row.height - 3);
    await expect(page).toHaveURL(/#swatches$/);
  });

  test("corner: floats without taking focus, isn't modal, and Esc inside dismisses it", async ({
    page,
  }) => {
    await page.goto("/away.html?gone=14&placement=corner&items=late");
    const other = page.getByRole("button", { name: "come back 14 hours later" });
    await other.focus();
    await settled(page);
    await expect(other).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const box = await card(page).boundingBox();
    const view = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    if (!box) throw new Error("no card");
    const edge = view.w < 640 ? 12 : 20;
    expect(Math.round(view.w - box.x - box.width)).toBe(edge);
    expect(Math.round(view.h - box.y - box.height)).toBe(edge);
    if (view.w < 640) expect(Math.round(box.x)).toBe(edge);
    await page.keyboard.press("Escape");
    await expect(card(page)).toBeVisible();
    await dismiss(page).focus();
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
  });

  test("corner: start and right-to-left both move it to the other side", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const query of ["position=start", "dir=rtl"]) {
      await page.goto(`/away.html?gone=14&placement=corner&${query}`);
      await settled(page);
      expect(Math.round((await card(page).boundingBox())?.x ?? -1)).toBe(20);
    }
  });

  test("corner: a tall list scrolls under a header and N more that stay", async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto("/away.html?gone=14&placement=corner&list=events");
    await settled(page);
    await more(page).click();
    await settled(page);
    const box = await card(page).boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect(
      await page
        .locator("[data-widgo-aw-body]")
        .evaluate((el) => el.scrollHeight > el.clientHeight && el.clientHeight > 100),
    ).toBe(true);
    await expect(dismiss(page)).toBeInViewport({ ratio: 1 });
    await expect(more(page)).toBeInViewport({ ratio: 1 });
  });

  test("nothing overflows from 320 to 2560px, in any style, with long words", async ({ page }) => {
    const looks = ["list=grouped", "list=events", "list=single", "summary=written"];
    for (const width of [320, 390, 768, 2560]) {
      await page.setViewportSize({ width, height: 800 });
      for (const placement of ["inline", "corner"]) {
        for (const look of looks) {
          const query = `lang=de&placement=${placement}&${look}`;
          await page.goto(`/away.html?gone=14&${query}`);
          await settled(page);
          const wide = await page.evaluate(() => {
            const el = document.querySelector("[data-widgo-aw-card]") as HTMLElement;
            const edge = el.getBoundingClientRect();
            const out = [...el.querySelectorAll("*")].filter((e) => {
              const r = e.getBoundingClientRect();
              // The counts' hairlines sit a pixel outside on purpose.
              return r.width > 0 && (r.right > edge.right + 1 || r.left < edge.left - 1);
            });
            return {
              page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              out: out.map((e) => e.outerHTML.slice(0, 80)),
            };
          });
          expect(wide, `${width} ${query}`).toEqual({ page: 0, out: [] });
        }
      }
    }
  });

  test("touch: every control answers to 44px", async ({ page, isMobile }) => {
    test.skip(!isMobile, "coarse pointers only");
    await page.goto("/away.html?gone=14&list=events");
    await settled(page);
    const small = await page
      .locator("[data-widgo-aw-dismiss], [data-widgo-aw-more], [data-widgo-aw-action]")
      .evaluateAll((els) =>
        els
          .map((el) => {
            const r = el.getBoundingClientRect();
            const after = Number.parseFloat(getComputedStyle(el, "::after").height) || 0;
            return [el.textContent, r.width, Math.max(r.height, after)] as const;
          })
          .filter(([, w, h]) => w < 44 || h < 44),
      );
    expect(small).toEqual([]);
  });

  test("reduced motion: no movement, and it still opens and closes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/away.html?gone=14&placement=corner");
    await expect(root(page)).toHaveAttribute("data-state", "open");
    expect(
      await page.locator("[data-widgo-aw-card]").evaluate((el) => getComputedStyle(el).transform),
    ).toBe("none");
    await dismiss(page).click();
    await expect(card(page)).toHaveCount(0);
  });

  test("stands up to a host's own element styles", async ({ page }) => {
    await page.goto("/away.html?gone=14&list=events");
    await settled(page);
    const look = () =>
      page.evaluate(() =>
        ["title", "duration", "dismiss", "count", "row", "name", "action", "more"].map((part) => {
          const s = getComputedStyle(
            document.querySelector(`[data-widgo-aw-${part}]`) as HTMLElement,
          );
          return [part, s.padding, s.margin, s.fontSize, s.fontWeight, s.color, s.borderTopWidth];
        }),
      );
    const before = await look();
    await page.addStyleTag({
      content: `h2,h3,p,dl,dt,dd,ul,li{margin:30px;padding:30px;font-size:40px;color:red;list-style:square}
        button,a{padding:20px;margin:9px;border:5px solid red;color:red;font-weight:900;text-transform:uppercase}`,
    });
    await settled(page);
    expect(await look()).toEqual(before);
  });
});
