import { Effect, Queue, Stream } from "effect"
import { Mount } from "effect/ui"
import type { Command } from "effect/ui"
import { renderUnsafe } from "sigil/dom"
import { type Accessor, signal } from "sigil/signal"
import { type Child, component } from "sigil/render"

/**
 * A sigil island: a fine-grained sigil view mounted on an effect/ui element.
 *
 * The view is built once, when the element is committed, under a fresh sigil owner that gets the
 * component's services. New args arrive through the mount's `changes` Stream and are written to one
 * signal, so only the sigil regions that read them update. `emit` sends values back up: the mount
 * is a stream mount, and `Mount.map` turns each value into a message. The element's Scope closing
 * (unmount) disposes the owner and removes the nodes.
 */
export const make = <
  const Name extends string,
  const In extends Command.ArgsInput,
  A = never,
>(
  name: Name,
  args: In,
  render: (
    args: Accessor<Command.ArgsOf<In>>,
    emit: (value: A) => void,
  ) => Child,
) =>
  Mount.makeStream(
    name,
    { args } as never,
    (node: HTMLElement, initial: Command.ArgsOf<In>, changes) =>
      Stream.callback<A>((queue) =>
        Effect.gen(function* () {
          const current = signal(initial)
          const services = yield* Effect.context<never>()
          const emit = (value: A) => Queue.offerUnsafe(queue, value)
          const dispose = renderUnsafe(
            component(() => render(current, emit))(),
            node,
            services,
          )
          yield* Effect.addFinalizer(() => Effect.sync(dispose))
          yield* Stream.runForEach(
            changes as Stream.Stream<Command.ArgsOf<In>>,
            (next) => Effect.sync(() => current.set(next)),
          ).pipe(Effect.forkScoped)
        }),
      ),
  )
