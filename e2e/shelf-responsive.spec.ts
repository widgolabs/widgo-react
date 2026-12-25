import { expect, type Page, test } from "@playwright/test";

const SIZES = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1920, 1080],
  [2560, 1440],
] as const;
const VARIANTS = ["tray", "stack", "bar", "edge", "zone"] as const;
/** A usual shelf, and the worst one: the most items, long titles, long labels, right to left. */
const CONTENTS = { usual: "keep=3", long: "keep=6&max=6&long&dir=rtl" };

const root = (page: Page) => page.locator("[data-widgo-sh]");
const toggle = (page: Page) => page.locator("[data-widgo-sh-shelf] > button");
const compare = (page: Page) => page.locator("[data-widgo-sh-compare]");
const panel = (page: Page) => page.locator("[data-widgo-sh-panel]");

/** What is off the screen, cut short or under something else, of what is on it now. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const { clientWidth: width, scrollWidth } = document.documentElement;
    if (scrollWidth > width) out.push(`the page scrolls sideways by ${scrollWidth - width}`);
    const shelf = document.querySelector("[data-widgo-sh]") as HTMLElement;
    const scope = shelf.querySelector("[data-widgo-sh-panel][open]") ?? shelf;
    const dragging = shelf.hasAttribute("data-dragging");
    const keys = [
      ...scope.querySelectorAll<HTMLElement>(
        "button,a,input,[data-widgo-sh-count],[data-widgo-sh-hint],[data-widgo-sh-heading],[data-widgo-sh-drop],[data-widgo-sh-drop] span",
      ),
    ].filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    if (!keys.length) out.push("nothing to see yet");
    const inside = (el: Element, what: string) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      if (left < -0.5 || top < -0.5 || right > width + 0.5 || bottom > innerHeight + 0.5) {
        out.push(`${what} is off the screen: ${[left, top, right, bottom].map(Math.round)}`);
      }
    };
    for (const el of keys) {
      const part = [...el.attributes].find((a) => a.name.startsWith("data-widgo-sh"))?.name;
      let box = el.parentElement;
      while (box && box !== shelf && !/auto|scroll/.test(getComputedStyle(box).overflow)) {
        box = box.parentElement;
      }
      // What is in a scroller can be reached if the scroller can.
      if (box && box !== shelf) {
        inside(box, `the scroller of ${part}`);
        if (box.clientHeight < Math.min(80, box.scrollHeight)) {
          out.push(`the scroller of ${part} is only ${box.clientHeight}px high`);
        }
        continue;
      }
      inside(el, `${part}`);
      const cut = getComputedStyle(el).overflow === "hidden";
      if (cut && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        out.push(`${part} is cut short`);
      }
      if (dragging || !el.matches("button,input")) continue;
      const { left, top, width: w, height: h } = el.getBoundingClientRect();
      if (!el.contains(document.elementFromPoint(left + w / 2, top + h / 2))) {
        out.push(`${part} is covered`);
      }
    }
    const column = shelf.querySelector("[data-out] [data-widgo-sh-column]");
    const [thumbs, button] = ["ul", "button:last-child"].map((s) =>
      column?.querySelector(`:scope > ${s}`)?.getBoundingClientRect(),
    );
    if (thumbs && button && thumbs.bottom > button.top - 6)
      out.push("the column runs into Compare");
    const drop = shelf.querySelector("[data-widgo-sh-drop]");
    if (drop && drop.clientHeight > innerHeight / 2) out.push("the drop area is half the screen");
    const icon = drop?.querySelector("[data-widgo-sh-outline] + svg");
    if (drop && icon && icon.getBoundingClientRect().top - drop.getBoundingClientRect().top < 11) {
      out.push("the drop area's icon has no room to lift");
    }
    return [...new Set(out)];
  });

/** Looks until there are none: a state may still be on its way. */
async function at(page: Page, size: readonly [number, number], state: string) {
  await expect.poll(() => problems(page), `${state} at ${size.join("x")}`).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Only where things end up matters here, so nothing has to be waited for.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [name, query] of Object.entries(CONTENTS)) {
  for (const variant of VARIANTS) {
    test(`shelf: ${variant} fits every screen, ${name}`, async ({ page }) => {
      test.slow();
      await page.goto(`/shelf.html?${query}&variant=${variant}`);
      const card = page.getByTestId(name === "usual" ? "fjord" : "aria").locator("img");
      for (const size of SIZES) {
        await page.setViewportSize({ width: size[0], height: size[1] });
        await at(page, size, "at rest");
        if (variant === "stack" || variant === "edge" || variant === "zone") {
          await toggle(page).click();
          await at(page, size, "opened");
          await page.keyboard.press("Escape");
          // A mouse resting on `edge` holds it open.
          await page.mouse.move(0, 0);
          await expect(page.locator("[data-widgo-sh-shelf]")).not.toHaveAttribute("data-out");
        }
        await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const box = (await card.boundingBox()) as { x: number; y: number; height: number };
        await page.mouse.move(box.x + 40, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + 52, box.y + box.height / 2 - 6, { steps: 3 });
        await expect(root(page)).toHaveAttribute("data-dragging", "");
        await at(page, size, "during a drag");
        await page.keyboard.press("Escape");
        await page.mouse.up();
        await expect(page.locator("[data-widgo-sh-ghost]")).toHaveCount(0);
      }
    });
  }

  for (const kind of ["cards", "table"] as const) {
    test(`shelf: compare as ${kind} fits every screen, ${name}`, async ({ page }) => {
      test.slow();
      await page.goto(`/shelf.html?${query}&share&compare=${kind}`);
      for (const size of SIZES) {
        await page.setViewportSize({ width: size[0], height: size[1] });
        await compare(page).click();
        await expect(panel(page)).toHaveAttribute("data-state", "open");
        const small = size[0] < 640 || size[1] < 480;
        expect(await root(page).evaluate((el) => el.hasAttribute("data-fullscreen"))).toBe(small);
        await at(page, size, "compare");
        if (name === "usual") {
          const header = await page.locator("[data-widgo-sh-header]").boundingBox();
          expect(header?.height, `the header at ${size.join("x")}`).toBeLessThan(size[1] / 4);
        }
        await page.locator("[data-widgo-sh-close]").click();
        await expect(panel(page)).not.toHaveAttribute("open");
      }
    });
  }
}

test("shelf: a shared link's view fits every screen", async ({ page }) => {
  for (const size of [SIZES[0], SIZES[4], SIZES[5], SIZES[8]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto("/shelf.html?reset&long&shelf=aria,birch,cobalt");
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await at(page, size, "shared");
  }
});

test("shelf: nothing sits under a notch", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium can pretend to have one");
  test.slow();
  const session = await page.context().newCDPSession(page);
  const insets = { top: 0, left: 47, right: 47, bottom: 21 };
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets });
  await page.setViewportSize({ width: 844, height: 390 });
  /** The words, since what they stand on may well reach under it. */
  const hidden = () =>
    page.evaluate(({ left, right, bottom }) => {
      const out: string[] = [];
      const scope = (document.querySelector("[open] [data-widgo-sh-header]") ??
        document.querySelector("[data-widgo-sh-shelf]")) as Element;
      const texts = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const el = texts.currentNode.parentElement as Element;
        const seen = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        if (!seen || el.matches("[data-widgo-sr]")) continue;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const box = range.getBoundingClientRect();
        const under = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (
          box.left < left ||
          box.right > innerWidth - right ||
          box.bottom > innerHeight - bottom
        ) {
          out.push(`${el.textContent} is under the notch`);
        } else if (!under[0] || !(el.contains(under[0]) || under[0].contains(el))) {
          out.push(`${el.textContent} is covered`);
        }
      }
      return out;
    }, insets);
  for (const position of ["end", "start"]) {
    for (const variant of VARIANTS) {
      await page.goto(`/shelf.html?keep=3&share&variant=${variant}&position=${position}`);
      await expect(page.locator("[data-widgo-sh-shelf]")).toBeVisible();
      await expect.poll(hidden, `${variant}, ${position}`).toEqual([]);
      if (variant === "tray" || variant === "bar") continue;
      await toggle(page).click();
      await expect.poll(hidden, `${variant} opened, ${position}`).toEqual([]);
    }
  }
  await page.goto("/shelf.html?keep=3&share");
  await compare(page).click();
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect.poll(hidden, "compare").toEqual([]);
});

test("shelf: every control is at least 44px for a finger", async ({ browser, baseURL }) => {
  test.slow();
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  /** Counted from the middle of each: what a finger hits, not what is drawn. */
  const small = (scope: string) =>
    page.evaluate((scope) => {
      const out: string[] = [];
      const seen = [
        ...document.querySelectorAll<HTMLElement>(`${scope} :is(button, [data-widgo-sh] a)`),
      ].filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      if (!seen.length) out.push("nothing to press yet");
      for (const el of seen) {
        // In the middle, since the edge of a scroller cuts off what reaches past the control.
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        const { left, top, width, height } = el.getBoundingClientRect();
        const x = left + width / 2;
        const y = top + height / 2;
        const run = (dx: number, dy: number) => {
          let n = 0;
          while (n < 60 && el.contains(document.elementFromPoint(x + dx * n, y + dy * n))) n++;
          return n;
        };
        const size = [run(-1, 0) + run(1, 0) - 1, run(0, -1) + run(0, 1) - 1];
        if (Math.min(...size) < 43) out.push(`${el.ariaLabel ?? el.textContent}: ${size}`);
      }
      return out;
    }, scope);
  for (const variant of VARIANTS) {
    await page.goto(`/shelf.html?keep=3&share&variant=${variant}`);
    await expect.poll(() => small("[data-widgo-sh-shelf]"), variant).toEqual([]);
    if (variant === "tray" || variant === "bar") continue;
    await toggle(page).click();
    await expect.poll(() => small("[data-widgo-sh-shelf]"), `${variant}, opened`).toEqual([]);
  }
  await page.goto("/shelf.html?reset");
  await expect.poll(() => small(".row"), "the keep buttons").toEqual([]);
  for (const kind of ["cards", "table"]) {
    await page.goto(`/shelf.html?keep=3&share&compare=${kind}`);
    await compare(page).click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await expect.poll(() => small("[data-widgo-sh-panel]"), kind).toEqual([]);
  }
  await context.close();
});

test("shelf: the bar's count is whole in a wide font, at twice the text size", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/shelf.html?keep=2&long&variant=bar");
  const count = page.locator("[data-widgo-sh-count]");
  await expect(count).toBeVisible();
  // Not every system's font is as narrow as the next one's.
  for (const spacing of [0, 0.05, 0.1, 0.15, 0.2]) {
    const cut = await page.evaluate((em) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-sh] *")];
      for (const el of all) el.removeAttribute("style");
      const sizes = all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize) * 2);
      all.forEach((el, i) => {
        el.style.cssText = `font-size:${sizes[i]}px;letter-spacing:${em}em`;
      });
      const el = document.querySelector("[data-widgo-sh-count]") as HTMLElement;
      return el.scrollWidth - el.clientWidth;
    }, spacing);
    expect(cut, `${spacing}em wider`).toBeLessThanOrEqual(1);
  }
});

test("shelf: twice the text size cuts nothing off", async ({ page }) => {
  test.slow();
  /** As a browser's text-only zoom does it. */
  const zoom = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-sh] *")];
      const sizes = all.map((el) => {
        const { fontSize, lineHeight } = getComputedStyle(el);
        return [Number.parseFloat(fontSize) * 2, Number.parseFloat(lineHeight) * 2];
      });
      all.forEach((el, i) => {
        el.style.fontSize = `${sizes[i]?.[0]}px`;
        el.style.lineHeight = `${sizes[i]?.[1]}px`;
      });
    });
  for (const size of [SIZES[0], SIZES[5], SIZES[6]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    for (const variant of VARIANTS) {
      await page.goto(`/shelf.html?keep=2&long&variant=${variant}`);
      await expect(page.locator("[data-widgo-sh-shelf]")).toBeVisible();
      await zoom();
      await at(page, size, `${variant} zoomed`);
      if (variant === "tray" || variant === "bar") continue;
      await toggle(page).click();
      await at(page, size, `${variant} opened and zoomed`);
    }
    await page.goto("/shelf.html?keep=2&long&share");
    await compare(page).click();
    await expect(panel(page)).toHaveAttribute("data-state", "open");
    await zoom();
    await at(page, size, "compare zoomed");
  }
});
