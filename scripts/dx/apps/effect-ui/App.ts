import { Schema } from "effect"
import { Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { NotePage } from "./NotePage.ts"
import { AppRoute } from "./routes.ts"

const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } })

export const App = Html.component({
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
    h.main(
      h.a
        .attr("href", AppRoute.Note.href({ params: { id: 1 } }))
        .children("Note 1"),
      AppRoute.match(route, {
        Index: () => h.p("Home"),
        Note: (route) =>
          NotePage(h, {
            key: AppRoute.printPath(route),
            props: { id: route.params.id },
          }),
        NotFound: () => h.p("Not found"),
      }),
    ),
})
