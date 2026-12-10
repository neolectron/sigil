import { Effect, Schema } from "effect"
import { it } from "@effect/vitest"
import { afterEach, describe, expect } from "vitest"
import { renderUnsafe } from "sigil/dom"
import {
  History,
  Link,
  Outlet,
  Route,
  Router,
  RouterProvider,
  RouterView,
  useMatch,
} from "sigil/router"

const calls: Record<string, number> = {}
const count = (name: string) => {
  calls[name] = (calls[name] ?? 0) + 1
}
const interrupted: Array<string> = []

const rootRoute = Route.root<{ readonly user: string | undefined }>({
  component: () => (
    <div>
      <nav>shell</nav>
      <Outlet />
    </div>
  ),
  notFoundComponent: () => <p>nothing here</p>,
  pendingComponent: () => <p>loading…</p>,
})

export const indexRoute = Route.make(rootRoute, {
  path: "/",
  component: () => <p>home</p>,
})

const postsRoute = Route.make(rootRoute, {
  path: "posts",
  loader: () =>
    Effect.sync(() => {
      count("posts")
      return ["first", "second"]
    }),
  component: () => {
    const posts = useMatch(postsRoute)
    return (
      <section>
        <ul>{() => posts.data().join(",")}</ul>
        <Outlet />
      </section>
    )
  },
})

export const postsIndexRoute = Route.make(postsRoute, {
  path: "/",
  component: () => <p>pick one</p>,
})

const postRoute = Route.make(postsRoute, {
  path: ":id",
  params: { id: Schema.NumberFromString },
  loader: Effect.fnUntraced(function* ({ params }) {
    count(`post ${params.id}`)
    yield* Effect.sleep(params.id === 99 ? 200 : 5).pipe(
      Effect.onInterrupt(() =>
        Effect.sync(() => interrupted.push(`post ${params.id}`)),
      ),
    )
    return { title: `Post ${params.id}` }
  }),
  component: () => {
    const post = useMatch(postRoute)
    return <h1>{() => post.data().title}</h1>
  },
})

const searchRoute = Route.make(rootRoute, {
  path: "search",
  search: {
    q: Schema.optional(Schema.String),
    page: Schema.Int.pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
  },
  component: () => {
    const match = useMatch(searchRoute)
    return (
      <p>{() => `q=${match.search().q ?? ""} page=${match.search().page}`}</p>
    )
  },
})

export const adminRoute = Route.make(rootRoute, {
  path: "admin",
  beforeLoad: ({ context }) =>
    context.user === undefined
      ? Effect.fail(Route.redirect(loginRoute.href()))
      : Effect.succeed({ user: context.user }),
  component: () => <p>admin</p>,
})

const loginRoute = Route.make(rootRoute, {
  path: "login",
  component: () => <p>login</p>,
})

const slowRoute = Route.make(rootRoute, {
  path: "slow",
  pendingMs: 20,
  pendingMinMs: 30,
  loader: () => Effect.sleep(60).pipe(Effect.as("done")),
  component: () => <p>{() => useMatch(slowRoute).data()}</p>,
})

const setup = (url: string, user?: string) => {
  const history = History.memory(url)
  const router = Router.make({ root: rootRoute, history, context: { user } })
  const container = document.createElement("div")
  const dispose = renderUnsafe(<RouterView router={router} />, container)
  cleanups.push(() => {
    dispose()
    router.dispose()
  })
  return { router, history, container, settled: router.settled }
}

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  for (const key of Object.keys(calls)) delete calls[key]
  interrupted.length = 0
})

describe("router", () => {
  it.live("renders nested layouts with their loader data", () =>
    Effect.gen(function* () {
      const { container, settled } = setup("/posts/1")
      yield* settled
      expect(container.textContent).toBe("shellfirst,secondPost 1")
    }),
  )

  it.live("keeps a layout's match and data when only the child changes", () =>
    Effect.gen(function* () {
      const { container, router, settled } = setup("/posts/1")
      yield* settled
      const ul = container.querySelector("ul")
      router.navigate(postRoute.href({ params: { id: 2 } }))
      yield* settled
      expect(container.querySelector("h1")?.textContent).toBe("Post 2")
      expect(container.querySelector("ul")).toBe(ul)
      expect(calls["posts"]).toBe(1)
    }),
  )

  it.live("redirects from beforeLoad", () =>
    Effect.gen(function* () {
      const { container, history, settled } = setup("/admin")
      yield* settled
      yield* settled
      expect(history.location().pathname).toBe("/login")
      expect(container.textContent).toContain("login")
    }),
  )

  it.live("passes beforeLoad context down when allowed", () =>
    Effect.gen(function* () {
      const { container, settled } = setup("/admin", "ann")
      yield* settled
      expect(container.textContent).toContain("admin")
    }),
  )

  it.live("decodes search with defaults and drops invalid values", () =>
    Effect.gen(function* () {
      const { container, settled } = setup("/search?q=cats&page=oops")
      yield* settled
      expect(container.textContent).toContain("q=cats page=1")
      expect(searchRoute.href({ search: { q: "dogs", page: 1 } })).toBe(
        "/search?q=dogs",
      )
      expect(searchRoute.href({ search: { page: 3 } })).toBe("/search?page=3")
    }),
  )

  it.live("loads a preloaded route once when it is clicked", () =>
    Effect.gen(function* () {
      const { container, router, settled } = setup("/")
      yield* settled
      const link = document.createElement("div")
      container.append(link)
      renderUnsafe(
        <RouterProvider router={router}>
          <Link to={postRoute} params={{ id: 7 }}>
            seven
          </Link>
        </RouterProvider>,
        link,
      )
      router.preload(postRoute.href({ params: { id: 7 } }))
      yield* Effect.sleep(router.defaults.preloadDelay + 30)
      expect(calls["post 7"]).toBe(1)
      router.navigate("/posts/7")
      yield* settled
      expect(container.querySelector("h1")?.textContent).toBe("Post 7")
      expect(calls["post 7"]).toBe(1)
    }),
  )

  it.live("interrupts the loader of a navigation that was superseded", () =>
    Effect.gen(function* () {
      const { container, router, settled } = setup("/")
      yield* settled
      router.navigate("/posts/99")
      yield* Effect.sleep(20)
      router.navigate("/posts/3")
      yield* settled
      expect(interrupted).toEqual(["post 99"])
      expect(container.querySelector("h1")?.textContent).toBe("Post 3")
    }),
  )

  it.live(
    "a superseded navigation never commits, even when its route was preloaded",
    () =>
      Effect.gen(function* () {
        const { container, router, settled } = setup("/")
        yield* settled
        router.preload("/posts/99")
        yield* Effect.sleep(router.defaults.preloadDelay + 10)
        router.navigate("/posts/99")
        yield* Effect.sleep(20)
        router.navigate("/posts/3")
        yield* settled
        expect(container.querySelector("h1")?.textContent).toBe("Post 3")
        yield* Effect.sleep(250)
        expect(container.querySelector("h1")?.textContent).toBe("Post 3")
      }),
  )

  it.live("shows the pending component after pendingMs, then the page", () =>
    Effect.gen(function* () {
      const { container, router, settled } = setup("/")
      yield* settled
      router.navigate("/slow")
      yield* Effect.sleep(5)
      expect(container.textContent).toContain("home")
      yield* Effect.sleep(30)
      expect(container.textContent).toContain("loading…")
      yield* settled
      expect(container.textContent).toContain("done")
    }),
  )

  it.live("renders the nearest notFound component for an unknown URL", () =>
    Effect.gen(function* () {
      const { container, settled } = setup("/nope")
      yield* settled
      expect(container.textContent).toBe("shellnothing here")
    }),
  )

  it("a Link to a route with params requires them", () => {
    // @ts-expect-error `params` is required for /posts/:id
    void Link({ to: postRoute, children: "x" })
    void Link({ to: postRoute, params: { id: 1 }, children: "x" })
    void Link({ to: postsRoute, children: "x" })
  })

  it.live("marks the active link", () =>
    Effect.gen(function* () {
      const { container, router, settled } = setup("/posts/1")
      yield* settled
      const holder = document.createElement("div")
      container.append(holder)
      renderUnsafe(
        <RouterProvider router={router}>
          <Link to={postsRoute}>posts</Link>
        </RouterProvider>,
        holder,
      )
      expect(holder.querySelector("a")?.getAttribute("data-status")).toBe(
        "active",
      )
      expect(holder.querySelector("a")?.getAttribute("aria-current")).toBe(null)
    }),
  )
})
