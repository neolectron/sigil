# Hosts

A view does not know where it renders. A **host** builds and updates the real nodes; the DOM is one host
among several.

```ts snippets/hosts.test.ts
const Card = (title: string) =>
  h.article({ class: "card" }, h.h2(title), h.p("Same view, any host."))
```

```ts snippets/hosts.test.ts
expect(yield * renderToString(Card("Hosts"))).toBe(
  '<article class="card"><h2>Hosts</h2><p>Same view, any host.</p></article>',
)
```

```ts snippets/hosts.test.ts
const title = signal("first")
const root = yield * renderTree(h.h1(title))

title.set("second")

expect(textOf(root)).toBe("second")
```

| Host                        | Package                              | Render with                       |
| --------------------------- | ------------------------------------ | --------------------------------- |
| DOM                         | `sigil/dom`                          | `render` (Effect), `renderUnsafe` |
| in-memory tree, HTML string | `sigil/tree`                         | `renderTree`, `renderToString`    |
| terminal                    | `@sigil/terminal`                    | `renderTerminal` (Effect)         |
| your own                    | implement `Host` (eleven operations) | `mount(host, view, container)`    |

Functions ending in `Unsafe` (`renderUnsafe`, `renderTreeUnsafe`) run outside Effect, return a `dispose`, and
accept only views that need no service. The others are Effects that require the view's services and
dispose it when their Scope closes; `renderToString` renders once and disposes at once.
