/**
 * Loads a dev server page in headless Chrome, visits the given paths, and
 * reports module requests, time to the first <main>, and full page reloads
 * (a reload means Vite discovered a new dependency after start).
 * Usage: node bench/dev-load.ts http://localhost:5201 /notes /settings
 */
import { chromium } from "playwright-core"

const [base, ...paths] = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: "/etc/profiles/per-user/neolectron/bin/google-chrome",
  headless: true,
})
const page = await browser.newPage()
let requests = 0
let reloads = 0
page.on("request", () => requests++)
page.on("load", () => reloads++)
const start = performance.now()
await page.goto(base!)
await page.waitForSelector("main, #app *")
const firstRender = performance.now() - start
for (const path of paths) {
  await page.evaluate(
    (href) =>
      document.querySelector<HTMLAnchorElement>(`a[href='${href}']`)?.click(),
    path,
  )
  await page.waitForTimeout(2500)
}
process.stdout.write(
  `first render ${firstRender.toFixed(0)} ms, ${requests} requests, ${reloads - 1} reloads after the first load, at ${page.url()}\n`,
)
await browser.close()
