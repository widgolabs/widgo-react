import { defineConfig } from "tsdown";

const clientChunks = new Set([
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
  // Not conflict/index: its mergeRecords also runs on a server, so only its interface is marked.
  "conflict-ui",
  "impact/index",
  // Not cart/index either, for its compareCart.
  "cart-ui",
  // Nor outbox/index: a module that a server loads too may create its store.
  "outbox-ui",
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
    "conflict/index": "src/conflict/index.tsx",
    "impact/index": "src/impact/index.tsx",
    "cart/index": "src/cart/index.tsx",
    "outbox/index": "src/outbox/index.tsx",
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
    { from: "src/conflict.css", to: "dist" },
    { from: "src/impact.css", to: "dist" },
    { from: "src/cart.css", to: "dist" },
    { from: "src/outbox.css", to: "dist" },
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
        { name: "conflict-merge", test: /src[\\/]core[\\/]conflict-merge\.ts$/ },
        {
          name: "conflict-ui",
          test: /src[\\/](core[\\/]conflict\.ts|conflict[\\/](?!index)[\w-]+\.tsx?)$/,
        },
        // A group takes what it imports along, and the chat would load the cart for its URLs.
        { name: "url", test: /src[\\/]core[\\/]url\.ts$/, priority: 1 },
        { name: "cart-compare", test: /src[\\/]core[\\/]cart-compare\.ts$/ },
        {
          name: "cart-ui",
          test: /src[\\/](core[\\/]cart\.ts|cart[\\/](?!index)[\w-]+\.tsx?)$/,
        },
        { name: "outbox-core", test: /src[\\/]core[\\/]outbox(-turn)?\.ts$/ },
        { name: "outbox-ui", test: /src[\\/]outbox[\\/](?!index)[\w-]+\.tsx?$/ },
      ],
    },
    banner: (chunk) => (clientChunks.has(chunk.name) ? '"use client";' : ""),
  },
});
