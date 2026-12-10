# Views

The default syntax is the `h` builder: one typed function per HTML element. A function prop or a function
child is reactive and updates one attribute or one text node.

```ts snippets/views.test.ts
    h.button(
      {
        class: () => (count() > 2 ? "hot" : "cold"),
        onClick: () => count.update((n) => n + 1),
      },
      "clicked ",
      count,
      " times",
    ),
```

Write `count` or `() => count() * 2`. `count()` reads once.

## Typed children

Each view carries its root tag, and the builder knows the HTML **content model**. JSX cannot express this:
every JSX expression has the one type `JSX.Element`.

```ts snippets/views.test.ts
const Item = component((props: { readonly label: string }) => h.li(props.label))

const list: View<"ul"> = h.ul(Item({ label: "a" }), h.li("b"))
// @ts-expect-error a list holds only `li`
h.ul(h.div("c"))
// @ts-expect-error `input` has no children
h.input({ type: "text" }, "d")
```

A **component** runs when its view is built, under the owner that inserts it, so it can inject values and start
machines. It keeps the tag of what it returns, so `Item` fits in a `ul`. A component without props is called
with no argument: `Outlet()`.

## Show and For

```ts snippets/views.test.ts
    Show({
      when: () => todos().length > 0,
      fallback: h.p("nothing to do"),
      children: h.ul(
        For({
          each: todos,
          key: (todo) => todo.id,
          children: (todo) => h.li(todo.title),
        }),
      ),
    }),
```

`For` keeps each row's nodes and owner while its key stays in the list, and moves only the rows that changed
position.
