/**
 * The two-route app in sigil: `/` and `/items/:id?tab=…` (typed number param,
 * a search param with a default), a loader that waits `bench.loaderDelay` ms,
 * and the item page in its own chunk. Same app in router.effectui.ts,
 * router.react.ts and router.solid.tsx. `bench.loads` counts data fetches.
 */
import { Effect, Schema } from "effect"
import { type Child, h, renderUnsafe } from "sigil/dom"
import { History, Link, Outlet, Route, Router, RouterView } from "sigil/router"

const bench = globalThis as { loads?: number; loaderDelay?: number }

export const rootRoute = Route.root({
  component: (): Child =>
    h.div(
      h.nav(
        Link({ to: homeRoute, children: "Home" }),
        Link({
          to: itemRoute,
          params: { id: 42 },
          search: { tab: "details" },
          children: "Item 42",
        }),
      ),
      h.main(Outlet()),
    ),
  pendingComponent: () => h.p({ id: "pending" }, "Loading…"),
})

export const homeRoute = Route.make(rootRoute, {
  path: "/",
  component: () => h.h1("Home"),
})

export const itemRoute = Route.make(rootRoute, {
  path: "items/:id",
  params: { id: Schema.NumberFromString },
  search: {
    tab: Schema.String.pipe(
      Schema.withDecodingDefaultKey(Effect.succeed("info")),
    ),
  },
  loader: ({ params }) =>
    Effect.suspend(() => {
      bench.loads = (bench.loads ?? 0) + 1
      return Effect.sleep(bench.loaderDelay ?? 0)
    }).pipe(Effect.as({ title: `Item ${params.id}` })),
  component: Route.lazy(() => import("./item.sigil.ts")),
})

const router = Router.make({ root: rootRoute, history: History.browser() })
renderUnsafe(RouterView({ router }), document.getElementById("app")!)
