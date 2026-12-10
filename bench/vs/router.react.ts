/**
 * The two-route app in TanStack Router + React 19 (code-based routes,
 * `createElement`, no JSX): `/` and `/items/$id?tab=…`, a loader that waits
 * `bench.loaderDelay` ms, the item page split with `lazyRouteComponent`.
 */
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { createElement as e } from "react"
import { createRoot } from "react-dom/client"

// Not Effect code: the Effect language service rules for promises and timers do not apply.
// @effect-diagnostics asyncFunction:skip-file
// @effect-diagnostics newPromise:skip-file
// @effect-diagnostics globalTimers:skip-file

const bench = globalThis as { loads?: number; loaderDelay?: number }

const rootRoute = createRootRoute({
  component: () =>
    e(
      "div",
      null,
      e(
        "nav",
        null,
        e(Link, { to: "/" }, "Home"),
        e(
          Link<typeof router, "/", "/items/$id">,
          { to: "/items/$id", params: { id: 42 }, search: { tab: "details" } },
          "Item 42",
        ),
      ),
      e("main", null, e(Outlet)),
    ),
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => e("h1", null, "Home"),
})

export const itemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/items/$id",
  params: {
    parse: ({ id }) => ({ id: Number(id) }),
    stringify: ({ id }) => ({ id: String(id) }),
  },
  validateSearch: (search: Record<string, unknown>): { tab: string } => ({
    tab: typeof search["tab"] === "string" ? search["tab"] : "info",
  }),
  loader: async ({ params }) => {
    bench.loads = (bench.loads ?? 0) + 1
    await new Promise((resolve) => setTimeout(resolve, bench.loaderDelay ?? 0))
    return { title: `Item ${params.id}` }
  },
  component: lazyRouteComponent(() => import("./item.react.ts")),
})

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, itemRoute]),
  defaultPendingComponent: () => e("p", { id: "pending" }, "Loading…"),
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById("app")!).render(
  e(RouterProvider, { router }),
)
