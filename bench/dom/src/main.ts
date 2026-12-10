import type { Bench } from "./data.ts"

// Each implementation is its own chunk, so a page loads only the one it runs.
const implementations: Record<
  string,
  () => Promise<(tbody: HTMLElement) => Bench | Promise<Bench>>
> = {
  vanilla: () => import("./vanilla.ts").then((m) => m.vanilla),
  sigil: () => import("./sigil.ts").then((m) => m.sigil),
  react: () => import("./react.ts").then((m) => m.react),
  solid: () => import("./solid.solid.tsx").then((m) => m.solid),
  effectui: () => import("./effectui.ts").then((m) => m.effectui),
}
const params = new URLSearchParams(location.search)
const make = await implementations[params.get("impl") ?? "sigil"]!()
const bench = await make(document.getElementById("tbody")!)
// `?start` renders 1000 rows at load, for bench/vs/startup.ts.
if (params.has("start")) await bench.run()
;(window as unknown as { bench: Bench }).bench = bench
