import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The example renders the sources, the same way the dev server aliases them, so a tool
  // imported from src/ shares the widget's context. The built package is checked by publint,
  // attw and size-limit.
  resolve: {
    alias: [
      { find: /^@widgo\/react$/, replacement: resolve(import.meta.dirname, "../src/index.ts") },
      {
        find: /^@widgo\/react\/markdown$/,
        replacement: resolve(import.meta.dirname, "../src/markdown/index.tsx"),
      },
      {
        find: /^@widgo\/react\/adapters$/,
        replacement: resolve(import.meta.dirname, "../src/adapters/index.ts"),
      },
      {
        find: /^@widgo\/react\/feedback$/,
        replacement: resolve(import.meta.dirname, "../src/feedback/index.tsx"),
      },
      {
        find: /^@widgo\/react\/feedback\.css$/,
        replacement: resolve(import.meta.dirname, "../src/feedback.css"),
      },
      {
        find: /^@widgo\/react\/consent$/,
        replacement: resolve(import.meta.dirname, "../src/consent/index.tsx"),
      },
      {
        find: /^@widgo\/react\/consent\.css$/,
        replacement: resolve(import.meta.dirname, "../src/consent.css"),
      },
      {
        find: /^@widgo\/react\/changelog$/,
        replacement: resolve(import.meta.dirname, "../src/changelog/index.tsx"),
      },
      {
        find: /^@widgo\/react\/changelog\.css$/,
        replacement: resolve(import.meta.dirname, "../src/changelog.css"),
      },
      {
        find: /^@widgo\/react\/checklist$/,
        replacement: resolve(import.meta.dirname, "../src/checklist/index.tsx"),
      },
      {
        find: /^@widgo\/react\/checklist\.css$/,
        replacement: resolve(import.meta.dirname, "../src/checklist.css"),
      },
      {
        find: /^@widgo\/react\/permission$/,
        replacement: resolve(import.meta.dirname, "../src/permission/index.tsx"),
      },
      {
        find: /^@widgo\/react\/permission\.css$/,
        replacement: resolve(import.meta.dirname, "../src/permission.css"),
      },
      {
        find: /^@widgo\/react\/away$/,
        replacement: resolve(import.meta.dirname, "../src/away/index.tsx"),
      },
      {
        find: /^@widgo\/react\/away\.css$/,
        replacement: resolve(import.meta.dirname, "../src/away.css"),
      },
      {
        find: /^@widgo\/react\/shelf$/,
        replacement: resolve(import.meta.dirname, "../src/shelf/index.tsx"),
      },
      {
        find: /^@widgo\/react\/shelf\.css$/,
        replacement: resolve(import.meta.dirname, "../src/shelf.css"),
      },
      {
        find: /^@widgo\/react\/conflict$/,
        replacement: resolve(import.meta.dirname, "../src/conflict/index.tsx"),
      },
      {
        find: /^@widgo\/react\/conflict\.css$/,
        replacement: resolve(import.meta.dirname, "../src/conflict.css"),
      },
      {
        find: /^@widgo\/react\/impact$/,
        replacement: resolve(import.meta.dirname, "../src/impact/index.tsx"),
      },
      {
        find: /^@widgo\/react\/impact\.css$/,
        replacement: resolve(import.meta.dirname, "../src/impact.css"),
      },
      {
        find: /^@widgo\/react\/cart$/,
        replacement: resolve(import.meta.dirname, "../src/cart/index.tsx"),
      },
      {
        find: /^@widgo\/react\/cart\.css$/,
        replacement: resolve(import.meta.dirname, "../src/cart.css"),
      },
      {
        find: /^@widgo\/react\/outbox$/,
        replacement: resolve(import.meta.dirname, "../src/outbox/index.tsx"),
      },
      {
        find: /^@widgo\/react\/outbox\.css$/,
        replacement: resolve(import.meta.dirname, "../src/outbox.css"),
      },
      {
        find: /^@widgo\/react\/styles\.css$/,
        replacement: resolve(import.meta.dirname, "../src/styles.css"),
      },
      {
        find: /^@widgo\/react\/motion\.css$/,
        replacement: resolve(import.meta.dirname, "../src/motion.css"),
      },
    ],
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        hostile: resolve(import.meta.dirname, "hostile.html"),
        feedback: resolve(import.meta.dirname, "feedback.html"),
        consent: resolve(import.meta.dirname, "consent.html"),
        changelog: resolve(import.meta.dirname, "changelog.html"),
        checklist: resolve(import.meta.dirname, "checklist.html"),
        permission: resolve(import.meta.dirname, "permission.html"),
        away: resolve(import.meta.dirname, "away.html"),
        leaks: resolve(import.meta.dirname, "leaks.html"),
        shelf: resolve(import.meta.dirname, "shelf.html"),
        conflict: resolve(import.meta.dirname, "conflict.html"),
        impact: resolve(import.meta.dirname, "impact.html"),
        cart: resolve(import.meta.dirname, "cart.html"),
        outbox: resolve(import.meta.dirname, "outbox.html"),
      },
    },
  },
});
