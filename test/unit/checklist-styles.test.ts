import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/checklist.css", "utf8"));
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
      if (!head.startsWith("@") && !at.some((a) => a.startsWith("@keyframes"))) {
        rules.push({ selector: head, body: buf.trim(), at });
      }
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

describe("checklist.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    const own = tokens(code, ":where([data-widgo-ck])");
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
        expect(part, r.selector).toMatch(/\[data-widgo-ck/);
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
    const at = (q: string) => rules.filter((r) => r.at.some((a) => a.includes(q)));
    const reduce = at("prefers-reduced-motion: reduce");
    expect(reduce.some((r) => /transform:\s*none/.test(r.body))).toBe(true);
    expect(reduce.some((r) => /transition:\s*none/.test(r.body))).toBe(true);
    expect(at("print").some((r) => /display:\s*none/.test(r.body))).toBe(true);
    const forced = at("forced-colors: active");
    expect(forced.some((r) => /CanvasText/.test(r.body))).toBe(true);
    expect(forced.some((r) => /Highlight/.test(r.body))).toBe(true);
  });

  it("follows the chat's themes", () => {
    expect(rules.find((r) => r.selector === '[data-widgo-ck][data-theme="dark"]')?.body).toMatch(
      /color-scheme:\s*dark/,
    );
    expect(rules.find((r) => r.selector === '[data-widgo-ck][data-theme="light"]')?.body).toMatch(
      /color-scheme:\s*light/,
    );
  });

  it("places every placement, layout, progress style, done style and position", () => {
    for (const s of [
      '[data-placement="inline"]',
      '[data-placement="floating"]',
      '[data-placement="drawer"]',
      '[data-placement="modal"]',
      '[data-layout="list"]',
      '[data-layout="accordion"]',
      '[data-layout="split"]',
      '[data-progress="ring"]',
      '[data-done="check"]',
      '[data-done="strike"]',
      '[data-position="start"]',
      "[data-complete]",
      "[data-widgo-ck-pill]",
      "[data-fullscreen]",
      ":dir(rtl)",
    ]) {
      expect(code, s).toContain(s);
    }
  });

  it("splits only in a wide enough panel", () => {
    expect(code).toMatch(/container-type:\s*inline-size/);
    const split = rules.filter((r) => r.at.some((a) => /@container \(min-width: 480px\)/.test(a)));
    expect(split.some((r) => r.selector.includes('[data-layout="split"]'))).toBe(true);
  });

  it("never overrides the hidden attribute of a collapsed step", () => {
    for (const r of rules) {
      if (
        /display:\s*(?!none\b)[a-z]/.test(r.body) &&
        r.selector.includes("[data-widgo-ck-step-body]")
      ) {
        expect(r.selector).toContain(":not([hidden])");
      }
    }
  });

  it("strikes done titles only in the strike style", () => {
    const strike = rules.filter((r) => /line-through/.test(r.body));
    expect(strike.length).toBeGreaterThan(0);
    for (const r of strike) expect(r.selector).toContain('[data-done="strike"]');
  });

  it("resets the dialog without outranking the styled panel background", () => {
    // An element selector adds specificity: `[data-widgo-ck] dialog[...]` beat the background.
    for (const r of rules) {
      if (
        /background:\s*transparent/.test(r.body) &&
        r.selector.includes("[data-widgo-ck-panel]")
      ) {
        expect(r.selector, r.selector).not.toMatch(/(?:^|\s)dialog\[/);
      }
    }
  });

  it("hides the screen-reader text visually", () => {
    const sr = rules.find((r) => r.selector.includes("[data-widgo-sr]"));
    expect(sr?.body).toMatch(/clip-path:\s*inset\(50%\)/);
  });

  it("keeps the pill's count in the pill's own colour, not the panel's muted grey", () => {
    const count = rules.find(
      (r) =>
        r.selector.includes("[data-widgo-ck-pill]") && r.selector.includes("[data-widgo-ck-count]"),
    );
    expect(count?.body).toMatch(/color:\s*inherit/);
  });

  it("sizes the pill to its words even next to the chat's 56px launcher rule", () => {
    const pill = rules.find((r) => r.selector === "[data-widgo-ck] [data-widgo-ck-pill]");
    expect(pill?.body).toMatch(/width:\s*auto/);
  });
});
