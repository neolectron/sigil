import { Effect, Schema } from "effect"
import type { Child } from "sigil/dom"
import { Outlet, Route } from "sigil/router"
import { TodoPage } from "./TodoPage.ts"

export const Filter = Schema.Literals(["all", "active", "done"])
export type Filter = typeof Filter.Type

export const rootRoute = Route.root({ component: () => Outlet(undefined) })

/** The filter lives in the URL: `/?filter=done`. `all` is the default, so it is left out. */
export const todosRoute = Route.make(rootRoute, {
  path: "/",
  search: {
    filter: Filter.pipe(
      Schema.withDecodingDefaultKey(Effect.succeed("all" as const)),
    ),
  },
  component: (): Child => TodoPage(undefined),
  meta: () => ({ title: "sigil todos" }),
})
