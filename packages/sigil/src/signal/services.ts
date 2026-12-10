import type { Context } from "effect"
import { injectionKey } from "./core.ts"

/**
 * The Effect services every fiber started under an owner runs with. Kept in
 * its own module with a type-only Effect import, so an app that only uses
 * signals and views does not bundle Effect.
 */
export const ServicesKey = injectionKey<Context.Context<never> | null>(
  "sigil/Services",
  null,
)
