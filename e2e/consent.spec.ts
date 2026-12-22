import { expect, type Page, test } from "@playwright/test";

const banner = (page: Page) => page.locator("[data-widgo-cc-banner]");
const prefs = (page: Page) => page.getByRole("dialog", { name: "Cookie preferences" });
const records = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { consentRecords: { categories: Record<string, boolean> }[] })
        .consentRecords,
  );
const viewport = (page: Page) => {
  const size = page.viewportSize();
  if (!size) throw new Error("no viewport");
  return size;
};

test.describe("consent", () => {
  test("card: reject and accept match, a choice closes it and a reload keeps it", async ({
    page,
  }) => {
    await page.goto("/consent.html");
    const card = page.getByRole("region", { name: "Cookies" });
    await expect(card).toBeVisible();
    const reject = page.getByRole("button", { name: "Reject all" });
    const accept = page.getByRole("button", { name: "Accept all" });
    // Both measured in one frame: the card is still rising, so two reads could disagree.
    const [r, a] = await page.evaluate(() =>
      ["Reject all", "Accept all"].map((name) => {
        const el = [...document.querySelectorAll("[data-widgo-cc-banner] button")].find(
          (b) => b.textContent === name,
        ) as HTMLElement;
        const box = el.getBoundingClientRect();
        return { height: Math.round(box.height), y: Math.round(box.y) };
      }),
    );
    expect(r?.height).toBe(a?.height);
    expect(r?.y).toBe(a?.y);
    const style = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.fontWeight, s.borderRadius].join();
    };
    expect(await reject.evaluate(style)).toBe(await accept.evaluate(style));
    // Polled: the card rises into its corner.
    await expect
      .poll(async () => {
        const box = await card.boundingBox();
        return box ? Math.round(viewport(page).height - box.y - box.height) : -1;
      })
      .toBeLessThanOrEqual(20);

    await accept.click();
    await expect(banner(page)).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText("Your cookie choices were saved.");
    await expect(page.getByTestId("video")).toHaveText("Ward tour video");
    expect((await records(page))[0]?.categories).toEqual({
      necessary: true,
      analytics: true,
      marketing: true,
    });

    await page.reload();
    await expect(page.getByTestId("video")).toHaveText("Ward tour video");
    await expect(banner(page)).toHaveCount(0);
  });

  test("a visitor who already chose never sees the banner, not even for a frame", async ({
    page,
  }) => {
    await page.goto("/consent.html");
    await page.getByRole("button", { name: "Reject all" }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.addInitScript(() => {
      const seen = { banner: false };
      Object.assign(window, { seen });
      new MutationObserver(() => {
        if (document.querySelector("[data-widgo-cc-banner]")) seen.banner = true;
      }).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await expect(page.locator("[data-widgo-cc]")).toHaveAttribute("data-state", "closed");
    await expect(page.getByTestId("video")).toHaveText(/Accept marketing cookies/);
    expect(
      await page.evaluate(() => (window as unknown as { seen: { banner: boolean } }).seen.banner),
    ).toBe(false);
  });

  test("bar: full width on the bottom edge, or the top with side=top", async ({ page }) => {
    await page.goto("/consent.html?placement=bar");
    const bar = page.getByRole("region", { name: "Cookies" });
    await expect(bar).toBeVisible();
    await expect
      .poll(async () => {
        const box = await bar.boundingBox();
        return box ? [Math.round(box.width), Math.round(box.y + box.height)] : [];
      })
      .toEqual([viewport(page).width, viewport(page).height]);

    await page.goto("/consent.html?placement=bar&side=top");
    await expect.poll(async () => Math.round((await bar.boundingBox())?.y ?? -1)).toBe(0);
    await page.getByRole("button", { name: "Reject all" }).click();
    await expect(bar).toHaveCount(0);
    expect((await records(page))[0]?.categories).toEqual({
      necessary: true,
      analytics: false,
      marketing: false,
    });
  });

  test("modal: blocks the page, and Esc neither dismisses nor consents", async ({ page }) => {
    await page.goto("/consent.html?placement=modal");
    const dialog = page.getByRole("dialog", { name: "Cookies" });
    await expect(dialog).toBeVisible();
    expect(await banner(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    expect(await banner(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    expect(await records(page)).toEqual([]);

    // Customise shows the preferences in place, and Esc goes back to the banner.
    await page.getByRole("button", { name: "Customise" }).click();
    await expect(prefs(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Customise" })).toBeVisible();
    await page.getByRole("button", { name: "Reject all" }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Find a ward" }).click();
  });

  for (const layout of ["list", "cards", "accordion"] as const) {
    test(`preferences (${layout}): switches start off, and Save stores them`, async ({ page }) => {
      await page.goto(`/consent.html?layout=${layout}`);
      await page.getByRole("button", { name: "Customise" }).click();
      const dialog = prefs(page);
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(true);
      // Centred, whatever the styled reset says about margins.
      await expect
        .poll(async () => {
          const box = await dialog.boundingBox();
          return box ? Math.abs(Math.round(box.x * 2 + box.width - viewport(page).width)) : -1;
        })
        .toBeLessThanOrEqual(2);
      await expect(dialog.getByText("Always on")).toBeVisible();
      const analytics = dialog.getByRole("switch", { name: "Analytics" });
      await expect(analytics).toHaveAttribute("aria-checked", "false");
      await expect(dialog.getByRole("switch", { name: "Marketing" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      if (layout === "accordion") {
        const row = dialog.getByRole("button", { name: "Analytics" });
        await expect(dialog.getByText("Anonymous visit counts.")).toBeHidden();
        await row.click();
        await expect(row).toHaveAttribute("aria-expanded", "true");
        await expect(dialog.getByText("Anonymous visit counts.")).toBeVisible();
      } else {
        await expect(dialog.getByText("Anonymous visit counts.")).toBeVisible();
      }
      await analytics.click();
      await expect(analytics).toHaveAttribute("aria-checked", "true");
      await dialog.getByRole("button", { name: "Save choices" }).click();
      await expect(dialog).toBeHidden();
      await expect(banner(page)).toHaveCount(0);
      expect((await records(page))[0]?.categories).toEqual({
        necessary: true,
        analytics: true,
        marketing: false,
      });
    });
  }

  test("Esc and close leave the preferences without consenting", async ({ page }) => {
    await page.goto("/consent.html?placement=bar");
    const customise = page.getByRole("button", { name: "Customise" });
    await customise.click();
    await prefs(page).getByRole("switch", { name: "Analytics" }).click();
    await page.keyboard.press("Escape");
    await expect(prefs(page)).toBeHidden();
    await expect(page.getByRole("region", { name: "Cookies" })).toBeVisible();
    await expect(customise).toBeFocused();
    await customise.click();
    await expect(prefs(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await prefs(page).getByRole("button", { name: "Close" }).click();
    await expect(prefs(page)).toBeHidden();
    expect(await records(page)).toEqual([]);
  });

  test("icon trigger: reopens the preferences prefilled with the choice", async ({ page }) => {
    await page.goto("/consent.html?trigger=icon&position=start");
    await page.getByRole("button", { name: "Customise" }).click();
    await prefs(page).getByRole("switch", { name: "Marketing" }).click();
    await prefs(page).getByRole("button", { name: "Save choices" }).click();
    await expect(page.getByTestId("video")).toHaveText("Ward tour video");

    const trigger = page.locator("[data-widgo-cc-trigger]");
    await expect(trigger).toHaveAccessibleName("Cookie settings");
    const box = await trigger.boundingBox();
    expect(Math.round(box?.x ?? -1)).toBe(20);
    expect(Math.round(box?.width ?? 0)).toBe(44);
    await trigger.click();
    await expect(prefs(page).getByRole("switch", { name: "Marketing" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(prefs(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await prefs(page).getByRole("button", { name: "Reject all" }).click();
    await expect(prefs(page)).toBeHidden();
    await expect(page.getByTestId("video")).toHaveText(/Accept marketing cookies/);
  });

  test("link trigger and a host link both reopen the preferences", async ({ page }) => {
    await page.goto("/consent.html?trigger=link&customize=0");
    await expect(page.getByRole("button", { name: "Customise" })).toHaveCount(0);
    await page.getByRole("button", { name: "Accept all" }).click();
    const trigger = page.locator("[data-widgo-cc-trigger]");
    await expect(trigger).toHaveText("Cookie settings");
    await trigger.click();
    await expect(prefs(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(prefs(page)).toBeHidden();

    await page.locator("main + div > p").getByRole("button", { name: "Cookie settings" }).click();
    await expect(prefs(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("cookie storage: the choice survives a reload and the server can read it", async ({
    page,
    context,
  }) => {
    await page.goto("/consent.html?storage=cookie");
    await page.getByRole("button", { name: "Reject all" }).click();
    const cookie = (await context.cookies()).find((c) => c.name === "widgo-consent");
    expect(cookie?.path).toBe("/");
    expect(cookie?.sameSite).toBe("Lax");
    expect(JSON.parse(decodeURIComponent(cookie?.value ?? "")).c).toEqual({
      analytics: false,
      marketing: false,
    });
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.reload();
    await expect(page.locator("[data-widgo-cc]")).toHaveAttribute("data-state", "closed");
    await expect(banner(page)).toHaveCount(0);
  });

  test("forgetting the choice asks again", async ({ page }) => {
    await page.goto("/consent.html?theme=dark&surface=frosted&dir=rtl");
    await page.getByRole("button", { name: "Accept all" }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Forget my choice" }).click();
    await expect(page.getByRole("region", { name: "Cookies" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: "Cookies" })).toBeVisible();
  });
});
