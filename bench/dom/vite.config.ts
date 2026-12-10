import { defineConfig } from "vite"

export default defineConfig({
  resolve: { dedupe: ["effect", "react", "react-dom"] },
  build: {
    rollupOptions: {
      input: {
        index: new URL("index.html", import.meta.url).pathname,
        vs: new URL("vs.html", import.meta.url).pathname,
      },
    },
  },
})
