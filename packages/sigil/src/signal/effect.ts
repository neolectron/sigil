import { ServicesKey } from "./services.ts"
import { Cause, Context, Effect, Exit, Fiber, Option, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import {
  type Accessor,
  onCleanup,
  inject,
  signal,
  untrack,
  watch,
} from "./core.ts"

/**
 * The Effect services every fiber started under an owner runs with. `mount`
 * provides it from the app's Layer; a subtree can provide more with
 * `provideServices`.
 */
export { ServicesKey }

/** The owner's services, or none. Kept lazy so apps without Effects do not bundle Effect. */
export const services = <R>(): Context.Context<R> =>
  (inject(ServicesKey) ?? Context.empty()) as Context.Context<R>

/** A service from the owner's Context, for code that is not an Effect (a view, an event handler). */
export const useService = <I, S>(key: Context.Key<I, S>): S => {
  const service = Context.getOption(services<I>(), key)
  if (Option.isNone(service))
    throw new Error(
      `useService(${key.key}): no such service. Provide its Layer to the Effect that calls render/mount, or pass it in Router.make({ services })`,
    )
  return service.value
}

/**
 * Forks `effect` with the owner's services. The fiber is interrupted when the
 * owner reruns or is disposed, so work never outlives the UI that started it.
 */
export const fork = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Fiber.Fiber<A, E> => {
  const fiber = Effect.runForkWith(services<R>())(effect)
  onCleanup(() => {
    Effect.runFork(Fiber.interrupt(fiber))
  })
  return fiber
}

/**
 * Runs `load(key())` whenever `key` changes and exposes the latest result.
 * A new key interrupts the previous fiber, and the previous value stays
 * visible as `waiting` until the new one settles (stale-while-revalidate).
 */
export const resource = <K, A, E, R>(
  key: Accessor<K>,
  load: (key: K) => Effect.Effect<A, E, R>,
): Accessor<AsyncResult.AsyncResult<A, E>> => {
  const result = signal<AsyncResult.AsyncResult<A, E>>(
    AsyncResult.initial(true),
  )
  const run = Effect.runForkWith(services<R>())
  watch(() => {
    const current = key()
    untrack(() => {
      const previous = result.peek()
      result.set(AsyncResult.waitingFrom(Option.some(previous)))
      const fiber = run(load(current))
      fiber.addObserver((exit) => {
        if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return
        result.set(
          AsyncResult.fromExitWithPrevious(exit, Option.some(previous)),
        )
      })
      onCleanup(() => {
        Effect.runFork(Fiber.interrupt(fiber))
      })
    })
  })
  return result
}

/** Follows a Stream: the latest element, or `initial` before the first one. */
export const fromStream = <A, E, R>(
  stream: Stream.Stream<A, E, R>,
  initial: A,
): Accessor<A> => {
  const value = signal(initial)
  fork(Stream.runForEach(stream, (a) => Effect.sync(() => value.set(a))))
  return value
}

export type ActionState<A, E> = AsyncResult.AsyncResult<A, E>

export interface Action<Args extends ReadonlyArray<unknown>, A, E> {
  readonly run: (...args: Args) => void
  readonly result: Accessor<ActionState<A, E>>
  readonly pending: Accessor<boolean>
}

/**
 * An Effect-returning function bound to the UI. Calling `run` again while
 * one is in flight interrupts the older one (latest wins), and disposing the
 * owner interrupts whatever is still running.
 */
export const action = <Args extends ReadonlyArray<unknown>, A, E, R>(
  fn: (...args: Args) => Effect.Effect<A, E, R>,
): Action<Args, A, E> => {
  const result = signal<ActionState<A, E>>(AsyncResult.initial())
  const run = Effect.runForkWith(services<R>())
  let inFlight: Fiber.Fiber<A, E> | undefined
  onCleanup(() => {
    if (inFlight !== undefined) Effect.runFork(Fiber.interrupt(inFlight))
  })
  return {
    result,
    pending: () => result().waiting,
    run: (...args) => {
      if (inFlight !== undefined) Effect.runFork(Fiber.interrupt(inFlight))
      const previous = result.peek()
      result.set(AsyncResult.waitingFrom(Option.some(previous)))
      const fiber = run(fn(...args))
      inFlight = fiber
      fiber.addObserver((exit) => {
        if (inFlight === fiber) inFlight = undefined
        if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return
        result.set(
          AsyncResult.fromExitWithPrevious(exit, Option.some(previous)),
        )
      })
    },
  }
}
