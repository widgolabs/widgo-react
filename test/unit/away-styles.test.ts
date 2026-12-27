import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/away.css", "utf8"));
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
const visualProps = /^(?:color(?!-scheme)|background|box-shadow|border-radius|font)\b/;

describe("away.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    const own = tokens(code, ":where([data-widgo-aw])");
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
        expect(part, r.selector).toMatch(/\[data-widgo-aw/);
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

  it("resets host styles at a specificity its own visual rules can beat", () => {
    // `:is()` counts as its strongest member: one `a` in the list would outrank them all.
    const reset = rules.find((r) => /letter-spacing:\s*normal/.test(r.body));
    expect(reset?.selector).toContain("[data-widgo-aw-more]");
    const list = reset?.selector.match(/:is\(([\s\S]*?)\)/)?.[1] ?? "";
    for (const part of list.split(",")) {
      expect(part.trim(), part).toMatch(/^\[[\w-]+\](?: > \*)?$/);
    }
  });

  it("handles reduced motion, print and forced colors", () => {
    const at = (q: string) => rules.filter((r) => r.at.some((a) => a.includes(q)));
    const reduce = at("prefers-reduced-motion: reduce");
    expect(reduce.some((r) => /transform:\s*none/.test(r.body))).toBe(true);
    // The row takes its size at once, and gives it back after the card has faded.
    expect(reduce.some((r) => /grid-template-rows 0s 200ms/.test(r.body))).toBe(true);
    expect(at("print").some((r) => /display:\s*none/.test(r.body))).toBe(true);
    const forced = at("forced-colors: active");
    expect(forced.some((r) => /CanvasText/.test(r.body))).toBe(true);
    expect(forced.some((r) => /Highlight/.test(r.body))).toBe(true);
  });

  it("follows the chat's themes", () => {
    expect(rules.find((r) => r.selector === '[data-widgo-aw][data-theme="dark"]')?.body).toMatch(
      /color-scheme:\s*dark/,
    );
    expect(rules.find((r) => r.selector === '[data-widgo-aw][data-theme="light"]')?.body).toMatch(
      /color-scheme:\s*light/,
    );
  });

  it("styles every summary, list, placement and surface", () => {
    for (const s of [
      '[data-placement="inline"]',
      '[data-placement="corner"]',
      '[data-position="start"]',
      "[data-widgo-aw-counts]",
      "[data-widgo-aw-text]",
      "[data-widgo-aw-group]",
      "[data-widgo-aw-media]",
      "[data-lead]",
      '[data-surface="glow"]',
      '[data-surface="frosted"]',
    ]) {
      expect(code, s).toContain(s);
    }
  });

  it("follows the text direction with logical properties", () => {
    expect(code).not.toMatch(/(?:margin|padding|border)-(?:left|right)/);
    expect(code).not.toMatch(/[\s;](?:left|right):/);
  });

  it("draws the separator outside the isolated meta, where it follows the text direction", () => {
    const dot = rules.filter((r) => r.body.includes("·"));
    expect(dot.map((r) => r.selector)).toEqual([
      '[data-styled="true"] [data-widgo-aw-meta] + [data-widgo-aw-time]::before',
    ]);
  });

  it("moves with transitions, never keyframes, and never for longer than 300ms", () => {
    expect(code).not.toMatch(/@keyframes|animation:/);
    for (const [, ms] of code.matchAll(/(\d+)ms/g)) expect(Number(ms)).toBeLessThanOrEqual(300);
    expect(code).not.toMatch(/scale\(0\)|transition:\s*all/);
  });

  it("presses its buttons in, and hovers only with a fine pointer", () => {
    const press = rules.find((r) => /scale\(0\.97\)/.test(r.body));
    expect(press?.selector).toContain(":active");
    const hover = rules.filter((r) => r.selector.includes(":hover"));
    expect(hover.length).toBeGreaterThan(0);
    for (const r of hover) expect(r.at.join()).toMatch(/hover: hover.*pointer: fine/);
  });

  it("gives coarse pointers 44px targets", () => {
    const coarse = rules.filter((r) => r.at.some((a) => a.includes("pointer: coarse")));
    expect(coarse.some((r) => /44px/.test(r.body))).toBe(true);
  });

  it("keeps the empty root out of the host's flow", () => {
    const parked = rules.find((r) => r.selector.includes('[data-state="parked"]'));
    expect(parked?.body).toMatch(/position:\s*absolute/);
  });

  it("hides the screen-reader text visually", () => {
    const sr = rules.find((r) => r.selector.includes("[data-widgo-sr]"));
    expect(sr?.body).toMatch(/clip-path:\s*inset\(50%\)/);
  });
});
