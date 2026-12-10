import { expect, it } from "vitest"
import { component, For, h, renderUnsafe, Show, type View } from "sigil/dom"
import { signal } from "sigil/signal"

it("the h builder, reactive props and text", () => {
  const count = signal(0)
  const container = document.createElement("div")

  renderUnsafe(
    h.button(
      {
        class: () => (count() > 2 ? "hot" : "cold"),
        onClick: () => count.update((n) => n + 1),
      },
      "clicked ",
      count,
      " times",
    ),
    container,
  )
  const button = container.querySelector("button")!
  button.click()
  button.click()
  button.click()

  expect(button.textContent).toBe("clicked 3 times")
  expect(button.className).toBe("hot")
})

it("children are typed by the HTML content model", () => {
  const Item = component((props: { readonly label: string }) =>
    h.li(props.label),
  )

  const list: View<"ul"> = h.ul(Item({ label: "a" }), h.li("b"))
  // @ts-expect-error a list holds only `li`
  h.ul(h.div("c"))
  // @ts-expect-error `input` has no children
  h.input({ type: "text" }, "d")

  const container = document.createElement("div")
  renderUnsafe(list, container)
  expect(container.querySelector("ul")!.outerHTML).toBe(
    "<ul><li>a</li><li>b</li></ul>",
  )
})

it("Show switches branches, For keeps rows by key", () => {
  const todos = signal([
    { id: 1, title: "write" },
    { id: 2, title: "ship" },
  ])
  const container = document.createElement("div")

  renderUnsafe(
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
    container,
  )
  const ship = container.querySelectorAll("li")[1]
  todos.update((all) => [...all].reverse())

  expect(container.querySelector("li")).toBe(ship)
  todos.set([])
  expect(container.textContent).toBe("nothing to do")
})
