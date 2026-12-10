import { Context, Effect, Layer, Queue, Schema, Stream } from "effect"
import { Command, Subscription } from "effect/ui"
import type { View } from "effect/ui"
import { Machine } from "sigil/machine"

/**
 * Runs a sigil statechart inside an effect/ui component.
 *
 * - The actor machine is a per-instance Layer (`Component.provide(props => binding.layer(...))`):
 *   the instance's Scope owns it, so unmounting runs the current state's `exit` and interrupts its
 *   fibers.
 * - `changes` is a Subscription that mirrors every state into a message, so the Model holds the state.
 * - `Send` is a silent Command: `update` turns a message into `$.run(binding.send(events))`.
 * - `view` gives kit's `connect` a Handle built from the Model, and `spread` puts a prop bag on an
 *   effect/ui builder: values become attributes, callbacks become message handlers.
 */
export const make = <
  S extends Machine.Tagged,
  E extends Machine.Tagged,
  P,
  I,
  R,
>(
  machine: Machine.Machine<S, E, P, I, R>,
  options: { readonly name: string; readonly event: Schema.Codec<E, unknown> },
) => {
  const CurrentActor = Context.Service<Machine.Actor<S, E, P>>(
    `@sigil/effect-ui/${options.name}`,
  )

  class Send extends Command.Service<Send>()(`${options.name}/Send`, {
    args: { events: Schema.Array(options.event) },
  }) {}

  const layer = (input: I, id: string) =>
    Send.toLayer(
      Effect.gen(function* () {
        const actor = yield* CurrentActor
        return ({ events }: { readonly events: ReadonlyArray<E> }) =>
          Effect.sync(() => {
            for (const event of events) actor.send(event)
          })
      }),
    ).pipe(
      Layer.provideMerge(
        Layer.effect(CurrentActor, Machine.start(machine, input, { id })),
      ),
    )

  const changes = <Msg>(toMessage: (state: S) => Msg) =>
    Subscription.make(
      `${options.name}/changes`,
      Stream.callback<Msg, never, Machine.Actor<S, E, P>>((queue) =>
        Effect.gen(function* () {
          const actor = yield* CurrentActor
          Queue.offerUnsafe(queue, toMessage(actor.state()))
          yield* Effect.acquireRelease(
            Effect.sync(() =>
              actor.subscribe((state) =>
                Queue.offerUnsafe(queue, toMessage(state)),
              ),
            ),
            (unsubscribe) => Effect.sync(unsubscribe),
          )
        }),
      ),
    )

  const initial = (input: I): S => machine.initial(machine.props(input))

  const view = <Msg>(context: {
    readonly state: S
    readonly input: I
    readonly id: string
    readonly sent: (events: ReadonlyArray<E>) => Msg
  }) => {
    const { state, input, id } = context
    const props = machine.props(input)
    let recording: Array<E> | undefined
    const elements: Machine.Elements = {
      id: (part) => `${id}:${part}`,
      get: (part) =>
        typeof document === "undefined"
          ? null
          : document.getElementById(`${id}:${part}`),
    }
    const matches = (...tags: ReadonlyArray<S["_tag"]>) =>
      tags.includes(state._tag as S["_tag"])
    const send = (event: E) => {
      recording?.push(event)
    }
    const actor: Machine.Actor<S, E, P> = {
      state: () => state,
      props: () => props,
      send,
      setProps: () => {},
      subscribe: () => () => {},
      matches,
      hasTag: (tag) =>
        machine.states[state._tag as S["_tag"]].tags?.includes(tag) === true,
      elements,
    }
    const handle: Machine.Handle<S, E, P> = {
      state: () => state,
      send,
      actor,
      matches,
    }

    const replay = (
      callback: (event: unknown) => void,
      payload: unknown,
    ): Msg | undefined => {
      recording = []
      callback({ ...(payload as object), preventDefault: () => {} })
      const events = recording
      recording = undefined
      return events.length > 0 ? context.sent(events) : undefined
    }

    const spread = <B extends object>(
      builder: B,
      bag: Readonly<Record<string, unknown>>,
    ): B => {
      let out = builder as unknown as Loose<Msg>
      for (const [key, value] of Object.entries(bag)) {
        if (key.startsWith("on") && typeof value === "function") {
          out = out.on(
            key.slice(2).toLowerCase(),
            (payload: unknown) =>
              replay(value as (event: unknown) => void, payload),
            { preventDefault: true },
          )
        } else if (value === undefined || value === null || value === false) {
          out = out.attr(key, undefined)
        } else {
          out = out.attr(key, value === true ? "" : String(value))
        }
      }
      return out as unknown as B
    }

    return { handle, spread }
  }

  return {
    CurrentActor,
    Send,
    layer,
    changes,
    initial,
    view,
    send: (events: ReadonlyArray<E>) => Send.make({ events }),
  }
}

interface Loose<Msg> {
  attr(name: string, value: string | undefined): Loose<Msg>
  on(
    event: string,
    handler: (payload: unknown) => Msg | undefined,
    options?: View.EventOptions,
  ): Loose<Msg>
}
