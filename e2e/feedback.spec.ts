import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-fb-panel]");
const thanks = (page: Page) => page.locator("[data-widgo-fb-thanks]");
const results = (page: Page) =>
  page.evaluate(() => (window as unknown as { feedbackResults: unknown[] }).feedbackResults);

test.describe("feedback", () => {
  test("inline: rate, comment, send, then the thank-you card stays", async ({ page }) => {
    await page.goto("/feedback.html?placement=inline&scale=faces");
    const card = page.getByRole("region", { name: "Feedback" });
    await expect(card).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Comment" })).toHaveCount(0);
    await card.getByRole("radio", { name: "Very good" }).click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Kind staff");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thanks(page)).toHaveText("Thanks for your feedback.");
    expect(await results(page)).toEqual([{ scale: "faces", rating: 5, comment: "Kind staff" }]);
  });

  test("inline: a failed send keeps the input and the retry goes through", async ({ page }) => {
    await page.goto("/feedback.html?placement=inline&scale=stars&fail");
    await page.getByRole("radio", { name: "4 of 5" }).click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Fine");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("alert")).toHaveText("Couldn't send. Please try again.");
    await expect(page.getByRole("textbox", { name: "Comment" })).toHaveValue("Fine");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thanks(page)).toHaveText("Thanks for your feedback.");
    expect(await results(page)).toEqual([{ scale: "stars", rating: 4, comment: "Fine" }]);
  });

  test("keyboard: arrows move through the scale and Enter sends", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard travel is a desktop concern");
    await page.goto("/feedback.html?placement=inline&scale=numbers&followUp=none");
    const first = page.getByRole("radio", { name: "1, Poor" });
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "3" })).toBeFocused();
    await expect(page.getByRole("radio", { name: "3" })).toHaveAttribute("aria-checked", "true");
    expect(await results(page)).toEqual([]);
    await page.keyboard.press("Enter");
    await expect(thanks(page)).toHaveText("Thanks for your feedback.");
    expect(await results(page)).toEqual([{ scale: "numbers", rating: 3 }]);
  });

  test("numbers: the picked key stays readable under the pointer", async ({ page, isMobile }) => {
    test.skip(isMobile, "hover is a pointer concern");
    await page.goto("/feedback.html?placement=inline&scale=numbers");
    const key = page.getByRole("radio", { name: "4", exact: true });
    await key.click();
    await key.hover();
    const [color, background] = await key.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor];
    });
    expect(color).not.toBe(background);
  });

  test("a press plays the chosen animation, then settles", async ({ page }) => {
    await page.goto("/feedback.html?placement=inline&scale=thumbs&animation=burst");
    const good = page.getByRole("radio", { name: "Good" });
    await good.click();
    await expect(good).toHaveAttribute("data-play", "");
    expect(await good.evaluate((el) => getComputedStyle(el).animationName)).toBe("widgo-fb-burst");
    await expect(good.locator("[data-widgo-fb-particle]")).toHaveCount(6);
    await expect(good).not.toHaveAttribute("data-play");
  });

  test("popover: opens from the launcher, sends, and Esc closes it", async ({ page, isMobile }) => {
    await page.goto("/feedback.html?placement=popover&followUp=tags");
    const launcher = page.getByRole("button", { name: "Give feedback" });
    await launcher.click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(page.getByRole("dialog", { name: "Feedback" })).toBeVisible();
    if (!isMobile) await expect(page.getByRole("radio", { name: "Bad" })).toBeFocused();
    await page.getByRole("radio", { name: "Good" }).click();
    await page.getByRole("button", { name: "Staff" }).click();
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thanks(page)).toHaveText("Thanks for your feedback.");
    expect(await results(page)).toEqual([{ scale: "thumbs", rating: 1, tags: ["Staff"] }]);

    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveAttribute("data-state", "closed");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(launcher).toBeFocused();

    // Reopened after thanks: a fresh form.
    await page.getByRole("button", { name: "Give feedback" }).click();
    await expect(page.getByRole("radio", { name: "Good" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  test("popover: a small screen gets the bottom sheet", async ({ page, isMobile }) => {
    test.skip(!isMobile, "the sheet is the small-screen mode");
    await page.goto("/feedback.html?placement=popover");
    await page.getByRole("button", { name: "Give feedback" }).click();
    await expect(page.locator("[data-widgo-fb]")).toHaveAttribute("data-fullscreen", "");
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("no viewport");
    // Polled: the sheet is still settling when its state turns open.
    await expect
      .poll(async () => Math.round((await panel(page).boundingBox())?.width ?? 0))
      .toBe(viewport.width);
    const box = await panel(page).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 1);
  });

  test("modal: the host opens it, Esc closes it and focus goes back", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/feedback.html?placement=modal");
    const opener = page.getByRole("button", { name: "Rate your visit" });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Feedback" });
    await expect(dialog).toBeVisible();
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(opener).toBeFocused();

    await opener.click();
    await page.getByRole("radio", { name: "5 of 5" }).click();
    await page.getByRole("button", { name: "Send" }).click();
    await expect(thanks(page)).toHaveText("Thanks for your feedback.");
    expect(await results(page)).toEqual([{ scale: "stars", rating: 5 }]);
  });

  test("modal: a backdrop click closes it", async ({ page }) => {
    await page.goto("/feedback.html?placement=modal");
    await page.getByRole("button", { name: "Rate your visit" }).click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await page.mouse.click(5, 5);
    await expect(panel(page)).not.toHaveAttribute("open");
  });

  test("tab: the edge tab opens the panel beside it", async ({ page }) => {
    await page.goto("/feedback.html?placement=tab");
    const tab = page.getByRole("button", { name: "Give feedback" });
    await expect(tab).toHaveText("Feedback");
    await tab.click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(page.getByRole("radiogroup")).toBeVisible();
  });

  test("banner: sits on the bottom edge and its close button dismisses it", async ({ page }) => {
    await page.goto("/feedback.html?placement=banner&scale=faces&points=3");
    const banner = page.getByRole("region", { name: "Feedback" });
    await expect(banner).toBeVisible();
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("no viewport");
    // Polled: the bar rises into place.
    await expect
      .poll(async () => {
        const box = await banner.boundingBox();
        return box ? Math.round(box.y + box.height) : -1;
      })
      .toBe(viewport.height);
    await expect(page.getByRole("radio")).toHaveCount(3);
    await page.getByRole("button", { name: "Close feedback" }).click();
    await expect(banner).toBeHidden();
  });

  test("drawer: docks to its side at full height", async ({ page }) => {
    await page.goto("/feedback.html?placement=drawer&position=start&open");
    await expect(page.locator("[data-widgo-launcher]")).toHaveCount(0);
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("no viewport");
    // Polled: the drawer is still sliding in when its state turns open.
    await expect.poll(async () => Math.round((await panel(page).boundingBox())?.x ?? -1)).toBe(0);
    const box = await panel(page).boundingBox();
    expect(Math.round(box?.height ?? 0)).toBe(viewport.height);
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
  });
});
