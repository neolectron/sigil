import { Context, Effect, Schema } from "effect"
import { expect, test } from "vitest"
import { component, h, renderUnsafe } from "sigil/dom"
import {
  History,
  Outlet,
  Route,
  Router,
  RouterView,
  useMatch,
} from "sigil/router"
import { signal, useService } from "sigil/signal"
import { observe, record } from "./record.ts"

class Notes extends Context.Service<Notes, { readonly title: string }>()(
  "dx/Notes",
) {}

test("missing service", async () => {
  const container = document.createElement("div")
  const observed = await observe(() =>
    renderUnsafe(component(() => h.p(useService(Notes).title))(), container),
  )
  record("sigil", "missing-service", observed)
})

test("route data outside its route", async () => {
  const rootRoute = Route.root({ component: () => Outlet() })
  const noteRoute = Route.make(rootRoute, {
    path: "notes/:id",
    params: { id: Schema.NumberFromString },
    loader: ({ params }) => Effect.succeed({ title: `Note ${params.id}` }),
  })
  Route.make(rootRoute, {
    path: "/",
    component: () => {
      const note = useMatch(noteRoute)
      return h.h1(() => note.data().title)
    },
  })
  const router = Router.make({ root: rootRoute, history: History.memory("/") })
  const container = document.createElement("div")
  const observed = await observe(async () => {
    renderUnsafe(RouterView({ router }), container)
    await Effect.runPromise(router.settled)
  })
  router.dispose()
  record("sigil", "outside-route", observed, { shown: container.textContent })
})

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
