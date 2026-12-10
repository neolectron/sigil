/**
 * Checks the dashboard's SSE feed in headless Chrome: one connection while
 * Live, closed on Pause, reopened on Resume, and only text/class mutations in
 * the price table. Needs the dashboard dev server on :5192.
 */
import { chromium } from "playwright-core"

const browser = await chromium.launch({
  executablePath: "/etc/profiles/per-user/neolectron/bin/google-chrome",
  headless: true,
})
const page = await browser.newPage()
const errors: Array<string> = []
page.on("pageerror", (e) => errors.push(String(e)))
const sse = { opened: 0, closed: 0 }
const isQuotes = (url: string) => url.endsWith("/api/quotes")
page.on("request", (r) => void (isQuotes(r.url()) && sse.opened++))
page.on("requestfinished", (r) => void (isQuotes(r.url()) && sse.closed++))
page.on("requestfailed", (r) => void (isQuotes(r.url()) && sse.closed++))
await page.goto("http://localhost:5192/")
await page.waitForSelector("table")
await page.evaluate(() => {
  const w = window as unknown as { records: Array<string> }
  w.records = []
  new MutationObserver((list) =>
    w.records.push(
      ...list.map(
        (r) =>
          `${r.type}:${r.type === "attributes" ? r.attributeName : r.target.nodeName}`,
      ),
    ),
  ).observe(document.querySelector("tbody")!, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  })
})
const records = () =>
  page.evaluate(() => (window as unknown as { records: Array<string> }).records)
await page.click("text=Connect")
await page.waitForSelector("text=Live", { timeout: 6000 })
await page.waitForTimeout(1500)
const live = { ...sse }
const liveRecords = await records()
const ticks = await page.textContent("section p")
await page.click("text=Pause")
await page.waitForTimeout(400)
const paused = { ...sse }
const before = (await records()).length
await page.waitForTimeout(800)
const whilePaused = (await records()).length - before
await page.click("text=Resume")
await page.waitForTimeout(800)
process.stdout.write(
  JSON.stringify(
    {
      live,
      kinds: [...new Set(liveRecords)],
      mutations: liveRecords.length,
      ticks,
      paused,
      whilePaused,
      resumed: { ...sse },
      errors,
    },
    null,
    1,
  ) + "\n",
)
await browser.close()
