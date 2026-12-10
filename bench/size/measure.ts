/**
 * Builds each entry alone, minified and tree-shaken the way `@sigil/vite`
 * builds apps, and prints its size. Usage: node bench/size/measure.ts [--app] [entry...]
 * `--app` builds the entry as an application instead of a library: Vite then
 * minifies identifiers too, as it does for a real app.
 */
import { gzipSync } from "node:zlib"
import { sigil } from "@sigil/vite"
import { build } from "vite"

const dir = import.meta.dirname
const app = process.argv.includes("--app")
const args = process.argv.slice(2).filter((arg) => arg !== "--app")
const entries =
  args.length > 0
    ? args
    : [
        "effect-core.ts",
        "findmyway.ts",
        "httprouter.ts",
        "sigil-router.ts",
        // The same apps in sigil and effect/ui (docs/vs-effect-ui.md).
        "../vs/counter.sigil.ts",
        "../vs/counter.effectui.ts",
        "../vs/todo.sigil.ts",
        "../vs/todo.effectui.ts",
      ]

const rows: Array<string> = []
for (const entry of entries) {
  const result = await build({
    root: dir,
    configFile: false,
    logLevel: "silent",
    plugins: [sigil()],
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
