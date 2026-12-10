/**
 * Builds each entry alone, minified and tree-shaken the way `@sigil/vite`
 * builds apps, and prints its size. Usage: node bench/size/measure.ts [entry...]
 */
import { gzipSync } from "node:zlib"
import { sigil } from "@sigil/vite"
import { build } from "vite"

const dir = import.meta.dirname
const entries =
  process.argv.length > 2
    ? process.argv.slice(2)
    : ["effect-core.ts", "findmyway.ts", "httprouter.ts", "sigil-router.ts"]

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
      lib: {
        entry: new URL(entry, import.meta.url).pathname,
        formats: ["es"],
        fileName: "out",
      },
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
