# sigil design

sigil is a proof of concept: what an Effect frontend looks like with fine-grained signals instead of a
virtual DOM, statecharts for component behaviour, and a TanStack-style router on Effect's HttpRouter
matcher. The reasons behind each choice are in [comparison.md](comparison.md) and [research/](research/).

## Layers

```mermaid
flowchart TB
  subgraph app["App (examples/notes)"]
    routes["routes.tsx: route tree, loaders, guards"]
    pages["pages/*.tsx: JSX"]
    services["Notes, Session: Context.Service + Layer"]
  end
  subgraph kit["@sigil/kit"]
    dialog["Dialog.machine + connect"]
    tabs["Tabs.machine + connect"]
  end
  subgraph sigil["sigil"]
    signal["sigil/signal: signal, computed, watch, owner tree<br/>resource, action, fork (Effect ↔ owner)"]
    dom["sigil/dom: h builder, DOM host, regions, For, Show, bind"]
    machine["sigil/machine: useMachine, Handle, Elements, anatomy"]
    router["sigil/router: Route tree, Router, Link, Outlet, useMatch"]
  end
  effect["effect: Fiber, Scope, Layer, Schema, AsyncResult, FindMyWay"]
  em["effect-machine: Machine, State, Event, actors"]
  pages --> dom
  pages --> router
  pages --> kit
  routes --> router
  kit --> machine
  kit --> em
  machine --> em
  em --> effect
  dom --> signal
  router --> signal
  router --> effect
  machine --> effect
  signal --> effect
  services --> effect
```

Machines are `effect-machine` machines and know nothing about rendering. An actor's `client` is a
synchronous store (`send`, `getSnapshot`, `subscribe`), so each renderer's `useMachine` is a few lines:
sigil mirrors it into a signal, React into `useSyncExternalStore`, effect/ui into a Model.

## 1. Signals: synchronous core, Effect around it

[`signal/core.ts`](../packages/sigil/src/signal/core.ts) is a push-pull graph (Reactively / alien-signals
family). A write marks dependents `DIRTY`/`CHECK`; a read refreshes only what is stale; watchers flush once
when the outermost write or `batch` ends. Every computation is an owner: rerunning or disposing it disposes
its children and runs `onCleanup`s. Context (`provide`/`inject`) walks the owner chain.

Effect does not track reads, so it is not the signal graph (see
[effect-primitives.md §4](research/effect-primitives.md)). It does everything around it:
[`signal/effect.ts`](../packages/sigil/src/signal/effect.ts) ties fibers to owners.

```ts
const services = inject(ServicesKey) // the app Layer's Context, provided at mount
fork(effect) // interrupted when the owner reruns or is disposed
resource(key, (k) => loadEffect(k)) // AsyncResult<A, E>; a new key interrupts the old fiber,
// the previous value stays visible with waiting: true
action((input) => mutateEffect(input)) // run / result / pending; latest call wins
```

## 2. Views: regions instead of a VDOM

Since the adapters work, the code below lives in `render/view.ts` behind a `Host` port; the DOM is one host
among several. See [adapters/README.md](adapters/README.md). The default syntax is the typed `h` builder;
JSX is the optional `@sigil/jsx` package.

[`dom/render.ts`](../packages/sigil/src/dom/render.ts). JSX builds `View`s lazily under the inserting owner.

- A function prop (`class={() => …}`) is one watcher that sets one attribute.
- A function child (`{() => …}`) is a region between two comment markers. A string updates the text node in
  place; anything else replaces what is between the markers (by range, so nodes a nested region inserted
  later are removed too).
- `bind={api.trigger}` spreads a reactive prop bag: keys that appear, change or disappear are patched, and
  event handlers are swapped without re-adding listeners. This is how machine parts reach the DOM.
- `For` keeps one owner and one DOM range per key and moves ranges on reorder. `Show` switches branches.

No compiler: `{count}` or `{() => count() + 1}` is reactive, `{count()}` is read once.

## 3. Machines: zag's split, effect-machine's lifetimes

Machines are [`effect-machine`](https://github.com/cevr/effect-machine) machines; the kit and the dashboard
show them in use ([kit/dialog.ts](../packages/kit/src/dialog.ts),
[dashboard/connection.ts](../examples/dashboard/src/connection.ts)), and the
[guide](guide/05-machines.md) shows the API. What effect-machine gives sigil:

- states and events are Schema tagged unions, with data in the state that has it;
- work owned by a state (`.spawn`, `.task`, `.timeout`) is interrupted when the state is left, and a task's
  result or a timeout event that belongs to an entry that already ended is dropped;
- services flow through `R`, so machine work reads services like any Effect;
- `simulate` checks transition paths without running work; actors are tested with `TestClock`;
- `actor.client` is a synchronous store for renderers. A send from an event handler is processed before it
  returns.

What sigil adds ([sigil/machine](../packages/sigil/src/machine)):

| Piece                                               | Why                                                                                                                                            |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `Elements` service                                  | focus and dismissal work needs DOM ids without knowing the renderer; each actor gets its own                                                   |
| `useMachine(machine, { input, provide, id, name })` | spawns the actor under the owner with the owner's services, `Elements` and `provide`; mirrors its state into a signal; stops it with the owner |
| `Handle`                                            | what `connect` reads: `state()`, `send`, `matches`, `actor`, `elements`; every renderer builds one                                             |
| `anatomy`                                           | `data-component` / `data-part` stamps, as in zag                                                                                               |

The kit's components export their `State` and `Event` schemas, an **options service** with per-instance
configuration (`modal`, `autoCloseMs`, …) read by the machine, and `setup(input)` returning what any
renderer's `useMachine` takes. A controlled prop is an event the renderer sends when the prop changes
(`Dialog.follow(open)`); there is no props reconciliation inside the machine.

Two costs, measured while porting:

- **Stopping is asynchronous.** `actor.client.stop()` interrupts the current state's work a moment after
  the owner is disposed, not before `dispose` returns. A document listener of a just-removed dialog can see
  one more event; the dialog's handlers only send events to the stopped actor, which drops them.
- **Bundle:** see [performance.md](performance.md).

## 4. Router: FindMyWay + TanStack's lifecycle as one fiber

[`router/route.ts`](../packages/sigil/src/router/route.ts),
[`router/router.ts`](../packages/sigil/src/router/router.ts),
[`router/components.ts`](../packages/sigil/src/router/components.ts).

### Routes

```ts
export const noteRoute = Route.make(notesRoute, {
  path: ":id",                                    // HttpRouter path syntax
  params: { id: Schema.NumberFromString },        // merged with the parent's params
  loader: ({ params }) =>                         // an Effect: typed E, services in R
    Notes.use((notes) => notes.get(params.id)).pipe(
      Effect.catchTag("NoteNotFound", () => Effect.fail(Route.notFound())),
    ),
  component: Route.lazy(() => import("./pages/NotePage.tsx")),
})

export const adminRoute = Route.make(rootRoute, {
  path: "admin",
  beforeLoad: Effect.fnUntraced(function* () {    // middleware: redirect or extend the context
    const user = (yield* Session).user()
    if (Option.isNone(user)) return yield* Route.redirect(loginRoute.href({ search: { redirect: "/admin" } }))
    return { user: user.value }
  }),
})

// In a page:
const note = useMatch(noteRoute)   // note.data(): Note, note.params.id: number, note.search(), note.context()
<Link to={noteRoute} params={{ id: 2 }}>Two</Link>   // typed params; preloads on hover/focus/touch
```

Only leaves are registered in FindMyWay, by full path, so ranking (static > param > wildcard) comes from the
same radix tree HttpRouter uses on the server. A layout matches when one of its children does.

### A navigation

```mermaid
sequenceDiagram
  participant H as History
  participant R as Router fiber
  participant B as beforeLoad (serial)
  participant L as loaders (parallel)
  participant UI as matches signal
  H->>R: push /notes/3 (interrupts the previous navigation fiber)
  R->>R: FindMyWay.find → branch [root, notes, note]; decode params + search
  R->>B: root → notes → note, context accumulates
  B-->>R: Redirect → history.replace, stop
  R->>L: kept matches reuse data; others go through the cache
  alt all loaded within pendingMs (1000)
    L-->>R: outcomes
  else too slow
    R->>UI: commit branch with pending matches (pendingComponent)
    L-->>R: outcomes, then wait out pendingMinMs (500)
  end
  R->>UI: commit in one batch (data, status, location)
  R-->>L: background revalidation for stale-but-shown entries
```

A match is `route id | own path params | loaderDeps`. Its object is reused while the id stays the same, so a
layout keeps its DOM and its data when only the child changes, and pages read `data`/`search` through
signals that update in place. Search changes that are not `loaderDeps` never reload.

Superseded navigations are interrupted fibers. A navigation's own loads are interrupted with it; a preload's
load keeps running to warm the cache, and a navigation that needs the same entry joins its fiber.

### Defaults

| Option                       | sigil                                                 | TanStack               | Why                                                                                       |
| ---------------------------- | ----------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------- |
| `preload`                    | **`"intent"`**                                        | `false`                | hover → click is the most common navigation; Effect UI also preloads on intent            |
| `preloadDelay`               | 50 ms                                                 | 50 ms                  | skip pointer fly-overs; cancelled on `mouseleave`                                         |
| `staleTime`                  | 0                                                     | 0                      | re-entering a route revalidates in the background                                         |
| `preloadStaleTime`           | 30 s                                                  | 30 s                   | a hover then a click loads once                                                           |
| `gcTime`                     | 5 min                                                 | 5 min                  | back/forward shows data instantly                                                         |
| `pendingMs` / `pendingMinMs` | 1000 / 500                                            | 1000 / 500             | no spinner for fast loads, no flash for slow ones                                         |
| search values                | JSON, Schema per field                                | JSON, `validateSearch` | `?page=2` is a number; a bad value falls back to its default instead of failing the route |
| not found                    | nearest `notFoundComponent`, inside the layouts       | fuzzy (same)           | the shell stays                                                                           |
| matching                     | case-sensitive, trailing slash ignored                | case-insensitive       | different spellings are different URLs                                                    |
| scroll                       | restore on back/forward, top on push, `#hash` scrolls | same                   |                                                                                           |

### Why not HttpRouter itself

It runs in the browser (proved in [effect-primitives.md §1](research/effect-primitives.md)), but it picks one
route per URL (no layouts), returns HTTP responses, and costs 31–69 µs per navigation. Size is not the
reason: tree-shaken by Vite, a client-side HttpRouter app is 37.5 kB gzip, about the same as a whole sigil
routed app (37.2 kB); the 169 KB first reported was an esbuild build that did not tree-shake Effect
([performance.md](performance.md#httprouter-size-re-measured)).
FindMyWay alone is 4.8 kB and ~1 µs per match; `beforeLoad` keeps HttpRouter's middleware shape
(serial, can short-circuit, extends what the next step sees).

## 5. App wiring

```tsx
const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const services = yield* Effect.context<Notes | Session>()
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
).pipe(Layer.provide([Notes.layer, Session.layer]))

Layer.launch(App).pipe(Effect.runFork)
```

One Layer is the only wiring. Loaders, guards, actions, resources and machine effects run with it.

## 6. Verification

- `pnpm test`: 27 tests: signal graph (laziness, diamond, batching, cleanup), DOM (in-place text, keyed
  moves, nested region removal), machines (pure transition, effects interrupted on exit, `after` with
  `TestClock`), router (nested layouts, kept layout data, redirect, context, search defaults, preload once,
  interruption of superseded navigations even after a preload, pending UI timing, not found, active links),
  kit (dialog ARIA, focus in/out, Escape, outside pointer, controlled; tabs keyboard).
- `pnpm check`: Vite build, `tsc` with the Effect language-service diagnostics, oxlint, Prettier.
- The example was driven in headless Chrome: preload-then-click renders in ~50 ms, note 3 keeps the old page
  then shows "Loading…", a superseded click wins, `Add note` shows pending then invalidates, typed search
  round-trips, `/admin` redirects and comes back after sign-in, tabs and dialog work by keyboard,
  unknown URLs render inside the shell. That run found a real bug (regions leaking nodes inserted by nested
  regions), fixed with a regression test.

## Next steps

Ordered by value for the effort. Numbers refer to the ranked ideas in
[solid-and-atom.md §4](research/solid-and-atom.md) and [ecosystem.md §5](research/ecosystem.md).

1. **Split `watch` into compute + apply and forbid writes inside computations** (S; Solid). `resource`
   currently writes its result signal from inside a watcher, which re-enters the flush.
2. **Reactivity-key invalidation** (S; Effect `Reactivity`): loaders declare keys, `action`s declare what they
   invalidate, instead of `router.invalidate()` dropping everything. Use string keys (`"note:3"`): record
   keys over-invalidate in effect 4.2.0.
3. **A keyed `query`** shared by loaders and components (M; solid-router `query`, Effect UI `Query`), on the
   router's cache and lifetimes, with `AsyncResult` entries.
4. **Async computeds as fibers**: `computed.effect(() => Api.user(id()))` (M; Atom `makeEffect`).
5. **Quiet refetches and typed `<Async>` boundaries** (S/M; Solid's pending rule, `AsyncResult` `E`).
6. **Less accessor tax**: cached tagged templates with `cloneNode` (no build step), or
   `babel-plugin-jsx-dom-expressions` targeting `sigil/dom`; plus root event delegation (M).
7. **Optimistic overlays** owned by the action fiber, reverted on any failed `Exit` (M).
8. **Navigation API + view transitions + blocking** (a blocker as a machine) (M).
9. **SSR**: run the navigation fiber on the server, dehydrate loader results with Atom's `Hydration` format
   through Schema, hydrate the same match ids (L).
10. **Machine hierarchy + inspector + devtools/MCP**: transitions, navigations and loader spans in one log (L).
