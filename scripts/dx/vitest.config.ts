import { defineConfig } from "vitest/config"

export default defineConfig({
  root: import.meta.dirname,
  test: {
    include: ["probes/runtime/*.test.{ts,tsx}"],
    environment: "happy-dom",
  },
  resolve: {
    conditions: ["development", "browser"],
    dedupe: ["effect", "react", "react-dom", "solid-js"],
  },
})
