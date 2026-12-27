import { expect, type Page, test } from "@playwright/test";

const SIZES = [
  [320, 568],
  [390, 844],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1280, 800],
  [2560, 1440],
] as const;
const VARIANTS = ["list", "receipt", "steps"] as const;
/** The usual words, and the worst ones: long labels, a name without a space, right to left. */
const CONTENTS = { usual: "&all", long: "&all&long&dir=rtl" };

const panel = (page: Page) => page.locator("[data-widgo-ct-panel]");

/** What is off the screen, cut short or under something else. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push("the page scrolls sideways");
    const panel = document.querySelector('[data-widgo-ct-panel][data-state="open"]');
    if (!panel) return ["nothing to see yet"];
    if (document.getAnimations().length) return ["still moving"];
    const outer = panel.getBoundingClientRect();
    const modal = panel.matches("dialog");
    if (outer.left < -0.5 || outer.right > root.clientWidth + 0.5)
      out.push("the panel is too wide");
    if (modal && (outer.top < -0.5 || outer.bottom > innerHeight + 0.5)) {
      out.push(`the panel is off the screen: ${[outer.top, outer.bottom]}`);
    }
    const name = (el: Element) =>
      [...el.attributes].find((a) => a.name.startsWith("data-widgo-ct"))?.name ?? el.tagName;
    // The replacements are a row to scroll through, except where they are the step.
    const scrolls = (el: Element) =>
      el.matches("[data-widgo-ct-cards] *") && !el.closest("[data-widgo-ct-step]");
    for (const el of panel.querySelectorAll<HTMLElement>("*")) {
      if (!el.checkVisibility() || el.closest("svg")) continue;
      const style = getComputedStyle(el);
      // What only a screen reader gets.
      if (style.clipPath !== "none") continue;
      const { left, right } = el.getBoundingClientRect();
      if (!scrolls(el) && (left < outer.left - 0.5 || right > outer.right + 0.5)) {
        out.push(`${name(el)} sticks out: ${[left, right]}`);
      }
      const row = el.matches("[data-widgo-ct-cards]") && !el.closest("[data-widgo-ct-step]");
      if (!row && style.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) {
        out.push(`${name(el)} scrolls sideways`);
      }
    }
    const texts = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement as Element;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      const { left, right, width } = range.getBoundingClientRect();
      if (!width || el.closest("[data-widgo-sr]")) continue;
      const box = (scrolls(el) ? el.closest("[data-widgo-ct-card]") : null) ?? panel;
      const edge = box.getBoundingClientRect();
      if (left < edge.left + 7 || right > edge.right - 7) {
        out.push(`the text of ${name(el)} runs out of its box`);
      }
    }
    // Everything to press can be brought into view and isn't under anything there.
    for (const el of panel.querySelectorAll<HTMLElement>("button, a, input")) {
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      // By line, as a long link has more of them than there is room for at once.
      const hits = [...el.getClientRects()].map(({ left, top, width, height }) =>
        document.elementFromPoint(left + width / 2, top + height / 2),
      );
      if (!hits.some((hit) => hit && (el.contains(hit) || el.closest("label")?.contains(hit)))) {
        out.push(`${name(el)} is under ${hits.map((hit) => (hit ? name(hit) : "nothing"))}`);
      }
    }
    return [...new Set(out)];
  });

async function fits(page: Page, state: string) {
  await expect.poll(() => problems(page), state).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Only where things end up matters here, so nothing has to be waited for.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [content, query] of Object.entries(CONTENTS)) {
  for (const variant of VARIANTS) {
    for (const placement of ["dialog", "inline"] as const) {
      test(`cart: ${variant} ${placement} fits every screen, ${content}`, async ({ page }) => {
        test.slow();
        const url = `/cart.html?variant=${variant}&placement=${placement}${query}`;
        const states = variant === "steps" ? ["open", "review"] : ["settled"];
        for (const state of [...states, "chosen", "untold", "again"]) {
          await page.goto(`${url}&state=${state}`);
          await expect(panel(page)).toHaveAttribute("data-state", "open");
          const there = {
            chosen: "input:checked",
            untold: '[data-widgo-ct-total][data-status="failed"]',
            again: "[data-widgo-ct-note] p",
            review: "[data-widgo-ct-review]",
            settled: "[data-widgo-ct-outcome]",
          }[state];
          if (there) await expect(panel(page).locator(there).first()).toBeAttached();
          for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await fits(page, `${state} at ${width}x${height}`);
          }
        }
      });
    }
  }
  test(`cart: an order with nothing left fits every screen, ${content}`, async ({ page }) => {
    await page.goto(`/cart.html?state=empty${query}`);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await fits(page, `empty at ${width}x${height}`);
    }
  });
}

test("cart: every control is at least 44px for a finger", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const small = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-ct] *")].filter(
        (el) => el.matches("button, label, a") && el.checkVisibility(),
      );
      if (!all.length) return ["nothing to press yet"];
      return all
        .map((el) => [el, el.getBoundingClientRect()] as const)
        .filter(([, { width, height }]) => Math.min(width, height) < 43.5)
        .map(([el, { width, height }]) => `${el.textContent}: ${width}x${height}`);
    });
  for (const query of [
    "state=chosen",
    "variant=receipt&state=settled",
    "variant=steps&state=chosen",
    "variant=steps&state=review",
    "state=untold",
    "state=unloaded",
  ]) {
    await page.goto(`/cart.html?${query}`);
    await expect.poll(small, query).toEqual([]);
  }
  await context.close();
});

test("cart: twice the text size cuts nothing off", async ({ page }) => {
  test.slow();
  /** As a browser's text-only zoom does it. */
  const zoom = (spacing: string) =>
    page.evaluate((spacing) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-ct] *")];
      const sizes = all.map((el) => {
        const { fontSize, lineHeight } = getComputedStyle(el);
        return [Number.parseFloat(fontSize) * 2, Number.parseFloat(lineHeight) * 2];
      });
      all.forEach((el, i) => {
        el.style.fontSize = `${sizes[i]?.[0]}px`;
        el.style.lineHeight = `${sizes[i]?.[1]}px`;
        el.style.letterSpacing = spacing;
      });
    }, spacing);
  for (const [width, height] of [SIZES[0], SIZES[3], SIZES[4]]) {
    await page.setViewportSize({ width, height });
    for (const variant of VARIANTS) {
      // The second stands for a system font that is wider than this one's.
      for (const spacing of ["0em", "0.08em"]) {
        for (const state of variant === "steps" ? ["chosen", "review"] : ["chosen"]) {
          await page.goto(`/cart.html?variant=${variant}&state=${state}&all&long`);
          const there = state === "chosen" ? "input:checked" : "[data-widgo-ct-review]";
          await expect(panel(page).locator(there)).toBeAttached();
          await fits(page, `${variant} ${state} at ${width}x${height}`);
          await zoom(spacing);
          await fits(page, `${variant} ${state} zoomed at ${width}x${height}, ${spacing}`);
        }
      }
    }
  }
});

test("cart: what gets focus isn't behind the header or the total", async ({ page }) => {
  for (const [width, height] of [
    [390, 560],
    [800, 500],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/cart.html?state=swap&all");
    await expect(panel(page).getByRole("radio")).toHaveCount(4);
    const covered = () =>
      page.evaluate(() => {
        const panel = document.querySelector("[data-widgo-ct-panel]") as HTMLElement;
        const body = panel.querySelector("[data-widgo-ct-body]") as HTMLElement;
        const scroller = body.scrollHeight > body.clientHeight ? body : panel;
        if (scroller.scrollHeight <= scroller.clientHeight) return ["nothing scrolls"];
        const all = [...body.querySelectorAll<HTMLElement>("button, a, label")];
        return [0, scroller.scrollHeight].flatMap((from) =>
          all.flatMap((el) => {
            scroller.scrollTop = from;
            // As far as Safari and Firefox go for what gets focus.
            el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
            const box = el.getBoundingClientRect();
            const room = scroller.getBoundingClientRect();
            const over = Math.max(room.top - box.top, box.bottom - room.bottom);
            return over > 0.5 ? [`${el.textContent} by ${Math.round(over)}px`] : [];
          }),
        );
      });
    await expect.poll(covered, `${width}x${height}`).toEqual([]);
  }
});

test("cart: a phone gets a sheet on the lower edge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cart.html?state=open");
  await fits(page, "open");
  const box = await panel(page).boundingBox();
  expect(Math.round(box?.x ?? -1)).toBe(0);
  expect(Math.round(box?.width ?? 0)).toBe(390);
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);
});

test("cart: only the middle scrolls while there is room for it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const hidden = (el: Element) => el.scrollHeight - el.clientHeight;
  for (const variant of VARIANTS) {
    await page.goto(`/cart.html?variant=${variant}&state=open&all&many=9`);
    await fits(page, variant);
    if (variant === "steps") {
      // Through to the review, which is the long one.
      while (await page.getByRole("button", { name: "Next" }).count()) {
        await page.getByRole("button", { name: "Next" }).click();
      }
    }
    const body = page.locator("[data-widgo-ct-body]");
    expect(await body.evaluate(hidden), variant).toBeGreaterThan(0);
    // Also with what is hidden for screen readers in it.
    expect(await panel(page).evaluate(hidden), variant).toBe(0);
  }
});

test("cart: the quantity sits on its picture's corner, inside its row", async ({ page }) => {
  for (const dir of ["ltr", "rtl"]) {
    await page.goto(`/cart.html?state=open&all&dir=${dir}`);
    await fits(page, dir);
    const rows = await panel(page)
      .locator("[data-widgo-ct-row]:not([data-fee])")
      .evaluateAll((all) =>
        all.map((el) => {
          const box = (what: string) => (el.querySelector(what) as Element).getBoundingClientRect();
          const [count, picture] = [
            box("[data-widgo-ct-quantity]"),
            box("[data-widgo-ct-image]"),
          ] as const;
          const rtl = getComputedStyle(el).direction === "rtl";
          return {
            below: count.top - el.getBoundingClientRect().top > 1,
            corner: count.top < picture.top && count.bottom > picture.top,
            start: rtl ? count.right > picture.right : count.left < picture.left,
          };
        }),
      );
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row, dir).toEqual({ below: true, corner: true, start: true });
  }
});

test("cart: the answers stand under the name of what they are about", async ({ page }) => {
  for (const variant of ["list", "receipt"]) {
    await page.goto(`/cart.html?state=open&variant=${variant}`);
    await fits(page, variant);
    const off = await panel(page)
      .locator("[data-widgo-ct-row]:has([data-widgo-ct-answers])")
      .evaluateAll((all) =>
        all.map((el) => {
          const left = (what: string) =>
            (el.querySelector(what) as Element).getBoundingClientRect().left;
          return Math.round(left("[data-widgo-ct-answers] button") - left("[data-widgo-ct-name]"));
        }),
      );
    // The last is the delivery, which has no picture to stand beside.
    expect(off, variant).toEqual([0, 0, 0, 0]);
  }
});

test("cart: the replacements scroll from edge to edge of the panel", async ({ page }) => {
  for (const variant of ["list", "receipt"]) {
    await page.goto(`/cart.html?state=swap&variant=${variant}`);
    const cards = page.locator("[data-widgo-ct-cards]");
    await expect(cards).toBeVisible();
    await fits(page, variant);
    const outer = await panel(page).boundingBox();
    const inner = await cards.boundingBox();
    const end = (box: typeof outer) => Math.round((box?.x ?? 0) + (box?.width ?? 0));
    expect(end(inner), variant).toBe(end(outer));
  }
});

test("cart: a changed line of the receipt has its edge at the start", async ({ page }) => {
  for (const dir of ["ltr", "rtl"]) {
    await page.goto(`/cart.html?state=open&variant=receipt&dir=${dir}`);
    await fits(page, dir);
    const off = await panel(page).evaluate((el) => {
      const name = (row: string) =>
        (el.querySelector(`${row} [data-widgo-ct-quantity]`) as Element).getBoundingClientRect();
      const changed = el.querySelector("[data-changed]") as Element;
      const edge = getComputedStyle(changed);
      const rtl = edge.direction === "rtl";
      const side = rtl ? "right" : "left";
      return {
        edge: [edge.borderLeftWidth, edge.borderRightWidth],
        // Its words still line up with those of a line that didn't change.
        words: Math.round(name("[data-changed]")[side] - name("li:not([data-changed])")[side]),
      };
    });
    expect(off).toEqual({ edge: dir === "rtl" ? ["0px", "2px"] : ["2px", "0px"], words: 0 });
  }
});

test("cart: what stands in for a total is on its line", async ({ page }) => {
  await page.goto("/cart.html?state=untold");
  await expect(page.getByText("The total didn't load.")).toBeVisible();
  await fits(page, "untold");
  const top = async (text: string) =>
    (await page.locator("[data-widgo-ct-total]").getByText(text, { exact: true }).boundingBox())?.y;
  expect(await top("The total didn't load.")).toBeCloseTo((await top("Total")) ?? -1, 0);
});

/** Where the tops of these are, as one number if they share a line. */
const tops = async (page: Page, ...names: string[]) => {
  const all = names.map(async (name) => {
    const box = await panel(page).getByRole("button", { name }).boundingBox();
    return Math.round(box?.y ?? -1);
  });
  return [...new Set(await Promise.all(all))];
};

test("cart: the two buttons of an empty order share a line", async ({ page }) => {
  for (const variant of VARIANTS) {
    await page.goto(`/cart.html?state=empty&variant=${variant}`);
    await fits(page, variant);
    const line = await tops(
      page,
      "Back to cart",
      variant === "steps" ? "Next" : "Back to the shop",
    );
    expect(line, variant).toHaveLength(1);
  }
});

test("cart: a replacement doesn't look sold out like what it replaces", async ({ page }) => {
  for (const variant of VARIANTS) {
    await page.goto(`/cart.html?state=swap&variant=${variant}`);
    const color = (el: Element) => getComputedStyle(el).color;
    const row = page.locator("[data-widgo-ct-row][data-out]");
    const usual = await panel(page).evaluate(color);
    const card = row.locator("[data-widgo-ct-card]").getByText("Stoneware jug");
    expect(await card.evaluate(color), variant).toBe(usual);
    expect(await row.getByText("Ribbed vase").first().evaluate(color), variant).not.toBe(usual);
  }
});

test("cart: what a phone can do about a swap shares a line", async ({ browser, baseURL }) => {
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const page = await phone.newPage();
  for (const placement of ["dialog", "inline"]) {
    await page.goto(`/cart.html?state=chosen&placement=${placement}`);
    await expect(page.getByText("Swapped for Stoneware jug")).toBeVisible();
    await fits(page, placement);
    const line = await tops(page, "Undo, Ribbed vase", "Swap, Ribbed vase");
    expect(line, placement).toHaveLength(1);
  }
  await phone.close();
});

test("cart: a message goes from edge to edge, so what scrolls by ends at it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cart.html?state=again");
  const note = page.locator("[data-widgo-ct-note] p");
  await expect(note).toBeVisible();
  const width = (el: Element) => el.clientWidth;
  expect(await note.evaluate(width)).toBe(await panel(page).evaluate(width));
});

test("cart: the dot of a chosen radio is in its middle", async ({ page }) => {
  await page.goto("/cart.html?state=chosen");
  const input = page.locator("[data-widgo-ct-card] input:checked");
  await expect(input).toBeVisible();
  const dot = await input.evaluate((el) => {
    const { width, height, borderLeftWidth, boxSizing } = getComputedStyle(el, "::before");
    const border = boxSizing === "border-box" ? 0 : 2 * Number.parseFloat(borderLeftWidth);
    return {
      wide: Number.parseFloat(width) + border,
      high: Number.parseFloat(height) + border,
      room: el.clientWidth,
    };
  });
  // A dot bigger than the radio starts at its edge rather than in its middle.
  expect(dot.wide).toBe(dot.high);
  expect(dot.wide).toBeLessThanOrEqual(dot.room);
});
