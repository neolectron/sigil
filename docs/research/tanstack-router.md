# TanStack Router: research notes for sigil

Source: `github.com/TanStack/router` at `a667296` (2026-12-10), shallow clone in
`/tmp/claude-1000/research/tanstack-router`. Paths below are relative to that repo.
`core/` = `packages/router-core/src/`, `react/` = `packages/react-router/src/`.

> Heads-up: the loader pipeline was rewritten. There is no `load-matches.ts` any
> more: client loading lives in `core/load-client.ts` (2570 lines, a "lane /
> transaction" model) and server loading in `core/load-server.ts`. Docs and some
> blog posts still describe the old `loadMatches`. The gcTime default is now
> **5 min**, not 30 min (`core/load-client.ts:1660-1665`).

---

## 1. Route tree model

**Routes are a plain tree of route objects.** A route has a `path`, an `id` and
a `fullPath`, plus options (`component`, `loader`, `beforeLoad`, `validateSearch`…).

| Kind | Code-based | File-based | Matching effect |
|---|---|---|---|
| Root | `createRootRoute()` / `createRootRouteWithContext<Ctx>()()` | `__root.tsx` | always matched; id `__root__` (`core/root.ts:2`) |
| Static / dynamic | `path: 'posts'`, `'$postId'` | `posts.tsx`, `posts.$postId.tsx` | consumes segments |
| Index | `path: '/'` | `index.tsx` | matches when the parent path is exact |
| Pathless layout | `id: '_auth'` (no path) | `_auth.tsx` | wraps children, consumes nothing |
| Group | n/a | `(folder)/` | folder left out of the URL, no route |
| Non-nested | n/a | `posts_.$id.edit.tsx` (`_` suffix) | breaks out of parent layout |
| Splat | `path: '$'` | `files.$.tsx` | rest of the path in `params._splat` |
| Optional param | `{-$lang}` | `{-$lang}.tsx` | segment may be absent |
| Prefix/suffix param | `post-{$id}.json` | same | partial-segment params |

File naming cheat sheet: `docs/router/routing/file-naming-conventions.md`
(`.` nests, `-` prefix = ignored/colocated, `[x]` escapes, `.route.tsx` = dir route,
`.lazy.tsx` = manual split).

**Route id vs fullPath.** The id includes pathless segments (`/_auth/dashboard`),
the fullPath does not (`/dashboard`). Ids key `routesById` and match ids; paths
key `routesByPath` for `Link to`.

**Outlet.** Each matched route renders `<Outlet/>` to show its child match. With
no `component`, a route renders `<Outlet/>` itself (`react/Match.tsx:214`), so
layout-only routes cost nothing. `Outlet` wraps the root child in a `Suspense`
with the default pending component (`react/Match.tsx:264-323`).

**Matching algorithm** (`core/new-process-route-tree.ts`). The tree is compiled
once into a segment trie. Each node holds children grouped by priority
(`:400-425`):

1. `index` (exact) → 2. `static` (case-sensitive map) → 3. `staticInsensitive` →
4. `dynamic` `$p` → 5. `optional` `{-$p}` → 6. `wildcard` `$`.

The trie is searched depth-first with a stack. Among complete candidates the best
one wins by `isFrameMoreSpecific` (`:1214-1233`): more statics, then more dynamics,
then more optionals, then index over non-index, then deeper. Statics/dynamics
are **bitmasks over URL segment positions** (`segmentScore`, `:1172`), so an
earlier static segment beats any number of later ones. Siblings with the same
kind are sorted by `sortDynamic` (`:297-334`): routes with `params.parse` first
(a parse returning `false` makes the route *not match*, `:1198`), then explicit
`params.priority`, then longer prefix/suffix, then case-sensitive; ties keep
declaration order (stable sort). **Declaration order mostly does not matter.**

**Params.** `params.parse` / `params.stringify` per route; parsed params are
accumulated parent→child (`_strictParams`, `core/router.ts:1683-1705`). Match
identity uses raw URL params only (`:1653`). A parse error becomes
`PathParamError` on the match and renders the error boundary. Unmatched
leftover path → global not-found (`:1555-1574`).

**Match id** = `route.id + interpolatedPath + JSON.stringify(loaderDeps)`
(`core/router.ts:1668-1674`). This single string is the cache key, the
"is this the same match" test and the remount key. Simple and very effective.

---

## 2. Lifecycle of a navigation

```
<Link>/navigate → buildLocation → commitLocation (history.push/replace)
  → history subscriber → router.load() → loadClientRoute (core/load-client.ts:1941)
     1 emit onBeforeNavigate, onBeforeLoad           (preflight AbortController)
     2 matchRoutes: trie match, then per route, serially:
         validateSearch(parent search) → loaderDeps({search}) → matchId
         reuse cache or committed match with same id; cause = 'stay' | 'enter'
     3 abort previous transaction; status store = 'pending'
     4 executeClientLane:
         contextualize (SERIAL parent→child): route.context() → beforeLoad()
         then loaders are planned (PARALLEL across matches)
     5 offerPending after pendingMs if something is still not ready
     6 reduceLane: pick first terminal outcome (redirect > error/notFound)
     7 awaitPendingMinimum (pendingMinMs) → startViewTransition → commitMatches
     8 emit onLoad, onBeforeRouteMount, onResolved, onRendered; background SWR loaders publish later
```

**matchRoutes** (`core/router.ts:1545-1777`). It is synchronous. Search
validation runs **serially** because each route's `validateSearch` receives the
parent's merged search. Search and params are stabilized with
`nullReplaceEqualDeep` against the previous match, so references stay stable
when values have not changed.

**Route `context` + `beforeLoad`: serial, with context accumulation**
(`core/load-client.ts:378-494`):

```ts
const parentContext = matches[index - 1]?.context ?? router.options.context ?? {}
match._ctx ||= route.options.context?.({ ...common, deps, context: parentContext })  // cached per match
match.context = { ...parentContext, ...match._ctx }
if (match.paramsError ?? match.searchError) → error outcome   // validation errors surface here
const result = await waitFor(beforeLoad({...common, search, context}), signal)
match.context = { ...match.context, ...result }   // returned object merges into context
```

- `context` (route option) runs once per match id and is cached in `_ctx`.
  `beforeLoad` runs on **every** navigation and preload, even when loaders are fresh.
- A throw/redirect/notFound in beforeLoad stops the chain at that index. Loaders
  run only for routes *above* the failing index (`:1396-1411`).
- It is always awaited, even when synchronous ("give a queued replacement
  navigation one microtask", `:459-463`).

**Loaders: parallel** (`createLoaderTask`, `:770-989`). They are all started at
once after the contextualize pass (`planSuccessfulLane`). Each loader gets
`parentMatchPromise` so a child can choose to wait for its parent's data.
Loader context (`:591-618`): `params, deps, context, location, cause, preload,
abortController, parentMatchPromise, navigate, route`.

**Reload decision** (`:787-829`), exact:

```ts
if (match.status !== 'success') reload = true
else reload = match.invalid || shouldReload === true ||
  (shouldReload === undefined &&
   Date.now() - match.updatedAt >= staleAge &&           // staleTime 0 / preloadStaleTime 30s
   (sameHrefReload || match.cause === 'enter' || paramsChangedForSameRoute))
```

So a stale **parent layout that "stays"** while you navigate between children is
**not** reloaded. Only entering, a reload of the same href, or invalidation
revalidates it. That avoids reloading layouts all the time, even though
`staleTime` is 0.

**Stale-while-revalidate.** If the match already has data and
`staleReloadMode` is `'background'` (the default), the stale match renders at
once. A cloned "candidate" match loads in the background and is published after
the foreground commit (`:855-863`, `runBackground` `:1764`). `'blocking'` waits.

**In-flight dedup ("flights").** `router._flights: Map<matchId, [promise,
controller, leases]>` (`:217-221`, `:638-683`). A navigation reuses a
running preload's loader for the same match id instead of refetching. Leases
count consumers. Unleased flights are aborted when a real navigation proceeds
(`:1413-1424`).

**Abort.** Every transaction has an `AbortController`; a new navigation aborts
the previous one (`:2044`). Each loader flight has its own controller, passed as
`abortController` to the loader (so `fetch(url, {signal})` works). `waitFor(p,
signal)` races any user promise against abort (`:304-319`).

**Pending UI** (`offerPending`, `:1472-1566`). If a match is not ready after
`pendingMs` (default **1000**), the tree is published with that match `pending`,
so its `pendingComponent` (or `defaultPendingComponent`) renders. When the
pending UI has painted, it stays at least `pendingMinMs` (default **500**,
`awaitPendingMinimum` `:1585`). Without a pending component, the old UI simply
stays until the commit (React-transition style). A cold first load with no UI
offers pending immediately (`:2065-2072`).

**Cache / GC** (`commitMatches`, `:1624-1704`). On each commit, previous and
cached successful matches with a loader stay in `router._cache` until
`now - updatedAt >= gcTime` (5 min; `preloadGcTime` 5 min for preloaded data).
There is no timer: pruning happens lazily at the next commit.

**invalidate()** (`core/router.ts:2496-2572`): marks committed, cached, preloading
and in-flight matches (optionally filtered) `invalid`, aborts unleased flights and
matching preloads, then calls `load()`. Current UI keeps rendering (SWR) unless
`forcePending: true`; `sync: true` makes it blocking.

**redirect / notFound** (`core/redirect.ts`, `core/not-found.ts`).
`redirect({to, params, search, statusCode=307, throw?})` returns a `Response`
with options attached (`redirect.ts:102-131`). Throw or return it from
`beforeLoad`/`loader`/`params.parse`. `normalize` checks
redirect → notFound → success → error (`load-client.ts:325-344`). A redirect is
followed with `replace: true, ignoreBlocker: true` (`:1723-1762`), up to **20**
hops (`:1105`, then "Too many redirects"). `resolveRedirect` rejects unsafe protocols
and protocol-relative URLs (`router.ts:2574-2610`). `notFound({routeId?})` gets
the throwing route's id and goes up to the nearest `notFoundComponent`
(`getNotFoundBoundary`, `load-client.ts:991`).

**Preload** (`preloadClientRoute`, `:2099-2190`) runs the same lane with
`preload=true` on its own controller. It does **not** commit, follows redirects,
and runs `beforeLoad` again. Loader results go into the cache with
`match.preload=true` (so `preloadStaleTime`/`preloadGcTime` apply).

---

## 3. Defaults table

Constructor defaults: `core/router.ts:1213-1225`. Defaults applied in the loader:
`core/load-client.ts`. Option JSDoc: `core/router.ts:222-498`.

| Option | Default | What it does | Why it's good / note |
|---|---|---|---|
| `defaultPreload` | **`false`** (`router.ts:229`) | `'intent'` = hover/focus/touch, `'viewport'` = IntersectionObserver rootMargin 100px (`react/link.tsx:407-414`), `'render'` | Docs recommend `'intent'`; nearly every app sets it. **sigil should default to `'intent'`.** |
| `defaultPreloadDelay` | **50 ms** (`router.ts:1214`) | Hover/focus must last 50 ms; touchstart preloads at once; leave/blur cancels | Removes most accidental hover fetches but adds almost no latency |
| `defaultPendingMs` | **1000** (`router.ts:1215`) | Delay before a pendingComponent replaces old UI | Fast navigations never flash a spinner |
| `defaultPendingMinMs` | **500** (`router.ts:1216`) | Once shown, keep the spinner ≥500 ms | No spinner flicker |
| `defaultStaleTime` | **0** (`load-client.ts:815`) | Navigation data is stale at once… | …but only revalidates on *enter*, param change or same-href reload, in the background. Fresh-feeling and cheap |
| `defaultPreloadStaleTime` | **30 000** (`load-client.ts:814`) | Preloaded data counts as fresh for 30 s | A hover then a click 2 s later does not fetch twice |
| `defaultGcTime` | **300 000 (5 min)** (`load-client.ts:1665`) | Unused match data is kept for back/forward | Instant back button |
| `defaultPreloadGcTime` | **300 000** (`load-client.ts:1664`) | Same for preloaded data that was never navigated to | — |
| `defaultStaleReloadMode` | `'background'` (`router.ts:273`) | SWR vs blocking | SWR is the right UX default |
| `caseSensitive` | `false` (`router.ts:1219`) | Path matching | Forgiving URLs |
| `trailingSlash` | `'never'` (`router.ts:413`) | `'always' \| 'never' \| 'preserve'` | One canonical URL |
| `notFoundMode` | `'fuzzy'` (`router.ts:1220`) | Unmatched path → deepest matched route with a `notFoundComponent` | Keeps the layout so the user stays oriented (`docs/router/guide/not-found-errors.md:39`) |
| `parseSearch`/`stringifySearch` | JSON-in-qss (`core/searchParams.ts`) | `?page=2&filter={"a":1}`: each value goes through JSON.parse if it looks like JSON (`jsonStart` regex) | Numbers/booleans/arrays/objects round-trip with types; plain strings stay readable |
| `search.strict` | `false` (`router.ts:449`) | Unknown search keys are kept | Does not drop third-party params (utm…) |
| `defaultStructuralSharing` | off (`router.ts:457`) | `select` results are deep-compared to keep references | Opt-in because of its cost; search/params/loaderDeps are **always** shared in matchRoutes |
| `scrollRestoration` | `false` (`router.ts:476`) | Save/restore per-history-entry scroll in sessionStorage | Opt-in; scroll-to-top on navigation is always on (`resetScroll ?? true`, `router.ts:2327`) |
| `getScrollRestorationKey` | `state.__TSR_key \|\| href` (`scroll-restoration.ts:52`) | Per history entry, not per URL | Two visits to the same URL keep separate positions |
| `scrollRestorationBehavior` | `'auto'` | scrollTo behavior | Instant, as the browser does it |
| `scrollToTopSelectors` | `['window']` | Extra scroll containers reset on navigation | Nested scroll areas |
| `defaultHashScrollIntoView` | `true` (`router.ts:2307`) | `#id` → `scrollIntoView` | Native-like |
| `defaultViewTransition` | undefined (off) | Wrap the commit in `document.startViewTransition` | Opt-in, supports `types` (`router.ts:2435-2484`) |
| `defaultSsr` | `true` (`router.ts:438`) | Per route `true \| false \| 'data-only'` | Selective SSR |
| `basepath` | `'/'` | — | — |
| `unmaskOnReload` | `false` | Route masking survives reload | — |
| `protocolAllowlist` | `DEFAULT_PROTOCOL_ALLOWLIST` | Redirect/href safety | Secure by default |
| Link `activeOptions` | `exact:false, includeSearch:true, includeHash:false` (`react/link.tsx:85-119`) | Active = path prefix at a `/` boundary + search is a subset (deep) | Nav highlighting works on nested routes |
| Link active output | `data-status="active"`, `aria-current="page"` (`link.tsx:577-578`) | Styling hooks | Accessible by default |
| Link click | only plain left-click, no modifier, target `_self` (`link.tsx:444-448`) | cmd/ctrl-click opens a new tab natively | Correct anchor semantics |
| `redirect.statusCode` | 307 | — | Method-preserving |
| Redirect hop limit | 20 (`load-client.ts:1105`) | — | Loop guard |
| `useBlocker` | `enableBeforeUnload: true`, `disabled: false` (`react/useBlocker.tsx:159-160`) | Also guards tab close | — |
| autoCodeSplitting groups | `[['component'],['errorComponent'],['notFoundComponent']]` | Loader stays in the main chunk | The loader must be ready to preload without an extra round-trip (`docs/router/guide/code-splitting.md:36`) |
| Match remount | keyed by match id, or `remountDeps` (`react/Match.tsx:196-214`) | New params → new component instance | Local state never leaks between `/post/1` and `/post/2` |
| `isServer` | `typeof document === 'undefined'` | — | — |

---

## 4. Search params

- **Search is first-class typed state.** `validateSearch` accepts a function or any
  Standard Schema (zod/valibot/arktype/Effect Schema), `core/validators.ts`.
  It runs **per route, parent→child**. The child receives the parent's merged
  output (`router.ts:1597-1633`). An error becomes `SearchParamError` on the
  match → errorComponent, unless you use `.catch()` / `fallback()`. The docs
  recommend this so a bad URL never blocks the user
  (`docs/router/guide/search-params.md:167`).
- **Serialization**: qss + JSON per value (above). Fully pluggable
  (`parseSearchWith`/`stringifySearchWith`, e.g. jsurl2, base64).
- **Navigation semantics** (`router.ts:2102-2111`): `search` omitted → **empty**
  (search is not kept by default!); `search: true` → keep current;
  `search: prev => next` → functional update; object → literal. Same for `hash`
  and `state`. Params are inherited from the current match when the
  target template needs them (`needsInheritedParams`, `:2032-2037`).
- **Middlewares** (`route.search.middlewares`, `core/searchMiddleware.ts`). They
  run on every link/href build for the destination branch, like an onion
  `({search, next}) => …`. Built in:
  - `retainSearchParams(['lang'] | true)`: carry keys across navigations.
  - `stripSearchParams(defaults | keys | true)`: drop keys that equal their
    defaults, for clean URLs.
  They use a meta channel (`removed`, `defaulted`, `explicit`) so retain and
  strip compose correctly. Not trivial (≈140 lines).
- **Structural sharing**: `nullReplaceEqualDeep(prev.search, next)` in
  matchRoutes, so `useSearch()` consumers re-render only when a value really
  changed. `loaderDeps` is shared too (`router.ts:1745`).
- **loaderDeps is the cache-key escape hatch**: loaders do *not* receive `search`
  (the type removes it on purpose, `route.ts:1505`). You must declare
  `loaderDeps: ({search}) => ({page: search.page})`. This makes the cache key
  explicit and stops "loader reads all of search, cache key misses it" bugs.
  **Strong design; copy it.**
- Typed Link: `<Link to="/posts/$id" params={{id}} search={(p) => ({...p, page: 2})}>`.
  `to` is checked against all `fullPath`s, and params/search against the target
  route's schema.

---

## 5. Type-safety machinery (and its cost)

```ts
// once, in app code (core/router.ts:149)
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
```

- `Register` (module augmentation) makes every `Link`, `useNavigate`, `useSearch`
  … know the route tree without generics at call sites.
- File-based routing generates `routeTree.gen.ts` (`@tanstack/router-plugin`,
  Vite/Rspack/Webpack/esbuild/CLI). It writes `FileRoutesByPath` augmentation +
  `Route.update({id, path, getParentRoute})` wiring. `createFileRoute('/posts/$id')`
  is then checked against the real file path, and the plugin rewrites the string.
- Inference flows through **18 generic params** on `BaseRoute`
  (`core/route.ts`: `TRegister, TParentRoute, TPath, TFullPath, TCustomId, TId,
  TSearchValidator, TParams, TRouterContext, TRouteContextFn, TBeforeLoadFn,
  TLoaderDeps, TLoaderFn, TChildren, TFileRouteTypes, TSSR, TServerMiddlewares,
  THandlers`), all `in out`. `ResolveFullPath`, `ResolveParams<'/a/$b'>` parse
  template literals at type level.
- `from` narrows hooks: `useSearch({from: '/posts'})` or `Route.useSearch()` /
  `getRouteApi('/posts')`. `strict: false` gives a union of all routes.
- **Cost** (`docs/router/guide/type-safety.md:134-260`): big trees slow `tsc`.
  The guidance is to annotate loader returns, narrow `to`/`from`, use
  object-form `addChildren`, and never use bare `LinkProps` ("VERY bad for TS
  performance"). `route.ts` is 2139 lines, mostly types. The codegen step and
  the "route must be defined in file X with string Y" rule are friction. Context
  that depends on the parent needs `createRootRouteWithContext<T>()()` (a curried
  call only for inference).

---

## 6. Context / DI

- **Router context** = typed root DI: `createRootRouteWithContext<{queryClient,
  auth}>()`, then `createRouter({routeTree, context: {queryClient, auth: undefined!}})`.
  In React the usual pattern is `<RouterProvider router={router} context={{auth}}/>`
  to inject hook values. Change it with `router.invalidate()` (re-runs beforeLoad).
- **Per-route accumulation**: `route.context(opts)` (cached per match) and
  `beforeLoad` (every navigation) return objects that are **shallow-merged** into
  the context seen by children, loaders and components (`useRouteContext`).
  Typical: auth guard in `_auth.beforeLoad` → `throw redirect({to:'/login',
  search:{redirect: location.href}})`, else `return {user}`. Children's
  `context.user` is then typed as non-null.
- External data libs (TanStack Query): put `queryClient` in context, call
  `ensureQueryData` in the loader, set `defaultPreloadStaleTime: 0` so the router
  does not cache on top of the query cache
  (`docs/router/guide/external-data-loading.md`, `preloading.md:162`).
- `dehydrate`/`hydrate` router options carry extra state (e.g. query cache) across SSR.

---

## 7. Boundaries, blocking, scroll, code splitting, SSR

**Component hierarchy per match** (`react/Match.tsx:62-160`):

```
<Match>
  CatchNotFound      (notFoundComponent ?? defaultNotFoundComponent; root defaults it)
   └ CatchBoundary   (errorComponent ?? defaultErrorComponent, resetKey = match, onCatch)
      └ Suspense?    (pendingComponent ?? defaultPendingComponent; only when wrapInSuspense / lazy)
         └ MatchInner key={remountDeps ?? match id}
            └ component ?? <Outlet/>
```

- Route errors are stored on the match (`status:'error'`) and rethrown at render
  time inside that match's boundary, so a failing child keeps its parents' layout.
  `errorComponent` gets `{error, reset}`; `reset` + `router.invalidate()` retries.
- notFound: thrown `notFound()` goes up to the closest ancestor with a
  `notFoundComponent` (or `routeId` target). `notFoundMode:'root'` sends
  everything to the root. The built-in default is "purposefully undesirable"
  so you replace it.
- `pendingComponent` is shown only through the pendingMs/pendingMinMs logic above.
- `shellComponent` on root renders the document (Start) outside Suspense.

**Navigation blocking** (`react/useBlocker.tsx`, `docs/.../navigation-blocking.md`).
Blockers sit on the history object (`@tanstack/history`), so every
push/replace/back/forward passes through them. `useBlocker({shouldBlockFn:
({current, next, action}) => dirty, withResolver?: true, enableBeforeUnload?})`.
With `withResolver` you get `{status, proceed, reset}` for a custom dialog;
`<Block>` is the component form. Redirects bypass blockers (`ignoreBlocker:true`).
Back/forward are blocked by restoring the history index.

**Scroll restoration** (`core/scroll-restoration.ts`). Sets
`history.scrollRestoration='manual'`. A capture-phase `scroll` listener records
which elements scrolled. On `onBeforeLoad` it snapshots positions keyed by
`getKey(fromLocation)` (element key = `data-scroll-restoration-id` or a generated
`nth-child` selector, `:56-79`). On `onRendered` it restores or scrolls to top
(window + `scrollToTopSelectors`) and handles `#hash`. It persists to
sessionStorage on `pagehide` and handles BFCache `pageshow`. Restoring after
render (after loaders) is what makes it work without layout jumps.

**Code splitting.** `autoCodeSplitting: true` in the bundler plugin rewrites each
route file into a "reference" chunk (path, loader, beforeLoad, validateSearch)
and lazy chunks per component kind. Critical vs non-critical split: everything
needed to *start loading* stays eager, render-only code is lazy. Lazy chunks load
in parallel with loaders, and a match is ready only when both are done
(`load-client.ts:920-954`). Manual: `createLazyFileRoute` / `.lazy.tsx`,
`lazyRouteComponent`. Per-route override: `codeSplitGroupings`.

**SSR / streaming / deferred** (`docs/router/guide/ssr.md`,
`deferred-data-loading.md`). The server runs the same match/beforeLoad/loader
pipeline (`load-server.ts`). Loader data is dehydrated with **seroval**
(`core/ssr/serializer/*`: Dates, Maps, Errors, Promises, ReadableStreams) and
inlined as scripts. **Deferred data** = return an unawaited promise inside the
loader object. The route renders once awaited data is ready; `<Await
promise={p} fallback>` (or `use(p)`) suspends. In streaming SSR, the promise
results are streamed later as inline scripts that resolve the client placeholders.
Per-route `ssr: true | false | 'data-only'` (selective SSR, Start).
**TanStack Start** adds server functions (`createServerFn`, RPC with
validators + middleware), server routes, and the document shell on top of the
same router.

---

## 8. Verdict for sigil

### What sigil should copy

| Idea | Why | sigil translation |
|---|---|---|
| Match id = `routeId + interpolatedPath + hash(loaderDeps)` | One key for cache, dedup, remount, SWR | `Data.struct` key / `Equal`+`Hash` of `[routeId, path, deps]` |
| `loaderDeps` explicit, loader cannot see `search` | Cache key is always right | Loader input is a Schema-typed `deps` value |
| Serial `beforeLoad` with context merge, parallel loaders | Guards/DI stay ordered, data has no waterfall | beforeLoad = `Effect` that provides services (`Layer`/`Context` merge); loaders = `Effect.all({concurrency:'unbounded'})` |
| `parentMatchPromise` (opt-in waterfall) | Child can depend on parent data only when it needs to | `Deferred` per match |
| Stale rule: reload only on enter / params change / explicit reload / invalidate | `staleTime:0` without layout churn | Same predicate |
| SWR default (`background`), `blocking` per route | Instant UI | Signal keeps the old value, `isFetching` signal |
| pendingMs 1000 / pendingMinMs 500 | No flash, no flicker | Same defaults, on a fiber-based timer |
| preloadStaleTime 30 s, gc 5 min, lazy GC at commit | Hover→click dedup, instant back | Same numbers; GC in a scoped `Cache`/`ScopedCache` |
| In-flight dedup between preload and navigation | No double fetch | `Effect.cached` / `RequestResolver` keyed by match id; leases ↔ fiber refcount |
| AbortController per navigation + per loader | Cancel stale work | **Free with Effect interruption**: interrupt the navigation fiber |
| Throwable `redirect` / `notFound` as control flow | Works from guards, loaders, param parsers | Typed errors in the `E` channel (`Redirect`, `NotFound`) caught by the runtime; 20-hop limit |
| Fuzzy notFound to nearest boundary | Keeps the layout | Same |
| Per-match error boundary keeping the parent layout + `reset` | Errors stay local | Signals: per-match `Exit` → error view |
| Search params as validated typed state, JSON-in-qss, `catch` fallbacks | Typed URLs, no crash on bad input | Effect `Schema` per route, decode errors → fallback |
| Structural sharing of search/params/deps | Fine-grained updates | Matters even more with signals: `Equal`-based setters |
| `retainSearchParams` / `stripSearchParams` | Real-world URL hygiene | Simple middleware list, simpler meta |
| Trie with static>dynamic>optional>splat, positional bitmask score | Order-independent, predictable | Port the algorithm as is |
| Preload: `intent`, 50 ms delay, touch = immediate, cancel on leave | Perceived speed | Make `'intent'` the **default** |
| Scroll restore keyed by history-entry key, restored after render, sessionStorage + BFCache | Correct back/forward | Same |
| Link: modifier/middle-click passthrough, `aria-current`, `data-status`, fuzzy active matching | Correct a11y by default | Same |
| Commit inside `startViewTransition` | Animations for free | Same, opt-in |
| Auto code split: loader eager, components lazy, load chunks in parallel with data | Preload works without an extra round-trip | Vite plugin later; design the API so it is possible |
| `remountDeps` / key by match id | No state leak across params | Component scope = match scope (fiber scope closes on match change) |

### What is overcomplicated / accidental

| Thing | Why it's accidental | sigil alternative |
|---|---|---|
| `load-client.ts` (2570 lines): tuples indexed by `/* comment */` numbers, phantom brands, manual leases, `_flights`, background lanes | Rebuilds structured concurrency by hand on promises + AbortController | Effect fibers, `Scope`, `FiberMap` keyed by match id, `Deferred`. Most of the file goes away |
| `beforeLoad` runs on every preload and navigation, plus a separate cached `context` option | Two hooks for "provide context", confusing rules about when each runs | One `Layer`-like per-route provider (memoized per match id) + one guard effect |
| 18 `in out` generic params, `Register` augmentation, `createRootRouteWithContext<T>()()` | TS inference workarounds; slow tsc on large trees | Route = value with Schema-typed params/search/deps; generate a small typed route map; services typed via Effect `R` |
| Codegen `routeTree.gen.ts` + `createFileRoute('/path')` string that must match the file | Needed only because TS cannot see the filesystem | Keep codegen optional; code-based tree first-class |
| `defaultPreload: false` while docs recommend `'intent'` | Back-compat default | Default `'intent'` |
| Search omitted on navigate = cleared, but `search: true` = keep | Surprising; middlewares fix it per route | Same explicit rule, documented loudly, or `retain` as root middleware by default |
| Retain/strip middleware meta channel (`removed`, `defaulted`, `explicit`) | Composition patched after the fact | Decode → encode with Schema defaults (omit on encode when equal to default) |
| Structural sharing as an opt-in hook option with type gymnastics (`TDefaultStructuralSharingOption`) | React re-render workaround | Signals + `Equal` make it the default |
| `pendingComponent` via timers + transition acks + `Suspense` + `wrapInSuspense` rules | Mixing React Suspense with the router's own pending model | One pending model owned by the router |
| Error/notFound stored on matches and rethrown at render | Needed for React boundaries | Render from the match `Exit` directly |
| Deprecated paths kept (`notFoundRoute`, `search.strict`, `code`, `parseParams`, `state.key`) | v1 compat | No legacy (one path only) |
| Route masking, `unsafeRelative`, `rewrite`, `isShell`/`isPrerendering` options | Niche; add size to core | Leave out or add later as plugins |
| Seroval + inline-script streaming specifics | Tied to React streaming | Effect `Schema` encode for dehydration; streaming later |
| Dev-only HMR `refresh` handoff threaded through the core tuples | Leaks dev concerns into the hot path | Keep HMR outside the router state machine |
