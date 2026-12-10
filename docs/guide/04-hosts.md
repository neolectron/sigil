# Hosts

A view does not know where it renders. A **host** builds and updates the real nodes; the DOM is one host
among several.

```ts snippets/hosts.test.ts
const Card = (title: string) =>
  h.article({ class: "card" }, h.h2(title), h.p("Same view, any host."))

it("one view renders to a string", () => {
  expect(renderToString(Card("Hosts"))).toBe(
    '<article class="card"><h2>Hosts</h2><p>Same view, any host.</p></article>',
  )
})
```

```ts snippets/hosts.test.ts
const title = signal("first")
const { root, dispose } = renderTreeUnsafe(h.h1(title))

title.set("second")

expect(textOf(root)).toBe("second")
dispose()
```

| Host                        | Package                              | Render with                          |
| --------------------------- | ------------------------------------ | ------------------------------------ |
| DOM                         | `sigil/dom`                          | `render` (Effect), `renderUnsafe`    |
| in-memory tree, HTML string | `sigil/tree`                         | `renderTreeUnsafe`, `renderToString` |
| terminal                    | `@sigil/terminal`                    | `renderTerminal` (Effect)            |
| your own                    | implement `Host` (eleven operations) | `mount(host, view, container)`       |

Functions ending in `Unsafe` run outside Effect and return a `dispose`; the others are scoped Effects.
