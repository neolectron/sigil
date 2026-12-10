import { defineConfig } from "vite"

export default defineConfig({
  oxc: { jsx: { runtime: "automatic", importSource: "@sigil/jsx" } },
  resolve: { dedupe: ["effect"] },
})
