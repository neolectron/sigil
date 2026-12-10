import { it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { h } from "sigil/dom"
import { signal } from "sigil/signal"
import { renderToString, renderTree, textOf } from "sigil/tree"

const Card = (title: string) =>
  h.article({ class: "card" }, h.h2(title), h.p("Same view, any host."))

it.effect("one view renders to a string", () =>
  Effect.gen(function* () {
    expect(yield* renderToString(Card("Hosts"))).toBe(
      '<article class="card"><h2>Hosts</h2><p>Same view, any host.</p></article>',
    )
  }),
)

it.effect("and stays reactive in an in-memory tree", () =>
  Effect.gen(function* () {
    const title = signal("first")
    const root = yield* renderTree(h.h1(title))

    title.set("second")

    expect(textOf(root)).toBe("second")
  }).pipe(Effect.scoped),
)
