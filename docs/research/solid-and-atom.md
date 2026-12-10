# Solid 2.0 and Effect Atom: deep dive for sigil

Snapshot **2026-12-10**. Code read: Solid `/tmp/claude-1000/research/solid` @ `be3ef37` (2.0.5), router
`/tmp/claude-1000/research/solid-router` (2.0.1), `~/.references/effect-v4` @ `0b60d24`
(`packages/effect/src/reactivity/*`, `src/ui/UiAtom.ts`), `~/.references/tim-smart/effect-atom` @ `2fc0f70` (v3 bindings).

Legend: **(src)** read in source, **(run)** executed here, **(doc)** RFC/README only,
**(mem)** prior knowledge, unverified. Paths are relative to the repo named in the section heading.
This file assumes [ecosystem.md](ecosystem.md) §4.2–4.3 and [effect-primitives.md](effect-primitives.md) §3,
and does not repeat them.

## TL;DR

1. **Solid 2's reactive core is now a transaction engine, not a small signal graph.** `@solidjs/signals`
   is **30,383 lines** of TS (src), **41.7 KB gzip** as a whole module (bundlephobia), with lanes, held
   frames, verdicts and staged writes. Do not adopt it as sigil's core. Copy its *rules* instead:
   split compute/apply effects, no writes under owned scope, and pending ≠ loading.
2. **Solid's compiler buys three things sigil lacks:** template cloning, implicit reactivity
   (`{count()}` instead of `{count}`/`() => …`), and event delegation. A cached tagged template recovers
   the first one with no build step. The runtime-agnostic `babel-plugin-jsx-dom-expressions` 0.40.x is
   still maintained (2026-11) and recovers all three at the cost of a Babel pass.
3. **Atom's `makeEffect` (`Atom.ts:559-644`) is the exact semantics sigil wants for async computeds.**
   It gives a sync fast path (`flush` + `pollUnsafe`), a `Scope` per run, interrupt on rerun, and
   `waitingFrom(previous)`. Atom's *graph* stays unsuitable for DOM bindings (glitches without `Atom.batch`,
   see effect-primitives §3.2–3.3).
4. **`Reactivity` is standalone** (`Reactivity.ts` imports only Effect core). sigil can use it for
   action→loader invalidation without taking Atom. **(run) Record keys are coarse:**
   `invalidate({ users: [1] })` also refreshes `{ users: [2] }`, because registering a record key also
   registers the bare key (`Reactivity.ts:430-445`).
5. **Keep sigil's router cache.** Don't rebuild it on `Atom.family`: family lifetime is GC-driven
   (`WeakRef` + `FinalizationRegistry`), while route data needs match-, TTL- and preload-driven
   lifetimes. Reuse `AsyncResult`, `Reactivity` keys and the `Hydration` wire format instead.

---

## 1. Solid 2.0 deep dive

### 1.1 Reactive core algorithm (`packages/signals/src/core`)

- **The scheduler is a height-ordered heap, not three-colour pull.** `enqueueSub` inserts a dirty node
  into `dirtyQueue` at its `_height`. Height is `parent._height + 1`, so owners run before children
  (`heap.ts:19-23`, `:38-54`). Flags are bitfields (`REACTIVE_CHECK|DIRTY|IN_HEAP|ZOMBIE…`,
  `constants.ts`). `runHeap` drains by height, so a node runs at most once per pass. Glitch-freedom
  comes from topological order, not from a pull on read.
- **Microtask batching.** Setters queue. Reads keep returning the committed value until the next
  microtask or until `flush()`. `batch` is removed (`documentation/solid-2.0/01-…md:88-111`).
  `flush(fn)` drains synchronously; `onFlush(fn)` gets a write out of another update's hold (`:113-141`).
- **Transactions and lanes.** A flush either **commits** its staged nodes or **parks** them when a
  write made async work pending. Parked frames keep the old screen live ("the screen is whole",
  `docs/RULES-FUNDAMENTALS.md` F-1…F-12; `scheduler.ts:281-306` comments). This explains why the core is
  30k LoC: `lanes.ts` (1,287), `verdict.ts` (953), `seat.ts` (1,717), `scheduler.ts` (1,925), `core.ts` (2,560).
- **Compute/apply split.** `createEffect(compute, apply)`: compute runs in the heap with tracked
  reads and no side effects. Apply runs after the pass commits, untracked, and returns its cleanup
  (`01-…md:143-170`). Effects don't compare values; put a `createMemo` in front to dedupe.
  `createRenderEffect` is the synchronous variant that the DOM runtime uses.
- **Writes under owned scope throw in dev** (`REACTIVE_WRITE_IN_OWNED_SCOPE`). `untrack` does not
  exempt them; `{ ownedWrite: true }` opts in (`01-…md:20-43`). Top-level reads in a component body warn
  (`STRICT_READ_UNTRACKED`).
- **Lazy memos autodispose.** `createMemo(fn, { lazy: true })` computes on first read and is torn
  down when it loses its last subscriber. An `unobserved` callback fires when the subscriber count
  reaches zero (`01-…md:184-222`). Owned non-lazy memos live as long as their owner.

### 1.2 Ownership, disposal, context (`documentation/solid-2.0/02-…md`)

- `createRoot` inside an owner is **owned by the parent** by default. Detaching requires an explicit
  `runWithOwner(null, …)` (`:19-48`).
- Disposal unwinds: children first, then the owner's cleanups in LIFO order. In production a
  component body shares its enclosing owner and gets no owner of its own (`:35-37`). So "a
  component is not a node".
- Lazy work must create its owner up front (`createRoot(() => getOwner())`). Re-entering an
  ancestor from a running computation is a dev error (`RUN_WITH_ANCESTOR_OWNER`, `:50-61`).
- The context object *is* the provider component: `<Theme value="dark">` (`:63-80`).

### 1.3 Compiler output (`packages/babel-plugin/test/__dom_fixtures__`)

```jsx
// in: components/code.js
const Child = props => <div ref={props.ref}>Hello {props.name}</div>
// out (abridged): one parsed template, cloned per instance; holes are insert()/effect()
var _tmpl$ = /*#__PURE__*/ _$template(`<div>Hello `)
const Child = props => { var _el$ = _tmpl$(); /* ref… */ _$insert(_el$, () => props.name, null); return _el$ }
// eventExpressions/output.js
_el$7._$$click = () => console.log("delegated")              // delegated: a property, no listener
_el$2.addEventListener("change", () => console.log("bound")) // non-delegated event
_$effect(() => state.code, _v$ => { _$setAttribute(_el$13, "onmouseover", _v$) }) // compute, apply
_$delegateEvents(["click"])
```

- Static HTML becomes one `template()` per shape, built with `innerHTML` once and then `cloneNode`d.
  Walking is `firstChild`/`nextSibling`, resolved at compile time. Closing tags are omitted to shrink
  strings (`omitNestedClosingTags` fixture).
- Dynamic expressions are detected **at compile time**: `{props.name}` becomes `() => props.name`.
  Components get getters (`get children() { … }`) and `mergeProps`. Users never write accessors for
  reactivity.
- Runtime surface used by the DOM fixtures (count = fixtures that import it): `template(19)
  effect(13) createComponent(12) setAttribute(10) insert(10) spread(8) memo(5) ref(4) className(4)
  mergeProps(3) delegateEvents(3)` plus ~10 rarer helpers. Some are 2.0-specific (`heldRead`,
  `readShallow`, `claimElement`) **(src)**. `moduleName` is configurable (`src/config.ts:5,97`) and
  `effectWrapper`/`memoWrapper` rename the helpers (`:82-83,126-127`).
- Delegation is **root-owned** in 2.0: `render()` installs one listener per event type on its
  container, not on `document` (`07-dom.md:53-64`).
- There is also a Rust compiler (`packages/compiler`, `@solidjs/compiler` 2.0.4) and `@solidjs/html`.
  The latter is a runtime-parsed, CSP-safe tagged template: 3.2 KB gzip, parse cached per
  `TemplateStringsArray` in a `WeakMap`, `cloneNode(true)` per instance (`html/src/tagged-jsx.ts:60-73,226`).
  Its README admits it "requires manual wrapping of expressions", which is exactly sigil's situation today.

### 1.4 Async model (`documentation/solid-2.0/05-async-data.md`)

- **No `createResource`.** Any computation may return a Promise or AsyncIterable. Reading a
  not-ready value throws `NotReadyError` through the graph to the nearest `<Loading>` (`:19-36`).
  `<Errored>` catches failures; its fallback gets `(err: Accessor, reset)` (`03-control-flow.md:128-147`).
- **`<Loading>` covers first readiness only.** Revalidation keeps content and does not fall back.
  `on={id()}` re-arms the boundary when its reads change, and the fallback *lands with the frame*
  that caused it (`:55-115`).
- **Pending queries:** `isPending(fn)` is true only for a *new question* (a changed input) or a
  declared `affects`; a bare `refresh()` is a quiet re-ask (`:117-156`). `latest(fn)` reads ahead of
  the transaction. `resolve(fn)` / `until(fn)` are Promises of the first settled / first truthy value (`:158-184`).
- **Cancellation (`:40-53`):** a superseded iterable is `return()`ed at once, but a frame's
  `onCleanup` runs only when *something replaces it on screen*. So `onCleanup(() => ac.abort())` must
  come before the first `await`, and waiting on the old frame's cleanup from the new transition deadlocks.
- **`loadingValue`** declares a typed placeholder that is "born committed": it never suspends and
  `isPending` stays false during the first flight (`:186-202`).

### 1.5 Transitions, actions, optimistic (`06-actions-optimistic.md`)

- `action(function* (args) { … yield promise … })` wraps a mutation in a transition. Writes between
  yields stay inside that transaction (`:19-52`). An `await` inside an async helper escapes it, which is
  a documented hazard.
- `createOptimistic` / `createOptimisticStore` overlay values that **revert when the transition settles**.
  The follow-up `refresh(x)` reconciles them (`:128-154`).
- `refresh(x)` returns a promise of **quiescence**: if superseded, it waits for whatever lands, and it
  rejects on failure. `yield refresh(x)` is the "mutate, then wait for fresh data" step (`:81-103`).
- `affects(target, key?)` marks data as pending without a fetch (`:105-126`). `until(pred, { timeout })`
  holds the action open until a live channel echoes the write, and reads the authoritative view with
  overrides hidden (`:156-188`).

### 1.6 Stores (`04-stores.md`)

- Setters are draft-first, produce-style (`setStore(s => { s.list.push(x) })`). Returning a value does
  a shallow replace/diff. Path setters are gone (`:19-69`).
- The derived forms mirror memo/signal. `createProjection(fn, seed)` is a readonly derived store whose
  returned value is **reconciled by key** (default `"id"`) to keep row identity. `createStore(fn, seed)`
  is writable (`:95-150`). `createSelector` is replaced by a projection that writes only the two
  changed keys.
- `reconcile(value, key)`, `snapshot(store)` (plain copy, untracked) and `deep(store)` (deep-tracked
  plain copy) round out the API (`:154-265`).

### 1.7 Router data APIs (`solid-router/src/data`, README §Data APIs)

| API | Behaviour (src unless noted) |
|---|---|
| `query(fn, name)` | Key = `name + hashKey(args)` (`query.ts:429`, `:590`). Dedupes per request on the server. Browser preload cache `PRELOAD_TIMEOUT = 5000` ms. Back/forward cache `CACHE_TIMEOUT = 180000` ms = **3 min** (`:66-67`); the README says 5 min. A sweep runs every 5 min (`:108-116`). Reading consumes a preloaded entry once (`:240-265`). `key` / `keyFor(args)` support targeted invalidation. |
| `revalidate(keys?, force)` | Zeroes the timestamp, bumps a version signal, and runs registered hooks, e.g. `liveQuery` (`:145-158`). |
| `createAsync` | **Removed in 2.0.** Read with `createMemo(() => getUser(id))` or `createProjection` (README:1136). |
| `formAction(fn, name)` | `action` + URL + `aria-busy` + no-JS POST. **Single-flight is on by default.** Every POST server function is treated as a mutation; with no `revalidate` keys, the server re-collects the page's data and the client revalidates every query on screen (README:744-748). `respond(v, { revalidate: "" })` opts out. |
| `liveQuery(gen, name)` | One connection per key. Latest-wins, backoff reconnect, `status()` accessor. Not swept by mutations (README:677-707). |
| preload fn | `({ params, location, intent: "initial"\|"navigate"\|"native"\|"preload" })`. Starts fetches in parallel with lazy code (README:607-631). |

### 1.8 SSR and hydration (`05-…md:208-296`, `12-ssr-http.md`)

- The policy is per primitive: `ssrSource: "server"` (default, adopt the serialized value, no
  refetch), `"hybrid"` (adopt, then continue an async iterable), `"client"` (skip on the server).
  `deferStream` holds the stream until a value exists; `transparent` nodes consume no hydration id.
- **Tracking-run hazard.** To record dependencies of an adopted node, the client runs the compute
  synchronously with **global `Promise`/`fetch` replaced by never-settling fakes**. A cache that keeps
  a promise made during that window hangs forever (#4332). solid-router guards against this by
  capturing `NativePromise` at module load (`query.ts:84-90`). This is the price of "async values are
  Promises". sigil's Effect values carry no such hazard, since a fiber is only forked when sigil forks it.

### 1.9 The official Effect example, deeper (`examples/effect/src/solid-effect.ts`)

- **R comes from a `ManagedRuntime` per subtree.** `createRuntime(layer)` passes the parent's `memoMap`,
  so shared layers are built once and refcounted, and disposal happens in `onCleanup` (`:50-55`).
- **Reads go through `runEffect`, which turns an Effect into a one-shot `AsyncIterable`.** Solid's
  `return()` on supersede interrupts the fiber (`:69-101`). E is lost: the failure is thrown as
  `Cause.squash` (`:88`).
- **`effectAction` drives a generator of `YieldWrap`ped Effects, one fiber per step** (`:129-160`):
  - Interruption surfaces as a thrown `ActionInterruptedError`.
  - A superseding call interrupts only the in-flight *step*, so finalizers do not cover the whole saga.
  - Upside: Effect has no `await`, so the "`await` escapes the transaction" hazard can't be written.

### 1.10 What sigil's runtime-only JSX loses, and what a compiler costs

| Concern | Solid (compiled) | sigil today (`dom/render.ts`) |
|---|---|---|
| Creating static DOM | one `cloneNode(true)` per template | `createElement` + `setProp` per element, per prop (`render.ts:224-242`) |
| Reactive binding | inferred: `{user().name}` is wrapped | the author must pass `() => …`; a bare `{count()}` silently becomes static |
| Component props | getters (`get children()`), lazy and reactive | plain object; reactive props must be accessors |
| Text update | `insert` with a marker; text node reused | `region` with 2 comments + `watch`; reuses a single text node (`:87-111`) |
| Events | delegated, root-owned, `_$$click` property | one real listener per (element, type) plus a `Map` (`:137-153`) |
| Typing | `class: string` | `class: Accessible<string>`; a stale non-function value type-checks |
| Tooling | Babel/Vite plugin, sourcemaps, HMR plugin, `jsx: preserve` | none; `jsx: react-jsx` + `jsxImportSource` |

The compiler costs a Babel (or Rust) pass plus a Vite plugin in every consumer build (vitest too),
two JSX dialects in one TS project, a runtime contract of about 20 helpers, and output that differs
from source when debugging. The real win is ergonomic (no accessor tax) and perf at scale (cloning). In sigil-sized apps,
correctness (forgotten `() =>`) is the stronger argument (mem: cloneNode is 2–5× faster than
createElement trees in js-framework-benchmark; not measured here).

---

## 2. Effect Atom deep dive (`effect/src/reactivity`, v4)

### 2.1 Graph model

- An `Atom` is a **stateless descriptor**: `{ read(get), equals, keepAlive, lazy, refresh?, label?,
  idleTTL?, initialValueTarget? }` (`Atom.ts:70-80`). State lives in a `NodeImpl` per atom in an
  `AtomRegistry`.
- `get(atom)` inside `read` both tracks and reads. `get.once` reads without tracking. `get.subscribe`,
  `get.setSelf`, `get.addFinalizer`, `get.refresh` and `get.self` turn `read` into a small actor.
  `swr`, `optimistic`, `pull` and `withReactivity` are all written this way, as `transform(self, get => …)`.
- Propagation is **eager push with immediate rebuild of observed nodes**. An observed node is
  `!lazy || listeners > 0 || observedChildren > 0` (`AtomRegistry.ts:750`). Unobserved nodes are only
  invalidated.

### 2.2 Lifetimes

| Knob | Behaviour (src) |
|---|---|
| default | `lazy: true`, no TTL. An unobserved node is removed by a task on `schedulerAsync` (`AtomRegistry.ts:563-578`) |
| `keepAlive` | never removed (`Atom.ts:1569`) |
| `setIdleTTL(d)` | removal deferred into `timeoutResolution` buckets, one `setTimeout` per bucket (`AtomRegistry.ts:590-653`). `defaultIdleTTL` is set per registry (`:147-160`; resolution defaults to TTL/2 `:395`) |
| `autoDispose` | removes the TTL (`Atom.ts:1586`) |
| finalizers | `get.addFinalizer` runs before each rebuild and on removal. An effect atom's `Scope` is closed there (`:572-574`) |
| registry dispose | `registry.dispose()` clears buckets (`:656`). The Solid/React bindings tie one registry to a provider (`atom-solid/src/RegistryContext.ts`) |

### 2.3 `Atom.runtime(layer)` + Layer (`Atom.ts:657-878`)

- `context()` creates a `RuntimeFactory` whose `MemoMap` is **per registry** by default. It is an
  atom: `removeTtl(make(() => Layer.makeMemoMapUnsafe()))`, `:807`. Two runtimes in one registry
  therefore share built layers.
- The runtime is itself an `Atom<AsyncResult<Context<R>, ER>>`. Building it is
  `Layer.buildWithMemoMap(layer, memoMap, scope)` inside `makeEffect` (`:828-842`). Atoms made with
  `runtime.atom/fn/pull` read that atom, so **an async Layer makes every dependent atom `Initial`
  until it is built**, and its error ER is folded into each atom's E.
- `addGlobalLayer` merges into every runtime of the factory (`:847-849`); `Reactivity.layer` is always
  included (`:809`). Unlike the Solid example, R is resolved at **atom definition**, not at the reading
  subtree; a subtree override needs another runtime atom (ecosystem.md §4.2).

### 2.4 `Atom.fn` (`Atom.ts:1218-1318`)

- `fn` is a writable atom over a hidden `argAtom: [counter, arg | Interrupt]`. A write bumps the counter
  and calls `refreshSelf`, **inside `batch`** (`:1302-1316`).
- Rerunning closes the previous build's scope, which interrupts the previous fiber: switch-latest by
  default. `concurrent: true` keeps a fiber `Set` and joins all of them (`:1264-1296`).
- `Atom.Reset` returns to `initialValue`/`Initial`. `Atom.Interrupt` yields `failureWithPrevious(interrupt)`
  (`:1281-1283`).
- The runtime variant takes `reactivityKeys`. It wraps an Effect in `Reactivity.mutation`, or a Stream in
  `Stream.onEnd(invalidate)` (`:334-357`). Invalidation happens **after success only** (`Effect.tap`,
  `Reactivity.ts:196-199`).

### 2.5 Reactivity keys (`Reactivity.ts`)

- The service is a `Map<hash, Set<handler>>` (`:161-304`). `withReactivity(keys)(atom)` registers
  `get.refresh(atom)` and unregisters it in the node finalizer (`Atom.ts:859-867`). It is therefore
  **live only while the atom node exists**: an evicted atom is simply re-read cold.
- Keys are an array (`["todos"]`) or a record (`{ users: [1] }`). Record keys hash to both `"users"`
  and `"users:1"` (`:430-445`). **(run, effect 4.2.0):** with handlers registered for `{users:[1]}`,
  `{users:[2]}` and `["users"]`, both `invalidate({users:[1]})` and `invalidate(["users"])` fire **all
  three**. Per-id invalidation is not narrower than per-table today. The JSDoc at `:78` implies it is.
- `withBatch(effect)` collects invalidations and runs them on exit (`:285-292`).
- `Reactivity.query(keys, effect)` re-runs an effect into a `Queue` on invalidation, coalescing to one
  rerun while running (`:227-274`). `SqlClient.reactive` and `EventLog` use the same service
  (`:50-53`, doc).
- Module augmentation of `Reactivity.Keys` makes keys type-checked app-wide (`:65-89`).

### 2.6 AsyncResult and the sync fast path

- `makeEffect` (`Atom.ts:559-606`): a fresh `Scope` per build, closed by a finalizer. `runCallbackSync`
  forks, then `fiber.currentDispatcher.flush()` + `pollUnsafe()` (`:618-644`). An Exit already there
  returns `Success`/`Failure` **in the same tick**. Otherwise it returns `waitingFrom(previous)` and
  later `setSelf(fromExitWithPrevious(exit, ctx.self()))`, reading the *live* self so a `setSelf`
  during the flight is kept as `previous`.
- `uninterruptible: true` removes the observer but lets the fiber finish (`:637-642`).
- The `waiting` flag lives on every variant, and `Failure.previousSuccess` keeps the last good value.
  So "stale while revalidate" and "error with stale data" are one value type.

### 2.7 Families (`Atom.ts:1439-1477`)

- `MutableHashMap<Arg, WeakRef<Atom>>` + `FinalizationRegistry` (never-evicting map without `WeakRef`).
  Keys use v4 `Equal`, **structural for plain objects**, so `AtomHttpApi` passes a raw object key
  (`AtomHttpApi.ts:313-329`). The *descriptor* lives while anything holds it; the *value* lives per
  registry node (TTL / observed): two lifetimes, one GC-timed.

### 2.8 optimistic, swr, pull

- **`optimistic(self)`** (`:2058-2146`): writes are *transition atoms*. A `Success{waiting}`
  transition's value is shown; when all finish, a success refreshes the source and failures roll back
  to the last source value. Source updates are ignored while transitions are live.
- **`optimisticFn({ reducer, fn })`** (`:2162-2216`) writes `reducer(current, arg)` as a waiting
  transition, then runs `fn` and resolves through `Effect.callback` when the fn result settles.
- **`swr(self, { staleTime, revalidateOnMount, revalidateOnFocus, focusSignal })`** (`:1954-2042`)
  compares `Success.timestamp` (or `previousSuccess`) with `staleTime` and schedules a `refresh` on
  `schedulerAsync`; never while `waiting`.
- **`pull(stream)`** (`:1339-1430`) yields `PullResult = AsyncResult<{ done, items: NonEmptyArray }>`.
  Each write pulls the next chunk with `Stream.toPull`, accumulating unless `disableAccumulation`.
  It is the infinite-scroll primitive. Overlapping pulls show `waiting`.

### 2.9 searchParam, kvs

- **`searchParam(name, { schema? })`** (`:2396-2454`) reads `location.search` and listens to
  `popstate` + `pushstate` (not a real browser event; a router must dispatch it). Writes set the atom
  now and flush to `history` with a global **500 ms debounce**; popstate cancels them. No route typing.
- **`kvs({ runtime, key, schema, defaultValue, mode? })`** (`:2319`) persists an atom through a
  `KeyValueStore` service. It is sync or async depending on the store.

### 2.10 Hydration (`Hydration.ts`, `Atom.ts:2690-2795`)

- `serializable(atom, { key, schema, skipInitialRun? })` attaches a JSON codec from `Schema.toCodecJson`.
- **`dehydrate(registry, { encodeInitialAs })`** walks serializable nodes (`Hydration.ts:94-137`).
  `"ignore"` (default) skips `Initial`; `"promise"` attaches a `resultPromise` resolving on the first
  non-`Initial` value, which is the streaming hook.
- **`hydrate`** (`:166-212`) preloads values by key. When a promise lands it sets the node, or
  **releases** the hydrated `Initial` (walking `initialValueTarget`) so the client computes it.
- `skipInitialRun` + `consumeSkipInitialRun` (`Atom.ts:567`) lets a hydrated effect atom keep its
  value and skip its first run. `AtomHttpApi` enables it when `staleTime` is set (`AtomHttpApi.ts:281`).
  `withServerValue(read)` / `withServerValueInitial` override the read on the server (`:2774-2795`).

### 2.11 Glitches without batch

- effect-primitives §3.2 measured an unbatched diamond: 2,000 computes, 1,000 inconsistent; `Atom.batch`
  fixes it. `Atom.fn` writes batch internally (`:1306`); `registry.set` from user code does not.
- The v3 Solid binding is `createSignal(registry.get(atom))` + `onCleanup(registry.subscribe(atom,
  setValue))`, one signal per atom used (`atom-solid/src/Hooks.ts:43-56`). It does not batch either,
  so Solid 1.x effects downstream can see the intermediate state (mem: Solid 1 setters outside a
  batch flush synchronously).
- **UiAtom avoids the problem structurally.** `share(atom, { name, schema? })` turns an atom into a
  provider key that components list in `reads`. One registry subscription per atom feeds a synthetic
  provider, and readers re-render through Effect UI's own flush (`UiAtom.ts:130-170`, `:472-505`).
  Writes are silent Commands (`Count.set(v)`). The atom stays mounted from its first reader to its last.

---

## 3. Comparison charts

### 3a. Reactive model

| | Solid 2.0 | Effect Atom (v4) | sigil (current) | effect/ui |
|---|---|---|---|---|
| Reactive primitive | `createSignal`/`createMemo`/`createEffect(compute, apply)`, stores, projections | `Atom` descriptor + `AtomRegistry` node | `signal`/`computed`/`watch` (`core.ts:210-262`) | TEA `Model` + `Message` + `update`; `UiAtom` for shared state |
| Granularity | DOM expression (compiled) | atom (meant for app state, ~2.8 KB/node) | DOM expression (runtime `region`/`watch` per binding) | component instance (VDOM bounded by components) |
| Async primitive | async memo (Promise/AsyncIterable) + `<Loading>` | effect/stream atom → `AsyncResult` | `resource(key, load)` → `Accessor<AsyncResult>` (`effect.ts:45-71`) | `Query.Service` per component; Commands |
| Cancellation | iterable `return()` on supersede; promises dropped; `onCleanup` abort | Scope close + `fiber.interruptUnsafe()` on rebuild/dispose | `Fiber.interrupt` on key change or owner cleanup | query arg change interrupts; Commands interruptible |
| Error typing | ❌ thrown `unknown` → `<Errored>` | ✅ `AsyncResult<A, E>` with `Cause<E>` | ✅ `AsyncResult<A, E>` | ✅ Schema-typed query errors |
| DI | context (+ `ManagedRuntime` in the example) | `Atom.runtime(layer)`, memoMap per registry | `ServicesKey` context from `render(...)` Layer; `provideServices` | R required at `mount`; `Component.provide` |
| Batching / glitch-free | microtask batch, height heap, transactions ✅ | ❌ unbatched diamond glitches; `Atom.batch` fixes it | sync flush after outermost `batch`; 3-colour push-pull ✅ | single flush per frame ✅ |
| Lifetimes | owner tree; lazy memos autodispose; `unobserved` | registry: lazy, `keepAlive`, idle TTL buckets, family WeakRef | owner tree (`root`, `onCleanup`), no TTL | component instance scope |
| SSR / hydration | streaming, `ssrSource`, `deferStream`, hydration ids, out-of-order | `dehydrate`/`hydrate`, Schema JSON, `resultPromise` streaming | ❌ none | ✅ SSR + Schema dehydration, skips `Redacted` |
| Devtools | dev diagnostics package, attribution (`core/attribution.ts`, 4.9k LoC) | labels only (`withLabel`) | ❌ | ✅ devtools + MCP |
| Bundle (gzip) | `solid-js` 48.4 KB, `@solidjs/signals` 41.7 KB, `@solidjs/web` 16.3 KB (whole module, not tree-shaken) | part of `effect`; not measured | core ~1–2 KB est. (356 LoC); Effect runtime dominates | part of `effect`; not measured |

### 3b. Data-loading APIs

| | solid-router 2 `query`/`formAction` | Atom / `Atom.fn` / `AtomHttpApi` | TanStack loaders | sigil loaders / `resource` / `action` |
|---|---|---|---|---|
| Declaration | `query(fn, name)` at module scope; read with `createMemo` | `runtime.atom(eff)`, `Atom.family(arg => …)`, `api.query(group, ep, req)` | `loader` per route + `loaderDeps` | `loader` per route (`route.ts:76-81`); `resource(key, load)` in components |
| Key / dedupe | `name + hashKey(args)`; in-flight shared | family `Equal` key; one node per atom | match id + deps (deep compare) | `routeId\|params\|deps` (`router.ts:185-197`); in-flight `Fiber.join` |
| Freshness | preload 5 s; back/forward 3 min (code) | `swr({ staleTime })`; TTL via `setIdleTTL`/`timeToLive` | `staleTime` 0, `preloadStaleTime` 30 s, `gcTime` | same numbers as TanStack (`router.ts:39-48`) |
| Preload | `preload` fn with `intent`; link strategies opt-in | none (mount = load) | `preload: 'intent'` opt-in | `"intent"` on by default, 50 ms |
| Cancellation | promise dropped; iterable closed | interrupt on rebuild | `AbortController` per loader | `Fiber.interrupt` per navigation; preloads keep warming |
| Invalidation | `revalidate(key \| keyFor(args))`; action `revalidate` keys | `Reactivity` keys (coarse per table, §2.5); `registry.refresh` | `router.invalidate()` | `router.invalidate()` drops everything (`router.ts:638-642`) |
| Mutations | `formAction` + single-flight by default; core `action` generator | `Atom.fn`, switch-latest, `reactivityKeys` | left to TanStack Query | `action(fn)` latest-wins (`effect.ts:96-123`); no invalidation link |
| Optimistic | `createOptimistic(Store)`, reverts on settle | `optimistic` + `optimisticFn` | Query `onMutate` | ❌ |
| SSR | per-request dedupe, flight data, hydration adoption | `serializable` + `Hydration` | Start dehydration | ❌ |
| Error typing | thrown | `AsyncResult<A, E>` | thrown | `Match.error: unknown`; `resource` typed |

---

## 4. Ideas for sigil, ranked

Each idea gives the source it comes from, an API sketch, and an effort estimate (S/M/L).

**1. Keep sigil's own core. Adopt neither `@solidjs/signals` nor `alien-signals` as the engine.** · effort **S**
- *Source:* `signals/src/core/*` (30k LoC, 41.7 KB gzip); alien-signals 3.2.1 (1.95 KB gzip, no owner/context tree).
- *Not Solid:* held frames, Promise async, `NotReadyError` and microtask flush *are* its design;
  adopting it means adopting its async model instead of `AsyncResult` + fibers.
- *Not alien-signals:* sigil's owner/context/cleanup layer is needed on top anyway (`effectScope` is not
  context), and the kernel is already within ~1.5–2× of it (effect-primitives §3.3).
- *Instead:* port both projects' conformance tests, and replace `relink`'s `new Set` + `includes`
  (`core.ts:168-182`) with a per-run version stamp. Swap later only if the benchmark says so.
```ts
// core stays; add a conformance suite + version-stamped dependency relinking
node.version = ++runId; if (source.lastSeen !== runId) { source.lastSeen = runId; tracked.push(source) }
```

**2. Async computeds as interruptible fibers (generalise `resource`).** · effort **M**
- *Source:* `Atom.ts:559-644`, Solid async memo.
- Auto-track reads made *before* the Effect is built (no explicit key accessor), fork in a child
  `Scope` with the sync fast path; rerun/dispose interrupts; value is `AsyncResult` + `waitingFrom(previous)`.
```ts
const user = computed.effect(() => Api.getUser(userId()))   // Accessor<AsyncResult<User, ApiError>>
// impl: per run Scope.makeUnsafe(); runForkWith(services+Scope); dispatcher.flush(); pollUnsafe() → sync result
```

**3. Reactivity-key invalidation from actions to loaders and resources.** · effort **S**
- *Source:* `Reactivity.ts:161-304`, `Atom.ts:334-357`, solid-router `revalidate`.
- `Reactivity.layer` in the app Layer; loaders/resources declare `reactivityKeys`, actions wrap with
  `Reactivity.mutation`. Given §2.5, register per-id keys as array strings (`"user:1"`), not records.
```ts
route({ loader: ({ params }) => Api.user(params.id), reactivityKeys: ({ params }) => [`user:${params.id}`] })
const save = action((u: User) => Api.save(u), { invalidates: (u) => [`user:${u.id}`, "users"] })
```

**4. The router keeps its own cache, but exposes it as a keyed `query` shared with components.** · effort **M**
- *Source:* solid-router `query` (`query.ts:182-430`), effect/ui Query.
- **Not `Atom.family`:** GC eviction (`Atom.ts:1454-1477`), `Atom.batch` needed around every write,
  ~2.8 KB/node, and none of the route lifetimes sigil already has (`preloadStaleTime`, pending
  thresholds, preloads that keep warming while navigations interrupt, `router.ts:273-286`).
- Make entries `AsyncResult`, keyed like `query`, so loaders and component reads hit one entry.
```ts
const getUser = query("user", (id: string) => Api.user(id))   // Effect-returning, keyed name+hash(args)
loader: ({ params }) => getUser(params.id)                      // same entry a component reads:
const user = getUser.read(() => params.id)                      // Accessor<AsyncResult<User, E>>
```

**5. Tagged-template views with template cloning, no build step.** · effort **M**
- *Source:* `@solidjs/html` (`tagged-jsx.ts:60-73`, `:226`): parse once per `TemplateStringsArray`
  (`WeakMap`) into a `<template>` + hole paths; per instance `cloneNode(true)` and bind holes. Same
  accessor rules as JSX (no ergonomics fix), but static subtrees are cloned. Both produce `View`.
```ts
const Row = (p: { label: Accessor<string> }) => html`<li class="row"><span>${p.label}</span><button onclick=${remove}>x</button></li>`
```

**6. Optional compiled JSX via `babel-plugin-jsx-dom-expressions` with `moduleName: "sigil/dom"`.** · effort **M**
- *Source:* `babel-plugin/src/config.ts:5,82-83,97-127`; fixture runtime surface (§1.3).
- Removes the accessor tax; delegation and cloning become automatic. sigil implements ~20 helpers
  (`template insert effect memo createComponent spread mergeProps setAttribute delegateEvents ref`).
  Cost: Vite plugin, `jsx: preserve`, second JSX namespace. Use the runtime-agnostic 0.40.x plugin
  (published 2026-11); the 2.0 plugin emits Solid-only helpers (`heldRead`, `readShallow`). Ship as a
  separate package (`sigil/vite`) after measuring; 0.40's helper contract not re-read **(mem)**.
```ts
// vite.config.ts
babel({ plugins: [["babel-plugin-jsx-dom-expressions", { moduleName: "sigil/dom", generate: "dom", delegateEvents: true }]] })
```

**7. Root-owned event delegation in the runtime renderer.** · effort **S**
- *Source:* `07-dom.md:53-64`, compiler `_$$click` properties.
- `renderUnsafe` installs one listener per event type on its container; `setProp` stores
  `el.$$click = handler` (`render.ts:143-153`). Non-bubbling events (`focus`, `mouseenter`) stay direct.
```ts
const delegated = new Set(["click","input","keydown","pointerdown","submit"])
if (delegated.has(type)) { (el as any)["$$" + type] = value; ensureRootListener(type) } else el.addEventListener(type, value)
```

**8. Split `watch` into compute + apply.** · effort **S**
- *Source:* `01-…md:143-170`, compiled `_$effect(() => state.code, v => setAttribute(...))`.
- Compute is tracked and pure; apply is untracked, gets `(value, prev)`, returns its cleanup. Prepares
  boundaries (idea 10) and makes accidental tracking in side effects impossible.
```ts
watch(() => props.title(), (title, prev) => { el.title = title; return () => {} })
```

**9. Dev check: no signal writes from inside a computation.** · effort **S**
- *Source:* Solid `REACTIVE_WRITE_IN_OWNED_SCOPE`.
- `resource` writes `result` inside `watch` (`effect.ts:53-69`), which re-enters `flush` from inside a
  flush. Move the write to the apply phase (idea 8) or `untrack` + `queueMicrotask`. Then throw in dev
  when `currentObserver !== undefined` during `SignalNode.write`, with an `{ ownedWrite: true }` escape.
```ts
write(v) { if (DEV && currentObserver && !this.ownedWrite) throw new Error("sigil: write inside a computation; move it to an event or watch apply") }
```

**10. Typed `<Loading>` and `<Errored>` boundaries over `AsyncResult`.** · effort **M**
- *Source:* Solid `<Loading>`/`<Errored>` + `on`; effect/ui typed errors; weft `Boundary.catchTag`.
- `AsyncResult` stays explicit; boundaries are sugar. Fallback only while `Initial` (first readiness),
  never on `waiting`; errors narrow E by `_tag` and get `retry` (a refresh). Unlike Solid, E survives.
```tsx
<Async result={user()} loading={<Spinner/>} errors={{ NotFound: () => <p>gone</p>, ApiError: (e, retry) => <Retry onClick={retry}/> }}>
  {(u) => <Profile user={u} />}
</Async>
```

**11. Actions as one fiber, with optimistic overlays that revert on any `Exit` failure (including interrupt).** · effort **M**
- *Source:* Solid `action` + `createOptimistic`, `Atom.optimistic`/`optimisticFn` (`:2058-2216`),
  Solid example per-step fibers (`solid-effect.ts:135-148`).
- `optimistic(source)`: writes go to an overlay owned by the running action fiber, dropped in
  `Effect.onExit`; success fires invalidation keys. `yield* refresh(q)` waits for quiescence, as in Solid.
```ts
const likes = optimistic(() => post().likes)
const like = action(Effect.fnUntraced(function* () { likes.set(likes() + 1); yield* Api.like(id); yield* refresh(getPost, id) }))
```

**12. `pending(accessor)` and `latest(accessor)` helpers, with Solid's "re-ask is quiet" rule.** · effort **S**
- *Source:* `05-…md:117-170`.
- `waiting` is true on every refetch today. Make `pending()` true only for a *new key*; a bare
  invalidation refetch is quiet unless the action declares `affects`. Removes post-mutation spinner flicker.
```ts
<button disabled={pending(user)}>Save</button>       // true only while a changed id is loading
```

**13. `fromAtom` bridge (interop, not core).** · effort **S**
- *Source:* effect-primitives §3.3; atom-solid `Hooks.ts:43-56`; `UiAtom.share`.
- One registry subscription per atom used, written inside `Atom.batch` + sigil `batch`, dropped in
  `onCleanup`. Consumes `AtomHttpApi`/`AtomRpc` queries as is.
```ts
const todos = fromAtom(api.query("todos", "list", { reactivityKeys: ["todos"] }))  // Accessor<AsyncResult<…>>
```

**14. SSR + hydration that speaks Atom's `Hydration` format.** · effort **L**
- *Source:* `Hydration.ts:94-212`, `Atom.serializable`, Solid `ssrSource`/`deferStream`.
- Cache entries carry `{ key, schema }`; the server streams `{ key, value, dehydratedAt, resultPromise }`
  (`encodeInitialAs: "promise"`); the client `hydrate`s and skips the first run. No fake-Promise
  tracking hazard (§1.8): sigil forks fibers explicitly. Skip `Redacted`, as effect/ui does.
```ts
const getUser = query("user", Api.user, { schema: User, serialize: true })   // key "query:user:<hash>"
```

**15. Keyed, refcounted lifetimes driven by owners, not GC (a sigil `family`).** · effort **M**
- *Source:* `Atom.family` (WeakRef) vs registry TTL buckets (`AtomRegistry.ts:590-653`).
- An entry lives while an owner references it, then `idleTTL` (timer buckets): deterministic, `TestClock`-testable.
```ts
const userState = family((id: string) => signal<Draft>(empty), { idleTTL: "30 seconds" })
```

**16. `pull`-style paginated streams.** · effort **S**
- *Source:* `Atom.pull` (`:1339-1430`).
- `pages(stream)` → `{ result: Accessor<AsyncResult<{ items, done }>>, more() }` on `Stream.toPull`, owner-scoped.
```ts
const feed = pages(Api.feedStream(filter())); <button onClick={feed.more} disabled={feed.result().waiting}/>
```

**17. Typed search state without `Atom.searchParam`.** · effort **S**
- *Source:* `Atom.ts:2396-2454` (global 500 ms debounce, `pushstate` pseudo-event, untyped routes).
- Keep `useMatch(route).search` + `setSearch` (`components.ts:135-180`); add a per-key writable view
  that replaces history quietly (no scroll/focus change), debounced per route.
```ts
const q = searchKey(route, "q", { debounce: 200 })   // Signal<string>, writes = history.replace
```

**18. Draft-first stores with keyed `reconcile` for loader data.** · effort **M**
- *Source:* `04-stores.md:19-150` (projections reconcile by `"id"`).
- A refetch replaces `match.data` wholesale (`router.ts:504`), so identity-keyed `For` rebuilds rows;
  `reconcile(next, "id")` keeps identity. `For`'s `key` option already covers most cases (`render.ts:276-341`).
```ts
const todos = store<Todo[]>([]); watch(() => data(), (d) => todos.set(reconcile(d, "id")))
```

**19. Single-flight mutations.** · effort **L**
- *Source:* solid-router `formAction` default (README:744-748), SvelteKit remote functions.
- An Effect `HttpApi` action response carries `{ refreshed: Record<queryKey, encoded> }` for the page's
  keyed queries; the client writes them into the cache instead of refetching. Needs ideas 4 and 14.

**20. `loadingValue` placeholders.** · effort **S**
- *Source:* `05-…md:186-202`.
- `resource(key, load, { placeholder })` starts as `Success(placeholder, { waiting: true })`: skeleton
  rows rendered by the real components.

**21. Considered, not recommended: Solid's microtask batching.**
- *Source:* `01-…md:88-111`.
- Keep sigil's sync flush: `runFork` runs synchronously to the first async boundary (effect-primitives
  §4.1), so handler writes and DOM land in one tick. Add `flush()` only as an alias if idea 6 needs it.

---

## 5. Uncertainty and open questions

- **Bundle sizes** are bundlephobia whole-module figures (2026-12-10), not tree-shaken app sizes.
  sigil's core size is an estimate.
- **The solid-router back/forward cache** is 3 min in code (`CACHE_TIMEOUT = 180000`) but 5 min in the
  README. ecosystem.md quoted the README.
- **The Solid core description** comes from RFCs, docs, `heap.ts` and `scheduler.ts` comments; `runHeap`
  and the transaction code were not traced line by line.
- **The `babel-plugin-jsx-dom-expressions` 0.40 runtime contract** (single-callback `effect`, helper
  names) is **(mem)**. Read its `config` and `dom-expressions/src/client.js` before committing to idea 6.
- **The Reactivity record-key breadth** was verified at runtime on effect 4.2.0. It may be intended
  ("a record key also means the table"), but the JSDoc wording suggests narrower behaviour. Worth an
  upstream question before sigil relies on per-id keys.
- **Glitch behaviour of the v3 Solid binding under Solid 1.x** is inferred, not run.
