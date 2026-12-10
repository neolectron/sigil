import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Component } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { GetNote } from "../../apps/effect-ui/GetNote.ts"

export const Title = Html.component({
  name: "Title",
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({ Noop: {} }),
  props: Schema.Struct({ id: Schema.Number }),
  queries: {
    note: { query: GetNote, args: ({ props }) => ({ id: props.id }) },
  },
})
  .make({
    init: () => ({}),
    update: { Noop: ($) => $.model },
    view: (h) =>
      AsyncResult.match(h.queries.note, {
        onInitial: () => h.p("Loading…"),
        onFailure: () => h.p("Failed"),
        onSuccess: ({ value: note }) => h.h1(note.titel),
      }),
  })
  .pipe(Component.provide(GetNote.layer))
