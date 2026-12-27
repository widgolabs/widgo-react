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
const VARIANTS = ["sides", "swap", "steps"] as const;
/** The usual words, and the worst ones: long labels, values without a space, right to left. */
const CONTENTS = { usual: "", long: "&long&dir=rtl" };

const panel = (page: Page) => page.locator("[data-widgo-cf-panel]");

/** What is off the screen, cut short or under something else. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push("the page scrolls sideways");
    const panel = document.querySelector('[data-widgo-cf-panel][data-state="open"]');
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
      [...el.attributes].find((a) => a.name.startsWith("data-widgo-cf"))?.name ?? el.tagName;
    for (const el of panel.querySelectorAll<HTMLElement>("*")) {
      if (!el.checkVisibility() || el.closest("[data-widgo-cf-menu], svg")) continue;
      const style = getComputedStyle(el);
      // What only a screen reader gets.
      if (style.clipPath !== "none") continue;
      const { left, right } = el.getBoundingClientRect();
      if (left < outer.left - 0.5 || right > outer.right + 0.5) {
        out.push(`${name(el)} sticks out: ${[left, right]}`);
      }
      if (style.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) {
        out.push(`${name(el)} scrolls sideways`);
      }
    }
    const texts = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement as Element;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      const { left, right, width } = range.getBoundingClientRect();
      if (!width || el.closest("[data-widgo-sr], [data-widgo-cf-menu]")) continue;
      if (getComputedStyle(el).clipPath !== "none") continue;
      if (left < outer.left + 7 || right > outer.right - 7) {
        out.push(`the text of ${name(el)} runs out of its box`);
      }
    }
    // Everything to press can be brought into view and isn't under anything there.
    const press = "button, summary, input, textarea, [data-widgo-cf-choice]";
    for (const el of panel.querySelectorAll<HTMLElement>(press)) {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const { left, top, width, height } = el.getBoundingClientRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      if (!hit || !(el.contains(hit) || el.closest("label")?.contains(hit))) {
        out.push(`${name(el)} is under ${hit ? name(hit) : "nothing"}`);
      }
    }
    return [...new Set(out)];
  });

async function fits(page: Page, state: string) {
  // The page presses its way into some states, which takes a slow machine a second a step.
  await expect.poll(() => problems(page), { message: state, timeout: 15_000 }).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Only where things end up matters here, so nothing has to be waited for.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [content, query] of Object.entries(CONTENTS)) {
  for (const variant of VARIANTS) {
    for (const placement of ["dialog", "inline"] as const) {
      test(`conflict: ${variant} ${placement} fits every screen, ${content}`, async ({ page }) => {
        test.slow();
        const url = `/conflict.html?variant=${variant}&placement=${placement}${query}`;
        const states = {
          sides: ["other", "combined"],
          swap: ["open", "other"],
          steps: ["other", "review"],
        }[variant];
        for (const state of [...states, "again"]) {
          await page.goto(`${url}&state=${state}`);
          await expect(panel(page)).toHaveAttribute("data-state", "open");
          for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await fits(page, `${state} at ${width}x${height}`);
          }
        }
      });
    }
  }
  test(`conflict: a deleted record fits every screen, ${content}`, async ({ page }) => {
    await page.goto(`/conflict.html?state=deleted${query}`);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await fits(page, `deleted at ${width}x${height}`);
    }
  });
}

test("conflict: the menu stays on the screen, whatever its button is near", async ({ page }) => {
  test.slow();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const query of Object.values(CONTENTS)) {
      await page.goto(`/conflict.html?variant=swap&state=open${query}`);
      // It takes the focus as it opens, from a button that was pressed before that.
      await expect(panel(page)).toHaveAttribute("data-state", "open");
      await expect(panel(page)).toBeFocused();
      const buttons = page.locator("[data-widgo-cf-swap]");
      await expect(buttons).toHaveCount(3);
      for (let i = 0; i < 3; i++) {
        const button = buttons.nth(i);
        await button.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        // The scroll it takes to get there would close the menu.
        await page.waitForTimeout(100);
        await button.press("Enter");
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        const box = await menu.evaluate((el) => {
          const { left, top, right, bottom } = el.getBoundingClientRect();
          const wide = el.scrollWidth > el.clientWidth;
          return { left, top, right: innerWidth - right, bottom: innerHeight - bottom, wide };
        });
        const where = `${width}x${height} ${query} ${i}: ${JSON.stringify(box)}`;
        for (const side of ["left", "top", "right", "bottom"] as const) {
          expect(box[side], `${side} at ${where}`).toBeGreaterThanOrEqual(7);
        }
        expect(box.wide, where).toBe(false);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
      }
    }
  }
});

test("conflict: every control is at least 44px for a finger", async ({ browser, baseURL }) => {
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
      const press = "button, summary, label, [data-widgo-cf-write]";
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-cf] *")].filter(
        (el) => el.matches(press) && el.checkVisibility(),
      );
      if (!all.length) return ["nothing to press yet"];
      return all
        .filter((el) => Math.min(el.offsetWidth, el.offsetHeight) < 44)
        .map((el) => `${el.textContent}: ${el.offsetWidth}x${el.offsetHeight}`);
    });
  for (const query of [
    "state=other",
    "variant=swap&state=menu",
    "variant=swap&state=other",
    "variant=steps&state=other",
    "variant=steps&state=review",
    "state=deleted",
  ]) {
    await page.goto(`/conflict.html?${query}`);
    await expect.poll(small, query).toEqual([]);
  }
  await context.close();
});

test("conflict: twice the text size cuts nothing off", async ({ page }) => {
  test.slow();
  /** As a browser's text-only zoom does it. */
  const zoom = (spacing: string) =>
    page.evaluate((spacing) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-cf] *")];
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
        await page.goto(
          `/conflict.html?variant=${variant}&state=${variant === "steps" ? "review" : "open"}&long`,
        );
        await fits(page, `${variant} at ${width}x${height}`);
        await zoom(spacing);
        await fits(page, `${variant} zoomed at ${width}x${height}, ${spacing}`);
      }
    }
  }
});

test("conflict: the column heads don't cover what gets focus", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  await page.goto("/conflict.html?variant=sides&state=open");
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  const covered = () =>
    page.evaluate(() => {
      const body = document.querySelector("[data-widgo-cf-body]") as HTMLElement;
      if (body.scrollHeight <= body.clientHeight) return ["nothing scrolls"];
      const heads = document.querySelector("[data-widgo-cf-heads]") as HTMLElement;
      if (getComputedStyle(heads).position !== "sticky") return ["the heads don't stay"];
      return [...body.querySelectorAll("input")].flatMap((el, i) => {
        body.scrollTop = body.scrollHeight;
        // As far as Safari and Firefox go for a focused field.
        el.scrollIntoView({ block: "nearest", behavior: "instant" });
        const over = heads.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
        return over > 0.5 ? [`choice ${i} by ${Math.round(over)}px`] : [];
      });
    });
  await expect.poll(covered).toEqual([]);
});

test("conflict: the name of a field stands beside its value where there is room", async ({
  page,
}) => {
  const beside = (row: string, value: string) =>
    page.locator(row).evaluateAll(
      (rows, value) =>
        rows.map((el) => {
          const name = el.querySelector("[data-widgo-cf-name]")?.getBoundingClientRect();
          const next = el.querySelector(value)?.getBoundingClientRect();
          return !!name && !!next && name.right <= next.left && name.top < next.bottom;
        }),
      value,
    );
  await page.goto("/conflict.html?variant=swap&state=combined");
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect(page.locator("details")).toHaveAttribute("open");
  for (const [width, side] of [
    [1280, true],
    [390, false],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const [row, value] of [
      ["[data-widgo-cf-line]", "dd"],
      ["[data-widgo-cf-list] li", "[data-widgo-cf-value]"],
    ] as const) {
      const rows = await beside(row, value);
      expect(rows.length).toBeGreaterThan(2);
      expect(new Set(rows), `${row} at ${width}`).toEqual(new Set([side]));
    }
  }
});

test("conflict: the lines of a list end where their rules do", async ({ page }) => {
  await page.goto("/conflict.html?state=combined");
  await expect(page.locator("details")).toHaveAttribute("open");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const short = await page.locator("[data-widgo-cf-list] li").evaluateAll((rows) =>
      rows.map((el) => {
        const tag = el.querySelector("[data-widgo-cf-tag]") as Element;
        return Math.round(el.getBoundingClientRect().right - tag.getBoundingClientRect().right);
      }),
    );
    expect(short, `${width}`).toEqual([0, 0, 0]);
  }
});

test("conflict: a long name keeps clear of the button beside it", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/conflict.html?variant=swap&state=open&long");
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    const gaps = await page.locator("[data-widgo-cf-line]:has(button)").evaluateAll((lines) =>
      lines.map((el) => {
        const name = (el.querySelector("dt") as Element).getBoundingClientRect();
        const button = (el.querySelector("button") as Element).getBoundingClientRect();
        return { beside: button.left - name.right, under: button.top - name.bottom };
      }),
    );
    expect(gaps).toHaveLength(3);
    // A phone has no room for both, so there the button is under the name.
    for (const { beside, under } of gaps) {
      if (width < 600) expect(under).toBeGreaterThanOrEqual(0);
      else expect(beside).toBeGreaterThanOrEqual(8);
    }
  }
});

test("conflict: a message goes from edge to edge, so what scrolls by ends at it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/conflict.html?state=again");
  const note = page.locator("[data-widgo-cf-note] p");
  await expect(note).toBeVisible();
  const width = (el: Element) => el.clientWidth;
  expect(await note.evaluate(width)).toBe(await panel(page).evaluate(width));
});

test("conflict: the dot of a chosen radio is in its middle", async ({ page }) => {
  await page.goto("/conflict.html?state=settled");
  const input = page.locator("[data-widgo-cf-choice] input:checked").first();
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
