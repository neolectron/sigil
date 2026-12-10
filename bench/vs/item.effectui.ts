import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Component, Query } from "effect/ui"
import { Html } from "effect/ui/html"

const bench = globalThis as { loads?: number; loaderDelay?: number }

class GetItem extends Query.Service<GetItem>()("GetItem", {
  args: { id: Schema.Number },
  success: Schema.Struct({ title: Schema.String }),
  error: Schema.Never,
  staleTime: 0,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ id }: { readonly id: number }) =>
      Effect.suspend(() => {
        bench.loads = (bench.loads ?? 0) + 1
        return Effect.sleep(bench.loaderDelay ?? 0)
      }).pipe(Effect.as({ title: `Item ${id}` })),
    ),
  )
}

export const ItemPage = Html.component({
  name: "ItemPage",
  props: Schema.Struct({ id: Schema.Number, tab: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: {
    item: { query: GetItem, args: ({ props }) => ({ id: props.id }) },
  },
})
  .make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) =>
      h.section(
        AsyncResult.match(h.queries.item, {
          onInitial: () => h.p.id("pending").children("Loading…"),
          onFailure: () => h.p("Failed"),
          onSuccess: ({ value }) => h.h1(value.title),
        }),
        h.p(`tab ${h.props.tab}`),
      ),
  })
  .pipe(Component.provide(GetItem.layer))
