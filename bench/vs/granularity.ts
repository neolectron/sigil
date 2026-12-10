/**
 * What one click changes in the DOM, on the same page in sigil, effect/ui,
 * Solid 2 and React 19 (memoised): a header, 1000 static items and a counter
 * (granularity.*.ts). For each shape it records, in headless Chrome:
 * MutationObserver records, DOM nodes touched, which user functions re-ran,
 * and the time from the click to the forced layout.
 *
 * The `-lazy` shapes exist where the framework has an opt-in to skip an
 * unchanged subtree: effect/ui's `h.lazy` and React's `useMemo`.
 *
 * Usage: node bench/vs/granularity.ts [--runs=31] [--fw=sigil,effectui,solid,react] (needs `vite preview` of
 * bench/dom on :4173, see docs/vs-effect-ui.md).
 */
import { chromium } from "playwright-core"

const flag = (name: string) =>
  process.argv
    .find((arg) => arg.startsWith(`--${name}=`))
    ?.slice(name.length + 3)
const runs = Number(flag("runs") ?? 31)
const chrome =
  flag("chrome") ?? "/etc/profiles/per-user/neolectron/bin/google-chrome"
const variants = [
  "nested",
  "lifted",
  "lifted-lazy",
  "same",
  "same-lazy",
  "rows",
]
const frameworks = (flag("fw") ?? "sigil,effectui,solid,react").split(",")
const lazyVariants: Record<string, ReadonlyArray<string>> = {
  effectui: ["lifted-lazy", "same-lazy"],
  react: ["same-lazy"],
}
const labels: Record<string, string> = {
  effectui: "effect/ui",
  solid: "Solid 2",
  react: "React 19",
}

interface Page {
  readonly vs: {
    readonly runs: Record<string, number>
    readonly mount: () => unknown
  }
  readonly gc: () => void
}

const median = (xs: Array<number>) =>
  xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"],
})

const out: Array<string> = []
const timing: Array<string> = [
  `| shape | framework | 1 click (ms, median of ${runs} × 10 clicks) | 100 clicks, one flush each (ms) | 100 clicks in one task (ms) | re-runs for 100 clicks |`,
  "|---|---|---:|---:|---:|---|",
]
out.push(
  "| shape | framework | mutation records for 1 click | DOM nodes touched | functions re-run for 1 click |",
  "|---|---|---|---:|---|",
)
for (const variant of variants) {
  for (const fw of frameworks) {
    if (variant.endsWith("-lazy") && !lazyVariants[fw]?.includes(variant))
      continue
    const page = await browser.newPage()
    await page.goto(
      `http://localhost:4173/vs.html?app=granularity&fw=${fw}&variant=${variant}`,
    )
    await page.waitForFunction(() => "vs" in window)
    const once = await page.evaluate(() => {
      const w = window as never as Page
      const app = document.getElementById("app")!
      const button = document.getElementById("inc")!
      const name = (node: Node): string =>
        node.nodeType === Node.TEXT_NODE
          ? `text in ${name(node.parentNode!)}`
          : `${node.nodeName.toLowerCase()}${(node as Element).id ? `#${(node as Element).id}` : ""}`
      // Warm up, then record one click.
      button.click()
      return Promise.resolve().then(() => {
        for (const key of Object.keys(w.vs.runs)) delete w.vs.runs[key]
        // The callback can run before the `then` below (sigil writes
        // synchronously), so records are collected from both places.
        const records: Array<MutationRecord> = []
        const observer = new MutationObserver((batch) => records.push(...batch))
        observer.observe(app, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        })
        button.click()
        return Promise.resolve().then(() => {
          records.push(...observer.takeRecords())
          observer.disconnect()
          const touched = new Set<Node>()
          const kinds = new Map<string, number>()
          for (const record of records) {
            touched.add(record.target)
            for (const node of record.addedNodes) touched.add(node)
            for (const node of record.removedNodes) touched.add(node)
            const kind =
              record.type === "attributes"
                ? `attribute ${record.attributeName} on ${name(record.target)}`
                : record.type === "characterData"
                  ? `characterData on ${name(record.target)}`
                  : `childList on ${name(record.target)} (+${record.addedNodes.length} −${record.removedNodes.length})`
            kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
          }
          return {
            records: [...kinds].map(([k, n]) => (n > 1 ? `${n}× ${k}` : k)),
            touched: touched.size,
            runs: { ...w.vs.runs },
          }
        })
      })
    })
    const label = labels[fw] ?? fw
    const runsText = (r: Record<string, number>) =>
      Object.entries(r)
        .map(([k, n]) => `${k} ×${n}`)
        .join(", ") || "none"
    out.push(
      `| ${variant} | ${label} | ${once.records.join("; ") || "none"} | ${once.touched} | ${runsText(once.runs)} |`,
    )

    // performance.now() is coarsened to 0.1 ms, so one sample is 10 clicks,
    // each followed by its flush and a forced layout.
    const single: Array<number> = []
    for (let i = 0; i < runs; i++) {
      single.push(
        await page.evaluate(() => {
          const button = document.getElementById("inc")!
          void document.body.offsetHeight
          const start = performance.now()
          let chain = Promise.resolve()
          for (let i = 0; i < 10; i++)
            chain = chain.then(() => {
              button.click()
              return Promise.resolve().then(
                () => void document.body.offsetHeight,
              )
            })
          return chain.then(() => (performance.now() - start) / 10)
        }),
      )
    }
    const hundred = await page.evaluate(() => {
      const w = window as never as Page
      const button = document.getElementById("inc")!
      for (const key of Object.keys(w.vs.runs)) delete w.vs.runs[key]
      void document.body.offsetHeight
      const start = performance.now()
      let chain = Promise.resolve()
      for (let i = 0; i < 100; i++)
        chain = chain.then(() => {
          button.click()
          return Promise.resolve().then(() => void document.body.offsetHeight)
        })
      return chain.then(() => ({
        time: performance.now() - start,
        runs: { ...w.vs.runs },
      }))
    })
    const burst = await page.evaluate(() => {
      const button = document.getElementById("inc")!
      void document.body.offsetHeight
      const start = performance.now()
      for (let i = 0; i < 100; i++) button.click()
      return Promise.resolve().then(() => {
        void document.body.offsetHeight
        return performance.now() - start
      })
    })
    timing.push(
      `| ${variant} | ${label} | ${median(single).toFixed(3)} | ${hundred.time.toFixed(1)} | ${burst.toFixed(1)} | ${runsText(hundred.runs)} |`,
    )
    await page.close()
  }
}

// Heap retained by a mounted page: GC, mount, GC, compare.
const heap: Array<string> = [
  "| page | framework | heap retained after mount | DOM nodes |",
  "|---|---|---:|---:|",
]
for (const variant of ["same", "texts"]) {
  for (const fw of frameworks) {
    const samples: Array<number> = []
    let nodes = 0
    for (let i = 0; i < 5; i++) {
      const page = await browser.newPage()
      await page.goto(
        `http://localhost:4173/vs.html?app=granularity&fw=${fw}&variant=${variant}&defer`,
      )
      await page.waitForFunction(() => "vs" in window)
      const result = await page.evaluate(() => {
        const w = window as never as Page
        const used = () =>
          (performance as never as { memory: { usedJSHeapSize: number } })
            .memory.usedJSHeapSize
        w.gc()
        w.gc()
        const before = used()
        return Promise.resolve(w.vs.mount()).then(() => {
          w.gc()
          w.gc()
          const walker = document.createTreeWalker(
            document.getElementById("app")!,
            NodeFilter.SHOW_ALL,
          )
          let count = 0
          while (walker.nextNode()) count++
          return { bytes: used() - before, nodes: count }
        })
      })
      samples.push(result.bytes)
      nodes = result.nodes
      await page.close()
    }
    heap.push(
      `| ${variant === "texts" ? "10 000 bound text nodes" : "header + 1000 items + counter"} | ${labels[fw] ?? fw} | ${(median(samples) / 1e6).toFixed(2)} MB | ${nodes} |`,
    )
  }
}
await browser.close()
process.stdout.write([...out, "", ...timing, "", ...heap].join("\n") + "\n")
