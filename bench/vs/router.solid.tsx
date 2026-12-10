/** @jsxImportSource @solidjs/web */
/**
 * The two-route app in Solid 2 + @solidjs/router 2: `/` and `/items/:id?tab=…`
 * (`int` filter, a hand-written Standard Schema for the search), a `query`
 * that waits `bench.loaderDelay` ms started by the route's `preload`, and the
 * item page split with `lazy`.
 */
import {
  createRouter,
  defineRoute,
  int,
  query,
  type StandardSchemaV1,
} from "@solidjs/router"
import { render } from "@solidjs/web"
import { lazy } from "solid-js"

// Not Effect code: the Effect language service rules for promises and timers do not apply.
// @effect-diagnostics asyncFunction:skip-file
// @effect-diagnostics newPromise:skip-file
// @effect-diagnostics globalTimers:skip-file

const bench = globalThis as { loads?: number; loaderDelay?: number }

export const getItem = query(async (id: number) => {
  bench.loads = (bench.loads ?? 0) + 1
  await new Promise((resolve) => setTimeout(resolve, bench.loaderDelay ?? 0))
  return { title: `Item ${id}` }
}, "item")

const tabSearch: StandardSchemaV1<{ tab?: string }, { tab: string }> = {
  "~standard": {
    version: 1,
    vendor: "bench",
    validate: (value) => {
      const tab = (value as { tab?: unknown }).tab
      return { value: { tab: typeof tab === "string" ? tab : "info" } }
    },
  },
}

const itemRoute = defineRoute({
  path: "/items/:id",
  matchFilters: { id: int },
  search: tabSearch,
  preload: ({ params }) => void getItem(Number(params.id)),
  component: lazy(() => import("./item.solid.tsx")),
})

export const Router = createRouter({
  routes: [{ path: "/", component: () => <h1>Home</h1> }, itemRoute],
})
export const { paths } = Router

render(
  () => (
    <Router>
      {(props) => (
        <div>
          <nav>
            <a href={paths()}>Home</a>
            <a href={paths.items(42, { tab: "details" })}>Item 42</a>
          </nav>
          <main>{props.children}</main>
        </div>
      )}
    </Router>
  ),
  document.getElementById("app")!,
)
