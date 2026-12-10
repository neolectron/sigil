import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Component, Mount, UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { Dialog, Tabs } from "@sigil/kit"
import { h as sh } from "sigil/dom"
import { onCleanup } from "sigil/signal"
import { Island, MachineBinding } from "../src/index.ts"

const TabsEvent = Schema.Union([
  Schema.TaggedStruct("Select", { value: Schema.String }),
  Schema.TaggedStruct("Move", {
    by: Schema.Literals(["next", "previous", "first", "last"]),
  }),
])
const TabsState = Schema.TaggedStruct("Ready", { value: Schema.String })
const TabsBinding = MachineBinding.make(Tabs.machine, {
  name: "Tabs",
  event: TabsEvent,
})

const values = ["one", "two", "three"]
const TabsMessage = UiSchema.TaggedEnum({
  ChangedTabs: { state: TabsState },
  SentTabs: { events: Schema.Array(TabsEvent) },
})

const TabsPanel = Html.component({
  name: "TabsPanel",
  props: Schema.Struct({ id: Schema.String }),
  model: Schema.Struct({ tabs: TabsState }),
  message: TabsMessage,
})
  .make({
    init: () => ({ tabs: TabsBinding.initial({ values }) }),
    update: {
      ChangedTabs: ($, { state }) => $.evolve({ tabs: state }),
      SentTabs: ($, { events }) => $.run(TabsBinding.send(events)),
    },
    subscriptions: () => [
      TabsBinding.changes((state) => TabsMessage.ChangedTabs({ state })),
    ],
    view: (h, model) => {
      const { handle, spread } = TabsBinding.view({
        state: model.tabs,
        input: { values },
        id: h.props.id,
        sent: (events) => TabsMessage.SentTabs({ events }),
      })
      const api = Tabs.connect(handle)
      return h.div.children(
        spread(h.div, api.list()).children(
          values.map((value) =>
            spread(h.button.key(value), api.trigger(value)()).children(value),
          ),
        ),
        values.map((value) =>
          spread(h.div.key(`panel-${value}`), api.content(value)()).children(
            `Panel ${value}`,
          ),
        ),
      )
    },
  })
  .pipe(
    Component.provide((props: { readonly id: string }) =>
      TabsBinding.layer({ values }, props.id),
    ),
  )

const tab = (name: string) => HtmlLocator.role("tab", { name })

layer(TestHost.layer(), { buildPerTest: true })("machine binding", (it) => {
  it.effect("tabs change on click and arrow keys", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(TabsPanel, { id: "tabs" })
      yield* play.expect(tab("one")).toHaveAttribute("aria-selected", "true")
      yield* play.click(tab("two"))
      yield* play.expect(tab("two")).toHaveAttribute("aria-selected", "true")
      yield* play.expect(tab("one")).toHaveAttribute("tabindex", "-1")
      yield* play.expect(HtmlLocator.role("tabpanel")).toHaveText("Panel two")
      yield* play.keydown(tab("two"), "ArrowRight")
      yield* play.expect(tab("three")).toHaveAttribute("aria-selected", "true")
      yield* play.keydown(tab("three"), "ArrowRight")
      yield* play.expect(tab("one")).toHaveAttribute("aria-selected", "true")
      yield* play.keydown(tab("one"), "End")
      yield* play.expect(tab("three")).toHaveAttribute("aria-selected", "true")
    }),
  )
})

const IslandMessage = UiSchema.TaggedEnum({
  ClickedIsland: { count: Schema.Number },
})
const disposed: Array<string> = []
const Counter = Island.make(
  "Counter",
  { step: Schema.Number },
  (args, emit: (count: number) => void) => {
    let count = 0
    onCleanup(() => disposed.push("counter"))
    return sh.button(
      {
        onClick: () => {
          count += args().step
          emit(count)
        },
      },
      () => `step ${args().step}`,
    )
  },
)

const Host = Html.component({
  name: "Host",
  props: Schema.Struct({ show: Schema.Boolean, step: Schema.Number }),
  model: Schema.Struct({ clicks: Schema.Number }),
  message: IslandMessage,
}).make({
  init: () => ({ clicks: 0 }),
  update: { ClickedIsland: ($, { count }) => $.evolve({ clicks: count }) },
  view: (h, model) =>
    h.div.children(
      h.p.class("clicks").children(`clicks ${model.clicks}`),
      h.props.show &&
        h.div
          .class("island")
          .onMount(
            Counter({ step: h.props.step }).pipe(
              Mount.map((count) => IslandMessage.ClickedIsland({ count })),
            ),
          ),
    ),
})

describe("island binding", () => {
  it.live(
    "renders, takes new args, reports back and is disposed on unmount",
    () =>
      Effect.gen(function* () {
        const container = document.createElement("div")
        document.body.append(container)
        const root = yield* BrowserHost.mountEffect(
          Host,
          { show: true, step: 1 },
          container,
        )
        yield* Effect.sleep("10 millis")
        const button = container.querySelector(".island button")
        assert.strictEqual(button?.textContent, "step 1")

        root.setProps({ show: true, step: 5 })
        yield* Effect.sleep("10 millis")
        assert.strictEqual(button?.textContent, "step 5")
        assert.strictEqual(container.querySelector(".island button"), button)

        ;(button as HTMLButtonElement).click()
        yield* Effect.sleep("10 millis")
        assert.strictEqual(
          container.querySelector(".clicks")?.textContent,
          "clicks 5",
        )

        ;(button as HTMLButtonElement).click()
        yield* Effect.sleep("10 millis")
        assert.strictEqual(
          container.querySelector(".clicks")?.textContent,
          "clicks 10",
        )

        root.setProps({ show: false, step: 5 })
        yield* Effect.sleep("10 millis")
        assert.isNull(container.querySelector(".island"))
        assert.deepStrictEqual(disposed, ["counter"])
      }).pipe(Effect.scoped),
  )
})

const DialogEvent = Schema.Union([
  Schema.TaggedStruct("Open", {}),
  Schema.TaggedStruct("Close", {}),
  Schema.TaggedStruct("Toggle", {}),
  Schema.TaggedStruct("Dismiss", {
    reason: Schema.Literals(["escape", "outside"]),
  }),
])
const DialogState = Schema.Union([
  Schema.TaggedStruct("Closed", {}),
  Schema.TaggedStruct("Open", {}),
])
const DialogBinding = MachineBinding.make(Dialog.machine, {
  name: "Dialog",
  event: DialogEvent,
})
const openChanges: Array<boolean> = []

const DialogMessage = UiSchema.TaggedEnum({
  ChangedDialog: { state: DialogState },
  SentDialog: { events: Schema.Array(DialogEvent) },
})

const ConfirmDialog = Html.component({
  name: "ConfirmDialog",
  props: Schema.Struct({ id: Schema.String }),
  model: Schema.Struct({ dialog: DialogState }),
  message: DialogMessage,
})
  .make({
    init: () => ({ dialog: DialogBinding.initial({}) }),
    update: {
      ChangedDialog: ($, { state }) => $.evolve({ dialog: state }),
      SentDialog: ($, { events }) => $.run(DialogBinding.send(events)),
    },
    subscriptions: () => [
      DialogBinding.changes((state) => DialogMessage.ChangedDialog({ state })),
    ],
    view: (h, model) => {
      const { handle, spread } = DialogBinding.view({
        state: model.dialog,
        input: {},
        id: h.props.id,
        sent: (events) => DialogMessage.SentDialog({ events }),
      })
      const dialog = Dialog.connect(handle)
      return h.div.children(
        spread(h.button, dialog.trigger()).children("Open"),
        spread(h.div, dialog.content()).children(
          spread(h.h2, dialog.title()).children("Title"),
          spread(h.button, dialog.closeTrigger()).children("Cancel"),
        ),
      )
    },
  })
  .pipe(
    Component.provide((props: { readonly id: string }) =>
      DialogBinding.layer(
        { onOpenChange: (open) => openChanges.push(open) },
        props.id,
      ),
    ),
  )

const DialogHost = Html.component({
  name: "DialogHost",
  props: Schema.Struct({ show: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.children(
      h.props.show && ConfirmDialog(h, { props: { id: "confirm" } }),
    ),
})

describe("machine binding with real DOM", () => {
  it.live(
    "the machine's own effects close the dialog and it stops on unmount",
    () =>
      Effect.gen(function* () {
        const container = document.createElement("div")
        document.body.append(container)
        const root = yield* BrowserHost.mountEffect(
          DialogHost,
          { show: true },
          container,
        )
        yield* Effect.sleep("10 millis")
        const trigger = document.getElementById(
          "confirm:trigger",
        ) as HTMLButtonElement
        const content = document.getElementById(
          "confirm:content",
        ) as HTMLElement
        assert.isTrue(content.hidden)

        trigger.click()
        yield* Effect.sleep("10 millis")
        assert.isFalse(content.hidden)
        assert.strictEqual(trigger.getAttribute("aria-expanded"), "true")
        assert.deepStrictEqual(openChanges, [true])
        assert.isTrue(content.contains(document.activeElement))

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
        yield* Effect.sleep("10 millis")
        assert.isTrue(content.hidden)
        assert.deepStrictEqual(openChanges, [true, false])
        assert.strictEqual(document.activeElement, trigger)

        trigger.click()
        yield* Effect.sleep("10 millis")
        assert.deepStrictEqual(openChanges, [true, false, true])
        root.setProps({ show: false })
        yield* Effect.sleep("10 millis")
        assert.isNull(document.getElementById("confirm:content"))
        assert.deepStrictEqual(openChanges, [true, false, true, false])
      }).pipe(Effect.scoped),
  )
})
