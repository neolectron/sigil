import { design } from "@sigil/design/vite"
import { sigil } from "@sigil/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [sigil(), design()],
  oxc: { jsx: { runtime: "automatic", importSource: "react" } },
  resolve: { dedupe: ["react", "react-dom"] },
})
