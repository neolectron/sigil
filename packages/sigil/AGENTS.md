# sigil for agents

sigil is an Effect frontend framework: fine-grained signals (no virtual DOM), statechart machines for component
behaviour, and a typed router whose loaders and guards are Effects. This file is the whole public API in one
page. Words follow the repo's `docs/glossary.md`; the guide (`docs/guide/`) has runnable examples.

## Rules that prevent most bugs

1. **Pass accessors, not values.** A function prop or child is reactive: write `count` or `() => count() * 2`.
   `count()` in a view or a component body reads once and never updates (no error, no warning).
2. **A component runs once**, when its view is built. Put reactive reads inside functions in the markup, in
   `computed`, or in `watch`.
3. **`use*` functions only work while a view is built** (component body), not in handlers or after an `await`.
4. **`useMatch(route)` only in that route's component or a component below it.** Elsewhere read
   `useRouter().matches()` or pass the data down as a prop.
5. **Async work is an Effect** run by `fork`, `resource`, `action`, a loader or a machine state. Never leave a
   fiber running outside an owner.
6. **Services come from one Layer**: provide it to the Effect that calls `render`/`mount`, and pass
   `services` to `Router.make` so loaders get them. `useService(Tag)` reads one in a view.
7. **Print URLs from routes** (`noteRoute.href({ params: { id: 1 } })`, `Link to={noteRoute}`), never by hand.
8. Component behaviour (open/close, focus, keys) goes in a machine with `connect`; markup spreads the parts with
   `bind`.

## Imports

| Module          | Exports                                                                                                                                                                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sigil/signal`  | `signal`, `computed`, `watch`, `batch`, `untrack`, `owner`, `onCleanup`, `getOwner`, `runWithOwner`, `selector`, `injectionKey`, `provide`, `inject`, `services`, `ServicesKey`, `useService`, `fork`, `resource`, `action`, `fromStream`                                                                       |
| `sigil/render`  | `view`, `component`, `element`, `nodes`, `isView`, `Show`, `For`, `mount`, `mountUnsafe`, `withHost`                                                                                                                                                                                                            |
| `sigil/dom`     | everything in `sigil/render`, plus `h`, `render`, `renderUnsafe`, `domHost`                                                                                                                                                                                                                                     |
| `sigil/tree`    | `treeHost`, `renderTreeUnsafe`, `renderToString`, `toHtml`, `textOf`, `findAll`, `makeElement`, `makeRoot`                                                                                                                                                                                                      |
| `sigil/router`  | `Route` (`root`, `make`, `lazy`, `redirect`, `notFound`, `Redirect`, `NotFound`, `printHref`, `parseSearchValue`, `stringifySearchValue`), `Router` (`make`, `defaults`), `History` (`browser`, `memory`), `RouterView`, `RouterProvider`, `RouterKey`, `Outlet`, `Link`, `useMatch`, `useRouter`, `usePending` |
| `sigil/machine` | `useMachine`, `anatomy`, `Elements`, `makeElements`                                                                                                                                                                                                                                                             |
| `sigil/sse`     | `events` (a Stream), `sse` (a signal of `AsyncResult`)                                                                                                                                                                                                                                                          |
| `@sigil/kit`    | `Dialog`, `Tabs`: each has `machine`, `setup`, `connect`, `parts`, its state/event Schemas and options service                                                                                                                                                                                                  |
| `@sigil/jsx`    | optional JSX runtime (`jsxImportSource: "@sigil/jsx"`); same views, but children are not typed                                                                                                                                                                                                                  |
| `@sigil/vite`   | `sigil()`: the Vite plugin every app needs (JSX, one copy of `effect`, tree-shaking)                                                                                                                                                                                                                            |

## A routed page with loader data and a dialog

```tsx
// routes.tsx
export const rootRoute = Route.root({
  component: () => (
    <main>
      <Link to={noteRoute} params={{ id: 1 }}>
        Note 1
      </Link>
      <Outlet />
    </main>
  ),
  errorComponent: ({ error, reset }) => (
    <button onClick={reset}>{String(error)}</button>
  ),
})
export const noteRoute = Route.make(rootRoute, {
  path: "notes/:id",
  params: { id: Schema.NumberFromString },
  loader: ({ params }) => Notes.use((notes) => notes.get(params.id)),
  component: Route.lazy(() => import("./NotePage.tsx")), // default export
})

// NotePage.tsx
export default function NotePage() {
  const note = useMatch(noteRoute) // data, params, search, context, setSearch
  const setup = Dialog.setup({ modal: true })
  const dialog = Dialog.connect(useMachine(Dialog.machine, setup), setup)
  return (
    <section>
      <h1>{() => note.data().title}</h1>
      <button bind={dialog.trigger}>Open</button>
      <div bind={dialog.content}>
        <h2 bind={dialog.title}>{() => note.data().title}</h2>
        <button bind={dialog.closeTrigger}>Close</button>
      </div>
    </section>
  )
}

// main.tsx
const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const services = yield* Effect.context<Notes>()
    const router = Router.make({
      root: rootRoute,
      history: History.browser(),
      services,
    })
    yield* Effect.addFinalizer(() => Effect.sync(() => router.dispose()))
    yield* render(
      <RouterView router={router} />,
      document.getElementById("app")!,
    )
  }),
).pipe(Layer.provide(Notes.layer))
Layer.launch(App).pipe(Effect.runFork)
```

A component that reads its own route needs the `: Child` return type when TypeScript reports a circular type.

## Route options

`path`, `params` and `search` (Schema fields; a search field with a default is left out of URLs), `loaderDeps`,
`beforeLoad` (redirect with `Route.redirect(href)`, `Route.notFound()`, or return route context), `loader`,
`component`, `pendingComponent`, `errorComponent`, `notFoundComponent`, `meta` (`title`, `breadcrumb`),
`staleTime`, `preloadStaleTime`, `gcTime`, `pendingMs`, `pendingMinMs`. The router (`useRouter()`) has
`location`, `matches`, `pending`, `navigate`, `preload`, `invalidate`, `back`, `meta`, `settled`, `dispose`.

## Errors and their fix

| Message starts with                          | Fix                                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `useMatch(/path): that route is not matched` | call it in that route's component or below; elsewhere `useRouter().matches()`             |
| `useRouter needs a router` (or `Link`, …)    | render under `RouterView` or `RouterProvider`                                             |
| `useService(Tag): no such service`           | provide its Layer to the Effect that calls `render`, and pass `services` to `Router.make` |
| `inject(Key): nothing provided it`           | `provide(Key, value)` in a parent, or `injectionKey("Key", default)`                      |
| `a View was built outside of a renderer`     | build views inside `render`/`mount`, not at module top level                              |
| `sigil navigation failed` in the console     | a loader, `beforeLoad` or component threw; read the cause below it                        |

## Testing

- Signals and owners run without a DOM: `owner((dispose) => …)`, then assert values.
- Machines: `simulate(machine, events)` from `effect-machine` runs transitions only.
- Views without a DOM: `renderTreeUnsafe(view)` / `renderToString(view)` and `textOf`, `findAll`.
- The router runs anywhere with `History.memory(url)`; `yield* router.settled` waits for loaders. Loaders are
  Effects, so `TestClock` drives their delays under `@effect/vitest`.
