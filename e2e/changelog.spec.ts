import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-cl-panel]");
const badge = (page: Page) => page.locator("[data-widgo-cl-badge]");
const launcher = (page: Page) => page.getByRole("button", { name: /^What's new/ });
const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { changelogSeen: string[][] }).changelogSeen);

/** Waits for the panel's open transition to finish, so measurements don't race it. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect
    .poll(() => panel(page).evaluate((el) => el.getAnimations({ subtree: false }).length === 0))
    .toBe(true);
}

test.describe("changelog", () => {
  test("popover: the badge clears on open and stays clear after a reload", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/changelog.html");
    // A first visit counts only the last 30 days: three of six entries.
    await expect(badge(page)).toHaveText("3");
    const button = page.getByRole("button", { name: "What's new, 3 new" });
    await button.click();
    await expect(page.getByRole("dialog", { name: "What's new" })).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
    await expect(page.locator("[data-widgo-cl-entry]")).toHaveCount(6);
    await expect(page.locator("[data-widgo-cl-entry][data-unread]")).toHaveCount(3);
    expect(await seen(page)).toEqual([["dark-mode", "faster-search", "pdf-fix"]]);
    if (!isMobile) await expect(panel(page)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(launcher(page)).toBeFocused();
    await expect(launcher(page)).toHaveAccessibleName("What's new");

    await page.goto("/changelog.html");
    await expect(launcher(page)).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
    await launcher(page).click();
    await expect(page.locator("[data-widgo-cl-entry][data-unread]")).toHaveCount(0);
    expect(await seen(page)).toEqual([]);
  });

  test("popover: sits above the launcher in its corner", async ({ page, isMobile }) => {
    test.skip(isMobile, "small screens get the bottom sheet");
    await page.goto("/changelog.html");
    await launcher(page).click();
    await settled(page);
    // Off the launcher, so its hover scale doesn't skew it.
    await page.mouse.move(0, 0);
    await expect
      .poll(() =>
        page.locator("[data-widgo-launcher]").evaluate((el) => el.getAnimations().length === 0),
      )
      .toBe(true);
    const [p, l, vw] = await page.evaluate(() => {
      const rect = (s: string) => {
        const r = (document.querySelector(s) as HTMLElement).getBoundingClientRect();
        return { right: r.right, bottom: r.bottom, top: r.top };
      };
      return [
        rect("[data-widgo-cl-panel]"),
        rect("[data-widgo-launcher]"),
        document.documentElement.clientWidth,
      ] as const;
    });
    expect(p.bottom).toBeLessThan(l.top);
    expect(Math.round(vw - p.right)).toBe(20);
    expect(Math.round(vw - l.right)).toBe(20);
  });

  test("drawer: full height on its side; a backdrop click closes it", async ({ page }) => {
    await page.goto("/changelog.html?placement=drawer");
    await launcher(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    const [box, vw, vh] = await page.evaluate(() => {
      const r = (
        document.querySelector("[data-widgo-cl-panel]") as HTMLElement
      ).getBoundingClientRect();
      return [
        { left: r.left, right: r.right, top: r.top, height: r.height },
        document.documentElement.clientWidth,
        window.innerHeight,
      ] as const;
    });
    expect(Math.round(box.right)).toBe(vw);
    expect(Math.round(box.top)).toBe(0);
    expect(Math.round(box.height)).toBe(vh);
    if (box.left > 10) {
      await page.mouse.click(5, vh / 2);
      await expect(panel(page)).not.toHaveAttribute("open");
    }
  });

  test("drawer: start docks it to the left, and RTL mirrors that", async ({ page }) => {
    await page.goto("/changelog.html?placement=drawer&position=start");
    await launcher(page).click();
    await settled(page);
    expect(Math.round((await panel(page).boundingBox())?.x ?? -1)).toBe(0);

    await page.goto("/changelog.html?placement=drawer&dir=rtl");
    await launcher(page).click();
    await settled(page);
    expect(Math.round((await panel(page).boundingBox())?.x ?? -1)).toBe(0);
  });

  test("modal: centred over the page; Esc closes it and focus returns", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/changelog.html?placement=modal");
    await launcher(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    const [box, vw] = await page.evaluate(() => {
      const r = (
        document.querySelector("[data-widgo-cl-panel]") as HTMLElement
      ).getBoundingClientRect();
      return [{ left: r.left, right: r.right }, document.documentElement.clientWidth] as const;
    });
    expect(Math.abs(box.left - (vw - box.right))).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(launcher(page)).toBeFocused();
  });

  test("timeline: date and tag above the title, the image under the body", async ({ page }) => {
    await page.goto("/changelog.html?layout=timeline");
    await launcher(page).click();
    await settled(page);
    const first = page.locator("[data-widgo-cl-entry]").first();
    await expect(first.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
    await expect(first.locator("[data-widgo-cl-tag]")).toHaveText("New");
    const [date, title, body, image] = await first.evaluate((el) =>
      ["date", "title", "body", "image"].map(
        (p) =>
          (el.querySelector(`[data-widgo-cl-${p}]`) as HTMLElement).getBoundingClientRect().top,
      ),
    );
    expect(date).toBeLessThan(title as number);
    expect(title).toBeLessThan(body as number);
    expect(body).toBeLessThan(image as number);
    await expect(first.getByRole("link", { name: "Read more" })).toHaveAttribute(
      "href",
      "#dark-mode",
    );
    await expect(page.getByRole("link", { name: "Full changelog" })).toBeVisible();
  });

  test("cards: each entry boxed with its image on top", async ({ page }) => {
    await page.goto("/changelog.html?layout=cards");
    await launcher(page).click();
    await settled(page);
    const [card, image, title] = await page
      .locator("[data-widgo-cl-entry]")
      .first()
      .evaluate((el) => {
        const r = (e: Element) => {
          const b = e.getBoundingClientRect();
          return { top: b.top, left: b.left, width: b.width };
        };
        return [
          r(el),
          r(el.querySelector("[data-widgo-cl-image]") as Element),
          r(el.querySelector("[data-widgo-cl-title]") as Element),
        ];
      });
    expect(Math.round(image.top)).toBe(Math.round(card.top));
    expect(Math.round(image.width)).toBe(Math.round(card.width));
    expect(image.top).toBeLessThan(title.top);
  });

  test("compact: thumbnails, two-line excerpts and rows that are links", async ({ page }) => {
    await page.goto("/changelog.html?layout=compact");
    await launcher(page).click();
    await settled(page);
    const row = page.locator("[data-widgo-cl-entry]").first();
    const thumb = await row.locator("[data-widgo-cl-image]").boundingBox();
    expect(Math.round(thumb?.width ?? 0)).toBe(48);
    const lines = await row
      .locator("[data-widgo-cl-body]")
      .evaluate((el) => Math.round(el.getBoundingClientRect().height / 19));
    expect(lines).toBeLessThanOrEqual(2);
    await expect(row.getByRole("link", { name: "Read more" })).toHaveCount(0);
    // The title's link covers the row: a click anywhere on it follows the link.
    await row.click();
    await expect(page).toHaveURL(/#dark-mode$/);
  });

  test("toast: shows the newest entry once, then never again", async ({ page }) => {
    await page.goto("/changelog.html?announce=toast");
    const toast = page.locator("[data-widgo-cl-toast]");
    await expect(toast).toHaveAttribute("data-state", "open");
    await expect(toast.locator("[data-widgo-cl-title]")).toHaveText("Dark mode");
    // Announced is not seen: the badge still counts it.
    await expect(badge(page)).toHaveText("3");
    await toast.getByRole("button", { name: "Dismiss" }).click();
    await expect(toast).toHaveCount(0);
    await expect(badge(page)).toHaveText("3");

    await page.goto("/changelog.html?announce=toast");
    await expect(launcher(page)).toBeVisible();
    await expect(badge(page)).toHaveText("3");
    await page.waitForTimeout(300);
    await expect(toast).toHaveCount(0);
  });

  test("toast: View opens the panel", async ({ page }) => {
    await page.goto("/changelog.html?announce=toast");
    await page.getByRole("button", { name: "View" }).click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(page.locator("[data-widgo-cl-toast]")).toHaveCount(0);
    await expect(badge(page)).toHaveCount(0);
  });

  test("spotlight: a modal once; See all opens the panel", async ({ page }) => {
    await page.goto("/changelog.html?announce=spotlight");
    const spotlight = page.getByRole("dialog", { name: "Dark mode" });
    await expect(spotlight).toBeVisible();
    await expect(spotlight).toHaveAttribute("data-state", "open");
    expect(await spotlight.evaluate((el) => el.matches(":modal"))).toBe(true);
    await expect(
      spotlight.getByRole("img", { name: "The invoice list in dark mode" }),
    ).toBeVisible();
    await spotlight.getByRole("button", { name: "See all updates" }).click();
    await expect(page.locator("[data-widgo-cl-spotlight]")).toHaveCount(0);
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");

    await page.goto("/changelog.html?announce=spotlight");
    await expect(launcher(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.locator("[data-widgo-cl-spotlight]")).toHaveCount(0);
    await expect(badge(page)).toHaveCount(0);
  });

  test("spotlight: Esc dismisses it without opening anything", async ({ page }) => {
    await page.goto("/changelog.html?announce=spotlight");
    const spotlight = page.locator("[data-widgo-cl-spotlight]");
    await expect(spotlight).toHaveAttribute("data-state", "open");
    await page.keyboard.press("Escape");
    await expect(spotlight).toHaveCount(0);
    await expect(panel(page)).not.toHaveAttribute("open");
    await expect(badge(page)).toHaveText("3");
  });

  test("tab: an edge tab with a dot, opening the panel beside it", async ({ page, isMobile }) => {
    await page.goto("/changelog.html?launcher=tab");
    const tab = page.getByRole("button", { name: "What's new, 3 new" });
    await expect(tab).toHaveText("What's new");
    await expect(badge(page)).toHaveAttribute("data-dot", "");
    await tab.click();
    await settled(page);
    await expect(badge(page)).toHaveCount(0);
    if (isMobile) return;
    const [p, t] = await page.evaluate(() =>
      ["[data-widgo-cl-panel]", "[data-widgo-cl-tab]"].map((s) => {
        const r = (document.querySelector(s) as HTMLElement).getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );
    expect((p as { right: number }).right).toBeLessThanOrEqual((t as { left: number }).left);
  });

  test("none: the host's own button opens it and focus goes back", async ({ page, isMobile }) => {
    await page.goto("/changelog.html?launcher=none");
    await expect(page.locator("[data-widgo-launcher]")).toHaveCount(0);
    const menu = page.getByRole("button", { name: "What's new (3)" });
    await menu.click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(page.getByRole("button", { name: "What's new", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) {
      await expect(page.getByRole("button", { name: "What's new", exact: true })).toBeFocused();
    }
  });

  test("empty: no badge and the empty label", async ({ page }) => {
    await page.goto("/changelog.html?empty");
    await expect(launcher(page)).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
    await launcher(page).click();
    await expect(page.getByText("No updates yet.")).toBeVisible();
  });

  test("popover: a small screen gets the bottom sheet", async ({ page, isMobile }) => {
    test.skip(!isMobile, "the sheet is the small-screen mode");
    await page.goto("/changelog.html");
    await launcher(page).click();
    await expect(page.locator("[data-widgo-cl]")).toHaveAttribute("data-fullscreen", "");
    await settled(page);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("no viewport");
    const box = await panel(page).boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(viewport.width);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 1);
  });
});
