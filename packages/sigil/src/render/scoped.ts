import { Context, Effect, Exit, FiberSet, Scope } from "effect"
import {
  getOwner,
  onCleanup,
  owner,
  provide,
  runWithOwner,
} from "../signal/core.ts"
import { type Runtime, RuntimeKey } from "../signal/services.ts"
import {
  type Child,
  type HostNode,
  type Host,
  mountUnsafe,
  type ServicesOf,
} from "./view.ts"

/**
 * A runtime whose component Scopes are children of `scope`. Removing a
 * component closes its Scope without waiting (the UI never waits for
 * teardown); `closing` keeps the rest of that work, so whoever owns `scope`
 * can wait for it.
 */
const runtimeOf = (
  context: Context.Context<never>,
  scope: Scope.Scope,
  closing: (finalizers: Effect.Effect<void>) => void,
): Runtime => ({
  context,
  runBody: (body, build) => {
    const parent = getOwner()
    const child = Scope.forkUnsafe(scope)
    return owner((dispose) => {
      runWithOwner(parent, () => onCleanup(dispose))
      onCleanup(() => {
        const rest = Scope.closeUnsafe(child, Exit.void)
        if (rest !== undefined) closing(Effect.uninterruptible(rest))
      })
      provide(RuntimeKey, runtimeOf(context, child, closing))
      return build(
        Effect.runSyncWith(Context.add(context, Scope.Scope, child))(body),
      )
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
  Effect.gen(function* () {
    const context = yield* Effect.context<never>()
    const scope = yield* Scope.Scope
    const run = yield* FiberSet.makeRuntime<never, void, never>()
    return runtimeOf(context, scope, (finalizers) => {
      run(finalizers)
    })
  })

/** For `renderUnsafe` / `renderTreeUnsafe`: no Scope to wait on, so teardown is not awaited. */
export const runtimeUnsafe = (context: Context.Context<never>): Runtime =>
  runtimeOf(context, Scope.makeUnsafe(), (finalizers) => {
    Effect.runFork(finalizers)
  })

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
