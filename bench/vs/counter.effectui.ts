import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"

const CounterMessage = UiSchema.TaggedEnum({ ClickedButton: {} })

const Counter = Html.component({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedButton: ($) => $.evolve({ count: (n) => n + 1 }),
  },
  view: (h, model) =>
    h.button
      .on("click", CounterMessage.ClickedButton())
      .children("clicked ", String(model.count)),
})

BrowserHost.mount(Counter, {}, document.getElementById("app")!).pipe(
  Layer.launch,
  Effect.runFork,
)
