export type BrowserInfo = {
  browser: "chrome" | "edge" | "firefox" | "safari" | "samsung" | "in-app" | "other";
  platform: "macos" | "windows" | "ios" | "android" | "other";
};

// A page opened inside another app: its web view rarely has settings for a site.
const IN_APP =
  /FBA[NV]|Instagram|\bLine\/|; wv\)|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|Twitter|MicroMessenger|\bGSA\//;
// Engines of the browsers below under another name: their menus differ, so their steps would too.
const RENAMED = /EdgiOS|EdgA\/|FxiOS|OPR\/|OPiOS|OPT\/|YaBrowser|Vivaldi|DuckDuckGo/;

/** Which steps to show. A wrong guess costs a visitor their way out, so doubt means `other`. */
export function detectBrowser(ua: string, touchPoints: number, standalone = false): BrowserInfo {
  // iPadOS says it is a Mac; no Mac has a touch screen.
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  const platform = ios
    ? "ios"
    : /Android/.test(ua)
      ? "android"
      : /Macintosh/.test(ua)
        ? "macos"
        : /Windows/.test(ua)
          ? "windows"
          : "other";
  // On iOS a web view leaves the Safari token out, and so does a web app on the Home Screen.
  const view = ios && !/Safari\//.test(ua);
  const browser =
    IN_APP.test(ua) || (view && !standalone)
      ? "in-app"
      : view || RENAMED.test(ua)
        ? "other"
        : /SamsungBrowser/.test(ua)
          ? "samsung"
          : /Edg\//.test(ua)
            ? "edge"
            : /Firefox\//.test(ua)
              ? "firefox"
              : /Chrome\/|CriOS/.test(ua)
                ? "chrome"
                : /Version\/.*Safari/.test(ua)
                  ? "safari"
                  : "other";
  return { browser, platform };
}

/** The visitor's browser. Only in the browser: the server can't know. */
export const thisBrowser = (): BrowserInfo =>
  detectBrowser(
    navigator.userAgent,
    navigator.maxTouchPoints,
    "standalone" in navigator && navigator.standalone === true,
  );

/** Whether the prompt is known to open under the address bar's left end. */
export const promptSpot = ({ browser, platform }: BrowserInfo, language: string): boolean =>
  /^(chrome|edge|firefox)$/.test(browser) &&
  !/^(ios|android)$/.test(platform) &&
  // A right-to-left browser may mirror its address bar.
  !/^(ar|fa|he|iw|ur)\b/.test(language);
