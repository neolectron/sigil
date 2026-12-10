import { Schema } from "effect"
import { Dialog, Tabs } from "@sigil/kit"
import { MachineBinding } from "@sigil/effect-ui"

/**
 * kit's machines are typed with plain TypeScript unions. effect/ui wants a Schema for everything
 * that crosses a message or a Command, so the events and states are declared again here.
 */
export const TabsEvent = Schema.Union([
  Schema.TaggedStruct("Select", { value: Schema.String }),
  Schema.TaggedStruct("Move", {
    by: Schema.Literals(["next", "previous", "first", "last"]),
  }),
])
export const TabsState = Schema.TaggedStruct("Ready", { value: Schema.String })
export const TabsMachine = MachineBinding.make(Tabs.machine, {
  name: "Tabs",
  event: TabsEvent,
})

export const DialogEvent = Schema.Union([
  Schema.TaggedStruct("Open", {}),
  Schema.TaggedStruct("Close", {}),
  Schema.TaggedStruct("Toggle", {}),
  Schema.TaggedStruct("Dismiss", {
    reason: Schema.Literals(["escape", "outside"]),
  }),
])
export const DialogState = Schema.Union([
  Schema.TaggedStruct("Closed", {}),
  Schema.TaggedStruct("Open", {}),
])
export const DialogMachine = MachineBinding.make(Dialog.machine, {
  name: "Dialog",
  event: DialogEvent,
})
