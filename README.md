# sigil

A proof-of-concept Effect frontend framework:

- **Fine-grained signals, no virtual DOM.** A binding updates one text node or attribute.
- **Statecharts for component behaviour**, split from markup like zag-js / Ark UI: a machine plus `connect`
  that returns prop bags. Effects belong to a state and are interrupted when it is left.
- **A TanStack-style router on Effect's HttpRouter matcher**: a route tree with layouts and `<Outlet/>`,
  `beforeLoad` as middleware, loaders in parallel, Schema-typed params and search, intent preloading,
  stale-while-revalidate caching and pending UI, every navigation one interruptible fiber.
- **Effect for everything async**: loaders, guards, actions and machine effects are Effects with typed errors,
  services from one Layer, and cancellation by fiber interruption.

- **Rendering is a port.** Views are host-independent; hosts exist for the DOM, strings/trees (SSR) and the
  terminal, and bindings let React and effect/ui drive the same machines. The default syntax is a typed builder
  (`h.ul(h.li(...))`, where `ul` only accepts `li`); JSX is optional (`@sigil/jsx`).

```ts
const counter = signal(0)
h.button(
  { onClick: () => counter.update((n) => n + 1) },
  "clicked ",
  counter,
  " times",
)

const api = Dialog.connect(useMachine(Dialog.machine, { modal: true }))
h.button({ bind: api.trigger }, "Open")
h.div({ bind: api.content }, "…")

export const noteRoute = Route.make(notesRoute, {
  path: ":id",
  params: { id: Schema.NumberFromString },
  loader: ({ params }) => Notes.use((notes) => notes.get(params.id)),
  component: Route.lazy(() => import("./pages/NotePage.tsx")),
})
```

## Read

- [docs/guide/](docs/guide/README.md): one short page per concept, with snippets that run as tests.
- [docs/glossary.md](docs/glossary.md): the words sigil uses, in code and docs.
- [docs/design.md](docs/design.md): how it works, the navigation lifecycle, the defaults, next steps.
- [docs/comparison.md](docs/comparison.md): charts of what comes from Effect UI, TanStack Router, Solid,
  Effect Atom, zag-js and others.
- [docs/adapters/](docs/adapters/README.md): renderers and bindings, with a comparison matrix.
- [docs/styling.md](docs/styling.md): the examples' design system (`@sigil/design`, yumcss), build-time CSS,
  the terminal backend, sizes.
- [docs/vs-effect-ui.md](docs/vs-effect-ui.md): sigil and effect/ui measured on the same apps.
- [docs/performance.md](docs/performance.md): DOM and bundle benchmarks, what was optimised.
- [docs/findings.md](docs/findings.md): running log of what we learned.
- [docs/research/](docs/research/): the research behind it, with source references.

## Layout

| Path                         | What                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `packages/sigil/src/signal`  | signal graph, owners, context; `resource`, `action`, `fork` (Effect ↔ owner) |
| `packages/sigil/src/dom`     | JSX runtime, regions, `For`, `Show`, `bind`, `render`, `useMachine`          |
| `packages/sigil/src/machine` | statechart interpreter, state Scopes, `anatomy`                              |
| `packages/sigil/src/router`  | `Route`, `Router`, `History`, `Link`, `Outlet`, `useMatch`                   |
| `packages/kit/src`           | `Dialog`, `Tabs` machines + `connect`                                        |
| `packages/design/src`        | the examples' yumcss preset, `css`, the Vite plugin and the terminal backend |
| `examples/notes`             | the demo app                                                                 |

## Run

```sh
nix develop -c pnpm install
nix develop -c pnpm dev      # the notes example
nix develop -c pnpm test     # vitest + happy-dom
nix develop -c pnpm check    # build, tsc (Effect diagnostics), oxlint, prettier
nix develop -c pnpm bench    # sigil signals vs effect Atom
# DOM bench vs vanilla and React: see docs/performance.md
```
