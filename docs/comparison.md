# sigil, effect/ui, TanStack Router + React, and Solid 2

The same small apps, written the idiomatic way in four stacks and measured the same way: sigil, `effect/ui`
(effect 4.2.0), TanStack Router 1.171 + React 19.3, and Solid 2.0.5 + `@solidjs/router` 2.0.1. Every number
comes from a script in [bench/](../bench) that you can rerun. The research behind sigil's design, with source
references, is in [`research/`](research/):

| Document                                              | Covers                                                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [effect-ui.md](research/effect-ui.md)                 | Effect UI internals: TEA components, VDOM per component, Router, Query, DevTools, tests      |
| [tanstack-router.md](research/tanstack-router.md)     | TanStack Router: route tree, navigation lifecycle, every default, search params, typing cost |
| [ecosystem.md](research/ecosystem.md)                 | Map of ~40 projects: Effect frontends, signal frameworks, TEA family, routers                |
| [effect-primitives.md](research/effect-primitives.md) | Effect HttpRouter, FindMyWay, HttpApi, Atom as signals, runtime costs, benchmarks            |
| [state-machines.md](research/state-machines.md)       | zag-js, Ark UI, XState v5, effect-machine, TEA vs statecharts                                |
| [solid-and-atom.md](research/solid-and-atom.md)       | Solid 2 and Effect Atom in depth                                                             |

Measured 2026-12-10 on one machine: AMD Ryzen 5 3600 (12 threads), 62 GB RAM, headless Chrome 158, Node 26.13.
The machine was shared with other work. **Treat gaps under 10% as noise**; medians, no confidence intervals.

## Summary

| Metric                                         | sigil                                  | effect/ui                     | TanStack + React 19            | Solid 2                  | How measured                                                                     |
| ---------------------------------------------- | -------------------------------------- | ----------------------------- | ------------------------------ | ------------------------ | -------------------------------------------------------------------------------- |
| jfb: create 1k rows (vanilla 38.5 ms)          | 45.7 ms                                | 44.5 ms                       | 47.1 ms                        | **39.8 ms**              | [run.ts](../bench/run.ts)                                                        |
| jfb: create 10k rows (vanilla 399 ms)          | 464 ms                                 | 442 ms                        | 665 ms                         | **403 ms**               | [run.ts](../bench/run.ts)                                                        |
| jfb: select row                                | **0.1 ms**                             | 0.9 ms                        | 0.9 ms                         | 0.2 ms                   | [run.ts](../bench/run.ts)                                                        |
| jfb: swap rows                                 | 4.2 ms                                 | 4.8 ms                        | 41.7 ms                        | **4.1 ms**               | [run.ts](../bench/run.ts)                                                        |
| jfb: heap after 1k rows (vanilla 1.7 MB)       | 4.9 MB                                 | 4.6 MB                        | 4.7 MB                         | **3.6 MB**               | [run.ts](../bench/run.ts)                                                        |
| DOM writes for one counter click               | 1 text node                            | 1 text node                   | 1 text node                    | 1 text node              | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Code re-run per click, count lifted two levels | **1 accessor**                         | 4 views, one builds 1000 `li` | 3 memoised components          | **1 JSX expression**     | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Click, counter beside 1000 items (one comp.)   | **0.03 ms**                            | 0.15 ms                       | 0.33 ms                        | 0.04 ms                  | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Heap for 10 000 bound text nodes               | 6.4 MB                                 | **2.8 MB**                    | 2.9 MB                         | 5.4 MB                   | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Bundle, counter (min+gzip)                     | **2.6 kB**                             | 56.7 kB                       | 65.9 kB                        | 11.4 kB                  | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Bundle, list + form                            | **3.5 kB**                             | 57.8 kB                       | 66.1 kB                        | 21.7 kB                  | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Bundle, two-route app with a loader            | 37.6 kB                                | 109.7 kB                      | 92.7 kB                        | **22.4 kB**              | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Cold first render, counter                     | **17 ms**                              | 45 ms                         | 42 ms                          | 29 ms                    | [startup.ts](../bench/vs/startup.ts)                                             |
| Cold first render, 1000 rows (two runs)        | 45–54 ms                               | 66–78 ms                      | 65–84 ms                       | 46–47 ms                 | [startup.ts](../bench/vs/startup.ts)                                             |
| Code, list + form app (lines / tokens)         | **60 / 380**                           | 78 / 609                      | 66 / 399 (no JSX)              | 63 / 389                 | [ceremony.ts](../bench/vs/ceremony.ts)                                           |
| Hovering a link, router defaults               | **fetches code and data**              | nothing                       | nothing                        | nothing                  | [routing.ts](../bench/vs/routing.ts)                                             |
| Click → page after 400 ms hover (data 300 ms)  | **3 ms**                               | 331 ms                        | 310 ms                         | 305 ms                   | [routing.ts](../bench/vs/routing.ts)                                             |
| While a slow page loads (default)              | old page, pending at 1 s               | new page, "Loading…" at once  | old page, pending added at 1 s | old page, no indicator   | [routing.ts](../bench/vs/routing.ts)                                             |
| Types: `div` inside `ul`                       | **caught**                             | compiles                      | compiles                       | compiles                 | [types.ts](../bench/vs/types.ts), [types.solid.tsx](../bench/vs/types.solid.tsx) |
| Types: missing route param                     | caught                                 | caught                        | caught                         | caught (`paths.items()`) | same                                                                             |
| Types: wrong param / search type               | caught                                 | caught                        | caught                         | caught                   | same                                                                             |
| Types: dependency never provided               | **caught** (`render`, `Router.make`)   | **caught** (mount Layer)      | **caught** (router context)    | compiles                 | same                                                                             |
| Types: route data read outside its route       | **caught** (a page gets its own match) | prevented (route as props)    | compiles                       | compiles                 | same                                                                             |

**Where sigil loses.** Solid 2 renders and creates rows fastest of the four (its compiler clones templates),
holds the least heap on the table, and ships the smallest routed app: sigil's two-route app carries Effect and
Schema (37.6 kB against 22.4 kB). effect/ui and React keep far less memory per dynamic text node (2.8–2.9 MB
against 6.4 MB per 10 000). **Where it wins:** the smallest bundles for apps that don't route, the fastest cold
start on small apps, one function re-run per change, the only `ul`/`li` content-model check, services checked
at compile time like effect/ui's, and the only router that preloads on hover by default.

## Rerun

```sh
cd bench/dom && nix develop ../.. -c pnpm exec vite build && nix develop ../.. -c pnpm exec vite build --mode router
nix develop ../.. -c pnpm exec vite preview --port 4173    # in its own terminal; stop with pkill -f "[p]ort 4173"
nix develop -c node bench/run.ts --impls=vanilla,sigil,solid,effectui,react --runs=15
nix develop -c node bench/vs/granularity.ts --runs=31
nix develop -c node bench/vs/startup.ts --runs=15
nix develop -c node bench/vs/routing.ts --runs=7
nix develop -c node bench/size/measure.ts --app        # add --plain to build without @sigil/vite
nix develop -c node bench/vs/ceremony.ts
```

The apps: `bench/vs/{counter,todo,router,granularity}.{sigil,effectui,react}.ts` and `*.solid.tsx`, plus
`bench/dom/src/*` for the js-framework-benchmark (jfb) table. React code uses `createElement` (the repo's JSX
is sigil's); Solid files are compiled by `vite-plugin-solid`, which [vite.config.ts](../bench/dom/vite.config.ts)
limits to `*.solid.tsx`. Those files carry a `/** @jsxImportSource @solidjs/web */` pragma, so the repo-wide
`tsc --noEmit` checks them with Solid's JSX types; no separate tsconfig.

## 1. DOM operations (jfb)

Median of 15, GC before each sample, timed from the call to a forced layout. Solid and React flush
synchronously (`flush()`, `flushSync`); effect/ui is awaited through its microtask.

| operation (ms)        | vanilla |  sigil | Solid 2 | effect/ui | React 19 |
| --------------------- | ------: | -----: | ------: | --------: | -------: |
| create 1k rows        |    38.5 |   45.7 |    39.8 |      44.5 |     47.1 |
| replace 1k rows       |    42.8 |   47.0 |    43.2 |      48.9 |     54.3 |
| update every 10th     |     9.9 |   10.1 |    10.2 |      12.3 |     12.0 |
| select row            |     0.1 |    0.1 |     0.2 |       0.9 |      0.9 |
| swap rows             |     3.4 |    4.2 |     4.1 |       4.8 |     41.7 |
| remove row            |     3.4 |    4.1 |     3.7 |       4.5 |      4.4 |
| create 10k rows       |   398.9 |  463.9 |   402.7 |     442.4 |    665.4 |
| append 1k to 1k       |    41.5 |   49.7 |    44.5 |      50.3 |     50.1 |
| clear 1k rows         |     3.6 |    4.5 |     4.0 |       3.8 |      8.9 |
| heap after 1k rows    |  1.7 MB | 4.9 MB |  3.6 MB |    4.6 MB |   4.7 MB |
| node moves for a swap |       4 |      4 |       4 |         4 |    1 994 |

Solid ([solid.solid.tsx](../bench/dom/src/solid.solid.tsx): a signal per label, keyed `<For>`, selection as a
`createProjection`) is within 5% of vanilla everywhere and 10–15% ahead of sigil on create, replace, append and
10k rows. sigil keeps its lead on select. React's swap re-inserts 1994 nodes.

## 2. Update granularity

The page: a header, 1000 static items and a counter two components below the page
([granularity.ts](../bench/vs/granularity.ts)). All four write exactly one text node per click; what differs
is the work before the write. React uses `memo` and `useCallback` (the idiomatic baseline); `-lazy` is the
opt-in that skips an unchanged list (`h.lazy` in effect/ui, `useMemo` in React).

| shape (ms per click)     |             sigil |                     effect/ui |                React 19 |             Solid 2 |
| ------------------------ | ----------------: | ----------------------------: | ----------------------: | ------------------: |
| nested (counter owns it) | 0.03 (1 accessor) |                 0.04 (1 view) |      0.08 (1 component) | 0.04 (1 expression) |
| lifted two levels        | 0.03 (1 accessor) | 0.17 (4 views; lazy: 0.06, 3) |     0.09 (3 components) | 0.05 (1 expression) |
| same component as list   | 0.03 (1 accessor) | 0.15 (2 views; lazy: 0.05, 1) | 0.33 (2; useMemo: 0.08) | 0.04 (1 expression) |
| 1000 row components      | 0.35 (1 accessor) |           0.52 (page + 1 row) |     0.66 (page + 1 row) | 0.54 (1 expression) |

Each click includes a forced layout (1000 rows in `rows`, which dominates there). 100 clicks in one task
batch into one render in effect/ui, React and Solid, except effect/ui's `lifted` (16 ms: it renders dirty
ancestors first). Heap retained by the static 1000-item page: sigil 0.10 MB, Solid 0.27, effect/ui 0.43,
React 0.50 — but per _dynamic_ text node sigil is the heaviest (table above).

## 3. Bundle size

Each app built alone as an application by Vite 8 with `@sigil/vite`'s tree-shaking settings
([measure.ts](../bench/size/measure.ts)), all chunks, min+gzip. Building React and Solid without `@sigil/vite`
(`--plain`) changes them by under 0.1 kB.

| app                  | sigil | effect/ui | TanStack + React 19 | Solid 2 |
| -------------------- | ----: | --------: | ------------------: | ------: |
| counter              |   2.6 |      56.7 |   65.9 (React only) |    11.4 |
| list + form          |   3.5 |      57.8 |   66.1 (React only) |    21.7 |
| two-route app, in kB |  37.6 |     109.7 |                92.7 |    22.4 |

The two-route app ([router.sigil.ts](../bench/vs/router.sigil.ts) and its siblings): `/` and `/items/:id` with
a number param, a `tab` search param with a default, data that waits a configurable delay, and the item page in
its own chunk. effect/ui has no loaders, so its page reads a `Query`. The Solid todo is 10 kB above its counter
because of `createStore`.

## 4. Cold startup

Fresh browser context per sample, served by `vite preview`; time from navigation to the app's content in the
DOM. Median of 15. The 1000-row numbers moved up to 20% between two runs; both are shown in the summary.

| page        | sigil | effect/ui | React 19 | Solid 2 | sigil ×4 CPU | effect/ui ×4 | React ×4 | Solid ×4 |
| ----------- | ----: | --------: | -------: | ------: | -----------: | -----------: | -------: | -------: |
| counter     |    17 |        45 |       42 |      29 |           42 |          140 |      131 |       79 |
| list + form |    18 |        47 |       49 |      29 |           45 |          165 |      137 |       89 |
| 1000 rows   |    54 |        78 |       65 |      47 |          178 |          226 |      214 |      116 |

Vanilla renders 1000 rows in 27 ms (74 ms at ×4).

## 5. Routing defaults

[routing.ts](../bench/vs/routing.ts) drives the two-route app with each router's defaults.

| stack               | hover "Item 42" for 500 ms | click, data takes 2 s (ms after click)                  |
| ------------------- | -------------------------- | ------------------------------------------------------- |
| sigil               | page chunk + 1 loader run  | 0 Home → 1004 "Loading…" → 2004 item                    |
| effect/ui           | nothing                    | 13 page with "Loading…" → 2033 item                     |
| TanStack + React 19 | nothing                    | 0 Home → 1007 Home + "Loading…" → 2011 item             |
| Solid 2             | nothing                    | 0 Home → 2005 item (no indicator unless `useIsRouting`) |

So after a hover, a sigil click renders in 3 ms; the others take the full data time (305–331 ms for 300 ms of
data). Each can opt in (read in the docs, not measured): TanStack `defaultPreload: "intent"`, Solid
`preloadLinks: intentPreload()`, effect/ui a `Router.prefetch` declaration listing each route's pages. The cost
of sigil's default: every hover fetches, including links never clicked.

## 6. Types

A caught mistake carries `@ts-expect-error` in [types.ts](../bench/vs/types.ts) or
[types.solid.tsx](../bench/vs/types.solid.tsx); `tsc --noEmit` passing proves every row.

| mistake                   | sigil                              | effect/ui            | TanStack + React                                | Solid 2                                                 |
| ------------------------- | ---------------------------------- | -------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| `div` inside `ul`         | caught                             | compiles             | compiles                                        | compiles                                                |
| text inside `input`       | caught                             | caught               | compiles, throws when rendered                  | compiles                                                |
| missing route param       | caught                             | caught               | caught                                          | `paths.items()`: caught; `href={paths.items}`: compiles |
| wrong param / search type | caught                             | caught               | caught                                          | caught                                                  |
| route that doesn't exist  | n/a (routes are values)            | caught               | caught                                          | caught                                                  |
| dependency never provided | caught (`render`, `Router.make`)   | caught (mount Layer) | router context: caught; React context: compiles | compiles, throws when built                             |
| route data outside route  | caught (a page gets its own match) | n/a (route as props) | compiles, throws at runtime                     | compiles, reads `undefined`                             |

## 7. Code size

[ceremony.ts](../bench/vs/ceremony.ts): non-blank lines outside comments, and tokens.

| app         | sigil    | effect/ui | React 19 (`createElement`) | Solid 2  |
| ----------- | -------- | --------- | -------------------------- | -------- |
| counter     | 7 / 61   | 22 / 182  | 12 / 81                    | 9 / 70   |
| list + form | 60 / 380 | 78 / 609  | 66 / 399                   | 63 / 389 |

sigil, React and Solid are within 5% on the list app; effect/ui asks for a Schema per Model and message set and
an `update` per message, which buys a serialisable message log.

## Not measured

Read from docs and source, not benchmarked.

| (not measured)       | sigil                               | effect/ui                                          | TanStack + React 19                       | Solid 2                                    |
| -------------------- | ----------------------------------- | -------------------------------------------------- | ----------------------------------------- | ------------------------------------------ |
| SSR / streaming      | `renderToString` only, no streaming | `renderToHtml`, prerender, per-request query cache | SSR and streaming (React, TanStack Start) | `renderToString`, `renderToStream`         |
| Hydration            | none                                | `HtmlHydrate.hydrate` with state transfer          | `hydrateRoot`, router dehydration         | `hydrate`, async reads adopted             |
| Ecosystem size       | none                                | small, new                                         | largest                                   | medium                                     |
| Maturity             | proof of concept                    | unstable (4.2.0)                                   | production                                | 2.0 released recently                      |
| Typed errors         | `AsyncResult<A, E>`, loader `E`     | typed Query and Command errors                     | thrown, `unknown`                         | thrown, `<Errored>` untyped                |
| Dependency injection | one Layer at mount, checked         | Layers per component, checked                      | typed router context, React context       | context, checked at runtime                |
| Cancellation         | fiber interruption everywhere       | fiber interruption                                 | `AbortController` given to loaders        | superseded async computations, `onCleanup` |

## What sigil takes from whom

| From            | Keep                                                                                      | Change                                                      | Leave out                                       |
| --------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| Effect UI       | Schema routes and search, `AsyncResult`, Layers for DI, focus/scroll/announce on navigate | VDOM → signals; flat union → route tree                     | Message/Command ceremony for local UI state     |
| TanStack Router | the navigation lifecycle, match id, timing defaults, `<Outlet/>`, `redirect`/`notFound`   | intent preload **on**; AbortControllers → fibers; typed `E` | generated route tree, `Register`                |
| Solid           | owner tree, push-pull graph, keyed `For`, `Show`, `selector`                              | async memos → `resource` fibers                             | the compiler (for now: it is why Solid wins §1) |
| Effect Atom     | `AsyncResult` with `waiting` and the previous value                                       | —                                                           | Atom per binding (slower, glitches unbatched)   |
| zag-js          | machine / connect / anatomy split, controlled props                                       | cleanup functions → Effects in a state Scope                | its DOM utilities                               |
