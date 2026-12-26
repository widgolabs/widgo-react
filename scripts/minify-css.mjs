// Minifies the copied stylesheets in place after tsdown. The src/ files stay readable.
import { readFileSync, writeFileSync } from "node:fs";
import { transform } from "esbuild";

// Fail the build if minification ever rewrites what the widget depends on.
const checks = {
  "dist/styles.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:has\(/,
    /field-sizing:content/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
  ],
  "dist/motion.css": [/data-reply-animation/, /prefers-reduced-motion:reduce/, /widgo-chunk-blur/],
  "dist/tools.css": [
    /color-mix\(/,
    /backdrop-filter:blur\(30px\)/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
    /--widgo-accent/,
  ],
  "dist/consent.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/changelog.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /line-clamp:2/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/checklist.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /@container \(min-width: ?480px\)/,
    /repeat\(var\(--n\),min-content\)/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/permission.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:has\(/,
    /@starting-style/,
    /--widgo-z:\s*2147483000\b/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/away.css": [
    /light-dark\(/,
    /color-mix\(/,
    /--widgo-z:\s*2147483000\b/,
    /@starting-style/,
    /grid-template:0fr/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/shelf.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /grid-template-rows:subgrid/,
    /@starting-style/,
    /-webkit-touch-callout:none/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/conflict.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:has\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /container-type:inline-size/,
    /@container \(min-width: ?560px\)/,
    /field-sizing:content/,
    /@starting-style/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/impact.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:has\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /container-type:inline-size/,
    /@container \(min-width: ?420px\)/,
    /@starting-style/,
    /-webkit-touch-callout:none/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/cart.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:has\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /container-type:inline-size/,
    /@container \(min-width: ?420px\)/,
    /@starting-style/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/outbox.css": [
    /light-dark\(/,
    /color-mix\(/,
    /--widgo-z:\s*2147483000\b/,
    /container-type:inline-size/,
    /@container \(min-width: ?480px\)/,
    /@starting-style/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
  "dist/feedback.css": [
    /light-dark\(/,
    /color-mix\(/,
    /:dir\(rtl\)/,
    /--widgo-z:\s*2147483000\b/,
    /prefers-reduced-motion:reduce/,
    /forced-colors:active/,
  ],
};

for (const [file, required] of Object.entries(checks)) {
  const source = readFileSync(file, "utf8");
  // esbuild, not lightningcss: lightningcss stores numbers as f32 and rewrites
  // --widgo-z: 2147483000 to 2147480000. "esnext" means nothing is downleveled.
  const { code, warnings } = await transform(source, {
    loader: "css",
    minify: true,
    target: "esnext",
  });
  for (const w of warnings) console.warn(`${file}: ${w.text}`);
  for (const feature of required) {
    if (!feature.test(code)) throw new Error(`minified ${file} lost ${feature}`);
  }
  writeFileSync(file, code);
  console.log(`${file}: ${source.length} B -> ${code.length} B`);
}
