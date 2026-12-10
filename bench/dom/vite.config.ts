import { defineConfig } from "vite"

export default defineConfig({
  resolve: { dedupe: ["effect", "react", "react-dom"] },
})
