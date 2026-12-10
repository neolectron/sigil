import { Cause, Effect, Exit, Fiber, Option, type Scope, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type Accessor, onCleanup, signal, untrack, watch } from "./core.ts"

/**
 * Effects that bind async work to the UI. Each is yielded in a component
 * body, so its services become the component's: a missing one is a type
 * error at `render`. Each fiber is interrupted when the component is removed.
 * To read a service, `yield*` it; to run a fiber for the component's
 * lifetime, `Effect.forkScoped`.
 */

const interruptOnCleanup = (fiber: Fiber.Fiber<unknown, unknown>): void =>
  onCleanup(() => {
    Effect.runFork(Fiber.interrupt(fiber))
  })

/**
 * Runs `load(key())` whenever `key` changes and exposes the latest result.
 * A new key interrupts the previous fiber, and the previous value stays
 * visible as `waiting` until the new one settles (stale-while-revalidate).
 */
export const resource = <K, A, E, R>(
  key: Accessor<K>,
  load: (key: K) => Effect.Effect<A, E, R>,
): Effect.Effect<Accessor<AsyncResult.AsyncResult<A, E>>, never, R> =>
  Effect.map(Effect.context<R>(), (context) => {
    const result = signal<AsyncResult.AsyncResult<A, E>>(
      AsyncResult.initial(true),
    )
    const run = Effect.runForkWith(context)
    watch(() => {
      const current = key()
      untrack(() => {
        const previous = result.peek()
        result.set(AsyncResult.waitingFrom(Option.some(previous)))
        const fiber = run(load(current))
        fiber.addObserver((exit) => {
          if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))
            return
          result.set(
            AsyncResult.fromExitWithPrevious(exit, Option.some(previous)),
          )
        })
        interruptOnCleanup(fiber)
      })
    })
    return result as Accessor<AsyncResult.AsyncResult<A, E>>
  })

/** Follows a Stream for the component's lifetime: the latest element, or `initial` before the first one. */
export const fromStream = <A, E, R>(
  stream: Stream.Stream<A, E, R>,
  initial: A,
): Effect.Effect<Accessor<A>, never, R | Scope.Scope> =>
  Effect.gen(function* () {
    const value = signal(initial)
    yield* Effect.forkScoped(
      Stream.runForEach(stream, (a) => Effect.sync(() => value.set(a))),
    )
    return value as Accessor<A>
  })

export type ActionState<A, E> = AsyncResult.AsyncResult<A, E>

export interface Action<Args extends ReadonlyArray<unknown>, A, E> {
  readonly run: (...args: Args) => void
  readonly result: Accessor<ActionState<A, E>>
  readonly pending: Accessor<boolean>
}

/**
 * An Effect-returning function bound to the UI. Calling `run` again while
 * one is in flight interrupts the older one (latest wins), and removing the
 * component interrupts whatever is still running.
 */
export const action = <Args extends ReadonlyArray<unknown>, A, E, R>(
  fn: (...args: Args) => Effect.Effect<A, E, R>,
): Effect.Effect<Action<Args, A, E>, never, R> =>
  Effect.map(Effect.context<R>(), (context) => {
    const result = signal<ActionState<A, E>>(AsyncResult.initial())
    const run = Effect.runForkWith(context)
    let inFlight: Fiber.Fiber<A, E> | undefined
    onCleanup(() => {
      if (inFlight !== undefined) Effect.runFork(Fiber.interrupt(inFlight))
    })
    return {
      result,
      pending: () => result().waiting,
      run: (...args: Args) => {
        if (inFlight !== undefined) Effect.runFork(Fiber.interrupt(inFlight))
        const previous = result.peek()
        result.set(AsyncResult.waitingFrom(Option.some(previous)))
        const fiber = run(fn(...args))
        inFlight = fiber
        fiber.addObserver((exit) => {
          if (inFlight === fiber) inFlight = undefined
          if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))
            return
          result.set(
            AsyncResult.fromExitWithPrevious(exit, Option.some(previous)),
          )
        })
      },
    }
  })
