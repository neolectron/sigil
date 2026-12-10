import { it } from "@effect/vitest"
import { Context, Effect, Schema } from "effect"
import { Event, Machine, State } from "effect-machine"
import { expect } from "vitest"
import { h, renderUnsafe } from "sigil/dom"
import { Elements, useMachine } from "sigil/machine"

class Greeting extends Context.Service<Greeting, { readonly text: string }>()(
  "test/Greeting",
) {}

const log: Array<string> = []

const LampState = State({ Off: {}, On: { since: Schema.Number } })
const LampEvent = Event({ Switch: {} })

const lamp = Machine.make({
  state: LampState,
  event: LampEvent,
  initial: LampState.Off,
})
  .on(LampState.Off, LampEvent.Switch, () => LampState.On({ since: 1 }))
  .on(LampState.On, LampEvent.Switch, () => LampState.Off)
  .spawn(LampState.On, () =>
    Effect.gen(function* () {
      const greeting = yield* Greeting
      const elements = yield* Elements
      log.push(`${greeting.text} ${elements.id("bulb")}`)
      return yield* Effect.never
    }).pipe(
      Effect.onInterrupt(() => Effect.sync(() => log.push("interrupted"))),
    ),
  )

it.live("useMachine ties an actor to its owner and mirrors its state", () =>
  Effect.gen(function* () {
    log.length = 0
    const container = document.createElement("div")
    const dispose = renderUnsafe(
      h.div(() => {
        const handle = useMachine(lamp, {
          id: "lamp",
          provide: Context.make(Greeting, { text: "on" }),
        })
        return h.button(
          {
            id: handle.elements.id("bulb"),
            onClick: () => handle.send(LampEvent.Switch),
          },
          () => handle.state()._tag,
        )
      }),
      container,
    )
    const button = container.querySelector("button")!
    expect(button.textContent).toBe("Off")

    button.click()

    expect(button.textContent).toBe("On")
    expect(log).toEqual(["on lamp:bulb"])

    dispose()
    yield* Effect.yieldNow

    expect(log).toEqual(["on lamp:bulb", "interrupted"])
  }),
)
