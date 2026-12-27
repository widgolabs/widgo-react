import { expect, type Page, test } from "@playwright/test";

// Chromium's pretend camera and microphone: real streams from the real getUserMedia. The second
// switch stands in for the prompt, which headless Chromium doesn't have. Launch options need a
// file of their own, and only Chromium has these.
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});
test.skip(({ browserName }) => browserName !== "chromium", "only Chromium has a pretend camera");

type Example = { permissionLog: { granted: number } };
const granted = (page: Page) =>
  page.evaluate(() => (window as unknown as Example).permissionLog.granted);

/** Keeps every stream the page gets, so a test can see which cameras still run. */
const watchStreams = (page: Page) =>
  page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await real(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.assign(window, { cameraTracks: tracks });
  });
const tracks = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { cameraTracks: MediaStreamTrack[] }).cameraTracks.map(
      (t) => `${t.kind} ${t.readyState}`,
    ),
  );

test("a real camera and microphone stream reaches the host and keeps running", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["camera", "microphone"]);
  await watchStreams(page);
  await page.goto("/permission.html");
  await expect(page.locator("[data-widgo-pm]")).toHaveAttribute("data-status", "granted");
  await page.getByRole("button", { name: "Join with camera" }).click();
  await expect(page.locator("video")).toBeVisible();
  expect(await granted(page)).toBe(1);
  expect((await tracks(page)).sort()).toEqual(["audio live", "video live"]);
});

test("a real stream nobody takes is stopped", async ({ page, context }) => {
  await context.grantPermissions(["camera", "microphone"]);
  await watchStreams(page);
  await page.goto("/permission.html?take=no");
  await expect(page.locator("[data-widgo-pm]")).toHaveAttribute("data-status", "granted");
  await page.getByRole("button", { name: "Join with camera" }).click();
  await expect(page.getByText("You're all set.")).toBeVisible();
  expect((await tracks(page)).sort()).toEqual(["audio ended", "video ended"]);
});

test("a real partial block is told apart, and recovers by itself", async ({ page, context }) => {
  // Playwright refuses everything that isn't on its list.
  await context.grantPermissions(["microphone"]);
  await page.goto("/permission.html");
  await expect(page.locator("[data-widgo-pm]")).toHaveAttribute("data-status", "blocked");
  await page.getByRole("button", { name: "Join with camera" }).click();
  await expect(page.getByRole("dialog", { name: "Unblock camera" })).toBeVisible();
  await expect(page.locator("[data-widgo-pm-tag]")).toHaveText(["Blocked", "Allowed"]);

  await context.grantPermissions(["camera", "microphone"]);
  await expect(page.locator("video")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await granted(page)).toBe(1);
});
