import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { expect } from "vitest"
import { type Child, h, render } from "sigil/dom"
import {
  History,
  Link,
  Outlet,
  Route,
  Router,
  RouterView,
  useMatch,
} from "sigil/router"

const rootRoute = Route.root<{ readonly user: string | undefined }>({
  component: (): Child =>
    h.div(h.nav(Link({ to: postsRoute, children: "Posts" })), Outlet()),
  notFoundComponent: () => h.p("Not found"),
})

const postsRoute = Route.make(rootRoute, {
  path: "posts",
  search: {
    page: Schema.Int.pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
  },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ deps }) =>
    Effect.succeed([`post ${deps.page}a`, `post ${deps.page}b`]),
  component: (): Child => {
    const match = useMatch(postsRoute)
    return h.section(
      h.p(() => match.data().join(", ")),
      Outlet(),
    )
  },
})

const postRoute = Route.make(postsRoute, {
  path: ":id",
  params: { id: Schema.NumberFromString },
  beforeLoad: ({ context }) =>
    context.user === undefined
      ? Effect.fail(Route.redirect(loginRoute.href()))
      : Effect.succeed({ reader: context.user }),
  loader: ({ params }) => Effect.succeed({ title: `Post ${params.id}` }),
  component: (): Child => {
    const match = useMatch(postRoute)
    return h.h1(
      () => `${match.data().title}, read by ${match.context().reader}`,
    )
  },
})

const loginRoute = Route.make(rootRoute, {
  path: "login",
  component: () => h.p("Sign in"),
})

const app = Effect.fnUntraced(function* (url: string, user?: string) {
  const history = History.memory(url)
  const router = Router.make({ root: rootRoute, history, context: { user } })
  yield* Effect.addFinalizer(() => Effect.sync(() => router.dispose()))
  const container = document.createElement("div")
  yield* render(RouterView({ router }), container)
  yield* router.settled
  return { container, history, router }
})

it.live("nested routes render inside their layout's Outlet", () =>
  Effect.gen(function* () {
    const { container } = yield* app("/posts/7?page=2", "ada")
    expect(container.textContent).toBe(
      "Postspost 2a, post 2bPost 7, read by ada",
    )
    expect(postRoute.href({ params: { id: 7 }, search: { page: 1 } })).toBe(
      "/posts/7",
    )
  }).pipe(Effect.scoped),
)

it.live("beforeLoad redirects", () =>
  Effect.gen(function* () {
    const { history, router } = yield* app("/posts/7")
    yield* router.settled
    expect(history.location().pathname).toBe("/login")
  }).pipe(Effect.scoped),
)
