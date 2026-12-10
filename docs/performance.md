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

## Next obvious steps (not done)

1. **Schema is 12 kB of the router.** Search and params decoding use `Schema.decodeUnknownOption` per field.
   Apps that already use Schema pay nothing extra, but a router without Schema-typed search would not need it.
   Option: accept any Standard Schema, so a lighter validator works too.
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
