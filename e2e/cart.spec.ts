import { expect, type Page, test } from "@playwright/test";

const panel = (page: Page) => page.locator("[data-widgo-ct-panel]");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Your cart has changed" });
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });
const confirm = (page: Page) => page.locator("[data-widgo-ct-confirm]");
const count = (page: Page) => page.locator("[data-widgo-ct-count]");
const total = (page: Page) => page.locator("[data-widgo-ct-total]");
const said = (page: Page) => page.locator("[data-widgo-ct-note]");
const row = (page: Page, name: string) =>
  panel(page).locator("[data-widgo-ct-row]").filter({ hasText: name });

type Line = { id: string; quantity: number; price: number };
type Result = { lines: Line[]; removed: Line[]; total?: number };
type Log = { confirmed: Result[]; cancelled: Result[]; notified: string[]; open: boolean[] };
const log = (page: Page) =>
  page.evaluate(() => (window as unknown as { cartLog: Log }).cartLog) as Promise<Log>;

/** What a line of the order comes down to. */
const order = (result?: Result) =>
  result?.lines.map(({ id, quantity, price }) => `${quantity} ${id} ${price}`);

async function open(page: Page, query = "") {
  await page.goto(`/cart.html?state=open&${query}`);
  await settled(page);
}

/** Waits for whatever moves to have arrived, so nothing is pressed or measured on the way. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
}

test.describe("cart: from the checkout", () => {
  test("paying for a cart that changed asks first, and orders what was settled", async ({
    page,
  }) => {
    await page.goto("/cart.html");
    await expect(panel(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Continue to payment" }).click();
    await expect(dialog(page)).toBeVisible();
    await settled(page);
    await expect(panel(page).getByRole("listitem")).toHaveCount(5);
    await expect(count(page)).toHaveText("4 choices left");

    await button(page, "Accept, Desk lamp Black").click();
    await button(page, "Take 2, Stoneware mug").click();
    await button(page, "Swap, Ribbed vase").click();
    await panel(page).getByRole("radio", { name: "Bottle vase Matt black" }).check();
    await expect(row(page, "Ribbed vase")).toContainText("Swapped for Bottle vase Matt black");
    await button(page, "Accept, Delivery").click();
    await expect(count(page)).toHaveText("All settled");
    // 94 + 2 × 14 + 34 + 2 × 9.50 + 32 + 6.90
    await expect(total(page)).toContainText("€213.90");
    await expect(total(page)).toContainText("€30.00 less than before");
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    const { confirmed, notified } = await log(page);
    expect(confirmed).toHaveLength(1);
    expect(order(confirmed[0])).toEqual([
      "1 lamp 9400",
      "2 mug 1400",
      "1 bottle 3400",
      "2 candle 950",
      "1 napkins 3200",
    ]);
    expect(notified).toEqual([]);
    await expect(page.getByText("On to payment.")).toBeVisible();
  });

  test("a cart that is still right asks nothing", async ({ page }) => {
    await page.goto("/cart.html?state=same");
    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
    await expect(page.locator("[data-widgo-ct]")).toHaveCount(0);
  });

  test("Escape goes back to the checkout and tells the host what was chosen", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/cart.html");
    const opener = page.getByRole("button", { name: "Continue to payment" });
    await opener.click();
    await settled(page);
    await button(page, "Remove, Desk lamp Black").click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    const { cancelled, open, confirmed } = await log(page);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]?.removed.map((l) => l.id)).toContain("lamp");
    expect(open).toEqual([false]);
    expect(confirmed).toEqual([]);
    if (!isMobile) await expect(opener).toBeFocused();
  });
});

test.describe("cart: list", () => {
  test("a dialog with a row for each change and nothing accepted yet", async ({ page }) => {
    await open(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await expect(panel(page)).toBeFocused();
    await expect(row(page, "Desk lamp")).toContainText("€5.00 more than before");
    await expect(row(page, "Stoneware mug")).toContainText("2 of 4 available");
    await expect(row(page, "Ribbed vase")).toContainText("Sold out");
    // Cheaper is told, not asked.
    await expect(row(page, "Beeswax candle")).toContainText("€2.50 less each than before");
    await expect(row(page, "Beeswax candle").getByRole("button")).toHaveCount(0);
    await expect(panel(page)).not.toContainText("Linen napkins");
    await expect(confirm(page)).toHaveAttribute("aria-disabled", "true");
  });

  test("a small rise the host tolerates is told, not asked", async ({ page }) => {
    await open(page, "tolerance=500");
    await expect(row(page, "Desk lamp")).toContainText("€5.00 more than before");
    await expect(row(page, "Desk lamp").getByRole("button")).toHaveCount(0);
    await expect(count(page)).toHaveText("2 choices left");
  });

  test("accept all leaves out what is sold out, and Confirm leads to what is open", async ({
    page,
  }) => {
    await open(page);
    await button(page, "Accept all prices and quantities").click();
    await expect(count(page)).toHaveText("1 choice left");
    await expect(row(page, "Ribbed vase").getByRole("button")).toHaveText([
      "Swap",
      "Remove",
      "Tell me when it's back",
    ]);
    // Playwright waits for an enabled button; a person's press still arrives.
    await confirm(page).click({ force: true });
    await expect(button(page, "Swap, Ribbed vase")).toBeFocused();
    expect((await log(page)).confirmed).toEqual([]);

    await button(page, "Tell me when it's back, Ribbed vase").click();
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    const { confirmed, notified } = await log(page);
    expect(order(confirmed[0])).toHaveLength(4);
    expect(notified).toEqual(["vase"]);
  });

  test("removing is undone in place, by keyboard too, and the total follows", async ({ page }) => {
    await open(page);
    await expect(total(page)).toContainText("€179.90");
    await button(page, "Remove, Desk lamp Black").press("Enter");
    await expect(total(page)).toContainText("€85.90");
    const undo = button(page, "Undo, Desk lamp Black");
    await expect(undo).toBeFocused();
    await undo.press("Enter");
    await expect(total(page)).toContainText("€179.90");
    await expect(button(page, "Accept, Desk lamp Black")).toBeFocused();
    await expect(page.locator("[data-widgo-ct-said]")).toHaveText("");
  });

  test("the arrow keys go through the replacements, and Tab stays inside", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a phone has no Tab key");
    await open(page);
    await button(page, "Swap, Ribbed vase").press("Enter");
    const cards = panel(page).getByRole("radiogroup", { name: "Replacements for Ribbed vase" });
    await expect(cards.getByRole("radio")).toHaveCount(4);
    await cards.getByRole("radio").first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(cards.getByRole("radio", { name: "Bottle vase" })).toBeChecked();
    await expect(cards.getByRole("radio", { name: "Bottle vase" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(cards.getByRole("radio", { name: "Footed bowl" })).toBeChecked();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      const out = await page.evaluate(() => {
        const el = document.activeElement;
        return !!el && el !== document.body && !el.closest("[data-widgo-ct-panel]");
      });
      expect(out).toBe(false);
    }
  });

  test("replacements that don't load, or don't exist, say so", async ({ page }) => {
    await page.goto("/cart.html?state=unloaded");
    await expect(row(page, "Ribbed vase")).toContainText("The replacements didn't load.");
    await expect(button(page, "Try again, Ribbed vase")).toBeVisible();
    await page.goto("/cart.html?state=none");
    await expect(row(page, "Ribbed vase")).toContainText("No replacements right now");
    await page.goto("/cart.html?state=loading");
    await expect(row(page, "Ribbed vase")).toContainText("Looking for replacements");
  });
});

test.describe("cart: receipt", () => {
  test("the whole order, with the changed lines marked and both totals", async ({ page }) => {
    await open(page, "variant=receipt");
    await expect(panel(page).getByRole("listitem")).toHaveCount(6);
    await expect(row(page, "Linen napkins")).not.toHaveAttribute("data-changed");
    await expect(panel(page).locator("[data-changed]")).toHaveCount(5);
    await expect(total(page)).toContainText(/Before\s*€243\.90/);
    await expect(total(page)).toContainText(/Total\s*€179\.90/);
    await button(page, "Accept all prices and quantities").click();
    await button(page, "Remove, Ribbed vase").click();
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect(order((await log(page)).confirmed[0])).toHaveLength(4);
  });
});

test.describe("cart: steps", () => {
  test("one at a time, back again, and a look at everything before confirming", async ({
    page,
  }) => {
    await open(page, "variant=steps");
    const step = (name: string) => panel(page).getByRole("group", { name, exact: true });
    const progress = page.locator("[data-widgo-ct-progress]");
    await expect(progress).toHaveText("1 of 4");
    await button(page, "Accept, Desk lamp Black").click();
    await expect(step("Stoneware mug")).toBeFocused();
    await expect(step("Stoneware mug")).toHaveAccessibleDescription("2 of 4");
    await button(page, "Back").click();
    await expect(step("Desk lamp Black")).toContainText("Accepted");
    await button(page, "Next").click();
    await button(page, "Take 2, Stoneware mug").click();
    // The replacements are there without asking for them.
    await panel(page).getByRole("radio", { name: "Stoneware jug" }).check();
    await expect(progress).toHaveText("3 of 4");
    await button(page, "Next").click();
    // The last one is left open.
    await button(page, "Next").click();
    const review = page.getByRole("region", { name: "Look it over" });
    await expect(review).toBeFocused();
    await expect(review.getByRole("listitem")).toHaveText([
      /^Desk lamp Black Accepted €94\.00/,
      /^Stoneware mug Accepted €28\.00/,
      /^Ribbed vase Swapped for Stoneware jug €42\.00/,
      /^Beeswax candle €2\.50 less each than before €19\.00/,
      /^Delivery Not chosen yet €6\.90/,
    ]);
    await confirm(page).click({ force: true });
    await expect(button(page, "Change, Delivery")).toBeFocused();
    await page.keyboard.press("Enter");
    await button(page, "Accept, Delivery").click();
    await expect(count(page)).toHaveText("All settled");
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect(order((await log(page)).confirmed[0])).toContain("1 jug 4200");
  });
});

test.describe("cart: confirming", () => {
  test("a confirm that fails keeps the choices and can be tried again", async ({ page }) => {
    await page.goto("/cart.html?state=failed");
    await expect(said(page)).toHaveText("That didn't go through. Your choices are still here.");
    await expect(count(page)).toHaveText("All settled");
    await button(page, "Try again").click();
    await expect(panel(page)).toHaveCount(0);
    expect((await log(page)).confirmed).toHaveLength(2);
  });

  test("while it runs, nothing can be changed or sent twice", async ({ page }) => {
    await page.goto("/cart.html?state=saving");
    await expect(confirm(page)).toHaveText("Confirming");
    await confirm(page).click({ force: true });
    await expect(button(page, "Undo, Desk lamp Black")).toBeDisabled();
    expect((await log(page)).confirmed).toHaveLength(1);
  });

  test("a cart that changed once more says what is new and keeps the other choices", async ({
    page,
  }) => {
    await page.goto("/cart.html?state=again");
    await expect(said(page)).toHaveText("This changed again. Please look at Beeswax candle.");
    await expect(count(page)).toHaveText("1 choice left");
    await expect(row(page, "Beeswax candle")).toContainText("New");
    await expect(row(page, "Desk lamp")).toContainText("Accepted");
    await button(page, "Accept, Beeswax candle").click();
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect(order((await log(page)).confirmed[1])).toContain("2 candle 1300");
  });

  test("an order with nothing left leads back to the shop, not to a zero to pay", async ({
    page,
  }) => {
    await page.goto("/cart.html?state=empty");
    await settled(page);
    await expect(total(page)).toContainText("There's nothing left in this order");
    await expect(total(page)).not.toContainText("€");
    await button(page, "Back to the shop").click();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByText("Nothing was ordered.")).toBeVisible();
    expect((await log(page)).confirmed).toEqual([]);
  });
});

test.describe("cart: the shop's own total", () => {
  test("is the one on show, and waits visibly while a choice changes it", async ({ page }) => {
    await open(page, "tax");
    // 179.90 and a fifth of it.
    await expect(total(page)).toContainText("€215.88");
    await button(page, "Remove, Desk lamp Black").click();
    await expect(total(page)).toHaveAttribute("data-status", "pending");
    await expect(total(page)).toContainText("Updating the total");
    await expect(total(page)).toContainText("€103.08");
    await expect(total(page)).not.toHaveAttribute("data-status", "pending");
  });

  test("can be asked for again when it doesn't load", async ({ page }) => {
    await page.goto("/cart.html?state=untold");
    await expect(total(page)).toContainText("The total didn't load.");
    await expect(total(page)).not.toContainText("€");
    await total(page).getByRole("button", { name: "Try again" }).click();
    await expect(total(page)).toContainText("€103.08");
  });
});

test.describe("cart: money", () => {
  for (const [currency, amount] of [
    ["JPY", "¥17,990"],
    ["KWD", "17.990"],
  ] as const) {
    test(`${currency} has its own number of digits`, async ({ page }) => {
      await open(page, `currency=${currency}`);
      await expect(total(page).locator("strong")).toContainText(amount);
    });
  }
});

test.describe("cart: inline", () => {
  test("a part of the page, which takes no focus and leaves Escape alone", async ({ page }) => {
    await open(page, "placement=inline");
    const region = page.getByRole("region", { name: "Your cart has changed" });
    await expect(region).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(region).not.toBeFocused();
    await expect(said(page)).toHaveText("Your cart has changed");
    await button(page, "Accept, Desk lamp Black").focus();
    await page.keyboard.press("Escape");
    await expect(region).toBeVisible();
    await button(page, "Accept all prices and quantities").click();
    await button(page, "Remove, Ribbed vase").click();
    await confirm(page).click();
    await expect(panel(page)).toHaveCount(0);
    expect(order((await log(page)).confirmed[0])).toHaveLength(4);
  });
});

test.describe("cart: media", () => {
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

  test("forced colours: the card that is chosen has an edge", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium emulates forced colours");
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/cart.html?variant=steps&state=chosen");
    await expect(panel(page).getByRole("radio", { checked: true })).toHaveCount(1);
    const styles = await panel(page)
      .locator("[data-widgo-ct-card]")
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
