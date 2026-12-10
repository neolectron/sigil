# Performance and bundle size

Measured 2026-12-10 on this machine (headless Chrome, Node 26). Reproduce:

```sh
nix develop -c pnpm bench                     # signal graph: sigil vs Effect Atom (Node)
cd bench/dom && nix develop ../.. -c pnpm exec vite build && nix develop ../.. -c pnpm exec vite preview --port 4173 &
nix develop -c node bench/run.ts --runs=15    # js-framework-benchmark operations in Chrome
```

[`bench/dom`](../bench/dom/src) implements the js-framework-benchmark table three times: hand-written DOM
(`vanilla.ts`), sigil's builder (`sigil.ts`) and React 19 with keyed memoised rows (`react.ts`). Each
operation is timed from the call to the forced layout, median of 15, with a GC before each sample.

## DOM operations (ms)

| operation             | vanilla | sigil before | **sigil after** | React 19 |
| --------------------- | ------: | -----------: | --------------: | -------: |
| create 1k rows        |    39.1 |         45.7 |        **44.1** |     44.6 |
| replace 1k rows       |    41.0 |         52.1 |        **48.2** |     51.3 |
| update every 10th     |     9.7 |         10.8 |         **9.9** |     11.1 |
| select row            |     0.1 |          0.8 |         **0.1** |      0.8 |
| swap rows             |     3.5 |         39.7 |         **4.4** |     38.5 |
| remove row            |     3.5 |          4.0 |         **4.4** |      4.4 |
| create 10k rows       |   393.7 |        497.4 |         **459** |    573.4 |
| append 1k to 1k       |    43.1 |         56.0 |        **49.4** |     50.9 |
| clear 1k rows         |     3.5 |          5.3 |         **4.2** |      6.7 |
| heap after 1k rows    |  2.2 MB |       6.1 MB |      **5.3 MB** |   4.7 MB |
| DOM nodes for 1k rows |  10 000 |       14 004 |      **10 004** |   10 000 |
| node moves for a swap |       4 |        5 982 |           **4** |    1 994 |

sigil is now within ~15% of hand-written DOM code on every operation, and ahead of React except on heap.

## What changed, and why it was obvious

| Change                                                                                                                                                | Where                                                           | Effect                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------- |
| **Keyed moves follow the longest increasing subsequence** instead of re-inserting every row after the first mismatch                                  | `For` in [render/view.ts](../packages/sigil/src/render/view.ts) | swap 39.7 → 4.4 ms, 5 982 → 4 node moves           |
| **`selector(source)`**: `isSelected(id)` notifies only the two rows whose answer changed                                                              | [signal/core.ts](../packages/sigil/src/signal/core.ts)          | select 0.8 → 0.1 ms (was O(n) watchers)            |
| **Text regions have no markers** until they hold something other than text                                                                            | `region`                                                        | 4 000 fewer comment nodes for 1k rows              |
| **Rows that build one element are that element**: no per-row marker pair                                                                              | `For`                                                           | 2 000 fewer comment nodes, fewer inserts           |
| **A list built from nothing is inserted in one fragment**; an emptied list is cleared with one `Range.deleteContents` (`Host.clearBetween`, optional) | `For`, [dom/host.ts](../packages/sigil/src/dom/host.ts)         | create/replace/clear 5–15% faster                  |
| **One shared event listener function**; the handler lives in an `$$type` property                                                                     | dom/host.ts                                                     | heap 6.1 → 5.4 MB (no Map, no closure per element) |
| **One shared brand object per View**                                                                                                                  | render/view.ts                                                  | fewer allocations per element                      |
| **`ServicesKey` in its own module, `mount` split out, `sideEffects: false`** on every package                                                         | signal/services.ts, render/scoped.ts                            | a signals-only app no longer bundles Effect        |

Tried and reverted: putting `set`/`update`/`peek` on a shared prototype (`Object.setPrototypeOf` on the signal
function). It saved 0.1 MB and made the signal graph benchmark 35% slower (V8 deoptimises functions whose
prototype changed).

## Bundle size (gzip, all chunks)

| App                                             | What it uses                                     |                                                                      Size |
| ----------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------: |
| counter ([bench/min](../bench/min/src/main.ts)) | signals + `h` + DOM host                         | **3.0 kB** (was 5.8 kB, of which 2.8 kB was Effect pulled in by accident) |
| dashboard                                       | + machines, `resource`, Effect runtime, Schedule |                                                                   22.9 kB |
| todos                                           | + router (FindMyWay, Schema), KeyValueStore      |                                                                   48.5 kB |
| notes                                           | + JSX, lazy routes                               |                                                                   54.8 kB |
| react-kit / effect-ui-kit                       | + React or effect/ui                             |                                                                   84.5 kB |

Where the bytes go (from sourcemaps; script in the scratchpad, logic in this doc's history):

| Part                                                                 |    gzip |
| -------------------------------------------------------------------- | ------: |
| sigil core (signals, views, DOM host, `h`)                           |   ~3 kB |
| sigil machine interpreter                                            | ~0.8 kB |
| sigil router (router, route, components, history)                    |   ~5 kB |
| Effect runtime (fibers, Scope, Layer, Context, Duration, Equal/Hash) |  ~15 kB |
| Effect Schema (`SchemaAST`, issues, interpreter)                     |  ~12 kB |
| FindMyWay                                                            |   ~4 kB |

sigil itself is about 9 kB of a 48 kB routed app; Effect is the rest.

## HttpRouter size, re-measured

The research reported Effect's HttpRouter at 169 KB gzip. That was an esbuild build that did not tree-shake
Effect's namespace re-exports. Real numbers, each entry built alone by Vite 8 with `@sigil/vite`
([bench/size](../bench/size), `pnpm size`):

| Entry             | What it does                                                                |      min |    gzip |
| ----------------- | --------------------------------------------------------------------------- | -------: | ------: |
| `effect-core.ts`  | `Effect.runFork` of one `Effect.sync`                                       |  24.5 kB |  7.6 kB |
| `findmyway.ts`    | FindMyWay: two routes, one match                                            |  15.1 kB |  4.8 kB |
| `httprouter.ts`   | HttpRouter: two routes, `fromWeb(new Request(location.href))`, one dispatch | 129.2 kB | 37.5 kB |
| `sigil-router.ts` | a whole sigil app: router, signals, DOM host, one route                     | 128.7 kB | 37.2 kB |

Without `@sigil/vite`'s tree-shaking settings the HttpRouter entry is 49.7 kB. HttpRouter is therefore not
huge, and its cost is mostly what any Effect app pays anyway: the Effect runtime and the Schema parser. What
it adds on top for a client (Multipart, `ByteSize`, request parsing) is server code a browser never runs.
sigil still matches with FindMyWay alone because HttpRouter picks one route per URL (no layouts) and
returns HTTP responses, not because of size.

In the sigil router entry, the Schema parser (`SchemaAST` and its interpreter, about 9 kB gzip) is there even
though the one route declares no params or search: `route.ts` imports `Schema`. Effect schemas do not carry a
Standard Schema `~standard` property, so avoiding the import would mean wrapping every params/search schema.
For an Effect app, which uses Schema for its data anyway, that would save nothing, so the API stays.

## Vite

`@sigil/vite` ([packages/vite](../packages/vite/src/index.ts)) replaces the config each example repeated:

| Setting                                                                          | Why                                                                                                 |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `resolve.dedupe: ["effect"]`                                                     | one copy of Effect, or services and schemas from two copies stop matching                           |
| JSX for `@sigil/jsx`, unless the app set its own                                 | JSX apps need no config; React apps keep `importSource: "react"`                                    |
| `treeshake: { propertyReadSideEffects: false, unknownGlobalSideEffects: false }` | Effect and sigil have no side effects on property or global reads; Rolldown can then drop much more |

Measured on the example apps (all JS chunks, gzip):

| App           |  before | with `@sigil/vite` |
| ------------- | ------: | -----------------: |
| dashboard     | 22.9 kB |            22.8 kB |
| todos         | 48.5 kB |            46.7 kB |
| notes         | 54.8 kB |            49.7 kB |
| effect-ui-kit | 84.6 kB |            82.7 kB |
| react-kit     | 84.5 kB |            84.4 kB |

The notes app with those settings was checked with the full browser walkthrough (preload, pending UI,
interrupted navigation, guard, search, dialog, not found): all pass. `target: "esnext"` and turning off the
modulepreload polyfill changed nothing measurable (under 0.3 kB).

**Lazy loading** already works without plugin help: `Route.lazy(() => import("./Page.ts"))` makes one chunk
per page, and because the router loads a route's component together with its data on intent, hovering a link
fetches the page's chunk and its data in parallel, 50 ms after the pointer arrives. Notes ships 8 chunks; the
first load needs only the shell.

**Dev server**: checked with [bench/dev-load.ts](../bench/dev-load.ts) on the notes app from an empty Vite
cache. First render in about 500 ms, 39 requests, and no full reload when lazy routes load later (Vite did not
need to re-optimise dependencies). Nothing to fix there.

## effect-machine

Machines moved from sigil's own interpreter to `effect-machine` 0.32.2. That is what the user asked for, and
it costs bundle size in apps that use machines (all JS chunks, gzip, with `@sigil/vite`):

| App                | sigil interpreter | effect-machine |
| ------------------ | ----------------: | -------------: |
| dashboard          |           22.8 kB |        58.3 kB |
| notes              |           49.7 kB |        73.9 kB |
| effect-ui-kit      |           82.7 kB |       102.9 kB |
| react-kit          |           84.4 kB |       124.0 kB |
| todos (no machine) |           46.7 kB |        47.2 kB |

Where the dashboard's extra 35 kB goes: effect-machine's actor runtime, machine and transitions (about
13 kB), Effect `Schema` because states and events are Schemas (about 10 kB; the dashboard used no Schema
before), and the actor mailbox's `PubSub`, `Queue` and `Semaphore` (about 5 kB). An app that already uses
Schema and the router (notes) pays about 24 kB.

effect-machine's package.json has no `"sideEffects": false`, so Rolldown kept modules it never used, including
its test harness. `@sigil/vite` marks it side-effect free, which saves about 1.5 kB per app; the notes build
passes the full browser walkthrough with it. The flag belongs upstream.

## Route chunks: measured

The notes app splits each page into its own chunk with `Route.lazy`; todos and dashboard have one route each
and ship one chunk. [bench/chunks.ts](../bench/chunks.ts) builds notes twice, as written and with every page
imported eagerly, and loads both in headless Chrome (median of 7, JS bodies gzipped by the script):

| Build | Load                       |                  JS files |     JS gzip |       First render |
| ----- | -------------------------- | ------------------------: | ----------: | -----------------: |
| split | `/`                        |                         2 | **49.9 kB** |          **63 ms** |
| eager | `/`                        |                         1 |     68.7 kB |              73 ms |
| split | `/settings` (direct)       |                         4 |     72.3 kB |              85 ms |
| eager | `/settings` (direct)       |                         1 |     68.7 kB |              87 ms |
| split | hover, then click Settings | 2 chunks fetched on hover |             | click→render 58 ms |
| eager | hover, then click Settings |          nothing to fetch |             | click→render 61 ms |

- The home page downloads 27% less JS and renders about 10 ms sooner.
- Opening the heaviest page directly costs 3.6 kB more (chunk overhead, three extra requests); render time is the
  same.
- Navigating costs nothing extra: hovering the link fetches the page's chunk (and the shared chunk with
  effect-machine) 50 ms after the pointer arrives, so the click renders as fast as the eager build.

## Next obvious steps (not done)

1. **Hot module replacement for components.** Today an edited view reloads the page (state is lost). A
   `@sigil/vite` transform that wraps `component(...)` exports and swaps them in place, as solid-refresh does,
   would keep signals and router state across edits.
2. **Heap is still 2.4× vanilla** (5.3 vs 2.2 MB for 1k rows). The remaining cost is one owner + dispose closure
   per row, one `Computation` per binding (class, label), and three closures per signal. Next: rows without
   reactive bindings should not get an owner; a lighter computation class for leaf DOM bindings (no children,
   no context map).
3. **Event delegation** (one listener per event type at the mount root, as Solid does) would remove
   `addEventListener` per element, but changes `currentTarget` and needs a delegation root for every host
   mount (islands, portals). Measure before adopting.
4. **Template cloning** (`cloneNode` of a static row skeleton) is what makes vanilla 15% faster on create. It
   needs either a compiler or cached tagged templates (see [solid-and-atom.md](research/solid-and-atom.md) §4
   ideas 5–6).
