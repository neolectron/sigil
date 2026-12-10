import { expect, it } from "vitest"
import { h } from "sigil/dom"
import { signal } from "sigil/signal"
import { renderToString, renderTreeUnsafe, textOf } from "sigil/tree"

const Card = (title: string) =>
  h.article({ class: "card" }, h.h2(title), h.p("Same view, any host."))

it("one view renders to a string", () => {
  expect(renderToString(Card("Hosts"))).toBe(
    '<article class="card"><h2>Hosts</h2><p>Same view, any host.</p></article>',
  )
})

it("and stays reactive in an in-memory tree", () => {
  const title = signal("first")
  const { root, dispose } = renderTreeUnsafe(h.h1(title))

  title.set("second")

  expect(textOf(root)).toBe("second")
  dispose()
})
