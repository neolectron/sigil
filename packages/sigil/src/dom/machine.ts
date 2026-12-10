import type { Context } from "effect"
import {
  type Accessor,
  onCleanup,
  readContext,
  signal,
  untrack,
  watch,
} from "../signal/core.ts"
import { ServicesKey } from "../signal/effect.ts"
import * as Machine from "../machine/machine.ts"

export interface MachineHandle<
  S extends Machine.Tagged,
  E extends Machine.Tagged,
  P,
> {
  readonly state: Accessor<S>
  readonly send: (event: E) => void
  readonly service: Machine.Service<S, E, P>
  /** Reads the state reactively; use it in `connect` so prop bags update fine-grained. */
  readonly matches: (...tags: ReadonlyArray<S["_tag"]>) => boolean
}

/**
 * sigil's adapter for a machine, the analogue of zag's `useMachine`: starts it
 * under the current owner with the owner's Effect services, mirrors its state
 * into a signal and stops it (running exit, interrupting state fibers) when
 * the owner is disposed. `input` may be an accessor for controlled props.
 */
export const useMachine = <
  S extends Machine.Tagged,
  E extends Machine.Tagged,
  P,
  I,
  R,
>(
  machine: Machine.Machine<S, E, P, I, R>,
  input: I | Accessor<I>,
  options?: Machine.StartOptions,
): MachineHandle<S, E, P> => {
  const read =
    typeof input === "function" ? (input as Accessor<I>) : () => input
  const services = readContext(ServicesKey) as Context.Context<R>
  const { service, stop } = untrack(() =>
    Machine.startSync(machine, read(), services, options),
  )
  const state = signal(service.state())
  service.subscribe((next) => state.set(next))
  if (typeof input === "function") {
    let first = true
    watch(() => {
      const next = machine.props(read())
      if (first) {
        first = false
        return
      }
      untrack(() => service.setProps(next))
    })
  }
  onCleanup(stop)
  return {
    state,
    send: service.send,
    service,
    matches: (...tags) => tags.includes(state()._tag as S["_tag"]),
  }
}
