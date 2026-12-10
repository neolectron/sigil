import { Context, Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { component, h, renderUnsafe } from "sigil/dom"
import {
  History,
  Outlet,
  Route,
  Router,
  RouterProvider,
  useMatch,
  useRouter,
} from "sigil/router"
import { inject, injectionKey, owner, useService } from "sigil/signal"

/** The common mistakes measured in docs/dx.md: each error names the fix. */
describe("error messages", () => {
  const rootRoute = Route.root({ component: () => Outlet() })
  const indexRoute = Route.make(rootRoute, {
    path: "/",
    component: () => h.p("home"),
  })
  const noteRoute = Route.make(rootRoute, {
    path: "notes/:id",
    params: { id: Schema.NumberFromString },
    loader: ({ params }) => Effect.succeed({ title: `Note ${params.id}` }),
  })

  it("useMatch outside its route names the route, the URL and the fix", () => {
    const router = Router.make({
      root: rootRoute,
      history: History.memory("/"),
    })
    void indexRoute
    const Title = component(() => {
      const note = useMatch(noteRoute)
      return h.h1(() => note.data().title)
    })
    expect(() =>
      renderUnsafe(
        RouterProvider({ router, children: Title() }),
        document.createElement("div"),
      ),
    ).toThrow(
      'useMatch(/notes/:id): that route is not matched at "/". Call useMatch(route) only in the component of that route or of a route below it',
    )
    router.dispose()
  })

  it("router hooks outside a router say to render under RouterView", () => {
    expect(() =>
      renderUnsafe(
        component(() => h.p(String(useRouter())))(),
        document.createElement("div"),
      ),
    ).toThrow(
      "useRouter needs a router: render this component under <RouterView router={router} /> or <RouterProvider router={router}>",
    )
  })

  it("useService without the service says where to provide it", () => {
    class Notes extends Context.Service<Notes, { readonly title: string }>()(
      "test/Notes",
    ) {}
    expect(() =>
      renderUnsafe(
        component(() => h.p(useService(Notes).title))(),
        document.createElement("div"),
      ),
    ).toThrow(
      "useService(test/Notes): no such service. Provide its Layer to the Effect that calls render/mount, or pass it in Router.make({ services })",
    )
  })

  it("inject without a provider names provide and the default", () => {
    const Theme = injectionKey<string>("Theme")
    expect(() => owner(() => inject(Theme))).toThrow(
      'inject(Theme): nothing provided it above this owner. Call provide(Theme, value) in a parent, or give it a default: injectionKey("Theme", value)',
    )
  })
})
