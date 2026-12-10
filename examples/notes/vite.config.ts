import { defineConfig } from "vite"

export default defineConfig({
  oxc: { jsx: { runtime: "automatic", importSource: "sigil" } },
  resolve: { dedupe: ["effect"] },
})
