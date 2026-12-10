# Developer experience: sigil, effect/ui, TanStack Router + React, Solid 2

Good DX is a short, readable feedback loop: an edit shows up fast, a mistake is caught early with a message that
names the fix, and behaviour can be observed and tested without clicking through a browser. That is what lets
anyone change something, check it and iterate. The visual version with charts is
[dx.html](dx.html); both come from [results.json](../scripts/dx/results.json), written by the scripts in
[scripts/dx/](../scripts/dx).

Stacks: sigil (this repo), `effect/ui` from effect 4.2.0, TanStack Router 1.171 + React 19, Solid 2.0.5 +
@solidjs/router 2.0.1. Measured 2026-12-10 on an AMD Ryzen 5 3600, Node 26.13, headless Chrome, on a machine
shared with other work (timings ±15%).

## What was measured

The same small app in each stack ([scripts/dx/apps/](../scripts/dx/apps)): a root layout with a link, a
`/notes/:id` route whose loader returns a note, and a page that shows the title, a counter and a dialog. Each
app type-checks with TypeScript 7 and runs under Vite 8.

| Script                                           | Measures                                                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [measure.ts](../scripts/dx/measure.ts)           | runtime exports, framework names used, tsc time, the six mistakes                                        |
| [probes/](../scripts/dx/probes)                  | one file per mistake per stack for tsc; [probes/runtime/](../scripts/dx/probes/runtime) for the rest     |
| [hmr.ts](../scripts/dx/hmr.ts)                   | edits the page component in a running dev server and watches headless Chrome: reload or swap, state kept |
| [render.ts](../scripts/dx/render.ts) (`pnpm dx`) | writes `docs/dx.html` from `results.json`                                                                |

Rows marked _(not measured)_ were read from docs and package contents.

## Scores

| Aspect                                | sigil                                                                  | effect/ui                                     | TanStack + React                                   | Solid 2                                         |
| ------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| Scaffold _(not measured)_             | none: copy `examples/notes`                                            | none documented: copy fixtures                | upstream CLI (`create-tsrouter-app`)               | upstream CLI (`npm create solid`)               |
| HMR, edit the page component          | full reload, counter lost                                              | full reload, counter lost                     | full reload, counter lost¹                         | hot swap, no reload, counter lost               |
| Edit to visible update                | 180 ms                                                                 | 215 ms                                        | 154 ms                                             | 73 ms                                           |
| Type-check the app                    | 334 ms                                                                 | 344 ms                                        | 214 ms                                             | 186 ms                                          |
| Framework names imported              | 13                                                                     | 14                                            | 10                                                 | 7                                               |
| Devtools _(not measured)_             | none                                                                   | `@effect/ui-devtools` + MCP                   | React DevTools, router devtools                    | devtools hook, coded diagnostics with doc links |
| Test without a DOM _(not measured)_   | signals, `simulate`, tree host, memory history, `TestClock` in loaders | `Story` drives `update`; `TestClock` in Plays | `router.load()` without a DOM; components need one | `createRoot` for signals; components need a DOM |
| Runtime exports to know               | 72                                                                     | 641                                           | 149                                                | 288                                             |
| Mistakes caught before runtime (of 6) | 5                                                                      | 3 (+2 impossible by design)                   | 2 (+1 impossible)                                  | 2                                               |
| Mistakes that fail silently (of 6)    | 1                                                                      | 1                                             | 2                                                  | 2                                               |
| Messages that name the fix            | 3 of 5                                                                 | 2 of 3                                        | 2 of 3                                             | 4 of 4, and links docs                          |

¹ `@vitejs/plugin-react` (Fast Refresh) is not installed in this repo. With it React keeps component state; that
was not measured. Solid's hot swap fell back to a full reload while the page imported `paths` from the router
module (an import cycle); the measured app reads `useParams<{ id: string }>()` instead.

Exports count each runtime name, with namespaces such as `Route.*` expanded one level.

Reading the table:

- **sigil is worse on the edit loop.** It has no scaffold and no HMR: every component edit reloads the page and
  loses state, like effect/ui. Solid is the only stack that swaps a component without a reload. sigil has no
  devtools at all.
- **sigil's tsc time is the highest with effect/ui** (both pull Effect's types); React and Solid check in about
  60% of the time. Effect's language-service plugin was off for every stack, so this is the type cost alone.
- **Testing** is where Effect-based stacks lead: loaders and machine work are Effects, so `TestClock` moves
  time, and machines are tested with `simulate` without rendering. effect/ui goes furthest (`Story.explore`
  checks every order of messages).
- **Observability is sigil's biggest gap.** Without devtools, the owner tree, live signals, actor states and
  navigations can only be seen by adding logs. effect/ui records every message with its cause and exposes the
  log over MCP; that is what makes a change quick to verify.

## Six mistakes

Each mistake is written once per stack; tsc runs on [probes/<stack>/](../scripts/dx/probes) and the runtime
ones run under vitest + happy-dom ([probes/runtime/](../scripts/dx/probes/runtime), `vitest --config
scripts/dx/vitest.config.ts`). "Names the fix" means the message says what to write instead.

| Mistake                           | sigil                            | effect/ui                                  | TanStack + React                    | Solid 2                        |
| --------------------------------- | -------------------------------- | ------------------------------------------ | ----------------------------------- | ------------------------------ |
| Typo in a link's target route     | tsc, 62 chars, "Did you mean"    | tsc, 225 chars, "Did you mean"             | tsc, 116 chars, "Did you mean"      | tsc, 302 chars, "Did you mean" |
| Typo in a loader data field       | tsc, 103 chars                   | tsc, 121 chars                             | tsc, 103 chars                      | tsc, 103 chars                 |
| `div` inside `ul`                 | tsc, 315 chars, names `li`       | not caught                                 | silent                              | silent                         |
| Service / context not provided    | tsc, 525 chars, does not name it | tsc, 531 chars, does not name it           | silent: renders nothing             | runtime error, names the fix   |
| Route data read outside its route | tsc, 979 chars, does not name it | impossible: a page gets its route as props | error component: "Invariant failed" | silent: `undefined`            |
| Reactive value read once          | **silent**                       | impossible: `view` reruns                  | impossible: the component rerenders | dev warning with a doc link    |

"Reactive value read once" is writing `h.p(count())` (or `{count()}` in JSX) instead of `h.p(count)`: the
call reads the signal once while the view is built, so the text never updates.

Where sigil is worse:

- **The read-once mistake is silent.** `h.p(count())` shows the first value forever, with no warning. Solid
  detects the same mistake (`STRICT_READ_UNTRACKED`) and links a repair guide. This is the first mistake
  someone coming from React makes.
- **The two new type errors are long and do not name the fix.** A missing service ends in
  `Type 'Notes' is not assignable to type 'never'` after 525 characters of `Effect` signatures, the same shape
  as effect/ui's 531. Giving a page the wrong route's match prints both `MatchHandle` types in full (979
  characters) before the line that matters: the `data` types differ.

Where sigil is better: the content model catches `div` in `ul` at compile time (no other stack does), a missing
service and route data read outside its route are compile errors (a page only receives its own route's match,
and `render` and `Router.make` require every service the views, pages and loaders yield), and the API is the
smallest to learn (72 runtime exports vs 149–641).

## Next steps

Ordered by what the study says hurts most:

1. **Warn on a read-once signal** in a component body (dev only), as Solid does: a read with no observer while a
   component builds, skipping `peek` and `untrack`. Needs a dev flag in the signal core and care around `For`
   and the router, which read untracked on purpose.
2. **Shorter type errors that name the fix**: a branded requirement (as `renderUnsafe` already does with
   "needs `render` (a scoped Effect) to provide": `Notes`) at `Layer.launch`/`runFork` for a missing service,
   and a page/route mismatch that names both routes.
3. **Component HMR**: re-run a changed component under its owner, keeping signals created outside it and the
   router's matches; Solid shows it is possible with fine-grained reactivity.
4. **A devtools / MCP inspector**: the owner tree, live signals, actors and their states, the router's matches
   and navigations, readable from a tool the way `@effect/ui-devtools` exposes the message log.
5. **A scaffold** (`pnpm create sigil`) that writes the notes example's shape: `main.tsx`, `routes.tsx`, one page,
   the Vite plugin, `tsconfig.json` with the right options.
6. **Codes and doc links in error messages**, like Solid's `[STRICT_READ_UNTRACKED] … agent repair guide: …`.
