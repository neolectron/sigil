import { Effect, Schedule } from "effect"
import { Machine } from "sigil/machine"
import { Market } from "./Market.ts"

/**
 * The feed's lifecycle as a statechart. The price loop is an effect of
 * `Live`, so pausing or disconnecting interrupts it: there is no "is the
 * interval still running?" flag anywhere. Retries back off with `after`.
 */
export type ConnectionState =
  | { readonly _tag: "Offline" }
  | { readonly _tag: "Connecting"; readonly attempt: number }
  | { readonly _tag: "Retrying"; readonly attempt: number }
  | { readonly _tag: "Live" }
  | { readonly _tag: "Paused" }

export type ConnectionEvent =
  | { readonly _tag: "Connect" }
  | { readonly _tag: "Connected" }
  | { readonly _tag: "Failed" }
  | { readonly _tag: "Pause" }
  | { readonly _tag: "Resume" }
  | { readonly _tag: "Disconnect" }

export const connection = Machine.make<ConnectionState, ConnectionEvent>()({
  id: "connection",
  props: (input: { readonly tickMs?: number }) => ({
    tickMs: input.tickMs ?? 120,
  }),
  initial: () => ({ _tag: "Offline" }),
  on: { Disconnect: () => ({ _tag: "Offline" }) },
  states: {
    Offline: { on: { Connect: () => ({ _tag: "Connecting", attempt: 1 }) } },
    Connecting: {
      effects: [
        ({ state, send }) =>
          Market.use((market) => market.connect(state.attempt)).pipe(
            Effect.tap((ok) =>
              Effect.sync(() =>
                send(ok ? { _tag: "Connected" } : { _tag: "Failed" }),
              ),
            ),
            Effect.asVoid,
          ),
      ],
      on: {
        Connected: () => ({ _tag: "Live" }),
        Failed: ({ state }) => ({ _tag: "Retrying", attempt: state.attempt }),
      },
    },
    Retrying: {
      after: [
        {
          delay: ({ state }) => state.attempt * 800,
          to: ({ state }) => ({
            _tag: "Connecting",
            attempt: state.attempt + 1,
          }),
        },
      ],
      on: {
        Connect: ({ state }) => ({
          _tag: "Connecting",
          attempt: state.attempt + 1,
        }),
      },
    },
    Live: {
      tags: ["online"],
      effects: [
        ({ props }) =>
          Market.use((market) => market.tick).pipe(
            Effect.repeat(Schedule.spaced(props.tickMs)),
            Effect.asVoid,
          ),
      ],
      on: { Pause: () => ({ _tag: "Paused" }) },
    },
    Paused: { tags: ["online"], on: { Resume: () => ({ _tag: "Live" }) } },
  },
})
