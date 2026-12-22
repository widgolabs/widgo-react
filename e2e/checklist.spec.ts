import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-ck-panel]");
const pill = (page: Page) => page.locator("[data-widgo-ck-pill]");
const bar = (page: Page) => page.getByRole("progressbar");
const log = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { checklistLog: { completed: number; dismissed: number } })
        .checklistLog,
  );
// The page's own controls, standing in for the visitor doing each step in the app.
const mark = (page: Page, title: string) =>
  page.getByRole("group", { name: "Pretend the visitor did it" }).getByLabel(title);

/** Waits for the panel's open transition (and the pill's) to finish, so measurements don't race. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => document.getAnimations().length === 0)).toBe(true);
}

type Box = { left: number; right: number; top: number; bottom: number; width: number };

/** Measures several elements in one frame. */
function boxes(page: Page, selectors: string[]) {
  return page.evaluate((list) => {
    const out: Record<string, Box> = {};
    for (const s of list) {
      const r = (document.querySelector(s) as HTMLElement).getBoundingClientRect();
      out[s] = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    }
    return {
      out,
      vw: document.documentElement.clientWidth,
      vh: window.innerHeight,
    };
  }, selectors);
}

test.describe("checklist", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/checklist.html?reset");
  });

  test("inline: a card in the page whose progress follows the host and completes once", async ({
    page,
  }) => {
    const card = page.getByRole("region", { name: "Get started" });
    await expect(card).toBeVisible();
    expect(await card.evaluate((el) => getComputedStyle(el).position)).toBe("static");
    await expect(bar(page)).toHaveAttribute("aria-valuetext", "1 of 4 done");
    await expect(page.locator("[data-widgo-ck-step]")).toHaveCount(5);
    await expect(page.locator("[data-widgo-ck-step][data-optional]")).toContainText("Optional");

    await mark(page, "Add your first client").check();
    await expect(bar(page)).toHaveAttribute("aria-valuenow", "2");
    await expect(page.locator("[data-widgo-ck] [aria-live]")).toHaveText(
      "Add your first client done. 2 of 4 done.",
    );
    // The optional step never counts.
    await mark(page, "Invite your team").check();
    await expect(bar(page)).toHaveAttribute("aria-valuetext", "2 of 4 done");

    await mark(page, "Send your first invoice").check();
    await mark(page, "Connect a bank account").check();
    await expect(bar(page)).toHaveAttribute("aria-valuetext", "4 of 4 done");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("You're all set");
    await expect(page.locator("[data-widgo-ck]")).toHaveAttribute("data-complete", "");
    expect((await log(page)).completed).toBe(1);

    // Unchecked and checked again: the bar follows, completion doesn't fire twice.
    await mark(page, "Add your logo").uncheck();
    await expect(bar(page)).toHaveAttribute("aria-valuenow", "3");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Get started");
    await mark(page, "Add your logo").check();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("You're all set");
    expect((await log(page)).completed).toBe(1);
  });

  test("dismissal hides it and survives a reload; ?reset brings it back", async ({ page }) => {
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.locator("[data-widgo-ck]")).toHaveCount(0);
    expect((await log(page)).dismissed).toBe(1);
    await page.goto("/checklist.html?placement=floating");
    await expect(page.getByRole("heading", { name: "Ledgerly" })).toBeVisible();
    await expect(page.locator("[data-widgo-ck]")).toHaveCount(0);
    await page.goto("/checklist.html?reset&placement=floating");
    await expect(pill(page)).toBeVisible();
  });

  test("floating: the pill opens a popover above it; Esc closes it and focus returns", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "small screens get the bottom sheet");
    await page.goto("/checklist.html?placement=floating");
    const button = page.getByRole("button", { name: "Get started, 1 of 4 done" });
    await expect(button).toHaveText("Get started1/4");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // It never opens by itself.
    await expect(panel(page)).not.toHaveAttribute("open");

    await button.click();
    await expect(page.getByRole("dialog", { name: "Get started" })).toBeVisible();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(false);
    const { out, vw } = await boxes(page, ["[data-widgo-ck-panel]", "[data-widgo-ck-pill]"]);
    const p = out["[data-widgo-ck-panel]"] as Box;
    const l = out["[data-widgo-ck-pill]"] as Box;
    expect(p.bottom).toBeLessThan(l.top);
    expect(Math.round(vw - p.right)).toBe(20);
    expect(Math.round(vw - l.right)).toBe(20);
    await expect(panel(page)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("floating: the pill and popover follow progress and completion", async ({ page }) => {
    await page.goto("/checklist.html?placement=floating&layout=accordion");
    // Checked while closed: on a phone the open sheet is modal and the page is inert.
    await mark(page, "Add your first client").check();
    await expect(pill(page)).toHaveAccessibleName("Get started, 2 of 4 done");
    await expect(pill(page)).toHaveText("Get started2/4");
    await pill(page).click();
    await settled(page);
    await expect(bar(page)).toHaveAttribute("aria-valuenow", "2");
    await expect(page.getByRole("button", { name: "Send your first invoice" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await page.goto("/checklist.html?placement=floating&complete");
    await expect(pill(page)).toHaveAccessibleName("You're all set, 4 of 4 done");
    await expect.poll(async () => (await log(page)).completed).toBe(1);
    await pill(page).click();
    await settled(page);
    // Complete: dismissing becomes the main button.
    const dismiss = page.getByRole("button", { name: "Dismiss" });
    expect(await dismiss.evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(40);
    await page.reload();
    await expect(pill(page)).toBeVisible();
    // Once per visitor: a reload doesn't fire it again.
    expect((await log(page)).completed).toBe(0);
  });

  test("floating: a bottom sheet on a small screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/checklist.html?placement=floating");
    await pill(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await expect(page.locator("[data-widgo-ck]")).toHaveAttribute("data-fullscreen", "");
    const { out, vw, vh } = await boxes(page, ["[data-widgo-ck-panel]"]);
    const p = out["[data-widgo-ck-panel]"] as Box;
    expect(Math.round(p.left)).toBe(0);
    expect(Math.round(p.width)).toBe(vw);
    expect(Math.round(p.bottom)).toBe(vh);
    await expect(pill(page)).toBeHidden();
  });

  test("drawer: full height on its side; a backdrop click closes it", async ({ page }) => {
    await page.goto("/checklist.html?placement=drawer");
    await pill(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    const { out, vw, vh } = await boxes(page, ["[data-widgo-ck-panel]"]);
    const p = out["[data-widgo-ck-panel]"] as Box;
    expect(Math.round(p.right)).toBe(vw);
    expect(Math.round(p.top)).toBe(0);
    expect(Math.round(p.bottom)).toBe(vh);
    expect(await panel(page).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
      "rgba(0, 0, 0, 0)",
    );
    if (p.left > 10) {
      await page.mouse.click(5, vh / 2);
      await expect(panel(page)).not.toHaveAttribute("open");
    }
  });

  test("drawer: start docks it to the left, and RTL mirrors that", async ({ page }) => {
    await page.goto("/checklist.html?placement=drawer&position=start");
    await pill(page).click();
    await settled(page);
    expect(Math.round((await panel(page).boundingBox())?.x ?? -1)).toBe(0);

    await page.goto("/checklist.html?placement=drawer&dir=rtl");
    await pill(page).click();
    await settled(page);
    expect(Math.round((await panel(page).boundingBox())?.x ?? -1)).toBe(0);
  });

  test("modal: centred over the page; Esc closes it and focus returns", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/checklist.html?placement=modal");
    await pill(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    const { out, vw } = await boxes(page, ["[data-widgo-ck-panel]"]);
    const p = out["[data-widgo-ck-panel]"] as Box;
    expect(Math.abs(p.left - (vw - p.right))).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(pill(page)).toBeFocused();
  });

  test("list: every step shows its description and action on the row", async ({ page }) => {
    await expect(page.locator("[data-widgo-ck-toggle]")).toHaveCount(0);
    await expect(page.getByText("A name and an email address are enough to start.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add client" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect" })).toHaveAttribute(
      "href",
      "#settings/bank",
    );
    await page.getByRole("button", { name: "Add client" }).click();
    expect(
      await page.evaluate(
        () => (window as unknown as { checklistLog: { actions: string[] } }).checklistLog.actions,
      ),
    ).toEqual(["client"]);
  });

  test("accordion: the first step not done is open; another opens in its place", async ({
    page,
  }) => {
    await page.goto("/checklist.html?layout=accordion");
    const client = page.getByRole("button", { name: "Add your first client" });
    await expect(client).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: "Add client" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New invoice" })).toBeHidden();
    await page.getByRole("button", { name: "Send your first invoice" }).click();
    await expect(client).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "New invoice" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add client" })).toBeHidden();
    // A done step reads as done.
    await expect(page.getByRole("button", { name: "Add your logo done" })).toBeVisible();
  });

  test("split: side by side in a wide panel, stacked in a narrow one", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a phone is never wide enough to split");
    await page.goto("/checklist.html?layout=split");
    const sel = [
      "[data-expanded] [data-widgo-ck-toggle]",
      "[data-expanded] [data-widgo-ck-step-body]",
    ];
    let { out } = await boxes(page, sel);
    expect((out[sel[1] as string] as Box).left).toBeGreaterThan(
      (out[sel[0] as string] as Box).right,
    );
    await page.getByRole("button", { name: "Connect a bank account" }).click();
    await expect(page.getByRole("link", { name: "Connect" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add client" })).toBeHidden();

    await page.goto("/checklist.html?layout=split&placement=floating");
    await pill(page).click();
    await settled(page);
    ({ out } = await boxes(page, sel));
    expect((out[sel[1] as string] as Box).top).toBeGreaterThanOrEqual(
      (out[sel[0] as string] as Box).bottom,
    );
  });

  test("ring and count progress, strike-through done steps", async ({ page }) => {
    await page.goto("/checklist.html?progress=ring&done=strike");
    await expect(bar(page)).toHaveAttribute("aria-valuetext", "1 of 4 done");
    await expect(bar(page)).toHaveText("1/4");
    await expect(page.locator("[data-widgo-ck-ring]")).toBeVisible();
    expect(
      await page
        .locator("[data-widgo-ck-step][data-done] [data-widgo-ck-name]")
        .evaluate((el) => getComputedStyle(el).textDecorationLine),
    ).toBe("line-through");
    await page.goto("/checklist.html?progress=count");
    await expect(bar(page)).toHaveText("1 of 4 done");
    await expect(page.locator("[data-widgo-ck-track], [data-widgo-ck-ring]")).toHaveCount(0);
  });
});
