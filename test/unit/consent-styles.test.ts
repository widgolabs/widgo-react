import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/consent.css", "utf8"));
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

describe("consent.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    const own = tokens(code, ":where([data-widgo-cc])");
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
        expect(part, r.selector).toMatch(/\[data-(?:widgo-cc|styled|surface)/);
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
    expect(reduce.some((r) => /animation:\s*none/.test(r.body))).toBe(true);
    expect(at("print").some((r) => /display:\s*none/.test(r.body))).toBe(true);
    const forced = at("forced-colors: active");
    expect(forced.some((r) => /CanvasText/.test(r.body))).toBe(true);
    expect(forced.some((r) => /Highlight/.test(r.body))).toBe(true);
  });

  it("follows the chat's themes", () => {
    expect(rules.find((r) => r.selector === '[data-widgo-cc][data-theme="dark"]')?.body).toMatch(
      /color-scheme:\s*dark/,
    );
    expect(rules.find((r) => r.selector === '[data-widgo-cc][data-theme="light"]')?.body).toMatch(
      /color-scheme:\s*light/,
    );
  });

  it("styles reject and accept with one rule, so neither is the primary", () => {
    const shared = rules.filter(
      (r) =>
        r.selector.includes("data-widgo-cc-reject") || r.selector.includes("data-widgo-cc-accept"),
    );
    expect(shared.length).toBeGreaterThan(0);
    for (const r of shared) {
      expect(r.selector, r.selector).toContain("data-widgo-cc-reject");
      expect(r.selector, r.selector).toContain("data-widgo-cc-accept");
    }
  });

  it("hides hidden parts against their own display rules", () => {
    const hidden = rules.find((r) => r.selector.includes("[hidden]"));
    expect(hidden?.body).toMatch(/display:\s*none/);
  });

  it("draws the switch state and mirrors it in RTL", () => {
    expect(
      rules.some((r) => r.selector.includes('[data-widgo-cc-switch][aria-checked="true"]')),
    ).toBe(true);
    expect(code).toMatch(/:dir\(rtl\)/);
  });

  it("places every placement, side, position and trigger", () => {
    for (const s of [
      '[data-placement="bar"]',
      '[data-placement="card"]',
      '[data-placement="modal"]',
      '[data-side="top"]',
      '[data-position="start"]',
      '[data-widgo-cc-trigger="icon"]',
      '[data-widgo-cc-trigger="link"]',
      '[data-layout="cards"]',
      '[data-layout="accordion"]',
    ]) {
      expect(code, s).toContain(s);
    }
  });
});
