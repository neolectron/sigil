import { assert, it } from "@effect/vitest"
import { Effect, Ref } from "effect"
import { TestClock } from "effect/testing"
import { Machine } from "sigil/machine"

type State =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Running"; readonly startedBy: string }
type Event =
  { readonly _tag: "Start"; readonly by: string } | { readonly _tag: "Stop" }

const make = (log: Ref.Ref<ReadonlyArray<string>>) =>
  Machine.make<State, Event>()({
    id: "worker",
    props: (input: { readonly timeout?: number }) => ({
      timeout: input.timeout ?? 1000,
    }),
    initial: () => ({ _tag: "Idle" }),
    states: {
      Idle: {
        on: {
          Start: ({ event }) => ({ _tag: "Running", startedBy: event.by }),
        },
      },
      Running: {
        entry: ({ state }) =>
          Ref.update(log, (l) => [...l, `entry ${state.startedBy}`]),
        exit: () => Ref.update(log, (l) => [...l, "exit"]),
        effects: [
          () =>
            Effect.never.pipe(
              Effect.onInterrupt(() =>
                Ref.update(log, (l) => [...l, "effect interrupted"]),
              ),
            ),
        ],
        after: [
          { delay: ({ props }) => props.timeout, to: () => ({ _tag: "Idle" }) },
        ],
        on: { Stop: () => ({ _tag: "Idle" }) },
      },
    },
  })

it("transition is a pure function of state, event and props", () => {
  const machine = Machine.make<State, Event>()({
    id: "pure",
    props: () => ({}),
    initial: () => ({ _tag: "Idle" }),
    states: {
      Idle: {
        on: {
          Start: ({ event }) => ({ _tag: "Running", startedBy: event.by }),
        },
      },
      Running: {},
    },
  })
  assert.deepStrictEqual(
    Machine.transition(
      machine,
      { _tag: "Idle" },
      { _tag: "Start", by: "ann" },
      {},
    ),
    { _tag: "Running", startedBy: "ann" },
  )
  assert.strictEqual(
    Machine.transition(machine, { _tag: "Idle" }, { _tag: "Stop" }, {}),
    undefined,
  )
})

it.effect("interrupts a state's effects when the state is left", () =>
  Effect.gen(function* () {
    const log = yield* Ref.make<ReadonlyArray<string>>([])
    const service = yield* Machine.start(make(log), {})
    service.send({ _tag: "Start", by: "ann" })
    yield* Effect.yieldNow
    service.send({ _tag: "Stop" })
    yield* Effect.yieldNow
    assert.strictEqual(service.state()._tag, "Idle")
    assert.deepStrictEqual(yield* Ref.get(log), [
      "entry ann",
      "effect interrupted",
      "exit",
    ])
  }).pipe(Effect.scoped),
)

it.effect("runs a delayed transition and cancels it on exit", () =>
  Effect.gen(function* () {
    const log = yield* Ref.make<ReadonlyArray<string>>([])
    const service = yield* Machine.start(make(log), { timeout: 500 })
    service.send({ _tag: "Start", by: "bob" })
    yield* TestClock.adjust(499)
    assert.strictEqual(service.state()._tag, "Running")
    yield* TestClock.adjust(1)
    assert.strictEqual(service.state()._tag, "Idle")
  }).pipe(Effect.scoped),
)
