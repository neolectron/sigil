import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { createContext, createElement, useContext } from "react"
import { createRoot } from "react-dom/client"
import { act } from "react"
import { test } from "vitest"
import { observe, record } from "./record.ts"

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

test("missing service", async () => {
  const Notes = createContext<{ readonly title: string } | null>(null)
  const container = document.createElement("div")
  const observed = await observe(() =>
    act(() => {
      createRoot(container).render(
        createElement(() =>
          createElement("h1", null, useContext(Notes)?.title),
        ),
      )
    }),
  )
  record("react", "missing-service", observed, { shown: container.textContent })
})

test("route data outside its route", async () => {
  const rootRoute = createRootRoute({ component: () => createElement(Outlet) })
  const noteRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/notes/$id",
    loader: ({ params }) => ({ title: `Note ${params.id}` }),
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () =>
      createElement(
        "h1",
        null,
        getRouteApi("/notes/$id").useLoaderData().title,
      ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, noteRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  const container = document.createElement("div")
  const observed = await observe(async () => {
    await act(async () => {
      createRoot(container).render(
        createElement(RouterProvider, { router } as never),
      )
      await router.load()
    })
  })
  record("react", "outside-route", observed, { shown: container.textContent })
})

test("invalid child", async () => {
  const container = document.createElement("div")
  const observed = await observe(() =>
    act(() => {
      createRoot(container).render(
        createElement(
          "ul",
          null,
          createElement("div", null, "not a list item"),
        ),
      )
    }),
  )
  record("react", "invalid-child", observed)
})
