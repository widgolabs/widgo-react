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
const VARIANTS = ["summary", "checks", "tree"] as const;
/** The usual words, and the worst ones: long labels, names without a space, right to left. */
const CONTENTS = { usual: "", long: "&long&dir=rtl" };

/** How a state is opened, and what is there once it has been reached. */
const STATES = {
  open: ["state=open", "[data-widgo-im-row]"],
  names: ["state=names", "[data-widgo-im-item] a"],
  changed: ["state=changed", "[data-widgo-im-news] p"],
  several: ["state=several", "[data-widgo-im-targets]"],
  blocked: ["state=blocked", "[data-widgo-im-reason] a"],
  loading: ["state=loading", "[data-widgo-im-skeleton]"],
  unknown: ["state=unknown&allow", "[data-widgo-im-retry]"],
  nothing: ["state=nothing&claim=permanent", "[data-widgo-im-nothing]"],
  type: ["state=typed&confirm=type", "[data-widgo-im-type]"],
  armed: ["state=armed&confirm=hold", "[data-widgo-im-hint] [data-widgo-sr]"],
} as const;

const panel = (page: Page) => page.locator("[data-widgo-im-panel]");

/** What is off the screen, cut short or under something else. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push("the page scrolls sideways");
    const panel = document.querySelector('[data-widgo-im-panel][data-state="open"]');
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
      [...el.attributes].find((a) => a.name.startsWith("data-widgo-im"))?.name ?? el.tagName;
    for (const el of panel.querySelectorAll<HTMLElement>("*")) {
      if (!el.checkVisibility() || el.closest("svg, option, optgroup")) continue;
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
      if (!width || el.closest("[data-widgo-sr], select")) continue;
      if (left < outer.left + 7 || right > outer.right - 7) {
        out.push(`the text of ${name(el)} runs out of its box`);
      }
    }
    // Everything to press can be brought into view and isn't under anything there.
    for (const el of panel.querySelectorAll<HTMLElement>("button, a, input, select")) {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const [box] = el.getClientRects();
      const { left, top, width, height } = box ?? new DOMRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      if (!hit || !(el.contains(hit) || el.closest("label")?.contains(hit))) {
        out.push(`${name(el)} is under ${hit ? name(hit) : "nothing"}`);
      }
    }
    return [...new Set(out)];
  });

async function reach(page: Page, state: keyof typeof STATES, query = "") {
  const [switches, sign] = STATES[state];
  await page.goto(`/impact.html?${switches}${query}`);
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect(panel(page).locator(sign).first()).toBeAttached();
}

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
      test(`impact: ${variant} ${placement} fits every screen, ${content}`, async ({ page }) => {
        test.slow();
        for (const state of ["open", "names", "changed", "blocked"] as const) {
          await reach(page, state, `&variant=${variant}&placement=${placement}${query}`);
          for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await fits(page, `${state} at ${width}x${height}`);
          }
        }
      });
    }
  }
  test(`impact: whatever there is to say fits every screen, ${content}`, async ({ page }) => {
    test.slow();
    for (const state of ["several", "loading", "unknown", "nothing", "type", "armed"] as const) {
      await reach(page, state, query);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await fits(page, `${state} at ${width}x${height}`);
      }
    }
  });
}

test("impact: every control is at least 44px for a finger", async ({ browser, baseURL }) => {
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
      const press = "button, a, select, li label, [data-widgo-im-type] input";
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-im] *")].filter(
        (el) => el.matches(press) && el.checkVisibility(),
      );
      if (!all.length) return ["nothing to press yet"];
      return all
        .filter((el) => Math.min(el.offsetWidth, el.offsetHeight) < 44)
        .map((el) => `${el.textContent}: ${el.offsetWidth}x${el.offsetHeight}`);
    });
  for (const variant of VARIANTS) {
    for (const state of ["names", "blocked", "unknown", "type"] as const) {
      await reach(page, state, `&variant=${variant}`);
      await expect.poll(small, `${variant} ${state}`).toEqual([]);
      await fits(page, `${variant} ${state} for a finger`);
    }
  }
  await context.close();
});

test("impact: twice the text size cuts nothing off", async ({ page }) => {
  test.slow();
  /** As a browser's text-only zoom does it. */
  const zoom = (spacing: string) =>
    page.evaluate((spacing) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-im] *")];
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
        await reach(page, "changed", `&variant=${variant}&long`);
        await fits(page, `${variant} at ${width}x${height}`);
        await zoom(spacing);
        await fits(page, `${variant} zoomed at ${width}x${height}, ${spacing}`);
      }
    }
  }
});

/** Where the first line of the words in each of these is, and where the box itself is. */
const lines = (page: Page, selector: string) =>
  panel(page)
    .locator(selector)
    .evaluateAll((all) =>
      all.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const { left, right, top, bottom } =
          [...range.getClientRects()].find((r) => r.width > 1) ?? el.getBoundingClientRect();
        return { left, right, middle: (top + bottom) / 2 };
      }),
    );

for (const width of [1280, 390]) {
  test(`impact: checks begin and end on the same lines at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await reach(page, "open", "&variant=checks");
    const row = "[data-widgo-im-row]";
    const words = await lines(page, `${row} [data-widgo-im-label]`);
    expect(words).toHaveLength(6);
    const starts = [...words, ...(await lines(page, "[data-widgo-im-note]"))];
    expect(new Set(starts.map((r) => Math.round(r.left))).size, "the words").toBe(1);

    const chevrons = await lines(page, `${row} [data-widgo-im-toggle]`);
    expect(chevrons).toHaveLength(5);
    expect(new Set(chevrons.map((r) => Math.round(r.right))).size, "the chevrons").toBe(1);
    const end = await panel(page)
      .locator("[data-widgo-im-line]")
      .first()
      .evaluate((el) => el.getBoundingClientRect().right);
    expect(Math.abs((chevrons[0]?.right ?? 0) - end), "the end of the line").toBeLessThan(2);
    chevrons.forEach((r, i) => {
      expect(Math.abs(r.middle - (words[i]?.middle ?? 0)), `chevron ${i}`).toBeLessThan(2);
    });
    // The first row has a select in place of a box.
    const boxes = await lines(page, `${row} input`);
    expect(boxes).toHaveLength(4);
    boxes.forEach((r, i) => {
      expect(Math.abs(r.middle - (words[i + 1]?.middle ?? 0)), `box ${i}`).toBeLessThan(2);
    });
  });
}

test("impact: what happens stands on the line of what it happens to", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await reach(page, "open");
  const heads = await lines(page, "h3");
  const first = await lines(page, "[data-widgo-im-row]:first-child [data-widgo-im-label]");
  expect(heads).toHaveLength(5);
  heads.forEach((r, i) => {
    expect(Math.abs(r.middle - (first[i]?.middle ?? 0)), `heading ${i}`).toBeLessThan(2);
  });
});

test("impact: long buttons stay side by side, under what is missing", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await reach(page, "open", "&long");
  const box = async (part: string) => {
    const found = await panel(page).locator(`[data-widgo-im-${part}]`).boundingBox();
    return found ?? { x: 0, y: 0, width: 0, height: 0 };
  };
  const [hint, cancel, confirm] = [await box("hint"), await box("cancel"), await box("confirm")];
  expect(cancel.y).toBe(confirm.y);
  expect(hint.y + hint.height).toBeLessThanOrEqual(cancel.y);
});

test("impact: the space under the last group is no wider than beside it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  for (const variant of VARIANTS) {
    await reach(page, "open", `&variant=${variant}`);
    const space = await panel(page).evaluate((el) => {
      const last = [...el.querySelectorAll("[data-widgo-im-label]")].at(-1) as Element;
      const footer = el.querySelector("[data-widgo-im-footer]") as Element;
      return footer.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
    });
    expect(space, variant).toBeGreaterThan(14);
    expect(space, variant).toBeLessThanOrEqual(28);
  }
});

test("impact: a message without groups keeps its distance from what is above", async ({ page }) => {
  await reach(page, "unknown");
  const space = await panel(page).evaluate((el) => {
    const news = el.querySelector("[data-widgo-im-news]") as Element;
    const text = el.querySelector("[data-widgo-im-text]") as Element;
    return news.getBoundingClientRect().top - text.getBoundingClientRect().bottom;
  });
  expect(space).toBeGreaterThanOrEqual(16);
});

test("impact: names keep their distance from the next group", async ({ page }) => {
  await reach(page, "names");
  const space = await panel(page).evaluate((el) => {
    const tail = el.querySelector("[data-widgo-im-tail] button") as Element;
    const next = el.querySelector("[data-widgo-im-section=deleted] [data-widgo-im-row]:last-child");
    const label = next?.querySelector("[data-widgo-im-label]") as Element;
    return label.getBoundingClientRect().top - tail.getBoundingClientRect().bottom;
  });
  expect(space).toBeGreaterThanOrEqual(10);
});
