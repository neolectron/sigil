# Developer experience: sigil, effect/ui, TanStack Router + React, Solid 2

How it feels to build with each stack, for a person at an editor and for an agent that reads docs and error
messages. The visual version, with charts and a filter by audience, is [dx.html](dx.html); both come from
[results.json](../scripts/dx/results.json), written by the scripts in [scripts/dx/](../scripts/dx).

Stacks: sigil (this repo), `effect/ui` from effect 4.2.0, TanStack Router 1.171 + React 19, Solid 2.0.5 +
@solidjs/router 2.0.1. Measured 2026-12-10 on an AMD Ryzen 5 3600, Node 26.13, headless Chrome, on a machine
shared with other work (timings ±15%).

## What was measured

The same small app in each stack ([scripts/dx/apps/](../scripts/dx/apps)): a root layout with a link, a
`/notes/:id` route whose loader returns a note, and a page that shows the title, a counter and a dialog. Each
app type-checks with TypeScript 7 and runs under Vite 8.

| Script                                           | Measures                                                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [measure.ts](../scripts/dx/measure.ts)           | agent docs in `node_modules`, runtime exports, app size, tsc time, the six mistakes                      |
| [probes/](../scripts/dx/probes)                  | one file per mistake per stack for tsc; [probes/runtime/](../scripts/dx/probes/runtime) for the rest     |
| [hmr.ts](../scripts/dx/hmr.ts)                   | edits the page component in a running dev server and watches headless Chrome: reload or swap, state kept |
| [render.ts](../scripts/dx/render.ts) (`pnpm dx`) | writes `docs/dx.html` from `results.json`                                                                |

Rows marked _(not measured)_ were read from docs and package contents.

## For a human

| Aspect                              | sigil                                                                  | effect/ui                                     | TanStack + React                                   | Solid 2                                         |
| ----------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| Scaffold _(not measured)_           | none: copy `examples/notes`                                            | none documented: copy fixtures                | upstream CLI (`create-tsrouter-app`)               | upstream CLI (`npm create solid`)               |
| HMR, edit the page component        | full reload, counter lost                                              | full reload, counter lost                     | full reload, counter lost¹                         | hot swap, no reload, counter lost               |
| Edit to visible update              | 180 ms                                                                 | 215 ms                                        | 154 ms                                             | 73 ms                                           |
| Type-check the app                  | 392 ms                                                                 | 414 ms                                        | 226 ms                                             | 206 ms                                          |
| Code for the app                    | 557 tokens, 4 files, 67 lines                                          | 1079 tokens, 5 files, 134 lines               | 461 tokens, 4 files, 70 lines                      | 433 tokens, 4 files, 54 lines                   |
| Framework names imported            | 14                                                                     | 14                                            | 10                                                 | 7                                               |
| Devtools _(not measured)_           | none                                                                   | `@effect/ui-devtools` + MCP                   | React DevTools, router devtools                    | devtools hook, coded diagnostics with doc links |
| Test without a DOM _(not measured)_ | signals, `simulate`, tree host, memory history, `TestClock` in loaders | `Story` drives `update`; `TestClock` in Plays | `router.load()` without a DOM; components need one | `createRoot` for signals; components need a DOM |

¹ `@vitejs/plugin-react` (Fast Refresh) is not installed in this repo. With it React keeps component state; that
was not measured. Solid's hot swap fell back to a full reload while the page imported `paths` from the router
module (an import cycle); the measured app reads `useParams<{ id: string }>()` instead.

Reading the table:

- **sigil is worse on the edit loop.** It has no scaffold and no HMR: every component edit reloads the page and
  loses state, like effect/ui. Solid is the only stack that swaps a component without a reload. sigil has no
  devtools at all.
- **sigil's tsc time is the highest with effect/ui** (both pull Effect's types); React and Solid check in about
  55% of the time. Effect's language-service plugin was off for every stack, so this is the type cost alone.
- **Code size**: Solid and React write this app in fewer tokens than sigil (part of it is the `Dialog.setup` +
  `connect` + `useMachine` wiring); effect/ui needs twice as much (Schemas for Model and messages, a
  `Query.Service`, an explicit route union and `match`). React and Solid use the native `<dialog>`, which has no
  focus trap or outside-click handling; sigil's and effect/ui's dialogs do.
- **Testing** is where Effect-based stacks lead: loaders and machine work are Effects, so `TestClock` moves
  time, and machines are tested with `simulate` without rendering. effect/ui goes furthest (`Story.explore`
  checks every order of messages).

## For an agent

| Aspect                             | sigil                     | effect/ui                   | TanStack + React              | Solid 2                                  |
| ---------------------------------- | ------------------------- | --------------------------- | ----------------------------- | ---------------------------------------- |
| Agent docs shipped in the package  | 2.0k tokens, 1 file (new) | 81k tokens, 107 files       | 42k tokens, 16 files (skills) | 55k tokens, 8 files (cheatsheet, skills) |
| Runtime exports to know            | 75                        | 641                         | 149                           | 288                                      |
| Mistakes caught by tsc (of 6)      | 3                         | 3 (+2 impossible by design) | 2 (+1 impossible)             | 2                                        |
| Mistakes that fail silently (of 6) | 1                         | 1                           | 2                             | 2                                        |
| Messages that name the fix         | 5 of 5                    | 2 of 3                      | 2 of 3                        | 4 of 4, and links docs                   |

Tokens are bytes / 4. Exports count each runtime name, with namespaces such as `Route.*` expanded one level.

### Six mistakes

Each mistake is written once per stack; tsc runs on [probes/<stack>/](../scripts/dx/probes) and the runtime
ones run under vitest + happy-dom ([probes/runtime/](../scripts/dx/probes/runtime), `vitest --config
scripts/dx/vitest.config.ts`). "Names the fix" means the message says what to write instead.

| Mistake                           | sigil                                   | effect/ui                                  | TanStack + React                    | Solid 2                        |
| --------------------------------- | --------------------------------------- | ------------------------------------------ | ----------------------------------- | ------------------------------ |
| Typo in a link's target route     | tsc, 62 chars, "Did you mean"           | tsc, 225 chars, "Did you mean"             | tsc, 116 chars, "Did you mean"      | tsc, 302 chars, "Did you mean" |
| Typo in a loader data field       | tsc, 103 chars                          | tsc, 121 chars                             | tsc, 103 chars                      | tsc, 103 chars                 |
| `div` inside `ul`                 | tsc, 292 chars, names `li`              | not caught                                 | silent                              | silent                         |
| Service / context not provided    | runtime error, names the fix            | tsc, 531 chars, does not name it           | silent: renders nothing             | runtime error, names the fix   |
| Route data read outside its route | logged error, names the fix, blank page | impossible: a page gets its route as props | error component: "Invariant failed" | silent: `undefined`            |
| Reactive value read once          | **silent**                              | impossible: `view` reruns                  | impossible: the component rerenders | dev warning with a doc link    |

Where sigil is worse for an agent:

- **The read-once mistake is silent.** `h.p(count())` or `{count()}` in JSX shows the first value forever, with no
  warning. Solid detects the same mistake (`STRICT_READ_UNTRACKED`) and links a repair guide written for agents.
  This is the mistake an agent coming from React makes first.
- **A render error inside a navigation leaves a blank page.** The `useMatch` message is now precise, but it is
  logged as `sigil navigation failed` and the route's `errorComponent` does not show it; TanStack shows its error
  component.
- **Missing services are a runtime error**, not a type error: effect/ui's `BrowserHost.mount` fails to type-check
  when a component's Layer is missing (with a long message that does not say which Layer).
- **2k tokens of agent docs against 42–81k** elsewhere. The upside: sigil's whole API fits in one page an agent
  reads in full, and it has the smallest surface to learn (75 runtime exports vs 149–641).

Where sigil is better: the content model catches `div` in `ul` at compile time (no other stack does), and every
sigil error message now names the fix.

## Fixes made in sigil

Each has a test; `pnpm test` runs both.

**1. Error messages that name the fix** ([components.ts](../packages/sigil/src/router/components.ts),
[effect.ts](../packages/sigil/src/signal/effect.ts), [core.ts](../packages/sigil/src/signal/core.ts); test:
[errors.test.tsx](../packages/sigil/test/errors.test.tsx)).

| Mistake                                                                  | Before                                              | After                                                                                                                                                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useMatch(route)` outside its route                                      | `useMatch: /notes/:id is not in the current branch` | `useMatch(/notes/:id): that route is not matched at "/". Call useMatch(route) only in the component of that route or of a route below it; elsewhere read useRouter().matches(), or pass the data down as a prop` |
| `useRouter`, `Link`, `Outlet`, `useMatch`, `usePending` without a router | `No value for sigil/Router`                         | `useRouter needs a router: render this component under <RouterView router={router} /> or <RouterProvider router={router}>`                                                                                       |
| `useService(Tag)` not provided                                           | `Service not found: dx/Notes`                       | `useService(dx/Notes): no such service. Provide its Layer to the Effect that calls render/mount, or pass it in Router.make({ services })`                                                                        |
| `inject(key)` without a provider                                         | `No value for Theme`                                | `inject(Theme): nothing provided it above this owner. Call provide(Theme, value) in a parent, or give it a default: injectionKey("Theme", value)`                                                                |

The test asserts each new message; it failed on the old messages before the change.

**2. An API page for agents** ([packages/sigil/AGENTS.md](../packages/sigil/AGENTS.md); test:
[agents.test.ts](../packages/sigil/test/agents.test.ts)). Before: sigil shipped no agent docs (0 tokens); an agent
had to find `docs/guide` in the repo. After: one 2k-token page with the eight rules that prevent most bugs
(accessors, not values; `useMatch` placement; services from one Layer), an import map, a routed page with data
and a dialog, route options, the error table and how to test. The test fails when a runtime export of any `sigil/*`
module or `@sigil/kit` is missing from the page (checked by removing `fromStream`), so it cannot drift.

## Next steps

Ordered by what the study says hurts most:

1. **Warn on a read-once signal** in a component body (dev only), as Solid does: a read with no observer while a
   component builds, skipping `peek` and `untrack`. Needs a dev flag in the signal core and care around
   `useMatch`/`For`, which read untracked on purpose.
2. **Render-time errors go to the route's `errorComponent`** instead of a blank page and a log line.
3. **Component HMR**: re-run a changed component under its owner, keeping signals created outside it and the
   router's matches; Solid shows it is possible with fine-grained reactivity.
4. **Typed services at the boundary**: carry a view's required services in its type so `render`/`mount` fails to
   compile without them, as effect/ui does, with a message that names the missing service.
5. **A devtools / MCP inspector**: the owner tree, live signals, actors and their states, the router's matches
   and navigations, exposed to an agent the way `@effect/ui-devtools` exposes the message log.
6. **A scaffold** (`pnpm create sigil`) that writes the notes example's shape: `main.tsx`, `routes.tsx`, one page,
   the Vite plugin, `tsconfig.json` with the right options.
7. **Codes and doc links in error messages**, like Solid's `[STRICT_READ_UNTRACKED] … agent repair guide: …`.
