import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: [
      "packages/*/test/**/*.test.{ts,tsx}",
      "examples/*/src/**/*.test.{ts,tsx}",
      "examples/*/test/**/*.test.{ts,tsx}",
      "docs/guide/snippets/**/*.test.{ts,tsx}",
    ],
    environment: "happy-dom",
  },
  oxc: { jsx: { runtime: "automatic", importSource: "@sigil/jsx" } },
  resolve: { dedupe: ["effect", "react", "react-dom"] },
})
