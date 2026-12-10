# Router

Routes form a tree. A route with children is a **layout** and draws its child with `Outlet()`. Paths use
Effect HttpRouter syntax and are matched by its radix tree.

```ts snippets/router.test.ts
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
```

- **params** and **search** are decoded field by field with Schema. A bad search value falls back to its
  default, and defaults are left out of URLs.
- **loaderDeps** names the search fields the loader depends on; other search changes never reload.
- A component that reads its own route needs the `: Child` return type, because TypeScript cannot infer a
  value that refers to itself.

## beforeLoad and route context

`beforeLoad` runs parent to child before the loaders. It can redirect, or extend the **route context**:

```ts snippets/router.test.ts
  beforeLoad: ({ context }) =>
    context.user === undefined
      ? Effect.fail(Route.redirect(loginRoute.href()))
      : Effect.succeed({ reader: context.user }),
```

## Running it

```ts snippets/router.test.ts
const history = History.memory(url)
const router = Router.make({ root: rootRoute, history, context: { user } })
yield * Effect.addFinalizer(() => Effect.sync(() => router.dispose()))
const container = document.createElement("div")
yield * render(RouterView({ router }), container)
yield * router.settled
```

URLs are printed from routes, never by hand:

```ts snippets/router.test.ts
expect(postRoute.href({ params: { id: 7 }, search: { page: 1 } })).toBe(
  "/posts/7",
)
```

Defaults (intent preload after 50 ms, `pendingMs` 1000, `staleTime` 0, …) are in
[design.md](../design.md#defaults).
