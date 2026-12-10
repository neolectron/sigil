import solid from "vite-plugin-solid"
import { defineConfig } from "vite"

// Solid's JSX compiler sees only `*.solid.tsx` (and @solidjs/router's JSX
// source); sigil and effect/ui use builders and React uses `createElement`,
// so no other file has JSX for it to claim.
export const solidFiles = [/\.solid\.tsx$/, /@solidjs\/router\/dist\/.*\.jsx$/]

// `vite build` builds the benchmark pages; `vite build --mode router` then
// adds router.html to the same dist. Two builds keep the router apps' code
// (Schema, routers) out of the chunks the startup pages share.
export default defineConfig(({ mode }) => ({
  plugins: [solid({ include: solidFiles })],
  resolve: { dedupe: ["effect", "react", "react-dom", "solid-js"] },
  build: {
    emptyOutDir: mode !== "router",
    rollupOptions: {
      input:
        mode === "router"
          ? { router: new URL("router.html", import.meta.url).pathname }
          : {
              index: new URL("index.html", import.meta.url).pathname,
              vs: new URL("vs.html", import.meta.url).pathname,
            },
    },
  },
}))
