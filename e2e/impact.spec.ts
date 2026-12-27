import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-im-panel]");
const dialog = (page: Page, name = "Delete Atlas?") => page.getByRole("dialog", { name });
const cancel = (page: Page) => page.locator("[data-widgo-im-cancel]");
const confirm = (page: Page) => page.locator("[data-widgo-im-confirm]");
const hint = (page: Page) => page.locator("[data-widgo-im-hint]");
const news = (page: Page) => page.locator("[data-widgo-im-news]");
const files = (page: Page) =>
  panel(page).getByRole("combobox", { name: "What should happen to 48 files?" });
const fold = (page: Page, name: string) =>
  panel(page).getByRole("button", { name, exact: true, expanded: false });

type Sent = {
  choices: Record<string, unknown>;
  groups: { id: string; count?: number }[];
  known: boolean;
};
const log = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          impactLog: { confirmed: Sent[]; open: boolean[]; loads: number; aborted: number };
        }
      ).impactLog,
  );

async function open(page: Page, query = "") {
  await page.goto(`/impact.html?state=open&${query}`);
  await settled(page);
}

/** Waits for whatever moves to have arrived, so nothing is pressed or measured on the way. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect(page.locator("[data-widgo-im-row]").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
}

/** What was sent, once the panel has gone. */
async function sent(page: Page): Promise<Sent> {
  await expect(panel(page)).toHaveCount(0);
  const { confirmed } = await log(page);
  expect(confirmed).toHaveLength(1);
  return confirmed[0] as Sent;
}

test.describe("impact: from the list", () => {
  test("shows what goes with it, takes the way out, and deletes", async ({ page }) => {
    await page.goto("/impact.html");
    await page.getByRole("button", { name: "Delete Atlas" }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(hint(page)).toHaveText("Checking what goes with it");
    await expect(cancel(page)).toBeFocused();
    await settled(page);
    await expect(panel(page).getByRole("heading", { level: 3 })).toHaveText([
      "You decide",
      "Deleted",
      "Changed",
      "Lose access",
      "Kept",
    ]);
    await expect(files(page)).toHaveValue("");
    await expect(hint(page)).toHaveText("1 left to go through");
    // Playwright waits for an enabled button; a person's press still arrives.
    await confirm(page).click({ force: true });
    await expect(files(page)).toBeFocused();

    await files(page).selectOption("Compass");
    await expect(hint(page)).toHaveText("");
    await confirm(page).click();
    await expect(confirm(page)).toHaveText("Deleting");
    const { choices, groups, known } = await sent(page);
    expect(choices).toEqual({ files: { option: "move", target: "compass" } });
    expect(groups.map((g) => g.id)).toContain("invoices");
    expect(known).toBe(true);
    await expect(page.getByRole("status")).toHaveText("Project deleted.");
    await expect(page.getByRole("button", { name: "Delete Atlas" })).toHaveCount(0);
  });

  test("Escape cancels, the backdrop doesn't, and focus goes back", async ({ page, isMobile }) => {
    await page.goto("/impact.html");
    const opener = page.getByRole("button", { name: "Delete Borealis" });
    await opener.click();
    await settled(page);
    await page.mouse.click(4, 4);
    await expect(dialog(page, "Delete Borealis?")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await log(page)).toMatchObject({ confirmed: [], open: [false] });
    if (!isMobile) await expect(opener).toBeFocused();
  });

  test("closing while it loads gives up on the answer", async ({ page }) => {
    await page.goto("/impact.html?state=loading");
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(confirm(page)).toHaveAttribute("aria-disabled", "true");
    const { aborted } = await log(page);
    await cancel(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).aborted).toBe(aborted + 1);
  });

  test("several at once", async ({ page }) => {
    await page.goto("/impact.html");
    await page.getByRole("button", { name: "Delete selected" }).click();
    await expect(dialog(page, "Delete 2 items?")).toBeVisible();
    await settled(page);
    await expect(page.locator("[data-widgo-im-targets]")).toHaveText("Borealis and Compass");
    await expect(fold(page, "308 issues")).toBeVisible();
    await files(page).selectOption("Delete them");
    await confirm(page).click();
    expect((await sent(page)).choices).toEqual({ files: { option: "delete" } });
    await expect(page.getByRole("status")).toHaveText("2 projects deleted.");
  });
});

test.describe("impact: names", () => {
  test("loaded on opening, then page by page", async ({ page }) => {
    await open(page);
    await fold(page, "1,284 issues").click();
    const links = panel(page).getByRole("link", { name: /notes|page|font/ });
    await expect(links).toHaveCount(20);
    await panel(page).getByRole("button", { name: "Show more" }).click();
    await expect(links).toHaveCount(40);
    await expect(page.locator("[data-widgo-im-item]").filter({ hasText: "HAL-21" })).toBeFocused();
  });

  test("a page that fails says so and can be asked for again", async ({ page }) => {
    await page.goto("/impact.html?state=morefailed");
    const tail = page.locator("[data-widgo-im-tail]");
    await expect(tail).toHaveText("These didn't load. Try again");
    await expect(page.locator("[data-widgo-im-item]")).toHaveCount(20);
  });

  test("ten thousand of them open at once", async ({ page }) => {
    await page.goto("/impact.html?state=huge");
    await expect(page.locator("[data-widgo-im-item]")).toHaveCount(100);
    await expect(page.locator("[data-widgo-im-tail]")).toContainText("100 of 10,000");
  });
});

test.describe("impact: checks", () => {
  test("waits until every sentence is ticked", async ({ page }) => {
    await open(page, "variant=checks");
    await expect(panel(page).getByRole("checkbox")).toHaveCount(4);
    await expect(hint(page)).toHaveText("5 left to go through");
    await files(page).selectOption("Delete them");
    for (const name of ["1,284 issues will be deleted", "2 milestones will be deleted"]) {
      await panel(page).getByText(name, { exact: true }).click();
      await expect(panel(page).getByRole("checkbox", { name })).toBeChecked();
    }
    await panel(page).getByRole("checkbox", { name: "2 automations will change" }).check();
    await confirm(page).click({ force: true });
    const last = panel(page).getByRole("checkbox", { name: "4 people will lose access" });
    await expect(last).toBeFocused();
    await page.keyboard.press("Space");
    await confirm(page).click();
    await sent(page);
  });
});

test.describe("impact: tree", () => {
  test("shows what hangs under what, and folds with the keyboard", async ({ page }) => {
    await open(page, "variant=tree");
    const outline = page.locator("[data-widgo-im-outline]");
    await expect(outline.locator("[data-widgo-im-root]")).toHaveText("Atlas");
    await expect(outline.getByRole("button", { name: "2 milestones" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await fold(page, "Launch").press("Enter");
    await fold(page, "Press kit").press("Space");
    await expect(outline.getByRole("link")).toHaveCount(2);
    await outline.getByRole("button", { name: "Launch" }).press("Enter");
    await expect(outline.getByRole("link")).toHaveCount(0);
  });
});

test.describe("impact: confirming", () => {
  test("type: the name, pasted with a space and in the wrong case", async ({ page }) => {
    await page.goto("/impact.html?state=chosen&confirm=type");
    const field = panel(page).getByRole("textbox", { name: "Type Atlas to confirm" });
    await expect(files(page)).toHaveValue("1:0");
    await confirm(page).click({ force: true });
    await expect(field).toBeFocused();
    await page.keyboard.insertText(" atlas ");
    await expect(confirm(page)).not.toHaveAttribute("aria-disabled");
    await page.keyboard.press("Enter");
    await sent(page);
  });

  test("hold: letting go early does nothing, a second does it", async ({ page }) => {
    await page.goto("/impact.html?state=chosen&confirm=hold");
    await expect(confirm(page)).toHaveText("Hold to delete");
    await expect(confirm(page)).not.toHaveAttribute("aria-disabled");
    await settled(page);
    await confirm(page).hover();
    await page.mouse.down();
    await expect(confirm(page)).toHaveAttribute("data-holding", "");
    await page.mouse.move(2, 2);
    await expect(confirm(page)).not.toHaveAttribute("data-holding");
    await page.mouse.up();
    await page.waitForTimeout(1100);
    expect((await log(page)).confirmed).toEqual([]);

    await confirm(page).hover();
    await page.mouse.down();
    await expect.poll(async () => (await log(page)).confirmed.length).toBe(1);
    await page.mouse.up();
    await sent(page);
  });

  test("hold: two presses of a key do the same", async ({ page }) => {
    await page.goto("/impact.html?state=chosen&confirm=hold");
    await expect(confirm(page)).not.toHaveAttribute("aria-disabled");
    await confirm(page).press("Enter");
    await expect(confirm(page)).toHaveText("Press again to delete");
    expect((await log(page)).confirmed).toEqual([]);
    await page.keyboard.press("Enter");
    await sent(page);
  });

  test("a blocked one says why and leads to where to fix it", async ({ page }) => {
    await page.goto("/impact.html?state=blocked");
    await expect(hint(page)).toHaveText("Something has to be sorted out first");
    // A forced click doesn't wait for the sheet to stand still.
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await panel(page).evaluate((el) =>
      Promise.allSettled(el.getAnimations().map((a) => a.finished)),
    );
    await confirm(page).click({ force: true });
    await expect(panel(page).getByRole("link", { name: "Open billing" })).toBeFocused();
    expect((await log(page)).confirmed).toEqual([]);
  });
});

test.describe("impact: when it goes wrong", () => {
  test("an impact that can't be loaded keeps the button waiting", async ({ page }) => {
    await page.goto("/impact.html?state=unknown");
    await expect(news(page)).toHaveText("We couldn't check what goes with it. Try again");
    await expect(confirm(page)).toHaveAttribute("aria-disabled", "true");
    await expect(async () => {
      const retry = panel(page).getByRole("button", { name: "Try again" });
      if (await retry.count()) await retry.click();
      await expect(page.locator("[data-widgo-im-row]")).toHaveCount(6, { timeout: 500 });
    }).toPass();
  });

  test("unless the host lets somebody go on without knowing", async ({ page }) => {
    await page.goto("/impact.html?state=unknown&allow");
    await expect(news(page)).toContainText("You can still delete it, without knowing.");
    await confirm(page).click();
    expect((await sent(page)).known).toBe(false);
  });

  test("a deletion that fails keeps what was chosen", async ({ page }) => {
    await page.goto("/impact.html?state=failed");
    await expect(news(page)).toHaveText("That didn't work. What you chose is still here.");
    await expect(files(page)).toHaveValue("1:0");
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).confirmed).toHaveLength(2);
  });

  test("while it deletes, nothing is sent twice or taken back", async ({ page }) => {
    await page.goto("/impact.html?state=busy");
    await expect(confirm(page)).toHaveText("Deleting");
    await confirm(page).click({ force: true });
    await page.keyboard.press("Escape");
    await expect(files(page)).toBeDisabled();
    await expect(dialog(page)).toBeVisible();
    expect((await log(page)).confirmed).toHaveLength(1);
  });

  test("a changed impact shows what is new and asks again", async ({ page }) => {
    await page.goto("/impact.html?variant=checks&state=changed");
    await expect(news(page)).toHaveText("This has changed in the meantime. Please look again.");
    await expect(page.locator("[data-widgo-im-tag]")).toHaveText(["Updated", "New"]);
    await expect(files(page)).toHaveValue("1:0");
    await expect(hint(page)).toHaveText("2 left to go through");
    const box = (name: string) => panel(page).getByRole("checkbox", { name });
    await expect(box("2 milestones")).toBeChecked();
    await box("1,291 issues").check();
    await box("1 guest").check();
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    const again = (await log(page)).confirmed[1];
    expect(again?.groups.find((g) => g.id === "issues")?.count).toBe(1291);
  });
});

test.describe("impact: inline", () => {
  test("a part of the page, which takes no focus and leaves Escape alone", async ({ page }) => {
    await open(page, "placement=inline");
    const region = page.getByRole("region", { name: "Delete Atlas?" });
    await expect(region).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await region.evaluate((el) => el.contains(document.activeElement))).toBe(false);
    await files(page).focus();
    await page.keyboard.press("Escape");
    await expect(region).toBeVisible();
    await cancel(page).click();
    await expect(region).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete this project" })).toBeVisible();
  });
});

test.describe("impact: media", () => {
  test("reduced motion: nothing travels", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      const moved: string[] = [];
      Object.assign(window, { moved });
      document.addEventListener("transitionrun", (e) => moved.push(e.propertyName), true);
    });
    await page.goto("/impact.html?state=chosen&confirm=hold");
    await expect(confirm(page)).not.toHaveAttribute("aria-disabled");
    await settled(page);
    await fold(page, "1,284 issues").click();
    await confirm(page).hover();
    await page.mouse.down();
    await expect(confirm(page)).toHaveAttribute("data-holding", "");
    await page.mouse.move(2, 2);
    await page.mouse.up();
    await settled(page);
    await cancel(page).click();
    await expect(panel(page)).toHaveCount(0);
    const moved = await page.evaluate(() => (window as unknown as { moved: string[] }).moved);
    expect(moved).toContain("opacity");
    expect(moved).not.toContain("transform");
  });

  test("forced colours: the panel and its buttons have edges", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium emulates forced colours");
    await page.emulateMedia({ forcedColors: "active" });
    await open(page);
    for (const part of [panel(page), cancel(page), confirm(page), files(page)]) {
      expect(await part.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("1px");
    }
  });

  test("print: it stays off the paper", async ({ page }) => {
    await open(page);
    await page.emulateMedia({ media: "print" });
    await expect(panel(page)).toBeHidden();
  });
});
