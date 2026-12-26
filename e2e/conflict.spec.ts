import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-cf-panel]");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Jonas changed this too" });
const group = (page: Page, name: string) => page.getByRole("radiogroup", { name });
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });
const save = (page: Page) => page.locator("[data-widgo-cf-save]");
const count = (page: Page) => page.locator("[data-widgo-cf-count]");
const said = (page: Page) => page.locator("[data-widgo-cf-note]");

/** Which version each clash was settled with, from what the host was told. */
const chosen = (details: unknown) =>
  Object.fromEntries(
    Object.entries((details as { choices: Record<string, { from: string }> }).choices).map(
      ([key, { from }]) => [key, from],
    ),
  );

type Saved = { merged: Record<string, unknown> | null; details: Record<string, unknown> };
const log = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          conflictLog: { resolved: Saved[]; cancelled: unknown[]; open: boolean[] };
        }
      ).conflictLog,
  );

async function open(page: Page, query = "") {
  await page.goto(`/conflict.html?state=open&${query}`);
  await settled(page);
}

/** Waits for whatever moves to have arrived, so nothing is pressed or measured on the way. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
}

/** What was saved, once the panel has gone. */
async function result(page: Page): Promise<Saved> {
  await expect(panel(page)).toHaveCount(0);
  const { resolved } = await log(page);
  expect(resolved).toHaveLength(1);
  return resolved[0] as Saved;
}

test.describe("conflict: from the form", () => {
  test("a save that crosses another one asks, and keeps both people's work", async ({ page }) => {
    await page.goto("/conflict.html");
    await expect(panel(page)).toHaveCount(0);
    await page.getByLabel("Phone").fill("+47 555 0199");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog(page)).toBeVisible();
    await settled(page);

    // Only the phone clashes: the rest of what Jonas did is taken without asking.
    await expect(panel(page).getByRole("radiogroup")).toHaveCount(1);
    await panel(page).getByText("4 other changes were combined").click();
    await expect(panel(page).getByRole("listitem")).toHaveCount(4);
    await group(page, "Phone").getByRole("radio", { name: "Yours" }).check();
    await save(page).click();
    const { merged } = await result(page);
    expect(merged).toMatchObject({ phone: "+47 555 0199", budget: 30000 });
    await expect(page.getByRole("status")).toHaveText("Saved.");
  });

  test("nothing that clashes, nothing to ask", async ({ page }) => {
    await page.goto("/conflict.html?state=clean");
    await expect(page.getByRole("status")).toHaveText("Saved.");
    expect((await log(page)).open).toEqual([]);
    expect((await result(page)).merged).toMatchObject({ budget: 30000, name: "Marit Solberg" });
  });

  test("going back to the form keeps what was typed and tells the host", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/conflict.html");
    await page.getByLabel("Phone").fill("+47 555 0199");
    const opener = page.getByRole("button", { name: "Save changes" });
    await opener.click();
    await settled(page);
    await group(page, "Phone").getByRole("radio", { name: "Theirs" }).check();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    const { cancelled, open, resolved } = await log(page);
    expect(cancelled).toHaveLength(1);
    expect(chosen(cancelled[0])).toEqual({ phone: "theirs" });
    expect(open).toEqual([false]);
    expect(resolved).toEqual([]);
    await expect(page.getByLabel("Phone")).toHaveValue("+47 555 0199");
    if (!isMobile) await expect(opener).toBeFocused();
  });
});

test.describe("conflict: sides", () => {
  test("a dialog with a group of radios for each clash", async ({ page }) => {
    await open(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await expect(panel(page)).toBeFocused();
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(
      "Jonas changed this too",
    );
    await expect(panel(page).getByRole("radiogroup")).toHaveCount(3);
    await expect(panel(page).getByRole("radio", { checked: true })).toHaveCount(0);
    const phone = group(page, "Phone");
    await expect(phone.getByRole("radio", { name: "Yours +47 555 0177" })).toBeVisible();
    await expect(phone.getByRole("radio", { name: "Theirs Empty" })).toBeVisible();
    await expect(phone.getByRole("radio", { name: "Write something else" })).toBeVisible();
    // The renewal can't be written by hand.
    await expect(group(page, "Renewal").getByRole("radio")).toHaveCount(2);
    await expect(group(page, "Notes").locator("mark")).not.toHaveCount(0);
    await expect(count(page)).toHaveText("3 choices left");
  });

  test("save waits for every choice and goes to the first open one", async ({ page }) => {
    await open(page);
    await expect(save(page)).toHaveAttribute("aria-disabled", "true");
    await group(page, "Phone").getByRole("radio", { name: "Yours" }).check();
    await expect(count(page)).toHaveText("2 choices left");
    // Playwright waits for an enabled button; a person's press still arrives.
    await save(page).click({ force: true });
    await expect(group(page, "Renewal").getByRole("radio").first()).toBeFocused();
    expect((await log(page)).resolved).toEqual([]);

    await button(page, "Use all theirs").click();
    await expect(count(page)).toHaveText("All settled");
    await group(page, "Notes").getByRole("radio", { name: "Write something else" }).check();
    await panel(page).getByRole("textbox", { name: "Notes: Write something else" }).fill("Both.");
    await save(page).click();
    const { merged, details } = await result(page);
    expect(merged).toMatchObject({
      phone: null,
      notes: "Both.",
      company: "Solberg, Lund & Co",
      tags: ["Retail", "Nordics"],
    });
    expect(chosen(details)).toEqual({ phone: "theirs", renewal: "theirs", notes: "other" });
  });

  test("the arrow keys choose, Tab goes from field to field and stays inside", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a phone has no Tab key");
    await open(page);
    const first = group(page, "Phone").getByRole("radio").first();
    for (let i = 0; i < 6 && !(await first.evaluate((el) => el.matches(":focus"))); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(first).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(group(page, "Phone").getByRole("radio", { name: "Theirs" })).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(group(page, "Renewal").getByRole("radio").first()).toBeFocused();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const out = await page.evaluate(() => {
        const el = document.activeElement;
        return !!el && el !== document.body && !el.closest("[data-widgo-cf-panel]");
      });
      expect(out).toBe(false);
    }
  });

  test("a field's choices stand side by side, and one over the other on a phone", async ({
    page,
  }) => {
    await open(page);
    const tops = () =>
      group(page, "Phone")
        .locator('[data-widgo-cf-choice="mine"], [data-widgo-cf-choice="theirs"]')
        .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => new Set(await tops()).size).toBe(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => new Set(await tops()).size).toBe(2);
    // There it is a sheet, on the lower edge and as wide as the screen.
    const box = await panel(page).boundingBox();
    expect(Math.round(box?.x ?? -1)).toBe(0);
    expect(Math.round(box?.width ?? 0)).toBe(390);
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);
  });
});

test.describe("conflict: swap", () => {
  test("the record reads as one, and only the clashes can be pressed", async ({ page }) => {
    await open(page, "variant=swap");
    await expect(panel(page).getByRole("term")).toHaveCount(8);
    await expect(panel(page).locator("[data-widgo-cf-swap]")).toHaveCount(3);
    const phone = panel(page).getByRole("button", { name: /^Phone/ });
    await expect(phone).toHaveAccessibleName("Phone Choose a version");
    await expect(phone).toHaveAttribute("aria-expanded", "false");
    await phone.click();
    const menu = page.getByRole("menu", { name: "Phone" });
    await expect(menu.getByRole("menuitemradio")).toHaveText([
      "Yours +47 555 0177",
      "Theirs Empty",
      "Write something else",
    ]);
    await menu.getByRole("menuitemradio", { name: "Yours" }).click();
    await expect(menu).toHaveCount(0);
    await expect(phone).toHaveAccessibleName("Phone +47 555 0177");
    await expect(count(page)).toHaveText("2 choices left");
  });

  test("the menu works from the keyboard, and Escape closes only the menu", async ({ page }) => {
    await open(page, "variant=swap");
    const phone = panel(page).getByRole("button", { name: /^Phone/ });
    const items = page.getByRole("menuitemradio");
    await phone.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(items).toHaveCount(0);
    await expect(phone).toBeFocused();
    await expect(dialog(page)).toBeVisible();

    await phone.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    const write = panel(page).getByRole("textbox", { name: "Phone: Write something else" });
    await expect(write).toBeFocused();
    await write.fill("+47 555 0000");
    for (const name of [/^Renewal/, /^Notes/]) {
      await panel(page).getByRole("button", { name }).press("Enter");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
    }
    await save(page).click();
    const { merged, details } = await result(page);
    expect(merged).toMatchObject({ phone: "+47 555 0000", budget: 30000 });
    expect(chosen(details)).toEqual({ phone: "other", renewal: "theirs", notes: "theirs" });
  });

  test("a press beside the menu closes it", async ({ page }) => {
    await open(page, "variant=swap");
    await panel(page)
      .getByRole("button", { name: /^Phone/ })
      .click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await panel(page).getByRole("heading", { level: 2 }).click();
    await expect(menu).toHaveCount(0);
    await expect(dialog(page)).toBeVisible();
  });
});

test.describe("conflict: steps", () => {
  test("one at a time, back again, and a look at everything before saving", async ({ page }) => {
    await open(page, "variant=steps");
    await expect(panel(page).getByRole("radiogroup")).toHaveCount(1);
    await expect(page.locator("[data-widgo-cf-progress]")).toHaveText("1 of 3");
    await group(page, "Phone").getByRole("radio", { name: "Yours" }).check();
    await button(page, "Next").click();
    await expect(group(page, "Renewal")).toBeFocused();
    await expect(group(page, "Renewal")).toHaveAccessibleDescription("2 of 3");
    await button(page, "Back").click();
    await expect(group(page, "Phone").getByRole("radio", { name: "Yours" })).toBeChecked();
    await button(page, "Next").click();
    await group(page, "Renewal").getByRole("radio", { name: "Theirs" }).check();
    await button(page, "Next").click();
    // The last one is left open.
    await button(page, "Next").click();
    const review = page.getByRole("region", { name: "Look it over" });
    await expect(review).toBeFocused();
    await expect(review.getByRole("listitem")).toHaveText([
      /^Phone \+47 555 0177 Yours/,
      /^Renewal May 1, 2027 Theirs/,
      /^Notes Not chosen yet/,
    ]);
    await save(page).click({ force: true });
    await expect(button(page, "Change Notes")).toBeFocused();
    await page.keyboard.press("Enter");
    await group(page, "Notes").getByRole("radio", { name: "Theirs" }).check();
    await button(page, "Next").click();
    await expect(count(page)).toHaveText("All settled");
    await save(page).click();
    expect(chosen((await result(page)).details)).toEqual({
      phone: "mine",
      renewal: "theirs",
      notes: "theirs",
    });
  });
});

test.describe("conflict: saving", () => {
  test("a save that fails keeps the choices and can be tried again", async ({ page }) => {
    await page.goto("/conflict.html?state=failed");
    await expect(said(page)).toHaveText("That didn't save. Your choices are still here.");
    await expect(panel(page).getByRole("radio", { checked: true })).toHaveCount(3);
    await button(page, "Try again").click();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).resolved).toHaveLength(2);
  });

  test("while it saves, nothing can be changed or sent twice", async ({ page }) => {
    await page.goto("/conflict.html?state=saving");
    await expect(save(page)).toHaveText("Saving");
    await save(page).click({ force: true });
    await expect(group(page, "Phone").getByRole("radio").first()).toBeDisabled();
    expect((await log(page)).resolved).toHaveLength(1);
  });

  test("a version newer still says what is new and keeps the other choices", async ({ page }) => {
    await page.goto("/conflict.html?state=again");
    await expect(said(page)).toHaveText("This was changed again. Please look at Phone.");
    await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(
      "Priya changed this too",
    );
    await expect(group(page, "Phone New").getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(group(page, "Renewal").getByRole("radio", { name: "Yours" })).toBeChecked();
    await expect(count(page)).toHaveText("1 choice left");
    await group(page, "Phone New").getByRole("radio", { name: "Theirs" }).check();
    await save(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).resolved[1]?.merged).toMatchObject({
      phone: "+47 555 0101",
      email: "hello@solberg.example",
    });
  });
});

test.describe("conflict: deleted by the other person", () => {
  test("keep mine, or accept the deletion", async ({ page }) => {
    await page.goto("/conflict.html?state=deleted");
    await expect(page.getByRole("dialog", { name: "Jonas deleted this" })).toBeVisible();
    await settled(page);
    await expect(panel(page).getByRole("radio")).toHaveCount(0);
    await button(page, "Keep mine").click();
    expect((await result(page)).merged).toMatchObject({ phone: "+47 555 0177" });

    await page.goto("/conflict.html?state=deleted");
    await settled(page);
    await button(page, "Accept the deletion").click();
    expect((await result(page)).merged).toBeNull();
  });
});

test.describe("conflict: inline", () => {
  test("a part of the page, which takes no focus and leaves Escape alone", async ({ page }) => {
    await open(page, "placement=inline");
    const region = page.getByRole("region", { name: "Jonas changed this too" });
    await expect(region).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(region).not.toBeFocused();
    await expect(said(page)).toHaveText("Jonas changed this too");
    await region.getByRole("radio").first().focus();
    await page.keyboard.press("Escape");
    await expect(region).toBeVisible();
    await button(page, "Use all mine").click();
    await save(page).click();
    expect((await result(page)).merged).toMatchObject({ phone: "+47 555 0177", budget: 30000 });
  });
});

test.describe("conflict: media", () => {
  test("reduced motion: nothing travels", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      const moved: string[] = [];
      Object.assign(window, { moved });
      document.addEventListener("transitionrun", (e) => moved.push(e.propertyName), true);
    });
    await open(page, "variant=steps");
    await button(page, "Next").click();
    await button(page, "Back").click();
    await settled(page);
    const moved = await page.evaluate(() => (window as unknown as { moved: string[] }).moved);
    expect(moved).toContain("opacity");
    expect(moved).not.toContain("transform");
  });

  test("forced colours: what is chosen has an edge", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium emulates forced colours");
    await page.emulateMedia({ forcedColors: "active" });
    await open(page, "prefer=mine");
    const styles = await panel(page)
      .locator("[data-widgo-cf-choice]")
      .evaluateAll((all) =>
        all.slice(0, 2).map((el) => {
          const input = getComputedStyle(el.querySelector("input") as Element);
          return [getComputedStyle(el).outlineStyle, input.appearance];
        }),
      );
    expect(styles).toEqual([
      ["solid", "auto"],
      ["none", "auto"],
    ]);
  });

  test("print: it stays off the paper", async ({ page }) => {
    await open(page);
    await page.emulateMedia({ media: "print" });
    await expect(panel(page)).toBeHidden();
  });
});
