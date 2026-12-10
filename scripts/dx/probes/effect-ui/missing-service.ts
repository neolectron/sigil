import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, BrowserHost } from "effect/ui/html"
import { GetNote } from "../../apps/effect-ui/GetNote.ts"

const Title = Html.component({
  name: "Title",
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({ Noop: {} }),
  props: Schema.Struct({ id: Schema.Number }),
  queries: {
    note: { query: GetNote, args: ({ props }) => ({ id: props.id }) },
  },
}).make({
  init: () => ({}),
  update: { Noop: ($) => $.model },
  view: (h) => h.p("…"),
})

BrowserHost.mount(Title, { id: 1 }, document.body).pipe(
  Layer.launch,
  Effect.runFork,
)
