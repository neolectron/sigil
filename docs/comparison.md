# What sigil takes from whom

This page is a summary across the research documents. Each row keeps the claim short; the evidence (source
files, line numbers and uncertainty marks) is in [`research/`](research/).

| Document                                              | Covers                                                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [effect-ui.md](research/effect-ui.md)                 | Effect UI internals: TEA components, VDOM per component, Router, Query, DevTools, tests      |
| [tanstack-router.md](research/tanstack-router.md)     | TanStack Router: route tree, navigation lifecycle, every default, search params, typing cost |
| [ecosystem.md](research/ecosystem.md)                 | Map of ~40 projects: Effect frontends, signal frameworks, TEA family, routers                |
| [effect-primitives.md](research/effect-primitives.md) | Effect HttpRouter, FindMyWay, HttpApi, Atom as signals, runtime costs, benchmarks            |
| [state-machines.md](research/state-machines.md)       | zag-js, Ark UI, XState v5, effect-machine, TEA vs statecharts                                |
| [solid-and-atom.md](research/solid-and-atom.md)       | Solid 2 and Effect Atom in depth                                                             |

## 1. The big picture

|                     | Effect UI                       | TanStack Router (React)  | Solid 2 + solid-router           | Effect Atom               | zag-js / Ark                 | **sigil**                                                                    |
| ------------------- | ------------------------------- | ------------------------ | -------------------------------- | ------------------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| Rendering           | VDOM, diffed per component      | React VDOM               | compiled templates, fine-grained | none (state only)         | none (behaviour only)        | **fine-grained DOM bindings, no VDOM, no compiler**                          |
| Unit of state       | component Model + Messages      | React state / Query      | signals, stores                  | atoms in a registry       | machine context              | **signals; behaviour in statecharts**                                        |
| Side effects        | Commands returned from `update` | hooks, loaders           | effects, async memos             | effectful atoms           | machine effects with cleanup | **Effects owned by an owner or a machine state, interrupted on exit**        |
| Typed errors        | yes                             | no                       | no (thrown)                      | yes (`AsyncResult<A, E>`) | no                           | **yes, `AsyncResult<A, E>` and loader `E`**                                  |
| Services / DI       | Layers per component            | router context           | context                          | `Atom.runtime(layer)`     | `scope` + props              | **one Layer at mount; loaders, guards, actions and machine effects read it** |
| Cancellation        | interrupt on arg change         | AbortController, by hand | iterator `return()`              | interrupt on recompute    | cleanup functions            | **Fiber interruption everywhere**                                            |
| Routing             | flat Schema union, no layouts   | route tree, loaders      | route tree, preload              | `Atom.searchParam` only   | n/a                          | **route tree on FindMyWay + TanStack lifecycle**                             |
| Component behaviour | mini TEA machines               | n/a                      | n/a                              | n/a                       | **statecharts + connect**    | **statecharts + connect (zag split, Effect-native)**                         |
| Maturity            | public preview                  | production               | 2.0 just released                | core of Effect v4         | production                   | **proof of concept**                                                         |

## 2. Reactivity

|                           | Granularity           | Update cost                 | Glitch-free                                                          | Async value                                          | Lifetime                                               |
| ------------------------- | --------------------- | --------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| Effect UI                 | component             | re-run `view`, diff subtree | yes (one microtask render)                                           | `AsyncResult` from Query                             | component Scope                                        |
| Solid 2                   | expression / DOM node | O(changed bindings)         | yes                                                                  | async memo + `<Loading>`                             | owner tree                                             |
| Effect Atom               | atom                  | push to subscribers         | **no without `Atom.batch`** (1000 glitches in 1000 writes, measured) | `AsyncResult`, interrupt on recompute                | registry, `keepAlive`, idle TTL                        |
| alien-signals / Vue Vapor | DOM node              | O(changed bindings)         | yes                                                                  | none                                                 | effect scopes                                          |
| **sigil**                 | DOM node / attribute  | O(changed bindings)         | **yes (push dirty marks, pull values)**                              | `resource` / `action` → `AsyncResult`, fiber per key | owner tree; Effect fibers registered as owner cleanups |

Measured on this machine (`pnpm bench`): 10k sources → 10k derived → 10k watchers, then 1k writes, build to
teardown, median of 25 runs: sigil 13.7 ms (11.6 ms batched), Effect Atom + AtomRegistry 49.2 ms. In a
diamond `a → (b, c) → d`, sigil's `d` ran 1001 times with 0 inconsistent reads; Atom's ran 2001 times with 1000. [effect-primitives.md](research/effect-primitives.md) has the alien-signals numbers (faster still).

## 3. Routing and data

|                   | Route shape                                | Layouts                 | Guards                                                               | Data before render                           | Cache key                            | Preload                                             | Pending UI                            | Typed search                                             |
| ----------------- | ------------------------------------------ | ----------------------- | -------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------ | --------------------------------------------------- | ------------------------------------- | -------------------------------------------------------- |
| Effect UI         | flat union                                 | components with `match` | code in `init`/`update`                                              | no, page renders and shows loading           | query args                           | intent, walks the page's queries                    | per query                             | Schema, invalid values dropped                           |
| TanStack          | tree                                       | `<Outlet/>`, pathless   | `beforeLoad`, serial, context accumulates                            | yes, loaders in parallel                     | route id + path + `loaderDeps`       | **off** by default; intent = 50 ms                  | `pendingMs` 1000 / `pendingMinMs` 500 | `validateSearch`, JSON values                            |
| solid-router 2    | tree                                       | `<Outlet/>`-like        | `preload`                                                            | starts fetches, renders under `<Loading>`    | `query` key                          | off; `intentPreload` 20 ms                          | `<Loading>`                           | typed                                                    |
| Effect HttpRouter | flat table                                 | prefix only             | middleware                                                           | n/a (server)                                 | n/a                                  | n/a                                                 | n/a                                   | `schemaSearchParams`                                     |
| **sigil**         | tree on FindMyWay (the HttpRouter matcher) | `<Outlet/>`, pathless   | `beforeLoad` Effects, serial, can `redirect`/`notFound`, add context | **yes, loaders in parallel; old page stays** | route id + own params + `loaderDeps` | **intent on by default**, 50 ms, cancelled on leave | 1000 / 500                            | Schema per field, JSON values, defaults left out of URLs |

Cache rules in sigil follow TanStack: a match that stays on screen keeps its data (a layout is not reloaded
when only its child changes); fresh data (`staleTime`, default 0, or `preloadStaleTime` 30 s after a preload)
is used as is; stale data within `gcTime` (5 min) is shown at once and reloaded in the background; anything
else blocks the navigation, which shows the pending component after `pendingMs`. `router.invalidate()` drops
the cache and reloads the current branch while the old page stays.

## 4. Component behaviour

|                           | States                             | Effects bound to a state                                                           | Guards                      | Delays                                                | Controlled props                   | Renderer split                                                 |
| ------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------- |
| Effect UI kit             | booleans in a Model                | no; re-checked in each handler                                                     | inline                      | Commands                                              | `onPropsChange`                    | headless components with slots                                 |
| zag-js                    | nested state nodes                 | effects return cleanup, run on exit                                                | yes                         | via effects                                           | `bindable`                         | **machine + connect → prop bags; one adapter per framework**   |
| XState v5                 | full statecharts                   | invoked actors stopped on exit                                                     | yes                         | `after`                                               | events                             | none built in                                                  |
| effect-machine (typeonce) | Schema states, hierarchy, parallel | Effects interrupted on exit                                                        | yes                         | timers                                                | no UI layer                        | none                                                           |
| **sigil**                 | tagged union with per-state data   | **`effects`: fibers in the state's Scope, interrupted on exit before `exit` runs** | handler returns `undefined` | `after`, cancelled on exit, testable with `TestClock` | `sync` reconciles controlled props | **machine + connect → reactive prop bags, spread with `bind`** |

## 5. What sigil keeps, changes and leaves out

| From              | Keep                                                                                                                           | Change                                                                                                        | Leave out                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Effect UI         | Schema routes and search, defaults left out of printed URLs, `AsyncResult`, Layers for DI, focus/scroll/announce on navigation | VDOM → signals; flat union → route tree; Message log → (future) navigation and action log                     | Message/Command ceremony for local UI state                                                                            |
| TanStack Router   | the lifecycle, match id, reload rule, timing defaults, JSON search values, `redirect`/`notFound` as thrown values, `<Outlet/>` | intent preload **on**; AbortControllers → fibers; `beforeLoad`/`loader` return Effects with typed `E` and `R` | 18-generic route types, generated route tree, `Register`                                                               |
| Effect HttpRouter | FindMyWay matching and ranking, path syntax, middleware as the model for `beforeLoad`                                          | case-sensitive matching                                                                                       | the full router (HTTP responses as values, one route per URL; 37.5 kB gzip tree-shaken, not the 169 KB first reported) |
| Solid             | owner tree, push-pull graph, keyed `For`, `Show`, context through owners                                                       | async memos → `resource` fibers                                                                               | the compiler (for now; see below)                                                                                      |
| Effect Atom       | `AsyncResult` with `waiting` + previous value                                                                                  | —                                                                                                             | Atom as the per-node binding primitive (slower, glitches unless batched)                                               |
| zag-js            | machine / connect / anatomy split, `data-component`/`data-part`, controlled props                                              | cleanup functions → Effects in a state Scope; one interpreter in core instead of one per adapter              | its own DOM utilities (sigil writes small Effect versions)                                                             |

## 6. Solid 2 and Effect Atom, specifically

Details and source references: [solid-and-atom.md](research/solid-and-atom.md).

| Question                     | Solid 2                                                                                        | Effect Atom                                                                               | sigil decision                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Reactive core                | `@solidjs/signals`: height-ordered, held frames, lanes, ~42 KB gzip package                    | registry graph; glitches without `Atom.batch`                                             | **keep its own small push-pull core**; port Solid's and alien-signals' conformance tests                           |
| Async value                  | memo returns a Promise / AsyncIterable; `<Loading>` / `<Errored>`                              | effectful atom → `AsyncResult`, one Scope per run, interrupt on rerun (`Atom.ts:559-644`) | `resource` today; generalise to `computed.effect(() => eff)` on Atom's `makeEffect` model                          |
| Refetch UX                   | re-asking is quiet; `isPending` only for new work                                              | `waiting` on every refetch                                                                | adopt Solid's rule: `pending()` true for a new key, not for an invalidation refetch                                |
| Typed errors at the boundary | lost (thrown)                                                                                  | kept in `AsyncResult<A, E>`                                                               | keep `E`; typed `<Async errors={{ NotFound: … }}>` boundary                                                        |
| Mutations                    | `action` + `createOptimistic`, `revalidate` keys, single-flight in Start                       | `Atom.fn`, `Atom.optimistic`, `Reactivity` keys                                           | `action` is one fiber; next: optimistic overlay reverted on any failed `Exit`, `Reactivity` keys → loaders         |
| Shared data cache            | solid-router `query` (keyed, 3 min back/forward cache in code)                                 | `Atom.family` (GC-based eviction)                                                         | **own cache with route lifetimes**, exposed as a keyed `query` that loaders and components share                   |
| JSX                          | compiler: cloned templates, auto-wrapped expressions, delegated events                         | n/a                                                                                       | runtime JSX now; next: tagged templates with cloning, or `babel-plugin-jsx-dom-expressions` pointed at `sigil/dom` |
| Effects                      | compute step (tracked) separated from apply step (untracked); writes in computations forbidden | n/a                                                                                       | split `watch(compute, apply)` and add a dev check for writes inside computations                                   |
| Search state                 | router search params                                                                           | `Atom.searchParam` (untyped, global debounce)                                             | typed `useMatch(route).search` + `setSearch`; add per-key debounced writers                                        |
| Hydration                    | `ssrSource`, `deferStream`                                                                     | `Hydration` dehydrate/hydrate format                                                      | speak Atom's `Hydration` format when SSR lands                                                                     |

## 7. Honest costs of the sigil approach

- **No compiler.** A reactive value in JSX must be a function: `{count}` or `{() => count() * 2}`, never
  `{count()}`. Solid's compiler removes this footgun. A Vite plugin that wraps JSX expressions is the
  obvious next step; see [design.md](design.md#next-steps).
- **Effect is in every bundle.** The example app is about 52 kB gzip, most of it Effect (Schema, fibers,
  FindMyWay). That is roughly Effect UI's size, and far above Solid's ~7 kB.
- **Loader results are untyped at the boundary** between a route and a page module imported lazily:
  `useMatch(route)` is typed, but a component cannot be type-checked against the route that renders it.
- **Not built yet:** SSR and hydration, view transitions, navigation blocking, devtools, a shared query cache
  shared between loaders and components, Reactivity-key invalidation, parallel/history states in machines.
