import { Schema } from "effect"
import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Note: Route.make("/notes/:id", { params: { id: Schema.NumberFromString } }),
  NotFound: Route.make("/*"),
})
