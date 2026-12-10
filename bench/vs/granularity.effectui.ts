/**
 * The granularity page with effect/ui: a header, 1000 static items and a
 * counter, in several shapes. Each `view` bumps `runs[name]`, so the driver
 * (granularity.ts) can count which functions re-ran after a click.
 */
import { Effect, Schema, Scope } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"

export const runs: Record<string, number> = {}
const tick = (name: string) => {
  runs[name] = (runs[name] ?? 0) + 1
}

const items = Array.from({ length: 1000 }, (_, i) => `item ${i}`)

const StaticList = <M>(h: Html.H<M>, list: ReadonlyArray<string>) => {
  tick("StaticList")
  return h.ul(list.map((item) => h.li(item)))
}

const CounterMessage = UiSchema.TaggedEnum({ ClickedIncrement: {} })
const ClickedEvents = UiSchema.TaggedEnum({ Clicked: {} })

// Nested: the counter owns its count, two components below the page.
const LocalCounter = Html.component({
  name: "LocalCounter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedIncrement: ($) => $.evolve({ count: (n) => n + 1 }),
  },
  view: (h, model) => {
    tick("Counter")
    return h.div(
      h.span.id("count").children(String(model.count)),
      h.button
        .id("inc")
        .on("click", CounterMessage.ClickedIncrement())
        .children("+"),
    )
  },
})

const LocalPanel = Html.component({
  name: "LocalPanel",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    tick("Panel")
    return h.section(LocalCounter(h, {}))
  },
})

const NestedPage = Html.component({
  name: "NestedPage",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    tick("Page")
    return h.div(
      h.header(h.h1("Title")),
      StaticList(h, items),
      LocalPanel(h, {}),
    )
  },
})

// Lifted: the page owns the count and passes it down two levels as a prop.
const PropCounter = Html.component({
  name: "PropCounter",
  props: Schema.Struct({ count: Schema.Number }),
  model: Schema.Struct({}),
  message: CounterMessage,
  events: ClickedEvents,
}).make({
  init: () => ({}),
  update: {
    ClickedIncrement: ($) => $.emit(ClickedEvents.Clicked()),
  },
  view: (h) => {
    tick("Counter")
    return h.div(
      h.span.id("count").children(String(h.props.count)),
      h.button
        .id("inc")
        .on("click", CounterMessage.ClickedIncrement())
        .children("+"),
    )
  },
})

const PanelMessage = UiSchema.TaggedEnum({ ClickedCounter: {} })
const PropPanel = Html.component({
  name: "PropPanel",
  props: Schema.Struct({ count: Schema.Number }),
  model: Schema.Struct({}),
  message: PanelMessage,
  events: ClickedEvents,
}).make({
  init: () => ({}),
  update: {
    ClickedCounter: ($) => $.emit(ClickedEvents.Clicked()),
  },
  view: (h) => {
    tick("Panel")
    return h.section(
      PropCounter(h, {
        props: { count: h.props.count },
        onEmit: { Clicked: () => PanelMessage.ClickedCounter() },
      }),
    )
  },
})

const PageMessage = UiSchema.TaggedEnum({ ClickedCounter: {} })
const pageWithCount = (name: string, lazy: boolean) =>
  Html.component({
    name,
    model: Schema.Struct({ count: Schema.Number }),
    message: PageMessage,
  }).make({
    init: () => ({ count: 0 }),
    update: {
      ClickedCounter: ($) => $.evolve({ count: (n) => n + 1 }),
    },
    view: (h, model) => {
      tick("Page")
      return h.div(
        h.header(h.h1("Title")),
        lazy ? h.lazy(StaticList, items) : StaticList(h, items),
        PropPanel(h, {
          props: { count: model.count },
          onEmit: { Clicked: () => PageMessage.ClickedCounter() },
        }),
      )
    },
  })
const LiftedPage = pageWithCount("LiftedPage", false)
const LiftedLazyPage = pageWithCount("LiftedLazyPage", true)

// Same: the list and the counter in one component.
const samePage = (name: string, lazy: boolean) =>
  Html.component({
    name,
    model: Schema.Struct({ count: Schema.Number }),
    message: CounterMessage,
  }).make({
    init: () => ({ count: 0 }),
    update: {
      ClickedIncrement: ($) => $.evolve({ count: (n) => n + 1 }),
    },
    view: (h, model) => {
      tick("Page")
      return h.div(
        h.header(h.h1("Title")),
        lazy ? h.lazy(StaticList, items) : StaticList(h, items),
        h.div(
          h.span.id("count").children(String(model.count)),
          h.button
            .id("inc")
            .on("click", CounterMessage.ClickedIncrement())
            .children("+"),
        ),
      )
    },
  })
const SamePage = samePage("SamePage", false)
const SameLazyPage = samePage("SameLazyPage", true)

// Rows: 1000 child components; the click changes the prop of row 500.
const Row = Html.component({
  name: "Row",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    tick("Row")
    return h.li(h.props.label)
  },
})
const RowsMessage = UiSchema.TaggedEnum({ ClickedIncrement: {} })
const RowsPage = Html.component({
  name: "RowsPage",
  model: Schema.Struct({ labels: Schema.Array(Schema.String) }),
  message: RowsMessage,
}).make({
  init: () => ({ labels: items }),
  update: {
    ClickedIncrement: ($) =>
      $.evolve({
        labels: (labels) => labels.map((l, i) => (i === 500 ? `${l}!` : l)),
      }),
  },
  view: (h, model) => {
    tick("Page")
    return h.div(
      h.button
        .id("inc")
        .on("click", RowsMessage.ClickedIncrement())
        .children("+"),
      h.ul(
        model.labels.map((label, i) =>
          Row(h, { key: String(i), props: { label } }),
        ),
      ),
    )
  },
})

// Texts: 10 000 text nodes that can change, for memory per bound text node.
const TextsPage = Html.component({
  name: "TextsPage",
  model: Schema.Struct({ texts: Schema.Array(Schema.String) }),
  message: Schema.Never,
}).make({
  init: () => ({ texts: Array.from({ length: 10_000 }, (_, i) => `t${i}`) }),
  update: ($) => $.model,
  view: (h, model) => h.div(model.texts.map((text) => h.span(text))),
})

export const pages = {
  nested: NestedPage,
  lifted: LiftedPage,
  "lifted-lazy": LiftedLazyPage,
  same: SamePage,
  "same-lazy": SameLazyPage,
  rows: RowsPage,
  texts: TextsPage,
}

export const mount = (
  container: HTMLElement,
  variant: string,
): Promise<unknown> =>
  Effect.runPromise(
    BrowserHost.mountEffect(
      pages[variant as keyof typeof pages] as typeof NestedPage,
      {},
      container,
    ).pipe(Scope.provide(Scope.makeUnsafe())),
  )
