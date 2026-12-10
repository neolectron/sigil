import { expect, test } from "vitest"
import { component, h, renderUnsafe } from "sigil/dom"
import { signal } from "sigil/signal"
import { observe, record } from "./record.ts"

// A missing service and route data read outside its route are type errors in
// sigil (probes/sigil/missing-service.ts, probes/sigil/outside-route.tsx), so
// only the reactive read has a runtime probe.

test("non-reactive read", async () => {
  const count = signal(0)
  const Counter = component(() => h.p(count()))
  const container = document.createElement("div")
  const observed = await observe(() => {
    renderUnsafe(Counter(), container)
    count.set(1)
  })
  record("sigil", "non-reactive", observed, {
    updated: container.textContent === "1",
  })
  expect(container.textContent).toBe("0")
})
