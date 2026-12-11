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
| jfb: create 1k rows (vanilla 38.3 ms)          | 43.4 ms                                | 45.4 ms                       | 44.6 ms                        | **39.0 ms**              | [run.ts](../bench/run.ts)                                                        |
| jfb: create 10k rows (vanilla 394 ms)          | 457 ms                                 | 433 ms                        | 569 ms                         | **398 ms**               | [run.ts](../bench/run.ts)                                                        |
| jfb: select row                                | **0.1 ms**                             | 0.9 ms                        | 0.8 ms                         | 0.2 ms                   | [run.ts](../bench/run.ts)                                                        |
| jfb: swap rows                                 | 4.2 ms                                 | 4.8 ms                        | 40.0 ms                        | **3.7 ms**               | [run.ts](../bench/run.ts)                                                        |
| jfb: heap after 1k rows (vanilla 1.7 MB)       | 5.1 MB                                 | 4.3 MB                        | 4.7 MB                         | **3.6 MB**               | [run.ts](../bench/run.ts)                                                        |
| DOM writes for one counter click               | 1 text node                            | 1 text node                   | 1 text node                    | 1 text node              | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Code re-run per click, count lifted two levels | **1 accessor**                         | 4 views, one builds 1000 `li` | 3 memoised components          | **1 JSX expression**     | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Click, counter beside 1000 items (one comp.)   | **0.03 ms**                            | 0.15 ms                       | 0.33 ms                        | 0.04 ms                  | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Heap for 10 000 bound text nodes               | 6.4 MB                                 | **2.8 MB**                    | 2.9 MB                         | 5.4 MB                   | [granularity.ts](../bench/vs/granularity.ts)                                     |
| Bundle, counter (min+gzip)                     | **2.6 kB**                             | 56.7 kB                       | 65.9 kB                        | 11.4 kB                  | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Bundle, list + form                            | **3.5 kB**                             | 57.8 kB                       | 66.1 kB                        | 21.7 kB                  | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Bundle, two-route app with a loader            | 44.7 kB                                | 109.7 kB                      | 92.7 kB                        | **22.4 kB**              | [measure.ts](../bench/size/measure.ts) `--app`                                   |
| Cold first render, counter                     | **19 ms**                              | 51 ms                         | 44 ms                          | 31 ms                    | [startup.ts](../bench/vs/startup.ts)                                             |
| Cold first render, 1000 rows                   | **45 ms**                              | 71 ms                         | 67 ms                          | 48 ms                    | [startup.ts](../bench/vs/startup.ts)                                             |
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
Schema (44.7 kB against 22.4 kB). effect/ui and React keep far less memory per dynamic text node (2.8–2.9 MB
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
| create 1k rows        |    38.3 |   43.4 |    39.0 |      45.4 |     44.6 |
| replace 1k rows       |    40.6 |   47.5 |    44.3 |      49.6 |     52.7 |
| update every 10th     |     9.6 |   10.4 |    10.3 |      12.1 |     11.5 |
| select row            |     0.1 |    0.1 |     0.2 |       0.9 |      0.8 |
| swap rows             |     3.5 |    4.2 |     3.7 |       4.8 |     40.0 |
| remove row            |     3.4 |    4.1 |     3.6 |       4.7 |      4.2 |
| create 10k rows       |   394.4 |  456.6 |   397.9 |     433.3 |    568.9 |
| append 1k to 1k       |    44.3 |   48.0 |    45.7 |      51.6 |     48.6 |
| clear 1k rows         |     3.4 |    4.3 |     3.8 |       3.6 |      6.7 |
| heap after 1k rows    |  1.7 MB | 5.1 MB |  3.6 MB |    4.3 MB |   4.7 MB |
| node moves for a swap |       4 |      4 |       4 |         4 |    1 994 |

Solid ([solid.solid.tsx](../bench/dom/src/solid.solid.tsx): a signal per label, keyed `<For>`, selection as a
`createProjection`) is within 5% of vanilla everywhere and 5–15% ahead of sigil on create, replace and 10k rows. sigil keeps its lead on select. React's swap re-inserts 1994 nodes.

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
| two-route app, in kB |  44.7 |     109.7 |                92.7 |    22.4 |

The two-route app ([router.sigil.ts](../bench/vs/router.sigil.ts) and its siblings): `/` and `/items/:id` with
a number param, a `tab` search param with a default, data that waits a configurable delay, and the item page in
its own chunk. effect/ui has no loaders, so its page reads a `Query`. The Solid todo is 10 kB above its counter
because of `createStore`.

## 4. Cold startup

Fresh browser context per sample, served by `vite preview`; time from navigation to the app's content in the
DOM. Median of 15, measured 2026-12-11.

| page        | sigil | effect/ui | React 19 | Solid 2 | sigil ×4 CPU | effect/ui ×4 | React ×4 | Solid ×4 |
| ----------- | ----: | --------: | -------: | ------: | -----------: | -----------: | -------: | -------: |
| counter     |    19 |        51 |       44 |      31 |           51 |          146 |      134 |       77 |
| list + form |    19 |        49 |       44 |      30 |           49 |          146 |      141 |       86 |
| 1000 rows   |    45 |        71 |       67 |      48 |          143 |          225 |      221 |      146 |

Vanilla renders 1000 rows in 25 ms (75 ms at ×4).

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
