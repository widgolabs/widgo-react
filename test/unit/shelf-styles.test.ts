import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const code = strip(readFileSync("src/shelf.css", "utf8"));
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

describe("shelf.css", () => {
  it("declares every chat token with the chat's default, at zero specificity", () => {
    // KeepButton stands outside the root, so it needs the tokens too.
    const own = tokens(code, ":where([data-widgo-sh], [data-widgo-sh-keep])");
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
        expect(part, r.selector).toMatch(/\[data-widgo-sh/);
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

  it("follows the chat's themes, and leaves the page's to the keep button", () => {
    for (const theme of ["dark", "light"]) {
      const rule = rules.find((r) => r.selector === `[data-widgo-sh][data-theme="${theme}"]`);
      expect(rule?.body).toContain(`color-scheme: ${theme}`);
    }
    for (const r of rules) {
      if (/color-scheme:/.test(r.body)) expect(r.selector).not.toContain("[data-widgo-sh-keep]");
    }
  });

  it("resets the host's rules before the layout, which weighs the same", () => {
    const reset = rules.findIndex((r) => r.selector.includes(":where(button, a, input, ul"));
    const centred = rules.findIndex((r) => /margin-inline:\s*auto/.test(r.body));
    expect(reset).toBeGreaterThan(-1);
    expect(reset).toBeLessThan(centred);
  });

  it("puts no pseudo-element inside :is() or :where(), where it matches nothing", () => {
    expect(code).not.toMatch(/:(?:is|where)\([^)]*::/);
  });

  it("shapes every variant, both compare styles and both sides", () => {
    for (const s of [
      '[data-variant="tray"]',
      '[data-variant="stack"]',
      '[data-variant="bar"]',
      '[data-variant="edge"]',
      '[data-variant="zone"]',
      '[data-position="start"]',
      '[data-surface="glow"]',
      '[data-surface="frosted"]',
      "[data-widgo-sh-cards]",
      "[data-widgo-sh-table]",
      "[data-fullscreen]",
      ":dir(rtl)",
    ]) {
      expect(code, s).toContain(s);
    }
  });

  it("keeps an unused shelf off the page until a drag starts", () => {
    const unused = rules.find((r) => r.selector.includes("[data-empty]:not([data-dragging])"));
    expect(unused?.body).toMatch(/visibility:\s*hidden/);
    expect(unused?.body).toMatch(/opacity:\s*0/);
  });

  it("moves with transforms and opacity only", () => {
    for (const [, list] of code.matchAll(/transition:\s*([^;]+);/g)) {
      for (const one of (list as string).split(/,(?![^(]*\))/)) {
        expect(one.trim()).toMatch(
          /^(?:none|opacity|transform|translate|scale|visibility|color|background-color)\b/,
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

  it("gives under a press, and not under a key", () => {
    const press = rules.filter((r) => /:active/.test(r.selector));
    expect(press).toHaveLength(1);
    expect(press[0]?.body).toMatch(/transform:\s*scale\(0\.97\)/);
    expect(press[0]?.selector).toContain(":not(:focus-visible)");
    const held = rules.find((r) => r.selector.includes("[data-keys]"));
    expect(held?.body).toMatch(/transition:\s*none/);
    // A drag ended with Esc is still a drag: its picture flies back.
    expect(held?.selector).toContain(":not([data-widgo-sh-ghost]");
  });

  it("stands the cards behind the lip, each at its own lean", () => {
    const card = rules.find((r) => /rotate\(var\(--lean\)\)/.test(r.body));
    expect(card?.selector).toContain("[data-widgo-sh-thumb]");
    const lip = rules.find((r) => r.selector === "[data-widgo-sh] [data-widgo-sh-lip]");
    expect(lip?.body).toMatch(/z-index:\s*1/);
  });

  it("draws the drop area as one field, whose outline a full shelf doesn't darken", () => {
    const drop = rules.filter((r) => r.selector.includes("[data-widgo-sh-outline]"));
    const bodies = drop.map((r) => r.body).join(";");
    // A CSS border of 1.5px is drawn as 1px on a standard screen, and its dashes bunch at corners.
    expect(bodies).toMatch(/stroke-width:\s*1\.5/);
    expect(bodies).toMatch(/stroke-dasharray:/);
    expect(bodies).toMatch(/--widgo-sh-face:\s*var\(--widgo-surface\)/);
    const over = rules.filter((r) => /\[data-over\].*\[data-widgo-sh-drop\]/.test(r.selector));
    expect(over.length).toBeGreaterThan(0);
    for (const r of over) expect(r.selector).toContain(":not([data-full])");
  });

  it("gives the ghost no transition while it follows the pointer", () => {
    // It is moved every frame; a transition on top would lag, and its end would settle the flight.
    const own = rules.filter(
      (r) => /\[data-widgo-sh-ghost\]\S*$/.test(r.selector) && /transition:/.test(r.body),
    );
    expect(own.length).toBeGreaterThan(0);
    for (const r of own) expect(r.selector).toMatch(/data-phase="(?:land|back)"/);
  });

  it("draws the ghost at the size and centre the flight is measured with", () => {
    const ghost = rules.find((r) => r.selector === "[data-widgo-sh] [data-widgo-sh-ghost]");
    expect(ghost?.body).toMatch(/width:\s*132px/);
    expect(ghost?.body).toMatch(/margin:\s*-66px/);
    expect(ghost?.body).toMatch(/pointer-events:\s*none/);
  });

  it("lines the cards' rows up with each other", () => {
    expect(code).toMatch(/grid-template-rows:\s*subgrid/);
  });

  it("quiets the long press on items, on touch only", () => {
    const quiet = rules.filter((r) => /-webkit-touch-callout:\s*none/.test(r.body));
    expect(quiet).toHaveLength(1);
    expect(quiet[0]?.at.join()).toContain("pointer: coarse");
    expect(quiet[0]?.selector).toContain("[data-widgo-sh-item]");
  });

  it("hides the screen-reader text visually, in the keep button too", () => {
    const sr = rules.find((r) => r.selector.includes("[data-widgo-sr]"));
    expect(sr?.selector).toContain("[data-widgo-sh-keep]");
    expect(sr?.body).toMatch(/clip-path:\s*inset\(50%\)/);
  });

  it("resets the dialog without outranking the styled panel background", () => {
    // An element selector adds specificity: `[data-widgo-sh] dialog[...]` would beat it.
    for (const r of rules) {
      if (
        /background:\s*transparent/.test(r.body) &&
        r.selector.includes("[data-widgo-sh-panel]")
      ) {
        expect(r.selector, r.selector).not.toMatch(/(?:^|\s)dialog\[/);
      }
    }
  });
});
