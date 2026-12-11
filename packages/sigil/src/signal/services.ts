import type { Context, Effect } from "effect"
import { injectionKey } from "./core.ts"

/**
 * What runs Effects under an owner: the services `render` was given and a
 * way to run a component body. Kept in its own module with a type-only Effect
 * import, so an app that only uses signals and views does not bundle Effect.
 */
export interface Runtime {
  readonly context: Context.Context<never>
  /**
   * Runs a component body synchronously, then `build`s its result, under a
   * child owner with its own Scope: a child of the nearest component's Scope
   * (or the render's). Removing the component closes it; closing the render's
   * Scope waits for it.
   */
  readonly runBody: <A, B>(
    body: Effect.Effect<A, never, never>,
    build: (a: A) => B,
  ) => B
}

export const RuntimeKey = injectionKey<Runtime | null>("sigil/Runtime", null)
