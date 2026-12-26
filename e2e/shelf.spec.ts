import { type CDPSession, expect, type Page, test } from "@playwright/test";

const VARIANTS = ["tray", "stack", "bar", "edge", "zone"] as const;
type Variant = (typeof VARIANTS)[number];
type Point = { x: number; y: number };

const root = (page: Page) => page.locator("[data-widgo-sh]");
const shelf = (page: Page) => page.getByRole("region", { name: "Your shelf" });
const ghost = (page: Page) => page.locator("[data-widgo-sh-ghost]");
const panel = (page: Page) => page.locator("[data-widgo-sh-panel]");
const opener = (page: Page) => page.locator("[data-widgo-sh-shelf] > button");
const card = (page: Page, id: string) => page.getByTestId(id);
const said = (page: Page) => page.locator("[data-widgo-sh] > [aria-live]");
const log = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { shelfLog: { changes: string[]; compared: string[] } }).shelfLog,
  );
const stored = (page: Page) =>
  page.evaluate(() =>
    (JSON.parse(localStorage.getItem("halden-shelf") ?? "[]") as { id: string }[])
      .map((e) => e.id)
      .join(),
  );

/** Waits for the compare view's open transition to finish, so measurements don't race. */
async function settled(page: Page) {
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => document.getAnimations().length === 0)).toBe(true);
}

const picture = (page: Page, id: string): Promise<Point> =>
  card(page, id)
    .locator("img")
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

/** Somewhere on the shelf once it is out: its corner, its side, or the middle of the bottom edge. */
function spot(page: Page, variant: Variant): Point {
  const { width, height } = page.viewportSize() as { width: number; height: number };
  if (variant === "stack") return { x: width - 60, y: height - 60 };
  if (variant === "edge") return { x: width - 40, y: height / 2 };
  return { x: width / 2, y: height - 40 };
}

/** Presses on an item's picture and moves just enough to pick it up. */
async function pickUp(page: Page, id: string) {
  // On a phone the shelf stands over the second row until the page is scrolled.
  await card(page, id)
    .locator("img")
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const { x, y } = await picture(page, id);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y + 6, { steps: 3 });
  await expect(ghost(page)).toHaveAttribute("data-phase", "drag");
}

async function dragOver(page: Page, id: string, variant: Variant) {
  await pickUp(page, id);
  const { x, y } = spot(page, variant);
  await page.mouse.move(x, y, { steps: 12 });
  await expect(root(page)).toHaveAttribute("data-over", "");
}

for (const variant of VARIANTS) {
  test.describe(`shelf: ${variant}`, () => {
    test("stays off the page until a drag, and keeps what is dropped on it", async ({ page }) => {
      await page.goto(`/shelf.html?reset&variant=${variant}`);
      await expect(page.getByRole("heading", { name: "Laptops" })).toBeVisible();
      await expect(shelf(page)).toBeHidden();

      await dragOver(page, "aria", variant);
      await expect(card(page, "aria")).toHaveAttribute("data-dragging", "");
      await page.mouse.up();
      // Kept at the drop, not at the end of the flight.
      expect(await stored(page)).toBe("aria");
      await expect(said(page)).toHaveText("Aria 13 kept. 1 of 4.");
      await expect(ghost(page)).toHaveCount(0);
      await expect(shelf(page)).toBeVisible();
      await expect(
        card(page, "aria").getByRole("button", { name: "Kept Aria 13" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect((await log(page)).changes).toEqual(["aria"]);
    });

    test("dropped outside, it goes back and nothing changes", async ({ page }) => {
      await page.goto(`/shelf.html?reset&variant=${variant}`);
      await pickUp(page, "aria");
      await page.mouse.move(30, 40, { steps: 6 });
      await expect(root(page)).not.toHaveAttribute("data-over");
      await page.mouse.up();
      await expect(ghost(page)).toHaveCount(0);
      expect(await stored(page)).toBe("");
      await expect(shelf(page)).toBeHidden();
      await expect(card(page, "aria")).not.toHaveAttribute("data-dragging");
    });
  });
}

test.describe("shelf: landing", () => {
  // `zone` has no thumbnail to land on: its ghost disappears into the pill.
  for (const variant of ["tray", "stack", "bar", "edge"] as const) {
    test(`${variant}: the flight ends exactly on the new thumbnail`, async ({ page }) => {
      await page.goto(`/shelf.html?keep=1&variant=${variant}`);
      await page.evaluate(() => {
        const middle = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
        };
        // A browser starved of frames ends the flight late, and the fallback for a missed
        // `transitionend` would take the ghost away before there is an end to measure.
        const later = window.setTimeout.bind(window);
        window.setTimeout = ((fn: () => void, ms?: number) =>
          later(fn, ms === 400 ? 4000 : ms)) as typeof window.setTimeout;
        // The last frame of the flight: afterwards the next slot opens, and the shelf makes room.
        document.addEventListener(
          "transitionend",
          (e) => {
            const el = e.target as HTMLElement;
            if (e.propertyName !== "transform" || !el.matches("[data-widgo-sh-ghost]")) return;
            // The picture, since a standing card also has a foot behind the lip.
            const thumb = document.querySelector("[data-new] [data-widgo-sh-image]") as Element;
            Object.assign(window, {
              flight: {
                // drawn, not laid out: it lands on the size the pop starts from
                ghost: middle(el.firstElementChild as Element),
                thumb: middle(thumb),
              },
            });
          },
          true,
        );
      });
      await dragOver(page, "birch", variant);
      // The flight aims at where the thumbnail rests, so the shelf has to be all the way out.
      await shelf(page).evaluate((el) =>
        Promise.allSettled(el.getAnimations().map((a) => a.finished)),
      );
      await page.mouse.up();
      await expect(ghost(page)).toHaveCount(0);
      const { ghost: flown, thumb } = await page.evaluate(
        () =>
          (window as unknown as { flight: Record<"ghost" | "thumb", Point & { w: number }> })
            .flight,
      );
      expect(Math.abs(flown.x - thumb.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(flown.y - thumb.y)).toBeLessThanOrEqual(1);
      // A fanned thumbnail is turned, which makes its box wider than itself.
      if (variant !== "stack") expect(Math.abs(flown.w - thumb.w)).toBeLessThanOrEqual(1);
    });
  }

  test("a kept item sets off from its own card", async ({ page }) => {
    await page.goto("/shelf.html?keep=1");
    await page.evaluate(() => {
      new MutationObserver((_, seen) => {
        const el = document.querySelector("[data-widgo-sh-ghost]");
        if (!el) return;
        seen.disconnect();
        const r = el.getBoundingClientRect();
        const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        Object.assign(window, { from });
      }).observe(document.body, { childList: true, subtree: true });
    });
    const box = await card(page, "birch").boundingBox();
    await page.getByRole("button", { name: "Keep Birch 14" }).click();
    await expect(ghost(page)).toHaveCount(0);
    const from = await page.evaluate(() => (window as unknown as { from: Point }).from);
    expect(Math.abs(from.x - (box?.x ?? 0) - (box?.width ?? 0) / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(from.y - (box?.y ?? 0) - (box?.height ?? 0) / 2)).toBeLessThanOrEqual(1);
  });
});

test.describe("shelf: making room", () => {
  const middles = (page: Page) =>
    page.locator("[data-widgo-sh-thumb]").evaluateAll((all) =>
      all.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }),
    );

  for (const dir of ["ltr", "rtl"]) {
    test(`${dir}: an item held between two parts them, and stays there`, async ({ page }) => {
      await page.goto(`/shelf.html?keep=2&dir=${dir}`);
      const [a, b] = (await middles(page)) as [Point, Point];
      expect(Math.sign(b.x - a.x)).toBe(dir === "ltr" ? 1 : -1);
      await pickUp(page, "cobalt");
      await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 12 });
      const gap = page.locator("[data-widgo-sh-slot][data-gap]");
      await expect(gap).toHaveCount(1);
      // Where the second one stood, which has moved on by a whole place.
      await expect
        .poll(async () => {
          const box = await gap.boundingBox();
          const [first, second] = (await middles(page)) as [Point, Point];
          const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
          return Math.min(Math.abs(x - first.x), Math.abs(second.x - x)) > 40;
        })
        .toBe(true);
      await page.mouse.up();
      expect(await stored(page)).toBe("aria,cobalt,birch");
      await expect(ghost(page)).toHaveCount(0);
      await expect(shelf(page).getByRole("img")).toHaveCount(3);
    });
  }

  test("leaving the shelf again closes the gap", async ({ page }) => {
    await page.goto("/shelf.html?keep=2");
    await dragOver(page, "cobalt", "tray");
    await expect(page.locator("[data-gap]")).toHaveCount(1);
    await page.mouse.move(30, 40, { steps: 6 });
    await expect(page.locator("[data-gap]")).toHaveCount(0);
    await page.mouse.up();
    expect(await stored(page)).toBe("aria,birch");
  });
});

test.describe("shelf: drop area", () => {
  /** Its colours as numbers, and how far its outline stands out from its fill. */
  const look = (page: Page) =>
    page.locator("[data-widgo-sh-outline]").evaluate((el) => {
      const rgb = (color: string) => {
        const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const light = (c: number[]) => {
        const [r = 0, g = 0, b = 0] = c.map((v) =>
          v <= 10.31 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
      };
      const { backgroundColor, color } = getComputedStyle(el);
      const fill = rgb(backgroundColor);
      const line = rgb(color);
      const [a, b] = [light(fill), light(line)];
      return { fill, line, contrast: Math.max(a, b) / Math.min(a, b) };
    });
  const area = (page: Page) => page.locator("[data-widgo-sh-drop]");
  /** The opacity of the outline, the icon, the words and the count. */
  const seen = (page: Page) =>
    area(page)
      .locator("> *")
      .evaluateAll((all) => all.map((el) => Number(getComputedStyle(el).opacity)));
  const still = (page: Page) =>
    expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  /** Holds the item over the area's end, clear of everything written on it. */
  async function holdAtTheEnd(page: Page) {
    const box = (await area(page).boundingBox()) as { x: number; y: number; height: number };
    await page.mouse.move(box.x + 16, box.y + box.height / 2, { steps: 8 });
    await expect(root(page)).toHaveAttribute("data-over", "");
  }

  for (const theme of ["light", "dark"]) {
    test(`${theme}: grey, with an outline that can be seen, and it answers`, async ({ page }) => {
      await page.goto(`/shelf.html?keep=1&variant=zone&theme=${theme}`);
      await pickUp(page, "birch");
      await expect(area(page).getByText("Drop here to keep it")).toBeVisible();
      await expect(area(page).getByText("1 of 4 kept")).toBeVisible();
      await still(page);
      const rest = await look(page);
      expect(rest.contrast).toBeGreaterThanOrEqual(3);
      expect(Math.max(...rest.fill) - Math.min(...rest.fill)).toBeLessThanOrEqual(6);

      await holdAtTheEnd(page);
      await expect.poll(async () => (await look(page)).fill).not.toEqual(rest.fill);
      await still(page);
      const held = await look(page);
      expect(held.line).not.toEqual(rest.line);
      expect(held.contrast).toBeGreaterThanOrEqual(3);
      expect(await seen(page)).toEqual([1, 1, 1, 1]);
      await page.mouse.up();
      expect(await stored(page)).toBe("aria,birch");
    });
  }

  test("what it says gives way to the item held over it", async ({ page }) => {
    await page.goto("/shelf.html?keep=1&variant=zone");
    await pickUp(page, "birch");
    const words = area(page).getByText("Drop here to keep it");
    await expect(words).toBeVisible();
    await still(page);
    const box = (await words.boundingBox()) as { x: number; y: number };
    await page.mouse.move(box.x + 30, box.y + 10, { steps: 8 });
    await expect.poll(async () => (await seen(page))[2]).toBe(0);
    expect((await seen(page))[0]).toBe(1);
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });

  test("full, it doesn't look as if it would take the item", async ({ page }) => {
    await page.goto("/shelf.html?keep=4&variant=zone");
    await pickUp(page, "aria");
    await expect(area(page).getByText("The shelf is full.")).toBeVisible();
    await still(page);
    const rest = await look(page);
    await holdAtTheEnd(page);
    await page.waitForTimeout(250);
    expect(await look(page)).toEqual(rest);
    await expect(area(page).locator("svg").nth(1)).toHaveCSS("transform", "none");
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });
});

test.describe("shelf: throwing", () => {
  /** Pulls an item towards the shelf and stops well short of where a drop counts. */
  async function pull(page: Page) {
    await page.goto("/shelf.html?keep=1");
    const box = await shelf(page).boundingBox();
    const to = { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) - 120 };
    await pickUp(page, "birch");
    await page.mouse.move(to.x, to.y - 200);
    await page.waitForTimeout(120);
    // Not one by one: a busy machine would take longer over each than a hand does.
    const sent: Promise<unknown>[] = [];
    for (let i = 1; i <= 5; i++) {
      sent.push(page.mouse.move(to.x, to.y - 200 + 40 * i));
      await page.waitForTimeout(10);
    }
    return sent;
  }

  test("thrown at the shelf, an item is kept", async ({ page }) => {
    const sent = await pull(page);
    await Promise.all([...sent, page.mouse.up()]);
    expect(await stored(page)).toBe("aria,birch");
    await expect(ghost(page)).toHaveCount(0);
  });

  test("held still first, it goes back", async ({ page }) => {
    await Promise.all(await pull(page));
    await page.waitForTimeout(150);
    await expect(root(page)).not.toHaveAttribute("data-over");
    await page.mouse.up();
    expect(await stored(page)).toBe("aria");
    await expect(ghost(page)).toHaveCount(0);
  });
});

test.describe("shelf", () => {
  test("Esc during a drag puts the item back", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    await dragOver(page, "aria", "tray");
    await page.keyboard.press("Escape");
    await expect(ghost(page)).toHaveCount(0);
    await page.mouse.up();
    expect(await stored(page)).toBe("");
    expect(new URL(page.url()).hash).toBe("");
  });

  test("the click that ends a drag opens nothing; a plain click still does", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    // Released over the link it started on, which is where a browser fires a click.
    await pickUp(page, "aria");
    await page.mouse.up();
    await expect(ghost(page)).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
    const { x, y } = await picture(page, "aria");
    await page.mouse.click(x, y);
    await expect.poll(() => new URL(page.url()).hash).toBe("#aria");
  });

  test("Keep does the same as a drag, and a reload keeps it", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    await page.getByRole("button", { name: "Keep Aria 13" }).click();
    await page.getByRole("button", { name: "Keep Birch 14" }).click();
    await expect(shelf(page).getByText("2 kept")).toBeVisible();
    await page.goto("/shelf.html");
    await expect(shelf(page).getByText("2 kept")).toBeVisible();
    // What was already there is not a change.
    expect((await log(page)).changes).toEqual([]);
    await page.getByRole("button", { name: "Kept Birch 14" }).click();
    await expect(said(page)).toHaveText("Birch 14 removed.");
    expect(await stored(page)).toBe("aria");
  });

  test("a full shelf says so and keeps what it had", async ({ page }) => {
    await page.goto("/shelf.html?keep=4");
    await page.getByRole("button", { name: "Keep Elm 15" }).click();
    await expect(said(page)).toHaveText("The shelf is full.");
    await expect(shelf(page)).toHaveAttribute("data-shake", /^[ab]$/);
    expect(await stored(page)).toBe("aria,birch,cobalt,dune");
  });

  test("removing the last one takes the shelf off the page again", async ({ page }) => {
    await page.goto("/shelf.html?keep=1");
    await shelf(page).getByRole("listitem").first().hover();
    await shelf(page).getByRole("button", { name: "Remove Aria 13" }).click();
    await expect(shelf(page)).toBeHidden();
    expect(await stored(page)).toBe("");
  });

  test("stack and zone: a press opens the list; Esc and a press outside close it", async ({
    page,
  }) => {
    for (const variant of ["stack", "zone"]) {
      await page.goto(`/shelf.html?keep=2&variant=${variant}`);
      const row = shelf(page).getByRole("link", { name: "Birch 14" });
      await expect(opener(page)).toHaveAccessibleName("Your shelf, 2 kept");
      await expect(row).toBeHidden();
      await opener(page).click();
      await expect(row).toBeVisible();
      await expect(opener(page)).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(row).toBeHidden();
      await opener(page).click();
      await expect(row).toBeVisible();
      await page.mouse.click(5, 5);
      await expect(row).toBeHidden();
    }
  });

  test("edge: a mouse resting on it opens it, focus alone doesn't", async ({ page, isMobile }) => {
    test.skip(isMobile, "a finger can't rest on it");
    await page.goto("/shelf.html?keep=2&variant=edge");
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
    await opener(page).focus();
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
    await opener(page).hover();
    await expect(opener(page)).toHaveAttribute("aria-expanded", "true");
    await expect(shelf(page).getByRole("button", { name: "Compare" })).toBeVisible();
    await page.mouse.move(200, 200);
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("position: start puts stack and edge on the other side, and RTL mirrors that", async ({
    page,
  }) => {
    const middle = () =>
      opener(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (r.left + r.width / 2) / document.documentElement.clientWidth;
      });
    for (const variant of ["stack", "edge"]) {
      await page.goto(`/shelf.html?keep=2&variant=${variant}`);
      await expect.poll(middle).toBeGreaterThan(0.75);
      await page.goto(`/shelf.html?keep=2&variant=${variant}&position=start`);
      await expect.poll(middle).toBeLessThan(0.25);
      await page.goto(`/shelf.html?keep=2&variant=${variant}&dir=rtl`);
      await expect.poll(middle).toBeLessThan(0.25);
    }
  });

  test("nothing overflows a small screen", async ({ page }) => {
    for (const [width, variant] of [320, 390].flatMap((w) =>
      VARIANTS.map((v) => [w, v] as const),
    )) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(`/shelf.html?keep=4&variant=${variant}`);
      await expect(shelf(page)).toBeVisible();
      const { wide, left, right } = await shelf(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const page = document.documentElement;
        return { wide: page.scrollWidth - page.clientWidth, left: r.left, right: r.right };
      });
      expect(wide, variant).toBe(0);
      expect(left, variant).toBeGreaterThanOrEqual(0);
      // The edge's column waits past the side it slides in from.
      if (variant !== "edge") expect(right, variant).toBeLessThanOrEqual(width);
    }
  });

  test("on a narrow screen every card and its button can be reached whole", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/shelf.html?keep=4");
    for (const name of ["Aria 13", "Birch 14", "Cobalt 16 Studio", "Dune 13"]) {
      const button = shelf(page).getByRole("button", { name: `Remove ${name}` });
      await button.focus();
      await expect(shelf(page).getByText(name)).toBeVisible();
      const clear = await button.evaluate((el) => {
        const row = (el.closest("[data-widgo-sh-thumbs]") as Element).getBoundingClientRect();
        const r = el.getBoundingClientRect();
        // The ring's 2px and its offset have to fit as well.
        return Math.min(r.left - row.left, row.right - r.right, r.top - row.top);
      });
      expect(clear, name).toBeGreaterThanOrEqual(4);
    }
  });
});

test.describe("shelf: compare", () => {
  test("needs two, and says so", async ({ page }) => {
    await page.goto("/shelf.html?keep=1");
    const compare = shelf(page).getByRole("button", { name: "Compare" });
    await expect(compare).toHaveAttribute("aria-disabled", "true");
    // Playwright waits for an enabled button; a visitor's press still arrives.
    await compare.click({ force: true });
    await expect(said(page)).toHaveText("Pick 2 to 4 to compare");
    await expect(panel(page)).not.toHaveAttribute("open");
  });

  test("cards: rows line up across the columns; Esc closes it and focus returns", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/shelf.html?keep=3");
    const compare = shelf(page).getByRole("button", { name: "Compare" });
    await compare.click();
    await expect(page.getByRole("dialog", { name: "Compare" })).toBeVisible();
    await settled(page);
    expect((await log(page)).compared).toEqual(["aria,birch,cobalt"]);
    expect(await panel(page).evaluate((el) => el.matches(":modal"))).toBe(true);
    await expect(panel(page).getByRole("heading", { level: 3 })).toHaveText([
      "Aria 13",
      "Birch 14",
      "Cobalt 16 Studio",
    ]);
    const tops = await panel(page).evaluate((el) =>
      [...el.querySelectorAll("[data-widgo-sh-card]")].map((c) =>
        [...c.querySelectorAll("dl > div")].map((d) => Math.round(d.getBoundingClientRect().top)),
      ),
    );
    expect(tops).toHaveLength(3);
    expect(tops[0]).toHaveLength(6);
    expect(tops[1]).toEqual(tops[0]);
    expect(tops[2]).toEqual(tops[0]);
    // The first three have the same wireless and warranty, and nothing else in common.
    const first = panel(page).locator("[data-widgo-sh-card]").first();
    await expect(first.locator("[data-differs]")).toHaveCount(4);
    await expect(first.locator("[data-differs]").first()).toContainText("Differs");
    const only = panel(page).getByRole("button", { name: "Only differences" });
    await only.click();
    await expect(only).toHaveAttribute("aria-pressed", "true");
    await expect(first.locator("dl > div")).toHaveCount(4);
    await expect(first.getByText("Wi-Fi 7")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");
    if (!isMobile) await expect(compare).toBeFocused();
  });

  test("grows out of the shelf for a press, and is just there for a key", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a small screen has a sheet, which slides up from the edge");
    await page.goto("/shelf.html?keep=3");
    const compare = shelf(page).getByRole("button", { name: "Compare" });
    await compare.click();
    await settled(page);
    const off = await panel(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = (
        document.querySelector("[data-widgo-sh-shelf]") as Element
      ).getBoundingClientRect();
      const [x = 0, y = 0] = getComputedStyle(el).transformOrigin.split(" ").map(Number.parseFloat);
      return [r.left + x - s.left - s.width / 2, r.top + y - s.top - s.height / 2];
    });
    for (const by of off) expect(Math.abs(by)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(panel(page)).not.toHaveAttribute("open");

    await compare.focus();
    await page.evaluate(() => {
      Object.assign(window, { ran: 0 });
      const count = (e: Event) => {
        const el = e.target as Element;
        if (el.matches("[data-widgo-sh-panel]")) (window as unknown as { ran: number }).ran++;
      };
      document.addEventListener("transitionrun", count, true);
    });
    await page.keyboard.press("Enter");
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect(panel(page)).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => (window as unknown as { ran: number }).ran)).toBe(0);
  });

  test("table: the first column stays while the rest scrolls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto("/shelf.html?keep=4&compare=table");
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    await settled(page);
    await expect(page.getByRole("columnheader", { name: "Aria 13" })).toBeVisible();
    const row = page.getByRole("rowheader", { name: "Price" });
    const before = (await row.boundingBox())?.x;
    const scrolled = await panel(page)
      .locator("[data-widgo-sh-scroll]")
      .evaluate((el) => {
        el.scrollLeft = 200;
        return el.scrollLeft;
      });
    expect(scrolled).toBeGreaterThan(50);
    expect((await row.boundingBox())?.x).toBe(before);
  });

  test("a bottom sheet on a small screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto("/shelf.html?keep=2");
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    await settled(page);
    await expect(root(page)).toHaveAttribute("data-fullscreen", "");
    const box = await panel(page).boundingBox();
    expect(Math.round(box?.x ?? -1)).toBe(0);
    expect(Math.round(box?.width ?? 0)).toBe(390);
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(760);
  });

  test("removing from it keeps it open until the last one goes", async ({ page }) => {
    await page.goto("/shelf.html?keep=2");
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    await settled(page);
    await panel(page).getByRole("button", { name: "Remove Aria 13" }).click();
    await expect(panel(page)).toHaveAttribute("open", "");
    await expect(panel(page).getByRole("button", { name: "Remove Birch 14" })).toBeFocused();
    await panel(page).getByRole("button", { name: "Remove Birch 14" }).click();
    await expect(panel(page)).not.toHaveAttribute("open");
    await expect(shelf(page)).toBeHidden();
  });

  test("compare={false} leaves the view to the host", async ({ page }) => {
    await page.goto("/shelf.html?keep=2&compare=false");
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    expect((await log(page)).compared).toEqual(["aria,birch"]);
    await expect(panel(page)).toHaveCount(0);
  });
});

test.describe("shelf: sharing", () => {
  test("a shared link opens beside the visitor's own shelf, which it never replaces", async ({
    page,
  }) => {
    await page.goto("/shelf.html?keep=1");
    await expect(shelf(page).getByText("1 kept")).toBeVisible();
    await page.goto("/shelf.html?shelf=dune,elm");
    await expect(page.getByRole("dialog", { name: "Shared with you" })).toBeVisible();
    await settled(page);
    await expect(panel(page).getByRole("heading", { level: 3 })).toHaveText(["Dune 13", "Elm 15"]);
    expect(await stored(page)).toBe("aria");
    await panel(page).getByRole("button", { name: "Keep these" }).click();
    await expect(panel(page)).not.toHaveAttribute("open");
    expect(await stored(page)).toBe("aria,dune,elm");
    // Gone from the address, so a reload doesn't open it again.
    expect(new URL(page.url()).searchParams.has("shelf")).toBe(false);
  });

  test("Copy link copies one that opens the same items", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/shelf.html?keep=2&share");
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    await settled(page);
    await panel(page).getByRole("button", { name: "Copy link" }).click();
    await expect(panel(page).getByRole("button", { name: "Link copied" })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).searchParams.get("shelf")).toBe("aria,birch");
  });
});

test.describe("shelf: touch", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
  // Playwright can only tap; Chromium's own protocol sends real touches, scrolling included.
  test.skip(({ browserName }) => browserName !== "chromium", "needs Chromium's touch input");

  const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", p?: Point) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });

  async function slide(cdp: CDPSession, page: Page, from: Point, to: Point) {
    for (let i = 1; i <= 10; i++) {
      await touch(cdp, "touchMove", {
        x: from.x + ((to.x - from.x) * i) / 10,
        y: from.y + ((to.y - from.y) * i) / 10,
      });
      await page.waitForTimeout(16);
    }
  }

  test("a swipe on an item scrolls the page and picks up nothing", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    const cdp = await page.context().newCDPSession(page);
    const from = await picture(page, "aria");
    await touch(cdp, "touchStart", from);
    await slide(cdp, page, from, { x: from.x, y: from.y - 200 });
    await expect(ghost(page)).toHaveCount(0);
    await touch(cdp, "touchEnd");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect(await stored(page)).toBe("");
  });

  test("a hold picks it up, the page stays still, and the drop keeps it", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    const cdp = await page.context().newCDPSession(page);
    const from = await picture(page, "aria");
    await touch(cdp, "touchStart", from);
    await expect(ghost(page)).toHaveAttribute("data-phase", "drag");
    await slide(cdp, page, from, spot(page, "tray"));
    await expect(root(page)).toHaveAttribute("data-over", "");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await touch(cdp, "touchEnd");
    expect(await stored(page)).toBe("aria");
    await expect(ghost(page)).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
  });

  test("a finger can throw it too", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    const cdp = await page.context().newCDPSession(page);
    const from = await picture(page, "aria");
    await touch(cdp, "touchStart", from);
    await expect(ghost(page)).toHaveAttribute("data-phase", "drag");
    await slide(cdp, page, from, { x: 195, y: 300 });
    // Not one by one: waiting for each to be handled takes longer than a finger does.
    const sent: Promise<unknown>[] = [];
    for (let y = 340; y <= 500; y += 40) {
      sent.push(touch(cdp, "touchMove", { x: 195, y }));
      await page.waitForTimeout(16);
    }
    await Promise.all([...sent, touch(cdp, "touchEnd")]);
    expect(await stored(page)).toBe("aria");
    await expect(ghost(page)).toHaveCount(0);
  });
});

test.describe("shelf: reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("a drag still keeps the item, without a flight", async ({ page }) => {
    await page.goto("/shelf.html?reset");
    await dragOver(page, "aria", "tray");
    await page.mouse.up();
    await expect(ghost(page)).toHaveCount(0);
    expect(await stored(page)).toBe("aria");
    await expect(shelf(page).getByRole("img", { name: "Aria 13" })).toBeVisible();
  });

  test("nothing travels while it parts, lands and compares", async ({ page }) => {
    await page.goto("/shelf.html?keep=2");
    await page.evaluate(() => {
      const moved = new Set<string>();
      Object.assign(window, { moved });
      const look = () => {
        for (const a of document.getAnimations()) {
          for (const k of (a.effect as KeyframeEffect).getKeyframes()) {
            for (const p of ["transform", "translate", "scale", "rotate"]) if (p in k) moved.add(p);
          }
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await dragOver(page, "cobalt", "tray");
    await page.mouse.up();
    await expect(ghost(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    await shelf(page).getByRole("button", { name: "Compare" }).click();
    await settled(page);
    const moved = await page.evaluate(() => [
      ...(window as unknown as { moved: Set<string> }).moved,
    ]);
    expect(moved).toEqual([]);
  });
});
