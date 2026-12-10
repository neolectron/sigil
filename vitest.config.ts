import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: [
      "packages/*/test/**/*.test.{ts,tsx}",
      "examples/*/src/**/*.test.{ts,tsx}",
    ],
    environment: "happy-dom",
    benchmark: { include: ["packages/*/test/**/*.bench.ts"] },
  },
  resolve: { dedupe: ["effect"] },
})
