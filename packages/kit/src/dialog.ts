import { Effect } from "effect"
import type { MachineHandle } from "sigil/dom"
import { Machine } from "sigil/machine"
import { focusFirst, listen, trapFocus } from "./dom.ts"

/**
 * Dialog behaviour with no markup: open state, dismissal (Escape, pointer
 * outside), focus moved in on open and back to the trigger on close, a focus
 * trap and an optional auto-close timer. Each of those lives only while the
 * machine is in `Open`; leaving `Open` interrupts them.
 */

export type DialogState =
  { readonly _tag: "Closed" } | { readonly _tag: "Open" }

export type DismissReason = "escape" | "outside"

export type DialogEvent =
  | { readonly _tag: "Open" }
  | { readonly _tag: "Close" }
  | { readonly _tag: "Toggle" }
  | { readonly _tag: "Dismiss"; readonly reason: DismissReason }

export interface DialogInput {
  /** Controlled open state. Leave it out for an uncontrolled dialog. */
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly modal?: boolean
  readonly closeOnEscape?: boolean
  readonly closeOnOutsideClick?: boolean
  /** Closes the dialog on its own after this many milliseconds. */
  readonly autoCloseMs?: number
  readonly onOpenChange?: (open: boolean) => void
}

export type DialogProps = Required<
  Omit<DialogInput, "open" | "autoCloseMs" | "onOpenChange">
> & {
  readonly open: boolean | undefined
  readonly autoCloseMs: number | undefined
  readonly onOpenChange: ((open: boolean) => void) | undefined
}

export const parts = Machine.anatomy("dialog", [
  "trigger",
  "backdrop",
  "content",
  "title",
  "description",
  "closeTrigger",
])

const opened = (): DialogState => ({ _tag: "Open" })
const closed = (): DialogState => ({ _tag: "Closed" })

export const machine = Machine.make<DialogState, DialogEvent>()({
  id: "dialog",
  props: (input: DialogInput): DialogProps => ({
    open: input.open,
    defaultOpen: input.defaultOpen ?? false,
    modal: input.modal ?? true,
    closeOnEscape: input.closeOnEscape ?? true,
    closeOnOutsideClick: input.closeOnOutsideClick ?? true,
    autoCloseMs: input.autoCloseMs,
    onOpenChange: input.onOpenChange,
  }),
  initial: (props) => ((props.open ?? props.defaultOpen) ? opened() : closed()),
  sync: ({ state, props }) => {
    if (props.open === undefined) return undefined
    if (props.open && state._tag === "Closed") return opened()
    if (!props.open && state._tag === "Open") return closed()
    return undefined
  },
  states: {
    Closed: {
      on: { Open: opened, Toggle: opened },
    },
    Open: {
      tags: ["overlay"],
      entry: Effect.fnUntraced(function* ({ props, scope }) {
        props.onOpenChange?.(true)
        yield* Effect.yieldNow
        focusFirst(scope.element("content"))
      }),
      exit: ({ props, scope }) =>
        Effect.sync(() => {
          props.onOpenChange?.(false)
          scope.element("trigger")?.focus()
        }),
      effects: [
        ({ props, send }) =>
          props.closeOnEscape
            ? listen(document, "keydown", (event) => {
                if (event.key === "Escape")
                  send({ _tag: "Dismiss", reason: "escape" })
              })
            : Effect.void,
        ({ props, send, scope }) =>
          props.closeOnOutsideClick
            ? listen(document, "pointerdown", (event) => {
                const content = scope.element("content")
                const trigger = scope.element("trigger")
                const target = event.target as Node | null
                if (
                  content?.contains(target) === true ||
                  trigger?.contains(target) === true
                )
                  return
                send({ _tag: "Dismiss", reason: "outside" })
              })
            : Effect.void,
        ({ props, scope }) =>
          props.modal ? trapFocus(() => scope.element("content")) : Effect.void,
      ],
      after: [{ delay: ({ props }) => props.autoCloseMs, to: closed }],
      on: { Close: closed, Toggle: closed, Dismiss: closed },
    },
  },
})

/** Turns the running machine into prop bags, one per anatomy part. */
export const connect = (
  dialog: MachineHandle<DialogState, DialogEvent, DialogProps>,
) => {
  const { scope } = dialog.service
  const isOpen = () => dialog.matches("Open")
  const state = () => (isOpen() ? "open" : "closed")
  return {
    open: isOpen,
    setOpen: (open: boolean) =>
      dialog.send(open ? { _tag: "Open" } : { _tag: "Close" }),
    trigger: () => ({
      ...parts.trigger,
      id: scope.id("trigger"),
      type: "button",
      "aria-haspopup": "dialog",
      "aria-expanded": isOpen() ? "true" : "false",
      "aria-controls": scope.id("content"),
      "data-state": state(),
      onClick: () => dialog.send({ _tag: "Toggle" }),
    }),
    backdrop: () => ({
      ...parts.backdrop,
      hidden: !isOpen(),
      "data-state": state(),
    }),
    content: () => ({
      ...parts.content,
      id: scope.id("content"),
      role: "dialog",
      tabindex: "-1",
      "aria-modal": dialog.service.props().modal ? "true" : undefined,
      "aria-labelledby": scope.id("title"),
      "aria-describedby": scope.id("description"),
      hidden: !isOpen(),
      "data-state": state(),
    }),
    title: () => ({ ...parts.title, id: scope.id("title") }),
    description: () => ({ ...parts.description, id: scope.id("description") }),
    closeTrigger: () => ({
      ...parts.closeTrigger,
      type: "button",
      "aria-label": "Close",
      onClick: () => dialog.send({ _tag: "Close" }),
    }),
  }
}
