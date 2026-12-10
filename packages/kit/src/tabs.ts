import { Machine } from "sigil/machine"

/**
 * Tabs with automatic activation: arrow keys, Home and End move focus and
 * select. The selected value is state data, so there is no "selected but not
 * in the list" combination to guard against.
 */

export type TabsState = { readonly _tag: "Ready"; readonly value: string }

export type TabsEvent =
  | { readonly _tag: "Select"; readonly value: string }
  | {
      readonly _tag: "Move"
      readonly by: "next" | "previous" | "first" | "last"
    }

export interface TabsInput {
  readonly values: ReadonlyArray<string>
  readonly value?: string
  readonly defaultValue?: string
  readonly loop?: boolean
  readonly onValueChange?: (value: string) => void
}

export interface TabsProps {
  readonly values: ReadonlyArray<string>
  readonly value: string | undefined
  readonly defaultValue: string
  readonly loop: boolean
  readonly onValueChange: ((value: string) => void) | undefined
}

export const parts = Machine.anatomy("tabs", [
  "root",
  "list",
  "trigger",
  "content",
])

const select = (props: TabsProps, value: string): TabsState | undefined => {
  if (!props.values.includes(value)) return undefined
  props.onValueChange?.(value)
  return { _tag: "Ready", value }
}

export const machine = Machine.make<TabsState, TabsEvent>()({
  id: "tabs",
  props: (input: TabsInput): TabsProps => ({
    values: input.values,
    value: input.value,
    defaultValue: input.defaultValue ?? input.values[0] ?? "",
    loop: input.loop ?? true,
    onValueChange: input.onValueChange,
  }),
  initial: (props) => ({
    _tag: "Ready",
    value: props.value ?? props.defaultValue,
  }),
  reconcile: ({ state, props }) =>
    props.value !== undefined && props.value !== state.value
      ? { _tag: "Ready", value: props.value }
      : undefined,
  states: {
    Ready: {
      on: {
        Select: ({ props, event, state }) =>
          event.value === state.value ? undefined : select(props, event.value),
        Move: ({ props, event, state, elements }) => {
          const index = props.values.indexOf(state.value)
          const last = props.values.length - 1
          const target =
            event.by === "first"
              ? 0
              : event.by === "last"
                ? last
                : event.by === "next"
                  ? index === last
                    ? props.loop
                      ? 0
                      : last
                    : index + 1
                  : index === 0
                    ? props.loop
                      ? last
                      : 0
                    : index - 1
          const value = props.values[target]!
          elements.get(`trigger-${value}`)?.focus()
          return value === state.value ? undefined : select(props, value)
        },
      },
    },
  },
})

const keys: Record<string, TabsEvent> = {
  ArrowRight: { _tag: "Move", by: "next" },
  ArrowLeft: { _tag: "Move", by: "previous" },
  Home: { _tag: "Move", by: "first" },
  End: { _tag: "Move", by: "last" },
}

export const connect = (
  tabs: Machine.Handle<TabsState, TabsEvent, TabsProps>,
) => {
  const { elements } = tabs.actor
  const value = () => tabs.state().value
  return {
    value,
    select: (next: string) => tabs.send({ _tag: "Select", value: next }),
    root: () => ({ ...parts.root }),
    list: () => ({
      ...parts.list,
      role: "tablist",
      onKeyDown: (event: {
        readonly key: string
        readonly preventDefault: () => void
      }) => {
        const move = keys[event.key]
        if (move === undefined) return
        event.preventDefault()
        tabs.send(move)
      },
    }),
    trigger: (item: string) => () => ({
      ...parts.trigger,
      id: elements.id(`trigger-${item}`),
      role: "tab",
      type: "button",
      "aria-selected": value() === item ? "true" : "false",
      "aria-controls": elements.id(`content-${item}`),
      tabindex: value() === item ? "0" : "-1",
      "data-state": value() === item ? "active" : "inactive",
      onClick: () => tabs.send({ _tag: "Select", value: item }),
    }),
    content: (item: string) => () => ({
      ...parts.content,
      id: elements.id(`content-${item}`),
      role: "tabpanel",
      "aria-labelledby": elements.id(`trigger-${item}`),
      hidden: value() !== item,
    }),
  }
}
