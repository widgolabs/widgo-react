import { defineConfig } from "tsdown";

const clientEntries = new Set([
  "index",
  "markdown/index",
  "emoji/index",
  "voice/index",
  "gif/index",
  "feedback/index",
]);

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "adapters/index": "src/adapters/index.ts",
    "markdown/index": "src/markdown/index.tsx",
    "emoji/index": "src/emoji/index.tsx",
    "voice/index": "src/voice/index.tsx",
    "gif/index": "src/gif/index.tsx",
    "feedback/index": "src/feedback/index.tsx",
  },
  format: "esm",
  platform: "neutral",
  dts: true,
  deps: { neverBundle: ["react", "react-dom", "react/jsx-runtime"] },
  copy: [
    { from: "src/styles.css", to: "dist" },
    { from: "src/motion.css", to: "dist" },
    { from: "src/tools.css", to: "dist" },
    { from: "src/feedback.css", to: "dist" },
  ],
  outputOptions: {
    banner: (chunk) => (chunk.isEntry && clientEntries.has(chunk.name) ? '"use client";' : ""),
  },
});
