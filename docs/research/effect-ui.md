# Effect UI: research notes for sigil

Sources, read on 2026-12-10:

- `github.com/Effect-TS/ui` at `9a74c82` (2026-12-01), cloned to `/tmp/claude-1000/eui/repo`. Paths below are relative to `packages/ui/src/` unless stated otherwise.
- Launch article: <https://ui.effect.website/article.md> (2026-11-26).
- Effect v4 reference at `0b60d24` (2026-12-04), `~/.references/effect-v4/packages/effect/src/ui/`.

**About the v4 copy.** `effect/src/ui/` holds the same library merged into the `effect` package, with `@effect/ui-kit` added as `ui/kit/`. Its files don't match the standalone repo: `Component.ts` has 6226 lines in v4 and 5425 in the repo, and `internal/kernel.ts` has 2246 and 1964. The v4 copy is newer. Recent v4 commits add `onPropsChange` to `make` (#11499) and a faster first update for unchanged list rows (#11502), and the repo has neither. The design is the same in both. The line numbers below refer to the standalone repo. Expect the APIs to move: everything is marked `@stability experimental`.

Size: about 81k lines in `packages/ui/src`. `Query.ts` alone has 7.2k lines and `Component.ts` 5.4k. It has no third-party runtime dependencies. The project grew out of Foldkit (the article calls it "an upgrade, not a rewrite").

---

## 1. Architecture

### 1.1 A component is a small TEA program

`Component.ts:1-60`. A component is a value with two parts:

- `define({ name, props, model, message, events, queries, reads, shares, elements })`: Schemas only.
- `.make({ init, update, view, subscriptions, head })`.

```ts
export const Counter = Html.component({ name: "Counter", model: CounterModel, message: CounterMessage }).make({
  init: () => ({ count: 0 }),
  update: {                                  // handler record, or (_$, msg) => Message.match(...)
    ClickedAdd: ($, { amount }) => $.evolve({ count: (c) => c + amount }),
    ClickedReset: ($) => $.run(DelayReset.make()),       // Command as data
  },
  subscriptions: ({ model }) => [model.auto && Subscription.make("tick", Stream.tick("1 second").pipe(...))],
  view: (h, model) => h.div(h.output(String(model.count)), h.button.on("click", Msg.ClickedAdd({ amount: 1 })).children("+")),
})
```

- `$` is a step builder:
  - `$.evolve` / `$.set` change the Model.
  - `$.run(cmd)` issues a Command.
  - `$.emit(event)` sends an event up to the parent.
  - `$.send(Provider, msg)` sends a message to an ancestor Provider.
  - `$.viewTransition([...types])`.
  - `$.props` and `$.reads` read inputs.

  `update` returns the next Model or `Next { model, commands, events }` (`Component.ts:280`).
- Everything is a Schema: props, model, message, events, command args/results. This is what enables:
  - SSR state serialization;
  - DevTools payload display;
  - `Story.check`, which generates Message sequences from the Schemas;
  - hydration decoding.
- Children are declared by calling them in the view: `Counter(h, { key, props, onEmit, onFailure, fallback, slots })` (`Component.ts:1481-1529`). The runtime holds the child's Model until the view stops placing it. Communication goes down through props and up through `events` + `onEmit`.
- `head: ({ model }) => [Head.title(...), HtmlHead.meta(...)]` is per component. The mount folds every head in the tree into the document head; a root's `Head.titleTemplate` wraps the page titles (`ai-docs/src/10_ui/fixtures/App.ts:55`).
- Several hosts (`Renderer.ts:1-20`, `internal/kernel.ts:24` `Host<N>`):
  - `BrowserHost` (DOM);
  - the server host (HTML string);
  - `TestHost` (in-memory tree);
  - OpenTUI (terminal);
  - `ui-native` (React Native Fabric, without React).

  The `Host` is a small imperative interface: `createElement`, `setAttr`, `setProp`, `insert`, `remove`, `setEvents` and `commit`.
- Other pieces:
  - **Headless "features" and parts**: the kit with 55 modules.
  - **Slots**: an opaque `Outlet`, so the slot owner can't read the content (`View.ts:66`).
  - **`h.keepAlive`**.
  - **`Component.lazy`**: code splitting with a `fallback`.
  - **Mounts**: work tied to an element, like canvas drawing or measuring (`Mount.ts:1-40`).

### 1.2 Rendering: a virtual DOM bounded by components

The header comment says it plainly (`Renderer.ts:1-20`):

> Rendering is a virtual DOM bounded by components. A message re-runs only the view of the instance that received it, and the diff against its last view stops at a child [...]. A child re-renders only when its props change, compared shallowly. Dirty instances render in one flush, parents before children.

- **View nodes are plain values** (`View.ts:47-60`): `Element | Text | Child | Outlet`, built by a chainable builder (`h.div.class(..).on(..).children(..)`). Arrays flatten, `false/null/undefined` render nothing, and adjacent text merges.
- **Diff** (`internal/kernel.ts:1465` `patch`):
  - The same node reference means skip.
  - A node that doesn't pair (different tag or key) is replaced.
  - Text calls `setText`.
  - An Element goes through `patchElement` → `patchAttrs` / `patchProps` / events → `patchList` (children).
  - A Child goes through `patchChild`. It applies the new props with `propsEqual`, which is shallow per key and falls back to `Equal.equals` (`internal/equal.ts:15`). The child is marked dirty only if its props changed.
- **List diff** (`kernel.ts:1741-1856`) is the classic Vue 3 / ivi algorithm:
  1. Sync the common prefix and suffix.
  2. Build a key→index map for the middle.
  3. Compute a `sources` Int32Array.
  4. Use `increasing()`, a longest increasing subsequence, to move only the nodes that aren't in the LIS.

  It has a fast path that clears everything (`host.clear`). Unkeyed nodes pair by position and tag. The docs warn: *"Key an element when a conditional sibling before it has the same tag; otherwise it can take that sibling's node"* (`View.ts:17`).
- **Memoization inside a view**: `h.lazy(fn, ...args)` (`View.ts:2236-2273`) compares args with `===` and reuses the last node, skipping its patch entirely, except for controlled props like `value`. This is the only way to avoid re-diffing a big list in the same component; the js-framework-benchmark app uses it.
- **Granularity**: one dirty instance re-runs its **whole `view`** and diffs its whole subtree, down to the child boundaries. There is no finer unit. A Provider value change re-renders every reader (`reads`) whose selected shared value changed (`sharedEqual = propsEqual`).
- **Controlled inputs**: the host re-applies `value` and similar props on every patch, even when the node is the same reference (`kernel.ts:1468` `restore`).

### 1.3 Scheduling and batching

- `markDirty` pushes the instance onto `tree.dirty` and calls `wake` (`kernel.ts:800-812`). `wake` schedules one flush with `tree.schedule`, which defaults to **`queueMicrotask`** (`kernel.ts:1923`). Many messages in one task end in one flush.
- In `flushNow` (`kernel.ts:876-913`), the batch is sorted **by depth**, parents first. A parent's render can update a child's props in the same flush, and a child that was already dirty renders once. The loop continues until nothing is dirty. Then it runs `host.commit()` and the `committed` callbacks; DOM-dependent Commands like `HtmlCommand.focus` wait for those.
- `renderAbove` (`kernel.ts:817`): before a message or a query result is applied to an instance, its dirty ancestors render first, so `update` reads current props. This is a correctness detail of TEA with props.
- `tree.transitions?.hold()` can pause flushes while a View Transition captures the DOM.
- `HtmlScheduler` (`html/HtmlScheduler.ts`) is an Effect `Scheduler` that yields to the browser after a 5 ms budget, so fiber work doesn't block input.
- Commands start synchronously after `update` is applied, still inside the DOM event listener, so user activation is preserved for clipboard and fullscreen (`Command.ts:40-50`). A chain of synchronous Commands yields after 100 runs.

### 1.4 Commands, Subscriptions, fibers

- `Command.make(name, { args }, body)`: the body can't fail and returns a message.
- `Command.Service<Self>()(key, { args, success, error, invalidates, optimistic, writes })`: the implementation is attached with `toLayer`, and tests fake it with `X.toLayer(fn)`. The component's `R` names the **Command service**, not its dependencies (`Command.ts:1-35`).
- Runs are forked into the **instance's Scope**. Unmounting interrupts them, and an interrupted run dispatches nothing.
- `mode` (`Command.ts:188-214`) groups runs by instance, Command name and `group` key:
  - `concurrent` (the default);
  - `switch`: interrupts the earlier runs, then waits for their cleanup;
  - `queue`.

  There is deliberately **no `exhaust` mode**: keep a `Submitting` state in the Model instead.
- `Command.interrupt(Cmd, group?)` cancels explicitly.
- `h.isRunning(Cmd)` is derived by the runtime, so the Model needs no `loading` flag.
- Invalidation can wait for the refetches: the run delivers success only after the invalidated watched entries settle, bounded by `budget` (`Command.ts:1810-1833`). This removes "flash of stale data after a mutation".
- Subscriptions (`Subscription.ts:1-35`) are keyed Streams. `subscriptions({model, props})` runs again after every update and props change and is **diffed by key**: a key that disappears has its scope closed, and a new key starts in a child scope. Rule: "if you can say 'while…', it's a Subscription".
- `Router.subscription`, `Router.blocked` and `Router.prefetch` are all Subscriptions. This one mechanism carries a lot of features.

### 1.5 Failure boundaries and Layers per component

- Each instance is a boundary. A throw in `init`, `update` or `view`, a defect in a Command, or a failed Layer build fails **that instance** (`kernel.ts:955` `fail(inst, "view", ...)`). The parent shows the child's `fallback(failure)` "until its key changes" (`Component.ts:1516-1522`), and the parent can hear about it through `onFailure`. Without a fallback the child renders blank. The root crashing is a separate state, `root.crashed()`.
- `Component.provide(C, layer, { onFailure?, server? })` (`Component.ts:4840-5240`) builds the Layer **per instance in its Scope**; descendants inherit it.
  - When every provided Layer is a plain value, `sharedLayer` shares one build.
  - Keyed provide rebuilds when a key changes (`Equal.equals`).
  - While the Layer builds, children below show their fallback with `Initial`, and Commands wait.
  - `server: false` keeps the Layer off SSR; the client builds it.
  - The types force `onFailure` when the Layer can fail. The error message literally reads `"This Layer can fail. Pass { onFailure } to handle"`.
- A missing service is a **compile error at `mount`**, because the requirements flow up through `View.Child<Msg, R>`.

---

## 2. Routing

### 2.1 Route definitions (`Route.ts:1-75`)

```ts
const AppRoute = Route.union(
  {
    Home: Route.make("/"),
    Person: Route.make("/people/:id", { params: { id: Schema.Number }, search: { tab: Schema.optional(Schema.String) } }),
    NotFound: Route.make("/*"),
  },
  Route.redirect("/old/:id", (p) => ({ _tag: "Person", params: { id: Number(p.id) }, search: {} })),
)
AppRoute.parse("/people/1?tab=posts")  // Option<route value>
AppRoute.Person.href({ params: { id: 2 } }) // "/people/2"
AppRoute.printPath(route) / print(route) / match(route, {...}) / subset(["Search"])
```

- A **flat** `Schema.TaggedUnion`. A route value (`{_tag, params, search}`) can be root props, Model state or page props.
- **Ranking**: literal beats param, param beats rest; ties go to declaration order. A path param that fails to decode **falls through** to the next route, so `/people/:id` (Number) and `/people/:slug` can coexist. A required search field that fails to decode gives a 404, the catch-all route.
- **Search**: optional or defaulted fields that fail to decode are dropped and listed in `invalid`; the Router then replaces the URL. A lone value decodes into an array. `print` leaves out default values. `+` and `%20` both parse as a space.
- **Base path**: `"#"` gives hash routing.
- Redirects take part in the ranking, and `parse` resolves them, so the server and the client agree.

### 2.2 Router service and navigation (`Router.ts:1-140`)

- `Router` is a host service with `Location { route, url, hash, action: load|push|replace|pop, seq, index }`. It is shaped like a `SubscriptionRef`: `changes` starts with the current value.
- **The root holds the route in its Model.**
  1. The initial route comes from props: `Router.props(AppRoute)` is an Effect that reads it from the Router.
  2. Changes arrive as messages through `Router.subscription(AppRoute, model.route, toMsg)`, so every navigation shows up in the message log.
- `Router.navigable(AppRoute).Person.push({ params })` and `.replace(...)` are Commands, usually piped through `Command.asNoop` because the new route comes back through the subscription. Other navigation Commands: `PatchSearch`, `Back`, `Forward`, `Load`, `Retry`.
- **Picking pages** is manual in the root view: `AppRoute.match(route, { Note: (r) => NotePage(h, { key: AppRoute.printPath(r), props: { id: r.params.id } }) })`.
  - The key by `printPath` is what decides whether a page remounts on a path change or updates in place on a search change (`fixtures/App.ts:66-93`).
  - **There are no nested routes, no layout routes and no outlet.** A layout is just the root view wrapping the `match`. The nested example in `examples/routing` is a flat route with a long literal path.
- `Router.patchSearch`: URL-as-state with no copy in any Model. A same-page replace updates the route at once and the address bar at most every 200 ms (`ai-docs/src/10_ui/35_url-state.ts`).
- `Router.blocked(key, f?)` (`Router.ts:700-790`) is a Subscription, so the Model decides when the block holds.
  - While held, `Push`, `Replace` and `Load` return `"blocked"` and links aren't followed.
  - Browser back/forward is *reverted*, not blocked.
  - `f(attempt)` sends the attempt to the app, which can confirm by releasing the block and running `Router.Retry` in **one update**.
  - Within-page search writes are not blocked.
  - `beforeunload` is wired up, with honest docs about its limits.
- `Router.prefetch(AppRoute, { Person: ({ params }) => [Router.page(Person, { id })] })` (`Router.ts:1245-1330`) is a Subscription, exhaustive over the routes.
  - On `intent(href)` (hover, focus, touch, at most once per route every 30 s per declarer), and before a push or link click, the runtime **runs the target page's `init` with its props (Commands discarded), prefetches the queries it would watch, and walks its initial view into its child components**.
  - It never waits. Back, forward, reload and the first mount don't prefetch.
  - Dev diagnostics: `PrefetchPageNotMounted`, `PrefetchEntryNotWatched`, `PrefetchQueryNotProvided`.
  - How it interacts with `staleTime` is documented (0 means render prefetched data, then refetch).
  - This is the closest thing to loaders, but it only warms the cache; **nothing blocks render on data**.
- Router Layers:
  - `Router.memory({ routes, url })` (`Router.ts:2669`): tests and `TestHost`.
  - `Router.static`: SSR.
  - `BrowserRouter.layer` / `layerHash`.
  - `NativeRouter.layer`.
  - `RouterStack` (`RouterStack.ts`): stack navigation for native and terminal.

### 2.3 BrowserRouter (`html/BrowserRouter.ts:1-110`)

- **Link interception**:
  - Plain `<a href>` with a printed route.
  - Intercepted only if the routes parse the href and the click has no modifier key, `target` or `download`.
  - GET forms to parseable URLs are intercepted as well.
  - A link to the current route sends a message without scrolling or announcing.
  - Works inside open and closed shadow roots.
- **After a navigation settles**, meaning the first flush after the root received it in which no Layer build begun since is still pending:
  - **Scroll**: a push goes to the top or to `#hash`; back and forward restore the saved position.
  - **Announcement**: a polite live region reads the new page.
  - **Focus**: goes to `[autofocus]`, else to the `#hash` element, else is reset to the top of the document when it is still on the followed link (a persistent nav). Otherwise it stays where the page moved it while rendering.
  - A "quiet" navigation (`patchSearch`) announces nothing and keeps focus.
- **View transitions**:
  - `$.viewTransition(types)` in any `update`; `BrowserHost` runs `document.startViewTransition` and the flush is held during capture.
  - Root slides use the navigation direction (`ai-docs/src/10_ui/32_view-transitions.ts`).
  - A `popstate` with `hasUAVisualTransition` suppresses a duplicate transition.

### 2.4 SSR and hydration

`HtmlServerHttp.layerHttp(App, { routes, budget, document, status? })` serves `GET *` (`html/HtmlServerHttp.ts:30-100`, `ai-docs/src/10_ui/40_server-rendering.ts`). It lives in a separate entry point, so browser bundles don't pull in `effect/http`.

- **Status and redirects**:
  - An unresolved URL is a 404, and so is the catch-all route.
  - A redirected or normalized URL is a 301.
  - A URL with dropped invalid search params is a 302.
- **What the server runs**:
  - `init`, `update` and `view`, and the provided Layers.
  - Queries, fetched once per key in a per-request cache.
  - **No Commands and no Subscriptions.** Data the server renders must come from a Query.
- **`budget`** (500 ms by default) is *one deadline* for Layers and fetches. Anything that misses it renders its loading state, and the client fetches it.
- The result has `html`, `head`, `htmlAttributes`, `bodyAttributes`, `state` (every instance's Model, its query results and every settled query) and `failures`. `HtmlServer.serializeState` makes the state safe inside a script tag. Entries whose Schema holds a `Schema.Redacted` are not dehydrated (`Query.ts:16-19`).
- **Gotcha**: services given to `layerHttp` are shared across requests. Per-request services such as the current user need a custom handler with `renderToHtml`.
- **Hydration** (`HtmlHydrate.hydrateEffect`, `ai-docs/src/10_ui/45_hydration.ts`):
  - Each instance adopts the server's Model, query results and DOM nodes, and shipped queries aren't refetched.
  - `root.adopted` completes once every instance is live; until then a waiting instance is inert.
  - **Lazy components** hydrate after their chunk loads.
  - Clicks made before hydration are *not* replayed automatically. The docs describe a hand-written inline capture script.
  - `HtmlServerVite.plugin` handles dev SSR, prerendering at build and an emitted production handler.

---

## 3. Data

### 3.1 Query (`Query.ts`, 7.2k lines)

```ts
class SearchPosts extends Query.Service<SearchPosts>()("SearchPosts", {
  args: { search: Schema.String }, success: Schema.Array(Post), error: Schema.String, staleTime: "1 minute",
}) { static layer = this.toLayer(Effect.gen(function*() { const api = yield* PostsApi; return ({ search }) => api.search(search) })) }

// in define(): queries: { posts: { query: SearchPosts, args: ({ model }) => ({ search: model.search }), debounce: "300 millis" } }
// in view:   AsyncResult.match(h.queries.posts, { onInitial, onFailure, onSuccess: ({ value, waiting }) => ... })
```

- **Cache entries and keys**:
  - One entry per query and args. Args are hashed with `Equal`/`Hash`, so structural keys work: classes, records, `Option`s, collections (`Query.ts:414`).
  - In-flight fetches are shared; a superseded fetch is interrupted.
  - **Stale-while-revalidate** after `staleTime`.
  - `idleTimeToLive` is how long an entry nothing watches stays cached.
- **Results stay out of the Model**:
  - The view gets `AsyncResult` (`Initial | Success{waiting} | Failure`) from `effect/reactivity`.
  - `args` derived from the Model are re-evaluated when the Model changes.
  - `debounce` keeps the last result on screen.
- **Variants**:
  - `InfiniteService` (load more);
  - `StreamService`: a shared Stream backs the entry, and the stream closes when nothing watches it;
  - `refetchInterval`, which can be a function of the last result;
  - refetch on focus and reconnect through the `Visibility` / `Connectivity` signals;
  - restore on back/forward;
  - `QueryPersistence.ts`.
- **Mutations are `Command.Service`s**, not a separate primitive:
  - `invalidates` (by query or `Query.Tag`);
  - `optimistic` patches (`applyPatches`);
  - `writes`, which store fresh results directly;
  - an optional wait for the refetch with a `budget`.

  It uses `effect/reactivity/Reactivity` underneath (`Query.ts:66`). The exact invalidation semantics weren't fully traced.
- Tests: the time rules run on `Clock`, so `TestClock` drives staleness, and `testing/TestQuery.ts` is the harness.
- **Problems are typed and reported, not thrown**: `DuplicateName`, `PatchMutated`, `UncoveredWrite`, `InvalidateIgnored`, `HydrationDecodeFailed`… (`Query.ts:1747-1960`), routed to `Query.Problems`. Tests fail on unexpected problems.

### 3.2 Shared state

- **Providers** (article; `Component.ts` `shares` / `reads`):
  - A component declares `shares: { value: ({model}) => ..., receives: ["RequestedAddItem"] }`.
  - Descendants at any depth declare `reads: { cart: CartProvider }`, read `h.reads.cart`, and send with `$.send(CartProvider, msg)`.
  - A reader re-renders only when its shared value changes (`sharedEqual`). This is context plus a message channel, typed both ways.
- **`UiAtom`** (`UiAtom.ts:1-90`) bridges to `effect/reactivity/Atom`:
  - `UiAtom.share(atom, { name, schema })` turns an Atom into a `SharedKey` listed in `reads`.
  - Writes go through silent Commands: `Count.set(v)`, `.refresh()`.
  - `UiAtom.family` handles `Atom.family`.
  - Needs `AtomRegistry` in context.
  - **Atoms are not the rendering primitive.** They are adapted into the same `reads` path, so a change still re-runs the reader's whole view.

---

## 4. DevTools and testing

### DevTools (`packages/ui-devtools/src`: `DevTools.ts`, `Inspector.ts`, `DevToolsHeadless.ts`, `node/`)

- Added with one Layer, `DevTools.layer`, or `DevToolsVite.plugin`.
- **Timeline**: every message from every instance, the Model after it, and a diff.
- **Cause and effect**: what sent the message, the Commands it issued, and how each ended.
- Element picker that jumps to the instance that rendered the element.
- Mute noisy tags at runtime.
- **Time travel**: renders past states while the live app keeps running.
- A **Node MCP server**, with optional `dispatch`, and experimental WebMCP, so agents can read the log and send messages.
- `DevToolsHeadless` streams terminal apps into the browser inspector.
- All of this depends on the single message log (`MessageLog.ts`, 2.5k lines) and Schema-encoded payloads.

### Testing (`testing/*`, `html/testing/*`, `ai-docs/src/10_ui/50_testing.ts`)

| Kind | What runs | API |
|---|---|---|
| **Story** (`testing/Story.ts`) | `update` only; Commands are asserted and resolved by hand | `Story.make(C, props).given(model).send(msg).expectExact(Cmd).resolve(Cmd, msg)`, `story.model` |
| **Scene** (`html/testing/HtmlScene.ts`) | view and update; Commands are resolved by hand | `.click(HtmlLocator.role("button",{name}))`, `.expect(loc).toHaveText()`, `expectIgnored()` |
| **Play** (`testing/Play.ts`, `html/testing/HtmlPlay.ts`) | everything: real children, Commands, Subscriptions and Query fetches against in-memory Layers | `yield* play.click(...)`, `play.type`, `play.press`, `TestClock.adjust`, `play.expect(...)` |
| **ssr** (`html/testing/Ssr.ts`) | server render plus hydration | needs happy-dom |
| **Property** | `Story.check`: Message and Command sequences generated from the Schemas, with shrinking. `Story.explore`: exhaustive search of interleavings of overlapping settlements, reporting the shortest failing path (`Story.ts:514-741`) | |

- Every Play step settles before and after it acts. A crashed root, an unhandled child failure or a query problem fails the step, unless the test expects it with `TestHost.expectFailure` / `expectProblem`.
- Locators are role and label based (`HtmlLocator.role/label`, `Locator.text`).
- `Router.memory` plus a fake service Layer plus `TestHost.layer()` gives a full app flow with no browser (see the auth example in the article). `Random.withSeed` makes games deterministic.

---

## 5. Assessment

| Strengths to keep | Why it matters for sigil |
|---|---|
| Schemas for model, messages, events, props and command args | Serialization for SSR state, DevTools payloads, generated property tests and hydration decoding all come free |
| Side effects as data (Commands) with typed services in `R` | `update` stays pure, a missing service is a compile error, and fakes are just `X.toLayer(fn)` |
| One message log | DevTools, time travel, MCP for agents and route changes in the log all fall out of it |
| Keyed Subscriptions diffed after every update | One "while X" mechanism carries timers, sockets, router subscription, blocking and prefetch |
| Command `mode` (switch/queue) + `h.isRunning` + `Command.interrupt` | Race handling is declarative; there are no loading flags in the Model |
| Mutation success waits for invalidated refetches (`budget`) | No flash of stale data |
| Per-instance Scope + Layer + failure boundary + `fallback` | Cancellation on unmount and isolation of failures come for free |
| Typed routes with fall-through decoding, lenient search, redirects in ranking | One parser and printer on server and client; URL is the state |
| `Router.blocked` as a Subscription with `Retry` | Blocking is a function of the Model, which is correct by construction |
| BrowserRouter a11y: scroll restore, live-region announcement, focus rules | Most routers skip this entirely |
| SSR with one deadline and query dehydration that skips `Redacted` | Simple and safe; a slow query degrades to client fetch |
| Play/Scene/Story tiers with TestClock, `Story.explore` | A full user flow tests in milliseconds without a browser |
| Host abstraction (DOM, string, test, TUI, native) | The same logic runs on every host; the test host is the real renderer |

| Weaknesses / costs | Detail |
|---|---|
| **Whole-view recompute plus VDOM diff per message** | A message re-runs the instance's whole `view` and diffs its subtree (`kernel.ts:1026-1050`). The cost is O(view size) per keystroke, not O(changed bindings). js-framework-benchmark: **4.12× vanilla against Solid's 1.87×**. "Update every 10th row": 16.1 ms against Solid's 2.8 ms (worse than React's 12.9). "Select row": 6.9 ms against 2.7. Bundle 52.8 kB gz against Solid's 4.5 kB; first paint 381 ms against 68 ms (article "Performance" table). |
| Manual memoization | `h.lazy(fn, ...args)` with `===` args and a fn declared at module level is the only escape hatch in a big view, the same mental tax as `React.memo`/`useMemo`. A component boundary is the other one, and it costs a full TEA definition. |
| Coarse reactivity for shared state | A Provider or Atom change re-runs the reader's whole view; atoms are adapted into `reads`, not used as the reactive primitive. |
| Unkeyed positional pairing | Conditional siblings with the same tag can steal nodes unless keyed (`View.ts:17`), a classic VDOM footgun. |
| Flat route union, manual layouts | No nested routes, layout routes or outlets. The root `match`es every route and wraps the layout by hand; page remount semantics depend on choosing the right `key` (`printPath` vs `print`). Each section repeats this. |
| No loaders before render | Pages always mount first and show `Initial`; `Router.prefetch` only warms the cache, on intent or in parallel with the push, without waiting. No "navigate when data is ready" or pending navigation state. |
| Route held in the root Model | Every app writes the same `ChangedRoute` message, `Router.subscription` and `init` from props (boilerplate in every example). |
| Boilerplate per component | `define` with five Schemas, `make` with `init`, `update` and `view`, a `TaggedEnum` for messages, `Schema.Null` / `Schema.Never` for stateless readers (article `CartCount`), and `Command.asNoop` everywhere for fire-and-forget. A stateless helper should be a "view function" instead. |
| Size and complexity | 81k lines of core. Complex rules (settling, `renderAbove`, held flushes, adoption) take long docs to explain. Experimental, unpublished, and the API is diverging between the repo and v4. |
| SSR limits | No Commands or Subscriptions on the server; per-request services need a custom handler; no streaming SSR (none found; *uncertain*); pre-hydration clicks need a hand-written script. |
| Requires `exactOptionalPropertyTypes` | Types infer wrongly without it (README). |

**Verdict for sigil.** Keep the Effect-native "effects as data", Schema-everything, Scope-per-instance, the Query cache and the testing model. Replace the per-instance whole-view VDOM with fine-grained signals compiled into DOM bindings, so an update costs O(changed bindings), a list costs a keyed `For` and `h.lazy` disappears. Add nested or layout routes with loaders that can gate render, reusing `Router.prefetch`'s "walk the page's queries" idea.

---

## 6. Ideas sigil should steal

1. One-flush microtask batching, parents before children, with a `committed` hook for DOM-dependent effects: `internal/kernel.ts:800-913`.
2. Render dirty ancestors before applying a message, so handlers read current props: `internal/kernel.ts:817` `renderAbove`.
3. Commands start synchronously inside the event listener, so user activation survives (clipboard, fullscreen): `Command.ts:40-50`.
4. Command concurrency `concurrent | switch | queue` per instance, name and group, with no exhaust mode on purpose: `Command.ts:188-214`.
5. `h.isRunning(Cmd)` derived by the runtime instead of loading flags: `Command.ts` (`isRunning`), `Component.ts:46`.
6. `Command.interrupt(Cmd, group)` as a first-class Command: `Command.ts:1937-1980`.
7. Mutation success waits for invalidated, watched refetches, bounded by a budget: `Command.ts:1810-1833`.
8. `Command.Service` declares `invalidates`, `optimistic` and `writes` against the query cache: `Command.ts:1-35`, `Query.ts:1581-1640`.
9. Keyed Subscriptions re-evaluated after each update and diffed by key, each in its own child Scope: `Subscription.ts:1-35`.
10. `Router.blocked(key, f)` as a Subscription, with `Attempt` and `Retry` confirmed in one update: `Router.ts:700-790`.
11. `Router.prefetch` runs the target page's `init` and walks its view to find the queries to warm, on hover, focus or touch with a 30 s guard: `Router.ts:1245-1330`.
12. Route union with ranking (literal > param > rest), fall-through on a param decode failure, redirects in ranking: `Route.ts:1-75`.
13. Lenient search decoding: invalid optional keys are dropped and the URL is replaced; defaults are omitted when printing: `Route.ts:27-37`.
14. Key pages by `printPath` (search changes update in place) against `print` (remount): `ai-docs/src/10_ui/fixtures/App.ts:66-93`.
15. `patchSearch` updates the route at once and throttles the address bar to 200 ms: `ai-docs/src/10_ui/35_url-state.ts`.
16. BrowserRouter settle rules: scroll restore, polite live announcement, focus to `[autofocus]` or `#hash` or a top reset, quiet navigations: `html/BrowserRouter.ts:1-50`.
17. Hold flushes during a View Transition capture and suppress a duplicate transition on `hasUAVisualTransition` popstates: `kernel.ts:881`, `html/BrowserRouter.ts:42`.
18. `$.viewTransition(types)` requested from `update` and typed for `:active-view-transition-type`: `ai-docs/src/10_ui/32_view-transitions.ts`.
19. SSR with a single `budget` deadline for Layers and fetches, where a miss falls back to client fetch: `html/HtmlServerHttp.ts:30-60`.
20. Never dehydrate query entries whose Schemas contain `Schema.Redacted`: `Query.ts:16-19`.
21. SSR status from the route (404 for the catch-all, 301 for normalized URLs, 302 for dropped search params): `html/HtmlServerHttp.ts:45-55`.
22. Hydration adopts each instance's state and nodes, `root.adopted` completes when all are live, lazy chunks adopt later: `html/HtmlHydrate.ts`, `internal/hydrateRun.ts`.
23. Per-instance `Component.provide` Layer, with keyed rebuild, `server: false`, and `onFailure` forced by the types when the Layer can fail: `Component.ts:4840-5240`.
24. A failure boundary per instance, with `fallback` until the key changes and `onFailure` to the parent: `Component.ts:1516-1522`, `kernel.ts:955`.
25. Providers: `shares { value, receives }` plus `reads`, plus `$.send(Provider, msg)`, typed in both directions: article "Shared state with Providers".
26. Query args hashed structurally with `Equal`/`Hash`, plus `idleTimeToLive`, `StreamService`, `InfiniteService` and Visibility/Connectivity signals: `Query.ts:380-520, 1404, 1718-1740`.
27. Typed `Problem`s routed to a reporter instead of throwing; tests fail on unexpected ones: `Query.ts:1747-2030`.
28. Mounts: element-scoped Effects with an args Stream and a typed result mapped to a message: `Mount.ts:1-40`.
29. A small public `Host` interface (create, set, insert, remove, commit) with DOM, string, test and TUI implementations: `internal/kernel.ts:24-70`, `Renderer.ts`.
30. Test tiers Story / Scene / Play, with steps that settle before and after, role locators, and `TestClock` for every timer: `testing/Play.ts:1-30`, `html/testing/HtmlLocator.ts`.
31. `Story.check` (Schema-generated message sequences with shrinking) and `Story.explore` (exhaustive interleavings): `testing/Story.ts:514-741`, `internal/explore.ts`.
32. One message log driving DevTools, time travel and an MCP server for agents: `MessageLog.ts`, `packages/ui-devtools/src/node/`.
33. `HtmlScheduler`: an Effect Scheduler that yields to the browser every 5 ms: `html/HtmlScheduler.ts`.
34. Ship `LLMS.md` as `node_modules/<pkg>/AGENTS.md`, generated from type-checked `ai-docs/` sources: `README.md` (Snapshots), `ai-docs/src/10_ui/*`.

*Not verified*:

- The exact algorithm of `patchElement` event handling (delegation versus per-node listeners); see `html/internal/dom.ts`.
- Whether streaming SSR exists.
- The full `Reactivity`-based invalidation path in `internal/queryRun.ts`.
