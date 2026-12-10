import { Context, Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { component, h, render, renderUnsafe } from "sigil/dom"
import { History, Outlet, Route, Router, useRouter } from "sigil/router"
import { inject, injectionKey, owner } from "sigil/signal"

/** True when `A` and `B` are the same type. */
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
type Needs<E> = E extends Effect.Effect<unknown, unknown, infer R> ? R : never

class Notes extends Context.Service<Notes, { readonly title: string }>()(
  "test/Notes",
) {}

const rootRoute = Route.root()
const indexRoute = Route.make(rootRoute, { path: "/" })
const noteRoute = Route.make(rootRoute, {
  path: "notes/:id",
  params: { id: Schema.NumberFromString },
  loader: ({ params }) => Effect.succeed({ title: `Note ${params.id}` }),
})

/** The common mistakes measured in docs/dx.md: caught by tsc, or an error that names the fix. */
describe("mistakes", () => {
  it("a missing service is a type error at render", () => {
    const Title = component(() =>
      Notes.use((notes) => Effect.succeed(h.h1(notes.title))),
    )
    const program = render(h.main(Title()), document.createElement("div"))
    const needs: Equals<Needs<typeof program>, Notes | Scope.Scope> = true
    const withNotes = program.pipe(Effect.provideService(Notes, { title: "a" }))
    const provided: Equals<Needs<typeof withNotes>, Scope.Scope> = true
    void needs
    void provided
    // @ts-expect-error renderUnsafe cannot provide Notes
    void (() => renderUnsafe(Title(), document.createElement("div")))
  })

  it("a page reads only its own route's data", () => {
    const page = Route.page(noteRoute, (match) =>
      h.h1(() => match.data().title),
    )
    // @ts-expect-error the index route has no data with a title
    Route.page(indexRoute, (match) => h.h1(() => match.data().title))
    // @ts-expect-error a note's id is a number
    Route.page(noteRoute, (match) => h.p(match.params.id.toUpperCase()))
    void page
  })

  it("a loader's or page's missing service is a type error at Router.make", () => {
    const route = Route.make(rootRoute, {
      path: "titles",
      loader: () => Notes.use((notes) => Effect.succeed(notes.title)),
    })
    const program = Router.make({
      root: rootRoute,
      history: History.memory("/"),
      pages: [Route.page(route, (match) => h.p(match.data))],
    })
    const needs: Equals<Needs<typeof program>, Notes | Scope.Scope> = true
    void needs
  })

  it("a route that loads data needs a page, or its services go unchecked", () => {
    const root = Route.root()
    Route.make(root, {
      path: "x",
      loader: () => Effect.succeed(1),
    })
    expect(() =>
      Effect.runSync(
        Effect.scoped(
          Router.make({ root, history: History.memory("/"), pages: [] }),
        ),
      ),
    ).toThrow(
      'Router.make: route "/x" loads data but neither it nor a route below it has a page',
    )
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
    void Outlet
  })

  it("inject without a provider names provide and the default", () => {
    const Theme = injectionKey<string>("Theme")
    expect(() => owner(() => inject(Theme))).toThrow(
      'inject(Theme): nothing provided it above this owner. Call provide(Theme, value) in a parent, or give it a default: injectionKey("Theme", value)',
    )
  })
})
