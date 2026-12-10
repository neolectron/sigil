/**
 * Type safety probes, sigil vs effect/ui. Every line a compiler catches
 * carries `@ts-expect-error`; a line without it compiles, so that framework
 * does not catch the mistake. `tsc --noEmit` passing is the proof, both ways:
 * a mistake caught without the comment fails, and an unused comment fails.
 * Nothing here runs.
 */
import { Context, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { h, render, renderUnsafe } from "sigil/dom"
import { useService } from "sigil/signal"

declare const eh: Html.H<"Clicked">
declare const el: HTMLElement

export const probes = () => {
  // 1. A `div` inside a `ul`.
  // @ts-expect-error sigil: `ul` only accepts `li`
  h.ul(h.div("x"))
  eh.ul(eh.div("x")) // effect/ui: compiles
  eh.ul.children(eh.div("x")) // effect/ui: compiles

  // 2. Text inside an `input`.
  // @ts-expect-error sigil: `input` has no children
  h.input("x")
  // @ts-expect-error effect/ui: a void element is not callable
  eh.input("x")
  // @ts-expect-error effect/ui: a void element has no `children`
  eh.input.children("x")

  // 3. A wrong event payload.
  // @ts-expect-error sigil: a click is a PointerEvent, it has no `key`
  h.button({ onClick: (event) => event.key })
  // @ts-expect-error sigil: `currentTarget` is the HTMLInputElement
  h.input({ onInput: (event) => event.currentTarget.checked.toFixed() })
  // @ts-expect-error effect/ui: a click's payload has no `value`
  eh.button.on("click", ({ value }) => (value === "" ? "Clicked" : undefined))
  // @ts-expect-error effect/ui: an input's payload has no `key`
  eh.input.on("input", ({ key }) => (key === "" ? "Clicked" : undefined))
  // @ts-expect-error effect/ui: "Other" is not one of this component's messages
  eh.button.on("click", "Other")

  // 4. An attribute the element does not have.
  // @ts-expect-error sigil: `button` has no `href`
  h.button({ href: "/x" })
  // @ts-expect-error effect/ui: `button` has no `href` shorthand
  eh.button.href("/x")
  eh.button.attr("href", "/x") // effect/ui: `attr` is the untyped escape hatch
}

// 5. A service the app never provides.
class Notes extends Context.Service<Notes, { readonly count: number }>()(
  "Notes",
) {}
const NotesCount = () => h.p(String(useService(Notes).count))
export const mountSigil = () => {
  renderUnsafe(NotesCount(), el) // sigil: compiles, fails when the view is built
  Effect.runFork(Effect.scoped(render(NotesCount(), el))) // sigil: compiles too
}

class LoadCount extends Command.Service<LoadCount>()("LoadCount", {
  args: {},
  success: Schema.Number,
}) {}
const CountMessage = UiSchema.TaggedEnum({
  Clicked: {},
  Loaded: { count: Schema.Number },
})
const Count = Html.component({
  name: "Count",
  model: Schema.Struct({ count: Schema.Number }),
  message: CountMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    Clicked: ($) =>
      $.run(
        LoadCount.make({}).pipe(
          Command.map((count) => CountMessage.Loaded({ count })),
        ),
      ),
    Loaded: ($, { count }) => $.evolve({ count }),
  },
  view: (h, model) =>
    h.button.on("click", CountMessage.Clicked()).children(String(model.count)),
})
const launched = Layer.launch(BrowserHost.mount(Count, {}, el))
// The Effect language service reports this mistake a second time and does
// not honour @ts-expect-error; the TypeScript error below is the probe.
// @effect-diagnostics missingEffectContext:skip-file
export const mountEffectUi = () =>
  // @ts-expect-error effect/ui: the mount still requires `LoadCount`
  Effect.runFork(launched)
