/**
 * Cold start: a fresh browser context per sample (empty HTTP and code cache),
 * then the time from navigation start until the first render is in the DOM
 * (`window.firstRender`, set by a MutationObserver in the page's HTML) and the
 * first contentful paint. Pages: the counter and list + form apps
 * (bench/vs/counter.*, todo.*) in four stacks, and 1000 rows of the js-framework-benchmark table (bench/dom/src/*.ts, `?start`).
 *
 * Usage: node bench/vs/startup.ts [--runs=15] [--throttle=1,4] (needs `vite
 * preview` of bench/dom on :4173).
 */
import { chromium } from "playwright-core"

const flag = (name: string) =>
  process.argv
    .find((arg) => arg.startsWith(`--${name}=`))
    ?.slice(name.length + 3)
const runs = Number(flag("runs") ?? 15)
const throttles = (flag("throttle") ?? "1,4").split(",").map(Number)
const chrome =
  flag("chrome") ?? "/etc/profiles/per-user/neolectron/bin/google-chrome"

const pages: ReadonlyArray<readonly [string, string]> = [
  ...(["counter", "todo"] as const).flatMap((app) =>
    (
      [
        ["sigil", "sigil"],
        ["effectui", "effect/ui"],
        ["react", "React 19"],
        ["solid", "Solid 2"],
      ] as const
    ).map(
      ([fw, label]) =>
        [
          `${app === "todo" ? "list + form" : app}, ${label}`,
          `vs.html?app=${app}&fw=${fw}`,
        ] as const,
    ),
  ),
  ["1000 rows, vanilla", "?impl=vanilla&start"],
  ["1000 rows, sigil", "?impl=sigil&start"],
  ["1000 rows, effect/ui", "?impl=effectui&start"],
  ["1000 rows, React 19", "?impl=react&start"],
  ["1000 rows, Solid 2", "?impl=solid&start"],
]

const median = (xs: Array<number>) =>
  xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
})
const lines = [
  `| page | ${throttles.map((t) => `first render, CPU ×${t} (ms) | first paint, CPU ×${t} (ms)`).join(" | ")} | JS transferred |`,
  `|---|${throttles.map(() => "---:|---:").join("|")}|---:|`,
]
for (const [name, path] of pages) {
  const cells: Array<string> = []
  let bytes = 0
  for (const throttle of throttles) {
    const render: Array<number> = []
    const paint: Array<number> = []
    for (let i = 0; i < runs; i++) {
      const context = await browser.newContext()
      const page = await context.newPage()
      const cdp = await context.newCDPSession(page)
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle })
      await page.goto(`http://localhost:4173/${path}`)
      await page.waitForFunction(
        () =>
          "firstRender" in window &&
          performance.getEntriesByName("first-contentful-paint").length > 0,
      )
      const result = await page.evaluate(() => ({
        render: (window as never as { firstRender: number }).firstRender,
        paint: performance.getEntriesByName("first-contentful-paint")[0]!
          .startTime,
        bytes: performance
          .getEntriesByType("resource")
          .filter((entry) => entry.name.endsWith(".js"))
          .reduce(
            (sum, entry) =>
              sum + (entry as PerformanceResourceTiming).decodedBodySize,
            0,
          ),
      }))
      render.push(result.render)
      paint.push(result.paint)
      bytes = result.bytes
      await context.close()
    }
    cells.push(median(render).toFixed(1), median(paint).toFixed(1))
  }
  lines.push(
    `| ${name} | ${cells.join(" | ")} | ${(bytes / 1024).toFixed(1)} kB |`,
  )
}
await browser.close()
process.stdout.write(lines.join("\n") + "\n")
