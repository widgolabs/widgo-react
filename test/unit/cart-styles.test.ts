import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/cart.css", "utf8"));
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
const at = (query: string) => rules.filter((r) => r.at.some((a) => a.includes(query)));
const visualProps = /^(?:color(?!-scheme)|background|box-shadow|border-radius|font)\b/;

describe("cart.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    const own = tokens(code, ":where([data-widgo-ct])");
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
        expect(part, r.selector).toMatch(/\[data-widgo-ct/);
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
    const reduce = at("prefers-reduced-motion: reduce");
    expect(reduce.some((r) => /transform:\s*none/.test(r.body))).toBe(true);
    expect(at("print").some((r) => /display:\s*none/.test(r.body))).toBe(true);
    const forced = at("forced-colors: active");
    expect(forced.some((r) => /CanvasText/.test(r.body))).toBe(true);
    expect(forced.some((r) => /Highlight/.test(r.body))).toBe(true);
  });

  it("keeps the progress bar's length for reduced motion, as it isn't a movement", () => {
    const reduce = at("prefers-reduced-motion: reduce");
    for (const r of reduce) if (/transform/.test(r.body)) expect(r.selector).not.toMatch(/bar|\*/);
    const bar = reduce.find((r) => r.selector.includes("[data-widgo-ct-bar]"));
    expect(bar?.body).toMatch(/transition:\s*none/);
  });

  it("follows the chat's themes", () => {
    for (const theme of ["dark", "light"]) {
      const rule = rules.find((r) => r.selector === `[data-widgo-ct][data-theme="${theme}"]`);
      expect(rule?.body).toContain(`color-scheme: ${theme}`);
    }
  });

  it("puts no pseudo-element inside :is() or :where(), where it matches nothing", () => {
    expect(code).not.toMatch(/:(?:is|where)\([^)]*::/);
  });

  it("shapes every variant and both placements", () => {
    for (const s of [
      ':not([data-variant="receipt"])',
      '[data-variant="receipt"]',
      "[data-widgo-ct-step]",
      "[data-widgo-ct-review]",
      "[data-widgo-ct-cards]",
      '[data-placement="dialog"]',
      '[data-placement="inline"]',
      ":dir(rtl)",
    ]) {
      expect(code, s).toContain(s);
    }
  });

  it("follows its own width, so an inline one in a narrow column is laid out for it", () => {
    expect(code).toMatch(/container-type:\s*inline-size/);
    expect(at("@container").some((r) => r.selector.includes("[data-widgo-ct-footer]"))).toBe(true);
  });

  it("moves with transitions of transform and opacity only", () => {
    expect(code).not.toMatch(/@keyframes|animation:/);
    for (const [, list] of code.matchAll(/transition:\s*([^;]+);/g)) {
      for (const one of (list as string).split(/,(?![^(]*\))/)) {
        expect(one.trim()).toMatch(
          /^(?:none|opacity|transform|visibility|color|background-color)\b/,
        );
      }
    }
  });

  it("answers a hover only where there is a mouse to hover with", () => {
    const hovers = rules.filter((r) => /:hover/.test(r.selector));
    expect(hovers.length).toBeGreaterThan(0);
    for (const r of hovers) {
      expect(r.at.join(), r.selector).toContain("(hover: hover) and (pointer: fine)");
    }
  });

  it("gives under a press, never from nothing", () => {
    const press = rules.filter((r) => /:active/.test(r.selector));
    expect(press.some((r) => /transform:\s*scale\(0\.97\)/.test(r.body))).toBe(true);
    expect(code).not.toMatch(/scale\(0\)/);
  });

  it("has room for a finger", () => {
    expect(at("(pointer: coarse)").some((r) => /min-height:\s*44px/.test(r.body))).toBe(true);
  });

  it("marks a changed line of the receipt with an edge, which forced colours keep", () => {
    const mark = rules.find(
      (r) => r.selector.includes('[data-variant="receipt"]') && /data-changed/.test(r.selector),
    );
    expect(mark?.body).toMatch(/border-inline-start:\s*\d/);
  });

  it("gives accept and remove the same look, so neither is the harder one", () => {
    for (const r of rules) {
      const alone = /data-first/.test(r.selector);
      expect(alone, r.selector).toBe(false);
    }
  });

  it("lines up its amounts and breaks long names", () => {
    const root = rules.find((r) => r.selector === '[data-widgo-ct][data-styled="true"]');
    expect(root?.body).toMatch(/tabular-nums/);
    expect(code).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("resets the dialog without outranking the styled panel background", () => {
    // An element selector adds specificity: `[data-widgo-ct] dialog[...]` would beat it.
    for (const r of rules) expect(r.selector, r.selector).not.toMatch(/(?:^|\s)dialog\[/);
  });
});
