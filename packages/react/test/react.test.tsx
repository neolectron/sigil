/** @jsxImportSource react */
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { StrictMode, act } from "react"
import { type Root, createRoot } from "react-dom/client"
import { afterEach, expect } from "vitest"
import { Dialog } from "@sigil/kit"
import { normalizeProps, useMachine, useSignal } from "@sigil/react"
import { signal } from "sigil/signal"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const roots: Array<Root> = []
afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ""
})

const mount = (node: React.ReactNode) => {
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => root.render(<StrictMode>{node}</StrictMode>))
  return { container, root }
}

const count = signal(0)

const Counter = () => <output>{useSignal(count)}</output>

const DialogDemo = (props: { readonly input: Dialog.DialogInput }) => {
  const api = Dialog.connect(useMachine(Dialog.machine, props.input))
  return (
    <div>
      <button {...normalizeProps(api.trigger())}>Open</button>
      <div {...normalizeProps(api.content())}>
        <h2 {...normalizeProps(api.title())}>Title</h2>
        <button {...normalizeProps(api.closeTrigger())}>x</button>
      </div>
      <p id="outside">outside</p>
    </div>
  )
}

it.live("useSignal re-renders when the signal is written", () =>
  Effect.sync(() => {
    const { container } = mount(<Counter />)
    expect(container.textContent).toBe("0")
    act(() => count.set(2))
    expect(container.textContent).toBe("2")
  }),
)

it.live(
  "a dialog opens, sets aria-expanded, closes on Escape and returns focus",
  () =>
    Effect.gen(function* () {
      const changes: Array<boolean> = []
      const { container } = mount(
        <DialogDemo input={{ onOpenChange: (open) => changes.push(open) }} />,
      )
      const trigger = container.querySelector<HTMLButtonElement>(
        "[data-part=trigger]",
      )!
      const content = container.querySelector<HTMLElement>(
        "[data-part=content]",
      )!
      expect(content.hidden).toBe(true)
      expect(trigger.getAttribute("aria-controls")).toBe(content.id)
      expect(content.getAttribute("tabindex")).toBe("-1")
      changes.length = 0
      act(() => trigger.click())
      expect(content.hidden).toBe(false)
      expect(trigger.getAttribute("aria-expanded")).toBe("true")
      yield* Effect.sleep(5)
      expect(document.activeElement).toBe(
        container.querySelector("[data-part=closeTrigger]"),
      )
      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      })
      yield* Effect.sleep(5)
      expect(content.hidden).toBe(true)
      expect(trigger.getAttribute("aria-expanded")).toBe("false")
      expect(document.activeElement).toBe(trigger)
      expect(changes).toEqual([true, false])
    }),
)

it.live(
  "StrictMode restarts the machine once, and unmounting stops it and its listeners",
  () =>
    Effect.gen(function* () {
      const changes: Array<boolean> = []
      const { root } = mount(
        <DialogDemo
          input={{
            defaultOpen: true,
            onOpenChange: (open) => changes.push(open),
          }}
        />,
      )
      yield* Effect.sleep(5)
      expect(changes).toEqual([true, false, true])
      act(() => root.unmount())
      roots.length = 0
      yield* Effect.sleep(5)
      expect(changes.at(-1)).toBe(false)
      const settled = changes.length
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
      yield* Effect.sleep(5)
      expect(changes.length).toBe(settled)
    }),
)

it.live("a controlled dialog follows its prop", () =>
  Effect.sync(() => {
    const { container, root } = mount(<DialogDemo input={{ open: false }} />)
    const content = container.querySelector<HTMLElement>("[data-part=content]")!
    act(() =>
      root.render(
        <StrictMode>
          <DialogDemo input={{ open: true }} />
        </StrictMode>,
      ),
    )
    expect(content.hidden).toBe(false)
  }),
)
