import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { h, renderUnsafe } from "sigil/dom"
import { Machine, useMachine } from "sigil/machine"
import { expect } from "vitest"

type State =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Running"; readonly startedAt: number }
type Event = { readonly _tag: "Start" } | { readonly _tag: "Stop" }

const timer = Machine.make<State, Event>()({
  id: "timer",
  props: (input: { readonly limitMs?: number }) => ({
    limitMs: input.limitMs ?? 1000,
  }),
  initial: () => ({ _tag: "Idle" }),
  states: {
    Idle: { on: { Start: () => ({ _tag: "Running", startedAt: 0 }) } },
    Running: {
      effects: [() => Effect.logInfo("ticking").pipe(Effect.forever)],
      after: [
        { delay: ({ props }) => props.limitMs, to: () => ({ _tag: "Idle" }) },
      ],
      on: { Stop: () => ({ _tag: "Idle" }) },
    },
  },
})

it("a transition is a pure function", () => {
  assert.deepStrictEqual(
    Machine.transition(
      timer,
      { _tag: "Idle" },
      { _tag: "Start" },
      { limitMs: 1 },
    ),
    { _tag: "Running", startedAt: 0 },
  )
})

it.effect("an actor runs the state's effects and timers", () =>
  Effect.gen(function* () {
    const actor = yield* Machine.start(timer, { limitMs: 500 })
    actor.send({ _tag: "Start" })
    yield* TestClock.adjust(499)
    assert.isTrue(actor.matches("Running"))
    yield* TestClock.adjust(1)
    assert.isTrue(actor.matches("Idle"))
  }).pipe(Effect.scoped),
)

const parts = Machine.anatomy("timer", ["root", "toggle"])

const connect = (
  timer: Machine.Handle<State, Event, { readonly limitMs: number }>,
) => ({
  root: () => ({ ...parts.root, "data-state": timer.state()._tag }),
  toggle: () => ({
    ...parts.toggle,
    id: timer.actor.elements.id("toggle"),
    "aria-pressed": timer.matches("Running") ? "true" : "false",
    onClick: () =>
      timer.send({ _tag: timer.matches("Running") ? "Stop" : "Start" }),
  }),
})

it("connect turns a handle into part props; bind spreads them", () => {
  const container = document.createElement("div")
  renderUnsafe(
    h.div(() => {
      const api = connect(useMachine(timer, {}))
      return h.div({ bind: api.root }, h.button({ bind: api.toggle }, "toggle"))
    }),
    container,
  )
  const button = container.querySelector("button")!
  button.click()

  expect(button.getAttribute("aria-pressed")).toBe("true")
  expect(
    container.querySelector("[data-part=root]")!.getAttribute("data-state"),
  ).toBe("Running")
  expect(button.getAttribute("data-component")).toBe("timer")
})
