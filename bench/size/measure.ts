/**
 * Builds each entry alone, minified and tree-shaken the way `@sigil/vite`
 * builds apps, and prints its size (all chunks, lazy ones included).
 * Usage: node bench/size/measure.ts [--app] [--plain] [entry...]
 * `--app` builds the entry as an application instead of a library: Vite then
 * minifies identifiers too, as it does for a real app. `--plain` leaves
 * `@sigil/vite` out (plain Vite), to check its tree-shaking settings do not
 * favour one stack. `*.solid.tsx` entries also get vite-plugin-solid.
 */
import { gzipSync } from "node:zlib"
import { sigil } from "@sigil/vite"
import solid from "vite-plugin-solid"
import { build } from "vite"
import { solidFiles } from "../dom/vite.config.ts"

const dir = import.meta.dirname
const app = process.argv.includes("--app")
const plain = process.argv.includes("--plain")
const args = process.argv
  .slice(2)
  .filter((arg) => arg !== "--app" && arg !== "--plain")
const entries =
  args.length > 0
    ? args
    : [
        "effect-core.ts",
        "findmyway.ts",
        "httprouter.ts",
        "sigil-router.ts",
        // The same apps in four stacks (docs/comparison.md).
        ...["counter", "todo", "router"].flatMap((name) => [
          `../vs/${name}.sigil.ts`,
          `../vs/${name}.effectui.ts`,
          `../vs/${name}.react.ts`,
          `../vs/${name}.solid.tsx`,
        ]),
      ]

const rows: Array<string> = []
for (const entry of entries) {
  const result = await build({
    root: dir,
    configFile: false,
    logLevel: "silent",
    plugins: [
      ...(plain ? [] : [sigil()]),
      ...(entry.endsWith(".solid.tsx") ? [solid({ include: solidFiles })] : []),
    ],
    resolve: { dedupe: ["react", "react-dom", "solid-js"] },
    build: {
      write: false,
      minify: true,
      ...(app
        ? { rollupOptions: { input: new URL(entry, import.meta.url).pathname } }
        : {
            lib: {
              entry: new URL(entry, import.meta.url).pathname,
              formats: ["es"],
              fileName: "out",
            },
          }),
    },
  })
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
    "output" in r ? r.output : [],
  )
  const code = outputs.map((o) => ("code" in o ? o.code : "")).join("")
  rows.push(
    `| ${entry} | ${(code.length / 1024).toFixed(1)} kB | ${(gzipSync(code).length / 1024).toFixed(1)} kB |`,
  )
}
process.stdout.write(
  ["| entry | min | min+gzip |", "|---|---:|---:|", ...rows].join("\n") + "\n",
)
