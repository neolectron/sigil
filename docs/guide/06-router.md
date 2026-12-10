# Router

Routes form a tree. A route with children is a **layout** and draws its child with `Outlet()`. Paths use
Effect HttpRouter syntax and are matched by its radix tree. A route only describes the URL and how to load it;
what it renders is its **page**.

```ts snippets/router.test.ts
const postsRoute = Route.make(rootRoute, {
  path: "posts",
  search: {
    page: Schema.Int.pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
  },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ deps }) =>
    Effect.succeed([`post ${deps.page}a`, `post ${deps.page}b`]),
})
```

- **params** and **search** are decoded field by field with Schema. A bad search value falls back to its
  default, and defaults are left out of URLs.
- **loaderDeps** names the search fields the loader depends on; other search changes never reload.

## Pages

`Route.page(route, (match) => view)` pairs a route with its page. The page receives the **match handle** of its
own route: `match.data()`, `match.params`, `match.search()`, `match.context()` and `match.setSearch`, all typed
by that route. A page cannot read another route's data: there is nothing to read it with. To give the data to
a child component, pass it as a prop.

```ts snippets/router.test.ts
  Route.page(postsRoute, (match) =>
    h.section(
      h.p(() => match.data().join(", ")),
      Outlet(),
    ),
  ),
```

A page body may be an Effect, like a component's; `Route.lazy(() => import("./PostPage.ts"))` loads a module
whose default export is the page on first use.

## beforeLoad and route context

`beforeLoad` runs parent to child before the loaders. It can redirect, or extend the **route context**:

```ts snippets/router.test.ts
  beforeLoad: ({ context }) =>
    context.user === undefined
      ? Effect.fail(Route.redirect(loginRoute.href()))
      : Effect.succeed({ reader: context.user }),
```

## Running it

`Router.make` is a scoped Effect that requires the services of every page and every loader, so a missing
service is a type error where the app is assembled. A route that loads data must have a page, at it or below
it, or `Router.make` fails: its loader's services would go unchecked.

```ts snippets/router.test.ts
const history = History.memory(url)
const router =
  yield *
  Router.make({
    root: rootRoute,
    history,
    pages,
    context: { user },
  })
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
