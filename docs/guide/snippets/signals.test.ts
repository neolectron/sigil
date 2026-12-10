import { expect, it } from "vitest"
import {
  batch,
  computed,
  inject,
  injectionKey,
  onCleanup,
  owner,
  provide,
  selector,
  signal,
  untrack,
  watch,
} from "sigil/signal"

it("signals, computeds and watchers", () => {
  const log: Array<string> = []

  const count = signal(1)
  const double = computed(() => count() * 2)
  const dispose = owner((dispose) => {
    watch(() => log.push(`double is ${double()}`))
    return dispose
  })

  count.set(2)
  batch(() => {
    count.set(3)
    count.update((n) => n + 1)
  })
  dispose()
  count.set(100)

  expect(log).toEqual(["double is 2", "double is 4", "double is 8"])
})

it("owners clean up what they created", () => {
  const log: Array<string> = []

  const user = signal("ada")
  owner(() => {
    watch(() => {
      const name = user()
      onCleanup(() => log.push(`stop watching ${name}`))
    })
  })

  user.set("grace")

  expect(log).toEqual(["stop watching ada"])
})

it("untrack and peek read without subscribing", () => {
  const a = signal(1)
  const b = signal(1)
  let runs = 0
  owner(() =>
    watch(() => {
      a()
      untrack(b)
      b.peek()
      runs++
    }),
  )

  b.set(2)

  expect(runs).toBe(1)
})

it("selector notifies only the keys whose answer changed", () => {
  const selected = signal(1)
  const isSelected = selector(selected)
  const runs = [0, 0, 0]
  owner(() => {
    for (const id of [0, 1, 2]) watch(() => void (isSelected(id), runs[id]!++))
  })

  selected.set(2)

  expect(runs).toEqual([1, 2, 2])
})

it("provide and inject pass values down the owner tree", () => {
  const Theme = injectionKey<"light" | "dark">("Theme", "light")

  const seen = owner(() => {
    provide(Theme, "dark")
    return owner(() => inject(Theme))
  })

  expect(seen).toBe("dark")
  expect(owner(() => inject(Theme))).toBe("light")
})
