import { type Context, Effect, type Scope } from "effect"
import { type Child, type HostNode, type Host, mountUnsafe } from "./view.ts"

/**
 * Mounts for the lifetime of the Scope, with the services the Effect runs
 * with: `Layer.effectDiscard(mount(host, App(), el))` is the app.
 */
export const mount = <R = never>(
  host: Host,
  child: Child,
  container: HostNode,
): Effect.Effect<void, never, Scope.Scope | R> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<R>()
    const dispose = mountUnsafe(
      host,
      child,
      container,
      services as Context.Context<never>,
    )
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })
