import { expect, test } from "@playwright/test";

// Every widget goes through example/leaks.html: mounted, put in the middle of something, and
// unmounted. Whatever is still there after a garbage collection was forgotten.
test.skip(({ browserName }) => browserName !== "chromium", "only Chromium counts what is left");

type Example = { leaks: { names: string[]; cycle(name: string, times: number): Promise<void> } };

const WARM = 15;
// React remembers one unmounted root, with its 143 listeners. More rounds than that tell it from a leak.
const CYCLES = 200;
const names = [
  "chat",
  "chat, typewriter",
  "feedback",
  "consent",
  "changelog",
  "checklist",
  "permission",
  "away",
  "shelf, compare view open",
  "shelf, in a drag",
  "conflict, dialog open",
  "conflict, menu open",
  "conflict, saving",
  "impact, dialog open",
  "impact, loading",
  "impact, deleting",
  "cart, dialog open",
  "cart, confirming",
  "cart, waiting for the shop",
  "outbox, sending",
  "outbox, list open",
  "outbox, asking",
];

test("every widget on the page is measured", async ({ page }) => {
  await page.goto("/leaks.html");
  await page.waitForFunction(() => "leaks" in window);
  expect(await page.evaluate(() => (window as unknown as Example).leaks.names)).toEqual(names);
});

for (const name of names) {
  test(`${name} leaves nothing behind when it is unmounted`, async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/leaks.html");
    await page.waitForFunction(() => "leaks" in window);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const run = async (times: number) => {
      await page.evaluate(([n, t]) => (window as unknown as Example).leaks.cycle(n, t), [
        name,
        times,
      ] as const);
      // Longer than any timer a widget may leave to run out by itself.
      await page.waitForTimeout(700);
      for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
      const { metrics } = await cdp.send("Performance.getMetrics");
      const of = (key: string) => metrics.find((m) => m.name === key)?.value ?? Number.NaN;
      return {
        nodes: of("Nodes"),
        listeners: of("JSEventListeners"),
        heap: of("JSHeapUsedSize"),
      };
    };
    // The first rounds fill caches that are meant to stay.
    const before = await run(WARM);
    const after = await run(CYCLES);
    // A leak grows by at least one each time. The heap also holds what React keeps while developing.
    expect(after.nodes - before.nodes).toBeLessThan(CYCLES);
    expect(after.listeners - before.listeners).toBeLessThan(CYCLES);
    expect((after.heap - before.heap) / CYCLES).toBeLessThan(8192);
    expect(errors).toEqual([]);
  });
}
