/**
 * The granularity page with sigil: a header, 1000 static items and a
 * counter, in the same shapes as granularity.effectui.ts. Every component
 * body and every bound accessor bumps `runs[name]`.
 */
import { component, For, h, renderUnsafe } from "sigil/dom"
import { type Accessor, type Signal, signal } from "sigil/signal"

export const runs: Record<string, number> = {}
const tick = (name: string) => {
  runs[name] = (runs[name] ?? 0) + 1
}

const items = Array.from({ length: 1000 }, (_, i) => `item ${i}`)

const StaticList = component((list: ReadonlyArray<string>) => {
  tick("StaticList")
  return h.ul(list.map((item) => h.li(item)))
})

const CounterView = (count: Signal<number>) =>
  h.div(
    h.span({ id: "count" }, () => (tick("count text"), String(count()))),
    h.button({ id: "inc", onClick: () => count.update((n) => n + 1) }, "+"),
  )

// Nested: the counter owns its count, two components below the page.
const LocalCounter = component(() => {
  tick("Counter")
  return CounterView(signal(0))
})
const LocalPanel = component(() => {
  tick("Panel")
  return h.section(LocalCounter())
})
const NestedPage = component(() => {
  tick("Page")
  return h.div(h.header(h.h1("Title")), StaticList(items), LocalPanel())
})

// Lifted: the page owns the count and passes it down two levels.
const PropCounter = component((count: Signal<number>) => {
  tick("Counter")
  return CounterView(count)
})
const PropPanel = component((count: Signal<number>) => {
  tick("Panel")
  return h.section(PropCounter(count))
})
const LiftedPage = component(() => {
  tick("Page")
  const count = signal(0)
  return h.div(h.header(h.h1("Title")), StaticList(items), PropPanel(count))
})

// Same: the list and the counter in one component.
const SamePage = component(() => {
  tick("Page")
  const count = signal(0)
  return h.div(
    h.header(h.h1("Title")),
    h.ul(items.map((item) => h.li(item))),
    CounterView(count),
  )
})

// Rows: 1000 child components; the click changes the label of row 500.
const Row = component((label: Accessor<string>) => {
  tick("Row")
  return h.li(() => (tick("row text"), label()))
})
const RowsPage = component(() => {
  tick("Page")
  const labels = items.map((label) => signal(label))
  return h.div(
    h.button(
      { id: "inc", onClick: () => labels[500]!.update((l) => `${l}!`) },
      "+",
    ),
    h.ul(For({ each: () => labels, children: (label) => Row(label) })),
  )
})

// Texts: 10 000 text nodes that can change, for memory per bound text node.
const TextsPage = component(() =>
  h.div(Array.from({ length: 10_000 }, (_, i) => h.span(signal(`t${i}`)))),
)

export const pages: Record<string, () => Parameters<typeof renderUnsafe>[0]> = {
  nested: NestedPage,
  lifted: LiftedPage,
  "lifted-lazy": LiftedPage,
  same: SamePage,
  "same-lazy": SamePage,
  rows: RowsPage,
  texts: TextsPage,
}

export const mount = (container: HTMLElement, variant: string): unknown =>
  renderUnsafe(pages[variant]!(), container)
