import { type Context, Effect, type Scope } from "effect"
import { type Child, type HostNode, type Host, mount } from "./view.ts"

/**
 * Mounts for the lifetime of the Scope, with the services the Effect runs
 * with: `Layer.effectDiscard(mountScoped(host, App(), el))` is the app.
 */
export const mountScoped = <R = never>(
  host: Host,
  child: Child,
  container: HostNode,
): Effect.Effect<void, never, Scope.Scope | R> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<R>()
    const dispose = mount(
      host,
      child,
      container,
      services as Context.Context<never>,
    )
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
  })
