import { defineConfig } from "tsdown";

const clientEntries = new Set([
  "index",
  "markdown/index",
  "emoji/index",
  "voice/index",
  "gif/index",
  "feedback/index",
  "consent/index",
  "changelog/index",
  "checklist/index",
  "permission/index",
  "away/index",
  "shelf/index",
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
    "consent/index": "src/consent/index.tsx",
    "changelog/index": "src/changelog/index.tsx",
    "checklist/index": "src/checklist/index.tsx",
    "permission/index": "src/permission/index.tsx",
    "away/index": "src/away/index.tsx",
    "shelf/index": "src/shelf/index.tsx",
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
    { from: "src/consent.css", to: "dist" },
    { from: "src/changelog.css", to: "dist" },
    { from: "src/checklist.css", to: "dist" },
    { from: "src/permission.css", to: "dist" },
    { from: "src/away.css", to: "dist" },
    { from: "src/shelf.css", to: "dist" },
  ],
  outputOptions: {
    // The pieces every widget shares stay in one chunk, so a new widget importing only some of
    // them doesn't split it and add an import to the entries already shipped.
    codeSplitting: {
      groups: [
        {
          name: "launcher",
          test: /src[\\/](core[\\/](store|disclosure)|react[\\/](icons|shared[\\/](dialog|button|launcher|refs)))\.tsx?$/,
        },
        {
          name: "use-store",
          test: /src[\\/]react[\\/]shared[\\/](use-store|disclosure-context)\.tsx?$/,
          priority: 1,
        },
      ],
    },
    banner: (chunk) => (chunk.isEntry && clientEntries.has(chunk.name) ? '"use client";' : ""),
  },
});
