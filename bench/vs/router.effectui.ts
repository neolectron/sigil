/**
 * The two-route app in effect/ui, per its routing guide: a `Route.union`
 * (`/`, `/items/:id?tab=…`, the catch-all), the route in the root's Model,
 * and the item page in its own chunk with `Component.lazy`. effect/ui has no
 * loaders: the page fetches with a Query (item.effectui.ts).
 */
import { Effect, Layer, Schema } from "effect"
import { Component, Route, Router, UiSchema } from "effect/ui"
import { BrowserHost, BrowserRouter, Html } from "effect/ui/html"

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Item: Route.make("/items/:id", {
    params: { id: Schema.NumberFromString },
    search: {
      tab: Schema.String.pipe(
        Schema.withDecodingDefaultKey(Effect.succeed("info")),
      ),
    },
  }),
  NotFound: Route.make("/*"),
})

const ItemPage = Component.lazy("ItemPage", () =>
  import("./item.effectui.ts").then((module) => module.ItemPage),
)

const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } })

const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route }),
    ),
  ],
  view: (h, { route }) =>
    h.div(
      h.nav(
        h.a.attr("href", AppRoute.Home.href()).children("Home"),
        h.a
          .attr(
            "href",
            AppRoute.Item.href({
              params: { id: 42 },
              search: { tab: "details" },
            }),
          )
          .children("Item 42"),
      ),
      h.main(
        AppRoute.match(route, {
          Home: () => h.h1("Home"),
          Item: (route) =>
            ItemPage(h, {
              key: AppRoute.printPath(route),
              props: { id: route.params.id, tab: route.search.tab },
              fallback: () => h.p.id("pending").children("Loading…"),
            }),
          NotFound: () => h.p("Not found"),
        }),
      ),
    ),
})

BrowserHost.mount(
  App,
  Router.props(AppRoute),
  document.getElementById("app")!,
).pipe(
  Layer.provide(BrowserRouter.layer({ routes: AppRoute })),
  Layer.launch,
  Effect.runFork,
)
