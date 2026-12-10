/**
 * HMR probe for one dev server already running on --port: opens /notes/1 in
 * headless Chrome, clicks the counter three times, edits the page component's
 * text, and records whether the edit showed up, whether the page reloaded and
 * whether the counter kept its value. Merges the result into results.json.
 *
 * Usage:
 *   nix develop -c pnpm exec vite --config scripts/dx/apps/sigil/vite.config.ts --port 5301 --strictPort
 *   nix develop -c node scripts/dx/hmr.ts --stack=sigil --port=5301
 *   pkill -f "[p]ort 5301"
 */
import { chromium } from "playwright-core"

const { readFileSync, writeFileSync } = process.getBuiltinModule("node:fs")
const path = process.getBuiltinModule("node:path")

const arg = (name: string): string => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`))
  if (found === undefined) throw new Error(`missing --${name}=`)
  return found.slice(name.length + 3)
}
const stack = arg("stack")
const port = arg("port")
const dir = import.meta.dirname
const page = path.join(
  dir,
  "apps",
  stack,
  stack === "effect-ui" ? "NotePage.ts" : "NotePage.tsx",
)
const original = readFileSync(page, "utf8")

const browser = await chromium.launch({
  executablePath: "/etc/profiles/per-user/neolectron/bin/google-chrome",
})
const result: Record<string, unknown> = { stack }
try {
  const tab = await browser.newPage()
  const errors: Array<string> = []
  tab.on("pageerror", (error) => errors.push(String(error)))
  await tab.goto(`http://localhost:${port}/notes/1`)
  await tab.waitForSelector("#inc", { timeout: 15_000 })
  for (let i = 0; i < 3; i++) await tab.click("#inc")
  const before = (await tab.textContent("#inc"))?.trim()
  await tab.evaluate(() => {
    ;(window as unknown as { dxMarker: number }).dxMarker = 1
  })
  const started = performance.now()
  writeFileSync(page, original.replace("version 1", "version 2"))
  await tab.waitForFunction(
    () => document.querySelector("#marker")?.textContent === "version 2",
    undefined,
    { timeout: 10_000 },
  )
  result.updateMs = Math.round(performance.now() - started)
  result.reloaded = await tab.evaluate(
    () => (window as unknown as { dxMarker?: number }).dxMarker === undefined,
  )
  const after = (await tab.textContent("#inc"))?.trim()
  result.counterBefore = before
  result.counterAfter = after
  result.stateKept = before === after
  result.errors = errors
} catch (error) {
  result.error = String(error)
} finally {
  writeFileSync(page, original)
  await browser.close()
}

const file = path.join(dir, "results.json")
const results = JSON.parse(readFileSync(file, "utf8")) as {
  hmr?: Record<string, unknown>
}
results.hmr = { ...results.hmr, [stack]: result }
writeFileSync(file, JSON.stringify(results, null, 2) + "\n")
console.log(JSON.stringify(result))
