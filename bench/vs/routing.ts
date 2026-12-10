/**
 * Router defaults on the same two-route app in four stacks (router.*.ts,
 * served by bench/dom/router.html): what hovering a link fetches, what the
 * screen shows while a slow page loads, and how long a click takes after a
 * hover. Every app runs with its router's defaults.
 *
 * 1. Hover: load `/`, hover "Item 42" for 500 ms, count the JS files fetched
 *    and the data loads started (`window.loads`).
 * 2. Pending: the item's data takes 2000 ms; click the link without hovering
 *    and record each distinct text of `<main>` with its time after the click.
 * 3. Hover then click: data takes 300 ms; hover 400 ms, click, time until the
 *    item's heading is in the DOM.
 *
 * Usage: node bench/vs/routing.ts [--runs=5] (needs `vite preview` of
 * bench/dom on :4173).
 */
import { chromium } from "playwright-core"

const flag = (name: string) =>
  process.argv
    .find((arg) => arg.startsWith(`--${name}=`))
    ?.slice(name.length + 3)
const runs = Number(flag("runs") ?? 5)
const chrome =
  flag("chrome") ?? "/etc/profiles/per-user/neolectron/bin/google-chrome"
const stacks: ReadonlyArray<readonly [string, string]> = [
  ["sigil", "sigil"],
  ["effectui", "effect/ui"],
  ["react", "TanStack + React 19"],
  ["solid", "Solid 2 + @solidjs/router"],
]

const median = (xs: Array<number>) =>
  xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
})

interface Clicked {
  states: Array<readonly [number, string]>
  done?: number
}

/** Opens `/` of one stack's app with an empty cache, settled. */
const open = (fw: string) =>
  browser.newContext().then((context) =>
    context.newPage().then((page) =>
      page
        .goto(`http://localhost:4173/router.html?fw=${fw}`)
        .then(() => page.waitForSelector("main h1"))
        .then(() => page.waitForLoadState("networkidle"))
        .then(() => ({ context, page })),
    ),
  )

/**
 * Sets the data delay, clicks "Item 42" without moving the pointer, and
 * records every distinct text of `<main>` until the item's heading is in.
 */
const clickItem = (
  page: Awaited<ReturnType<typeof open>>["page"],
  delay: number,
) =>
  page
    .evaluate((delay) => {
      ;(window as never as { loaderDelay: number }).loaderDelay = delay
      const main = () => document.querySelector("main")?.textContent ?? ""
      const clicked: Clicked = { states: [[0, main()]] }
      ;(window as never as { clicked: Clicked }).clicked = clicked
      const start = performance.now()
      const observer = new MutationObserver(() => {
        const text = main()
        if (text !== clicked.states[clicked.states.length - 1]![1])
          clicked.states.push([Math.round(performance.now() - start), text])
        if (document.querySelector("main h1")?.textContent === "Item 42") {
          observer.disconnect()
          clicked.done = performance.now() - start
        }
      })
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      })
      document.querySelector<HTMLAnchorElement>("a[href^='/items/']")!.click()
    }, delay)
    .then(() =>
      page.waitForFunction(
        () =>
          (window as never as { clicked: Clicked }).clicked.done !== undefined,
      ),
    )
    .then(() =>
      page.evaluate(() => (window as never as { clicked: Clicked }).clicked),
    )

const hover: Array<string> = [
  "| stack | JS files fetched on hover | data loads on hover |",
  "|---|---|---:|",
]
const pending: Array<string> = [
  "| stack | what `<main>` shows after a click, data taking 2000 ms (ms after click) |",
  "|---|---|",
]
const warm: Array<string> = [
  `| stack | click → item rendered after a 400 ms hover, data 300 ms (median of ${runs}) |`,
  "|---|---:|",
]
for (const [fw, label] of stacks) {
  {
    const { context, page } = await open(fw)
    const fetched: Array<string> = []
    page.on("request", (request) => {
      if (request.url().endsWith(".js"))
        fetched.push(
          request
            .url()
            .split("/")
            .pop()!
            .replace(/-[\w-]{8}\.js$/, ""),
        )
    })
    await page.hover("a[href^='/items/']")
    await page.waitForTimeout(500)
    const loads = await page.evaluate(
      () => (window as never as { loads?: number }).loads ?? 0,
    )
    hover.push(
      `| ${label} | ${fetched.length === 0 ? "none" : fetched.join(", ")} | ${loads} |`,
    )
    await context.close()
  }
  {
    const { context, page } = await open(fw)
    const { states } = await clickItem(page, 2000)
    pending.push(
      `| ${label} | ${states.map(([t, text]) => `${t}: "${text}"`).join(" → ")} |`,
    )
    await context.close()
  }
  {
    const samples: Array<number> = []
    for (let i = 0; i < runs; i++) {
      const { context, page } = await open(fw)
      await page.evaluate(() => {
        ;(window as never as { loaderDelay: number }).loaderDelay = 300
      })
      await page.hover("a[href^='/items/']")
      await page.waitForTimeout(400)
      samples.push((await clickItem(page, 300)).done!)
      await context.close()
    }
    warm.push(`| ${label} | ${median(samples).toFixed(0)} ms |`)
  }
}
await browser.close()
process.stdout.write([...hover, "", ...pending, "", ...warm].join("\n") + "\n")
