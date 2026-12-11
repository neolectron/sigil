# Performance and bundle size

Measured 2026-12-11 on one machine (AMD Ryzen 5 3600, headless Chrome, Node 26); gaps under 10% are noise.
Reproduce:

```sh
nix develop -c pnpm bench                     # signal graph: sigil vs Effect Atom (Node)
cd bench/dom && nix develop ../.. -c pnpm exec vite build && nix develop ../.. -c pnpm exec vite preview --port 4173 &
nix develop -c node bench/run.ts --impls=vanilla,sigil,solid,effectui,react --runs=15
nix develop -c node bench/size/measure.ts --app ../vs/counter.sigil.ts ../vs/router.sigil.ts
nix develop -c node bench/chunks.ts --runs=7
```

[`bench/dom`](../bench/dom/src) implements the js-framework-benchmark table in each stack: hand-written DOM
(`vanilla.ts`, the reference), sigil's builder, Solid 2, effect/ui and React 19 with keyed memoised rows. Each
operation is timed from the call to the forced layout, median of 15, with a GC before each sample.

## DOM operations (ms)

| operation             | vanilla |  sigil | Solid 2 | effect/ui | React 19 |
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
| DOM nodes for 1k rows |  10 000 | 10 004 |  10 000 |    10 000 |   10 000 |
| node moves for a swap |       4 |      4 |       4 |         4 |    1 994 |

sigil is within ~15% of hand-written DOM code on every operation and fastest at selecting a row. Solid wins
most creation operations and heap; sigil uses the most memory of the four.

## Why it is fast

| Technique                                                                                                                                             | Where                                                           | What it buys                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------- |
| **Keyed moves follow the longest increasing subsequence**                                                                                             | `For` in [render/view.ts](../packages/sigil/src/render/view.ts) | a swap moves 4 nodes                    |
| **`selector(source)`**: `isSelected(id)` notifies only the two rows whose answer changed                                                              | [signal/core.ts](../packages/sigil/src/signal/core.ts)          | select is O(1), not O(n) watchers       |
| **Text regions have no markers** until they hold something other than text                                                                            | `region`                                                        | no comment nodes for text bindings      |
| **Rows that build one element are that element**: no per-row marker pair                                                                              | `For`                                                           | 4 extra DOM nodes for 1k rows, not 4004 |
| **A list built from nothing is inserted in one fragment**; an emptied list is cleared with one `Range.deleteContents` (`Host.clearBetween`, optional) | `For`, [dom/host.ts](../packages/sigil/src/dom/host.ts)         | fewer layout invalidations              |
| **One shared event listener function**; the handler lives in an `$$type` property                                                                     | dom/host.ts                                                     | no Map and no closure per element       |
| **One shared brand object per View**                                                                                                                  | render/view.ts                                                  | fewer allocations per element           |

Putting `set`/`update`/`peek` on a shared prototype was tried and rejected: V8 deoptimises functions whose
prototype changed, which made the signal graph benchmark 35% slower.

## Bundle size (gzip, all chunks)

| App                                                            | What it uses                                              |     Size |
| -------------------------------------------------------------- | --------------------------------------------------------- | -------: |
| counter ([counter.sigil.ts](../bench/vs/counter.sigil.ts))     | signals + `h` + DOM host                                  |  12.6 kB |
| two-route app ([router.sigil.ts](../bench/vs/router.sigil.ts)) | + router, a loader, Effect runtime, Schema                |  44.7 kB |
| todos                                                          | + router, KeyValueStore, yumcss classes                   |  51.6 kB |
| dashboard                                                      | + effect-machine, `resource`, SSE, Schedule               |  70.3 kB |
| notes                                                          | + JSX, lazy routes, kit Dialog and Tabs on effect-machine |  75.5 kB |
| effect-ui-kit                                                  | + effect/ui                                               | 101.4 kB |
| react-kit                                                      | + React 19                                                | 121.1 kB |

**The counter is too big.** A signals-only app should not bundle Effect, but `renderUnsafe` now builds an
Effect runtime for every render (`runtimeUnsafe` in [render/scoped.ts](../packages/sigil/src/render/scoped.ts)),
so about 10 kB of Effect comes along. It is the first item under "Next obvious steps".

effect-machine costs about 13 kB (actor runtime, machine, transitions) plus Effect `Schema`, because states and
events are Schemas (about 10 kB if the app had none), plus the actor mailbox's `PubSub`, `Queue` and
`Semaphore` (about 5 kB). Its package.json has no `"sideEffects": false`; `@sigil/vite` marks it side-effect
free so unused modules such as its test harness are dropped. The flag belongs upstream.

## HttpRouter size

Each entry built alone as an app by Vite 8 with `@sigil/vite` ([bench/size](../bench/size)):

| Entry             | What it does                                                                |      min |    gzip |
| ----------------- | --------------------------------------------------------------------------- | -------: | ------: |
| `effect-core.ts`  | `Effect.runFork` of one `Effect.sync`                                       |  18.6 kB |  6.7 kB |
| `findmyway.ts`    | FindMyWay: two routes, one match                                            |  11.4 kB |  4.2 kB |
| `httprouter.ts`   | HttpRouter: two routes, `fromWeb(new Request(location.href))`, one dispatch |  96.0 kB | 32.8 kB |
| `sigil-router.ts` | a whole sigil app: router, signals, DOM host, one route                     | 117.9 kB | 39.9 kB |

HttpRouter's cost is mostly what any Effect app pays anyway: the Effect runtime and the Schema parser. What it
adds for a client (Multipart, `ByteSize`, request parsing) is server code a browser never runs. sigil matches
with FindMyWay alone because HttpRouter picks one route per URL (no layouts) and returns HTTP responses, not
because of size. The sigil router entry includes the Schema parser even when no route declares params or
search, because `route.ts` imports `Schema`; for an Effect app, which uses Schema anyway, that costs nothing.

## Vite

`@sigil/vite` ([packages/vite](../packages/vite/src/index.ts)) holds the config every app needs:

| Setting                                                                          | Why                                                                                           |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `resolve.dedupe: ["effect"]`                                                     | one copy of Effect, or services and schemas from two copies stop matching                     |
| JSX for `@sigil/jsx`, unless the app set its own                                 | JSX apps need no config; React apps keep `importSource: "react"`                              |
| `treeshake: { propertyReadSideEffects: false, unknownGlobalSideEffects: false }` | Effect and sigil have no side effects on property or global reads; apps come out 4–9% smaller |
| `effect-machine` marked side-effect free                                         | drops its unused modules                                                                      |

**Lazy loading** needs no plugin: `Route.lazy(() => import("./Page.ts"))` makes one chunk per page, and the
router fetches a page's chunk together with its data on intent (hover or focus, after 50 ms).

**Dev server**: [bench/dev-load.ts](../bench/dev-load.ts) on the notes app from an empty Vite cache: first
render in about 500 ms, and no full reload when lazy routes load later.

## Route chunks: measured

The notes app splits each page into its own chunk with `Route.lazy`; todos and dashboard have one route each
and ship one chunk. [bench/chunks.ts](../bench/chunks.ts) builds notes twice, as written and with every page
imported eagerly, and loads both in headless Chrome (median of 7, JS bodies gzipped by the script):

| Build | Load                       |                 JS files | JS gzip |       First render |
| ----- | -------------------------- | -----------------------: | ------: | -----------------: |
| split | `/`                        |                        2 | 53.7 kB |              74 ms |
| eager | `/`                        |                        1 | 71.5 kB |              82 ms |
| split | `/settings` (direct)       |                        3 | 74.7 kB |              90 ms |
| eager | `/settings` (direct)       |                        1 | 71.5 kB |              94 ms |
| split | hover, then click Settings | 1 chunk fetched on hover |         | click→render 62 ms |
| eager | hover, then click Settings |         nothing to fetch |         | click→render 52 ms |

- The home page downloads 25% less JS and renders about 8 ms sooner.
- Opening the heaviest page directly costs 3.2 kB more over two extra requests; render time is the same.
- Hovering a link fetches the page's chunk before the click, but in this run the click still rendered 10 ms
  later than the eager build.

## Next obvious steps (not done)

1. **Keep Effect out of signals-only apps.** `renderUnsafe` should not build an Effect runtime unless a
   component body is an Effect; the counter would go back from 12.6 kB to about 3 kB.
2. **Hot module replacement for components.** Today an edited view reloads the page (state is lost). A
   `@sigil/vite` transform that wraps `component(...)` exports and swaps them in place, as solid-refresh does,
   would keep signals and router state across edits.
3. **Heap is 3× vanilla** (5.1 vs 1.7 MB for 1k rows). The remaining cost is one owner + dispose closure
   per row, one `Computation` per binding (class, label), and three closures per signal. Next: rows without
   reactive bindings should not get an owner; a lighter computation class for leaf DOM bindings (no children,
   no context map).
4. **Event delegation** (one listener per event type at the mount root, as Solid does) would remove
   `addEventListener` per element, but changes `currentTarget` and needs a delegation root for every host
   mount (islands, portals). Measure before adopting.
5. **Template cloning** (`cloneNode` of a static row skeleton) is what makes vanilla 15% faster on create. It
   needs either a compiler or cached tagged templates (see [solid-and-atom.md](research/solid-and-atom.md) §4
   ideas 5–6).
