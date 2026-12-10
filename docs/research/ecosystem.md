# Ecosystem map for sigil

Research snapshot: **2026-12-10**. Stars and "last push" come from the GitHub API on that date
(`gh api repos/<owner>/<repo>`). Claims marked **(src)** were checked in the cloned source
(shallow clones in `/tmp/claude-1000/research/`). Claims marked **(mem)** come from prior
knowledge and were not re-checked today: treat them as likely, not proven. Web search was
unavailable during this pass (provider error), so the GitHub API, raw changelogs and cloned
source are the main evidence.

sigil's goal is a signal-based Effect frontend with no VDOM, and a router that reuses Effect's
`HttpRouter` with TanStack-Router-like defaults.

## TL;DR: three facts that change positioning

1. **Foldkit joined Effect, and Effect UI now ships inside `effect` 4.2 as `effect/ui`.**
   Devin Jameson joined Effectful on 2026-11-19. On 2026-11-30, Foldkit 0.x was frozen to critical
   fixes and Effect UI became the official frontend ([blog](https://foldkit.dev/blog/foldkit-joins-effect)).
   The `effect` repo now contains `packages/effect/src/ui/*`, marked `@since 4.2.0` and
   `@stability experimental` **(src)**.
   Effect UI uses **TEA (Model/Message/update) plus a virtual DOM bounded by components** (its
   `Renderer.ts` header says so) **(src)**. sigil's niche is fine-grained signals with direct
   async reads and no message ceremony. That niche is clearly unoccupied by official Effect.
2. **Solid 2.0 shipped** (`solid-js@2.0.5`, 2026-12-06; `@solidjs/router@2.0.1`, 2026-11-20).
   It removed `createResource`. Any memo can return a Promise or AsyncIterable, `<Loading>` and
   `<Errored>` act as boundaries, and transitions are built in. Its repo has an official
   [Effect example](https://github.com/solidjs/solid/tree/main/examples/effect). The example
   maps the superseded flight's `iterator.return()` to `Fiber.interrupt`, and Solid context to
   `ManagedRuntime` with a shared `MemoMap` **(src)**. This is the closest existing design to
   sigil.
3. **`effect/reactivity` (Atom, AsyncResult, Reactivity, Hydration) is part of core Effect v4**
   (`packages/effect/src/reactivity`, 2,819 lines in `Atom.ts`) **(src)**. An effectful atom runs
   its Effect in a fresh `Scope`. On recompute or dispose, it interrupts the fiber and closes the
   scope (`makeEffect` / `runCallbackSync` in `Atom.ts`) **(src)**. sigil can reuse this as its
   async-cell semantics.

---

## 1. Ecosystem map

Format: **name**: one-line positioning · link · stars · last push.

### 1.1 Effect-based frontends

- **Effect UI (`effect/ui`, previously `@effect/ui`)**: official. Every component is a TEA program,
  rendered through a component-bounded VDOM. It includes Query cache, Router, SSR/hydration,
  devtools and MCP, OpenTUI and React Native hosts.
  [Effect-TS/ui](https://github.com/Effect-TS/ui) · 504★ · 2026-12-01. It is now merged into
  [Effect-TS/effect](https://github.com/Effect-TS/effect) (17,908★ · 2026-12-10) · site
  <https://ui.effect.website>
- **Foldkit 0.x**: Elm architecture on Effect with a snabbdom VDOM. It ships Commands,
  Subscriptions, ManagedResources, biparser routing, SSR and Story/Scene tests. Frozen 2026-11-30.
  [foldkit/foldkit](https://github.com/foldkit/foldkit) (old `devinjameson/foldkit` redirects) ·
  1,346★ · 2026-12-10 · v0.171.1
- **effect-atom (`@effect-atom/atom`, formerly effect-rx)**: Jotai-like atoms for Effect v3, with
  React/Vue/Solid/LiveStore bindings. In v4 it is superseded by `effect/reactivity`.
  [tim-smart/effect-atom](https://github.com/tim-smart/effect-atom) (`tim-smart/effect-rx`
  redirects here) · 805★ · 2026-09-26
- **`effect/reactivity` (Effect v4 core)**: Atom, AtomRegistry, AsyncResult, AtomHttpApi,
  AtomRpc, Reactivity (key invalidation) and Hydration.
  [source](https://github.com/Effect-TS/effect/tree/main/packages/effect/src/reactivity)
- **Solid 2 × Effect example**: about 90 lines in total (`runEffect`, `effectAction`,
  `createRuntime`), with no binding library.
  [solid/examples/effect](https://github.com/solidjs/solid/tree/main/examples/effect)
- **verrex**: a proof of concept. Its JSX view is `Effect<View, E, R>`, so E and R propagate to
  the root and a missing Layer is a compile error that names the service. It uses the
  effect-atom API. [m9tdev/verrex](https://github.com/m9tdev/verrex) · 59★ · 2026-11-19
- **weft**: every node is an Effect, and Streams drive updates with no VDOM and no JSX (`h`
  combinators). It has 6 `Boundary.*` variants, `renderToStream`, hydration, and a nested
  universal router built on `effect/http` and `effect/rpc`. Requires Effect `^4.1.5`.
  [stefvw93/weft](https://github.com/stefvw93/weft) · 47★ · 2026-11-30
- **effect-ui-tsx**: Effect UI components written as model + controller + plain TSX view.
  [priemskiyyy/effect-ui-tsx](https://github.com/priemskiyyy/effect-ui-tsx) · 21★ · 2026-12-02
- **trygg**: Effect-native JSX with fine-grained signals and no VDOM. `Component.gen` yields
  services and `Component.provide(layer)`.
  [EduSantosBrito/trygg](https://github.com/EduSantosBrito/trygg) · 11★ · 2026-09-05
- **affe (formerly effect-atom-jsx)**: fine-grained JSX with callable atoms, Result queries,
  optimistic actions, Reactivity keys, and a schema-first router with SWR loaders.
  [doeixd/affe](https://github.com/doeixd/affe) · 12★ · 2026-09-25
- **fibrae**: an Effect JSX renderer whose components return `VElement | Effect<VElement> |
  Stream<VElement>`, built on effect-atom. Includes routing and SSR.
  [DanielFGray/fibrae](https://github.com/DanielFGray/fibrae) · 6★ · 2026-03-19
- **solid-effect**: Effect helpers for Solid 1.x.
  [JonahPlusPlus/solid-effect](https://github.com/JonahPlusPlus/solid-effect) · 32★ · 2024-11
- **effectify**: Effect adapters for several frameworks.
  [devx-op/effectify](https://github.com/devx-op/effectify) · 44★ · 2026-09-30
- **effective-rsc**: an Effect-native React Server Components experiment (Bun).
  [nikhilsnayak/effective-rsc](https://github.com/nikhilsnayak/effective-rsc) · 36★ · 2026-09-19

### 1.2 Signal-based and fine-grained frameworks

- **SolidJS 2**: the reference for fine-grained reactivity. It has async computations,
  `<Loading>`/`<Errored>`, built-in transitions, and optimistic actions.
  [solidjs/solid](https://github.com/solidjs/solid) · 37,132★ · 2026-12-10
- **solid-router 2 / SolidStart 2**: `createRouter` with config routes, typed `paths`, preload
  functions, `query`/`liveQuery`/`formAction`, and single-flight mutations.
  [solid-router](https://github.com/solidjs/solid-router) 1,335★ ·
  [solid-start](https://github.com/solidjs/solid-start) 5,927★ (`@solidjs/start@2.2.5`)
- **Svelte 5 runes / SvelteKit 3**: compiled signals (`$state`, `$derived`, `$effect`).
  SvelteKit 3.0 shipped 2026-10-01 with remote functions (`query`/`form`/`command`) and
  single-flight mutations.
  [svelte](https://github.com/sveltejs/svelte) 90,280★ · [kit](https://github.com/sveltejs/kit)
  20,938★ (3.5.2)
- **Vue Vapor**: VDOM-less compile output. It ships in Vue 3.6 (now `v3.6.0-rc.18`, 2026-12-04),
  together with an alien-signals-based reactivity core **(mem)**. The old
  [vuejs/vue-vapor](https://github.com/vuejs/vue-vapor) repo (2,382★) has been idle since
  2025-02, because the work merged into [vuejs/core](https://github.com/vuejs/core).
- **Preact Signals**: framework-agnostic signals with direct DOM text binding.
  [preactjs/signals](https://github.com/preactjs/signals) · 4,508★ · @preact/signals 2.12.0
- **Angular signals**: `signal`/`computed`/`effect`/`linkedSignal`, plus `resource`/`httpResource`
  for async with an `abortSignal` **(mem)**. [angular/angular](https://github.com/angular/angular)
  · 101,679★ · v22.3
- **Qwik 2**: resumability with lazy-loaded closures, `routeLoader$`, `routeAction$`, `server$`.
  [QwikDev/qwik](https://github.com/QwikDev/qwik) · 22,080★ · 2.0.0-rc.6
- **Leptos**: Rust fine-grained signals with `Resource`, `Suspense`/`Transition`, a nested router,
  server functions, and out-of-order streaming.
  [leptos-rs/leptos](https://github.com/leptos-rs/leptos) · 21,612★ · v0.9.0-rc2
- **Sycamore**: Rust fine-grained reactivity without a VDOM.
  [sycamore-rs/sycamore](https://github.com/sycamore-rs/sycamore) · 3,374★
- **Dioxus**: Rust signals backed by generational-box, `use_resource`, and a typed
  `#[derive(Routable)]` enum router. [DioxusLabs/dioxus](https://github.com/DioxusLabs/dioxus) ·
  40,100★ · v0.7.11 / 0.8 alpha
- **alien-signals**: the fastest push-pull graph, used by Vue 3.6 **(mem)**.
  [stackblitz/alien-signals](https://github.com/stackblitz/alien-signals) · 3,288★ · v3.2.0
- **TC39 Signals proposal**: `Signal.State`/`Computed` plus a `Watcher` for framework interop.
  Still Stage 1 as far as I know **(mem, verify)**.
  [tc39/proposal-signals](https://github.com/tc39/proposal-signals) · 4,212★ · last push 2026-01
- **S.js**: the origin of the Solid model (clock, ownership).
  [adamhaile/S](https://github.com/adamhaile/S) · 1,419★ · idle since 2022
- **Reactively**: the "graph coloring" algorithm for minimal recomputation.
  [milomg/reactively](https://github.com/milomg/reactively) · 549★
- **Starbeam**: framework-agnostic "universal reactivity" from the Ember team.
  [starbeamjs/starbeam](https://github.com/starbeamjs/starbeam) · 362★

### 1.3 TEA family

- **Elm**: `Browser.application` with `onUrlRequest`/`onUrlChange`, and `Url.Parser` combinators.
  [elm/browser](https://github.com/elm/browser) 331★ · [elm/url](https://github.com/elm/url) 75★
- **Hyperapp v2**: effects and subscriptions as data tuples, about 1 kB.
  [jorgebucaran/hyperapp](https://github.com/jorgebucaran/hyperapp) · 19,187★ · 2025-03
- **Iced**: Elm architecture in Rust, with abortable `Task`s and `Subscription`s.
  [iced-rs/iced](https://github.com/iced-rs/iced) · 32,252★
- **Lustre (Gleam)**: TEA with `Effect`, server components, and `modem` routing.
  [lustre-labs/lustre](https://github.com/lustre-labs/lustre) · 2,522★ · v5.8.0
- **redux-loop**: `loop(state, Cmd)` brings Elm commands to Redux.
  [redux-loop/redux-loop](https://github.com/redux-loop/redux-loop) · 1,949★ · idle since 2024

### 1.4 Routers and server-driven UI

- **TanStack Router / Start**: fully typed params and search, serial `beforeLoad`, parallel
  loaders, a built-in SWR loader cache, and pending thresholds.
  [TanStack/router](https://github.com/TanStack/router) · 15,507★
- **React Router v8 (Remix)**: loaders, actions, fetchers, automatic revalidation, and
  middleware on by default. v8.0.0 shipped 2026-06-17 and is ESM-only.
  [remix-run/react-router](https://github.com/remix-run/react-router) · 56,668★ · 8.5.4
- **Next.js App Router**: nested `layout`, RSC, `loading.tsx` streaming, server actions,
  `revalidateTag`. [vercel/next.js](https://github.com/vercel/next.js) · 144,055★ · 16.6 canary
- **Vue Router**: nested `<RouterView>` and guards. Typed routes and data loaders come through the
  unplugin-vue-router lineage **(mem)**. [vuejs/router](https://github.com/vuejs/router) · 4,719★
- **wouter**: a minimal hook router of about 2 kB. [molefrog/wouter](https://github.com/molefrog/wouter) · 7,922★
- **Hono / itty-router**: Request→Response routers that also run in the browser and in service
  workers. [honojs/hono](https://github.com/honojs/hono) 33,493★ ·
  [kwhitley/itty-router](https://github.com/kwhitley/itty-router) 2,055★
- **URLPattern / Navigation API**: platform primitives. `navigation.navigate`, the
  `navigate` event with `event.intercept({handler})` and an AbortSignal, and URLPattern matching
  **(mem)**.
- **HTMX 4 / Datastar 1**: server-driven hypermedia. Datastar adds SSE-pushed signals.
  [bigskysoftware/htmx](https://github.com/bigskysoftware/htmx) 49,674★ (v4.0.2) ·
  [starfederation/datastar](https://github.com/starfederation/datastar) 5,315★ (v1.0.5)

---

## 2. Comparison charts

### 2a. Reactivity model

| Project | Model | Granularity | Async primitive | Cancellation of superseded work |
|---|---|---|---|---|
| Effect UI | TEA + VDOM bounded by components (src) | component instance (dirty instances re-run `view`) | `Query.Service` declared per component; Commands | old-args fetch **interrupted** unless shared (src); Commands interruptible |
| Foldkit 0.x | TEA + snabbdom VDOM (src) | whole app view (lazy helpers) | Commands, Subscriptions, ManagedResource | `Command.define({ interrupt })` + an Interrupt Command (src) |
| effect/reactivity Atom | push graph (registry), no renderer | atom | effectful atom → `AsyncResult`; `Atom.fn` | recompute/dispose → `fiber.interruptUnsafe()` + `Scope.close` (src) |
| verrex / trygg / affe | fine-grained signals + JSX (README) | DOM node | atom / `Signal` / Result | via Effect (degree unverified) |
| weft | Streams per node, no VDOM | node | Stream, `Boundary.suspend` | Stream scope (README; unverified) |
| Solid 2 | fine-grained signals, compiled JSX templates | DOM node / expression | **async memo** (Promise/AsyncIterable) + `<Loading>` | iterable `return()` on supersede; promises dropped; `onCleanup` before first await (src) |
| Svelte 5 | compiled runes | expression | `await` in `$derived`/markup (experimental async) (mem) | stale promise dropped (per Solid's example README) |
| Vue 3.6 Vapor | compiled, no VDOM, alien-signals core (mem) | node | `watch` + `onWatcherCleanup`; Suspense (exp.) | manual via cleanup (mem) |
| Preact Signals | signals with direct text/attr binding | node for bound text, otherwise component | none built in | n/a |
| Angular | signals + compiled templates (zoneless) | template binding | `resource`/`httpResource` | `abortSignal` to the loader (mem) |
| Qwik 2 | resumable + signals | node, lazy closures | `useResource$`, `routeLoader$` | `cleanup()` in task (mem) |
| Leptos | fine-grained (reactive_graph + tachys) | node | `Resource`, `Suspend`, `Suspense`/`Transition` | improving: 0.9-rc "cancel async polling when owner disposed" ([release](https://github.com/leptos-rs/leptos/releases/tag/v0.9.0-rc1)) |
| Sycamore | fine-grained | node | `create_resource` / Suspense (mem) | future dropped (mem) |
| Dioxus | signals + VDOM-ish templates | component with signal-scoped rerender | `use_resource`, `use_server_future` | restart drops the old task (Rust futures cancel on drop) (mem) |
| Elm / Lustre / Iced / Hyperapp | TEA + VDOM (Iced: retained widgets) | whole view | Cmd / Effect / Task | Elm `Http` tracker cancel; Iced `Task::abortable` (mem) |

### 2b. Routing

Legend: ✅ built in · ◐ partial/opt-in · ❌ absent · (mem) unverified.

| Router | Nested layouts | Load before render | Parallel loading | Prefetch default | Typed params / search | Mutations + revalidation | Blocking | SSR / streaming |
|---|---|---|---|---|---|---|---|---|
| **TanStack Router** | ✅ | ✅ loaders awaited; `pendingMs` 1000 / `pendingMinMs` 500 (src) | ✅ `beforeLoad` serial, loaders parallel (src docs) | **off** (`defaultPreload: false`); `'intent'` uses a 50 ms delay, `preloadStaleTime` 30 s, `staleTime` 0 + background reload, `gcTime` 5 min (src) | ✅ / ✅ (`validateSearch`, Standard Schema) | ◐ `router.invalidate()`; mutations left to Query | ✅ `useBlocker` | ✅ via Start |
| **React Router v8** | ✅ `<Outlet>` | ✅ `loader`/`clientLoader` | ✅ | `prefetch="none"`; opt into intent/render/viewport (mem) | ◐ params via typegen; search untyped | ✅ actions revalidate all loaders, `shouldRevalidate`, fetchers | ✅ `useBlocker` | ✅ promises streamed with `<Await>`; middleware default in v8 ([changelog](https://github.com/remix-run/react-router/blob/main/CHANGELOG.md#v800)) |
| **Next.js App Router** | ✅ `layout.tsx` | ✅ RSC awaits on the server | ✅ segments in parallel | viewport prefetch in prod, partial for dynamic routes (mem) | ◐ `typedRoutes` opt-in (mem) | ✅ server actions + `revalidatePath`/`Tag` | ❌ (mem) | ✅ `loading.tsx` streaming |
| **solid-router 2 / Start** | ✅ | ◐ preload starts fetches in parallel with code; render reads async under `<Loading>` | ✅ | **off** in v2; `intentPreload()` (20 ms), `tapPreload`, `viewportPreload`, `eagerPreload` (src) | ✅ typed `paths`, params, search (src) | ✅ `formAction` + `revalidate` keys; single-flight in Start | ✅ `useBeforeLeave` | ✅ streaming, `liveQuery` |
| **SvelteKit 3** | ✅ `+layout` | ✅ `load` blocks navigation | ✅ | `data-sveltekit-preload-data="hover"` in the default template (mem) | ◐ generated `$types` params; search untyped | ✅ form actions + `invalidate`; remote functions with single-flight refresh ([3.0.0](https://github.com/sveltejs/kit/releases/tag/%40sveltejs%2Fkit%403.0.0)) | ✅ `beforeNavigate(cancel)` | ✅ streamed promises |
| **Vue Router** | ✅ | ◐ guards; data loaders experimental (mem) | ◐ | ❌ | ◐ via file-based typed routes (mem) | ❌ | ✅ leave guards | via Nuxt |
| **wouter** | ◐ `nest` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ◐ |
| **Qwik City** | ✅ | ✅ `routeLoader$` (server) | ✅ | code via prefetch SW (mem) | ◐ | ✅ `routeAction$` reruns loaders | ◐ | ✅ resumable |
| **Leptos router** | ✅ `ParentRoute`/`Outlet` | ◐ resources + Suspense | ✅ nested routes load concurrently (mem) | ❌ | ✅ `#[derive(Params)]` | ✅ `ActionForm`, server-fn versions | ◐ | ✅ out-of-order streaming |
| **Dioxus router** | ✅ `#[layout]` | ◐ `use_server_future` | ◐ | ❌ | ✅ **enum route type** with query | ◐ | ◐ | ✅ (mem) |
| **Elm** | ❌ manual | ❌ manual Cmd on `UrlChanged` | manual | ❌ | ✅ parser combinators | manual | ❌ | ❌ |
| **Effect UI** | via components | ◐ `Router.prefetch` walks pages' queries before mount, **never waits** (src) | ✅ | on intent (hover/focus/touch, once per route per 30 s per declarer) + on push (src) | ✅ `Route.union`, Schema params/search, fall-through on param decode failure (src) | ✅ Commands + Query stream patches / optimistic | ✅ `Router.blocked` | ✅ SSR + hydration; queries dehydrated through Schema, `Redacted` omitted (src) |
| **Foldkit** | via submodels | ❌ manual via `Transition.entered` (src) | manual | ❌ | ✅ biparsers (`literal`, `int`, `schemaSegment`, `query`) (src) | manual | ◐ | ✅ SSR |
| **weft / affe** | ✅ persistent layouts / ✅ | ◐ / ✅ "loaders with SWR" | ? | ? | ✅ | ◐ `Boundary.rpc` / ✅ | ? | ✅ `renderToStream` / ? |
| **HTMX / Datastar** | server templates | server renders | n/a | `hx-boost` / n/a | server-side | server round trip | ❌ | ✅ HTML / SSE |

### 2c. Effect-system integration

| Project | Typed errors to UI | DI (R / Layer) | Cancellation | Structured concurrency |
|---|---|---|---|---|
| Effect UI | ✅ `Schema` error on queries; Command results | ✅ R is required at `mount`; `Component.provide`, Feature services (src) | ✅ query arg changes interrupt; Commands | ✅ instance-scoped runs |
| Foldkit | ✅ Commands return Messages | ✅ ManagedResource service in R (src) | ✅ keyed interruptible Commands | ◐ runtime-owned |
| effect/reactivity Atom | ✅ `AsyncResult<A, E>` | ✅ `Atom.runtime(layer)` / `context()` | ✅ interrupt on recompute (src) | ✅ one `Scope` per evaluation, closed by finalizer (src) |
| effect-atom (v3) | ✅ `Result<A, E>` | ✅ `Atom.runtime(layer)` | ✅ | ✅ |
| verrex | ✅ E propagates to the root | ✅ **compile error naming the missing Layer** | via atoms | ◐ |
| weft | ✅ six `Boundary.*` catch variants | ✅ E/R accumulate in `Node<E, R>` | Stream scopes | ✅ |
| trygg / affe / fibrae | ✅ | ✅ `Component.provide` / layers | ? | ? |
| Solid 2 + Effect example | ◐ **E collapses to a thrown value at `<Errored>`**; survives inside `effectAction` (src) | ✅ `ManagedRuntime` per subtree on context; nested runtimes share the `MemoMap` (src) | ✅ `it.return()` → `Fiber.interrupt` | ◐ each `yield*` step is its own fiber; compensation lives in catch |
| Solid / Svelte / Vue / React | ❌ (`unknown` errors) | context only | ◐ AbortController by hand | ❌ |
| Angular | ❌ | ✅ hierarchical injectors (closest DI analogue) | ◐ `abortSignal` | ❌ |
| Leptos / Dioxus | ✅ `Result<T, E>` + ErrorBoundary | context | ◐ drop-based | ◐ owner tree |

---

## 3. Key lessons per project

**Effect UI** ([ui](https://github.com/Effect-TS/ui), [`effect/ui`](https://github.com/Effect-TS/effect/tree/main/packages/effect/src/ui))
- Routes are a `Schema.TaggedUnion` (`Route.union`). Parsing goes through
  `Schema.toCodecStringTree`, so `params: { id: Schema.Number }` just works. Literal beats param
  beats rest, whatever the declaration order. A param that fails to decode **falls through** to
  the next route. A required search field that fails gives a 404. Optional search keys that fail
  are dropped and the URL is rewritten (`Route.ts` header).
- Fetched data never lives in the Model. Queries sit beside it (`{ model, queries }`). On an
  args change the last Success is kept with `waiting: true`, and `dropPrevious` opts out.
- `Router.prefetch` runs a page's `init` and walks its first view to find queries. Prefetch
  starts on hover/focus/touch and on push, **but never blocks navigation** (`Router.ts:1245`).
- SSR dehydrates the query cache through Schema codecs and skips any entry holding
  `Schema.Redacted`.
- The Router is shaped like a `SubscriptionRef`, and `Router.memory`/`static`/`BrowserRouter`
  are Layers. Swapping the host is a Layer swap.
- `patchSearch` is a "quiet" navigation: no announcement, no focus or scroll change, history
  replace by default.

**Foldkit** ([repo](https://github.com/foldkit/foldkit))
- Commands carry an `interrupt` key, and an Interrupt Command stops a running invocation. This
  is explicit, addressable cancellation.
- `Route.Transition { maybePreviousRoute, nextRoute }` lets `init` and `ChangedUrl` share one
  loading policy (`route/transition.ts`).
- Bidirectional parsers mean the parser and the printer cannot drift.
- DevTools MCP exposes the live Model and Message history to agents.

**effect/reactivity and effect-atom** ([Atom.ts](https://github.com/Effect-TS/effect/blob/main/packages/effect/src/reactivity/Atom.ts), [effect-atom](https://github.com/tim-smart/effect-atom))
- An effectful atom gets its own `Scope`, plus `AtomRegistry` and `Scheduler` in context. A
  synchronous result is returned immediately. Otherwise the atom yields `waiting(previous)` and
  interrupts the fiber on invalidate or dispose (`uninterruptible` opt-out).
- `Atom.family` is a weak-ref memoized factory. `keepAlive`, `setIdleTTL` and `autoDispose`
  control lifetime.
- Combinators include `swr`, `optimistic`/`optimisticFn`, `debounce`, `withRefresh`,
  `refreshOnWindowFocus`, `searchParam`, `kvs`, `serializable`/`withServerValue` for hydration,
  and `batch`.
- `Reactivity` is process-local key invalidation. `Atom.withReactivity(keys)` and AtomHttpApi or
  AtomRpc `reactivityKeys` link mutations to the reads they affect.
- `UiAtom.share` makes an Atom a provider that Effect UI components read through `reads`.

**SolidJS 2 and solid-router 2** ([RFCs](https://github.com/solidjs/solid/tree/main/documentation/solid-2.0), [router README](https://github.com/solidjs/solid-router))
- Async is an ordinary computation value. `<Loading>` handles *first readiness* only. Later
  refreshes don't drop back to the fallback, and `isPending`/`latest` handle that case instead.
- Multiple transitions can be in flight and are "entangled". The visible frame stays live until
  its replacement lands.
- Effects split a *compute* phase (tracked reads) from an *effect* phase (side effects after the
  flush). This split is what makes async and boundaries sound.
- `action` is a generator transaction. `createOptimistic` writes revert when the action settles.
- solid-router v2 made preloading **opt-in**, with composable strategies. A data preload runs
  only for route levels the navigation would change. `query` dedupes per request on the server,
  keeps a 5 s browser preload cache and a 5 min back/forward cache, and is invalidated by key or
  `keyFor(args)`.
- A preload function receives `intent: "initial" | "navigate" | "native" | "preload"`.
- The split between the *instance* (static `paths`/`match`) and *hooks* (session state) keeps the
  router safe to share between concurrent SSR requests.

**TanStack Router** ([router.ts defaults](https://github.com/TanStack/router/blob/main/packages/router-core/src/router.ts), [data-loading guide](https://github.com/TanStack/router/blob/main/docs/router/guide/data-loading.md))
- The lifecycle is fixed: match (params.parse, validateSearch) → serial `beforeLoad` (builds
  context) → parallel `loader` and `component.preload`. Every loader gets an `abortController`.
- `loaderDeps` makes search-param dependencies explicit and compares them deeply.
- Pending UI waits 1 s before showing and then stays at least 500 ms, which prevents flashes.
  Preloaded data stays fresh for 30 s, so hover-then-click never fetches twice.

**React Router v8 / Remix**
- Mutation then automatic revalidation of every active loader is the simplest correct default,
  and `shouldRevalidate` lets a route opt out. Fetchers allow mutations that don't navigate.
- Middleware is on by default in v8 and returns typed context. That is an onion around loaders,
  much like `HttpRouter` middleware.

**Next.js App Router**
- Layouts persist across navigation and keep their state. `loading.tsx` is a Suspense boundary
  per segment. Tag-based invalidation (`revalidateTag`) is the server-side counterpart of
  Reactivity keys.

**SvelteKit 3**
- Remote functions can request a **single-flight mutation**: the server returns refreshed query
  data with the mutation response. v3 errors when the server ignores such a request, unless the
  server opts out explicitly.
- A link to the current URL refreshes all loads.

**Qwik**: resumability serializes the reactive graph so the page boots without hydration.
`routeAction$` reruns `routeLoader$`s automatically.

**Leptos**: nested routes are both a layout and a parallelism boundary, because each level's
resources start at the same time. SSR modes include out-of-order streaming and in-order or async
modes. Islands give partial hydration.

**Dioxus**: the route is a Rust **enum** (`#[derive(Routable)]`). Pattern matching over it is
exhaustive, and links are typed values, not strings. Effect UI's `Route.union` is the TypeScript
equivalent.

**Angular**: `linkedSignal` is writable derived state that resets when its source changes.
`resource({ params, loader: ({ params, abortSignal }) })` is a reactive async source that cancels
by design **(mem)**.

**alien-signals / Reactively / S.js / Starbeam / TC39**: push-pull with coloring (dirty/check)
avoids recomputing glitch-free derived state. Ownership from S.js gives automatic disposal.
TC39's `Watcher` shows the minimal interop surface: notify-only, then pull. sigil should keep its
graph compatible with that shape.

**Elm / Lustre / Iced / Hyperapp / redux-loop**: effects as data. Every side effect is a returned
value that tests can inspect. Iced's `Task::abortable` and Elm's tracker show that cancellation
needs a *handle*.

**HTMX / Datastar**: the server owns state. Datastar pushes signal patches over SSE, which is
proof that a signal store fed by a server Stream is a complete UI model.

**verrex / weft / trygg**: they prove that E and R can flow through a whole view tree in
TypeScript. verrex shows the developer payoff: a compile error that names the missing Layer.

---

## 4. Deep dives

### 4.1 Foldkit and Effect UI

- **Architecture:** one Model per component (Effect UI) or per app (Foldkit), defined with
  `Schema`. Messages form a tagged union and `update` is pure. Effects are Commands, which are
  Effects that resolve to Messages. External events are Subscriptions (Streams).
- **Rendering:** a VDOM (snabbdom in Foldkit; a component-bounded VDOM in Effect UI). Re-render
  happens per dirty instance, in one flush, parents before children.
- **Data:** queries are Effect services (`Query.Service` with `args`/`success`/`error` Schemas and
  `staleTime`). Their fetchers come from `toLayer`, so `TestClock` drives time and `TestQuery`
  fakes fetchers.
- **Routing:** a flat `Route.union`. Pages are chosen with an exhaustive `match` and keyed by
  `printPath`, and route changes arrive as Messages. Every navigation therefore appears in the
  message log, which gives replayable time travel.
- **What sigil should take:** Schema routes, the Query service shape, Layer-swappable hosts and
  routers, the prefetch walk, Redacted-aware dehydration, and devtools with MCP.
- **What sigil does differently:** no Message/update ceremony for local state, no VDOM, and
  async reads directly in derived computations. This is the gap between Effect UI and sigil.

### 4.2 effect-atom and `effect/reactivity`

- **Atoms are lazy nodes in an `AtomRegistry`.** Reads track dependencies (`get(atom)`). Values
  are mounted while subscribed and disposed after `idleTTL`.
- **Effect integration lives in the evaluation, not in the renderer.** Each evaluation of an
  effectful atom creates a `Scope.makeUnsafe()`. The Effect is forked with
  `Scope | AtomRegistry | Scheduler` services. A finalizer that closes the scope is registered on
  the atom's lifetime. When the atom invalidates, `cancel()` removes the observer and calls
  `fiber.interruptUnsafe()` (`Atom.ts:559-640`) **(src)**. This is exactly *supersede = interrupt*.
- **Layers:** `Atom.runtime(layer)` builds a `Context` once, as an `AtomRuntime` that is itself
  an atom of `AsyncResult<Context<R>, ER>`. Atoms made from it can require R.
- **The weak spot for UI:** the registry is global and flat. Subtree-scoped services need an
  explicit runtime per scope. The Solid example's README points to this as the reason a binding
  layer was needed.

### 4.3 Solid async semantics mapped to Effect

| Solid 2 concept (src) | Effect concept | Notes for sigil |
|---|---|---|
| Owner / ownership tree, `onCleanup` | `Scope` tree, `Scope.addFinalizer` | Make every owner *be* a `Scope.Closeable`. Disposing a subtree = `Scope.close(scope, Exit.interrupt)`. |
| Async memo (returns Promise or AsyncIterable) | `Effect<A, E, R>` forked as a `Fiber` in the owner's child scope | Return the Effect directly. No AsyncIterable shim is needed if the core knows Effect. |
| Superseded flight: `iterator.return()` | `Fiber.interrupt` | Solid drops plain promises; the Effect example routes through `return()` to interrupt. In sigil this is native. |
| Frame stays live until its replacement lands | keep the previous `Exit`/value, i.e. `AsyncResult.waitingFrom(previous)` | Same as Atom's `waiting(previous)` and Effect UI's `waiting: true`. |
| `<Loading>` boundary (first readiness) | read of a not-yet-ready cell raises a "NotReady" signal, caught by the nearest boundary | Model it as a boundary service in the view-tree Context. |
| `<Errored>` boundary | `Cause<E>` caught by the boundary, **typed by E** | Solid loses E here. sigil can keep it, e.g. `Boundary.catchTag("NotFound", ...)` as in weft. |
| `isPending(fn)` / `latest(fn)` | the `waiting` flag / last success of `AsyncResult` | Expose both as derived signals. |
| `refresh()` | `Atom.refresh` / `Reactivity.invalidate(keys)` | Keyed invalidation instead of identity-based. |
| `action` generator transaction, per-step commit | `Effect.gen`; each `yield*` is a step | Run the whole action as **one** fiber. Commit signal writes at yield points so finalizers still cover the whole saga (the Solid example notes its per-step fibers as a limitation). |
| `createOptimistic` (reverts when the action settles) | `Atom.optimistic` / `Effect.onExit` rollback | Rollback on `Exit.isFailure`, including interruption. |
| Context provider + `createRuntime(layer)` with a shared `MemoMap` | `Layer` + `ManagedRuntime` + `MemoMap` refcounting | Service lifetime = subtree lifetime. A shared Layer is built once and finalized when its last user unmounts. |
| solid-router `query` (dedupe, 5 s preload cache, keyed revalidation) | `Effect.cached`/`Request` dedupe + `Reactivity` keys + `Cache` with TTL | `query.keyFor(args)` maps to Reactivity keys. |
| solid-router preload function (`intent`) | a route-level Effect forked into a navigation scope | Preload = fork into a short-lived scope with a TTL; navigation adopts the fiber. |
| `useBeforeLeave` / blocking | an Effect that can fail with `NavigationBlocked` | Under the Navigation API, `navigate` event + `preventDefault`. |

**Notable caveat (src):** Solid issue [#3122](https://github.com/solidjs/solid/issues/3122).
Reading `isPending` over the source delays the close of the superseded iterator, so the fiber is
interrupted late. A native Effect core can interrupt at supersede time.

### 4.4 Reusing Effect `HttpRouter` for client routing (assessment)

Effect v4 `HttpRouter` is built as a Layer. It collects routes and middleware while the
application Layer is built, then matches with a `FindMyWay` radix tree (`http/FindMyWay.ts`).
Its exports include `HttpRouter.add/addAll/use/middleware/prefixPath/schemaPathParams/
schemaParams/toHttpEffect/toWebHandler` **(src)**. `toWebHandler` turns it into a
`Request → Response` function. That function could run in a service worker or in the browser for
a navigation `Request`, much as people run Hono client-side.

Gaps for a UI router:
- **No nesting or layout semantics.** Routes are flat handlers.
- **Responses, not views.** It produces `HttpServerResponse`, not views.
- **No preload or pending lifecycle.**

A plausible mapping is to keep `FindMyWay` plus `schemaPathParams` and the middleware onion
(as `beforeLoad`), and add a sigil route tree on top. Stating explicitly "the route matcher *is*
`HttpRouter`" also lets the same route table serve SSR on the server. Effect UI did **not** take
this path: it ships its own `Route.union` matcher. *Uncertainty:* `FindMyWay` is under
`effect/http`, which is still `@stability unstable` **(src)**.

---

## 5. Top 15 ideas for sigil, ranked

1. **Async derived values are Effects; supersede = `Fiber.interrupt`.** A computed that returns
   an `Effect` forks it in a child `Scope` of its owner. Re-run or dispose interrupts the fiber
   and closes the scope. *(Solid 2 async memos + Effect example; `Atom.ts` makeEffect)*
2. **The owner tree is the Scope tree, and Layers are provided per subtree with a shared
   `MemoMap`.** Service lifetime = subtree lifetime, with refcounted sharing. *(Solid Effect
   example `createRuntime`)*
3. **Keep E and R typed through the view tree.** A missing Layer is a compile error at
   `mount`/`render`, and boundaries narrow E by `_tag`. *(verrex, weft, Effect UI `mount`
   requirements)*
4. **`<Loading>` vs pending as separate concepts.** Boundaries handle first readiness only.
   Refetches keep the previous value with `waiting` (`AsyncResult.waitingFrom`) and expose
   `isPending`/`latest`. *(Solid 2, Atom, Effect UI `waiting: true`)*
5. **Schema-typed route union with a parser/printer that cannot drift.** Use `toCodecStringTree`
   params, fall-through on decode failure, and search defaults omitted from printed URLs. *(Effect
   UI `Route.ts`, Foldkit biparsers, Dioxus `Routable` enum, TanStack `validateSearch`)*
6. **The TanStack lifecycle as one structured navigation fiber.** Match → serial `beforeLoad`
   (HttpRouter-style middleware that adds services to Context) → loaders in parallel
   (`Effect.all({ concurrency: "unbounded" })`) in a per-navigation Scope. A newer navigation
   interrupts the whole fiber, which replaces TanStack's hand-made AbortControllers.
7. **Ship TanStack's numbers as defaults, but turn intent preload on.** `preload: "intent"`,
   50 ms delay, `preloadStaleTime` 30 s, `staleTime` 0 with background reload, `gcTime` 5 min,
   `pendingMs` 1000 / `pendingMinMs` 500. Note that TanStack (`false`) and solid-router v2
   (opt-in) both default preload *off*, while Effect UI preloads on intent. This is a deliberate
   choice and should be documented.
8. **Loaders are queries, not route-owned blobs.** Use a keyed cache service in the shape of
   `Query.Service` (Schema args/success/error, `staleTime`, shared in-flight fetch, idle GC,
   `toLayer` fetchers) so that route preload and component reads hit one entry. *(Effect UI
   Query, solid-router `query`)*
9. **Mutations invalidate by Reactivity keys, with single-flight refresh.** Use
   `Reactivity.mutation(keys)` for local invalidation. Optionally, the server returns refreshed
   query payloads alongside the action result. *(Effect `Reactivity`, SvelteKit remote functions,
   Solid `revalidate` keys, RR auto-revalidation)*
10. **Actions are a single Effect transaction with optimistic rollback on any `Exit` failure,
    including interruption.** A superseding submit interrupts the previous one. *(Solid `action` +
    `createOptimistic`, `Atom.optimistic`)*
11. **Make `effect/reactivity` interoperable rather than competing with it.** Adopt `AsyncResult`
    as the async value type, and accept an `Atom` anywhere a signal is accepted (adapter over
    `AtomRegistry.subscribe`). Use an alien-signals-style push-pull core for DOM bindings.
    *(Atom/UiAtom; alien-signals; TC39 `Watcher` shape)*
12. **Typed search params as first-class state.** Writes are quiet `patchSearch` replaces;
    `loaderDeps` are explicit. *(Effect UI `patchSearch`, TanStack `loaderDeps`,
    `Atom.searchParam`)*
13. **Router and host as swappable Layers.** Provide `Router.memory` for tests (`TestClock`), a
    static router for SSR, and a browser router on the Navigation API and URLPattern with view
    transitions and scroll restoration. *(Effect UI Router layers, TanStack
    `defaultViewTransition`)*
14. **SSR that dehydrates the query cache through Schema codecs and excludes `Redacted`.** Stream
    behind Loading boundaries out of order, Leptos-style. Leave resumability out of scope for v1.
    *(Effect UI dehydration, Leptos, Solid `deferStream`)*
15. **Observability and agent tooling built in.** Emit one span per navigation, loader, query and
    action through Effect's Tracer. Provide a navigation and mutation log, plus an MCP and devtools
    surface for live state. *(Effect UI MessageLog + devtools MCP, Foldkit DevTools MCP)*

### Positioning sentence

> sigil = Solid-2-style fine-grained async (no VDOM, no Message ceremony) where every async read
> is an interruptible fiber in an owner-scoped `Scope`, with Effect UI's Schema routes and Query
> service shape, TanStack's navigation lifecycle and timing defaults, and Effect `HttpRouter`'s
> matcher and middleware as the routing substrate.

### Open questions and uncertainty

- Svelte async cancellation, Vue Vapor internals, Angular `resource` signature, Next.js
  prefetch details and TC39 stage are **(mem)**. Re-check them before quoting.
- The weft, affe and trygg capabilities come from their READMEs only. Their cancellation
  behaviour was not verified.
- Whether Effect UI will ever adopt fine-grained rendering is unknown. Its `Renderer.ts` says
  "virtual DOM bounded by components" today, and it is experimental, so patch releases can break.
