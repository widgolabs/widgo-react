import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const root = (page: Page) => page.locator("[data-widgo-ob]");
const trigger = (page: Page) => page.locator("[data-widgo-ob-trigger]");
const panel = (page: Page) => page.locator("[data-widgo-ob-panel]");
const rows = (page: Page) => page.locator("[data-widgo-ob-item]");
const note = (page: Page) => page.locator("[data-widgo-ob-note]");
const said = (page: Page) => page.locator("[data-widgo-ob] > [aria-live]");
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });

/** Waits for whatever moves to have arrived, so nothing is pressed or measured on the way. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
}

/** Changes that `/api/changes` got, and what it says to them. */
type Api = {
  /** The id of every request, repeats included. */
  seen: string[];
  /** The page that sent the last one. */
  from?: Page;
  /** What was done, once for each id. */
  done: Map<string, unknown>;
  /** How many of one id were under way at the same time, at most. */
  most: number;
  answer: (body: string) => number | Promise<number>;
  offline: (off: boolean) => Promise<void>;
};

/** A server for the pages of a context, which stay loadable while the browser is offline. */
async function serve(context: BrowserContext): Promise<Api> {
  let off = false;
  const busy = new Map<string, number>();
  const api: Api = {
    seen: [],
    done: new Map(),
    most: 0,
    answer: () => 200,
    async offline(value) {
      off = value;
      await context.setOffline(value);
    },
  };
  // The dev server's own socket would reload the page when the connection is back.
  await context.routeWebSocket(/.*/, () => {});
  // As a service worker would: from the test, so not from the network.
  await context.route("**/*", async (route) => {
    if (!off) return route.fallback();
    await route.fulfill({ response: await route.fetch() });
  });
  await context.route("**/api/changes", async (route) => {
    if (off) return route.abort("internetdisconnected");
    const request = route.request();
    const id = request.headers()["idempotency-key"] as string;
    const body = request.postData() as string;
    api.from = request.frame().page();
    api.seen.push(id);
    busy.set(id, (busy.get(id) ?? 0) + 1);
    api.most = Math.max(api.most, busy.get(id) as number);
    const status = await api.answer(body);
    busy.set(id, (busy.get(id) as number) - 1);
    if (status === 200) api.done.set(id, JSON.parse(body));
    // The page that asked may be gone.
    await route
      .fulfill({ status, body: status === 422 ? "That was closed yesterday." : "" })
      .catch(() => {});
  });
  return api;
}

const pick = (page: Page, name: string, value: "Pass" | "Fail") =>
  page.getByRole("group", { name }).getByRole("button", { name: value }).click();

test.describe("outbox: the connection", () => {
  test("waits while offline and sends when it is back, each change once", async ({
    page,
    context,
  }) => {
    const api = await serve(context);
    await page.goto("/outbox.html?api");
    await expect(root(page)).toBeAttached();
    await expect(trigger(page)).toHaveCount(0);
    await api.offline(true);
    await pick(page, "Handrails", "Fail");
    await pick(page, "Roof access", "Pass");
    // The newer answer takes the place of the one that is waiting.
    await pick(page, "Handrails", "Pass");
    await expect(trigger(page)).toHaveText("2 changes waiting");
    await expect(said(page)).toHaveText("No connection. Your changes are waiting.");
    expect(api.seen).toEqual([]);

    await api.offline(false);
    await expect(trigger(page)).toHaveText("All sent");
    await expect(said(page)).toHaveText("All sent");
    await expect(trigger(page)).toHaveCount(0);
    expect(api.seen).toHaveLength(2);
    expect([...api.done.values()]).toEqual(
      expect.arrayContaining([
        { kind: "check", id: "roof", passed: true },
        { kind: "check", id: "handrails", passed: true },
      ]),
    );
  });

  test("a server that can't answer is no reason to give up", async ({ page, context }) => {
    const api = await serve(context);
    api.answer = () => 503;
    await page.goto("/outbox.html?api");
    await pick(page, "Handrails", "Fail");
    await expect(trigger(page)).toHaveText("1 change waiting");
    await trigger(page).click();
    await settled(page);
    await expect(note(page)).toContainText("There's no way through right now.");
    api.answer = () => 200;
    await button(page, "Try now").click();
    await expect.poll(() => api.done.size).toBe(1);
    expect(new Set(api.seen).size).toBe(1);
    await expect(panel(page).getByRole("heading")).toHaveText("All sent");
  });

  test("a reload while offline loses nothing", async ({ page, context }) => {
    const api = await serve(context);
    await page.goto("/outbox.html?api&keep=e2e");
    await api.offline(true);
    await pick(page, "Handrails", "Fail");
    await page.getByLabel("New note").fill("The third step is loose.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(trigger(page)).toHaveText("2 changes waiting");

    await page.reload();
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await expect(trigger(page)).toHaveText("2 changes waiting");
    // The page shows what is waiting as well.
    await expect(page.getByText("The third step is loose.")).toBeVisible();
    await trigger(page).click();
    await expect(note(page)).toContainText("even if you close this page");
    await expect(rows(page)).toHaveCount(2);
    expect(api.seen).toEqual([]);

    await api.offline(false);
    await expect.poll(() => api.done.size).toBe(2);
    expect(api.seen).toHaveLength(2);
    await page.reload();
    await page.waitForTimeout(700);
    await expect(trigger(page)).toHaveCount(0);
    expect(api.seen).toHaveLength(2);
  });

  test("a reload in the middle of a send tries again with the same id", async ({
    page,
    context,
  }) => {
    const api = await serve(context);
    // The first answer comes too late for the page that asked.
    api.answer = () => (api.seen.length === 1 ? new Promise(() => {}) : 200);
    await page.goto("/outbox.html?api&keep=e2e");
    await pick(page, "Handrails", "Fail");
    await expect.poll(() => api.seen.length).toBe(1);
    await page.reload();
    await expect.poll(() => api.done.size).toBe(1);
    expect(api.seen).toHaveLength(2);
    expect(new Set(api.seen).size).toBe(1);
  });

  test("two pages show the same, and only one of them sends", async ({ page, context }) => {
    const api = await serve(context);
    api.answer = () => new Promise((r) => setTimeout(() => r(200), 60));
    const other = await context.newPage();
    for (const p of [page, other]) await p.goto("/outbox.html?api&keep=e2e");
    await api.offline(true);
    await pick(page, "Handrails", "Fail");
    await expect(trigger(other)).toHaveText("1 change waiting");
    await pick(other, "Roof access", "Pass");
    for (let i = 0; i < 6; i++) {
      const at = i % 2 ? page : other;
      await at.getByLabel("New note").fill(`Note ${i}`);
      await at.getByRole("button", { name: "Add note" }).click();
    }
    for (const p of [page, other]) await expect(trigger(p)).toHaveText("8 changes waiting");

    await api.offline(false);
    await expect.poll(() => api.done.size).toBe(8);
    for (const p of [page, other]) await expect(trigger(p)).toHaveCount(0);
    expect(api.seen).toHaveLength(8);
    expect(api.most).toBe(1);
  });

  test("a page takes over from one that was closed while it was sending", async ({
    page,
    context,
  }) => {
    const api = await serve(context);
    api.answer = () => (api.seen.length === 1 ? new Promise(() => {}) : 200);
    const other = await context.newPage();
    for (const p of [page, other]) await p.goto("/outbox.html?api&keep=e2e");
    await pick(other, "Handrails", "Fail");
    await expect.poll(() => api.seen.length).toBe(1);
    for (const p of [page, other]) await expect(trigger(p)).toHaveText("Sending 1 change");
    // Either of the two may have got the turn.
    await api.from?.close();
    await expect.poll(() => api.done.size).toBe(1);
    expect(new Set(api.seen).size).toBe(1);
  });

  test("without storage it says so and still sends", async ({ page, context }) => {
    const api = await serve(context);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await page.goto("/outbox.html?api&keep=e2e");
    await api.offline(true);
    await pick(page, "Handrails", "Fail");
    await trigger(page).click();
    await expect(note(page)).toContainText("Keep this page open until they're sent.");
    const errors = await page.evaluate(
      () => (window as unknown as { outboxLog: { errors: string[] } }).outboxLog.errors,
    );
    expect(errors).toHaveLength(1);
    await api.offline(false);
    await expect.poll(() => api.done.size).toBe(1);
  });

  test("asks before the page is left only with something that isn't kept", async ({
    page,
    context,
  }) => {
    const api = await serve(context);
    const asked: string[] = [];
    page.on("dialog", (d) => {
      asked.push(d.type());
      void d.accept();
    });
    for (const [query, count] of [
      ["warn&keep=e2e", 0],
      ["warn", 1],
    ] as const) {
      await page.goto(`/outbox.html?api&${query}`);
      await api.offline(true);
      await pick(page, "Handrails", "Fail");
      await expect(trigger(page)).toBeVisible();
      await page.reload();
      expect(asked).toHaveLength(count);
      await api.offline(false);
    }
    await expect(trigger(page)).toHaveCount(0);
    await page.reload();
    expect(asked).toHaveLength(1);
  });
});

test.describe("outbox: settling", () => {
  test("a refusal gives its reason, asks in place and can be retried", async ({
    page,
    context,
  }) => {
    const api = await serve(context);
    api.answer = () => 422;
    await page.goto("/outbox.html?api");
    await pick(page, "Handrails", "Fail");
    await expect(trigger(page)).toHaveText("1 change needs you");
    await expect(said(page)).toHaveText("1 change needs you");
    await trigger(page).click();
    await settled(page);
    await expect(rows(page)).toContainText("That was closed yesterday.");
    await button(page, "Discard").click();
    await expect(rows(page)).toContainText("Discard this change?");
    await expect(button(page, "Keep")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button(page, "Discard")).toBeFocused();
    await expect(rows(page)).toContainText("That was closed yesterday.");
    api.answer = () => 200;
    await button(page, "Retry").click();
    await expect.poll(() => api.done.size).toBe(1);
    expect(new Set(api.seen).size).toBe(1);
  });

  test("a discarded change is gone from the page as well", async ({ page, context }) => {
    const api = await serve(context);
    api.answer = () => 422;
    await page.goto("/outbox.html?api");
    await pick(page, "Handrails", "Fail");
    const fail = page.getByRole("group", { name: "Handrails" }).getByRole("button", {
      name: "Fail",
    });
    await expect(fail).toHaveAttribute("aria-pressed", "true");
    await trigger(page).click();
    await settled(page);
    await button(page, "Discard").click();
    await button(page, "Discard").click();
    await expect(rows(page)).toHaveCount(0);
    await expect(panel(page)).toBeFocused();
    await expect(fail).toHaveAttribute("aria-pressed", "false");
    expect(api.done.size).toBe(0);
  });

  test("a conflict opens the edit conflict widget, and what was settled is sent", async ({
    page,
  }) => {
    await page.goto("/outbox.html?state=conflict");
    await trigger(page).click();
    await settled(page);
    await button(page, "Review").click();
    // One after the other, never a dialog on a dialog.
    const dialog = page.getByRole("dialog", { name: "Jonas changed this too" });
    await expect(dialog).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await dialog.getByRole("radio", { name: /^Yours/ }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger(page)).toHaveText("1 change waiting");
    await page.evaluate(() => {
      Reflect.deleteProperty(navigator, "onLine");
      window.dispatchEvent(new Event("online"));
    });
    await expect(trigger(page)).toHaveText("All sent");
    await expect(page.getByLabel("Phone")).toHaveValue("+47 555 0177");
  });
});

test.describe("outbox: the pill", () => {
  test("opens a list beside the page and closes with a press elsewhere", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a phone has a sheet");
    await page.goto("/outbox.html?state=needs");
    await expect(trigger(page)).toHaveText("2 changes need you");
    await trigger(page).click();
    await settled(page);
    await expect(panel(page)).toBeFocused();
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(false);
    const list = await panel(page).boundingBox();
    const pill = await trigger(page).boundingBox();
    expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThan(pill?.y ?? 0);
    await page.getByRole("heading", { name: "Harbour Street 14" }).click();
    await expect(panel(page)).toHaveCount(0);
  });

  test("works from the keyboard and gives focus back", async ({ page, isMobile }) => {
    test.skip(isMobile, "a phone has no Tab key");
    await page.goto("/outbox.html?state=needs");
    await trigger(page).press("Enter");
    await settled(page);
    await expect(panel(page)).toBeFocused();
    for (const name of ["Close", "Retry", "Discard", "Review"]) {
      await page.keyboard.press("Tab");
      await expect(button(page, name).first()).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
  });

  test("the page can be used right beside it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/outbox.html?state=waiting");
    await expect(trigger(page)).toBeVisible();
    const pill = await trigger(page).boundingBox();
    const hit = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest("[data-widgo-ob]"),
      [(pill?.x ?? 0) - 6, (pill?.y ?? 0) + 10] as const,
    );
    expect(hit).toBe(false);
  });

  test("is a modal sheet on a phone, closed by its backdrop", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/outbox.html?state=needs");
    await trigger(page).click();
    await settled(page);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    const box = await panel(page).boundingBox();
    expect([box?.x, box?.width].map((n) => Math.round(n ?? -1))).toEqual([0, 390]);
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);
    await page.mouse.click(200, 60);
    await expect(panel(page)).toHaveCount(0);
  });
});

test.describe("outbox: the bar and inline", () => {
  for (const position of ["bottom", "top"] as const) {
    test(`the bar at the ${position} is as wide as the page and grows in place`, async ({
      page,
    }) => {
      await page.goto(`/outbox.html?variant=bar&position=${position}&state=needs`);
      await expect(trigger(page)).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      const size = await page.evaluate(() => [document.documentElement.clientWidth, innerHeight]);
      const bar = await trigger(page).boundingBox();
      expect(Math.round(bar?.width ?? 0)).toBe(size[0]);
      if (position === "top") expect(Math.round(bar?.y ?? -1)).toBe(0);
      else expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(size[1]);
      await trigger(page).click();
      await settled(page);
      // The list touches the bar, which hasn't moved.
      expect(await trigger(page).boundingBox()).toEqual(bar);
      const list = await panel(page).boundingBox();
      const gap =
        position === "top"
          ? (list?.y ?? 0) - (bar?.y ?? 0) - (bar?.height ?? 0)
          : (bar?.y ?? 0) - (list?.y ?? 0) - (list?.height ?? 0);
      expect(Math.abs(gap)).toBeLessThan(1);
      await expect(panel(page)).toHaveAccessibleName("2 changes need you");
      await trigger(page).click();
      await expect(panel(page)).toHaveCount(0);
    });
  }

  test("inline says how it is going in the host's header", async ({ page, context }) => {
    const api = await serve(context);
    let done = (_: number) => {};
    api.answer = () => new Promise((r) => (done = r));
    await page.goto("/outbox.html?api&variant=inline");
    await expect(trigger(page)).toHaveText("Saved");
    await pick(page, "Handrails", "Fail");
    await expect(trigger(page)).toHaveText("Saving");
    await expect.poll(() => api.seen.length).toBe(1);
    done(200);
    await expect(trigger(page)).toHaveText("Saved");
    await api.offline(true);
    await pick(page, "Handrails", "Pass");
    await expect(trigger(page)).toHaveText("1 waiting");
    await trigger(page).click();
    await expect(rows(page)).toHaveCount(1);
  });
});

test.describe("outbox: media", () => {
  for (const variant of ["pill", "bar"]) {
    test(`reduced motion: the ${variant} fades and nothing travels`, async ({ page, context }) => {
      const api = await serve(context);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        const moved: string[] = [];
        Object.assign(window, { moved });
        document.addEventListener("transitionrun", (e) => moved.push(e.propertyName), true);
      });
      await page.goto(`/outbox.html?api&variant=${variant}`);
      await api.offline(true);
      await pick(page, "Handrails", "Fail");
      await trigger(page).click();
      await settled(page);
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
      await trigger(page).blur();
      await api.offline(false);
      await expect(trigger(page)).toHaveCount(0);
      const moved = await page.evaluate(() => (window as unknown as { moved: string[] }).moved);
      expect(moved).toContain("opacity");
      expect(moved).not.toContain("transform");
    });
  }

  test("forced colours: everything has an edge", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium emulates forced colours");
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/outbox.html?state=needs&open");
    await settled(page);
    const edges = await page
      .locator("[data-widgo-ob] :is(button, [data-widgo-ob-panel], [data-widgo-ob-icon])")
      .evaluateAll((all) => all.map((el) => getComputedStyle(el).borderTopStyle));
    expect(edges.length).toBeGreaterThan(8);
    expect(new Set(edges)).toEqual(new Set(["solid"]));
  });

  test("print: it stays off the paper", async ({ page }) => {
    await page.goto("/outbox.html?state=needs");
    await expect(trigger(page)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(root(page)).toBeHidden();
  });
});
