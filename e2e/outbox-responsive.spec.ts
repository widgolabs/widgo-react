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
const VARIANTS = {
  pill: "",
  "pill at the start": "position=start",
  "bar at the bottom": "variant=bar",
  "bar at the top": "variant=bar&position=top",
  "inline in the header": "variant=inline",
  "inline at the end": "variant=inline&at=foot",
};
/** The usual words, and the worst ones: long labels, values without a space, right to left. */
const CONTENTS = { usual: "", long: "&long", "long, right to left": "&long&dir=rtl" };

const panel = (page: Page) => page.locator("[data-widgo-ob-panel]");

/** What is off the screen, cut short or under something else. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const page = document.documentElement;
    if (page.scrollWidth > page.clientWidth) out.push("the page scrolls sideways");
    const panel = document.querySelector('[data-widgo-ob-panel][data-state="open"]');
    const trigger = document.querySelector("[data-widgo-ob-trigger]");
    if (!panel || !trigger) return ["nothing to see yet"];
    if (document.getAnimations().length) return ["still moving"];
    const name = (el: Element) =>
      [...el.attributes].find((a) => a.name.startsWith("data-widgo-ob"))?.name ?? el.tagName;
    const modal = panel.matches(":modal");
    // Under a sheet the button is out of reach anyway.
    const boxes = modal ? [panel] : [panel, trigger];
    for (const box of boxes) {
      if (box === trigger) box.scrollIntoView({ block: "nearest", behavior: "instant" });
      const outer = box.getBoundingClientRect();
      if (outer.left < -0.5 || outer.right > page.clientWidth + 0.5) {
        out.push(`${name(box)} is too wide: ${[outer.left, outer.right]}`);
      }
      if (outer.top < -0.5 || outer.bottom > innerHeight + 0.5) {
        out.push(`${name(box)} is off the screen: ${[outer.top, outer.bottom]}`);
      }
      for (const el of box.querySelectorAll<HTMLElement>("*")) {
        if (!el.checkVisibility() || el.closest("svg, [data-widgo-sr]")) continue;
        const { left, right } = el.getBoundingClientRect();
        if (left < outer.left - 0.5 || right > outer.right + 0.5) {
          out.push(`${name(el)} sticks out: ${[left, right]}`);
        }
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") {
          out.push(`${name(el)} scrolls sideways`);
        }
        const { overflowY } = getComputedStyle(el);
        if (overflowY === "visible" && el.scrollHeight > el.clientHeight + 1 && el.clientHeight) {
          out.push(`${name(el)} is cut short`);
        }
      }
      const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const el = texts.currentNode.parentElement as Element;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const { left, right, width } = range.getBoundingClientRect();
        if (!width || el.closest("[data-widgo-sr]")) continue;
        if (left < outer.left + 7 || right > outer.right - 7) {
          out.push(`the text of ${name(el)} runs out of its box`);
        }
      }
    }
    // Enough of the list to read by.
    const list = panel.querySelector("[data-widgo-ob-list]");
    if (list && list.clientHeight < 60) out.push(`${list.clientHeight}px of list`);
    // Everything to press can be brought into view and isn't under anything there.
    for (const el of panel.querySelectorAll<HTMLElement>("button")) {
      el.scrollIntoView({ block: "nearest", behavior: "instant" });
      const { left, top, width, height } = el.getBoundingClientRect();
      for (const y of [top + 2, top + height / 2, top + height - 2]) {
        const hit = document.elementFromPoint(left + width / 2, y);
        if (!hit || !el.contains(hit)) {
          out.push(`${name(el)} ${el.textContent} is under ${hit ? name(hit) : "nothing"}`);
        }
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

for (const [content, words] of Object.entries(CONTENTS)) {
  for (const [variant, query] of Object.entries(VARIANTS)) {
    test(`outbox: ${variant} fits every screen, ${content}`, async ({ page }) => {
      test.slow();
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        for (const state of ["needs", "ask", "failed", "many"]) {
          await page.goto(`/outbox.html?${query}&state=${state}&open${words}`);
          await expect(panel(page)).toHaveAttribute("data-state", "open");
          const count = { needs: 4, ask: 4, failed: 2, many: 50 }[state] as number;
          await expect(page.locator("[data-widgo-ob-item]")).toHaveCount(count);
          await fits(page, `${state} at ${width}x${height}`);
        }
      }
    });
  }
}

test("outbox: every control is at least 44px for a finger", async ({ browser, baseURL }) => {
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
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-ob] button")];
      if (all.length < 3) return ["nothing to press yet"];
      return all
        .filter((el) => Math.min(el.offsetWidth, el.offsetHeight) < 44)
        .map((el) => `${el.textContent}: ${el.offsetWidth}x${el.offsetHeight}`);
    });
  for (const query of ["state=needs", "state=ask", "state=failed&variant=bar", "variant=inline"]) {
    await page.goto(`/outbox.html?state=failed&${query}&open`);
    await expect.poll(small, query).toEqual([]);
  }
  await context.close();
});

test("outbox: twice the text size cuts nothing off", async ({ page }) => {
  test.slow();
  /** As a browser's text-only zoom does it. */
  const zoom = (spacing: string) =>
    page.evaluate((spacing) => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-widgo-ob] *")];
      const sizes = all.map((el) => {
        const { fontSize, lineHeight } = getComputedStyle(el);
        return [Number.parseFloat(fontSize) * 2, Number.parseFloat(lineHeight) * 2];
      });
      all.forEach((el, i) => {
        el.style.fontSize = `${sizes[i]?.[0]}px`;
        el.style.lineHeight = `${sizes[i]?.[1]}px`;
        el.style.letterSpacing = spacing;
      });
      window.dispatchEvent(new Event("resize"));
    }, spacing);
  for (const [width, height] of [SIZES[0], SIZES[3], SIZES[4]]) {
    await page.setViewportSize({ width, height });
    for (const query of Object.values(VARIANTS)) {
      // The second stands for a system font that is wider than this one's.
      for (const spacing of ["0em", "0.08em"]) {
        await page.goto(`/outbox.html?${query}&state=failed&open&long`);
        await expect(page.locator("[data-widgo-ob-item]")).toHaveCount(2);
        await fits(page, `${query} at ${width}x${height}`);
        await zoom(spacing);
        await fits(page, `${query} zoomed at ${width}x${height}, ${spacing}`);
      }
    }
  }
});

test("outbox: the words of the bar and of its list stand in one column", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/outbox.html?variant=bar&state=needs&open");
    await fits(page, `${width}`);
    const [bar, row] = await page.evaluate(() =>
      ["[data-widgo-ob-said]", "[data-widgo-ob-label]"].map(
        (s) => document.querySelector(s)?.getBoundingClientRect().left,
      ),
    );
    expect(bar).toBe(row);
  }
});

test("outbox: the list of inline ends or starts at its button", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const dir of ["ltr", "rtl"]) {
    await page.goto(`/outbox.html?variant=inline&state=needs&open&dir=${dir}`);
    await expect(page.locator("[data-widgo-ob-trigger]")).toHaveText("2 need you");
    await fits(page, dir);
    const edges = await page.evaluate(() =>
      ["[data-widgo-ob-trigger]", "[data-widgo-ob-panel]"].map((s) => {
        const r = (document.querySelector(s) as Element).getBoundingClientRect();
        return document.dir === "rtl" ? r.left : r.right;
      }),
    );
    expect(Math.abs((edges[0] ?? 0) - (edges[1] ?? 99))).toBeLessThan(1);
  }
});

test("outbox: the cross of the close button stands level with the heading", async ({
  browser,
  baseURL,
}) => {
  for (const isMobile of [false, true]) {
    const context = await browser.newContext({ baseURL, isMobile, hasTouch: isMobile });
    const page = await context.newPage();
    await page.goto("/outbox.html?state=needs&open");
    await expect.poll(() => problems(page)).toEqual([]);
    const [title, close] = await page.evaluate(() =>
      ["[data-widgo-ob-title]", "[data-widgo-ob-close]"].map((s) => {
        const r = (document.querySelector(s) as Element).getBoundingClientRect();
        return r.top + r.height / 2;
      }),
    );
    expect(Math.abs((title ?? 0) - (close ?? 99))).toBeLessThan(1);
    await context.close();
  }
});
