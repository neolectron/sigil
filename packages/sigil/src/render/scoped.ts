import { Context, Effect, Exit, Scope } from "effect"
import { onCleanup } from "../signal/core.ts"
import type { Runtime } from "../signal/services.ts"
import {
  type Child,
  type HostNode,
  type Host,
  mountUnsafe,
  type ServicesOf,
} from "./view.ts"

/** The runtime component bodies run with: `context` plus a Scope per component. */
export const makeRuntime = (context: Context.Context<never>): Runtime => ({
  context,
  runBody: (body) => {
    const scope = Scope.makeUnsafe()
    onCleanup(() => {
      Effect.runFork(Scope.close(scope, Exit.void))
    })
    return Effect.runSyncWith(Context.add(context, Scope.Scope, scope))(body)
  },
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
    const services = yield* Effect.context<never>()
    const dispose = mountUnsafe(host, child, container, makeRuntime(services))
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })
