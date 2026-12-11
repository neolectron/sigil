import { Cause, Context, Effect, Exit, Fiber, FiberSet, Scope } from "effect"
import { dual } from "effect/Function"
import {
  getOwner,
  onCleanup,
  type Owner,
  owner,
  runWithOwner,
  setFiberOwner,
} from "../signal/core.ts"
import type { Runtime } from "../signal/services.ts"
import {
  type Child,
  type HostNode,
  type Host,
  mountUnsafe,
  type ServicesOf,
  view,
  type View,
  withRuntime,
} from "./view.ts"

/**
 * What a component renders when its body fails (or waits). Provide one for a
 * subtree with `provideService(ErrorBoundary, ...)`; a route's
 * `errorComponent` is one. With none, the component renders nothing and the
 * failure is logged.
 */
export const ErrorBoundary = Context.Reference<
  | ((failure: {
      readonly cause: Cause.Cause<unknown>
      readonly component: string
    }) => Child)
  | undefined
>("sigil/ErrorBoundary", { defaultValue: () => undefined })

/** The owner of the component whose fibers run with this Context. */
const ComponentOwner = Context.Reference<Owner | undefined>(
  "sigil/ComponentOwner",
  { defaultValue: () => undefined },
)

setFiberOwner(() => Fiber.getCurrent()?.getRef(ComponentOwner))

/** Reports a failed body that no `ErrorBoundary` handles. */
type Report = (
  component: string,
  cause: Cause.Cause<unknown>,
  context: Context.Context<never>,
) => void

/**
 * A runtime whose component Scopes are children of the Scope in `context`.
 * Removing a component closes its Scope without waiting (the UI never waits
 * for teardown); `closing` keeps the rest of that work, so whoever owns the
 * root Scope can wait for it.
 */
const runtimeOf = (
  context: Context.Context<never>,
  closing: (finalizers: Effect.Effect<void>) => void,
  report: Report,
): Runtime => ({
  context,
  provide: (f) => runtimeOf(f(context), closing, report),
  runBody: (name, body, build) => {
    const parent = getOwner()
    const scope = Scope.forkUnsafe(Context.getUnsafe(context, Scope.Scope))
    return owner((dispose) => {
      runWithOwner(parent, () => onCleanup(dispose))
      onCleanup(() => {
        const rest = Scope.closeUnsafe(scope, Exit.void)
        if (rest !== undefined) closing(Effect.uninterruptible(rest))
      })
      const self = getOwner()!
      const own = Context.add(
        Context.add(context, Scope.Scope, scope),
        ComponentOwner,
        self,
      )
      self.runtime = runtimeOf(own, closing, report)
      const exit = Effect.runSyncExitWith(own)(body)
      if (Exit.isSuccess(exit)) return build(exit.value)
      const boundary = Context.get(context, ErrorBoundary)
      if (boundary !== undefined)
        return build(boundary({ cause: exit.cause, component: name }))
      report(name, exit.cause, own)
      return build(null)
    })
  },
})

/**
 * The runtime component bodies run with: the calling Effect's services, and
 * one Scope per component, each a child of its parent component's Scope and,
 * at the top, of the calling Effect's Scope. Closing that Scope waits for
 * every component's finalizers and fibers.
 */
export const makeRuntime: Effect.Effect<Runtime, never, Scope.Scope> =
  /* @__PURE__ */ Effect.gen(function* () {
    const context = yield* Effect.context<Scope.Scope>()
    const run = yield* FiberSet.makeRuntime<never, void, never>()
    return runtimeOf(
      context,
      (finalizers) => {
        run(finalizers)
      },
      (component, cause, context) =>
        Effect.runSyncWith(context)(
          Effect.logError(`sigil: component "${component}" failed`, cause),
        ),
    )
  })

/**
 * For `renderUnsafe` / `renderTreeUnsafe`: no Scope to wait on, so teardown is
 * not awaited, and no logger: an unhandled failure is reported as an uncaught
 * error, after the render.
 */
export const runtimeUnsafe = (): Runtime =>
  runtimeOf(
    Context.make(Scope.Scope, Scope.makeUnsafe()),
    (finalizers) => {
      Effect.runFork(finalizers)
    },
    (component, cause) =>
      queueMicrotask(() => {
        throw new Error(`sigil: component "${component}" failed`, {
          cause: Cause.squash(cause),
        })
      }),
  )

/**
 * Mounts for the lifetime of the Scope. The view's services (`R` of its
 * components) are required here, so a missing one is a type error:
 * `Layer.effectDiscard(mount(host, App(), el))` is the app.
 */
export const mount = <C extends Child>(
  host: Host,
  child: C,
  container: HostNode,
): Effect.Effect<void, never, Scope.Scope | ServicesOf<C>> =>
  Effect.gen(function* () {
    const runtime = yield* makeRuntime
    const dispose = mountUnsafe(host, child, container, runtime)
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })

/**
 * Gives the components inside `self` a service: `provideService(Theme,
 * dark)(h.div(Page()))`. It is removed from the view's requirements.
 */
export const provideService: {
  <I, S>(
    tag: Context.Key<I, S>,
    service: NoInfer<S>,
  ): <T extends string, R>(self: View<T, R>) => View<T, Exclude<R, I>>
  <T extends string, R, I, S>(
    self: View<T, R>,
    tag: Context.Key<I, S>,
    service: NoInfer<S>,
  ): View<T, Exclude<R, I>>
} = dual(
  3,
  <T extends string, R, I, S>(
    self: View<T, R>,
    tag: Context.Key<I, S>,
    service: S,
  ): View<T, Exclude<R, I>> =>
    view(() =>
      withRuntime(
        (runtime) =>
          runtime.provide((context) => Context.add(context, tag, service)),
        () => self.build(),
      ),
    ),
)
