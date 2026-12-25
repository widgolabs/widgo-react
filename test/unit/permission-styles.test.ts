import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/permission.css", "utf8"));
const chat = strip(readFileSync("src/styles.css", "utf8"));

type Rule = { selector: string; body: string; at: string[] };

function parse(src: string): Rule[] {
  const rules: Rule[] = [];
  const stack: string[] = [];
  let buf = "";
  for (const ch of src) {
    if (ch === "{") {
      stack.push(buf.trim());
      buf = "";
    } else if (ch === "}") {
      const head = stack.pop() ?? "";
      const at = stack.filter((s) => s.startsWith("@"));
      if (!head.startsWith("@")) rules.push({ selector: head, body: buf.trim(), at });
      buf = "";
    } else {
      buf += ch;
    }
  }
  return rules;
}

/** Custom properties declared in the first rule whose selector is exactly `selector`. */
function tokens(src: string, selector: string): Map<string, string> {
  const rule = parse(src).find((r) => r.selector === selector);
  const out = new Map<string, string>();
  for (const m of (rule?.body ?? "").matchAll(/(--widgo-[\w-]+)\s*:\s*([^;]+)/g)) {
    out.set(m[1] as string, (m[2] as string).replace(/\s+/g, " ").trim());
  }
  return out;
}

const rules = parse(code);
const at = (q: string) => rules.filter((r) => r.at.some((a) => a.includes(q)));
const visualProps = /^(?:color(?!-scheme)|background|box-shadow|border-radius|font)\b/;

describe("permission.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    const own = tokens(code, ":where([data-widgo-pm])");
    const shared = tokens(chat, ":where([data-widgo-root])");
    expect(shared.size).toBeGreaterThan(10);
    for (const [name, value] of shared) expect(own.get(name), name).toBe(value);
  });

  it("is unlayered, uses no rem, injects nothing and scopes every rule to the widget", () => {
    expect(code).not.toMatch(/@layer/);
    expect(code).not.toMatch(/\d(?:\.\d+)?rem\b/);
    expect(code).not.toMatch(/@import|url\(/);
    for (const r of rules) {
      for (const part of r.selector.split(/,(?![^(]*\))/)) {
        expect(part, r.selector).toMatch(/\[data-widgo-pm/);
      }
    }
  });

  it("keeps visual rules under the styled switch, apart from UA resets", () => {
    for (const r of rules) {
      if (r.at.some((a) => a.includes("forced-colors"))) continue;
      const visual = r.body
        .split(";")
        .map((d) => d.trim())
        .filter((d) => visualProps.test(d) && !/:\s*(?:inherit|transparent|none)$/.test(d));
      if (visual.length) expect(r.selector, visual.join("; ")).toContain('[data-styled="true"]');
    }
  });

  it("handles reduced motion, print and forced colors", () => {
    expect(at("prefers-reduced-motion: reduce").some((r) => /transform:\s*none/.test(r.body))).toBe(
      true,
    );
    expect(at("print").some((r) => /display:\s*none/.test(r.body))).toBe(true);
    const forced = at("forced-colors: active");
    expect(forced.some((r) => /CanvasText/.test(r.body))).toBe(true);
    expect(forced.some((r) => /Highlight/.test(r.body))).toBe(true);
  });

  it("follows the chat's themes", () => {
    for (const theme of ["light", "dark"]) {
      const rule = rules.find((r) => r.selector === `[data-widgo-pm][data-theme="${theme}"]`);
      expect(rule?.body).toMatch(new RegExp(`color-scheme:\\s*${theme}`));
    }
  });

  it("gives every ask, placement, view and surface its own rules", () => {
    for (const s of [
      '[data-placement="strip"]',
      '[data-placement="block"]',
      '[data-ask="plain"]',
      '[data-ask="picture"]',
      '[data-view="guide"]',
      '[data-view="arrow"]',
      '[data-view="problem"]',
      '[data-surface="glow"]',
      '[data-surface="frosted"]',
    ]) {
      expect(code, s).toContain(s);
    }
  });

  it("darkens muted text on the see-through surface, from the host's own colours", () => {
    const frosted = rules.find((r) => r.selector.includes("frosted") && !r.at.length);
    expect(frosted?.body).toMatch(
      /--widgo-pm-soft:\s*color-mix\(in srgb, var\(--widgo-fg\) \d+%, var\(--widgo-muted\)\)/,
    );
    const muted = rules.filter((r) => /(?:^|[\s;])color:[^;]*--widgo-muted/.test(r.body));
    expect(muted.length).toBeGreaterThan(3);
    for (const r of muted) {
      expect(r.body, r.selector).toMatch(/color:\s*var\(--widgo-pm-soft, var\(--widgo-muted\)\)/);
    }
  });

  it("balances the short lines of an ask, so no word is left alone", () => {
    const text = rules.find((r) => r.selector === '[data-styled="true"] [data-widgo-pm-text]');
    expect(text?.body).toMatch(/text-wrap:\s*balance/);
  });

  it("numbers the steps itself, so their text stays the host's", () => {
    expect(code).toMatch(/content:\s*counter\(/);
  });

  it("keeps the drawings out of reach, and the same way round in RTL", () => {
    const pictures = rules.find(
      (r) => r.selector.includes("[data-widgo-pm-sketch]") && /pointer-events:\s*none/.test(r.body),
    );
    expect(pictures?.selector).toContain("[data-widgo-pm-zoom]");
    expect(pictures?.body).toMatch(/direction:\s*ltr/);
  });

  it("becomes a sheet on phones and gives touch 44px targets", () => {
    expect(at("max-width: 639px").some((r) => /translateY\(100%\)/.test(r.body))).toBe(true);
    expect(at("pointer: coarse").some((r) => /min-height:\s*44px/.test(r.body))).toBe(true);
  });

  it("moves through interruptible transitions, never from nothing", () => {
    expect(code).not.toMatch(/@keyframes|animation:/);
    expect(code).not.toMatch(/scale\(0(?:\.[0-8]\d*)?\)/);
  });

  it("resets the dialog without outranking the styled panel background", () => {
    // An element selector adds specificity: `[data-widgo-pm] dialog[...]` would beat it.
    for (const r of rules) {
      if (
        /background:\s*transparent/.test(r.body) &&
        r.selector.includes("[data-widgo-pm-panel]")
      ) {
        expect(r.selector, r.selector).not.toMatch(/(?:^|\s)dialog\[/);
      }
    }
  });

  it("resets with single attributes, so every styled rule after it wins", () => {
    // `:is()` counts as its most specific argument: one longer selector would lift the whole list.
    const reset = rules.find((r) => /font:\s*inherit/.test(r.body));
    const list = reset?.selector.match(/:is\(([^)]*)\)/)?.[1]?.split(",") ?? [];
    expect(list.length).toBeGreaterThan(3);
    for (const part of list) expect(part.trim()).toMatch(/^\[[\w-]+\]$/);
  });

  it("hides the screen-reader text visually", () => {
    const sr = rules.find((r) => r.selector.includes("[data-widgo-sr]"));
    expect(sr?.body).toMatch(/clip-path:\s*inset\(50%\)/);
  });
});
