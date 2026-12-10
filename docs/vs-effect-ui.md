# sigil vs effect/ui

The same apps, written idiomatically in sigil and in effect/ui (`effect/ui` from effect 4.2.0), measured the
same way. Every number below comes from a script in [bench/](../bench) that you can rerun. Measured
2026-12-10 on one machine: AMD Ryzen 5 3600 (12 threads), 62 GB RAM, headless Chrome 158, Node 26.13. The
machine was shared with other work, so treat differences under ~10% as noise.

## Summary

| Aspect                                            | sigil                       | effect/ui                             | Winner        | How measured                                                                             |
| ------------------------------------------------- | --------------------------- | ------------------------------------- | ------------- | ---------------------------------------------------------------------------------------- |
| DOM writes for one counter click                  | 1 text node                 | 1 text node                           | tie           | [granularity.ts](../bench/vs/granularity.ts)                                             |
| User code re-run for one click                    | 1 bound accessor            | 1 to 4 `view`s, plus a 1000-item list | sigil         | [granularity.ts](../bench/vs/granularity.ts)                                             |
| Click, counter beside 1000 items in one component | 0.03 ms                     | 0.16 ms (0.04 ms with `h.lazy`)       | sigil         | [granularity.ts](../bench/vs/granularity.ts)                                             |
| js-framework-benchmark, 1k rows                   | faster on 6 of 9 operations | faster on create 10k, append, clear   | sigil, mostly | [run.ts](../bench/run.ts), [effectui.ts](../bench/dom/src/effectui.ts)                   |
| Heap after 1k jfb rows                            | 4.9 MB                      | 4.3 MB                                | effect/ui     | [run.ts](../bench/run.ts)                                                                |
| Heap per bound text node (10 000 nodes)           | ~640 B                      | ~280 B                                | effect/ui     | [granularity.ts](../bench/vs/granularity.ts)                                             |
| Bundle, counter app (min+gzip)                    | 2.6 kB                      | 56.7 kB                               | sigil         | [measure.ts](../bench/size/measure.ts) `--app`                                           |
| Cold first render, counter                        | 17 ms                       | 47 ms                                 | sigil         | [startup.ts](../bench/vs/startup.ts)                                                     |
| Cold first render, 1000 rows                      | 45 ms                       | 65 ms                                 | sigil         | [startup.ts](../bench/vs/startup.ts)                                                     |
| Code for the list + form app                      | 60 lines, 380 tokens        | 78 lines, 609 tokens                  | sigil         | [ceremony.ts](../bench/vs/ceremony.ts)                                                   |
| Type checks: content model (`div` in `ul`)        | caught                      | not caught                            | sigil         | [types.ts](../bench/vs/types.ts)                                                         |
| Type checks: missing service at mount             | not caught                  | caught                                | effect/ui     | [types.ts](../bench/vs/types.ts)                                                         |
| Type checks: void children, event payloads        | caught                      | caught                                | tie           | [types.ts](../bench/vs/types.ts)                                                         |
| Server render of the 1000-item page               | 0.75 ms                     | 0.55 ms                               | effect/ui     | [ssr.ts](../bench/vs/ssr.ts)                                                             |
| SSR with hydration                                | `renderToString` only       | state transfer, hydration, prerender  | effect/ui     | reading the APIs                                                                         |
| Server-sent events into one text node             | `sse(url, Schema)` signal   | via `AtomHttpApi` / stream queries    | sigil         | [sse.test.ts](../packages/sigil/test/sse.test.ts), [sse-check.ts](../bench/sse-check.ts) |

In one sentence: both frameworks write only the changed text node to the DOM; sigil gets there by running one
function, effect/ui by re-running whole `view`s and diffing, which costs CPU in proportion to what those views
build. effect/ui is leaner per dynamic node, renders HTML faster on the server, has hydration, and checks
services at compile time. sigil ships ~20× less JavaScript, starts faster, and needs less code.

## Rerun

```sh
cd bench/dom && nix develop ../.. -c pnpm exec vite build
nix develop ../.. -c pnpm exec vite preview --port 4173      # in its own terminal; stop with pkill -f "[p]ort 4173"
nix develop -c node bench/run.ts --impls=vanilla,sigil,effectui,react --runs=15
nix develop -c node bench/vs/granularity.ts --runs=31
nix develop -c node bench/vs/startup.ts --runs=15
nix develop -c node bench/size/measure.ts [--app] ../vs/counter.sigil.ts ../vs/counter.effectui.ts ../vs/todo.sigil.ts ../vs/todo.effectui.ts
nix develop -c node bench/vs/ceremony.ts
nix develop -c node --conditions=production bench/vs/ssr.ts --runs=200
```

`bench/dom` is a Vite production build (effect/ui's development checks are compiled out; checked by grepping
the bundle). Each framework is its own chunk, loaded by `?impl=` ([main.ts](../bench/dom/src/main.ts)) or by
`?app=` on [vs.html](../bench/dom/vs.html) ([vs.ts](../bench/dom/src/vs.ts)).

## 1. Update granularity

The page, built twice ([granularity.sigil.ts](../bench/vs/granularity.sigil.ts),
[granularity.effectui.ts](../bench/vs/granularity.effectui.ts)): a header, a `ul` of 1000 static items, and a
counter (`span#count` + `button#inc`) two components below the page. Shapes:

- **nested**: the counter owns its count (local Model in effect/ui, a local signal in sigil).
- **lifted**: the page owns the count and passes it down two levels (props + `onEmit` in effect/ui, the signal
  itself in sigil).
- **same**: the list and the counter are one component.
- **-lazy**: the effect/ui list is wrapped in `h.lazy(StaticList, items)`, the guide's way to skip unchanged
  subtrees. sigil has no equivalent and needs none; its rows are the same code.
- **rows**: 1000 `Row` child components; the click changes the label prop of row 500.

The driver clicks `#inc` with `button.click()`, waits one microtask (effect/ui flushes on a microtask; sigil
writes synchronously), and forces layout. A MutationObserver on `#app` records everything. Each `view` call in
effect/ui and each bound accessor or component body in sigil bumps a counter.

| shape       | framework | mutation records for 1 click        | DOM nodes touched | functions re-run for 1 click                 |
| ----------- | --------- | ----------------------------------- | ----------------: | -------------------------------------------- |
| nested      | sigil     | characterData on text in span#count |                 1 | count text ×1                                |
| nested      | effect/ui | characterData on text in span#count |                 1 | Counter ×1                                   |
| lifted      | sigil     | characterData on text in span#count |                 1 | count text ×1                                |
| lifted      | effect/ui | characterData on text in span#count |                 1 | Page ×1, StaticList ×1, Panel ×1, Counter ×1 |
| lifted-lazy | effect/ui | characterData on text in span#count |                 1 | Page ×1, Panel ×1, Counter ×1                |
| same        | sigil     | characterData on text in span#count |                 1 | count text ×1                                |
| same        | effect/ui | characterData on text in span#count |                 1 | Page ×1, StaticList ×1                       |
| same-lazy   | effect/ui | characterData on text in span#count |                 1 | Page ×1                                      |
| rows        | sigil     | characterData on text in li         |                 1 | row text ×1                                  |
| rows        | effect/ui | characterData on text in li         |                 1 | Page ×1, Row ×1                              |

sigil's rows for `lifted-lazy` and `same-lazy` are identical to `lifted` and `same`. **So "only the part with
the signal gets updated in the DOM" holds for both.** effect/ui's keyed diff ends in one `setText`; it never
rewrites the 1000 items. The difference is the work before the write: a re-run `StaticList` rebuilds 1000 `li`
view nodes and the diff walks them, and in `rows` the page rebuilds 1000 child nodes and compares their props.

| shape       | framework | 1 click (ms) | 100 clicks, one flush each (ms) | 100 clicks in one task (ms) |
| ----------- | --------- | -----------: | ------------------------------: | --------------------------: |
| nested      | sigil     |        0.030 |                             3.3 |                         0.7 |
| nested      | effect/ui |        0.050 |                             4.6 |                         1.1 |
| lifted      | sigil     |        0.030 |                             3.1 |                         0.8 |
| lifted      | effect/ui |        0.190 |                            18.0 |                        16.0 |
| lifted-lazy | effect/ui |        0.060 |                             4.5 |                         2.0 |
| same        | sigil     |        0.030 |                             3.1 |                         0.7 |
| same        | effect/ui |        0.160 |                            15.5 |                         1.3 |
| same-lazy   | effect/ui |        0.040 |                             4.3 |                         1.0 |
| rows        | sigil     |        0.320 |                            37.4 |                         1.2 |
| rows        | effect/ui |        0.500 |                            52.6 |                         2.5 |

"1 click" is the median of 31 samples of 10 clicks each, each click followed by its flush and a forced layout
(`performance.now()` is coarsened to 0.1 ms, so single clicks can't be timed). "One flush each" is 100 such
clicks in a row; "in one task" is 100 clicks, then one flush. The 100-click runs re-ran exactly 100× each
function listed in the first table.

- With the counter in its own component (`nested`), effect/ui costs ~1.5× sigil: both are tiny.
- When the counter's component also builds the list (`same`) or the count is lifted above it (`lifted`),
  effect/ui is 5–6× slower per click. `h.lazy` brings it back to within 1.3–2×.
- **Batching is effect/ui's strength:** 100 clicks in one task render once in `same` (1.3 ms instead of 15.5).
  In `lifted` they don't batch (16.0 ms): before a message reaches a child, effect/ui renders its dirty
  ancestors first (`renderAbove` in `effect/src/ui/internal/kernel.ts`), so every click re-renders the page.
  sigil has no batching for separate events either, but each one is a single text write.
- `rows` includes a full browser layout of 1000 rows per click, which dominates both.

## 2. js-framework-benchmark

[effectui.ts](../bench/dom/src/effectui.ts) is the idiomatic version per the guides: one component, the rows
in a Schema Model, one message per button, rows built with `h.lazy(RowView, row, selected)` and keyed with
`.key(id)` (the example in `View.ts`). Each operation calls `root.send` and the timed span ends after the
microtask flush and a forced layout ([run.ts](../bench/run.ts) awaits operations that return a promise).
Median of 15, GC before each sample.

| operation (ms)        | vanilla |  sigil | effect/ui | React 19 |
| --------------------- | ------: | -----: | --------: | -------: |
| create 1k rows        |    39.0 |   42.7 |      54.1 |     47.6 |
| replace 1k rows       |    41.4 |   46.5 |      51.1 |     53.0 |
| update every 10th     |     9.9 |    9.9 |      14.3 |     11.6 |
| select row            |     0.1 |    0.1 |       1.0 |      0.8 |
| swap rows             |     3.6 |    4.0 |       5.2 |     40.5 |
| remove row            |     3.5 |    4.0 |       5.1 |      4.5 |
| create 10k rows       |   397.7 |  477.7 |     460.9 |    597.3 |
| append 1k to 1k       |    44.1 |   58.4 |      52.2 |     52.4 |
| clear 1k rows         |     3.4 |    5.1 |       3.6 |      8.7 |
| heap after 1k rows    |  1.7 MB | 4.9 MB |    4.3 MB |   4.7 MB |
| DOM nodes for 1k rows |  10 000 | 10 004 |    10 000 |   10 000 |
| node moves for a swap |       4 |      4 |         4 |    1 994 |

effect/ui is the faster of the two on create 10k, append and clear, and uses less heap. sigil is faster on
the rest, most clearly on select (0.1 vs 1.0 ms: `selector` touches two rows, effect/ui re-runs the view and
compares 1000 `h.lazy` arguments) and update (9.9 vs 14.3 ms). Both move only 4 nodes on a swap (both use a
longest-increasing-subsequence diff). Create, replace and append move by a few ms between
runs; select, update, swap and the heap are stable.

## 3. Bundle size

Each app built alone by Vite 8 with `@sigil/vite` ([measure.ts](../bench/size/measure.ts)). The default library
build only strips whitespace from ES output, so `--app` builds the same entry as an application, which is what
a user ships.

| app (source)               | sigil min | sigil gzip | effect/ui min | effect/ui gzip |
| -------------------------- | --------: | ---------: | ------------: | -------------: |
| counter, `--app`           |    6.5 kB |     2.6 kB |      163.8 kB |        56.7 kB |
| list + form, `--app`       |    8.5 kB |     3.5 kB |      167.1 kB |        57.8 kB |
| counter, library build     |    8.6 kB |     3.0 kB |      218.7 kB |        64.0 kB |
| list + form, library build |   11.4 kB |     4.0 kB |      223.1 kB |        65.3 kB |

Sources: [counter.sigil.ts](../bench/vs/counter.sigil.ts), [counter.effectui.ts](../bench/vs/counter.effectui.ts),
[todo.sigil.ts](../bench/vs/todo.sigil.ts), [todo.effectui.ts](../bench/vs/todo.effectui.ts). effect/ui's floor
is the Effect runtime, Schema (every Model and message is one) and its renderer. A sigil app that uses Effect
services, the router or machines pays much of that too (37 kB for a routed app, see
[performance.md](performance.md)); these two apps don't need them in sigil and can't avoid them in effect/ui.

## 4. Startup

[startup.ts](../bench/vs/startup.ts): a fresh browser context per sample (no HTTP or code cache), served by
`vite preview`. "First render" is when the app's content is in the DOM (a MutationObserver in the page's HTML
sets `window.firstRender`); "first paint" is the first contentful paint. Median of 15.

| page                   | first render (ms) | first paint (ms) | first render, CPU ×4 (ms) | first paint, CPU ×4 (ms) | JS loaded |
| ---------------------- | ----------------: | ---------------: | ------------------------: | -----------------------: | --------: |
| counter, sigil         |              16.8 |               32 |                      41.6 |                       80 |   12.0 kB |
| counter, effect/ui     |              46.6 |               52 |                     142.5 |                      156 |  175.6 kB |
| list + form, sigil     |              17.1 |               32 |                      45.8 |                       88 |   12.5 kB |
| list + form, effect/ui |              46.7 |               56 |                     141.5 |                      156 |  176.5 kB |
| 1000 rows, vanilla     |              22.8 |               80 |                      65.5 |                      288 |    4.8 kB |
| 1000 rows, sigil       |              45.2 |              104 |                     142.1 |                      340 |   13.0 kB |
| 1000 rows, effect/ui   |              64.9 |              116 |                     213.9 |                      396 |  177.2 kB |
| 1000 rows, React 19    |              67.7 |              120 |                     228.6 |                      416 |  218.3 kB |

"JS loaded" is the decoded (uncompressed) size of every script the page fetched, from Resource Timing, over
localhost. effect/ui's extra 30 ms on the counter is most likely parsing and running ~165 kB more JavaScript (not
profiled); on a real network the download adds to it.

## 5. Code size and ceremony

[ceremony.ts](../bench/vs/ceremony.ts) counts the four app sources above, formatted by the repo's prettier.
Lines are non-blank lines outside comments; tokens are identifiers, literals, operators and punctuation.

| app         | framework | lines | tokens | non-space chars |
| ----------- | --------- | ----: | -----: | --------------: |
| counter     | sigil     |     7 |     61 |             198 |
| counter     | effect/ui |    22 |    182 |             575 |
| list + form | sigil     |    60 |    380 |            1003 |
| list + form | effect/ui |    78 |    609 |            1672 |

effect/ui asks for a Schema for the Model and one for the messages, an `update` handler per message, and a
mount Layer. That is ceremony for a counter, and it buys things sigil doesn't have: every state change is a
named, serialisable message (message log, devtools, `Story.check`, SSR state), and the Model can be dehydrated.
sigil's version is shorter because state is plain signals mutated in handlers.

## 6. Type safety

[types.ts](../bench/vs/types.ts) holds the probes. A caught mistake carries `@ts-expect-error`; an uncaught one
is a line that compiles. `tsc --noEmit` passing proves both.

| mistake                                        | sigil                                     | effect/ui                                        |
| ---------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| `div` inside `ul`                              | caught (`ul` takes only `li`)             | compiles                                         |
| text inside `input`                            | caught                                    | caught (void element)                            |
| wrong event payload (`key` on a click)         | caught (typed DOM event, `currentTarget`) | caught (typed payload: `value`, `key`, `fields`) |
| a message the component doesn't have           | n/a (handlers are functions)              | caught                                           |
| attribute the element lacks (`href` on button) | caught                                    | caught for shorthands; `.attr()` is untyped      |
| service never provided, at mount               | compiles, fails at runtime                | caught: the mount Layer still requires it        |

sigil's `render` takes the requirements as a free type parameter and views don't carry them, so a missing
service is only found when the view is built. effect/ui threads requirements from each child up to the mount.

## 7. Other measurements

**Memory per bound text node.** 10 000 `span`s whose text can change: a signal each in sigil, a Model array of
10 000 strings in effect/ui. JS heap retained after mount (GC before and after, median of 5): sigil 6.36 MB
(~640 B per node: a signal and the computation that writes the text), effect/ui 2.82 MB (~280 B: the retained view node).
The page with 1000 static items retains 0.10 MB in sigil (static nodes keep nothing) and 0.43 MB in effect/ui
(the last view tree is kept for the next diff). From [granularity.ts](../bench/vs/granularity.ts).

**Parent prop change.** The `rows` shape above: the page changes one of 1000 child props. effect/ui re-runs the
page `view`, compares 1000 props shallowly and re-runs one `Row`: 0.50 ms per click; sigil writes one text
node: 0.32 ms. Both include a layout of 1000 rows.

**Keyed moves.** Swap of rows 2 and 999: 4 node moves in both (React: 1 994). From the jfb table.

**Server rendering.** [ssr.ts](../bench/vs/ssr.ts) renders the `same` page to HTML in Node (effect/ui with the
`production` condition, so its development checks are off): effect/ui `HtmlServer.renderToHtml` 0.55 ms, sigil
`renderToString` 0.75 ms (median of 200, ~17 kB of HTML each). Beyond speed, effect/ui has a whole SSR story:
per-request query cache with a time budget, serialised state, `HtmlHydrate.hydrate` adopting the server's
nodes, status codes and redirects from routes, and Vite prerendering. sigil has only `renderToString`: no
hydration, no state transfer; a client mount re-renders from scratch.

## Caveats

- One machine, one Chrome, headless; medians, no confidence intervals. The machine was busy with other work.
- effect/ui renders on a microtask and sigil synchronously. Timings include that one microtask for effect/ui;
  that is the real cost a user sees, but it also means effect/ui batches synchronous bursts and sigil doesn't
  need to.
- bench/dom builds every implementation with the same plain Vite config (no `@sigil/vite`), as before.
- effect/ui is marked unstable and moves fast; 4.2.0 is the version measured.
- "Idiomatic" is a judgement. effect/ui code follows its `ai-docs` guides (`h.lazy` for big lists, state in the
  component that owns it, events up through `onEmit`). The `-lazy` rows show what the optimisation buys.

## Server-sent events

`sigil/sse` ([sse.ts](../packages/sigil/src/sse/sse.ts)) turns a server-sent event stream into a signal:

```ts
const price = sse("/api/quotes", QuoteUpdate) // Accessor<AsyncResult<QuoteUpdate, SchemaError>>
h.td(() => AsyncResult.getOrElse(price(), () => "…"))
```

It is built on Effect's `HttpClient` and `Sse` parser, not on the browser's `EventSource`: each `data:` field is
JSON-decoded with a Schema (a bad event is a typed `Failure`, not retried), the connection is a fiber the
owner interrupts, it reconnects with `Last-Event-ID` after the server's `retry:` delay, and it runs in Node and
in tests through any `HttpClient` layer. `events(url, schema)` gives the same as an Effect `Stream`.

Measured:

- **Only the bound node changes.** [sse.test.ts](../packages/sigil/test/sse.test.ts) renders a heading, 50
  static rows and one price; two events produce exactly two `characterData` records on the same text node.
- **In the browser**, the dashboard example receives prices from a real SSE endpoint on the Vite server
  ([quotesServer.ts](../examples/dashboard/src/quotesServer.ts)). [sse-check.ts](../bench/sse-check.ts): 13
  events in 1.5 s, 39 DOM mutations (3 per event: two text nodes and one class), one open connection while
  `Live`, the connection closed on `Pause` (0 mutations while paused) and a new one on `Resume`. The stream is
  work owned by the connection machine's `Live` state, so nothing else tracks it.
- **Reconnection** is tested with `TestClock`: after a `retry: 3000` and a closed body, no reconnect at 2999 ms,
  a new request at 3000 ms carrying `last-event-id: 7`.

effect/ui and Effect Atom: Effect Atom reaches SSE through `AtomHttpApi`, which passes `sseOptions` to an
`HttpApi` client endpoint that streams events, and effect/ui can consume a Stream in a stream query. Both need
an `HttpApi` definition or a hand-written Stream; neither has a one-line URL-to-value helper, and a change
still re-runs the reading component's `view` (§1). This was read in the source
(`reactivity/AtomHttpApi.ts`), not benchmarked.

**Finding in Effect itself:** `Sse.decode`, `decodeSchema` and `decodeDataSchema` surface a `retry:` line as a
stream failure. By the SSE spec, `retry:` only sets the reconnection delay; servers commonly send it first, so a
consumer built on those channels drops the connection after the first event. That is what the dashboard did
until `sigil/sse` switched to `Sse.makeParser`. Worth reporting upstream.
