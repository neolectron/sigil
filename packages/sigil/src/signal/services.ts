import type { Context, Effect } from "effect"
import { injectionKey } from "./core.ts"

/**
 * What runs Effects under an owner: the services `render` was given and a
 * way to run a component body. Kept in its own module with a type-only Effect
 * import, so an app that only uses signals and views does not bundle Effect.
 */
export interface Runtime {
  readonly context: Context.Context<never>
  /** Runs a component body synchronously with a Scope closed when the current owner is disposed. */
  readonly runBody: <A>(body: Effect.Effect<A, never, never>) => A
}

export const RuntimeKey = injectionKey<Runtime | null>("sigil/Runtime", null)
