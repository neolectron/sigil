import { it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { component, h } from "sigil/dom"
import { action, resource, signal, watch } from "sigil/signal"
import { renderTree } from "sigil/tree"

const slowly = (log: Array<string>, message: string) =>
  Effect.sleep(20).pipe(Effect.andThen(Effect.sync(() => log.push(message))))

it.live("closing the render Scope waits for a component's finalizers", () =>
  Effect.gen(function* () {
    const log: Array<string> = []
    const Inner = component(() =>
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() => slowly(log, "inner finalizer"))
        return h.span("inner")
      }),
    )
    const Outer = component(() =>
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() => slowly(log, "outer finalizer"))
        return h.div(Inner())
      }),
    )
    yield* Effect.scoped(renderTree(Outer()))
    log.push("render Scope closed")
    expect(log).toEqual([
      "inner finalizer",
      "outer finalizer",
      "render Scope closed",
    ])
  }),
)

it.live("closing the render Scope waits for a resource's interruption", () =>
  Effect.gen(function* () {
    const log: Array<string> = []
    const Loader = component(() =>
      Effect.gen(function* () {
        yield* resource(signal(1), () =>
          Effect.never.pipe(
            Effect.onInterrupt(() => slowly(log, "load stopped")),
          ),
        )
        return "loading"
      }),
    )
    yield* Effect.scoped(renderTree(Loader()))
    log.push("render Scope closed")
    expect(log).toEqual(["load stopped", "render Scope closed"])
  }),
)

it.live("closing the render Scope waits for an action in flight", () =>
  Effect.gen(function* () {
    const log: Array<string> = []
    const Saver = component(() =>
      Effect.gen(function* () {
        const save = yield* action(() =>
          Effect.never.pipe(
            Effect.onInterrupt(() => slowly(log, "save stopped")),
          ),
        )
        save.run()
        return "saving"
      }),
    )
    yield* Effect.scoped(renderTree(Saver()))
    log.push("render Scope closed")
    expect(log).toEqual(["save stopped", "render Scope closed"])
  }),
)

it.live("a watch created by a component's fiber stops with the component", () =>
  Effect.gen(function* () {
    const source = signal(0)
    const runs: Array<number> = []
    const Ticker = component(() =>
      Effect.gen(function* () {
        yield* Effect.forkScoped(
          Effect.sleep(5).pipe(
            Effect.andThen(Effect.sync(() => watch(() => runs.push(source())))),
          ),
        )
        return h.p("ticker")
      }),
    )
    yield* Effect.scoped(
      renderTree(Ticker()).pipe(Effect.andThen(Effect.sleep(20))),
    )
    source.set(1)
    source.set(2)
    expect(runs).toEqual([0])
  }),
)
