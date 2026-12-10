/**
 * Runs the js-framework-benchmark operations in headless Chrome for each
 * implementation in bench/dom and prints the median script + layout time.
 * Usage: node bench/run.ts [--impls=vanilla,sigil,solid,effectui,react] [--runs=12] [--chrome=path]
 * An operation that returns a promise (effect/ui renders on a microtask) is
 * awaited inside the timed span; synchronous ones are not.
 * (needs `vite preview` of bench/dom on :4173: `pnpm bench:dom`).
 */
import { chromium } from "playwright-core"

const flag = (name: string) =>
  process.argv
    .find((arg) => arg.startsWith(`--${name}=`))
    ?.slice(name.length + 3)
const chrome =
  flag("chrome") ?? "/etc/profiles/per-user/neolectron/bin/google-chrome"
const impls = (flag("impls") ?? "vanilla,sigil,react").split(",")
const runs = Number(flag("runs") ?? 12)

type Op = { readonly name: string; readonly setup: string; readonly op: string }
const ops: ReadonlyArray<Op> = [
  { name: "create 1k rows", setup: "b.clear()", op: "b.run()" },
  { name: "replace 1k rows", setup: "b.run()", op: "b.run()" },
  { name: "update every 10th", setup: "b.run()", op: "b.update()" },
  { name: "select row", setup: "b.run()", op: "b.select(500)" },
  { name: "swap rows", setup: "b.run()", op: "b.swap()" },
  { name: "remove row", setup: "b.run()", op: "b.remove(500)" },
  { name: "create 10k rows", setup: "b.clear()", op: "b.runLots()" },
  { name: "append 1k to 1k", setup: "b.run()", op: "b.add()" },
  { name: "clear 1k rows", setup: "b.run()", op: "b.clear()" },
]

const median = (xs: Array<number>) =>
  xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"],
})
const results: Record<string, Record<string, string>> = {}
for (const impl of impls) {
  const page = await browser.newPage()
  await page.goto(`http://localhost:4173/?impl=${impl}`)
  await page.waitForFunction(() => "bench" in window)
  results[impl] = {}
  for (const { name, setup, op } of ops) {
    const samples: Array<number> = []
    for (let i = 0; i < runs + 2; i++) {
      const time = await page.evaluate(
        ([setup, op]) => {
          type Done = void | Promise<void>
          const b = (
            window as never as { bench: Record<string, (n?: number) => Done> }
          ).bench
          const timed = () => {
            void document.body.offsetHeight
            ;(window as never as { gc: () => void }).gc()
            const start = performance.now()
            const end = () => {
              void document.body.offsetHeight
              return performance.now() - start
            }
            const done = new Function("b", `return ${op}`)(b) as Done
            return done === undefined ? end() : done.then(end)
          }
          const settle = new Function("b", `return ${setup}`)(b) as Done
          return settle === undefined ? timed() : settle.then(timed)
        },
        [setup, op] as const,
      )
      if (i >= 2) samples.push(time)
    }
    results[impl]![name] = median(samples).toFixed(1)
  }
  // Promise-returning implementations need the runs settled first.
  await page.evaluate(
    () =>
      (window as never as { bench: Record<string, () => void | Promise<void>> })
        .bench["run"]!() ?? undefined,
  )
  const extra = await page.evaluate(() => {
    const b = (
      window as never as { bench: Record<string, () => void | Promise<void>> }
    ).bench
    const gc = (window as never as { gc: () => void }).gc
    gc()
    gc()
    const memory = (
      performance as never as { memory: { usedJSHeapSize: number } }
    ).memory.usedJSHeapSize
    const nodes = document.getElementById("tbody")!.querySelectorAll("*").length
    const all = document.createTreeWalker(
      document.getElementById("tbody")!,
      NodeFilter.SHOW_ALL,
    )
    let count = 0
    while (all.nextNode()) count++
    const observer = new MutationObserver(() => {})
    observer.observe(document.getElementById("tbody")!, {
      childList: true,
      subtree: true,
    })
    const moves = () =>
      observer
        .takeRecords()
        .reduce((n, r) => n + r.addedNodes.length + r.removedNodes.length, 0)
    const result = (swapMutations: number) => ({
      memory: (memory / 1e6).toFixed(1) + " MB",
      elements: String(nodes),
      nodes: String(count),
      swapMutations: String(swapMutations),
    })
    const swapped = b["swap"]!()
    return swapped === undefined
      ? result(moves())
      : swapped.then(() => result(moves()))
  })
  results[impl]!["heap after 1k rows"] = extra.memory
  results[impl]!["DOM nodes for 1k rows"] = extra.nodes
  results[impl]!["node moves for a swap"] = extra.swapMutations
  await page.close()
}
await browser.close()

const rows = Object.keys(results[impls[0]!]!)
const lines = [
  `| operation (ms, median of ${runs}) | ${impls.join(" | ")} |`,
  `|---|${impls.map(() => "---:").join("|")}|`,
]
for (const row of rows)
  lines.push(
    `| ${row} | ${impls.map((impl) => results[impl]![row]).join(" | ")} |`,
  )
process.stdout.write(lines.join("\n") + "\n")
