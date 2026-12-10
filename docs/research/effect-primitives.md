# Effect v4 primitives for sigil: HttpRouter, HttpApi, Atom, runtime

Research date: 2026-12-10. Source: `~/.references/effect-v4/packages/effect/src` (commit `0b60d24`, package
says 4.2.0). Experiments ran against **`effect@4.2.1` from npm** on Node 24.11. All scratch code lives in
`/tmp/claude-1000/research/prims/` (`router.ts`, `fmw.ts`, `api-routes.ts`, `bench.ts`, `mini-signal.ts`,
`runtime.ts`, `yield.ts`, `uiroute.ts`). It is temporary, so the key code is copied below. Paths like
`http/HttpRouter.ts:131` are relative to `packages/effect/src`.

**TL;DR**

- **Routing:** `HttpRouter` runs in the browser and works as a client router (proven below). But it is
  shaped around `HttpServerResponse`, costs about 170 KB gzip, and takes 30–70 µs per navigation. Its
  matcher, `FindMyWay`, is 4.5 KB gzip and about 1 µs per match, and has no Effect dependency. Use
  **FindMyWay directly**, and use **HttpApiEndpoint-style Schemas** (or `effect/ui` `Route`) for typed
  params and search. Run loaders and guards as ordinary Effects.
- **Signals:** `Atom`/`AtomRegistry` is a good state and async-resource layer (`AsyncResult`, `Atom.fn`,
  families, TTL, serialization). It is **not** a good per-DOM-node binding core. It costs 3–5× more CPU
  and 2–4× more memory than an 86-line signal graph. It also **glitches on diamonds unless every write is
  wrapped in `Atom.batch`**.
- **Runtime:** `Effect.runFork` runs synchronously until the first async boundary, so a DOM event can run
  an Effect "synchronously-ish". The cost is about 0.1–0.6 µs untraced and about 4 µs with `Effect.fn`
  spans. That is fine per event and wrong per binding.
- **Already built:** `effect@4.2.x` ships its own experimental UI framework, **`effect/ui`** (Elm-style
  Model/update/view, component-bounded VDOM, schema `Route` unions). See `docs/research/effect-ui.md`. It
  is VDOM, not signals, so sigil's niche stays open.

---

## 1. HttpRouter in v4

### 1.1 API surface (`http/HttpRouter.ts`)

| Item | Signature / location | Notes |
|---|---|---|
| Service | `interface HttpRouter { prefixed(prefix): HttpRouter; add(method, path, handler, opts?); addAll(routes); addGlobalMiddleware(mw); asHttpEffect() }` (`:54-104`) | A mutable registry built inside a Layer. |
| `make` | `Effect.gen(...)` (`:131-285`) | Wraps one `FindMyWay.make(config)` (`:135`). Routes are stored as `{ route, prefixSegments, redactedPath }`. |
| `layer` | `Layer<HttpRouter>` (`:674`) | |
| `route` | `route<E,R>(method: "*" \| HttpMethod, path: PathInput, handler: HttpServerResponse \| Effect<HttpServerResponse,E,R> \| ((req) => Effect<...>), opts?) : Route<E, Exclude<R, Provided>>` (`:834`) | `PathInput = \`/${string}\` \| "*"` (`:866`) |
| `add` / `addAll` / `use` | `add(...): Layer<never, never, HttpRouter \| Request.From<"Requires",R> \| Request.From<"Error",E>>` (`:608`); `addAll(routes \| Effect<routes>, { prefix? })` (`:645`); `use(f: (router) => Effect)` (`:578`) | **Routes are Layers.** They register themselves when the app Layer is built. |
| Prefix | `prefixPath` (`:884`), `prefixRoute` (`:907`), `router.prefixed(p)` (`:187`) | A prefixed route gets `prefix: Option<string>`. At dispatch, the router slices those segments off `request.url` (`sliceRequestUrl`, `:287`), so the handler sees a *relative* URL. |
| Route context | `class RouteContext extends Context.Service<RouteContext, { params; route }>` (`:371`); `params: Effect<ReadonlyRecord<string,string\|undefined>, never, RouteContext>` (`:383`) | Added to the fiber context per request (`:246`). |
| Schema helpers | `schemaPathParams(schema)` (`:533`), `schemaParams(schema)` = path params merged over search params, with the path param winning (`:513`), `schemaJson`, `schemaNoBody` (`:404`, `:461`) | Also `HttpServerRequest.schemaSearchParams` (`http/HttpServerRequest.ts:267`), which reads `ParsedSearchParams` (`:170`). |
| `Provided` | `HttpServerRequest \| Scope \| ParsedSearchParams \| RouteContext` (`:980`) | Removed from route requirements automatically. |
| Middleware | `middleware(fn, { global? })` (`:1100`); `middleware<{ provides: S; handles: E }>()(fn)`; `.layer`, `.combine(other)` (`:1012-1051`) | Route-scoped middleware is a Layer that you `Layer.provide` to route Layers. Typed `provides` lets the middleware supply services such as `Session`. `global: true` calls `addGlobalMiddleware`. |
| `provideRequest(layer)` | (`:1382`) | Builds a Layer per request and provides it to the routes. |
| Converters | `toHttpEffect(appLayer)` → `Effect<Effect<HttpServerResponse, …, Scope \| HttpServerRequest>>` (`:703`); `toWebHandler(appLayer, opts)` → `{ handler(Request): Promise<Response>, ready, dispose }` (`:1535`); `serve(appLayer)` (`:1422`) | `toHttpEffect` is the one that matters for client use: it returns a plain Effect handler. |

Dispatch (`asHttpEffect`, `:216-283`): `router.find(method, request.url)` (HEAD falls back to GET; a
miss fails with `HttpServerError`/`RouteNotFound`), then prefix slicing, `ParsedSearchParams` and
`RouteContext` added to the fiber context, the handler made interruptible unless `uninterruptible`, and
global middleware wrapped around everything in reverse registration order.

Route middleware is applied at registration time, when the route is added (`addAll`, `:150-161`).

### 1.2 FindMyWay matching (`http/FindMyWay.ts`, `http/FindMyWay/internal/router.ts`)

This is a port of the fastify `find-my-way` radix tree, MIT (`FindMyWay.ts:9`).

- API: `make<A>(config?) : Router<A>` with `on(method, path, handler)`, `all`, `find(method, url) →
  { handler, params, searchParams } | undefined`, and `has` (`FindMyWay.ts:169-196`).
- Config defaults (`router.ts:71-80`): `ignoreTrailingSlash: true`, `ignoreDuplicateSlashes: true`,
  **`caseSensitive: false`**, `maxParamLength: 100`, `;` ends the path, and the whole path is
  percent-decoded. `strictConfig` turns all of that off (`FindMyWay.ts:145`).
- Syntax:
  - `/static`
  - `/:param`
  - `/:id(^\\d+)` for regex params
  - `/:a-:b` and `/:name.png` for multi-params and static suffixes
  - `/:opt?` for an optional *last* param, registered as two routes (`router.ts:99-117`)
  - `/*` as a wildcard, captured as `params["*"]`
  - `::` for a literal colon
  - `HttpRouter` also lets `/x/*` match bare `/x` through `onFallback` (`HttpRouter.ts:178`).
- Ranking: there is an O(1) **static-route `Map`** (`router.ts:412`), then a **single-trailing-param
  `Map`** fast path (`:424`), then the tree walk (`:448-513`). In each node, **static child > regex param
  (sorted by more specific static suffix, `:742-753`) > plain param > wildcard**, with a backtracking
  stack (`getNextNode`, `:778-817`). A duplicate method+path **throws** (`:291`).
- Search params are parsed by its own `queryString.ts`. Repeated keys become arrays.

Verified (`fmw.ts`):

```
/app/projects/new            newProject {}                  (static beats :id)
/app/projects/7?tab=a&tab=b  project    {"id":"7"}  {"tab":["a","b"]}
/app/u/12  → userNum (regex :id(^\d+))      /app/u/bob → userSlug
/blog → blog {}   /blog/hi → blog {"slug":"hi"}   (optional param)
/APP/Projects/7 → project   ← case-insensitive by default (set caseSensitive: true for a client router)
FindMyWay.find: ~1.1 µs/op
```

### 1.3 Browser compatibility

- No module in `http/`, `http-api/` (except the Swagger/Scalar internals) or `reactivity/` imports
  `node:*`. `FindMyWay` imports only its `queryString.ts`.
- `HttpServerRequest.fromWeb(request: globalThis.Request)` (`http/HttpServerRequest.ts:463`) wraps a Fetch
  `Request`. The URL is stored without the host, and the full URL stays in `originalUrl`.
- esbuild `--platform=browser` bundles all of it without shims. Minified + gzip: `FindMyWay` only
  **4.5 KB**, Effect core (`runFork`) 33 KB, `Schema` decode 104 KB, `Atom`+`AtomRegistry` 57 KB,
  HttpApi+urlBuilder+FindMyWay 146 KB, **`HttpRouter` demo (§1.4) 169 KB**, `effect/ui` `Route` 171 KB.

> **Correction (2026-12-10).** These sizes are wrong for a real app build. Re-measured with Vite 8
> (Rolldown, minified, tree-shaken, gzip; `pnpm size`, [bench/size](../../bench/size)): Effect core
> **7.6 kB**, FindMyWay **4.8 kB**, the HttpRouter demo **37.5 kB** (49.7 kB without `@sigil/vite`'s
> tree-shaking settings). The esbuild numbers above did not tree-shake Effect's namespace re-exports.
> The conclusion still holds for other reasons (one route per URL, HTTP responses as values), but size is
> not one of them: a whole sigil routed app is 37.2 kB. See [performance.md](../performance.md).

### 1.4 Proof: routing a browser URL through HttpRouter to a value

`HttpServerResponse` is the only return type a route allows, but `HttpServerResponse.raw(body: unknown)`
(`http/HttpServerResponse.ts:428`) carries **any JS value** in `Body.Raw`. A "page value" can therefore
travel through the HTTP machinery, and redirects use `HttpServerResponse.redirect` (`:158`). The script
below typechecks under `tsc --strict` and runs:

```ts
import { Context, Effect, Layer, Schema } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

type Page = { readonly view: string; readonly data: unknown }
const page = (view: string, data: unknown) => HttpServerResponse.raw({ view, data } satisfies Page)

class Session extends Context.Service<Session, { readonly user: string | undefined }>()("Session") {}

// beforeLoad / guard: route-scoped middleware that can redirect or provide services
const RequireAuth = HttpRouter.middleware<{ provides: Session }>()((effect) =>
  Effect.gen(function*() {
    const req = yield* HttpServerRequest.HttpServerRequest
    const user = req.headers["x-user"]
    if (user === undefined) return HttpServerResponse.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`)
    return yield* Effect.provideService(effect, Session, { user })
  })
).layer

// "layout": wraps the child's value
const Layout = <E, R>(inner: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  Effect.map(inner, (res) => page("AppLayout", { child: (res.body as any).body }))

// NB: declare routes outside the addAll([...]) literal, otherwise contextual typing
// against Route<any, any> widens E/R to `any` (see gotchas).
const home = HttpRouter.route("GET", "/", page("Home", null))
const login = HttpRouter.route("GET", "/login", Effect.gen(function*() {
  const q = yield* HttpServerRequest.schemaSearchParams(Schema.Struct({ next: Schema.optional(Schema.String) }))
  return page("Login", q)
}))
const PublicRoutes = HttpRouter.addAll([home, login])

const project = HttpRouter.route("GET", "/projects/:id", Effect.gen(function*() {
  const { id } = yield* HttpRouter.schemaPathParams(Schema.Struct({ id: Schema.FiniteFromString }))
  const { tab } = yield* HttpRouter.schemaParams(Schema.Struct({ id: Schema.String, tab: Schema.optional(Schema.String) }))
  const session = yield* Session
  const req = yield* HttpServerRequest.HttpServerRequest
  return page("Project", { id, tab, user: session.user, slicedUrl: req.url })
}).pipe(Layout))
const files = HttpRouter.route("GET", "/files/*", Effect.map(HttpRouter.params, (p) => page("Files", p)).pipe(Layout))
const AppRoutes = HttpRouter.addAll([project, files], { prefix: "/app" }).pipe(Layer.provide(RequireAuth))
const NotFound = HttpRouter.add("GET", "*", page("NotFound", null))
const App = Layer.mergeAll(PublicRoutes, AppRoutes, NotFound)

const main = Effect.gen(function*() {
  const handler = yield* HttpRouter.toHttpEffect(App) // build once, inside a long-lived Scope
  const navigate = (url: string, headers: Record<string, string> = {}) =>
    handler.pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(new Request(new URL(url, "http://local"), { headers }))),
      Effect.scoped,
      Effect.map((res) => res.status >= 300 && res.status < 400
        ? { redirect: res.headers["location"] }
        : (res.body as any).body as Page))
  console.log(yield* navigate("/app/projects/42?tab=settings", { "x-user": "manu" }))
})
Effect.runPromise(Effect.scoped(main))
```

Output:

```
/                              {"view":"Home","data":null}
/login?next=%2Fapp             {"view":"Login","data":{"next":"/app"}}
/app/projects/42?tab=settings  {"view":"AppLayout","data":{"child":{"view":"Project","data":{"id":42,"tab":"settings","user":"manu","slicedUrl":"/projects/42?tab=settings"}}}}
/app/projects/42 (no user)     {"redirect":"/login?next=http%3A%2F%2Flocal%2Fapp%2Fprojects%2F42"}
/app/files/a/b/c.txt           {"view":"AppLayout","data":{"child":{"view":"Files","data":{"*":"a/b/c.txt"}}}}
/nope                          {"view":"NotFound","data":null}
/app/projects/abc              Failure(SchemaError "Expected a finite number")
navigate() via HttpRouter: 31–69 µs/op   (FindMyWay.find alone: ~1.1 µs)
```

**What works:** guards as middleware (redirect, or provide a typed service), prefix as a route group with
URL slicing, Schema-decoded path and search params, wildcard and 404 catch-all, errors in the Effect
error channel.

**What fights you:**

- **Wrong return type.** Every handler must return `HttpServerResponse`, so page data must be wrapped and
  unwrapped (`raw` plus `as any`). Status codes and headers have no meaning on the client.
- **Flat dispatch, no nesting.** `asHttpEffect` picks exactly one route, so you cannot get the matched
  chain (layout → child). The "layout" above is a combinator on the leaf. Real nested layouts need the
  list of matched ancestors so each one can keep its own state and loader when only the child changes.
  HttpRouter cannot express that, and a prefix only rewrites the URL.
- **Fixed matching.** Matching is case-insensitive by default (`RouterConfig`, `HttpRouter.ts:349`; pass
  `routerConfig`). Duplicate routes throw at layer build.
- **Size and speed.** The bundle is 169 KB gzip, and each navigation builds a `Request`, a fiber, a Scope
  and a context.
- **Type gotchas.** `HttpRouter.addAll([route(...), ...])` with inline routes infers `Route<any, any>` and
  leaks `any` into requirements. Hoisting the routes into consts fixes it, because the Layer-level
  `addAll` lacks the `const` type parameter that the service method has (`:645` vs `:76`). Separately,
  `Schema.NumberFromString` decodes `"abc"` to `NaN` without failing. Use `Schema.FiniteFromString`.

**Verdict:** Do not use HttpRouter as sigil's client router. Reuse `FindMyWay` (4.5 KB, exported as
`effect/http/FindMyWay`) and write about 150 lines of sigil-specific logic around it:

- a nested route tree that registers each leaf's *full* path in FindMyWay, with the chain of ancestors as
  its handler
- per-level `beforeLoad` and `loader` Effects
- Schema decoding of params and search, borrowed from the HttpRouter pattern

The middleware *typing idea* (`middleware<{ provides: Session }>()`) is worth copying for typed
`beforeLoad` context.

## 2. HttpApi schemas as typed client routes and reverse routing

- `HttpApiEndpoint.get(identifier, path, { params?, query?, headers?, payload?, success?, error? })`
  (`http-api/HttpApiEndpoint.ts:1280`, `get` at `:1762`). The constructor **type-checks that every `:name`
  in the path has a `params` field** (`ValidatePathParams` / `PathParamNames`, `:1199-1249`).
- `params` and `query` can be plain `Struct.Fields`. They are wrapped in `ToStringTreeCodec`, so
  `Schema.Number` decodes from the URL string automatically. The `:1268` gotcha says query fields must
  encode to `string | string[]`, and nested objects are dropped.
- `HttpApiGroup.make(id, { topLevel? }).add(...).prefix("/app")` (`HttpApiGroup.ts:415`, `:84`) and
  `HttpApi.make(id).add(group)`.
- Type extraction: `HttpApiEndpoint.Params<E>`, `Query<E>`, `Success<E>`, `WithIdentifier<Endpoints,
  "id">` (`:494-640`, `:786`).
- Server side, `HttpApiBuilder` decodes `RouteContext.params` with `endpoint.params` and
  `ParsedSearchParams` with `endpoint.query` (`HttpApiBuilder.ts:950-995`), then builds an
  `HttpRouter.route` (`:1083`).
- **Reverse routing exists:** `HttpApiClient.urlBuilder(api, { baseUrl? }): UrlBuilder<Api>`
  (`HttpApiClient.ts:1018`). It encodes *decoded* values through the same Schemas (`encodeSync`), fills
  the path with `compilePath`, and appends the query.
- `HttpApi.reflect(api, { onGroup, onEndpoint })` (`HttpApi.ts:257`) walks every endpoint, so you can
  register them in FindMyWay.

Proof (`api-routes.ts`, typechecks):

```ts
import { Effect, Schema } from "effect"
import * as FindMyWay from "effect/http/FindMyWay"
import { HttpApi, HttpApiClient, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

const Pages = HttpApiGroup.make("pages", { topLevel: true }).add(
  HttpApiEndpoint.get("home", "/"),
  HttpApiEndpoint.get("project", "/projects/:id", {
    params: { id: Schema.FiniteFromString },
    query: { tab: Schema.optional(Schema.Literals(["overview", "settings"])), page: Schema.optional(Schema.FiniteFromString) }
  }),
  HttpApiEndpoint.get("file", "/files/*")
).prefix("/app")
const Routes = HttpApi.make("routes").add(Pages)

const link = HttpApiClient.urlBuilder(Routes)
link.project({ params: { id: 42 }, query: { tab: "settings", page: 2 } }) // "/app/projects/42?tab=settings&page=2"
// @ts-expect-error  tab "nope" rejected at compile time (and encodeSync throws at runtime)
link.project({ params: { id: 1 }, query: { tab: "nope" } })

const router = FindMyWay.make<HttpApiEndpoint.Top>()
HttpApi.reflect(Routes as any, { onGroup: () => {}, onEndpoint: ({ endpoint }) => router.on(endpoint.method, endpoint.path as any, endpoint) })
const decode = (s: unknown) => Schema.decodeUnknownEffect(s as Schema.Codec<unknown, unknown>)
const resolve = (url: string) => Effect.gen(function*() {
  const m = router.find("GET", url)
  if (m === undefined) return undefined
  const ep = m.handler
  return {
    name: ep.identifier,
    params: ep.params ? yield* decode(ep.params)(m.params) : m.params,
    query: ep.query ? yield* decode(ep.query)(m.searchParams) : m.searchParams
  }
})
type ProjectEp = HttpApiEndpoint.WithIdentifier<HttpApiGroup.Endpoints<typeof Pages>, "project">
type ProjectParams = HttpApiEndpoint.Params<ProjectEp>["Type"] // { readonly id: number }
type ProjectQuery = HttpApiEndpoint.Query<ProjectEp>["Type"]   // { tab?: "overview" | "settings"; page?: number }
```

```
/app/projects/42?tab=settings&page=2  {"name":"project","params":{"id":42},"query":{"tab":"settings","page":2}}
/app/files/a/b                        {"name":"file","params":{"*":"a/b"},"query":{}}
/app/projects/42?tab=nope             decode error: SchemaError(Expected "overview" | "settings")
```

**Assessment:** It works, but HttpApi carries a lot of HTTP-only machinery:

- methods, payloads, success/error status codes, OpenAPI, security, middleware
- groups that are flat API namespaces, not a nested layout tree
- `reflect` takes `HttpApi.Top`, which forced the `as any`

`effect/ui` already has a purpose-built equivalent, **`Route.make(path, { params, search })` +
`Route.union({...})`** (`ui/Route.ts:452`, `:968`). It gives `parse(url) → Option<{_tag, params,
search}>` and `print(route) → string`, with the same `toCodecStringTree` Schemas, static > param > rest
ranking, fall-through when a param fails to decode, base path support, and invalid-search cleanup
(`ui/Route.ts:1-75`). It also runs (`uiroute.ts`):
`parse("/projects/42?tab=settings")` gives `Some({_tag:"Project",params:{id:42},search:{tab:"settings"}})`,
and `print(Project({params:{id:7},search:{tab:"x"}}))` gives `"/projects/7?tab=x"`.

**Recommendation:** Model sigil routes on the `Route.make(path, { params, search })` shape: Schema
fields, decoded types in, a link printer out. Add a `children` tree for layouts. Either depend on
`effect/ui/Route` for parse/print and add nesting on top, or reimplement the shape over FindMyWay. Do
not use HttpApiEndpoint as the route spec unless sigil wants one spec shared by server API and pages.

## 3. Atom / AtomRegistry as a signal core

### 3.1 Model

- **An Atom is an immutable descriptor**: `{ read(get), equals, keepAlive, lazy, refresh?, label?,
  idleTTL?, initialValueTarget? }` (`reactivity/Atom.ts:70-80`). It holds **no state**. State lives in an
  `AtomRegistry` `NodeImpl`, keyed by atom identity (or by serialization key) in a `Map`
  (`AtomRegistry.ts:411`). Every `get(atom)` inside a read goes through `registry.ensureNode` (a Map
  lookup) and `readTracked` (`:837-864`).
- Constructors (`Atom.ts:438-464`): `Atom.make(value)` → `Writable<A>` (state atom, `:537`);
  `make(get => A)` → derived `Atom<A>`; `make(Effect | get => Effect)` → `Atom<AsyncResult<A,E>>`;
  `make(Stream | get => Stream)` → `Atom<AsyncResult<A, E | NoSuchElementError>>`. Low level:
  `readable(read, refresh?)` and `writable(read, write, refresh?)` (`:390`, `:409`).
- **Effect-backed atoms** (`makeEffect`, `:559-606`): each build creates a fresh `Scope` (closed on
  rebuild or dispose) and runs the effect with `Effect.runForkWith(services + Scope + AtomRegistry +
  registry.scheduler)`, then **`fiber.currentDispatcher.flush()` + `pollUnsafe()`** (`runCallbackSync`,
  `:618-644`). A **synchronous effect yields `Success` in the same tick**; an async one yields
  `AsyncResult.waiting(previous)` and later `setSelf(fromExitWithPrevious(...))`. A rebuild interrupts
  the previous fiber: switch-latest cancellation for free.
- `AsyncResult<A,E> = Initial | Success{value,timestamp} | Failure{cause, previousSuccess}`, each with a
  `waiting` flag (`AsyncResult.ts:58`, `:168`, `:249`, `:290`). Helpers: `match`, `builder`,
  `waitingFrom`.
- **Laziness and lifetime:** `lazy: true` by default; a node rebuilds only when pulled or observed
  (`isObserved = !lazy || listeners > 0 || observedChildren > 0`, `AtomRegistry.ts:750`). `keepAlive`
  (`Atom.ts:1569`), `autoDispose` (`:1586`), `setIdleTTL(duration)` (`:229`). Unobserved nodes are removed
  by a task on the registry's async dispatcher (`AtomRegistry.ts:563-578`), or by `setTimeout` buckets
  with a TTL (`:590-653`).
- **Families:** `Atom.family(arg => atom)` (`Atom.ts:1439`) is a `MutableHashMap` (structural `Equal`
  keys) of `WeakRef`s with a `FinalizationRegistry`. That is GC-based memoization, not scope-based.
- **Refresh:** `registry.refresh(atom)` → `atom.refresh?.(…)` or `invalidateAtom` (`:469`); combinators
  `withRefresh`, `refreshOnWindowFocus`, `swr`, `debounce`; key invalidation via `Atom.withReactivity(keys)`,
  `Reactivity.mutation(keys, eff)`, `Reactivity.invalidate(keys)` (`Reactivity.ts:115-146`).
- **Functions / actions:**
  - `Atom.fn((arg, get) => Effect | Stream, { initialValue?, concurrent? }) : AtomResultFn<Arg, A, E>`
    (`Atom.ts:1218`). It is a writable atom: writing `arg` runs the effect. `Atom.Reset` and
    `Atom.Interrupt` (`:1177`, `:1200`) are special writes.
  - `fnSync`, `pull` (paged streams), `optimistic` / `optimisticFn` (`:2058`, `:2162`).
- **Runtime / DI:** `Atom.runtime(layer)` → `AtomRuntime` with `.atom`, `.fn`, `.pull`,
  `.subscriptionRef` (`:657`, `:878`). It builds Layers via a shared `MemoMap`.
- **Router-adjacent:** `Atom.searchParam(name, { schema? })` (`:2396`) is a writable atom synced to
  `location.search`, with writes debounced **500 ms** into `history` (`:2450`). Also `kvs`,
  `windowFocusSignal`, and `serializable` / `Hydration` for SSR.
- **Bridges to Effect:** `Atom.get/set/update/modify/refresh/mount` as Effects requiring `AtomRegistry`
  (`:2536-2636`), and `toStream` (`:2511`). `SubscriptionRef` is a different thing: a `Ref` + `PubSub`
  (replay 1) + `Semaphore`, observed only as a `Stream` (`SubscriptionRef.ts:39`, `:116`, `:166`). It is
  async, fiber-based and heavy, so do **not** use it for bindings.

### 3.2 Subscription, propagation, batching, equality

- `registry.subscribe(atom, f, { immediate? }) => unsubscribe` (`AtomRegistry.ts:479-502`).
  `mount(atom)` is subscribe with a noop (`:504`). `registry.get/set/update/modify/refresh/reset/dispose`.
- **Propagation is eager push with immediate rebuild of observed nodes.** `node.invalidate()` marks the
  node stale, then `propagate()`. If the node is observed, it **immediately calls `value()`** (rebuild).
  Otherwise it invalidates its children (`:943-970`). `setValue` skips when `atom.equals(old, new)`
  (`Object.is` by default, overridable with `Atom.withEquality`, `Atom.ts:1641`) and otherwise notifies
  listeners synchronously (`:904-941`).
- **Unbatched writes glitch on diamonds.** Take `a → b, c → d` with `d` subscribed:
  1. `a` invalidates `b` first.
  2. `b` is observed, so it rebuilds and pushes into `d`.
  3. `d` rebuilds and reads `c` **while `c` still holds the old value**.
  4. Then `c` is invalidated and `d` rebuilds again.

  Measured over 1,000 writes: **2,000 `d` computations, 1,000 of them inconsistent**. `registry.set` does
  not batch.
- **`Atom.batch(f)`** (`Atom.ts:2230` → `AtomRegistry.ts:1329-1367`) is a **global** two-phase batch. It
  collects stale nodes and listener notifications, rebuilds the stale ones, then commits notifications,
  looping until stable. With `batch`, the diamond gives 1,000 computations and 0 glitches. **Any binding
  layer built on atoms must wrap every write (event handlers, async resolutions) in `Atom.batch`.**
  Neither `packages/atom/react` nor `effect/ui` calls `Atom.batch` (grep: no matches). React hides the
  glitch because it reads atoms at render time, after propagation. A sigil DOM effect would not.
- **Per-build lifetime:** a read function gets `AtomContext` (`Atom.ts:174-206`), which provides
  `get`, `once`, `addFinalizer`, `self`, `setSelf`, `refreshSelf`, `mount`, `subscribe`, `stream`, and
  `result` (an Effect that waits for an `AsyncResult` atom). Finalizers run before each rebuild and on
  removal. That works like `onCleanup`.

### 3.3 Benchmark

Workload, in the shape of a page with 10k fine-grained DOM bindings:

- 10,000 sources, 10,000 derived values (`x*2`), and 10,000 subscribers/effects that each write to a
  fake text node.
- Then 1,000 individual writes, then 1,000 writes in one batch, then teardown.
- Plus the diamond test, and heap per (source + derived + subscriber).
- Median of 15 rounds, three runs, in ms, on Node 24.11 (`bench.ts`, `runtime.ts --expose-gc`).

| impl | build 10k | 1k single sets | 1k sets batched | teardown | effect runs | diamond, 1000 unbatched writes | heap / binding |
|---|---|---|---|---|---|---|---|
| **effect `Atom` + `AtomRegistry`** (4.2.1) | 12.8–25 | 1.15–1.4 | 1.25–1.6 | 16–31 | 1000 / 1000 ✓ | **2000 computes, 1000 glitches** (batched: 1000 / 0) | **~2.8 KB** |
| **mini-signal** (86 LoC, below) | 3.4–4.8 | 0.34–0.56 | 0.27–0.81 | 1.0–1.4 | 1000 / 1000 ✓ | 1000 computes, 0 glitches | ~1.4 KB |
| alien-signals 3.2.1 (reference) | 2.0–4.3 | 0.15–0.41 | 0.15–0.29 | 0.4–0.6 | 1000 / 1000 ✓ | 1000 computes, 0 glitches | ~0.7 KB |

Other per-op costs (`runtime.ts`): `registry.set(atom)` with 1 subscriber takes **~31–37 ns**.
`registry.set(Atom.fn, arg)`, which runs a sync Effect, takes **~2.1–2.5 µs**.

**Reading:** Atom is fine as *state* (single writes take tens of ns). As a *binding graph* it is 3–6×
slower to build, 3–8× slower to update, 15–40× slower to tear down, 2–4× heavier in memory, and
glitch-prone without explicit batching. Each node is a `NodeImpl` with 3 `Set`s, a `WriteContext`, a
lifetime object per build, and a registry Map entry. Teardown schedules a removal task per node. The
design aims at a few hundred to a few thousand *state* atoms, not one node per text node or attribute.

The reference minimal core (Reactively-style 3-colour push-pull) is glitch-free, has lazy computeds, and
queues effects. It is missing owner/cleanup trees and untrack, which add about 40 more lines:

```ts
const CLEAN = 0, CHECK = 1, DIRTY = 2
let tracking: Array<Node<any>> | undefined, batchDepth = 0, pending: Array<Node<any>> = []
export class Node<T> {
  observers: Array<Node<any>> = []; sources: Array<Node<any>> = []; state: number
  constructor(public value: T, public fn?: (prev: T) => T, public isEffect = false,
              public equals: (a: T, b: T) => boolean = Object.is) { this.state = fn ? DIRTY : CLEAN }
  get(): T { if (tracking && !tracking.includes(this)) tracking.push(this); if (this.fn) this.update(); return this.value }
  set(v: T): void { if (this.equals(this.value, v)) return; this.value = v; for (const o of this.observers) o.mark(DIRTY); if (batchDepth === 0) flush() }
  mark(state: number): void {  // push: DIRTY to direct observers, CHECK further down; queue effects
    if (this.state >= state) return
    if (this.state === CLEAN && this.isEffect) pending.push(this)
    this.state = state; for (const o of this.observers) o.mark(CHECK)
  }
  update(): void {             // pull: recompute only if some source really changed
    if (this.state === CHECK) for (const s of this.sources) { if (s.fn) s.update(); if ((this.state as number) === DIRTY) break }
    if (this.state === DIRTY) this.run()
    this.state = CLEAN
  }
  run(): void {                // track reads, relink edges, propagate DIRTY only on a real change
    const prev = tracking, srcs: Array<Node<any>> = (tracking = []); let next: T
    try { next = this.fn!(this.value) } finally {
      tracking = prev
      for (const s of this.sources) if (!srcs.includes(s)) s.observers.splice(s.observers.indexOf(this), 1)
      for (const s of srcs) if (!this.sources.includes(s)) s.observers.push(this)
      this.sources = srcs
    }
    if (!this.equals(this.value, next)) { this.value = next; for (const o of this.observers) o.state = DIRTY }
  }
  dispose(): void { for (const s of this.sources) s.observers.splice(s.observers.indexOf(this), 1); this.sources = [] }
}
const flush = () => { while (pending.length) { const es = pending; pending = []; for (const e of es) e.update() } }
export const signal = <T>(v: T) => new Node(v)
export const computed = <T>(fn: () => T) => new Node<T>(undefined as T, fn)
export const effect = (fn: () => void) => { const e = new Node<void>(undefined, fn, true, () => false); e.update(); return () => e.dispose() }
export const batch = (f: () => void) => { batchDepth++; try { f() } finally { if (--batchDepth === 0) flush() } }
```

**Suitability verdict:** Atom is **not** the fine-grained DOM core. Use a dedicated signal graph: either
the kernel above, hardened with owners, untrack and error handling, or a dependency on
`alien-signals` (1.7 KB gzip, the fastest one measured). **Do** use Atom, or the same patterns, for
app-level state that benefits from what Atom does well:

- async resources as `AsyncResult`, rebuilt from dependencies, with switch-latest interruption
- `Atom.fn` actions, `Reactivity` key invalidation, families, idle TTL
- SSR hydration via `serializable`, and DI via `Atom.runtime(layer)`

Bridge in one direction: a sigil signal can *read* an atom with
`registry.subscribe(atom, v => sig.set(v), { immediate: true })`, registered in the owner's cleanup and
called inside `Atom.batch` + sigil `batch`. That gives one registry subscription per atom *used*, not
per binding.

## 4. Effect runtime and scheduling

### 4.1 How fibers run and yield

- `Effect.runFork` → `runFiber` (`internal/effect.ts:5836-5857`) calls **`fiber.evaluate(effect)`
  synchronously**. The fiber runs in the caller's stack until it finishes or hits an async boundary.
  Verified: `runFork(gen{ log("sync part"); sleep(1); … })` prints `sync part` before `runFork` returns.
  So a DOM event handler can run an Effect that does sync work, including
  `preventDefault`/`stopPropagation`, **within the event dispatch**.
- **Cooperative yield:** in `runLoop` (`internal/effect.ts:705-742`), each op increments
  `currentOpCount`. When `scheduler.shouldYield(fiber)` (`Scheduler.ts:238`: `currentOpCount >=
  maxOpsBeforeYield`) is true, the fiber `yieldNow`s through the scheduler's dispatcher.
  - Default `MaxOpsBeforeYield = 2048` (`Scheduler.ts:339`, `internal/fiberCachedKeys.ts:42`).
    `PreventSchedulerYield` disables yielding (`:365`).
  - Measured (`yield.ts`): 200k `yield* Effect.sync` gave **97 yields** (one per 2048 ops) in 51 ms.
    `Effect.forEach` over 200k gave 97 yields. 200k `yield* Effect.void` gave **0** yields, because
    `Exit` values are short-circuited inline in the generator and don't count.
- **`MixedScheduler(executionMode = "async", setImmediateFn?)`** (`Scheduler.ts:216`) has a dispatcher
  with priority buckets in FIFO order (`:257-316`).
  - Async mode in a browser: `scheduler.postTask` if present, otherwise `MessageChannel`, otherwise
    `setTimeout`. That avoids the 4 ms clamp (`:118-185`).
  - Node uses `setImmediate`.
  - `"sync"` mode uses **microtasks** (`Promise.resolve().then`, `:106-114`), so a yielded fiber
    continues before the next macrotask or render.
  - `flush()` drains synchronously (`:309`). `Effect.runSync` uses a fresh sync scheduler plus `flush()`
    (`internal/effect.ts:5974-5982`), which is how atoms get synchronous results.
- `AtomRegistry` owns two schedulers, `scheduler` (sync) and `schedulerAsync`, which are configurable
  with `AtomRegistry.make({ scheduleTask })` (`AtomRegistry.ts:147`, `:383-392`). Effect atoms run on the
  **sync** one (`Atom.ts:581`).

### 4.2 Costs per event (`runtime.ts`, Node 24, ns/op)

| op | ns |
|---|---|
| plain function call | 11–15 |
| `Effect.runFork(Effect.sync(f))` | 114–141 |
| `Effect.runSync(Effect.sync(f))` | 439–470 |
| `runFork(Effect.fnUntraced(gen: 2 Ref ops))` | ~556 |
| `runFork(Effect.fn("name")(same))`, which adds a span and a stack capture | **~4,200–4,700** |
| `runFork(gen with 5 Effect.sync)` | ~2,640 |

A click or submit costs 0.1–5 µs, which is negligible. Ten thousand of them per frame, one per binding
update, would cost 1–47 ms, which is not acceptable. **Rule: Effects run at the edges (events, loaders,
actions, resources). Never per binding re-evaluation.** Prefer `Effect.fnUntraced` for hot event
handlers, or give the runtime a no-op tracer, and keep `Effect.fn` spans for actions worth tracing.

### 4.3 Interruption and Scope per component

- `Scope.makeUnsafe()` + `Scope.provide(effect, scope)` + `Scope.close(scope, Exit.void)` works for
  component lifetimes. Verified: closing the scope **interrupts `forkScoped` fibers (pending loaders),
  then runs `addFinalizer`s** in reverse order.
- `Effect.runFork` returns a `Fiber`: `fiber.interruptUnsafe()` cancels, `fiber.addObserver(exit => …)`
  observes. `FiberHandle`/`FiberMap`/`FiberSet` give "latest wins" per key (route loaders, typeahead).
- Proposed model: a sigil **owner** (sync cleanup list) plus a lazily created Effect **Scope**, only if
  the component forks Effects. The owner's cleanup runs `Scope.close` via `runFork`; pure markup pays nothing.

### 4.4 Should be Effect / should be plain signals

| Concern | Effect | Plain sync signal code |
|---|---|---|
| Text/attribute/class/list bindings, `computed`, `effect` per DOM node | | ✓ (one function call per update; no fibers) |
| Event handler → state write | thin: `onClick={() => count.set(c+1)}` | ✓ |
| Event handler → async action (submit, mutate, invalidate) | ✓ `runFork` inside handler; interruption, retries, typed errors | |
| Route `beforeLoad` / guards / redirects, `loader`s, prefetch, cancellation on navigation | ✓ (`FiberMap` keyed by route; `Schema` decode for params/search) | |
| Async resource state shown in UI | ✓ produced as `AsyncResult` (Atom-style) | ✓ consumed via a signal holding the `AsyncResult` |
| DI / services (HttpClient, auth, API client) | ✓ `Layer` + `ManagedRuntime` per app | |
| Component cleanup | Scope for forked fibers | owner cleanup list (sync) |
| Streams / websockets / timers | ✓ `Stream` → `sig.set` in `runForEach` | |

**On the claim "Effect is close to a signal system":** It is only partly true.

What Effect has:

- Lazy *descriptions* (Effect values), with `Stream`/`SubscriptionRef` for push.
- In `reactivity/`, a *real* dependency-tracking graph (`AtomRegistry`).

Why that is not a fine-grained renderer core:

- **The core Effect runtime is not a signal system.** Effects do not track reads. Re-running an Effect
  is a fiber run (100 ns–5 µs). Its push primitives (`SubscriptionRef`, `PubSub`, `Stream`) are async
  and queue-based.
- **`AtomRegistry` is a signal graph, but tuned for state and resources, not DOM bindings.** It is
  correct only under `Atom.batch`, and 3–6× slower and 2–4× heavier than a minimal graph (§3.3).

**The honest version:** Effect is an excellent *effect system* to sit **behind** a signal graph. It is
not the signal graph.

## 5. Recommendation for sigil

**Reactive core (`@sigil/reactive`):** write or adopt a push-pull 3-colour graph:

- `signal`, `computed`, `effect`, `batch`, `untrack`, `onCleanup`, `createRoot(owner)`
- either the 86-line kernel above plus owners, about 150 LoC in total, or `alien-signals` behind a sigil
  API
- writes always flush synchronously after the outermost `batch`
- the DOM renderer compiles templates to `effect(() => node.data = …)` with no VDOM, one graph node per
  dynamic slot

**Effect bridge (`@sigil/effect`):**

- `resource(get => Effect)` returns `Signal<AsyncResult<A,E>>`. Copy `makeEffect` semantics: run with
  `runForkWith(context)`, `flush()`, `pollUnsafe()` for a synchronous fast path, interrupt the previous
  fiber on rebuild, and keep `previousSuccess` while waiting. Either reuse `effect/reactivity/AsyncResult`
  directly (it is a standalone data module) or depend on `Atom` only for app-level stores.
- `action(fn: (arg) => Effect)` returns `{ run(arg), state: Signal<AsyncResult> }`, with
  `concurrent: false` meaning switch-latest (as in `Atom.fn`).
- `fromStream(stream)` and `fromAtom(atom)` adapt to signals, and every write is wrapped in sigil
  `batch` (plus `Atom.batch` when an atom registry is involved).
- An app-level `ManagedRuntime` from a `Layer` provides services. A component gets a lazily created
  `Scope` tied to its owner.
- Event handlers are plain functions. `runFork` is used only when the handler returns an Effect, and
  untraced by default.

**Router (`@sigil/router`):**

- **Route definition:** `route(path, { params: Struct.Fields, search: Struct.Fields, beforeLoad?,
  loader?, component, children? })`. Params and search use the `HttpApiEndpoint` / `effect/ui` `Route`
  convention: Schema fields wrapped with `Schema.toCodecStringTree`, decoded types in the API, and the
  path-param check at type level (copy `PathParamNames`/`ValidatePathParams`, `HttpApiEndpoint.ts:1199`).
- **Matching:** use **`effect/http/FindMyWay`** with `{ caseSensitive: true }`. Register each leaf's
  full path, and use its **ancestor chain** as the handler, which gives nested layouts.
  - It covers static > regex > param > wildcard ranking, optional last param and query parsing for
    4.5 KB and ~1 µs per match.
  - It does not support "decode failure falls through to the next route", the one `effect/ui` `Route`
    feature it lacks. If sigil wants that, sort candidates and try decoding, as `effect/ui` does.
- **Navigation pipeline:** each navigation is one Effect, run in a `FiberHandle` so a new navigation
  interrupts the previous one:
  1. Decode params and search with Schema; a failure goes to `errorComponent`.
  2. Run `beforeLoad` from parent to child. These are Effects that can `fail(Redirect)` and can
     `provide` typed context to children, as in the `HttpRouter.middleware<{ provides }>` idea.
  3. Run `loader`s **in parallel** for the chain, with `Effect.all({ concurrency: "unbounded" })`.
  4. Write the matched chain and loader results into signals in one `batch`.
  - Keep loader data per route-match key, so a changed child doesn't re-run unchanged parent loaders.
- **Links:** use a typed `link(routeRef, { params, search })` that prints via Schema `encode`, as in
  `HttpApiClient.urlBuilder` (`HttpApiClient.ts:1018`). Search state is a signal derived from the
  current location, not `Atom.searchParam` (whose 500 ms debounced `history` writes don't fit a router).
- **Don't** run navigation through `HttpRouter`/`HttpServerRequest`/`HttpServerResponse`: it costs
  169 KB, a Response-typed return, flat dispatch and 30–70 µs per navigation (§1.4). Sharing *code* with
  a server HttpApi works through Schemas, not routers.

**Risks / open questions**

- All of `effect/http`, `effect/http-api` and `effect/reactivity` are `@stability unstable`, and
  `effect/ui` is `experimental`. Pin `effect` exactly, and isolate the imports in one bridge package.
- Schema dominates bundle size (~104 KB gzip). If sigil's router decodes params with Schema, that cost is
  paid once and shared with the rest of the Effect app.
- `effect/ui` is the "official" Effect frontend, built on Elm-style VDOM. sigil should state its
  difference clearly (fine-grained signals, no VDOM), and stay interoperable by reusing `AsyncResult`,
  the Schema-based `Route` shape, and Layers.
